'use strict';

const { clipSegment, maximumStrokeScale } = require('./navigation-map');
const { roadOrder, withOpacity } = require('./map-style');
const { registeredCrossings } = require('./navigation-road-crossings');
const { Recorder, pack } = require('./vendor/kit_record');

const roadsByKind = new WeakMap();
const arrowAnchors = new WeakMap();
const fillRecorders = new WeakMap();
const strokeBounds = new WeakMap();
const strokeBatchSize = 32;
const directionOrder = ['trunk', 'arterial', 'collector', 'linked', 'local', 'service'];
const continuationCosine = -.93;
const bridgeCasingScale = 1.18;

function endpointKey(point) {
    const position = point && point.mercator;
    return position && (position[0] % 256) + ',' + position[1];
}

// A label or dashed stroke needs a continuous stretch. Keep each junction,
// fork and height change in the original geometry.
function joinNamedRoads(roads, identify = road => road.id) {
    const nodes = new Map(), pieces = [], joined = [];
    for (const road of roads) {
        const id = identify(road);
        if (!id) { joined.push(road); continue; }
        const group = [id, road.kind, road.structure, road.shield, road.numberKey].join(':') + '|';
        const { points } = road;
        const piece = { road, ends: [group + endpointKey(points[0]), group + endpointKey(points[points.length - 1])], used: false };
        pieces.push(piece);
        for (const key of piece.ends) {
            if (!nodes.has(key)) nodes.set(key, []);
            nodes.get(key).push(piece);
        }
    }
    function follow(part, enter) {
        const first = part.road, bounds = first.bounds.slice(), points = [];
        while (part && !part.used) {
            part.used = true;
            const reverse = enter === part.ends[1] && enter !== part.ends[0];
            const section = part.road.points;
            for (let i = points.length ? 1 : 0; i < section.length; i++)
                points.push(section[reverse ? section.length - 1 - i : i]);
            const other = part.road.bounds;
            bounds[0] = Math.min(bounds[0], other[0]); bounds[1] = Math.min(bounds[1], other[1]);
            bounds[2] = Math.max(bounds[2], other[2]); bounds[3] = Math.max(bounds[3], other[3]);
            enter = part.ends[reverse ? 0 : 1];
            const next = nodes.get(enter);
            part = next.length === 2 ? next.find(item => !item.used) : undefined;
        }
        joined.push(points.length === first.points.length ? first : Object.assign({}, first, { points, bounds }));
    }
    for (const part of pieces) {
        const terminal = part.ends.find(key => nodes.get(key).length !== 2);
        if (terminal && !part.used) follow(part, terminal);
    }
    for (const part of pieces) if (!part.used) follow(part, part.ends[0]);
    return joined;
}

function outward(point, next) {
    if (!next || !next.mercator) return null;
    const dx = (next.mercator[0] - point.mercator[0] + 384) % 256 - 128;
    const dy = next.mercator[1] - point.mercator[1], length = Math.hypot(dx, dy);
    return length ? [dx / length, dy / length] : null;
}

