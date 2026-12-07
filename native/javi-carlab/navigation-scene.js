'use strict';

const layout = require('./navigation-layout');
const { fit, project } = require('./navigation-map');
const valid = (p) => p && Number.isFinite(p.latitude) && Number.isFinite(p.longitude);
const poiKinds = { charger: 'charge', parking: 'parking', fuel: 'fuel', poi: 'poi' };
const noPoints = [];
function switching(s) {
    const data = s.controls || {};
    return data.status === 'guiding' && data.managed && data.managed.key !== (s.nav || {}).routeKey;
}
function routePoints(s) {
    const nav = s.nav || {}, plan = s.controls && s.controls.plan;
    // An active route export must never stand in for a different calculated preview.
    if (s.panel === 'route' && (switching(s) || s.controls && s.controls.status === 'calculating')) return noPoints;
    if (s.panel === 'route' && plan && nav.preview && nav.preview.key === plan.key) return nav.preview.points;
    return s.panel !== 'route' || !plan || nav.route && plan.key === nav.route.key ? nav.points || noPoints : noPoints;
}
function stops(s) {
    const data = s.controls || {}, nav = s.nav || {};
    const active = (nav.destinations || []).filter((d) => valid(d.position)).map((d, i) =>
        Object.assign({ name: (nav.segments || [])[i] && nav.segments[i].name, charging: d.charging }, d.position));
    if (s.panel === 'none') return active;
    return data.plan ? data.stops || [] : active.length ? active : data.stops || [];
}
function itinerary(s) {
    const data = s.controls || {}, nav = s.nav || {};
    const active = !data.plan && nav.state === 'active' && !switching(s);
    const routeStops = data.plan || switching(s) ? data.stops || [] :
        active && (nav.segments || []).length ? nav.segments : stops(s);
    if (!routeStops.length) return [];
    const managed = active && data.managed && data.managed.key === nav.routeKey && data.managed;
    const origin = active ? managed && managed.origin : data.plan && data.plan.origin || s.location;
    const saved = managed && managed.stations || [];
    const rows = routeStops.map((p, i) => {
        const station = saved.find(s => s.id === p.id);
        return Object.assign({}, p, station, { name: station && station.name || p.name || 'Destino BMW',
            kind: i === routeStops.length - 1 ? 'destination' : p.charging || station ? 'charge' : 'number',
            action: 'itinerary:' + i, label: String(i + 1) });
    });
    if (valid(origin)) rows.unshift(Object.assign({ name: active ? 'Origen' : 'Ubicación actual', kind: 'origin', action: 'itinerary:origin' }, origin));
    return rows;
}
function selectedStop(s) { return s.routeFocus && itinerary(s).find(p => p.action === s.routeFocus); }
function targets(s) {
    if (s.panel === 'search' && !s.keyboard) return layout.visibleResults(s).filter(valid);
    if (s.panel === 'detail') return [s.controls && s.controls.selected].filter(valid);
    if (s.panel === 'route') {
        const picked = selectedStop(s);
        if (valid(picked)) return [picked];
        return routePoints(s).concat(itinerary(s).filter(valid));
    }
    return routePoints(s).concat(stops(s)).concat(s.location ? [s.location] : []);
}
function frame(s) {
    const camera = fit(targets(s), layout.viewport(s));
    if (camera) { s.camera = camera; s.follow = false; }
    return camera;
}
function markers(s) {
    if (s.panel === 'search' && !s.keyboard) return layout.visibleResults(s).filter(valid).map((r) =>
        Object.assign({}, r, { action: 'result:' + r.id, kind: 'number', label: String(r.number) }));
    if (s.panel === 'detail') {
        const selected = s.controls && s.controls.selected;
        return valid(selected) ? [Object.assign({}, selected, { kind: poiKinds[selected.type] || 'destination' })] : [];
    }
    if (s.panel === 'route') return itinerary(s).filter(valid);
    const list = stops(s).filter(valid).map((p, i, all) => Object.assign({}, p,
        { kind: p.charging ? 'charge' : i === all.length - 1 ? 'destination' : 'number', label: String(i + 1) }));
    if (s.location && list.length) list.unshift(Object.assign({ kind: 'origin' }, s.location));
    // Plot only BMW POIs whose coordinates have actually been resolved.
    // Search results can otherwise still contain just a name and a distance.
    if (s.panel === 'none' && s.camera && s.camera.zoom >= 14) {
        const results = s.controls && s.controls.results || [];
        for (const result of results.filter(p => poiKinds[p.type] && p.positionState === 'ready' && valid(p)).slice(0, 10)) {
            const kind = poiKinds[result.type];
            if (!list.some(p => p.kind === kind && p.latitude === result.latitude && p.longitude === result.longitude))
                list.push(Object.assign({ kind, action: 'result:' + result.id }, result));
        }
        for (const result of s.mapPois || []) {
            const kind = poiKinds[result.type];
            if (kind && !list.some(p => p.kind === kind && p.latitude === result.latitude && p.longitude === result.longitude))
                list.push(Object.assign({ kind, ambient: true, action: 'map-poi:' + result.id }, result));
        }
    }
    return list;
}
function placedMarkers(s, screen) {
    const box = layout.viewport(s), placed = [], raised = [];
    const vehicle = s.panel === 'none' && s.visualLocation ? screen(s.visualLocation) : null;
    let ambient = 0;
    for (const marker of markers(s)) {
        if (marker.kind === 'origin' && s.location && s.panel === 'none') continue;
        const point = screen(marker);
        if (!point) continue;
        const [x, y] = point;
        if (x < box.x + 22 || x > box.x + box.w - 22 || y < box.y + 22 || y > box.y + box.h - 22) continue;
        const lifted = s.camera.perspective && (marker.ambient || ['charge', 'parking'].includes(marker.kind)) && y >= box.y + 52;
        if (marker.ambient && (ambient >= 12 || y < box.y + 54 ||
            vehicle && Math.abs(x - vehicle[0]) < 40 && Math.abs(y - vehicle[1]) < 52 ||
            placed.some(p => Math.abs(x - p.x) < 43 && Math.abs(y - p.y) < 54))) continue;
        if (marker.ambient) ambient++;
        if (lifted && raised.some(p => Math.abs(x - p[0]) < 40 && Math.abs(y - p[1]) < 42)) continue;
        if (lifted) raised.push(point);
        placed.push({ marker, x, y, lifted });
    }
    return placed;
}
function hits(s) {
    if (!s.camera) return [];
    return placedMarkers(s, marker => project(marker, s.camera)).filter(p => p.marker.action).map(({ marker, x, y, lifted }) => ({
        id: s.panel === 'route' ? 'marker:' + marker.action : marker.action,
        x: x - 22, y: y - (lifted ? 52 : 22), w: 44, h: lifted ? 74 : 44
    }));
}
module.exports = { targets, frame, routePoints, stops, itinerary, selectedStop, markers, placedMarkers, hits, switching };
