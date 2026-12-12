'use strict';

const { Canvas } = require('./vendor/kit_canvas');
const { makeImage, dropImage } = require('./vendor/kit_record');
const { day, night, labelZoomBand, poiLabelStyle, placeLabelStyle, surfaceLabels, streetLabels, roadShieldColors } = require('./map-style');
const { distance } = require('./navigation-model');
const { world, clipSegment, cameraKey } = require('./navigation-map');
const { endpointKey } = require('./navigation-map-roads');
const { containsSurface, surfacePositions } = require('./navigation-surface-labels');
const { amusementParkName, activityAreaName } = require('./navigation-nds-pois');
const { routeProgress, between, routeSection, metresToJunction, metresToRoundaboutExit } = require('./navigation-route-position');

const cell = 64;
const nearbyPointOffsets = [[0, 0], [0, -21], [0, 21], [-22, 0], [22, 0]];
const pointOffsets = nearbyPointOffsets.concat([[0, -66], [0, 62]]);
const angleStep = Math.PI / 12, maxLabelDrift = 3;
const streetLabelOffset = 13;
const relocationDistance = 25, labelFadeDuration = 160, finalFrameGrace = 100;
const streetEdgeFade = 18, retiringStreetLimit = 12;
const labelHaloWidth = 6, labelHaloHeight = 7;
const placePreferenceLimit = 64;
const streetLabelOffsets = [streetLabelOffset, -streetLabelOffset];
const worldCircumference = 40075017;
const centre = { align: 'center' };
const sportTitle = text => text.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ');

function rectangle(x, y, w, h, angle = 0) {
    const cos = Math.cos(angle), sin = Math.sin(angle), a = w / 2, b = h / 2;
    return { x, y, a, b, cos, sin, ex: Math.abs(cos) * a + Math.abs(sin) * b,
        ey: Math.abs(sin) * a + Math.abs(cos) * b };
}

function labelClearance(shape, width, size, streetName, box, right, bottom) {
    const { x, y, cos, sin, ex, ey } = shape;
    const horizontal = Math.min(x - box.x, right - x);
    const vertical = Math.min(y - box.y, bottom - y);
    const readingRoom = Math.min(horizontal - ex, vertical - ey) - 7;
    if (!streetName || readingRoom >= streetEdgeFade) return readingRoom;

    // The full reading box still separates labels when computing collisions.
    // Fade against the smaller footprint that can actually paint at the edge.
    const halfWidth = (width + labelHaloWidth) / 2, halfHeight = (size + labelHaloHeight) / 2;
    const c = Math.abs(cos), s = Math.abs(sin);
    return Math.min(horizontal - c * halfWidth - s * halfHeight,
        vertical - s * halfWidth - c * halfHeight) - 2;
}

function crosses(left, right) {
    const dx = right.x - left.x, dy = right.y - left.y;
    if (Math.abs(dx) >= left.ex + right.ex || Math.abs(dy) >= left.ey + right.ey) return false;
    const c = Math.abs(left.cos * right.cos + left.sin * right.sin);
    const s = Math.abs(left.cos * right.sin - left.sin * right.cos);
    return Math.abs(dx * left.cos + dy * left.sin) < left.a + right.a * c + right.b * s &&
        Math.abs(-dx * left.sin + dy * left.cos) < left.b + right.a * s + right.b * c &&
        Math.abs(dx * right.cos + dy * right.sin) < right.a + left.a * c + left.b * s &&
        Math.abs(-dx * right.sin + dy * right.cos) < right.b + left.a * s + left.b * c;
}

function occupation(obstacles) {
    const index = new Map();
    function visit(box, callback) {
        const bottom = Math.floor((box.y + box.ey) / cell), right = Math.floor((box.x + box.ex) / cell);
        for (let y = Math.floor((box.y - box.ey) / cell); y <= bottom; y++) {
            for (let x = Math.floor((box.x - box.ex) / cell); x <= right; x++) {
                if (callback(x + ':' + y, box)) return true;
            }
        }
        return false;
    }
    const add = box => visit(box, key => {
        if (!index.has(key)) index.set(key, []);
        index.get(key).push(box);
    });
    const fixed = obstacles.map(({ x, y, w, h }) => rectangle(x + w / 2, y + h / 2, w, h));
    fixed.forEach(add);
    function occupied(box) {
        return visit(box, key => {
            const entries = index.get(key);
            return entries && entries.some(other => crosses(box, other));
        });
    }
    function crowded(box) {
        let first;
        return visit(box, key => {
            const entries = index.get(key);
            if (!entries) return false;
            for (const other of entries) {
                if (other === first || !crosses(box, other)) continue;
                if (first) return true;
                first = other;
            }
            return false;
        });
    }
    return { add, occupied, crowded, fixed };
}

function strokeOccupation({ segments, segmentPadding, padding: basePadding }) {
    const index = occupation([]);
    let start, ux, uy, extent, padding;
    function addRun() {
        index.add(rectangle(start[0] + ux * extent / 2, start[1] + uy * extent / 2,
            extent + padding * 2, padding * 2, Math.atan2(uy, ux)));
    }
    for (let i = 0; i < segments.length; i++) {
        const [a, b] = segments[i];
        const radius = (segmentPadding ? segmentPadding[i] : basePadding) + 1;
        const dx = b[0] - a[0], dy = b[1] - a[1];
        if (start) {
            const ax = a[0] - start[0], ay = a[1] - start[1], along = dx * ux + dy * uy;
            // Keep short, contiguous pieces of the same straight run in one obstacle.
            // Test against the initial axis so a succession of small turns cannot drift.
            if (padding === radius && along > 0 && Math.abs(dx * uy - dy * ux) <= along * .01 &&
                Math.abs(ax * ux + ay * uy - extent) <= .05 &&
                Math.abs(ax * uy - ay * ux) <= .05 &&
                Math.abs((ax + dx) * uy - (ay + dy) * ux) <= .05) {
                extent = ax * ux + ay * uy + along;
                continue;
            }
            addRun();
        }
        start = a; extent = Math.hypot(dx, dy); padding = radius;
        ux = extent ? dx / extent : 1;
        uy = extent ? dy / extent : 0;
    }
    if (start) addRun();
    return index;
}

function upright(angle) {
    return (((angle + Math.PI / 2) % Math.PI + Math.PI) % Math.PI) - Math.PI / 2;
}

function lineCandidates(a, b, labelWidth, retained, side, offsets = [streetLabelOffset], retainedAngle) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < labelWidth + 18) return [];
    const direction = upright(Math.atan2(b[1] - a[1], b[0] - a[0]));
    // Keep the label's end within the allowed drift from the projected axis.
    // Measure against the road axis so a street crossing vertical keeps its label facing the same way.
    const maxError = Math.min(angleStep / 2, maxLabelDrift * 2 / labelWidth);
    const difference = Math.abs(direction - retainedAngle);
    let angle = retainedAngle;
    if (!(Math.min(difference, Math.abs(Math.PI - difference)) <= maxError)) {
        const quarterTurn = Math.PI / 2;
        const step = quarterTurn / Math.ceil(quarterTurn / (2 * maxError));
        angle = Math.round(direction / step) * step;
    }
    const margin = (labelWidth / 2 + 8) / length;
    const nx = Math.sin(direction), ny = -Math.cos(direction);
    // The text may reverse to stay upright; its offset follows the road side.
    const sign = side && nx * side[0] + ny * side[1] < 0 ? -1 : 1;
    const fractions = [.5, Math.max(.29, margin), Math.min(.71, 1 - margin)];
    if (margin < .29) fractions.push(margin, 1 - margin);
    if (retained !== undefined) {
        const step = 10 / length;
        const along = [retained, Math.max(margin, retained - step), Math.min(1 - margin, retained + step)];
        fractions.unshift(...along.filter((position, index) => !index || position !== retained));
    }
    const positions = [];
    for (const distance of offsets) for (const t of fractions) {
        const offset = sign * distance;
        positions.push([a[0] + (b[0] - a[0]) * t + nx * offset,
            a[1] + (b[1] - a[1]) * t + ny * offset, angle, offset, direction]);
    }
    return positions;
}

