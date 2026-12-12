'use strict';

const { world } = require('./navigation-map');
const { roadOrder } = require('./map-style');
const streetKinds = new Set(roadOrder.slice(1));
const armSeparation = Math.cos(25 * Math.PI / 180);
const maxLevelCrossings = 48;
const maxLevelSegmentsPerTile = 640;
const vertexEpsilon = 1e-8;
const registrations = new WeakMap();
const empty = [];

function fractions(a, b, c, d, minSine) {
    const ux = b[0] - a[0], uy = b[1] - a[1], vx = d[0] - c[0], vy = d[1] - c[1];
    const winding = ux * vy - uy * vx;
    if (!winding || Math.abs(winding) < minSine * Math.hypot(ux, uy) * Math.hypot(vx, vy)) return;
    const dx = c[0] - a[0], dy = c[1] - a[1];
    const t = (dx * vy - dy * vx) / winding, s = (dx * uy - dy * ux) / winding;
    if (Math.min(t, s) >= -vertexEpsilon && Math.max(t, s) <= 1 + vertexEpsilon) return [t, s];
}

function inWindow(longitude, latitude, bounds) {
    return !bounds || longitude >= bounds.west && longitude <= bounds.east && latitude >= bounds.south && latitude <= bounds.north;
}

function mergeLevel(previous, level) {
    return previous === undefined || previous === level ? level : null;
}

function markedSegments(roads, bounds) {
    const segments = [];
    for (const road of roads) {
        const points = road.points, levels = [], between = [];
        for (const [index, level] of road.levelPoints || empty) levels[index] = mergeLevel(levels[index], level);
        for (const [from, to, level] of road.levelRanges || empty) {
            for (let i = from; i <= to; i++) {
                levels[i] = mergeLevel(levels[i], level);
                if (i < to) between[i] = mergeLevel(between[i], level);
            }
        }
        for (let i = 0; i + 1 < points.length; i++) {
            const start = levels[i], end = levels[i + 1], inside = between[i];
            if (!Number.isInteger(inside) && !Number.isInteger(start) && !Number.isInteger(end)) continue;
            const a = [points[i].longitude, points[i].latitude], b = [points[i + 1].longitude, points[i + 1].latitude];
            const west = Math.min(a[0], b[0]), east = Math.max(a[0], b[0]);
            const south = Math.min(a[1], b[1]), north = Math.max(a[1], b[1]);
            if (bounds && (east < bounds.west || west > bounds.east || north < bounds.south || south > bounds.north)) continue;
            segments.push({ road, index: i, a, b, start, end, inside, west, east, south, north });
            if (segments.length > maxLevelSegmentsPerTile) return empty;
        }
    }
    return segments;
}

function atLevel(segment, part) {
    if (part <= vertexEpsilon) return segment.start;
    if (part >= 1 - vertexEpsilon) return segment.end;
    return segment.inside;
}

function rangeCrossings(roads, bounds, add) {
    if (!roads.some(road => road.levelRanges)) return;
    const segments = markedSegments(roads, bounds).sort((a, b) => a.west - b.west);
    for (let i = 0; i < segments.length; i++) {
        const a = segments[i];
        for (let j = i + 1; j < segments.length; j++) {
            const b = segments[j];
            if (b.west > a.east) break;
            if (a.road === b.road || !Number.isInteger(a.inside) && !Number.isInteger(b.inside) ||
                a.north < b.south || a.south > b.north) continue;
            const hit = fractions(a.a, a.b, b.a, b.b, .12);
            if (!hit) continue;
            let [t, s] = hit;
            t = t <= vertexEpsilon ? 0 : t >= 1 - vertexEpsilon ? 1 : t;
            s = s <= vertexEpsilon ? 0 : s >= 1 - vertexEpsilon ? 1 : s;
            const levelA = atLevel(a, t), levelB = atLevel(b, s);
            if (!Number.isInteger(levelA) || !Number.isInteger(levelB) || levelA === levelB) continue;
            const pa = a.index + t, pb = b.index + s;
            if (!pa || pa >= a.road.points.length - 1 || !pb || pb >= b.road.points.length - 1) continue;
            const longitude = a.a[0] + (a.b[0] - a.a[0]) * t, latitude = a.a[1] + (a.b[1] - a.a[1]) * t;
            const point = { longitude, latitude };
            if (!inWindow(longitude, latitude, bounds)) continue;
            add(point, a.road, pa, levelA);
            add(point, b.road, pb, levelB);
        }
    }
}

