'use strict';

const layout = require('./navigation-layout');
const { navigationMarkerScale } = require('./navigation-vehicle-marker');
const { fit, cameraProjection } = require('./navigation-map');
const { localPoiStyle, localPoiFilter, poiVisible, mapPoiQueryZoom, poiZoomFade, landmarkDetailZoom } = require('./map-style');
const { distance } = require('./navigation-model');
const valid = (p) => p && Number.isFinite(p.latitude) && Number.isFinite(p.longitude);
const poiKinds = { charger: 'charge', parking: 'parking', fuel: 'fuel', poi: 'poi' };
const poiTypes = { charger: 'Cargadores', parking: 'Aparcamientos', fuel: 'Gasolineras', poi: 'Otros puntos de BMW' };
const noPoints = [];
const siteShiftLimit = 52, siteShiftPerMs = .18;
const siteOffsets = [-32, 32, -siteShiftLimit, siteShiftLimit];
const offsetSiteGlyphs = new Set(['shopping', 'amusement-park', 'harbor', 'library', 'culture', 'industry', 'service-area', 'rest-area']);
const pinHalfWidth = 22, pinSpacingX = 43, pinSpacingY = 54;
const maxAmbientMarkers = 12, maxMarkersPerGlyph = 3;
const motorwayExitHeight = 32, liftedPinTop = 52;
const accessZoom = { parking: 17.8, airport: 17.5, hospital: 17.5, shopping: 17.8 };
const accessLabels = { parking: 'Acceso al aparcamiento', airport: 'Acceso al aeropuerto', hospital: 'Acceso al centro sanitario',
    shopping: 'Acceso al recinto comercial' };