function streetPositionOrder(positions, junctions, width, size, allowOutward) {
    if (!junctions || !junctions.length || !positions.length) return positions.map((_, i) => i);
    const angle = positions[0][2], cos = Math.cos(angle), sin = Math.sin(angle);
    const halfWidth = width / 2 + 9, halfHeight = size / 2 + 8;
    const covers = (x, y) => junctions.some(([jx, jy]) => {
        const dx = jx - x, dy = jy - y;
        return Math.abs(dx * cos + dy * sin) < halfWidth && Math.abs(dx * sin - dy * cos) < halfHeight;
    });
    const order = [], middle = positions.length / 2;
    // Try the usual clear positions first, then a short move away from the
    // road on the same side, then keep the readable default if needed.
    for (const [from, to] of [[0, middle], [middle, positions.length]]) {
        const outward = [], near = [];
        for (let i = from; i < to; i++) {
            const [x, y, , lateral, axis] = positions[i];
            if (!covers(x, y)) {
                order.push(i);
                continue;
            }
            near.push(i);
            if (!allowOutward) continue;
            const offset = Math.sign(lateral) * 6;
            const nextX = x + Math.sin(axis) * offset, nextY = y - Math.cos(axis) * offset;
            if (covers(nextX, nextY)) continue;
            outward.push(positions.length);
            positions.push([nextX, nextY, angle, lateral + offset, axis]);
        }
        order.push(...outward, ...near);
    }
    return order;
}

function lineAlternatives(item, width, clearance, angle) {
    const offsets = [clearance, -clearance, clearance + 6, -(clearance + 6)];
    if (!item.street || item.shield) offsets.splice(1, 0, -streetLabelOffset);
    if (item.street && item.shield) offsets.unshift(streetLabelOffset);
    return lineCandidates(item.line[0], item.line[1], width + (item.shield ? 14 : 0), item.retained, item.side, offsets, angle);
}

function shieldCandidates([a, b], width, retained) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const fractions = Math.hypot(dx, dy) > width + 12 ? [.5, .25, .75] : [.5];
    if (retained !== undefined) fractions.unshift(retained);
    return fractions.map(t => [a[0] + dx * t, a[1] + dy * t, 0]);
}

function retainedStreetPosition([a, b], length, point, margin, maxOffset = 3) {
    if (!point) return undefined;
    const dx = b[0] - a[0], dy = b[1] - a[1], px = point[0] - a[0], py = point[1] - a[1];
    const along = (px * dx + py * dy) / length;
    if (length < 2 * margin || Math.abs(px * dy - py * dx) > length * maxOffset) return undefined;
    // A small clip change can slide the label along the road instead of picking its centre again.
    const closest = Math.max(margin, Math.min(length - margin, along));
    return Math.abs(closest - along) <= 12 ? closest / length : undefined;
}

function addStreetSection(sections, run, length, anchor, margin, curveDeviation = 0) {
    const retained = retainedStreetPosition(run, length, anchor, margin, curveDeviation || 3);
    const [a, b] = run, dx = b[0] - a[0], dy = b[1] - a[1];
    let nearest, anchorShift = Infinity;
    if (anchor) {
        const x = anchor[0] - a[0], y = anchor[1] - a[1];
        nearest = Math.max(margin / length, Math.min(1 - margin / length, (x * dx + y * dy) / (length * length)));
        anchorShift = Math.hypot(x - dx * nearest, y - dy * nearest);
    }
    sections.push({ run, length, retained, nearest, anchorShift, curved: curveDeviation > 0 });
    sections.sort((a, b) => Number(b.retained !== undefined) - Number(a.retained !== undefined) ||
        a.anchorShift - b.anchorShift || b.length - a.length);
    if (sections.length > 2) sections.pop();
}

function gentleSections(segments, minLength, maxDeviation, anchor, margin, straight) {
    const longest = [], maxSegmentCount = 12, maxTangent = Math.tan(Math.PI / 9);
    let path = [];
    for (const segment of segments) {
        if (!segment) { path = []; continue; }
        const [from, to] = segment, tail = path[path.length - 1];
        if (!tail || Math.hypot(from[0] - tail[0], from[1] - tail[1]) >= .1) path = [from];
        path.push(to);
        if (path.length > maxSegmentCount + 1) path.shift();

        const start = path[0], dx = to[0] - start[0], dy = to[1] - start[1], length = Math.hypot(dx, dy);
        if (length < minLength) continue;
        const fits = path.every(([x, y], i) => {
            if (!i) return true;
            const tx = x - path[i - 1][0], ty = y - path[i - 1][1];
            const along = dx * tx + dy * ty;
            return along > 0 && Math.abs(dx * ty - dy * tx) <= along * maxTangent &&
                Math.abs(dx * (y - start[1]) - dy * (x - start[0])) <= length * maxDeviation;
        });
        if (!fits) { path.shift(); continue; }

        // A straight run already offers these positions and is tried first.
        if (!straight.some(section => retainedStreetPosition(section.run, section.length, start, 0) !== undefined &&
            retainedStreetPosition(section.run, section.length, to, 0) !== undefined))
            addStreetSection(longest, [start, to], length, anchor, margin, maxDeviation);
        // While following an existing label, also check overlapping spans so
        // that clipping one vertex does not force the next arbitrary centre.
        if (anchor) path.shift();
        else path = [to];
    }
    return longest;
}

function streetSegmentReader(points, projection, box) {
    if (!projection.groundInto || projection.near === undefined) {
        let from = projection.ground(points[0]);
        return point => {
            const to = projection.ground(point), segment = projection.segment(from, to);
            from = to;
            return segment && clipSegment(segment[0], segment[1], box);
        };
    }

    const { near, groundInto } = projection, right = box.x + box.w, bottom = box.y + box.h;
    const behind = 16;
    function outcode(ground, screen) {
        if (ground[1] > near) return behind;
        const x = screen[0], y = screen[1];
        return (x < box.x ? 1 : x > right ? 2 : 0) | (y < box.y ? 4 : y > bottom ? 8 : 0);
    }
    let from = [0, 0], spare = [0, 0], first = [0, 0], last = [0, 0], savedFirst;
    groundInto(points[0], from, first);
    let fromCode = outcode(from, first);
    return point => {
        groundInto(point, spare, last);
        const toCode = outcode(spare, last), flags = fromCode | toCode;
        let result, savedLast;
        if (!(fromCode & toCode)) {
            if (!flags) {
                savedLast = [last[0], last[1]];
                result = [savedFirst || [first[0], first[1]], savedLast];
            } else if (flags & behind) {
                const clipped = projection.segment(from, spare);
                result = clipped && clipSegment(clipped[0], clipped[1], box);
            } else result = clipSegment(first, last, box);
        }
        // Ground and screen coordinates are scratch space. Saved runs keep
        // their own endpoints, shared by adjacent in-view segments.
        const reusedGround = from, reusedScreen = first;
        from = spare;
        spare = reusedGround;
        first = last;
        last = reusedScreen;
        savedFirst = savedLast;
        fromCode = toCode;
        return result;
    };
}