function structureJoins(structures, surface, tunnel = false) {
    const joins = [];
    if (!structures || !surface) return joins;
    const tunnelEnds = tunnel && new Map();
    const endpoints = new Map(), approachKinds = new Set(), names = new Set(), numbers = new Set();
    const major = kind => kind === 'trunk' || kind === 'arterial';
    // A trunk road can change functional class at the end of a bridge or tunnel.
    for (const [kind, roads] of Object.entries(structures)) {
        approachKinds.add(kind);
        if (major(kind)) {
            approachKinds.add('trunk');
            approachKinds.add('arterial');
        }
        for (const road of roads) {
            const last = road.points.length - 1;
            if (last < 1) continue;
            if (!tunnel && road.nameKey) names.add(road.nameKey);
            if (!tunnel && road.numberKey) numbers.add(road.numberKey);
            for (const i of [0, last]) {
                const point = road.points[i], inside = road.points[i === 0 ? 1 : last - 1], key = endpointKey(point);
                const direction = key && outward(point, inside);
                if (!direction) continue;
                const join = { point, inside, direction, kind, number: road.numberKey, name: road.nameKey };
                if (tunnel) join.approaches = [];
                const list = endpoints.get(key);
                if (list) list.push(join);
                else endpoints.set(key, [join]);
                joins.push(join);
                if (tunnelEnds) {
                    if (!tunnelEnds.has(key)) tunnelEnds.set(key, new Set());
                    tunnelEnds.get(key).add(endpointKey(inside));
                }
            }
        }
    }
    if (!endpoints.size) return joins;
    for (const [kind, roads] of Object.entries(surface)) {
        for (const road of roads) {
            if (!approachKinds.has(kind) && !names.has(road.nameKey) && !numbers.has(road.numberKey)) continue;
            const last = road.points.length - 1;
            if (last < 1) continue;
            for (const i of [0, last]) {
                const point = road.points[i], candidates = endpoints.get(endpointKey(point));
                if (!candidates) continue;
                const next = road.points[i === 0 ? 1 : last - 1], direction = outward(point, next);
                if (!direction) continue;
                for (const join of candidates) {
                    const differentClass = kind !== join.kind && !(major(kind) && major(join.kind));
                    const sameReference = join.number && join.number === road.numberKey || join.name && join.name === road.nameKey;
                    if (differentClass && (tunnel || !sameReference)) continue;
                    if (join.number && road.numberKey && join.number !== road.numberKey ||
                        join.name && road.nameKey && join.name !== road.nameKey ||
                        join.direction[0] * direction[0] + join.direction[1] * direction[1] > continuationCosine) continue;
                    if (join.next && endpointKey(join.next) !== endpointKey(next)) join.ambiguous = true;
                    else {
                        if (!join.next || !differentClass) join.approachKind = differentClass ? kind : undefined;
                        join.next = next;
                        if (tunnel) join.approaches.push([road, i === 0 ? 1 : 2]);
                    }
                }
            }
        }
    }
    const used = tunnel && new Set();
    return joins.filter(join => {
        if (!join.next || join.ambiguous) return false;
        if (!tunnel) return true;
        const key = endpointKey(join.point);
        // A second underground arm makes this an internal junction or seam.
        // Identical fragments share one mouth.
        if (tunnelEnds.get(key).size !== 1 || used.has(key)) return false;
        used.add(key);
        return true;
    });
}

function indexStrokeBounds(lines) {
    if (lines.length < 2 * strokeBatchSize) return;
    const batches = [];
    for (let start = 0; start < lines.length; start += strokeBatchSize) {
        const bounds = [Infinity, Infinity, -Infinity, -Infinity];
        const end = Math.min(start + strokeBatchSize, lines.length);
        let complete = true;
        for (let i = start; i < end; i++) {
            const box = lines[i].bounds;
            if (!box) { complete = false; break; }
            bounds[0] = Math.min(bounds[0], box[0]);
            bounds[1] = Math.min(bounds[1], box[1]);
            bounds[2] = Math.max(bounds[2], box[2]);
            bounds[3] = Math.max(bounds[3], box[3]);
        }
        batches.push(complete ? bounds : undefined);
    }
    strokeBounds.set(lines, batches);
}

function groupedRoads(roads) {
    let cached = roadsByKind.get(roads);
    if (!cached) {
        const groups = [], directed = Object.create(null);
        for (const road of roads) {
            const level = road.structure === 'tunnel' ? 0 : road.structure === 'bridge' ? 2 : 1;
            const kinds = groups[level] || (groups[level] = Object.create(null));
            if (!kinds[road.kind]) kinds[road.kind] = [];
            kinds[road.kind].push(road);
            if (level === 1 && road.oneWay && directionOrder.includes(road.kind)) {
                if (!directed[road.kind]) directed[road.kind] = [];
                directed[road.kind].push(road);
            }
        }
        const mouths = structureJoins(groups[0], groups[1], true);
        const caps = mouths.length ? new Map() : undefined;
        for (const mouth of mouths) for (const [road, end] of mouth.approaches)
            caps.set(road, (caps.get(road) || 0) | end);
        for (const kinds of groups) if (kinds) for (const lines of Object.values(kinds)) indexStrokeBounds(lines);
        cached = { groups, directed, bridges: structureJoins(groups[2], groups[1]), mouths, caps };
        roadsByKind.set(roads, cached);
    }
    return cached;
}

