'use strict';

const { world } = require('./navigation-map');
const maxLevelCrossings = 48;
const registrations = new WeakMap();
const empty = [];

function levelCrossings(tiles, bounds) {
    const shared = new Map(), result = [];
    for (const roads of tiles.values()) for (const road of roads) {
        if (road.structure || !road.levelPoints) continue;
        for (const [index, level] of road.levelPoints) {
            const point = road.points[index];
            if (bounds && (point.longitude < bounds.west || point.longitude > bounds.east ||
                point.latitude < bounds.south || point.latitude > bounds.north)) continue;
            const key = point.longitude + ',' + point.latitude;
            const entry = { road, level, kind: road.kind, points: [road.points[index - 1], point, road.points[index + 1]] };
            const group = shared.get(key);
            if (group) group.push(entry);
            else shared.set(key, [entry]);
        }
    }
    for (const group of shared.values()) {
        if (group.length !== 2 || group[0].level === group[1].level || group[0].road === group[1].road) continue;
        const [upper, lower] = group[0].level > group[1].level ? group : group.slice().reverse();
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

function matchPath(roads, hint, anchor, unit) {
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
    for (const path of paths) {
        const errors = probes.map(point => nearest(path.points, point).error);
        if (Math.max(...errors) > 2.6 * unit) continue;
        const score = path.error + errors[0] + errors[1];
        if (!best || score < best.score - .6 * unit) {
            best = { ...path, score };
            ambiguous = false;
        } else if (score <= best.score + .6 * unit && distance(best.at, path.at) > .6 * unit) {
            ambiguous = true;
        }
    }
    return ambiguous ? undefined : best;
}

function sharedIntersection(upper, lower, anchor, unit) {
    let best;
    const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
    // Test contiguous segments next to each closest point. This also handles
    // a crossing at the vertex shared by two displayed fragments.
    for (let i = Math.max(1, upper.index - 1); i <= upper.index + 1 && i < upper.points.length; i++) {
        const a = upper.points[i - 1].mercator, b = upper.points[i].mercator;
        const u = [b[0] - a[0], b[1] - a[1]];
        for (let j = Math.max(1, lower.index - 1); j <= lower.index + 1 && j < lower.points.length; j++) {
            const c = lower.points[j - 1].mercator, d = lower.points[j].mercator;
            const v = [d[0] - c[0], d[1] - c[1]];
            const winding = cross(u, v);
            if (!winding || Math.abs(winding) < .28 * Math.hypot(...u) * Math.hypot(...v)) continue;
            const delta = [c[0] - a[0], c[1] - a[1]];
            const t = cross(delta, v) / winding, s = cross(delta, u) / winding;
            if (Math.min(t, s) < -1e-8 || Math.max(t, s) > 1 + 1e-8) continue;
            const centre = [a[0] + u[0] * t, a[1] + u[1] * t], error = distance(anchor, centre);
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
        const top = matchPath(above, upper, anchor, unit), bottom = matchPath(below, lower, anchor, unit);
        if (!top || !bottom || top.fragments.some(points => bottom.fragments.includes(points))) continue;
        const hit = sharedIntersection(top, bottom, anchor, unit);
        if (hit) result.push({ ...hit, upperKind: upper.kind, lowerKind: lower.kind });
    }
    registrations.set(roads, { hints, result });
    return result;
}

module.exports = { levelCrossings, registeredCrossings };