function streetSections(points, projection, box, minLength,
    { maxDeviation = 0, maxRunDeviation, anchor, margin, keepCurves = false } = {}) {
    const longest = [], segments = maxDeviation ? [] : null, vertices = maxRunDeviation ? [] : null;
    function save(run) {
        const length = Math.hypot(run[1][0] - run[0][0], run[1][1] - run[0][1]);
        if (length >= minLength) addStreetSection(longest, run, length, anchor, margin);
    }
    function joins(run, next) {
        const [start, end] = run, [from, to] = next;
        const x = end[0] - start[0], y = end[1] - start[1], dx = to[0] - from[0], dy = to[1] - from[1];
        const length = Math.hypot(x, y), total = Math.hypot(to[0] - start[0], to[1] - start[1]);
        // Prefer nearly straight runs. A second pass handles gentle bends when needed.
        if (!length || !total || Math.hypot(from[0] - end[0], from[1] - end[1]) >= .1 ||
            x * dx + y * dy <= 0 || Math.abs(x * dy - y * dx) >= Math.min(2.5 * length, 2.5 * total)) return false;
        // A series of short edges can gradually turn far away from its chord.
        const ux = to[0] - start[0], uy = to[1] - start[1];
        return !vertices || vertices.every(([px, py]) =>
            Math.abs(ux * (py - start[1]) - uy * (px - start[0])) <= maxRunDeviation * total);
    }
    const readSegment = streetSegmentReader(points, projection, box);
    let run, straightCoversPath = true;
    for (let i = 1; i < points.length; i++) {
        const next = readSegment(points[i]);
        if (segments) segments.push(next);
        if (next && run && joins(run, next)) {
            run[1] = next[1];
            if (vertices) vertices.push(next[1]);
            continue;
        }
        if (run) { save(run); straightCoversPath = false; }
        run = next && (segments ? next.slice() : next);
        if (vertices) {
            vertices.length = 0;
            if (run) vertices.push(run[1]);
        }
    }
    if (run) save(run);
    if (!segments || !keepCurves && longest.length && (!anchor || longest[0].retained !== undefined)) return longest;
    if (longest.length === 1 && straightCoversPath) return longest;
    const curves = gentleSections(segments, minLength, maxDeviation, anchor, margin, longest);
    if (keepCurves || !longest.length) return longest.concat(curves);
    // Keep an eligible curved placement even if a straight alternative has just entered the view.
    if (curves.length && curves[0].retained !== undefined) return [curves[0]].concat(longest);
    return longest;
}

function currentSection(route, progress, until, text) {
    const points = routeSection(route, progress, 0, Math.min(250, until - 8));
    return points.length > 1 ? [{ id: 'guidance:' + text, text, points, from: points[0],
        to: points[points.length - 1] }] : [];
}

function currentRoadParts(route, at, until, text) {
    if (!text || !Number.isFinite(until) || until < 20) return [];
    const progress = routeProgress(route, at);
    return progress ? currentSection(route, progress, until, text) : [];
}

function roadTextKey(text) {
    return text.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ');
}

function touchesStreet([x, y], street, tolerance) {
    const points = street.points;
    const relative = px => (px - x + 384) % 256 - 128;
    const a = points[0].mercator;
    let ax = relative(a[0]), ay = a[1] - y;
    for (let i = 1; i < points.length; i++) {
        const b = points[i].mercator, bx = relative(b[0]), by = b[1] - y;
        const dx = bx - ax, dy = by - ay, square = dx * dx + dy * dy;
        if (square && Math.abs(dx) <= 128) {
            const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / square));
            if (Math.hypot(ax + t * dx, ay + t * dy) <= tolerance) return true;
        }
        ax = bx; ay = by;
    }
    return false;
}

function connectedManeuverStreet(named, from, to, samples, tolerance) {
    const axis = { points: [from, to].map(p => ({ mercator: world(p, 0) })) };
    const alongRoute = point => touchesStreet(point.mercator, axis, tolerance);
    const joins = new Map(), pieces = [];
    // At a fork, only connect fragments with the same BMW identity and
    // structure at recorded endpoints near the exported route.
    for (const street of named) {
        if (!street.id) continue;
        const ends = [street.points[0], street.points[street.points.length - 1]].filter(alongRoute);
        if (!ends.length || ends.length === 2 && !street.points.every(alongRoute)) continue;
        const keys = ends.map(point => [street.id, street.structure, street.shield, endpointKey(point)].join('|'));
        const coverage = samples.reduce((mask, point, index) =>
            touchesStreet(point, street, tolerance) ? mask | (1 << index) : mask, 0);
        const piece = { street, keys, coverage };
        pieces.push(piece);
        for (const key of keys) {
            if (!joins.has(key)) joins.set(key, []);
            joins.get(key).push(piece);
        }
    }
    const examined = new Set(), full = (1 << samples.length) - 1;
    for (const first of pieces) {
        if (!first.coverage || examined.has(first)) continue;
        let coverage = 0;
        const pending = [first];
        examined.add(first);
        for (const piece of pending) {
            coverage |= piece.coverage;
            if (coverage === full) return first.street;
            for (const key of piece.keys) for (const next of joins.get(key)) {
                if (examined.has(next)) continue;
                examined.add(next);
                pending.push(next);
            }
        }
    }
}

function nextRoadParts(route, progress, metres, text, streets) {
    const key = roadTextKey(text);
    const named = streets.filter(street => street.points.length > 1 && roadTextKey(street.text) === key);
    if (!named.length) return [];
    // The maneuver distance gives a search window. The actual street must
    // cover the route beyond the turn, including its middle, to use the name.
    const points = routeSection(route, progress, metres + 8, metres + 140), sections = [];
    let section;
    for (let i = 1; i < points.length; i++) {
        const from = points[i - 1], to = points[i], length = distance(from, to);
        const tolerance = 8 * 256 / (worldCircumference * Math.cos(from.latitude * Math.PI / 180));
        const samples = [.1, .5, .9].map(fraction => world(between(from, to, fraction), 0));
        const street = named.find(candidate => samples.every(point => touchesStreet(point, candidate, tolerance))) ||
            (named.length > 1 && connectedManeuverStreet(named, from, to, samples, tolerance));
        if (!street) {
            section = undefined;
            continue;
        }
        if (section) {
            section.to = to;
            section.length += length;
            section.points.push(to);
        } else {
            section = { id: 'guidance:next:' + text, text, next: true, from, to, length, points: [from, to], nameIds: new Set() };
            sections.push(section);
        }
        if (street.id) section.nameIds.add(street.id);
    }
    return sections.filter(section => section.length >= 24);
}

function haloText(cv, text, x, y, size, ink, halo) {
    const baseline = y + size * .29;
    for (const [dx, dy] of [[-1.1, 0], [1.1, 0], [0, -1.1], [0, 1.1]])
        cv.text(text, x + dx, baseline + dy, size, halo, centre);
    cv.text(text, x, baseline, size, ink, centre);
}

function labelBitmap(text, width, size, ink, halo) {
    const factor = 2;
    const canvas = new Canvas(Math.ceil((width + labelHaloWidth) * factor), Math.ceil((size + labelHaloHeight) * factor));
    const { w, h, d } = canvas;
    haloText(canvas, text, w / 2, h / 2, size * factor, ink, halo);
    const glyphs = new Uint32Array(d.buffer, d.byteOffset, w * h);
    let left = w, top = h, right = 0, bottom = 0;
    for (let row = 0; row < h; row++) {
        const start = row * w, end = start + w;
        let first = start, last = end - 1;
        while (first < end && !(glyphs[first] >>> 24)) first++;
        if (first === end) continue;
        while (!(glyphs[last] >>> 24)) last--;
        left = Math.min(left, first - start);
        right = Math.max(right, last + 1 - start);
        top = Math.min(top, row);
        bottom = row + 1;
    }
    const inkBounds = right > left ? { left, top, right, bottom } : undefined;
    return { w, h, glyphs, inkBounds };
}

function mipmappedSize(w, h) {
    return (w & (w - 1)) === 0 && (h & (h - 1)) === 0;
}