function levelCrossings(tiles, bounds) {
    const shared = new Map(), result = [];
    function add(point, road, position, level) {
        const key = point.longitude.toFixed(8) + ',' + point.latitude.toFixed(8);
        let group = shared.get(key);
        if (!group) shared.set(key, group = new Map());
        const previous = group.get(road);
        if (previous && Math.abs(previous.position - position) < vertexEpsilon && previous.level === level) return;
        const index = Math.floor(position), exact = index === position;
        const points = [road.points[exact ? index - 1 : index], point, road.points[index + 1]];
        group.set(road, { position, level: previous ? null : level, kind: road.kind, points });
    }
    for (const roads of tiles.values()) {
        const marked = [];
        for (const road of roads) {
            if (road.structure || !road.levelPoints && !road.levelRanges) continue;
            marked.push(road);
            for (const [index, mark] of road.levelPoints || empty) {
                const point = road.points[index];
                if (!inWindow(point.longitude, point.latitude, bounds)) continue;
                let level = mark;
                for (const [from, to, specified] of road.levelRanges || empty)
                    if (index >= from && index <= to) level = mergeLevel(level, specified);
                add(point, road, index, level);
            }
        }
        rangeCrossings(marked, bounds, add);
    }
    for (const group of shared.values()) {
        if (group.size !== 2) continue;
        const [a, b] = group.values();
        if (!Number.isInteger(a.level) || !Number.isInteger(b.level) || a.level === b.level) continue;
        const [upper, lower] = a.level > b.level ? [a, b] : [b, a];
        const centre = upper.points[1], spread = [];
        for (const edge of [upper, lower]) for (const point of [edge.points[0], edge.points[2]]) {
            const x = point.longitude - centre.longitude, y = point.latitude - centre.latitude;
            if (x || y) spread.push({ angle: Math.atan2(y, x * Math.cos(centre.latitude * Math.PI / 180)), edge });
        }
        if (spread.length !== 4) continue;
        spread.sort((a, b) => a.angle - b.angle);
        // A junction or touching pair does not have four alternating arms.
        if (spread.some((arm, i) => arm.edge === spread[(i + 1) % 4].edge ||
            (spread[(i + 1) % 4].angle - arm.angle + 2 * Math.PI) % (2 * Math.PI) < .24)) continue;
        result.push({ upper: { kind: upper.kind, points: upper.points }, lower: { kind: lower.kind, points: lower.points } });
        if (result.length === maxLevelCrossings) break;
    }
    return result;
}

function distance(a, b) {
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

function nearest(points, point) {
    let best = Infinity, at, index;
    for (let i = 1; i < points.length; i++) {
        const a = points[i - 1].mercator, b = points[i].mercator;
        const dx = b[0] - a[0], dy = b[1] - a[1], length = dx * dx + dy * dy;
        if (!length) continue;
        const t = Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / length));
        const x = a[0] + dx * t, y = a[1] + dy * t;
        const east = x - point[0], north = y - point[1], error = east * east + north * north;
        if (error < best) {
            best = error;
            at = [x, y];
            index = i;
        }
    }
    if (at) return { points, at, error: Math.sqrt(best), index };
}

function sameDirection(a, b) {
    const tangent = ({ points, index }) => [
        points[index].mercator[0] - points[index - 1].mercator[0],
        points[index].mercator[1] - points[index - 1].mercator[1]
    ];
    const [x, y] = tangent(a), [dx, dy] = tangent(b);
    return Math.abs(x * dx + y * dy) >= .95 * Math.hypot(x, y) * Math.hypot(dx, dy);
}

