'use strict';

const { world } = require('./navigation-map');

const waterKinds = new Set(['water', 'canal', 'coastalWater']);
const greenKinds = new Set(['park', 'woodland', 'protected', 'recreation', 'golfCourse']);
const waterName = /^(?:(?:l['’])?(?:mar|lago|laguna|embalse|embassament|estany|albufera|pantano|pantà|canal)|s['’]albufera)(?:\s|$)/i;
const coastalName = /^(?:badia|bah[ií]a|golfo)\s/i;
const reservoirName = /^(?:embalse|embassament|pantano|pantà)\s+(?:del?\s+|d['’])(.+)$/i;
const greenName = /^(?:(?:antiguos?\s+)?jard(?:[ií]n(?:es|s)?|[ií])|parc|parque)\s/i;
const industrialName = /^(?:(?:pol[ií]gono?|parque|parc)\s+(?:industrial|empresarial|tecnol[oòó]gic[oa]?)\b|p\.\s*i\.\s)/i;
const sportName = /^(?:estadi(?:o)?|polideportiv[ou]|camp(?:o)? de f[uú]tbol|pabell[oó]n|pavell[oó])\s/i;
const protectedName = /^(?:sierra|serra)\s+(?:del?\s+|d['’])/i;
const maxSurfaceVertices = 4096;
const coastalAnchorRadius = 70;

function relativePoint([x, y], [centreX, centreY]) {
    return [(x - centreX + 384) % 256 - 128, y - centreY];
}

function cross(a, b) { return a[0] * b[1] - a[1] * b[0]; }

function containsSurface(mesh, point) {
    const limits = mesh.bounds;
    if (limits) {
        const [left, top, right, bottom] = limits, width = right - left;
        const x = (point[0] - left + 384) % 256 - 128;
        if (point[1] < top || point[1] > bottom || width <= 128 && (x < 0 || x > width)) return false;
    }
    const points = mesh.points;
    let a = relativePoint(points[0].mercator, point), b = relativePoint(points[1].mercator, point);
    for (let i = 2; i < points.length; i++) {
        const c = relativePoint(points[i].mercator, point);
        const u = cross(a, b), v = cross(b, c), w = cross(c, a);
        if (Math.abs(u + v + w) > 1e-18 && (u >= 0 && v >= 0 && w >= 0 || u <= 0 && v <= 0 && w <= 0)) return true;
        a = b; b = c;
    }
    return false;
}

function vertexKey(point) {
    return (point.mercator[0] % 256) + ':' + point.mercator[1];
}

function connectedSurface(seed, meshes, indices, components) {
    if (components.has(seed)) return components.get(seed);
    const key = seed.kind + ':' + seed.level;
    let index = indices.get(key);
    if (!index) {
        index = new Map();
        for (const mesh of meshes) {
            if (mesh.kind !== seed.kind || mesh.level !== seed.level) continue;
            for (const point of new Set(mesh.points.map(vertexKey))) {
                if (!index.has(point)) index.set(point, []);
                index.get(point).push(mesh);
            }
        }
        indices.set(key, index);
    }
    const joined = new Set([seed]), queue = [seed], points = [];
    let vertices = seed.points.length;
    // Two shared vertices are required. A point contact cannot join separate places.
    for (let i = 0; i < queue.length; i++) {
        const mesh = queue[i], hits = new Set();
        if (points.length) points.push(null);
        points.push(...mesh.points);
        if (queue.length >= 32) continue;
        for (const point of new Set(mesh.points.map(vertexKey))) for (const adjacent of index.get(point)) {
            if (joined.has(adjacent) || queue.length >= 32) continue;
            if (hits.has(adjacent)) {
                if (vertices + adjacent.points.length > maxSurfaceVertices) continue;
                joined.add(adjacent);
                queue.push(adjacent);
                vertices += adjacent.points.length;
            } else hits.add(adjacent);
        }
    }
    const component = { points, meshes: queue };
    for (const mesh of joined) components.set(mesh, component);
    return component;
}

function mergeReservoirNames(features) {
    const bySurface = new Map(), duplicates = new Set();
    for (const feature of features) {
        const reservoir = feature.surface && feature.surface.reservoir;
        if (!reservoir) continue;
        const points = feature.surface.points;
        let names = bySurface.get(points);
        if (!names) {
            names = new Map();
            bySurface.set(points, names);
        }
        // A shared native anchor, title and mesh are all required to join aliases.
        const key = feature.latitude + ':' + feature.longitude + ':' + reservoir;
        const previous = names.get(key);
        if (!previous || (feature.nameKey || feature.name) < (previous.nameKey || previous.name)) {
            if (previous) duplicates.add(previous);
            names.set(key, feature);
        } else duplicates.add(feature);
    }
    return duplicates.size ? features.filter(feature => !duplicates.has(feature)) : features;
}

function matchSurfaceNames(features, tiles) {
    const water = [], green = [], industrial = [], indices = new Map(), components = new Map();
    for (const tile of tiles) for (const mesh of tile.terrain) {
        if (mesh.points.length < 3 || mesh.points.length > maxSurfaceVertices) continue;
        if (waterKinds.has(mesh.kind)) water.push(Object.assign({ level: tile.level }, mesh));
        else if (greenKinds.has(mesh.kind)) green.push(Object.assign({ level: tile.level }, mesh));
        else if (mesh.kind === 'industrialCommercial') industrial.push(Object.assign({ level: tile.level }, mesh));
    }
    const matched = features.map(feature => {
        if (feature.kind) return feature;
        const protectedArea = protectedName.test(feature.name), coastal = coastalName.test(feature.name);
        const sports = sportName.test(feature.name);
        const meshes = coastal || waterName.test(feature.name) ? water :
            industrialName.test(feature.name) ? industrial : protectedArea || sports || greenName.test(feature.name) ? green : null;
        if (!meshes || !meshes.length) return feature;
        const point = world(feature, 0);
        // Prefer the finest covering mesh. Terrain arrives ordered by level.
        for (let i = meshes.length - 1; i >= 0; i--) {
            const mesh = meshes[i];
            if (protectedArea && mesh.kind !== 'protected' || coastal && mesh.kind !== 'coastalWater' ||
                sports && mesh.kind !== 'recreation') continue;
            if (!containsSurface(mesh, point)) continue;
            if (meshes === industrial) return Object.assign({}, feature, { surface: { kind: 'industrial' } });
            const reservoir = meshes === water && reservoirName.exec(feature.name);
            const component = connectedSurface(mesh, meshes, indices, components);
            if (sports) return Object.assign({}, feature, { sportGround: component.meshes });
            return Object.assign({}, feature, {
                surface: { kind: meshes === water ? 'water' : mesh.kind === 'protected' ? 'protected' : 'green',
                    points: component.points, coastal, reservoir: reservoir ? reservoir[1].normalize('NFC').toLowerCase() : undefined }
            });
        }
        return feature;
    });
    return mergeReservoirNames(matched);
}

function mergeSpans(ranges) {
    ranges.sort((a, b) => a[0] - b[0]);
    let length = 0;
    for (const range of ranges) {
        const last = ranges[length - 1];
        if (last && last[1] + .01 >= range[0]) last[1] = Math.max(last[1], range[1]);
        else ranges[length++] = range;
    }
    ranges.length = length;
}

function edgeX(p, q, y) {
    return p[0] + (q[0] - p[0]) * (y - p[1]) / (q[1] - p[1]);
}

function surfaceTriangles(points, box) {
    const triangles = [];
    for (let i = 2; i < points.length; i++) {
        let a = points[i - 2], b = points[i - 1], c = points[i];
        if (!a || !b || !c) continue;
        if (a[1] > b[1]) { const p = a; a = b; b = p; }
        if (b[1] > c[1]) { const p = b; b = c; c = p; }
        if (a[1] > b[1]) { const p = a; a = b; b = p; }
        if (c[1] < box.y || a[1] > box.y + box.h) continue;
        const left = Math.min(a[0], b[0], c[0]), right = Math.max(a[0], b[0], c[0]);
        if (right < box.x || left > box.x + box.w) continue;
        const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
        if (Math.abs(area) >= 1e-6) triangles.push({ a, b, c, left, right, direction: Math.sign(area) });
    }
    return triangles;
}

function surfaceSpans(triangles, centres, halfHeight) {
    const scans = new Map();
    for (const y of centres) for (const offset of [-halfHeight, 0, halfHeight]) scans.set(y + offset, []);
    const rows = [...scans.keys()].sort((a, b) => a - b);
    for (const { a, b, c } of triangles) {
        if (c[1] < rows[0] || a[1] > rows[rows.length - 1]) continue;
        for (const y of rows) {
            if (y < a[1]) continue;
            if (y > c[1]) break;
            const x = edgeX(a, c, y);
            // At a flat bottom the lower edge has zero height. Use the other
            // edge to recover the second endpoint of that scan line.
            const other = y < b[1] || b[1] === c[1] ? edgeX(a, b, y) : edgeX(b, c, y);
            if (x !== other) scans.get(y).push(x < other ? [x, other] : [other, x]);
        }
    }
    for (const ranges of scans.values()) mergeSpans(ranges);
    return scans;
}

function polygonArea(points) {
    const [x, y] = points[0];
    let area = 0;
    for (let i = 2; i < points.length; i++) {
        const p = points[i - 1], q = points[i];
        area += (p[0] - x) * (q[1] - y) - (p[1] - y) * (q[0] - x);
    }
    return Math.abs(area) / 2;
}

function subtractTriangle(polygon, triangle, remaining) {
    const { a, b, c, direction } = triangle, vertices = [a, b, c];
    const start = remaining.length;
    let piece = polygon;
    for (let i = 0; i < 3; i++) {
        const p = vertices[i], q = vertices[(i + 1) % 3];
        const dx = (q[0] - p[0]) * direction, dy = (q[1] - p[1]) * direction;
        const sides = piece.map(([x, y]) => dx * (y - p[1]) - dy * (x - p[0]));
        if (sides.every(side => side >= 0)) continue;
        if (sides.every(side => side <= 0)) {
            piece = null;
            break;
        }
        const inside = [], outside = [];
        for (let j = 0, k = piece.length - 1; j < piece.length; k = j++) {
            if (sides[k] * sides[j] < 0) {
                const from = piece[k], to = piece[j], f = sides[k] / (sides[k] - sides[j]);
                const point = [from[0] + (to[0] - from[0]) * f, from[1] + (to[1] - from[1]) * f];
                inside.push(point);
                outside.push(point);
            }
            if (sides[j] >= 0) inside.push(piece[j]);
            if (sides[j] <= 0) outside.push(piece[j]);
        }
        if (outside.length > 2 && polygonArea(outside) > 1e-6) remaining.push(outside);
        if (inside.length < 3 || polygonArea(inside) <= 1e-6) {
            piece = null;
            break;
        }
        piece = inside;
    }
    if (!piece) {
        // The triangle missed this fragment. Keep the original polygon
        // instead of accumulating splits along the extended edges.
        remaining.length = start;
        remaining.push(polygon);
    }
}

function coversLabel(triangles, left, top, right, bottom) {
    let uncovered = [[[left, top], [right, top], [right, bottom], [left, bottom]]];
    let work = 0;
    // Subtract the union. Adding clipped areas could count overlapping
    // triangles twice and incorrectly accept a rectangle over a hole.
    for (const triangle of triangles) {
        if (triangle.right <= left || triangle.left >= right || triangle.c[1] <= top || triangle.a[1] >= bottom) continue;
        work += uncovered.length;
        if (work > 1024) return false;
        const remaining = [];
        for (const polygon of uncovered) subtractTriangle(polygon, triangle, remaining);
        if (!remaining.length) return true;
        uncovered = remaining;
    }
    return false;
}

function intersect(first, second) {
    const result = [];
    let i = 0, j = 0;
    while (i < first.length && j < second.length) {
        const a = first[i], b = second[j], left = Math.max(a[0], b[0]), right = Math.min(a[1], b[1]);
        if (left <= right) result.push([left, right]);
        if (a[1] < b[1]) i++; else j++;
    }
    return result;
}

function projectSurface(points, projection) {
    const screen = points.map(point => point && projection.screen(point));
    if (!screen.some((point, index) => !point && points[index])) return screen;
    const ground = [];
    for (let i = 2; i < points.length; i++) {
        if (!points[i - 2] || !points[i - 1] || !points[i]) continue;
        const visible = Number(!!screen[i - 2]) + Number(!!screen[i - 1]) + Number(!!screen[i]);
        if (!visible || visible === 3) continue;
        // Complete triangles remain in their original strips. Add only the
        // visible part of triangles clipped by the same plane as the terrain.
        const triangle = [i - 2, i - 1, i].map(j => ground[j] || (ground[j] = projection.ground(points[j])));
        const clipped = projection.clipTriangle(triangle);
        if (clipped.length >= 3) screen.push(null, ...clipped);
    }
    return screen;
}

function* surfacePositions(surface, anchor, projection, box, width, height, retained) {
    if (surface.coastal && !anchor) return;
    if (!surface.points) {
        // The industrial mesh verifies the native point. Adjacent parcels can
        // share its BMD class without sharing its name.
        if (anchor) yield [anchor[0], anchor[1], 0];
        return;
    }
    const pad = 7, halfWidth = width / 2, halfHeight = height / 2;
    const minY = box.y + pad + halfHeight, maxY = box.y + box.h - pad - halfHeight;
    const minX = box.x + pad, maxX = box.x + box.w - pad;
    const result = [], distant = [], rows = new Set();
    if (minY > maxY || minX + width > maxX) return;
    const points = projectSurface(surface.points, projection);
    const outside = !anchor || anchor[1] < minY || anchor[1] > maxY || anchor[0] < minX || anchor[0] > maxX;
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (const point of points) if (point) {
        left = Math.min(left, point[0]); right = Math.max(right, point[0]);
        top = Math.min(top, point[1]); bottom = Math.max(bottom, point[1]);
    }
    left = Math.max(minX, left); right = Math.min(maxX, right);
    top = Math.max(minY, top); bottom = Math.min(maxY, bottom);
    if (left + width > right || top > bottom) return;
    const triangles = surfaceTriangles(points, box);
    const reference = outside ? [anchor && anchor[0] >= left && anchor[0] <= right ? anchor[0] : (left + right) / 2,
        anchor && anchor[1] >= top && anchor[1] <= bottom ? anchor[1] : (top + bottom) / 2] : anchor;
    const preferred = retained && retained[0] >= left && retained[0] <= right && retained[1] >= top && retained[1] <= bottom ?
        retained : reference;
    function tryRows(choices) {
        const centres = [];
        for (const [choice, local] of choices) {
            const y = Math.max(minY, Math.min(maxY, choice));
            if (rows.has(y)) continue;
            rows.add(y);
            centres.push([y, local]);
        }
        if (!centres.length) return;
        // The three rows locate candidates. The whole text box must still
        // fit the surface before a candidate is yielded.
        const spans = surfaceSpans(triangles, centres.map(([y]) => y), halfHeight);
        for (const [y, local] of centres) {
            const middle = intersect(spans.get(y - halfHeight), spans.get(y));
            const inside = intersect(middle, spans.get(y + halfHeight));
            for (const [left, right] of inside) {
                const from = Math.max(left, minX) + halfWidth, to = Math.min(right, maxX) - halfWidth;
                if (from > to) continue;
                const xs = new Set([Math.max(from, Math.min(to, preferred[0])), (from + to) / 2, from, to]);
                for (const x of xs) {
                    const positions = local && Math.abs(x - reference[0]) > 145 ? distant : result;
                    positions.push([x, y, 0]);
                }
            }
        }
    }
    const choices = [0, -22, 22, -44, 44, -70, 70].map(dy => [reference[1] + dy, !outside]);
    if (preferred !== reference) choices.unshift([preferred[1], false]);
    function distance([x, y]) {
        const dx = x - preferred[0], dy = y - preferred[1];
        return dx * dx + dy * dy;
    }
    function* fitting(positions) {
        for (const [x, y, angle] of positions.sort((a, b) => distance(a) - distance(b))) {
            // Coastal strips often span several named features. Keep the
            // label near the native named point within the verified water.
            if (surface.coastal && Math.hypot(x - anchor[0], y - anchor[1]) > coastalAnchorRadius) continue;
            if (coversLabel(triangles, x - halfWidth, y - halfHeight, x + halfWidth, y + halfHeight)) yield [x, y, angle];
        }
    }
    tryRows(choices);
    let found = false;
    for (const position of fitting(result)) {
        found = true;
        yield position;
    }
    if (!found) {
        result.length = 0;
        result.push(...distant);
        tryRows([.14, .28, .5, .72, .86].map(portion => [top + portion * (bottom - top), false]));
        yield* fitting(result);
    }
}

module.exports = { matchSurfaceNames, surfacePositions, containsSurface };