function rotatedLabel(source, angle) {
    const { ex, ey, cos, sin } = rectangle(0, 0, source.w, source.h, angle);
    const fullWidth = Math.ceil(2 * ex) + 2, fullHeight = Math.ceil(2 * ey) + 2;
    const halfWidth = source.w / 2, halfHeight = source.h / 2;
    let x0 = 0, y0 = 0, x1 = fullWidth, y1 = fullHeight;
    if (source.inkBounds && !mipmappedSize(fullWidth, fullHeight)) {
        const { left, top, right, bottom } = source.inkBounds;
        const x = (left + right) / 2 - halfWidth, y = (top + bottom) / 2 - halfHeight;
        const rotated = rectangle(fullWidth / 2 + x * cos - y * sin,
            fullHeight / 2 + x * sin + y * cos, right - left, bottom - top, angle);
        // Keep a transparent border and an even offset for downsampling.
        x0 = Math.max(0, 2 * Math.floor((rotated.x - rotated.ex - 2) / 2));
        y0 = Math.max(0, 2 * Math.floor((rotated.y - rotated.ey - 2) / 2));
        x1 = Math.min(fullWidth, 2 * Math.ceil((rotated.x + rotated.ex + 2) / 2));
        y1 = Math.min(fullHeight, 2 * Math.ceil((rotated.y + rotated.ey + 2) / 2));
        // The renderer enables mipmaps only for power-of-two textures.
        if (mipmappedSize(x1 - x0, y1 - y0)) {
            x0 = y0 = 0;
            x1 = fullWidth;
            y1 = fullHeight;
        }
    }
    const w = x1 - x0, h = y1 - y0;
    const data = Buffer.alloc(w * h * 4);
    const pixels = new Uint32Array(data.buffer, data.byteOffset, w * h);
    const glyphs = source.glyphs, centreX = (fullWidth - 1) / 2 - x0;
    const invCos = cos > 1e-8 ? 1 / cos : 0, invSin = Math.abs(sin) > 1e-8 ? 1 / sin : 0;
    for (let y = 0; y < h; y++) {
        const dy = y0 + y + .5 - fullHeight / 2;
        // Intersect this scan line with the rotated text rectangle before
        // sampling. Keep the final bounds check at fractional edges.
        const left = invCos ? (-halfWidth - dy * sin) * invCos : -fullWidth;
        const right = invCos ? (halfWidth - dy * sin) * invCos : fullWidth;
        const first = invSin ? (dy * cos - halfHeight) * invSin : -fullWidth;
        const last = invSin ? (dy * cos + halfHeight) * invSin : fullWidth;
        const start = Math.max(0, Math.floor(centreX + Math.max(left, Math.min(first, last))));
        const end = Math.min(w, Math.ceil(centreX + Math.min(right, Math.max(first, last))) + 1);
        for (let x = start; x < end; x++) {
            const dx = x - centreX;
            const sx = Math.floor(halfWidth + dx * cos + dy * sin);
            const sy = Math.floor(halfHeight - dx * sin + dy * cos);
            if (sx < 0 || sx >= source.w || sy < 0 || sy >= source.h) continue;
            pixels[y * w + x] = glyphs[sy * source.w + sx];
        }
    }
    const image = makeImage(w, h, data);
    image.anchorX = (fullWidth / 2 - x0) / 2;
    image.anchorY = (fullHeight / 2 - y0) / 2;
    return image;
}

function closerThan(x, y, point, square) {
    const dx = x - point.x, dy = y - point.y;
    return dx * dx + dy * dy < square;
}

function smoothFade(progress) {
    return progress * progress * (3 - 2 * progress);
}

function sameNamedRoad(a, b) {
    if (a.id === b.id || a.numberKey && a.numberKey === b.numberKey) return true;
    const start = endpointKey(a.points[0]), end = endpointKey(a.points[a.points.length - 1]);
    return [endpointKey(b.points[0]), endpointKey(b.points[b.points.length - 1])]
        .some(point => point && (point === start || point === end));
}

function sameItems(current, previous, equal) {
    return current === previous || current.length === previous.length &&
        current.every((item, index) => equal ? equal(item, previous[index]) : item === previous[index]);
}

function sameObstacle(a, b) { return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h; }

function samePoi(a, b) {
    const p = a.marker, q = b.marker;
    return a.x === b.x && a.y === b.y && a.lifted === b.lifted && p.id === q.id && p.kind === q.kind &&
        p.name === q.name && p.priority === q.priority && p.glyph === q.glyph && !!p.category === !!q.category &&
        p.latitude === q.latitude && p.longitude === q.longitude && p.opacity === q.opacity && p.selectedPlace === q.selectedPlace;
}

function harborName(name) {
    return name.normalize('NFD').toLowerCase().replace(/[\u0300-\u036f]/g, '')
        .replace(/\b(?:de|del)\s+|\bd['’]/g, '').replace(/\bnautico\b/g, 'nautic').replace(/[\s.'’()-]/g, '');
}

function* namedSurfacePositions(item, projection, box, width, retained) {
    const { surface, p, size } = item;
    yield* surfacePositions(surface, p, projection, box, width + 14, size + 8, retained);
    if (!surface.reservoir || !p || p[0] < box.x || p[0] > box.x + box.w || p[1] < box.y || p[1] > box.y + box.h) return;
    // Narrow reservoirs can still be named around their verified water anchor.
    // Use only the immediate point offsets and keep normal collision checking.
    for (const [dx, dy] of nearbyPointOffsets) yield [p[0] + dx, p[1] + dy, 0];
}

function transitionAlpha(label, now) {
    const leaving = label.fadeOutAt !== undefined;
    const age = now - (leaving ? label.fadeOutAt : label.fadeAt);
    const progress = age >= 0 && age < labelFadeDuration ? smoothFade(age / labelFadeDuration) : 1;
    return leaving ? 1 - progress : (label.fadeFrom || 0) + (1 - (label.fadeFrom || 0)) * progress;
}

function reprojectLabel(label, before, projection) {
    const world = label.departureWorld || before.toWorld([label.x, label.y]).map(value => value / before.scale);
    const centre = projection.screen({ mercator: world });
    if (!centre) return;
    let rotation = label.rotation;
    let direction = label.departureDirection;
    if (!label.item.shield) {
        if (!direction) {
            const end = [label.x + 16 * Math.cos(rotation), label.y + 16 * Math.sin(rotation)];
            direction = before.toWorld(end).map(value => value / before.scale);
        }
        const end = projection.screen({ mercator: direction });
        if (!end || Math.hypot(end[0] - centre[0], end[1] - centre[1]) < 1) return;
        rotation = upright(Math.atan2(end[1] - centre[1], end[0] - centre[0]));
    }
    return { x: centre[0], y: centre[1], rotation, departureWorld: world, departureDirection: direction };
}

function projectedShields(frame, projection) {
    const references = new Map();
    if (!frame || !frame.projection.toWorld) return references;
    for (const label of frame.positions) {
        if (!label.item.street || !label.item.shield) continue;
        const pose = reprojectLabel(label, frame.projection, projection);
        if (!pose) continue;
        const { text } = label.item;
        if (!references.has(text)) references.set(text, []);
        references.get(text).push({ label, x: pose.x, y: pose.y });
    }
    return references;
}