function drawFlatCapStroke(cv, a, b, width, color, caps) {
    const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy), radius = width / 2;
    if (!length) return;
    const x = dx / length, y = dy / length, nx = -y * radius, ny = x * radius;
    const start = caps & 1 ? radius : 0, end = caps & 2 ? length - radius : length;
    function rectangle(from, to) {
        const ax = a[0] + x * from, ay = a[1] + y * from, bx = a[0] + x * to, by = a[1] + y * to;
        cv.quad([[ax + nx, ay + ny], [ax - nx, ay - ny], [bx - nx, by - ny], [bx + nx, by + ny]], color);
    }
    // Keep the ordinary round join at the other end without extending
    // over the tunnel mouth. Add the flat band only at a changed end.
    if (end <= start) rectangle(0, length);
    else {
        cv.line(a[0] + x * start, a[1] + y * start, a[0] + x * end, a[1] + y * end, width, color);
        if (caps & 1) rectangle(0, Math.min(length, start + 1));
        if (caps & 2) rectangle(Math.max(0, end - 1), length);
    }
}

function viewportOutcode(area) {
    const right = area.x + area.w, bottom = area.y + area.h;
    return point => {
        const x = point[0], y = point[1];
        return (x < area.x ? 1 : x > right ? 2 : 0) | (y < area.y ? 4 : y > bottom ? 8 : 0);
    };
}

function roadStrokeArea(area, styles) {
    let radius = 0;
    for (const style of Object.values(styles)) {
        const edge = style.casing ? Math.min(2, style.edge * bridgeCasingScale) : 0;
        radius = Math.max(radius, style.width / 2 + edge);
    }
    // Leave room for the cap and antialiasing. The renderer still clips to the panel.
    const inset = Math.ceil(radius * maximumStrokeScale + 1);
    return { x: area.x - inset, y: area.y - inset, w: area.w + 2 * inset, h: area.h + 2 * inset };
}

// Reject world bounds only if the widest supported stroke cannot reach the panel.
function roadBoundsInView(projection, area) {
    const { overlaps, groundBounds, toWorld, scale, near } = projection;
    if (!groundBounds) return overlaps;
    const extent = groundBounds(area);
    if (!extent || extent.west <= extent.centre - 128 || extent.east >= extent.centre + 128) return () => true;
    const { centre, west, east, north, south } = extent;
    const right = area.x + area.w, bottom = area.y + area.h;
    const corners = near === Infinity ? [] : [[area.x, area.y], [right, area.y], [right, bottom], [area.x, bottom]]
        .map(position => {
            const [x, y] = toWorld(position);
            return [x / scale - centre, y / scale];
        });
    const edges = corners.map(([x, y], i) => {
        const [nextX, nextY] = corners[(i + 1) % 4];
        const nx = y - nextY, ny = nextX - x;
        return { nx, ny, xOffset: nx >= 0 ? 2 : 0, yOffset: ny >= 0 ? 3 : 1,
            limit: nx * x + ny * y - 1e-10 * (Math.abs(nx) + Math.abs(ny)) };
    });
    return bounds => {
        if (!bounds) return true;
        if (bounds[3] < north - 1e-10 || bounds[1] > south + 1e-10) return false;
        const width = bounds[2] - bounds[0];
        // A wide box or a box that straddles the wrapped view cannot be
        // tested as one local interval. The screen-space clip still applies.
        if (width >= 128) return true;
        let origin = centre;
        if (bounds[0] - origin < -128) origin -= 256;
        if (bounds[0] - origin >= 128) origin += 256;
        if (bounds[2] - origin >= 128) return true;
        if (bounds[2] - origin + centre < west - 1e-10 || bounds[0] - origin + centre > east + 1e-10) return false;
        for (let i = 0; i < edges.length; i++) {
            const { nx, ny, xOffset, yOffset, limit } = edges[i];
            if (nx * (bounds[xOffset] - origin) + ny * bounds[yOffset] < limit) return false;
        }
        return true;
    };
}