function matchPath(roads, hint, anchor, unit, findOverlapping = false) {
    const margin = 3.2 * unit, search = 7.2 * unit, candidates = [];
    for (const road of roads) {
        if (!road.bounds) continue;
        const [west, north, east, south] = road.bounds;
        if (anchor[0] < west - search || anchor[0] > east + search ||
            anchor[1] < north - search || anchor[1] > south + search) continue;
        const hit = nearest(road.points, anchor);
        if (hit && hit.error <= margin) {
            hit.fragments = [road.points];
            candidates.push(hit);
            if (candidates.length > 12) return;
        }
    }
    // A selected BMD street may end at a tile boundary at the crossing.
    // Test continuations through exact endpoints using the same two-arm fit.
    const paths = candidates.slice(), endpoints = new Map();
    for (const hit of candidates) for (const first of [true, false]) {
        const end = hit.points[first ? 0 : hit.points.length - 1].mercator;
        if (distance(anchor, end) > margin) continue;
        const key = end.join(','), others = endpoints.get(key) || [];
        if (!endpoints.has(key)) endpoints.set(key, others);
        others.push({ hit, first });
    }
    for (const pair of endpoints.values()) {
        if (pair.length !== 2 || pair[0].hit === pair[1].hit) continue;
        const [a, b] = pair;
        const left = a.first ? a.hit.points.slice().reverse() : a.hit.points;
        const right = b.first ? b.hit.points : b.hit.points.slice().reverse();
        const joined = nearest(left.concat(right.slice(1)), anchor);
        joined.fragments = [a.hit.points, b.hit.points];
        paths.push(joined);
    }
    const probes = [hint.points[0], hint.points[2]].map(point => {
        const xy = world(point, 0), scale = Math.min(1, 4 * unit / distance(xy, anchor));
        return [anchor[0] + (xy[0] - anchor[0]) * scale, anchor[1] + (xy[1] - anchor[1]) * scale];
    });
    let best, ambiguous = false;
    const fitted = [];
    for (const path of paths) {
        const errors = probes.map(point => nearest(path.points, point).error);
        const tolerance = Math.max(...errors);
        if (findOverlapping && tolerance <= margin) fitted.push(path);
        if (tolerance > 2.6 * unit) continue;
        const score = path.error + errors[0] + errors[1];
        if (!best || score < best.score - .6 * unit) {
            best = { ...path, score };
            ambiguous = false;
        } else if (score <= best.score + .6 * unit && distance(best.at, path.at) > .6 * unit) {
            ambiguous = true;
        }
    }
    if (ambiguous || !best) return;
    if (findOverlapping) best.overlapping = fitted.filter(path =>
        !path.fragments.some(points => best.fragments.includes(points)) && sameDirection(best, path) &&
        distance(best.at, path.at) <= 2.6 * unit).slice(0, 3);
    return best;
}

function sharedIntersection(upper, lower, anchor, unit) {
    let best;
    // Test contiguous segments next to each closest point. This also handles
    // a crossing at the vertex shared by two displayed fragments.
    for (let i = Math.max(1, upper.index - 1); i <= upper.index + 1 && i < upper.points.length; i++) {
        const a = upper.points[i - 1].mercator, b = upper.points[i].mercator;
        for (let j = Math.max(1, lower.index - 1); j <= lower.index + 1 && j < lower.points.length; j++) {
            const c = lower.points[j - 1].mercator, d = lower.points[j].mercator;
            const hit = fractions(a, b, c, d, .28);
            if (!hit) continue;
            const centre = [a[0] + (b[0] - a[0]) * hit[0], a[1] + (b[1] - a[1]) * hit[0]], error = distance(anchor, centre);
            if (error <= 3.2 * unit && (!best || error < best.error))
                best = { centre, error, points: upper.points, index: i, lowerSegment: [lower.points[j - 1], lower.points[j]] };
        }
    }
    return best;
}

