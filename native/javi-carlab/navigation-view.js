'use strict';

const { map, diagnosticsButton: toggle, contains } = require('./drivehub-state.js');
const mapDrawing = require('./navigation-map');
const panels = require('./navigation-panels');
const scene = require('./navigation-scene');
const layout = require('./navigation-layout');
const { icon } = require('./navigation-icons');
const controls = [
    { id: 'zoom-in', label: '+', x: map.x + map.w - 68, y: map.y + 156, w: 52, h: 48 },
    { id: 'zoom-out', label: '−', x: map.x + map.w - 68, y: map.y + 212, w: 52, h: 48 },
    { id: 'fit', label: 'Centrar', x: map.x + map.w - 124, y: map.y + 278, w: 108, h: 48 }
];
const palettes = {
    day: { ground: '#e9eef3', surface: '#ffffff', text: '#17212c', muted: '#4c5c6d', route: '#1967d2', edge: '#ffffff', charge: '#137333', line: '#ced7df' },
    night: { ground: '#202a35', surface: '#293747', text: '#f0f4f8', muted: '#b9c9d8', route: '#8ab4f8', edge: '#124b8b', charge: '#81c995', line: '#46576a' }
};
const center = { align: 'center' };
function button(cv, box, label, colors) {
    cv.roundRect(box.x, box.y, box.w, box.h, 8, colors.surface);
    cv.text(label, box.x + box.w / 2, box.y + box.h / 2 + 7, 18, colors.text, center);
}
function clipText(s, max) { return s.length <= max ? s : s.slice(0, max - 1) + '…'; }
function projection(points, zoom) {
    const anchor = points[0].longitude;
    const mercator = (p) => {
        let lng = p.longitude - anchor;
        while (lng > 180) lng -= 360;
        while (lng < -180) lng += 360;
        const lat = Math.max(-85, Math.min(85, p.latitude)) * Math.PI / 180;
        return [lng, -Math.log(Math.tan(Math.PI / 4 + lat / 2)) * 180 / Math.PI];
    };
    const xy = points.map(mercator);
    const xs = xy.map((p) => p[0]), ys = xy.map((p) => p[1]);
    const minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs);
    const minY = Math.min.apply(null, ys), maxY = Math.max.apply(null, ys);
    const scale = Math.min(650 / Math.max(0.002, maxX - minX), 230 / Math.max(0.002, maxY - minY)) * zoom;
    const cx = map.x + (map.w - 130) / 2, cy = map.y + 238;
    const project = (p) => { const v = mercator(p); return [cx + (v[0] - (maxX + minX) / 2) * scale, cy + (v[1] - (maxY + minY) / 2) * scale]; };
    return { points: points.map(project), project };
}
function marker(cv, point, charging, colors) {
    const x = point[0], y = point[1];
    cv.roundRect(x - 14, y - 14, 28, 28, 14, colors.surface);
    if (charging) {
        cv.polyline([[x + 1, y - 9], [x - 5, y + 1], [x + 1, y + 1], [x - 1, y + 9], [x + 6, y - 2], [x, y - 2]], 3, colors.charge);
    } else cv.roundRect(x - 6, y - 6, 12, 12, 6, colors.route);
}
function vehicleArrow(cv, [x, y], bearing) {
    const angle = bearing * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
    // Rotate on the ground, then project the base, bevel and raised ridge.
    const vertex = (dx, dy, z) => [x + dx * cos - dy * sin, y + (dx * sin + dy * cos) * .81 - z];
    const footprint = [[0, -28], [20, 19], [0, 11], [-20, 19]];
    const base = footprint.map(([a, b]) => vertex(a, b, 0));
    const top = footprint.map(([a, b]) => vertex(a * .94, b * .94, 5));
    const ridge = vertex(0, 8, 16);
    const shadow = base.map(([a, b]) => [a + 4, b + 4]);
    cv.triangleStrip([shadow[1], shadow[0], shadow[2], shadow[3]], [25, 21, 20, 88]);
    cv.polyline(shadow.concat([shadow[0]]), 5, [25, 21, 20, 40]);
    for (let i = 0; i < top.length; i++) {
        const j = (i + 1) % top.length;
        cv.triangleStrip([top[i], base[i], top[j], base[j]], i < 2 ? '#833515' : '#AF4A1C');
    }
    cv.triangle([top[0], top[3], ridge], '#FFF0BB', '#E57922', '#FFD47C');
    cv.triangle([top[0], ridge, top[1]], '#FFE3A0', '#FF9C32', '#A64116');
    cv.triangle([top[1], ridge, top[2]], '#AA491C', '#D97025', '#873D1E');
    cv.triangle([top[2], ridge, top[3]], '#9D491D', '#F7AB4F', '#C76829');
    cv.line(top[0][0], top[0][1], ridge[0], ridge[1], 1.6, '#FFF0BF');
    cv.polyline(top.concat([top[0]]), 1.2, '#7C401D');
}
function drawNavigation(cv, nav, vehicle, zoom, now, ui, placeAlert) {
    nav = nav || { state: 'unavailable', points: [], destinations: [], segments: [] };
    if (ui) {
        const s = ui.state, night = (s.theme === 'auto' ? nav.theme : s.theme) !== 'day';
        s.roadAlertObstacles = placeAlert ? [] : null;
        const p = panels.palettes[night ? 'night' : 'day'];
        cv.roundRect(map.x, map.y, map.w, map.h, 10, p.ground);
        ui.tiles.draw(cv, night);
        const status = ui.tiles.status();
        const route = scene.routePoints(s);
        const overview = s.panel === 'route' && route.length > 0;
        if (s.camera && (status.ready || overview)) {
            const box = layout.viewport(s);
            const view = mapDrawing.cameraProjection(s.camera);
            cv.clip(box.x, box.y, box.w, box.h);
            if (route.length && !(s.panel === 'search' && !s.keyboard) && s.panel !== 'detail') {
                ui.routeLayer.draw(cv, route, s.camera, view, box, night);
            }
            scene.markers(s).forEach((m) => {
                if (m.kind === 'origin' && vehicle.location && s.panel === 'none') return;
                const xy = view.screen(m);
                if (!xy) return;
                const [x, y] = xy;
                if (x < box.x + 20 || x > box.x + box.w - 20 || y < box.y + 20 || y > box.y + box.h - 20) return;
                if (placeAlert) s.roadAlertObstacles.push({ x: x - 22, y: y - 22, w: 44, h: 44 });
                cv.circle(x, y, s.focus === m.action ? 22 : 19, p.surface);
                const ink = m.kind === 'destination' ? p.danger : p.primaryText;
                if (m.kind === 'number') { cv.circle(x, y, 15, p.selected); cv.text(m.label, x, y + 6, 19, ink, center); }
                else if (m.kind === 'origin') { cv.circle(x, y, 9, p.accent); cv.circle(x, y, 4, p.surface); }
                else icon(cv, m.kind === 'charge' ? 'chargers' : 'destination', x, y, ink, p.surface, .8);
            });
            if (vehicle.location && s.panel === 'none') {
                const point = view.screen(vehicle.location);
                if (point) {
                    vehicleArrow(cv, point, (s.bearing || 0) - (s.camera.bearing || 0));
                    if (placeAlert) s.roadAlertObstacles.push({ x: point[0] - 24, y: point[1] - 32, w: 48, h: 58 });
                }
            }
            cv.noclip();
        }
        const lostGps = status.ready && !vehicle.location && s.follow && s.panel === 'none';
        if ((!s.camera || !status.ready || lostGps) && !s.keyboard && s.panel !== 'detail') {
            const v = layout.viewport(s), right = v.x + v.w;
            const eta = nav.state === 'active' && s.panel === 'none' ? layout.eta() : null;
            const left = eta ? Math.max(v.x, eta.x + eta.w + 18) : v.x;
            // Wide settings panels leave too little map space for a readable notice.
            if (right - left >= 360) {
                const cx = (left + right) / 2;
                cv.clip(left, v.y, right - left, v.h);
                const label = lostGps ? 'Última posición · esperando GPS' : status.issue || 'Esperando posición GPS del coche';
                const y = overview || lostGps ? v.y + v.h - 19 : v.y + v.h / 2;
                if (overview || lostGps) cv.roundRect(cx - 205, y - 26, 410, 36, 9, p.surface);
                if (placeAlert) {
                    const w = Math.min(right - left, Math.max(410, cv.textWidth(label, overview || lostGps ? 18 : 23)));
                    s.roadAlertObstacles.push({ x: cx - w / 2, y: y - 26, w, h: 36 });
                }
                cv.text(label, cx, y, overview || lostGps ? 18 : 23, p.text, center);
                cv.noclip();
            }
        }
        panels.controls(cv, ui, nav, now);
        button(cv, toggle, 'Datos', { surface: p.surface, text: p.text });
        return;
    }
    const colors = palettes[nav.theme === 'day' ? 'day' : 'night'];
    cv.roundRect(map.x, map.y, map.w, map.h, 10, colors.ground);
    cv.text('Navegación BMW', map.x + 22, map.y + 36, 25, colors.text, { font: 'bold' });
    cv.text('Vista de ruta · cartografía pendiente', map.x + 22, map.y + 61, 15, colors.muted);
    const final = nav.destinations.find((d) => d.final);
    const lastSegment = nav.segments[nav.segments.length - 1];
    const title = lastSegment && lastSegment.name || 'Destino de BMW Maps';
    if (nav.points.length) {
        const geometry = projection(nav.points, zoom || 1);
        cv.clip(map.x + 8, map.y + 80, map.w - 140, 294);
        cv.polyline(geometry.points, 12, colors.edge);
        cv.polyline(geometry.points, 7, colors.route);
        nav.destinations.forEach((d) => { if (d.position) marker(cv, geometry.project(d.position), d.charging, colors); });
        if (vehicle.location) {
            const p = geometry.project(vehicle.location);
            cv.roundRect(p[0] - 11, p[1] - 11, 22, 22, 11, colors.edge);
            cv.roundRect(p[0] - 7, p[1] - 7, 14, 14, 7, colors.route);
        }
        cv.noclip();
        controls.forEach((b) => button(cv, b, b.label, colors));
    } else {
        const headline = nav.state === 'inactive' ? 'Sin ruta activa en BMW Maps' : nav.state === 'calculating' ?
            'BMW está calculando la ruta' : nav.state === 'active' ? 'Esperando el trazado de BMW' : 'Esperando navegación del coche';
        const detail = nav.geometryError ? 'El trazado recibido no coincide con el destino.' : nav.routeStatus === 'unavailable' ?
            'BMW no ha permitido exportar el trazado.' : nav.state === 'inactive' ?
                'Inicia una ruta en BMW Maps y vuelve aquí.' : 'Las calles y los POI aún no están disponibles en esta vista.';
        cv.text(headline, map.x + map.w / 2, map.y + 218, 26, colors.text, center);
        cv.text(detail, map.x + map.w / 2, map.y + 253, 18, colors.muted, center);
    }
    const y = map.y + map.h - 86;
    cv.line(map.x + 20, y, map.x + map.w - 20, y, 1, colors.line);
    const charges = nav.destinations.filter((d) => d.charging).length;
    cv.text(nav.state === 'active' ? clipText(title, 46) : 'Ruta y paradas calculadas por BMW', map.x + 22, y + 29, 21, colors.text);
    const minutes = final && Number.isFinite(final.seconds) ? Math.ceil(final.seconds / 60) + ' min' : '–';
    const km = final && Number.isFinite(final.metres) ? (final.metres / 1000).toFixed(1).replace('.', ',') + ' km' : '–';
    cv.text(nav.state === 'active' ? km + '  ·  ' + minutes + '  ·  ' + (nav.destinationsKnown ? charges + ' paradas de carga' : 'Cargas: sin dato') :
        'Sin previsiones de llegada disponibles', map.x + 22, y + 60, 19, colors.muted);
    const pref = lastSegment && lastSegment.preferences;
    cv.text(nav.electricRouting === true ? 'Ruta eléctrica activada' : nav.electricRouting === false ? 'Ruta eléctrica desactivada' :
        'Ruta eléctrica: sin dato', map.x + map.w - 22, y + 29, 17, colors.text, { align: 'right' });
    if (pref && pref.arrivalMinimum !== null) cv.text('Mínimo al destino: ' + pref.arrivalMinimum + '%', map.x + map.w - 22, y + 60, 17, colors.muted, { align: 'right' });
    button(cv, toggle, 'Datos', colors);
}
function drawToggle(cv) { button(cv, toggle, 'Mapa', palettes.night); }
function actionAt(x, y, diagnostics, nav) {
    if (contains(toggle, x, y)) return 'toggle';
    if (!diagnostics && nav && nav.points.length) {
        const item = controls.find((b) => contains(b, x, y));
        return item ? item.id : null;
    }
    return null;
}
module.exports = { drawNavigation, drawToggle, actionAt, projection, palettes, toggle, controls };