function casingFade(edge) {
    if (edge <= .35) return 0;
    if (edge >= .65) return 1;
    const t = (edge - .35) / .30;
    return t * t * (3 - 2 * t);
}

function casingInk(ink, fade) {
    if (fade === 1) return ink;
    if (typeof ink === 'number') return ((ink & ~255) | Math.round((ink & 255) * fade)) >>> 0;
    return withOpacity(ink, fade);
}

function drawMapStrokes(cv, area, projection, groups, styles, order, underground = false, casingScale = 1, caps,
    overlaps = projection.overlaps, panel) {
    const { groundWorld, groundInto, displayInto, near, segment, strokeScale } = projection;
    const outcode = viewportOutcode(area), panelCode = panel && viewportOutcode(panel);
    const behind = 16, clipMask = 31, panelMask = 15 << 5;
    // Keep the panel flags alongside the clipping flags to reuse them at both
    // adjacent segments. Points inside the panel need no wider bounds test.
    const strokeCode = panel ? point => {
        const flags = panelCode(point);
        return flags && (flags << 5 | outcode(point));
    } : outcode;
    const vertex = groundWorld ? (point, ground, screen) => {
        const world = point.mercator;
        groundWorld(world[0], world[1], ground, screen);
        return ground[1] > near ? behind : strokeCode(screen);
    } : (point, ground, screen) => {
        groundInto(point, ground);
        return ground[1] > near ? behind : strokeCode(displayInto(ground, screen));
    };
    // Both endpoints are carried into the next segment without allocating new
    // arrays or repeating the perspective divide for their shared vertex.
    let previousGround = [0, 0], nextGround = [0, 0], previousScreen = [0, 0], nextScreen = [0, 0];
    const recording = cv instanceof Recorder;
    let fills = cv, commands;
    if (order.some(kind => styles[kind] && styles[kind].casing)) {
        if (recording) {
            fills = fillRecorders.get(cv);
            if (!fills) {
                fills = new Recorder(cv.w, cv.h, { initialWords: 2048 });
                fillRecorders.set(cv, fills);
            }
            fills.reset();
        } else {
            commands = [];
            fills = {
                line(...args) { commands.push(['line', args]); },
                quad(...args) { commands.push(['quad', args]); }
            };
        }
    }
    let visibleRoads = false;
    for (const kind of order) {
        const style = styles[kind], lines = groups[kind];
        if (!style || !lines) continue;
        const { ink: fill, casing: outline } = underground && style.tunnel || style;
        // A whole class shares the same colours. Keep the command buffer's
        // packed format so individual segments never parse or round them again.
        const ink = recording ? pack(fill) : fill;
        const casing = recording && outline ? pack(outline) : outline;
        const casingWidth = casing ? Math.min(2, style.edge * casingScale) : 0;
        const minScale = style.minScale;
        const batches = strokeBounds.get(lines);
        for (let roadIndex = 0; roadIndex < lines.length; roadIndex++) {
            // Skip a batch only if all of its roads miss the padded viewport.
            // Adjacent batches retain the input order for joined strokes.
            if (batches && roadIndex % strokeBatchSize === 0 && !overlaps(batches[roadIndex / strokeBatchSize])) {
                roadIndex += strokeBatchSize - 1;
                continue;
            }
            const road = lines[roadIndex];
            if (road.points.length < 2 || !overlaps(road.bounds)) continue;
            const flat = caps && !Array.isArray(fill) && caps.get(road);
            let previousCode = vertex(road.points[0], previousGround, previousScreen);
            for (let i = 1; i < road.points.length; i++) {
                const nextCode = vertex(road.points[i], nextGround, nextScreen);
                if (!(previousCode & nextCode & clipMask)) {
                    let a = previousScreen, b = nextScreen, flags = previousCode | nextCode;
                    if (flags & behind) {
                        const nearClip = segment(previousGround, nextGround);
                        a = nearClip[0]; b = nearClip[1];
                        flags = strokeCode(a) | strokeCode(b);
                    }
                    const needsClip = flags & clipMask;
                    const clipped = needsClip && clipSegment(a, b, area);
                    if (!needsClip || clipped) {
                        if (clipped) { a = clipped[0]; b = clipped[1]; }
                        const edgeOfPanel = flags & panelMask;
                        const part = edgeOfPanel && near !== Infinity && clipSegment(a, b, panel);
                        // Keep the existing depth sample for the part of the axis inside the panel.
                        const sampleY = part ? (part[0][1] + part[1][1]) / 2 : (a[1] + b[1]) / 2;
                        const scale = strokeScale(sampleY, minScale);
                        const width = style.width * scale;
                        const rawEdge = casingWidth * scale, fade = casingFade(rawEdge);
                        const cut = flat && width >= 3.5 && ((i === 1 && !(previousCode & clipMask) ? flat & 1 : 0) |
                            (i + 1 === road.points.length && !(nextCode & clipMask) ? flat & 2 : 0));
                        const outer = width + 2 * rawEdge * fade;
                        if (!edgeOfPanel || part || strokeTouchesPanel(a, b, panel, outer / 2 + 1)) {
                            if (fade) {
                                const color = casingInk(casing, fade);
                                if (cut) drawFlatCapStroke(cv, a, b, outer, color, cut);
                                else cv.line(a[0], a[1], b[0], b[1], outer, color);
                            }
                            if (cut) drawFlatCapStroke(fills, a, b, width, ink, cut);
                            else fills.line(a[0], a[1], b[0], b[1], width, ink);
                            visibleRoads = true;
                        }
                    }
                }
                const oldGround = previousGround, oldScreen = previousScreen;
                previousGround = nextGround; previousScreen = nextScreen;
                nextGround = oldGround; nextScreen = oldScreen;
                previousCode = nextCode;
            }
        }
    }
    // At the same level, draw the whole outline before any fills.
    if (fills !== cv && recording) cv.append(fills);
    if (commands) for (const [method, args] of commands) cv[method](...args);
    return visibleRoads;
}