const poiMatchMetres = 20;
const poiNames = new Map();
const maxPoiNames = 256;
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
    if (s.panel === 'map-place') return s.pointCard ? [s.pointCard.point] : [];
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
function nextMotorwayExit(s, points) {
    const turn = s.nav && s.nav.state === 'active' && s.nav.instruction;
    if (!s.follow || !turn || !turn.highwayExit || !Number.isFinite(turn.metres) || turn.metres > 1200 ||
        !turn.exitLinks && !turn.exitPoint) return;
    const exits = points.filter(point => point.category === 219 && point.exitAccess);
    for (const link of turn.exitLinks || noPoints) {
        // The link number alone is local to a routing tile and can be reused by an updated map.
        const matches = exits.filter(point => point.exitAccess.tile === link.tile &&
            point.exitAccess.id === link.id && (distance(link.from, point) <= 12 || distance(link.to, point) <= 12));
        if (matches.length) return matches.length === 1 ? matches[0] : undefined;
    }
    // Some signs belong to the carriageway that continues past the fork.
    if (turn.exitPoint) {
        const matches = exits.filter(point => distance(point, turn.exitPoint) <= 5);
        if (matches.length === 1) return matches[0];
    }
}
function detailReduction(s) {
    return s.panel === 'none' && s.follow ? s.drivingDetailReduction || 0 : 0;
}
function poiOpacity(zoom, full, reduction) {
    const end = full + reduction;
    return zoom >= end ? 1 : Math.max(0, 1 + (zoom - end) / poiZoomFade);
}
function poiNameKey(point) {
    if (typeof point.name !== 'string') return;
    let name = poiNames.get(point.name);
    if (name === undefined) {
        name = point.name.normalize('NFD').toLowerCase().replace(/[\u0300-\u036f.'’]/g, '').trim().replace(/\s+/g, ' ');
        if (poiNames.size === maxPoiNames) poiNames.delete(poiNames.keys().next().value);
        poiNames.set(point.name, name);
    }
    return name && point.kind + ':' + name;
}
function combinePois(markers, local) {
    if (!markers.length) return local;
    if (!local.length) return markers.filter(point => point.opacity !== 0);
    const byName = new Map(), matches = new Map();
    for (const point of markers) {
        const key = point.action && !point.guidedExit && poiNameKey(point);
        if (!key) continue;
        if (!byName.has(key)) byName.set(key, []);
        byName.get(key).push(point);
    }
    if (byName.size) {
        for (const point of local) {
            if (point.glyph === 'motorway-exit') continue;
            const sameName = byName.get(poiNameKey(point));
            if (!sameName) continue;
            const nearby = sameName.filter(other => distance(other, point) <= poiMatchMetres);
            for (const other of nearby)
                matches.set(other, nearby.length === 1 && !matches.has(other) ? point : undefined);
        }
    }
    if (!matches.size) return markers.concat(local).filter(point => point.opacity !== 0);
    const replaced = new Set();
    for (const [other, point] of matches) {
        if (!point) continue;
        if (point.hidden) replaced.add(other);
        else if (other.ambient) {
            // Keep the NDS marker and touch identity when the OAP detail becomes available.
            point.mapPoiId = other.id;
            replaced.add(other);
        } else replaced.add(point);
    }
    return markers.concat(local).filter(point => point.opacity !== 0 && !replaced.has(point));
}
function markers(s, localPois = noPoints) {
    if (s.panel === 'map-place') return s.pointCard ?
        [Object.assign({}, s.pointCard.point, { selectedPlace: true, opacity: 1 })] : [];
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
        const enabled = category => poiVisible(category, s.preferences);
        const results = s.controls && s.controls.results || [];
        for (const result of results.filter(p => poiKinds[p.type] && p.positionState === 'ready' && valid(p) && enabled(p.type)).slice(0, 10)) {
            const kind = poiKinds[result.type];
            if (!list.some(p => p.action && p.id === result.id))
                list.push(Object.assign({ kind, action: 'result:' + result.id }, result));
        }
        const reduction = detailReduction(s), zoom = s.camera.zoom;
        for (const result of s.mapPois || []) {
            const kind = poiKinds[result.type];
            const opacity = poiOpacity(zoom, mapPoiQueryZoom, kind === 'parking' || kind === 'poi' ? reduction : 0);
            if (kind && enabled(result.type) && !list.some(p => p.action && p.id === result.id))
                list.push(Object.assign({ kind, ambient: true, action: 'map-poi:' + result.id, opacity }, result));
        }
        const guided = enabled('motorway-exit') && nextMotorwayExit(s, localPois);
        if (guided) {
            const firstAmbient = list.findIndex(marker => marker.ambient);
            list.splice(firstAmbient < 0 ? list.length : firstAmbient, 0, Object.assign(localMarker(guided), { guidedExit: true }));
        }
        const local = [];
        for (const result of localPois) {
            const style = localPoiStyle(result);
            if (result === guided || !style || !valid(result)) continue;
            const hidden = !enabled(localPoiFilter(style));
            const opacity = hidden ? 0 : poiOpacity(zoom, style.min,
                style.priority < 75 && style.glyph !== 'motorway-exit' ? reduction : 0);
            if (opacity || list.length) local.push(Object.assign(localMarker(result, style), { opacity, hidden }));
        }
        return combinePois(list, local);
    }
    return list;
}
function localMarker(result, style = localPoiStyle(result)) {
    const accessLabel = result.facilityParent && accessLabels[style.glyph];
    return Object.assign({ kind: poiKinds[style.type], glyph: style.glyph, categoryLabel: style.label,
        priority: style.priority, ambient: true, action: 'local-poi:' + result.id }, result,
    accessLabel ? { categoryLabel: accessLabel } : undefined);
}
function markerTop(marker, lifted) {
    return lifted ? liftedPinTop : marker.glyph === 'motorway-exit' ? motorwayExitHeight : pinHalfWidth;
}
function canShift(marker) { return marker.ambient && (marker.guidedExit || offsetSiteGlyphs.has(marker.glyph)); }

function slidePin(anchorX, y, top, previousX, box, overlays, vehicle, scale, placed, motion) {
    const min = Math.max(box.x + pinHalfWidth, anchorX - siteShiftLimit);
    const max = Math.min(box.x + box.w - pinHalfWidth, anchorX + siteShiftLimit);
    const blocks = [];
    // Keep a fraction of a pixel outside the rectangle when testing its edge.
    const block = (left, right) => blocks.push([left - .01, right + .01]);
    for (const { x, y: topEdge, w, h } of overlays) {
        if (y + pinHalfWidth > topEdge && y - top < topEdge + h) block(x - pinHalfWidth, x + w + pinHalfWidth);
    }
    if (vehicle && Math.abs(y - vehicle[1]) < 32 + 20 * scale) {
        const radius = 20 + 20 * scale;
        block(vehicle[0] - radius, vehicle[0] + radius);
    }
    for (const pin of placed) {
        if (Math.abs(y - pin.y) < pinSpacingY) block(pin.x - pinSpacingX, pin.x + pinSpacingX);
    }
    const clamp = x => Math.max(min, Math.min(max, x));
    const free = x => !blocks.some(([left, right]) => x > left && x < right);
    const clearPath = x => !blocks.some(([left, right]) => left < Math.max(x, anchorX) && right > Math.min(x, anchorX));
    const start = clamp(previousX);
    if (free(start)) {
        // Keep the offset until the entire return to the geographic anchor fits.
        if (!clearPath(start)) return start;
        const delta = anchorX - start;
        if (Math.abs(delta) <= motion.step) return anchorX;
        motion.moving = true;
        return start + Math.sign(delta) * motion.step;
    }
    // A new obstruction can leave no continuous path from the previous pin.
    // Use the nearest legal edge, retaining the current side when possible.
    let best, distance = Infinity;
    function consider(x) {
        x = clamp(x);
        const gap = Math.abs(x - previousX);
        if (gap < distance && free(x)) { best = x; distance = gap; }
    }
    consider(min); consider(max);
    for (const [left, right] of blocks) { consider(left); consider(right); }
    if (best !== undefined && best !== anchorX && clearPath(best)) motion.moving = true;
    return best;
}

function placedMarkers(s, screen, localPois, overlays = layout.mapOverlays(s), motion) {
    const box = layout.viewport(s), placed = [], raised = [];
    const vehicle = s.panel === 'none' && s.visualLocation ? screen(s.visualLocation) : null;
    const markerScale = navigationMarkerScale(s.orientation);
    let ambient = 0;
    const perGlyph = new Map();
    const numberedExits = new Set(), visibleSites = new Set();
    const alternate = marker => marker.facilityParent || marker.outdoorSite;
    const candidates = markers(s, localPois), alternatives = candidates.filter(alternate);
    // Let each site's primary point take its place first. An alternate point
    // can represent it when the primary point is outside or covered.
    const ordered = alternatives.length ? candidates.filter(marker => !alternate(marker)).concat(alternatives) : candidates;
    const additionalOpacity = s.panel === 'none' && s.camera ?
        poiOpacity(s.camera.zoom, landmarkDetailZoom, detailReduction(s)) : 0;
    const additionalLandmarks = [];
    // Reuse a free slot after the ordinary candidates, preserving their priority.
    for (let i = 0; i < ordered.length + additionalLandmarks.length; i++) {
        const firstPass = i < ordered.length;
        let marker = firstPass ? ordered[i] : additionalLandmarks[i - ordered.length];
        if (marker.outdoorSite && visibleSites.has(marker.outdoorSite)) continue;
        if (marker.facilityParent && visibleSites.has(marker.facilityParent)) {
            const min = accessZoom[marker.glyph];
            if (min === undefined) continue;
            const opacity = poiOpacity(s.camera.zoom, min, detailReduction(s));
            if (!opacity) continue;
            marker = Object.assign({}, marker, { secondaryAccess: true, opacity: Math.min(marker.opacity, opacity) });
        }
        if (marker.kind === 'origin' && s.location && s.panel === 'none') continue;
        const point = screen(marker);
        if (!point) continue;
        const [anchorX, y] = point;
        const inside = x => x >= box.x + pinHalfWidth && x <= box.x + box.w - pinHalfWidth;
        const exit = marker.glyph === 'motorway-exit';
        const lifted = !exit && s.camera.perspective && (marker.ambient ||
            y >= box.y + liftedPinTop && (marker.kind === 'charge' || marker.kind === 'parking'));
        const top = markerTop(marker, lifted);
        if (!inside(anchorX) || y < box.y + top || y > box.y + box.h - pinHalfWidth) continue;
        let x = anchorX;
        const covered = x => overlays.some(o => x + pinHalfWidth > o.x && x - pinHalfWidth < o.x + o.w &&
            y + pinHalfWidth > o.y && y - top < o.y + o.h);
        const glyphKey = marker.secondaryAccess ? marker.glyph + '-access' : marker.glyph;
        const glyphCount = perGlyph.get(glyphKey) || 0;
        if (marker.ambient) {
            if (ambient >= maxAmbientMarkers) continue;
            if (marker.category && glyphCount >= maxMarkersPerGlyph) {
                if (!additionalOpacity || marker.category !== 21060 || marker.glyph !== 'landmark' ||
                    glyphCount !== maxMarkersPerGlyph) continue;
                if (firstPass) {
                    additionalLandmarks.push(marker);
                    continue;
                }
                marker = Object.assign({}, marker, { opacity: Math.min(marker.opacity, additionalOpacity) });
            }
            if (exit && marker.exitNumber && numberedExits.has(marker.name)) continue;
            const clear = x => inside(x) && !covered(x) &&
                !(vehicle && Math.abs(x - vehicle[0]) < 20 + 20 * markerScale && Math.abs(y - vehicle[1]) < 32 + 20 * markerScale) &&
                !placed.some(p => Math.abs(x - p.x) < pinSpacingX && Math.abs(y - p.y) < pinSpacingY);
            const clearAnchor = clear(anchorX), shiftable = canShift(marker);
            const prior = shiftable && motion && motion.previous.get(marker.action);
            if (prior && prior.marker.latitude === marker.latitude && prior.marker.longitude === marker.longitude &&
                prior.marker.glyph === marker.glyph && Math.hypot(anchorX - (prior.anchorX === undefined ? prior.x : prior.anchorX), y - prior.y) <= 96 &&
                (prior.anchorX !== undefined || !clearAnchor)) {
                const offset = prior.anchorX === undefined ? 0 : prior.x - prior.anchorX;
                x = slidePin(anchorX, y, top, anchorX + offset, box, overlays, vehicle, markerScale, placed, motion);
                if (x === undefined || !clear(x)) continue;
            } else if (!clearAnchor) {
                if (!shiftable) continue;
                const offset = siteOffsets.find(dx => clear(anchorX + dx));
                if (offset === undefined) continue;
                x += offset;
            }
        } else if (covered(x)) continue;
        if (lifted && raised.some(p => Math.abs(x - p[0]) < 40 && Math.abs(y - p[1]) < 42)) continue;
        if (marker.ambient) ambient++;
        if (marker.ambient && (marker.outdoor || marker.glyph === 'sport' || accessZoom[marker.glyph] !== undefined))
            visibleSites.add(alternate(marker) || marker.id);
        if (marker.category) perGlyph.set(glyphKey, glyphCount + 1);
        if (lifted) raised.push([x, y]);
        const placement = { marker, x, y, lifted };
        if (x !== anchorX) placement.anchorX = anchorX;
        placed.push(placement);
        if (exit && marker.exitNumber) numberedExits.add(marker.name);
    }
    return placed;
}

function createMarkerPlacement() {
    let previous = new Map(), lastAt, moving = false;
    function clear() { previous.clear(); lastAt = undefined; moving = false; }
    function place(s, screen, localPois, overlays, now) {
        if (s.panel !== 'none' || !Number.isFinite(now)) {
            clear();
            return placedMarkers(s, screen, localPois, overlays);
        }
        const elapsed = now - lastAt;
        if (elapsed < 0) clear();
        const motion = { previous, step: siteShiftPerMs * Math.max(0, Math.min(33, elapsed || 0)), moving: false };
        const placed = placedMarkers(s, screen, localPois, overlays, motion);
        previous = new Map();
        for (const pin of placed) if (canShift(pin.marker)) previous.set(pin.marker.action, pin);
        lastAt = now;
        moving = motion.moving;
        return placed;
    }
    return { place, clear, moving: () => moving };
}

function markerHits(s, placements) {
    return placements
        .filter(p => p.marker.action && (p.marker.opacity === undefined || p.marker.opacity >= .35))
        .map(({ marker, x, y, lifted }) => {
            const top = markerTop(marker, lifted);
            return { id: s.panel === 'route' ? 'marker:' + marker.action : marker.action, marker,
                x: x - 22, y: y - top, w: 44, h: top + 22 };
        });
}

function hits(s, localPois, overlays) {
    return s.camera ? markerHits(s, placedMarkers(s, cameraProjection(s.camera).screen, localPois, overlays)) : [];
}
module.exports = { targets, frame, routePoints, stops, itinerary, selectedStop, localMarker, markers, placedMarkers,
    createMarkerPlacement, markerHits, hits, switching, poiTypes, motorwayExitHeight, detailReduction };
