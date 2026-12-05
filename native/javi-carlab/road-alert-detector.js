'use strict';

// Coordinates are local metres for projection. Node IDs distinguish bridges and parallel roads.
const metre = 111195;
const difference = (a, b) => Math.abs((a - b + 540) % 360 - 180);
function section(a, b) {
    const scale = metre * Math.cos((a.latitude + b.latitude) * Math.PI / 360);
    const dx = (b.longitude - a.longitude) * scale, dy = (b.latitude - a.latitude) * metre;
    return { a, b, scale, dx, dy, length: Math.hypot(dx, dy), heading: (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360 };
}
function project(p, s) {
    const x = (p.longitude - s.a.longitude) * s.scale, y = (p.latitude - s.a.latitude) * metre;
    const f = Math.max(0, Math.min(1, (x * s.dx + y * s.dy) / (s.length * s.length)));
    return { f, offset: Math.hypot(x - f * s.dx, y - f * s.dy) };
}
function add(index, key, value) {
    const list = index.get(key);
    if (list) list.push(value); else index.set(key, [value]);
}
function indexRegion(rows, cameras) {
    const roads = [], nodes = new Map(), ways = new Map(), monitored = new Map();
    for (const [id, way, start, end, lat, lon, lat2, lon2, oneWay] of rows) {
        const s = section({ latitude: lat, longitude: lon }, { latitude: lat2, longitude: lon2 });
        if (!s.length) continue;
        Object.assign(s, { id, way, start, end, oneWay });
        roads.push(s); add(ways, way, s); add(nodes, start, s); add(nodes, end, s);
    }
    for (const [id, kind, latitude, longitude, limit, approaches] of cameras) {
        for (const [way, provenance, heading] of approaches) {
            if (!['direct', 'inferred', 'enforcement'].includes(provenance)) continue;
            const cam = { id, kind, latitude, longitude, limit, provenance, heading };
            let nearest = Infinity;
            const candidates = [];
            for (const s of ways.get(way) || []) {
                const hit = project(cam, s);
                if (hit.offset > (provenance === 'enforcement' ? 100 : 30)) continue;
                nearest = Math.min(nearest, hit.offset);
                candidates.push({ s, hit });
            }
            for (const c of candidates) {
                if (c.hit.offset <= nearest + .1) add(monitored, c.s.id, { cam, f: c.hit.f });
            }
        }
    }
    return { roads, nodes, monitored };
}
function permits(s, forward) { return forward ? s.oneWay >= 0 : s.oneWay <= 0; }
function nearEndpoint(match, node) {
    const s = match.s;
    return s.start === node && Math.hypot(match.offset, match.f * s.length) <= 12 ||
        s.end === node && Math.hypot(match.offset, (1 - match.f) * s.length) <= 12;
}
function matchRoad(region, p, heading) {
    const matches = [];
    for (const s of region.roads) {
        if (p.latitude < Math.min(s.a.latitude, s.b.latitude) - .00012 || p.latitude > Math.max(s.a.latitude, s.b.latitude) + .00012) continue;
        const delta = difference(s.heading, heading), forward = delta <= 90, angle = forward ? delta : 180 - delta;
        if (angle > 50 || !permits(s, forward)) continue;
        const hit = project(p, s);
        if (hit.offset <= 12) matches.push(Object.assign(hit, { s, forward, score: hit.offset + angle * .04 }));
    }
    matches.sort((a, b) => a.score - b.score);
    const best = matches[0];
    if (!best) return null;
    for (const alt of matches.slice(1)) {
        if (alt.score - best.score >= 3) break;
        if (![best.s.start, best.s.end].some(node => nearEndpoint(best, node) && nearEndpoint(alt, node))) return null;
    }
    return best;
}
function applies(cam, s, forward) {
    if (cam.provenance === 'direct' && s.oneWay) return true;
    if (cam.heading === null) return cam.provenance !== 'enforcement';
    return difference(cam.heading, s.heading + (forward ? 0 : 180)) <= 35;
}
// Only a branch positively matched to the active BMW route may resolve a fork.
function routeMatch(region, route, vehicle, heading, currentRoad) {
    if (!route || !route.length) return null;
    let nearest = Infinity, index, fraction;
    for (let i = 0; i < route.length; i++) {
        const segment = route[i];
        if (difference(heading, segment.heading) > 50) continue;
        const hit = project(vehicle, segment);
        if (hit.offset < nearest) { nearest = hit.offset; index = i; fraction = hit.f; }
    }
    if (nearest > 12) return null;
    const s = route[index], at = { latitude: s.a.latitude + (s.b.latitude - s.a.latitude) * fraction,
        longitude: s.a.longitude + (s.b.longitude - s.a.longitude) * fraction };
    const road = matchRoad(region, at, s.heading);
    return road && road.s.way === currentRoad.s.way && road.forward === currentRoad.forward ? { index, fraction } : null;
}
function plannedBranch(region, branches, route, origin, along) {
    if (!origin) return null;
    let ahead = along + 18, fraction = origin.fraction;
    for (let index = origin.index; index < route.length; index++, fraction = 0) {
        const s = route[index], left = s.length * (1 - fraction);
        if (ahead > left) { ahead -= left; continue; }
        const f = fraction + ahead / s.length;
        const road = matchRoad(region, { latitude: s.a.latitude + (s.b.latitude - s.a.latitude) * f,
            longitude: s.a.longitude + (s.b.longitude - s.a.longitude) * f }, s.heading);
        return road && branches.find(b => b.s.way === road.s.way && difference(b.heading, s.heading) <= 35 &&
            branches.filter(other => other.s.way === road.s.way).length === 1);
    }
    return null;
}
function detect(region, vehicle, heading, route) {
    if (!Number.isFinite(heading) || !region.monitored.size) return null;
    let match = matchRoad(region, vehicle, heading), distance = 0, best = null;
    const initial = match;
    let routeOrigin;
    const visited = new Set();
    while (match && distance < 1200 && visited.size < 2000 && !visited.has(match.s.id)) {
        const { s, f, forward } = match;
        visited.add(s.id);
        for (const hit of region.monitored.get(s.id) || []) {
            const cam = hit.cam, delta = (hit.f - f) * s.length * (forward ? 1 : -1);
            const metres = distance + delta;
            if (delta >= 0 && metres < (best ? best.metres : 1200) && applies(cam, s, forward))
                best = { id: cam.id, kind: cam.kind, limit: cam.limit, metres };
        }
        distance += s.length * (forward ? 1 - f : f);
        if (best && best.metres <= distance || distance >= 1200) break;
        const currentHeading = s.heading + (forward ? 0 : 180), node = forward ? s.end : s.start, branches = [];
        for (const next of region.nodes.get(node)) {
            const direction = next.start === node, nextHeading = next.heading + (direction ? 0 : 180);
            if (!visited.has(next.id) && permits(next, direction) && difference(currentHeading, nextHeading) <= 50)
                branches.push({ s: next, forward: direction, f: direction ? 0 : 1, heading: nextHeading });
        }
        if (branches.length > 1 && routeOrigin === undefined) routeOrigin = routeMatch(region, route, vehicle, heading, initial);
        match = branches.length > 1 ? plannedBranch(region, branches, route, routeOrigin, distance) : branches[0];
    }
    if (best) best.metres = Math.round(best.metres);
    return best;
}
function routeSections(points) {
    const result = [];
    for (let i = 1; i < points.length; i++) {
        const s = section(points[i - 1], points[i]);
        if (s.length) result.push(s);
    }
    return result;
}
module.exports = { detect, indexRegion, routeSections };