function strokeTouchesPanel(a, b, panel, radius) {
    return Math.max(a[0], b[0]) + radius >= panel.x && Math.min(a[0], b[0]) - radius <= panel.x + panel.w &&
        Math.max(a[1], b[1]) + radius >= panel.y && Math.min(a[1], b[1]) - radius <= panel.y + panel.h;
}

function crossingSide(points, index, step, centre, length, projection, area, segments) {
    let from = centre, start = projection.display(centre);
    for (let i = index; i >= 0 && i < points.length && length > .01; i += step) {
        const to = projection.ground(points[i]), cut = to[1] > projection.near;
        const end = cut ? projection.segment(from, to)[1] : projection.display(to);
        const dx = end[0] - start[0], dy = end[1] - start[1], extent = Math.hypot(dx, dy);
        if (extent >= .01) {
            const part = Math.min(1, length / extent);
            const clipped = clipSegment(start, [start[0] + dx * part, start[1] + dy * part], area);
            if (clipped) segments.push(clipped);
            length -= extent;
        }
        if (cut) break;
        from = to;
        start = end;
    }
}

function crossingStroke(points, index, centre, length, projection, area) {
    const segments = [];
    crossingSide(points, index - 1, -1, centre, length, projection, area, segments);
    if (!segments.length) return;
    const left = segments.length;
    crossingSide(points, index, 1, centre, length, projection, area, segments);
    if (left !== segments.length) return segments;
}