function createMapLabels() {
    let previous = new Map(), routeKey, previousRoute, previousStreets, parts = [];
    const placePreferences = new Map();
    const images = new Map(), bitmaps = new Map();
    let cached, indexedRoute, routeStroke, indexedFerries, ferryStroke, streetMetrics = new WeakMap(), fadingUntil;
    let hasPresentedLabels = false;
    function clear() {
        cached = indexedRoute = routeStroke = indexedFerries = ferryStroke = undefined;
        fadingUntil = undefined;
        hasPresentedLabels = false;
        streetMetrics = new WeakMap();
        previous.clear();
        placePreferences.clear();
        images.forEach(dropImage);
        images.clear();
        bitmaps.clear();
        previousRoute = routeKey = previousStreets = undefined;
        parts = [];
    }
    function guidance(route, at, nav, streets = []) {
        const turn = nav.instruction, metres = turn && turn.metres, text = nav.currentRoad || '';
        const nearby = Number.isFinite(metres) && metres >= 0 && metres <= 650;
        const next = nearby && turn.kind !== 'destinationManeuver' && turn.road &&
            roadTextKey(turn.road) !== roadTextKey(text) ? turn.road : '';
        const point = nearby && (turn.turnPoint || turn.exitPoint);
        const roundaboutExit = next && turn.roundaboutExit;
        const key = at ? JSON.stringify([at.latitude.toFixed(5), at.longitude.toFixed(5), metres, text, next,
            point && point.latitude, point && point.longitude, roundaboutExit]) : '';
        if (route !== previousRoute || key !== routeKey || next && !sameItems(streets, previousStreets)) {
            previousRoute = route; routeKey = key; previousStreets = streets;
            const current = text && Number.isFinite(metres) && (metres >= 20 || point);
            const progress = (current || next) && routeProgress(route, at);
            const junction = progress && point ? metresToJunction(route, progress, point, metres) : undefined;
            const until = junction === undefined ? metres : junction;
            parts = progress && current && until >= 20 ? currentSection(route, progress, until, text) : [];
            if (progress && next) {
                const after = roundaboutExit ? metresToRoundaboutExit(route, progress, roundaboutExit, metres) :
                    point ? junction : metres;
                if (after !== undefined) parts = parts.concat(nextRoadParts(route, progress, after, next, streets));
            }
        }
        return parts;
    }
    function streetWidth(cv, street, size) {
        const { text } = street, scale = cv.textScale;
        const saved = streetMetrics.get(street);
        if (saved && saved.scale === scale && saved.size === size && saved.text === text) return saved.width;
        const width = cv.textWidth(text, size);
        streetMetrics.set(street, { scale, size, text, width });
        return width;
    }
    function labelOpacity(id, zoom, min, max = Infinity) {
        const slack = previous.has(id) ? labelZoomBand : 0;
        if (zoom < min - slack || zoom >= max + slack) return 0;
        const fadeWidth = 2 * labelZoomBand;
        return Math.min(1, (zoom - (min - labelZoomBand)) / fadeWidth,
            (max + labelZoomBand - zoom) / fadeWidth);
    }
    function drawFrame(cv, { features, roads, box, projection, camera, dark, obstacles, markers, streets,
        routePixels, ferryPixels, detailReduction = 0, now }) {
        const key = cameraKey(camera, box) + ',' + cv.textScale;
        const pois = markers.filter(item => item.marker.ambient);
        if (!cached || cached.key !== key || cached.routePixels !== routePixels || cached.ferryPixels !== ferryPixels ||
            cached.detailReduction !== detailReduction ||
            !sameItems(features, cached.features) || !sameItems(roads, cached.roads) ||
            !sameItems(streets, cached.streets) || !sameItems(obstacles, cached.obstacles, sameObstacle) ||
            !sameItems(pois, cached.pois, samePoi)) {
            const positions = place(cv, features, roads, box, projection, camera.zoom, obstacles, pois, streets,
                routePixels, ferryPixels, detailReduction, now, cached);
            cached = { key, routePixels, ferryPixels, features, roads, streets, obstacles, pois, positions, detailReduction,
                projection, retiring: positions.filter(label => label.fadeOutAt !== undefined) };
        }
        paint(cv, cached.positions, dark, now);
    }
    function draw(cv, features, roads, box, projection, zoom, dark, obstacles, pois = [], streets = [], routePixels) {
        cached = undefined;
        paint(cv, place(cv, features, roads, box, projection, zoom, obstacles, pois, streets, routePixels), dark);
    }
    function place(cv, features, roads, box, projection, zoom, obstacles, pois, streets, routePixels, ferryPixels,
        detailReduction = 0, now, lastFrame) {
        const candidates = [], placements = [], landmarks = [];
        if (routePixels !== indexedRoute) {
            indexedRoute = routePixels;
            routeStroke = routePixels && routePixels.segments.length ? strokeOccupation(routePixels) : undefined;
        }
        if (ferryPixels !== indexedFerries) {
            indexedFerries = ferryPixels;
            ferryStroke = ferryPixels && strokeOccupation(ferryPixels);
        }
        const shieldDistance = 320 - 70 * Math.max(0, Math.min(1, (zoom - 14) / 2));
        const right = box.x + box.w, bottom = box.y + box.h;
        const inside = (x, y, margin) => x >= box.x + margin && x <= right - margin &&
            y >= box.y + margin && y <= bottom - margin;
        const municipalities = new Map(), placeNames = new Set(), localAliases = new Map();
        const parks = [], harbors = [], activities = [], sports = new Map(), sportGroups = new Map();
        for (const { marker } of pois) {
            if ((marker.glyph === 'amusement-park' || marker.glyph === 'park') && marker.name)
                parks.push({ id: marker.outdoorSite || marker.id, name: amusementParkName(marker.name), marker });
            if (marker.glyph === 'harbor' && marker.name)
                harbors.push({ id: marker.id, name: harborName(marker.name), marker });
            if (marker.glyph === 'sport' && marker.name) {
                const key = sportTitle(marker.name);
                if (!sports.has(key)) sports.set(key, []);
                sports.get(key).push({ marker, position: world(marker, 0) });
            }
            if (marker.glyph === 'industry' && marker.name) {
                const area = activityAreaName(marker.name);
                if (area) activities.push({ id: marker.id, area, marker });
            }
        }
        const nearbySite = point => {
            if (!point.name) return;
            const parkTitle = parks.length && amusementParkName(point.name);
            const harborTitle = harbors.length && harborName(point.name);
            if (activities.length && point.surface && point.surface.kind === 'industrial') {
                const area = activityAreaName(point.name);
                const matches = area && activities.filter(site => site.area.kind === area.kind &&
                    site.area.title === area.title && distance(site.marker, point) <= 150);
                if (matches && matches.length === 1) return matches[0].id;
            }
            const owner = (parkTitle && parks.find(site => site.name === parkTitle && distance(site.marker, point) <= 180)) ||
                (harborTitle && harbors.find(site => site.name === harborTitle && distance(site.marker, point) <= 100));
            return owner && owner.id;
        };
        for (const feature of features) {
            const style = feature.surface ? surfaceLabels[feature.surface.kind] :
                placeLabelStyle(feature.kind, feature.placeLevel, feature.populationClass);
            const minimum = style.min + detailReduction * (style.drivingReduction || 0);
            if (zoom < minimum - labelZoomBand || zoom >= style.max + labelZoomBand) continue;
            const id = feature.kind ? feature.region + ':' + feature.id :
                feature.name + ':' + Math.round(feature.latitude * 10000) + ':' + Math.round(feature.longitude * 10000);
            const opacity = labelOpacity(id, zoom, minimum, style.max);
            if (!opacity) continue;
            const p = projection.screen(feature);
            if (!feature.surface && (!p || !inside(p[0], p[1], 0))) continue;
            const centreDistance = p ? Math.hypot(p[0] - box.x - box.w / 2, p[1] - box.y - box.h / 2) : box.h / 2;
            const candidate = { id, text: feature.name, alternateName: feature.alternateName, p, opacity,
                priority: style.priority - centreDistance / 90,
                size: style.size, kind: feature.kind, surface: feature.surface, water: feature.surface && feature.surface.kind === 'water',
                parent: feature.kind === 'settlement' ? feature.region + ':' + feature.parent : undefined };
            if (feature.sportGround) {
                const sameTitle = sports.get(sportTitle(feature.name));
                // A similar name nearby is insufficient. Both anchors must
                // belong to the same connected BMW recreational surface.
                const matches = sameTitle && sameTitle.filter(({ marker, position }) =>
                    distance(marker, feature) <= 120 && feature.sportGround.some(mesh => containsSurface(mesh, position)));
                if (matches && matches.length === 1) {
                    const id = matches[0].marker.id;
                    if (!sportGroups.has(id)) sportGroups.set(id, []);
                    sportGroups.get(id).push(candidate);
                }
            } else if (!feature.kind || feature.kind === 'landmark') candidate.site = nearbySite(feature);
            if (feature.kind && feature.kind !== 'neighbourhood') placeNames.add(feature.name);
            if (feature.kind === 'municipality') municipalities.set(id, candidate);
            if (feature.kind === 'settlement' && feature.alternateName) {
                const alias = feature.region + ':' + feature.alternateName;
                if (!localAliases.has(alias)) localAliases.set(alias, []);
                localAliases.get(alias).push({ feature, candidate });
            }
            if (feature.nameKey) landmarks.push([feature.nameKey, candidate, feature]);
            candidates.push(candidate);
        }
        const linkedPlaces = new Map(), stableBonus = id => previous.has(id) ? 5 : 0;
        for (const candidate of candidates) {
            const municipality = municipalities.get(candidate.parent);
            if (municipality && (municipality.text === candidate.text ||
                municipality.alternateName === candidate.text && candidate.alternateName === municipality.text)) {
                if (!linkedPlaces.has(municipality.id)) linkedPlaces.set(municipality.id, []);
                linkedPlaces.get(municipality.id).push(candidate);
            }
        }
        // A missing anchor may be outside the panel or still in a tile response.
        // Remember the group's choice while the zoom stays in its transition band.
        const zoomPreference = zoom < 15.35 ? false : zoom >= 15.65 ? true : undefined;
        if (zoomPreference !== undefined)
            for (const id of placePreferences.keys()) placePreferences.set(id, zoomPreference);
        for (const [id, settlements] of linkedPlaces) {
            const municipality = municipalities.get(id);
            const prior = placePreferences.get(id);
            const preferSettlements = prior === undefined ? zoom >= 15.5 : prior;
            placePreferences.delete(id);
            placePreferences.set(id, preferSettlements);
            const group = [municipality].concat(settlements);
            for (const member of group) member.placeGroup = id;
            // Give the preferred anchors their normal priority. Reserve the
            // other anchor as a fallback without reserving any reading space.
            const preferred = preferSettlements ? settlements : [municipality];
            const highestFallback = Math.min(...preferred.map(member => member.priority + stableBonus(member.id))) - 1;
            for (const member of preferSettlements ? [municipality] : settlements)
                member.priority = Math.min(member.priority, highestFallback - stableBonus(member.id));
        }
        while (placePreferences.size > placePreferenceLimit) placePreferences.delete(placePreferences.keys().next().value);
        for (const [id, group] of sportGroups) if (group.length === 1) group[0].site = id;
        for (const { marker, x, y, lifted } of pois) {
            const selectedPlace = marker.selectedPlace;
            if (!marker.ambient || !selectedPlace && marker.secondaryAccess && marker.kind === 'parking' ||
                marker.glyph === 'motorway-exit' ||
                typeof marker.name !== 'string' || !marker.name.trim()) continue;
            const priority = { charge: 57, parking: 53, fuel: 49, poi: 44 }[marker.kind];
            const park = marker.glyph === 'park';
            const industry = marker.glyph === 'industry';
            const facility = !marker.secondaryAccess && (marker.glyph === 'airport' || marker.glyph === 'hospital');
            const namedSite = marker.scenic || marker.maritime || park || industry || facility ||
                marker.glyph === 'castle' || marker.glyph === 'golf';
            const siteId = marker.outdoorSite || marker.id;
            const id = 'poi:' + siteId;
            const opacity = selectedPlace ? 1 : labelOpacity(id, zoom, namedSite ? poiLabelStyle.namedSiteMin : poiLabelStyle.min) *
                (marker.opacity === undefined ? 1 : marker.opacity);
            if (!priority || !opacity || !inside(x, y, 0)) continue;
            const site = marker.glyph === 'amusement-park' || marker.glyph === 'harbor';
            const namePriority = (marker.priority ? marker.priority * .54 + 14 : priority) - (marker.secondaryAccess ? 8 : 0);
            const titleGroup = site || park || industry || marker.glyph === 'sport' ? siteId :
                marker.kind === 'parking' || marker.kind === 'poi' ? nearbySite(marker) : undefined;
            const text = marker.mapLabel || marker.name;
            candidates.push({ id, text, opacity, priority: selectedPlace ? poiLabelStyle.selectedPriority : site ? 74 : namePriority,
                site: titleGroup, size: poiLabelStyle.size,
                p: [x, y + (marker.category ? (lifted ? -64 : 34) : 39)], poi: true, selectedPlace,
                labelPin: selectedPlace || marker.glyph === 'shopping' || marker.glyph === 'town-hall' || site || namedSite ?
                    [x, y - (lifted ? 30 : 0)] : undefined });
        }
        for (const road of roads) {
            const shield = /^(?:AP|A|N|E)-\d{1,4}[A-Z]?$/.test(road.text);
            if (road.points) {
                const width = cv.textWidth(road.text, 15);
                for (const { run, length } of streetSections(road.points, projection, box, shield ? width + 14 : width + 18,
                    { maxDeviation: shield ? 0 : 6, maxRunDeviation: 6 })) {
                    candidates.push({ id: road.id, text: road.text, line: run, width, nameIds: road.nameIds,
                        priority: (road.next ? 124 : 115) + Math.min(length / 32, 6), size: 15, shield });
                }
            } else {
                const points = projection.segment(projection.ground(road.from), projection.ground(road.to));
                if (!points) continue;
                const length = Math.hypot(points[1][0] - points[0][0], points[1][1] - points[0][1]);
                candidates.push({ id: road.id, text: road.text, line: points,
                    priority: 115 + Math.min(length / 32, 6), size: 15, shield });
            }
        }
        const projections = new Map(), waterOwners = new Map(), junctionPixels = new Map();
        for (const street of streets) {
            const style = streetLabels[street.kind], shield = street.shield;
            if (!style) continue;
            const minimum = shield ? style.shieldMin : style.min + detailReduction * (style.drivingReduction || 0);
            const opacity = labelOpacity(street.id, zoom, minimum);
            if (!opacity) continue;
            const size = shield ? 14 : style.size, width = streetWidth(cv, street, size);
            if (!width || width > 225) continue;
            const old = previous.get(street.id);
            let projected = projections.get(street.id);
            if (!projected && old && old.anchor) {
                const anchor = projection.screen({ mercator: old.anchor });
                const label = anchor && old.label && projection.screen({ mercator: old.label });
                projected = { anchor, side: label && [label[0] - anchor[0], label[1] - anchor[1]] };
                projections.set(street.id, projected);
            }
            const minLength = shield ? 12 : width + 18;
            const maxDeviation = shield ? 0 : Math.min(size * .45, 6);
            const placement = { maxDeviation, maxRunDeviation: maxDeviation, keepCurves: !shield,
                anchor: projected && projected.anchor, margin: shield ? 4 : width / 2 + 8 };
            const junctions = street.junctions && street.junctions.map(point => {
                if (!junctionPixels.has(point)) junctionPixels.set(point, projection.screen(point));
                return junctionPixels.get(point);
            }).filter(Boolean);
            let weakestRun = Infinity;
            for (const { run, length, retained, nearest, curved, anchorShift } of streetSections(street.points, projection, box, minLength, placement)) {
                const side = projected && projected.side;
                const priority = style.priority + (shield ? 11 : 0) + Math.min(length / 55, 4) +
                    (retained !== undefined ? 5 - anchorShift / 5 : curved ? -5 : 0) - (nearest === undefined ? 0 : Math.min(anchorShift / 60, 3));
                candidates.push({ id: street.id, text: street.text, line: run, street: true, width, shield, size,
                    retained: shield ? retained : nearest, side, opacity,
                    curved, curveFallback: curved && retained === undefined,
                    junctions: junctions && junctions.length ? junctions : undefined,
                    water: style.water, road: shield ? undefined : street, source: street, priority });
                if (style.water) weakestRun = Math.min(weakestRun, priority);
            }
            if (landmarks.length && weakestRun < Infinity) {
                for (const key of street.aliases || [street.id]) {
                    const known = waterOwners.get(key);
                    if (!known || street.id < known.id) waterOwners.set(key, { id: street.id, priority: weakestRun });
                    else if (street.id === known.id) known.priority = Math.min(known.priority, weakestRun);
                }
            }
        }
        // The landmark is the original BMW fallback. Share one slot with the
        // line and let it place only if every suitable run loses its position.
        for (const [key, landmark, feature] of landmarks) {
            if (!feature.kind && !feature.surface && localAliases.size) {
                const region = key.slice(0, key.lastIndexOf(':'));
                const aliases = localAliases.get(region + ':' + landmark.text);
                const matches = aliases && aliases.filter(alias => distance(alias.feature, feature) <= 50);
                if (matches && matches.length === 1) {
                    const town = matches[0].candidate;
                    town.placeGroup = town.placeGroup || town.id;
                    landmark.placeGroup = town.placeGroup;
                    landmark.priority = Math.min(landmark.priority, town.priority + stableBonus(town.id) -
                        stableBonus(landmark.id) - 1);
                }
            }
            const line = waterOwners.get(key);
            if (!line) continue;
            landmark.id = line.id;
            landmark.priority = Math.min(landmark.priority, line.priority - 1);
        }
        candidates.sort((a, b) => b.priority + stableBonus(b.id) - a.priority - stableBonus(a.id) ||
            (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
        const layout = occupation(obstacles), roadSpace = occupation([]), placed = new Map(), repeat = new Map();
        const placedSites = new Set(), placedPlaces = new Set(), guidedStreetLabels = new Map(), straightSpace = new Set();
        let lastShields;
        for (const item of candidates) {
            if (!item.kind && !item.line && !item.poi && placeNames.has(item.text)) continue;
            if (item.site && placedSites.has(item.site) || item.placeGroup && placedPlaces.has(item.placeGroup)) continue;
            const { id, text, size, shield, road } = item;
            const guidedStreet = road && guidedStreetLabels.get(road.id);
            const canRepeat = item.street && shield;
            if (placed.has(id) && !canRepeat || item.curveFallback && straightSpace.has(id)) continue;
            const width = item.width || cv.textWidth(text, size);
            if (!width || width > (item.surface ? 280 : 225)) continue;
            const minDistance = canRepeat ? shieldDistance : Math.max(150, width + 60);
            const distanceSquare = minDistance * minDistance;
            let repeats = repeat.get(text);
            // All shield positions lie on this straight run. If both endpoints
            // are inside one exclusion circle, no position can be used.
            if (canRepeat && repeats && repeats.some(point =>
                closerThan(item.line[0][0], item.line[0][1], point, distanceSquare) &&
                closerThan(item.line[1][0], item.line[1][1], point, distanceSquare))) continue;
            const old = previous.get(id), previousRotation = old && old.rotation;
            const retained = item.surface && old && old.label && projection.screen({ mercator: old.label });
            let clearance = item.line && routeStroke ?
                Math.max(streetLabelOffset + 6, routePixels.padding + (size + 7) / 2 + 3) : 0;
            const surface = item.surface && namedSurfacePositions(item, projection, box, width, retained);
            const positions = surface ? [] : item.street && shield ? shieldCandidates(item.line, width, item.retained) :
                item.line ? lineCandidates(item.line[0], item.line[1], width + (shield ? 14 : 0), item.retained, item.side,
                    item.street ? streetLabelOffsets : undefined, previousRotation) :
                    pointOffsets.map(([dx, dy]) => [item.p[0] + dx, item.p[1] + dy, 0]);
            if (item.labelPin) {
                const [x, y] = item.labelPin, lateral = width / 2 + 40;
                positions.splice(1, 0, [x, y + (item.p[1] < y ? 34 : -34), 0],
                    [x - lateral, y, 0], [x + lateral, y, 0]);
            }
            const offset = !item.street && !item.surface && old && old.offset;
            if (clearance && offset > 0 && offset >= positions.length) {
                positions.push(...lineAlternatives(item, width, clearance, previousRotation));
                clearance = 0;
            }
            const twoSides = item.street && !shield && !item.water;
            const order = streetPositionOrder(positions, item.junctions, width, size, twoSides);
            if (offset > 0 && positions[offset]) order.unshift(order.splice(offset, 1)[0]);
            // A second side bypasses the vehicle, panels and clips. It must not
            // turn an otherwise legible group into two packed rows of names.
            const initialCount = positions.length;
            let preferredSideHasSpace = false;
            for (let cursor = 0; surface || cursor < order.length || clearance; cursor++) {
                if (!surface && cursor === order.length) {
                    const alternatives = lineAlternatives(item, width, clearance, previousRotation);
                    if (!alternatives.length) break;
                    for (const point of alternatives) {
                        order.push(positions.length);
                        positions.push(point);
                    }
                    clearance = 0;
                }
                const next = surface && surface.next();
                if (next && next.done) break;
                const i = surface ? cursor : order[cursor];
                const sideCandidate = twoSides && i < initialCount;
                const preferred = sideCandidate && positions[i][3] * positions[0][3] > 0;
                if (sideCandidate && preferredSideHasSpace && !preferred) continue;
                const [x, y, angle, lateral = 0, axis = angle] = next ? next.value : positions[i], rotation = shield ? 0 : angle;
                if (guidedStreet && closerThan(x, y, guidedStreet, 280 * 280)) continue;
                if (repeats && repeats.some(p => closerThan(x, y, p, distanceSquare) &&
                    (!road || !p.road || sameNamedRoad(road, p.road)))) continue;
                const shape = rectangle(x, y, width + (shield ? 22 : 14), size + 8, rotation);
                const edgeDistance = labelClearance(shape, width, size, item.street && !shield, box, right, bottom);
                if (!(edgeDistance >= 0)) continue;
                const edgeOpacity = item.street && edgeDistance < streetEdgeFade ? smoothFade(edgeDistance / streetEdgeFade) : 1;
                if (!edgeOpacity) continue;
                // Keep point and surface labels away from the ferry across
                // dash gaps. Line labels already follow their own feature.
                if (!item.line && ferryStroke && ferryStroke.occupied(shape)) continue;
                if (routeStroke) {
                    const ink = item.surface ? shape : rectangle(x, y, width + (shield ? 14 : 6), shield ? 20 : size + 7, rotation);
                    if (routeStroke.occupied(ink)) continue;
                }
                const occupied = layout.occupied(shape);
                const straight = item.street && !item.curved && !shield;
                if ((preferred && !preferredSideHasSpace || straight && !straightSpace.has(id)) &&
                    (!occupied || !layout.fixed.some(other => crosses(shape, other)))) {
                    if (preferred) preferredSideHasSpace = true;
                    if (straight) straightSpace.add(id);
                }
                if (occupied) continue;
                // Reserve reading space around a road label without imposing a limit across the panel.
                const spacing = item.line && rectangle(x, y, Math.max(shield ? 76 : 126, 2 * shape.a + 14),
                    Math.max(shield ? 46 : 68, 2 * shape.b + 14), rotation);
                if (item.street && roadSpace.crowded(spacing)) continue;
                if (!repeats) repeat.set(text, repeats = []);
                repeats.push({ x, y, road });
                layout.add(shape);
                if (spacing) roadSpace.add(spacing);
                const { opacity = 1 } = item;
                let fadeAt, fadeFrom;
                // A reference can occupy several stretches of the same road.
                // Keep its placement anchor by road ID and its fades by stretch.
                if (canRepeat && hasPresentedLabels && Number.isFinite(now)) {
                    if (!lastShields) lastShields = projectedShields(lastFrame, projection);
                    const earlier = lastShields.get(text);
                    const nearby = earlier && earlier.find(point => closerThan(x, y, point, relocationDistance ** 2));
                    if (nearby && nearby.label.fadeOutAt === undefined) {
                        ({ fadeAt, fadeFrom } = nearby.label);
                    } else {
                        fadeAt = now;
                        if (nearby) fadeFrom = Math.min(1, transitionAlpha(nearby.label, now) * nearby.label.opacity /
                            (opacity * edgeOpacity));
                    }
                }
                if (!placed.has(id)) {
                    let anchor, label;
                    if (item.street && projection.toWorld) {
                        anchor = projection.toWorld([x - lateral * Math.sin(axis), y + lateral * Math.cos(axis)])
                            .map(value => value / projection.scale);
                    }
                    if ((lateral || item.surface) && projection.toWorld) label = projection.toWorld([x, y]).map(value => value / projection.scale);
                    if (!canRepeat && (item.street || !item.line) && Number.isFinite(now)) {
                        if (old) {
                            fadeAt = old.fadeAt; fadeFrom = old.fadeFrom;
                            if (!shield && old.label) {
                                const prior = projection.screen({ mercator: old.label });
                                if (!prior || Math.hypot(x - prior[0], y - prior[1]) > relocationDistance) {
                                    fadeAt = now; fadeFrom = undefined;
                                }
                            }
                        } else if (hasPresentedLabels) {
                            fadeAt = now;
                            const returning = lastFrame && lastFrame.retiring.find(entry => {
                                if (entry.item.id !== id) return false;
                                const prior = projection.screen({ mercator: entry.departureWorld });
                                return prior && Math.hypot(x - prior[0], y - prior[1]) <= relocationDistance;
                            });
                            if (returning) fadeFrom = Math.min(1, transitionAlpha(returning, now) * returning.opacity /
                                ((item.opacity === undefined ? 1 : item.opacity) * edgeOpacity));
                        }
                    }
                    placed.set(id, { offset: i, anchor, label, fadeAt, fadeFrom, rotation });
                }
                placements.push({ item, x, y, width, rotation, fadeAt, fadeFrom, opacity: opacity * edgeOpacity });
                if (item.nameIds) for (const nameId of item.nameIds) guidedStreetLabels.set(nameId, { x, y });
                if (item.site) placedSites.add(item.site);
                if (item.placeGroup) placedPlaces.add(item.placeGroup);
                break;
            }
        }
        if (lastFrame && lastFrame.projection.toWorld && projection.screen && Number.isFinite(now)) {
            let sources, added = 0;
            for (const old of lastFrame.positions) {
                if (added === retiringStreetLimit) break;
                const { street, shield, id, text, road } = old.item;
                if (!street || !shield && placed.has(id)) continue;
                const namesakes = repeat.get(text);
                // A replacement on the same road owns the name. A distinct
                // street can keep fading at its own position if space allows.
                if (!shield && namesakes && namesakes.some(label => !road || !label.road || sameNamedRoad(road, label.road))) continue;
                if (!sources) sources = new Set(streets);
                // A lost source or different map product cannot leave an old name visible.
                if (!sources.has(old.item.source)) continue;
                const departing = old.fadeOutAt !== undefined;
                const fadeOutAt = departing ? old.fadeOutAt : now;
                if (now - fadeOutAt >= labelFadeDuration) continue;
                const opacity = departing ? old.opacity : old.opacity * transitionAlpha(old, now);
                if (!opacity) continue;
                const pose = reprojectLabel(old, lastFrame.projection, projection);
                if (!pose) continue;
                const { x, y, rotation } = pose;
                if (shield && namesakes && namesakes.some(label => closerThan(x, y, label, shieldDistance ** 2))) continue;
                const shape = rectangle(x, y, old.width + (shield ? 22 : 14), old.item.size + 8, rotation);
                if (labelClearance(shape, old.width, old.item.size, !shield, box, right, bottom) < 0 ||
                    layout.occupied(shape) || routeStroke && routeStroke.occupied(shape)) continue;
                layout.add(shape);
                placements.push(Object.assign({}, old, pose, { opacity, fadeOutAt }));
                added++;
            }
        }
        previous = placed;
        if (placements.length) hasPresentedLabels = true;
        return placements;
    }
    function paint(cv, placements, dark, now) {
        fadingUntil = undefined;
        const labels = (dark ? night : day).label;
        for (const placement of placements) {
            const { item, x, y, width, rotation, fadeAt, fadeOutAt } = placement;
            const started = fadeOutAt === undefined ? fadeAt : fadeOutAt, elapsed = now - started;
            if (elapsed >= 0 && elapsed < labelFadeDuration)
                fadingUntil = Math.max(fadingUntil || 0, started + labelFadeDuration + finalFrameGrace);
            const opacity = placement.opacity * transitionAlpha(placement, now);
            if (!opacity) continue;
            const { text, size, shield } = item;
            const ink = item.water ? labels.water : item.street ? labels.muted :
                item.poi && !item.selectedPlace ? labels.poi : item.line ? labels.route : labels.ink;
            if (opacity < 1) cv.alpha(opacity);
            if (shield) {
                const hue = /^E-/.test(text) ? roadShieldColors.european : /^N-/.test(text) ? roadShieldColors.national :
                    /^(?:A|AP)-/.test(text) ? roadShieldColors.motorway : roadShieldColors.regional;
                cv.roundRect(x - width / 2 - 7, y - 10, width + 14, 20, 4, hue);
                cv.text(text, x, y + size * .29, size, labels.shieldInk, centre);
            } else if (rotation) {
                const bitmapKey = [text, width, size, ink, dark].join(':');
                const key = bitmapKey + ':' + rotation;
                let image = images.get(key);
                if (image) images.delete(key);
                else {
                    let bitmap = bitmaps.get(bitmapKey);
                    if (bitmap) bitmaps.delete(bitmapKey);
                    else bitmap = labelBitmap(text, width, size, ink, labels.halo);
                    bitmaps.set(bitmapKey, bitmap);
                    if (bitmaps.size > 16) bitmaps.delete(bitmaps.keys().next().value);
                    image = rotatedLabel(bitmap, rotation);
                }
                images.set(key, image);
                cv.image(image, x - image.anchorX, y - image.anchorY, image.w / 2, image.h / 2, 0);
            } else haloText(cv, text, x, y, size, ink, labels.halo);
            if (opacity < 1) cv.alpha(1);
        }
        // Keep every bitmap used by this frame while trimming the idle cache.
        for (const [key, image] of images) {
            if (images.size <= 32) break;
            if (cv.images && cv.images.has(image.imageId)) continue;
            dropImage(image);
            images.delete(key);
        }
    }
    return { draw, drawFrame, clear, guidance,
        moving: now => now <= fadingUntil && now >= fadingUntil - labelFadeDuration - finalFrameGrace };
}

module.exports = { createMapLabels, currentRoadParts, lineCandidates, streetSections, rectangle, crosses };
