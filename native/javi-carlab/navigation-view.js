'use strict';

const { map } = require('./drivehub-state.js');
const mapDrawing = require('./navigation-map');
const panels = require('./navigation-panels');
const scene = require('./navigation-scene');
const layout = require('./navigation-layout');
const { icon } = require('./navigation-icons');
const { localPoiColor } = require('./map-style');
const { drawMapWait } = require('./panel-wait');
const { drawVehicleMarker, navigationMarkerScale } = require('./navigation-vehicle-marker');
const controls = [
    { id: 'fit', label: 'Centrar', x: map.x + map.w - 124, y: map.y + 278, w: 108, h: 48 }
];
const palettes = {
    day: { ground: '#e9eef3', surface: '#ffffff', text: '#17212c', muted: '#4c5c6d', route: '#1967d2', edge: '#ffffff', charge: '#137333', line: '#ced7df' },
    night: { ground: '#202a35', surface: '#293747', text: '#f0f4f8', muted: '#b9c9d8', route: '#8ab4f8', edge: '#124b8b', charge: '#81c995', line: '#46576a' }
};
const center = { align: 'center' };
const roadFont = { align: 'center', font: 'bold' };
const loadingBounds = { x: map.x, y: map.y, w: map.w, h: map.h };
const compassButton = { id: 'orientation', x: map.x + map.w - 61, y: map.y + 11, w: 48, h: 48 };
const compassGlass = {
    day: { face: [[0, [243, 250, 254, 228]], [.48, [224, 235, 244, 202]], [1, [183, 200, 217, 220]]],
        edge: [70, 96, 123, 123] },
    night: { face: [[0, [84, 105, 125, 225]], [.48, [54, 72, 90, 208]], [1, [25, 39, 55, 224]]],
        edge: [173, 194, 215, 143] }
};
const compassNorth = {
    bevel: ['#FFAAA0', '#FF7871', '#801927'],
    light: ['#FF8A7B', '#FC4C48', '#BD2334'],
    shade: ['#FF776E', '#BE2637', '#891929']
};
const compassSouth = {
    bevel: ['#F8FDFF', '#DAE6F0', '#4E6177'],
    light: ['#F7FBFF', '#EAF2F9', '#A9BACB'],
    shade: ['#E1ECF5', '#A5B6C8', '#667C92']
};
function currentRoadLabel(cv, road, car, markerScale, overlays) {
    const [x, y] = car, height = 33, pad = 13, font = 19;
    const bottom = map.y + map.h - height - 10;
    const preferred = Math.max(map.y + 10, Math.min(y + 21 * markerScale + 4, bottom));
    const maxWidth = Math.min(390, 2 * Math.min(x - map.x - 10, map.x + map.w - 12 - x));
    const minimumWidth = pad * 2 + 22;
    if (maxWidth < minimumWidth) return;

    const measure = label => Math.ceil(cv.textWidth(label, font, roadFont)) + pad * 2;
    const fullWidth = measure(road), wanted = Math.min(maxWidth, fullWidth);
    const slots = [preferred], gap = 6;
    for (const obstacle of overlays) {
        const freeTop = obstacle.y + obstacle.h + gap;
        if (freeTop > preferred && freeTop <= bottom &&
            x + wanted / 2 > obstacle.x - gap && x - wanted / 2 < obstacle.x + obstacle.w + gap) slots.push(freeTop);
    }
    slots.sort((a, b) => a - b);
    let at = preferred, limit = 0;
    for (const top of slots) {
        // Keep a readable label near its marker even when a wider slot exists
        // much farther down. Use a distant slot only if the near ones fail.
        if (top - preferred > height * 3 && limit >= minimumWidth) break;
        let half = wanted / 2;
        for (const obstacle of overlays) {
            if (top >= obstacle.y + obstacle.h + gap || top + height + 2 <= obstacle.y - gap) continue;
            // Keep the label centred. Its usable radius stops at the near side
            // of each control, including the space for the label's shadow.
            half = Math.min(half, Math.max(obstacle.x - x, x - obstacle.x - obstacle.w) - gap);
        }
        if (half * 2 > limit) { at = top; limit = half * 2; }
        if (limit === wanted) break;
    }
    if (limit < minimumWidth) return;

    let label = road, width = fullWidth;
    if (width > limit) {
        const letters = Array.from(road.replace(/…$/, ''));
        let low = 0, high = letters.length;
        while (low < high) {
            const middle = Math.ceil((low + high) / 2);
            if (measure(letters.slice(0, middle).join('') + '…') <= limit) low = middle;
            else high = middle - 1;
        }
        label = letters.slice(0, low).join('') + '…';
        width = measure(label);
    }
    return { x: x - width / 2, y: at, w: width, h: height, label, font };
}
function button(cv, box, label, colors) {
    cv.roundRect(box.x, box.y, box.w, box.h, 8, colors.surface);
    cv.text(label, box.x + box.w / 2, box.y + box.h / 2 + 7, 18, colors.text, center);
}
function clipText(s, max) { return s.length <= max ? s : s.slice(0, max - 1) + '…'; }
function drawMotorwayExit(cv, marker, x, y, anchorX, p, color) {
    const top = y - scene.motorwayExitHeight, label = marker.exitNumber || 'Salida';
    const ink = marker.exitNumber ? color : p.secondary;
    const size = Math.min(15, 15 * 34 / Math.max(1, cv.textWidth(label, 15, { font: 'bold' })));
    cv.line(x, top + 22, anchorX, y, 1.5, ink);
    cv.circle(anchorX, y, 2.5, ink);
    cv.roundRect(x - 21, top, 42, 22, 5, marker.guidedExit ? ink : p.surface);
    cv.strokeRoundRect(x - 21, top, 42, 22, 5, 1, marker.guidedExit ? p.surface : ink);
    cv.text(label, x, top + 12 + size * .29, size, marker.guidedExit ? p.surface : ink, { align: 'center', font: 'bold' });
}
function drawMapMarker(cv, { marker: m, x, y, lifted, anchorX = x }, s, p, night) {
    const glyph = m.glyph || { charge: 'chargers', parking: 'parking', fuel: 'fuel', poi: 'info' }[m.kind] || 'destination';
    const tint = m.category ? localPoiColor(glyph, night) : undefined;
    if (glyph === 'motorway-exit') {
        drawMotorwayExit(cv, m, x, y, anchorX, p, tint);
        return;
    }
    const pinScale = m.secondaryAccess ? .78 : 1;
    if (lifted) {
        cv.circle(anchorX, y, 4 * pinScale, tint || p.accent);
        cv.polyline([[anchorX, y - 2], [x, y - 22]], 2, tint || p.accent);
        cv.circle(x, y - 30, 18 * pinScale, p.surface);
        if (m.ambient) cv.arc(x, y - 30, 17 * pinScale, 18.5 * pinScale, 0, 360, tint || p.accent);
        icon(cv, glyph, x, y - 30, tint || p.text, p.surface, .76 * pinScale);
        return;
    }
    if (anchorX !== x) {
        cv.polyline([[anchorX, y], [x, y]], 1.5, tint);
        cv.circle(anchorX, y, 2.5, tint);
    }
    if (m.action && s.routeFocus === m.action) cv.circle(x, y, 24, p.accent);
    cv.circle(x, y, (m.action && s.focus === m.action ? 22 : 19) * pinScale, p.surface);
    const ink = tint || (m.kind === 'destination' ? p.danger : p.primaryText);
    if (m.kind === 'number') { cv.circle(x, y, 15, p.selected); cv.text(m.label, x, y + 6, 19, ink, center); }
    else if (m.kind === 'origin') { cv.circle(x, y, 9, p.accent); cv.circle(x, y, 4, p.surface); }
    else icon(cv, glyph, x, y, ink, p.surface, .8 * pinScale);
}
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
function compass(cv, bearing, night) {
    const { x, y, w, h } = compassButton, radius = w / 2;
    const cx = x + radius, cy = y + radius;
    const glass = night ? compassGlass.night : compassGlass.day;
    cv.circle(cx, cy + 3, radius + 3, [0, 0, 0, 13]);
    cv.circle(cx, cy + 2.5, radius + 1.5, [0, 0, 0, 24]);
    cv.circle(cx, cy + 2, radius, [0, 0, 0, 35]);
    cv.card(x, y, w, h, radius, glass.face);
    cv.strokeRoundRect(x, y, w, h, radius, 1, glass.edge);

    const angle = -bearing * Math.PI / 180;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const rotate = (dx, dy) => [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
    for (const [direction, metal] of [[-1, compassNorth], [1, compassSouth]]) {
        const outline = [rotate(0, 18 * direction), rotate(-4.25, direction), rotate(4.25, direction)];
        const tip = rotate(0, 16.4 * direction), ridge = rotate(0, 1.65 * direction);
        const left = rotate(-3.4, 1.65 * direction), right = rotate(3.4, 1.65 * direction);
        cv.triangle(outline.map(([px, py]) => [px + .55, py + .65]), [0, 0, 0, 82]);
        cv.triangle(outline, ...metal.bevel);
        cv.triangle([tip, left, ridge], ...metal.light);
        cv.triangle([tip, ridge, right], ...metal.shade);
    }
}

function drawNavigation(cv, nav, vehicle, zoom, now, ui, radarBox) {
    nav = nav || { state: 'unavailable', points: [], destinations: [], segments: [] };
    if (ui) {
        const s = ui.state, night = (s.theme === 'auto' ? nav.theme : s.theme) !== 'day';
        const p = panels.palettes[night ? 'night' : 'day'];
        const reduction = scene.detailReduction(s);
        cv.roundRect(map.x, map.y, map.w, map.h, 10, p.ground);
        ui.tiles.draw(cv, night, now, reduction);
        const status = ui.tiles.status();
        const route = scene.routePoints(s);
        const overview = s.panel === 'route' && route.length > 0;
        const guiding = nav.state === 'active' && s.panel === 'none';
        const position = s.mapLocation || vehicle.location;
        const lostGps = status.ready && !position && s.follow && s.panel === 'none';
        const view = s.camera && (status.ready || s.panel === 'route' || guiding && route.length) &&
            mapDrawing.cameraProjection(s.camera);
        const car = view && s.panel === 'none' && position && view.screen(s.visualLocation || position);
        const markerScale = navigationMarkerScale(s.orientation), radius = 32 * markerScale;
        const markerBounds = car && { x: car[0] - radius, y: car[1] - radius, w: radius * 2, h: radius * 2 };
        const overlays = layout.mapOverlays(s, nav);
        if (radarBox) overlays.push(radarBox);
        if (s.panel === 'none' && status.ready && ui.canRecenter()) overlays.push(layout.recenter(s, nav));
        let routePixels, currentRoad, markers;
        if (view) {
            const box = layout.viewport(s);
            if (guiding && s.follow && nav.currentRoad && car) {
                currentRoad = currentRoadLabel(cv, nav.currentRoad, car, markerScale, overlays);
                if (currentRoad) {
                    const { x, y, w, h } = currentRoad;
                    overlays.push({ x, y, w, h: h + 2 });
                }
            }
            if (route.length && !(s.panel === 'search' && !s.keyboard) && s.panel !== 'detail') {
                const routeClip = guiding ? map : box;
                cv.clip(routeClip.x, routeClip.y, routeClip.w, routeClip.h);
                routePixels = ui.routeLayer.draw(cv, route, s.camera, view, routeClip, night);
                if (guiding && s.follow) ui.routeLayer.drawExit(cv, route, position, nav.instruction, s.camera, view, night);
                cv.noclip();
            }
            const localPois = ui.tiles.localPois && ui.tiles.localPois();
            markers = ui.placeMapMarkers ? ui.placeMapMarkers(view.screen, localPois, overlays, now) :
                scene.placedMarkers(s, view.screen, localPois, overlays);
            if (status.ready && ui.mapLabels) {
                const obstacles = markers.map(({ marker, x, y, lifted }) => {
                    const top = lifted ? 54 : marker.glyph === 'motorway-exit' ? scene.motorwayExitHeight : 24;
                    return { x: x - 24, y: y - top, w: 48, h: lifted ? 62 : top + 24 };
                });
                obstacles.push(...overlays);
                if (markerBounds) obstacles.push(markerBounds);
                const following = guiding && s.follow;
                const streets = ui.tiles.streetNames ? ui.tiles.streetNames() : [];
                const roads = following ? ui.mapLabels.guidance(route, position, nav, streets) : [];
                const ferryPixels = ui.tiles.ferryPixels && ui.tiles.ferryPixels();
                // Camera padding leaves room for controls. A street can still be
                // named in the visible strip below it, subject to the label obstacles.
                const labelBox = s.panel === 'none' && !s.keyboard && !lostGps ?
                    { x: box.x, y: box.y, w: box.w, h: map.y + map.h - box.y } : box;
                cv.clip(labelBox.x, labelBox.y, labelBox.w, labelBox.h);
                ui.mapLabels.drawFrame(cv, { features: ui.tiles.names ? ui.tiles.names() : [], roads, box: labelBox, projection: view,
                    camera: s.camera, dark: night, obstacles, markers, streets, routePixels, ferryPixels, detailReduction: reduction, now });
                cv.noclip();
            }
            cv.clip(box.x, box.y, box.w, box.h);
            for (const placement of markers) {
                const opacity = placement.marker.opacity;
                if (opacity < 1) cv.alpha(opacity);
                drawMapMarker(cv, placement, s, p, night);
                if (opacity < 1) cv.alpha(1);
            }
            if (car && car[0] + radius > box.x && car[0] - radius < box.x + box.w &&
                car[1] + radius > box.y && car[1] - radius < box.y + box.h)
                drawVehicleMarker(cv, car[0], car[1], (s.bearing || 0) - (s.camera.bearing || 0), night, s.camera.perspective,
                    markerScale, s.positionEstimated);
            cv.noclip();
        }
        const waiting = ui.mapWaitElapsed(now, status);
        const showingRoute = routePixels && routePixels.hasCentreline;
        if (ui.setDrawnMap) ui.setDrawnMap(overlays, waiting !== undefined && !showingRoute ? undefined : markers);
        if (waiting !== undefined && !showingRoute) {
            cv.roundRect(map.x, map.y, map.w, map.h, 10, '#000000');
            drawMapWait(cv, loadingBounds, waiting, status.issue || 'Cargando mapa BMW…');
        } else if ((!s.camera || !status.ready || lostGps) && !s.keyboard && s.panel !== 'detail') {
            const v = layout.viewport(s), right = v.x + v.w;
            const eta = nav.state === 'active' && s.panel === 'none' ? layout.eta() : null;
            const left = eta ? Math.max(v.x, eta.x + eta.w + 18) : v.x;
            // Wide settings panels leave too little map space for a readable notice.
            if (right - left >= 360) {
                const cx = (left + right) / 2;
                cv.clip(left, v.y, right - left, v.h);
                const label = lostGps ? 'Última posición · esperando GPS' : status.issue || 'Esperando posición GPS del coche';
                const footnote = showingRoute || overview || lostGps || s.panel === 'route';
                const y = footnote ? v.y + v.h - 19 : v.y + v.h / 2;
                if (footnote) cv.roundRect(cx - 205, y - 26, 410, 36, 9, p.surface);
                cv.text(label, cx, y, footnote ? 18 : 23, p.text, center);
                cv.noclip();
            }
        }
        if (s.panel === 'route' && s.controls && s.controls.plan && !overview && status.ready && !s.routeFocus) {
            const box = layout.viewport(s);
            cv.roundRect(box.x + 14, box.y + box.h - 22, box.w - 28, 38, 9, p.surface);
            cv.text('BMW aún no ha facilitado el trazado', box.x + box.w / 2, box.y + box.h + 3, 18, p.secondary, center);
        }
        if (currentRoad) {
            const { x, y, w, h, label, font } = currentRoad;
            cv.roundRect(x, y + 2, w, h, 9, [0, 0, 0, night ? 68 : 30]);
            cv.roundRect(x, y, w, h, 9, p.surface);
            cv.text(label, x + w / 2, y + 23, font, p.text, roadFont);
        }
        const hasCompass = s.camera && Number.isFinite(s.camera.bearing) && (waiting === undefined || showingRoute);
        if (hasCompass) compass(cv, s.camera.bearing, night);
        panels.paintControls(cv, ui, nav, now);
        if (hasCompass && s.panel === 'none') s.buttons.push(compassButton);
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
}
module.exports = { drawNavigation, projection, palettes, controls };