function drawLevelCrossings(cv, area, projection, roads, styles, hints, surface) {
    for (const crossing of registeredCrossings(roads, hints, surface)) {
        const { upperKind, lowerKind, centre, points, index, lowerSegment, overlapping } = crossing;
        const top = styles[upperKind], bottom = styles[lowerKind];
        if (!top || !bottom || Array.isArray(top.ink) || Array.isArray(bottom.ink)) continue;
        const casing = top.casing || bottom.casing || top.width >= 1.25 && styles.service && styles.service.casing;
        if (!casing) continue;
        const ground = projection.ground({ mercator: centre });
        if (ground[1] > projection.near) continue;
        const screen = projection.display(ground);
        // Use the same perspective cut for the crossing as for both roads.
        const upper = projection.segment(projection.ground(points[index - 1]), projection.ground(points[index]));
        const lower = projection.segment(projection.ground(lowerSegment[0]), projection.ground(lowerSegment[1]));
        if (!upper || !lower) continue;
        const [a, b] = upper, [c, d] = lower;
        const ux = b[0] - a[0], uy = b[1] - a[1], vx = d[0] - c[0], vy = d[1] - c[1];
        const sine = Math.abs(ux * vy - uy * vx) / (Math.hypot(ux, uy) * Math.hypot(vx, vy));
        // The grade is already verified in map coordinates. Perspective
        // changes the overlay length, even when it flattens the angle.
        if (!(sine > 0)) continue;
        const scale = projection.strokeScale(screen[1], top.minScale);
        const rawEdge = Math.min(2, Math.max(.55, top.edge) * bridgeCasingScale) * scale;
        const fade = casingFade(rawEdge);
        if (!fade) continue;
        const edge = rawEdge * fade;
        const lowerScale = projection.strokeScale(screen[1], bottom.minScale);
        const lowerEdge = bottom.edge * lowerScale;
        const lowerWidth = bottom.width * lowerScale / 2 + lowerEdge * casingFade(lowerEdge);
        const length = Math.min(26, (lowerWidth + edge + 1) / sine);
        const segments = crossingStroke(points, index, ground, length, projection, area);
        if (!segments) continue;
        const width = top.width * scale;
        // The round cap must stay outside the interior of the upper road.
        // At the fill edge the cap extends by sqrt((r + edge)^2 - r^2).
        const cap = Math.sqrt(edge * (width + edge)) + .55;
        const fill = crossingStroke(points, index, ground, length + cap, projection, area);
        if (!fill) continue;
        const color = casingInk(casing, fade);
        for (const [from, to] of segments) cv.line(from[0], from[1], to[0], to[1], width + 2 * edge, color);
        for (const [from, to] of fill) cv.line(from[0], from[1], to[0], to[1], width, top.ink);
        for (const path of overlapping) {
            const start = projection.ground({ mercator: path.at });
            if (start[1] > projection.near) continue;
            const visible = crossingStroke(path.points, path.index, start, length + cap, projection, area);
            if (!visible) continue;
            // These parallel fragments already share this stroke in the base
            // frame. Restore their fill where the local casing covered it.
            for (const [from, to] of visible) cv.line(from[0], from[1], to[0], to[1], width, top.ink);
        }
    }
}

function drawTunnelMouths(cv, area, projection, mouths, styles) {
    for (const { point, inside, kind } of mouths) {
        const style = styles[kind];
        if (!style || !style.casing) continue;
        const start = projection.screen(point), finish = projection.screen(inside);
        if (!start || !finish) continue;
        const scale = projection.strokeScale(start[1], style.minScale), width = style.width * scale;
        const rawEdge = Math.min(style.edge * scale, 1.8), outline = casingFade(rawEdge);
        const fade = outline * Math.max(0, Math.min(1, (width - 3.5) / 2.5));
        if (!fade) continue;
        const edge = rawEdge * outline;
        const dx = finish[0] - start[0], dy = finish[1] - start[1], span = Math.hypot(dx, dy);
        const length = Math.min(span, 7.5, width * .65);
        if (length < 1.5) continue;
        const x = dx / span, y = dy / span, radius = width / 2;
        const near = radius + edge + .55, far = radius + edge * .45;
        const color = withOpacity(style.casing, .9 * fade);
        const thickness = Math.min(1.7, Math.max(.85, edge));
        for (const side of [-1, 1]) {
            const wall = clipSegment([start[0] - side * y * near, start[1] + side * x * near],
                [start[0] + x * length - side * y * far, start[1] + y * length + side * x * far], area);
            if (wall) cv.line(wall[0][0], wall[0][1], wall[1][0], wall[1][1], thickness, color);
        }
    }
}