function registeredCrossings(roads, hints, surface) {
    if (!hints || !hints.length) return empty;
    let cached = registrations.get(roads);
    if (cached && cached.hints === hints) return cached.result;
    const result = [];
    for (const { upper, lower } of hints.slice(0, maxLevelCrossings)) {
        const above = surface[upper.kind], below = surface[lower.kind];
        if (!above || !below) continue;
        const coordinate = upper.points[1], anchor = world(coordinate, 0);
        const unit = 256 / (40075017 * Math.cos(coordinate.latitude * Math.PI / 180));
        const top = matchPath(above, upper, anchor, unit, true), bottom = matchPath(below, lower, anchor, unit);
        if (!top || !bottom || top.fragments.some(points => bottom.fragments.includes(points))) continue;
        const hit = sharedIntersection(top, bottom, anchor, unit);
        if (hit) result.push({ ...hit, upperKind: upper.kind, lowerKind: lower.kind, overlapping: top.overlapping
            .filter(path => !path.fragments.some(points => bottom.fragments.includes(points))) });
    }
    registrations.set(roads, { hints, result });
    return result;
}

const maxLabelJunctions = 384;

function labelJunctions(tiles, requestedNames, centre, ownerNames) {
    if (!centre || !requestedNames.length) return [];
    const roads = [], wanted = new Set(requestedNames), vertices = new Map();
    const meridian = east => east === 180000000 ? -180000000 : east;
    function find(lat, lon) {
        const column = vertices.get(meridian(lon));
        return column && column.get(lat);
    }
    for (const [, lines] of tiles) for (const line of lines) {
        const tail = line[line.length - 1], metadata = Array.isArray(tail) ? tail : empty;
        if (metadata[2] || !streetKinds.has(line[0])) continue;
        const last = line.length - (metadata.length ? 3 : 2);
        roads.push([line, last]);
        if (!wanted.has(metadata[0] || ownerNames && ownerNames.get(metadata[3]))) continue;
        for (let i = 1; i <= last; i += 2) {
            const lat = line[i], lon = meridian(line[i + 1]);
            let column = vertices.get(lon);
            if (!column) vertices.set(lon, column = new Map());
            if (!column.has(lat)) column.set(lat, {});
        }
    }
    const candidates = [];
    for (const [line, last] of roads) for (const i of [1, last]) {
        const lat = line[i], lon = line[i + 1], group = find(lat, lon);
        if (!group || group.arms) continue;
        Object.assign(group, { point: [lat, meridian(lon)], arms: [], road: line });
        candidates.push(group);
    }
    if (!candidates.length) return [];
    function addArm(group, line, i, next) {
        if (group.arms.length >= 3) return;
        const east = (line[next + 1] - line[i + 1] + 540000000) % 360000000 - 180000000;
        const dx = east * Math.cos(line[i] / 180e6 * Math.PI);
        const dy = line[next] - line[i], length = Math.hypot(dx, dy);
        if (length && !group.arms.some(([x, y]) => dx * x + dy * y >= length * armSeparation))
            group.arms.push([dx / length, dy / length]);
    }
    for (const [line, last] of roads) for (let i = 1; i <= last; i += 2) {
        const group = find(line[i], line[i + 1]);
        if (!group || !group.arms || group.junction) continue;
        if (group.road !== line) group.multiple = true;
        if (i > 1) addArm(group, line, i, i - 2);
        if (i < last) addArm(group, line, i, i + 2);
        if (group.multiple && group.arms.length >= 3) group.junction = true;
    }
    const [lat, lon] = centre, distance = point => {
        const dx = (point[1] - lon + 540000000) % 360000000 - 180000000;
        return dx * dx + (point[0] - lat) ** 2;
    };
    return candidates.filter(group => group.junction).map(group => group.point)
        .sort((a, b) => distance(a) - distance(b)).slice(0, maxLabelJunctions);
}

function placeStreetJunctions(names, points, crossings, vertexKey, routingPoints = empty) {
    const index = new Map(points);
    for (const [key, point] of routingPoints) index.set(key, point);
    for (const hit of crossings) index.delete(vertexKey({ mercator: world(hit.upper.points[1], 0) }));
    if (!index.size) return names;
    return names.map(road => {
        if (road.shield || road.structure || !streetKinds.has(road.kind)) return road;
        const points = new Set();
        for (const point of road.points) {
            const junction = index.get(vertexKey(point));
            if (junction) points.add(junction);
        }
        return points.size ? Object.assign({}, road, { junctions: Array.from(points) }) : road;
    });
}

module.exports = { levelCrossings, registeredCrossings, labelJunctions, placeStreetJunctions, maxLabelJunctions };