function directionAnchor(road) {
    if (arrowAnchors.has(road)) return arrowAnchors.get(road);
    let longest = 0, from, east, north;
    for (let i = 1; i < road.points.length; i++) {
        const a = road.points[i - 1].mercator, b = road.points[i].mercator;
        const dx = (b[0] - a[0] + 384) % 256 - 128, dy = b[1] - a[1];
        const length = dx * dx + dy * dy;
        if (length <= longest) continue;
        longest = length;
        from = a;
        east = dx;
        north = dy;
    }
    const anchor = from && [.5, .25, .75].map(t => ({ mercator: [from[0] + east * t, from[1] + north * t] }));
    arrowAnchors.set(road, anchor);
    return anchor;
}

function drawRoadDirections(cv, area, projection, roads, styles, ink) {
    const placed = [];
    for (const kind of directionOrder) {
        const style = styles[kind];
        if (!style || style.width < 4.7 || !roads[kind]) continue;
        for (const road of roads[kind]) {
            if (!projection.overlaps(road.bounds)) continue;
            const anchor = directionAnchor(road);
            const centre = anchor && projection.screen(anchor[0]);
            if (!centre) continue;
            const [x, y] = centre, width = style.width * Math.min(1, projection.strokeScale(y, style.minScale));
            if (width < 4.7 || x < area.x + 8 || x > area.x + area.w - 8 ||
                y < area.y + 8 || y > area.y + area.h - 8) continue;
            if (placed.some(p => (p[0] - x) ** 2 + (p[1] - y) ** 2 < 30 ** 2)) continue;
            const a = projection.screen(anchor[1]), b = projection.screen(anchor[2]);
            if (!a || !b) continue;
            const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
            if (length < 8) continue;
            const tx = road.oneWay * dx / length, ty = road.oneWay * dy / length;
            const span = Math.min(4, width * .54), wing = Math.min(3, width * .28);
            const rearX = x - tx * span, rearY = y - ty * span;
            cv.polyline([[rearX - ty * wing, rearY + tx * wing], [x + tx * span, y + ty * span],
                [rearX + ty * wing, rearY - tx * wing]], 1.5, ink);
            placed.push(centre);
            if (placed.length === 48) return;
        }
    }
}

function drawMapRoads(cv, area, projection, roads, styles, crossings, directionInk, tunnelCanvas = cv) {
    const { groups: [below, surface, above], directed, bridges, mouths, caps } = groupedRoads(roads);
    const strokeArea = roadStrokeArea(area, styles);
    const visibleBounds = roadBoundsInView(projection, strokeArea);
    const tunnel = below && drawMapStrokes(tunnelCanvas, strokeArea, projection, below, styles, roadOrder, true, 1, undefined,
        visibleBounds, area);
    if (tunnel) drawTunnelMouths(tunnelCanvas, strokeArea, projection, mouths, styles);
    const ground = surface && drawMapStrokes(cv, strokeArea, projection, surface, styles, roadOrder, false, 1, caps,
        visibleBounds, area);
    if (ground && directionInk) drawRoadDirections(cv, area, projection, directed, styles, directionInk);
    if (ground && crossings && crossings.length) drawLevelCrossings(cv, strokeArea, projection, roads, styles, crossings, surface);
    const bridge = above && drawMapStrokes(cv, strokeArea, projection, above, styles, roadOrder, false, bridgeCasingScale,
        undefined, visibleBounds, area);
    if (bridge) {
        for (const { point, next, kind, approachKind } of bridges) {
            const style = styles[kind];
            if (!style || !style.casing || Array.isArray(style.ink) && style.ink.length > 3 && style.ink[3] < 255) continue;
            const approach = approachKind && styles[approachKind];
            if (approachKind && !approach) continue;
            const start = projection.screen(point), finish = projection.screen(next);
            if (!start || !finish) continue;
            const scale = projection.strokeScale(start[1], style.minScale);
            const rawEdge = Math.min(2, style.edge * bridgeCasingScale) * scale;
            const edge = rawEdge * casingFade(rawEdge);
            const dx = finish[0] - start[0], dy = finish[1] - start[1], length = Math.hypot(dx, dy);
            if (!edge || length < .01) continue;
            // Fill the cap only along the verified continuation on the road.
            const amount = Math.min(1, (edge + .55) / length);
            const visible = clipSegment(start, [start[0] + dx * amount, start[1] + dy * amount], strokeArea);
            const width = approach ? Math.min(style.width * scale,
                approach.width * projection.strokeScale(start[1], approach.minScale)) : style.width * scale;
            if (visible) cv.line(visible[0][0], visible[0][1], visible[1][0], visible[1][1], width, style.ink);
        }
    }
    return !!(tunnel || ground || bridge);
}

function drawMapWatercourses(cv, area, projection, lines, style, kind = 'watercourse') {
    return drawMapStrokes(cv, area, projection, { [kind]: lines }, { [kind]: style }, [kind]);
}

function drawMapDashedLines(cv, area, projection, tracks, style, onVisible) {
    const { screen, overlaps, ground, groundInto, groundWorld, near, segment, strokeScale } = projection;
    const shared = groundWorld && groundInto;
    const project = shared ? (point, ground, screen) => {
        groundInto(point, ground, screen);
        return ground[1] > near ? null : screen;
    } : ground || screen;
    const outcode = viewportOutcode(area);
    const { dash = 8, gap = 4, solidBelow = 1 } = style;
    const period = dash + gap;
    let previousGround = [0, 0], nextGround = [0, 0], previousScreen = [0, 0], nextScreen = [0, 0];
    let visibleTracks = false;
    for (const track of tracks) {
        if (track.points.length < 2 || !overlaps(track.bounds)) continue;
        let previous = project(track.points[0], previousGround, previousScreen), phase = 0;
        for (let i = 1; i < track.points.length; i++) {
            const next = project(track.points[i], nextGround, nextScreen);
            let a = previous, b = next;
            if (shared ? !a || !b : !!segment) {
                const line = segment(shared ? previousGround : a, shared ? nextGround : b);
                a = line && line[0]; b = line && line[1];
            }
            const oldGround = previousGround, oldScreen = previousScreen;
            previousGround = nextGround; previousScreen = nextScreen;
            nextGround = oldGround; nextScreen = oldScreen;
            previous = next;
            if (!a || !b) continue;
            const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
            if (length < .01) continue;
            const priorPhase = phase;
            phase = (phase + length) % period;
            const first = outcode(a), last = outcode(b);
            if (first & last) continue;
            let sx = a[0], sy = a[1], ex = sx + dx, ey = sy + dy, offset = priorPhase;
            if (first | last) {
                const clipped = clipSegment(a, b, area);
                if (!clipped) continue;
                [[sx, sy], [ex, ey]] = clipped;
                offset = (priorPhase + Math.hypot(sx - a[0], sy - a[1])) % period;
            }
            const width = style.width * (strokeScale ? strokeScale((sy + ey) / 2) : 1);
            if (onVisible) onVisible(sx, sy, ex, ey, width);
            if (width < solidBelow) cv.line(sx, sy, ex, ey, width, style.ink);
            else {
                const span = Math.hypot(ex - sx, ey - sy), nx = dx / length, ny = dy / length;
                for (let i = -offset; i < span; i += period) {
                    const from = Math.max(i, 0), to = Math.min(i + dash, span);
                    if (to > from) cv.line(sx + nx * from, sy + ny * from, sx + nx * to, sy + ny * to, width, style.ink);
                }
            }
            visibleTracks = true;
        }
    }
    return visibleTracks;
}

module.exports = { endpointKey, joinNamedRoads, drawMapRoads, drawMapDashedLines, drawMapWatercourses };
