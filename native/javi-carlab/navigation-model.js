'use strict';

const { StringDecoder } = require('string_decoder');
const displays = require('./navigation-displays');
const maxBytes = 128 * 1024;
const validPoint = (p) => p && Number.isFinite(p.latitude) && Math.abs(p.latitude) <= 90 &&
    Number.isFinite(p.longitude) && Math.abs(p.longitude) <= 180;

function decodePolyline(encoded) {
    if (typeof encoded !== 'string' || encoded.length > 65536) throw new Error('route-size');
    let cursor = 0, latitude = 0, longitude = 0;
    const points = [];
    function delta() {
        let value = 0, shift = 0, byte;
        do {
            if (cursor >= encoded.length || shift > 30) throw new Error('route-truncated');
            byte = encoded.charCodeAt(cursor++) - 63;
            if (byte < 0 || byte > 63) throw new Error('route-character');
            value += (byte & 31) * Math.pow(2, shift); shift += 5;
            if (value > 0xffffffff) throw new Error('route-overflow');
        } while (byte >= 32);
        return value % 2 ? -(value + 1) / 2 : value / 2;
    }
    while (cursor < encoded.length) {
        latitude += delta(); longitude += delta();
        if (points.length >= 12000) throw new Error('route-points');
        points.push({ latitude: latitude / 1e5, longitude: longitude / 1e5 });
    }
    if (points.length < 2) throw new Error('route-empty');
    return points;
}
function distance(a, b) {
    const radians = Math.PI / 180;
    const dlat = (b.latitude - a.latitude) * radians, dlon = (b.longitude - a.longitude) * radians;
    const h = Math.pow(Math.sin(dlat / 2), 2) + Math.cos(a.latitude * radians) * Math.cos(b.latitude * radians) * Math.pow(Math.sin(dlon / 2), 2);
    return 6371000 * 2 * Math.asin(Math.sqrt(Math.min(1, h)));
}
function routeGeometry(encoded, destination) {
    const decoded = decodePolyline(encoded);
    // The codec is confirmed in NavController; verify axis order against BMW's independent endpoint.
    if (!validPoint(destination)) throw new Error('route-endpoint-missing');
    const swapped = decoded.map((p) => ({ latitude: p.longitude, longitude: p.latitude }));
    const candidates = [decoded, swapped].filter((list) => list.every(validPoint) && distance(list[list.length - 1], destination) <= 1500);
    if (!candidates.length) throw new Error('route-endpoint-mismatch');
    candidates.sort((a, b) => distance(a[a.length - 1], destination) - distance(b[b.length - 1], destination));
    // Preserve bends at navigation zoom; the view culls segments outside its viewport.
    return candidates[0];
}

const validPoiId = p => p === undefined || p && typeof p.id === 'string' && /^[1-9]\d{0,19}$/.test(p.id) &&
    (p.id.length < 20 || p.id <= '18446744073709551615') && Number.isInteger(p.sourceId) && p.sourceId >= 0 && p.sourceId <= 0xffff;
const validPictures = v => v === undefined || Array.isArray(v) && v.length <= 4 && v.every(url =>
    typeof url === 'string' && url.length <= 2048 && /^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}(?:\/[^\s\\]*)?$/i.test(url));

function validMapPois(data) {
    return data === undefined || data && validPoint(data.origin) && Number.isFinite(data.at) &&
        Array.isArray(data.items) && data.items.length <= 24 && data.items.every(p => validPoint(p) &&
            typeof p.name === 'string' && p.name.length <= 140 && ['charger', 'parking', 'fuel', 'poi'].includes(p.type) &&
            p.poiId && validPoiId(p.poiId) && p.id === p.poiId.sourceId + ':' + p.poiId.id);
}
function validControls(c) {
    if (c === undefined) return true;
    const text = (s, max) => typeof s === 'string' && s.length <= max;
    if (!c || !Number.isSafeInteger(c.request) || typeof c.busy !== 'boolean' || !validMapPois(c.mapPois) ||
        !['idle', 'loading', 'results', 'detail', 'calculating', 'preview', 'guiding', 'error'].includes(c.status) ||
        !text(c.error, 140) || !text(c.query, 140) || !Array.isArray(c.results) || c.results.length > 32 ||
        !Array.isArray(c.stops) || c.stops.length > 24) return false;
    if (c.searchPhase !== undefined && !['idle', 'session', 'location', 'categories', 'configuration', 'search', 'view', 'results', 'finished'].includes(c.searchPhase)) return false;
    if (c.results.some((r) => !r || !text(r.id, 32) || !/^\d+:\d+$/.test(r.id) || !text(r.name, 140) ||
        !['charger', 'parking', 'poi', 'address'].includes(r.type) || r.metres !== null && (!Number.isFinite(r.metres) || r.metres < 0) ||
        (r.latitude !== undefined || r.longitude !== undefined) && !validPoint(r) ||
        r.details !== undefined && (!Array.isArray(r.details) || r.details.length > 2 || r.details.some(s => !text(s, 140))) ||
        r.positionState !== undefined && !['pending', 'ready', 'unavailable'].includes(r.positionState))) return false;
    const soc = v => v === undefined || v === null || Number.isInteger(v) && v >= 0 && v <= 100;
    const stop = s => s && text(s.name, 140) && validPoint(s) && validPoiId(s.poiId) &&
        soc(s.arrivalSoc) && soc(s.departureSoc) &&
        (s.powerKw === undefined || Number.isFinite(s.powerKw) && s.powerKw >= 0 && s.powerKw <= 400) &&
        (s.chargeSeconds === undefined || Number.isFinite(s.chargeSeconds) && s.chargeSeconds >= 0 && s.chargeSeconds < 604800) &&
        (s.details === undefined || Array.isArray(s.details) && s.details.length <= 4 && s.details.every(d => text(d, 140)));
    if (c.stops.some(s => !stop(s))) return false;
    if (c.managed !== undefined && (!c.managed || !/^\d+:\d+$/.test(c.managed.key) || !text(c.managed.key, 32) ||
        typeof c.managed.charging !== 'boolean' || !soc(c.managed.reserve) ||
        c.managed.stop !== undefined && !validPoint(c.managed.stop) || c.managed.origin !== undefined && !validPoint(c.managed.origin) ||
        !Array.isArray(c.managed.stations) || c.managed.stations.length > 12 ||
        c.managed.stations.some(s => !stop(s) || !Number.isSafeInteger(s.id)))) return false;
    if (c.selected !== null && (!validPoint(c.selected) || !text(c.selected.name, 140) || !text(c.selected.phone, 140))) return false;
    if (c.selected && (c.selected.type !== undefined && !['charger', 'parking', 'fuel', 'poi', 'address'].includes(c.selected.type) ||
        c.selected.id !== undefined && (!text(c.selected.id, 32) || !/^\d+:\d+$/.test(c.selected.id)))) return false;
    if (c.selected && c.selected.address != null) {
        const a = c.selected.address, p = a.optionPOILocation || a.optionLocation || a.contactLocation;
        if (!validPoint(p) || p.coordinatesValid !== true || Buffer.byteLength(JSON.stringify(a)) > 24000) return false;
    }
    if (c.pointDetail !== undefined) {
        const d = c.pointDetail;
        if (!d || !Number.isSafeInteger(d.request) || !['loading', 'ready', 'unavailable'].includes(d.status) ||
            !text(d.phone, 140) || !Array.isArray(d.details) || d.details.length > 12 ||
            !d.details.every(s => text(s, 140)) || !validPictures(d.pictures)) return false;
    }
    if (c.selected && !validPictures(c.selected.pictures)) return false;
    if (c.selected && c.selected.details !== undefined && (!Array.isArray(c.selected.details) || c.selected.details.length > 12 || c.selected.details.some((s) => !text(s, 140)))) return false;
    return c.plan === null || c.plan && typeof c.plan.charging === 'boolean' && Number.isInteger(c.plan.arrival) && c.plan.arrival >= 0 && c.plan.arrival <= 100 &&
        (c.plan.key === undefined || text(c.plan.key, 32) && /^\d+:\d+$/.test(c.plan.key)) &&
        (c.plan.origin === undefined || validPoint(c.plan.origin)) &&
        (c.plan.geometry === undefined || validPoint(c.plan.origin) && c.stops.length > 0 && c.plan.geometry && c.plan.geometry.key === c.plan.key &&
            text(c.plan.geometry.encoded, 16000) && /^[?-~]+$/.test(c.plan.geometry.encoded)) &&
        (c.plan.chargeStatus === undefined || ['planning', 'ready', 'safe', 'unavailable', 'no-stop'].includes(c.plan.chargeStatus)) &&
        (c.plan.replacement === undefined || typeof c.plan.replacement === 'boolean') &&
        (c.plan.metres === undefined || Number.isFinite(c.plan.metres) && c.plan.metres >= 0 && c.plan.metres < 50000000) &&
        (c.plan.seconds === undefined || Number.isFinite(c.plan.seconds) && c.plan.seconds >= 0 && c.plan.seconds < 604800);
}

function validTraffic(frame) {
    const traffic = frame.traffic;
    if (traffic === undefined) return true;
    if (!traffic || frame.state !== 'active' || !frame.routeKey || traffic.key !== frame.routeKey ||
        !['blocked', 'heavy', 'slow', 'delay', 'free'].includes(traffic.status) ||
        traffic.detail !== undefined && (traffic.status !== 'heavy' || !['queue', 'jam'].includes(traffic.detail))) return false;
    if (traffic.status === 'free') return traffic.delaySeconds === undefined;
    return traffic.status !== 'delay' && traffic.delaySeconds === undefined ||
        Number.isInteger(traffic.delaySeconds) && traffic.delaySeconds > 0 && traffic.delaySeconds <= 86400;
}

function validFrame(frame) {
    if (!frame || frame.version !== 1 || !Number.isFinite(frame.at) || !validControls(frame.controls) || !displays.validate(frame.presentation) ||
        !['active', 'inactive', 'calculating', 'unavailable'].includes(frame.state) ||
        !['day', 'night', 'auto'].includes(frame.theme) ||
        !Array.isArray(frame.destinations) || frame.destinations.length > 24 ||
        !Array.isArray(frame.segments) || frame.segments.length > 24 ||
        ![true, false, null].includes(frame.electricRouting) || typeof frame.destinationsKnown !== 'boolean') return false;
    if (frame.currentRoad !== undefined && (typeof frame.currentRoad !== 'string' || frame.currentRoad.length > 140)) return false;
    if (frame.routeKey !== undefined && (frame.state !== 'active' || typeof frame.routeKey !== 'string' ||
        frame.routeKey.length > 32 || !/^\d+:\d+$/.test(frame.routeKey))) return false;
    if (frame.energy != null && (frame.energy.source !== 'bmw' ||
        ['destinationSoc', 'stopSoc', 'chargedSoc'].some((k) => frame.energy[k] !== null &&
            (!Number.isInteger(frame.energy[k]) || frame.energy[k] < 0 || frame.energy[k] > 100)))) return false;
    const turn = frame.instruction;
    if (turn != null && (!['intersection', 'roundabout', 'branch', 'destinationManeuver'].includes(turn.kind) ||
        typeof turn.direction !== 'string' || turn.direction.length > 20 || typeof turn.road !== 'string' || turn.road.length > 140 ||
        turn.metres !== null && (!Number.isFinite(turn.metres) || turn.metres < 0) || turn.exit !== null && (!Number.isInteger(turn.exit) || turn.exit < 0 || turn.exit > 255))) return false;
    if (turn && turn.highwayExit !== undefined && (turn.kind !== 'branch' || turn.highwayExit !== true)) return false;
    if (turn && turn.exitPoint !== undefined && (!turn.highwayExit || !validPoint(turn.exitPoint))) return false;
    if (turn && turn.exitLinks !== undefined && (!turn.highwayExit || !Array.isArray(turn.exitLinks) ||
        !turn.exitLinks.length || turn.exitLinks.length > 2 || turn.exitLinks.some(link => !link ||
            !Number.isInteger(link.tile) || link.tile < 0x20000000 || link.tile >= 0x40000000 ||
            !Number.isInteger(link.id) || link.id < 0 || link.id >= 32768 || !validPoint(link.from) || !validPoint(link.to)))) return false;
    if (turn && turn.charging !== undefined) {
        const c = turn.charging;
        if (turn.kind !== 'destinationManeuver' || !c || !['UNKNOWN', 'UNAVAILABLE', 'SCARCE', 'AVAILABLE'].includes(c.availability) ||
            !Array.isArray(c.plugs) || c.plugs.length > 7 || c.plugs.some(v => !['TYPE1', 'TYPE2', 'GBT_AC', 'GBT_DC', 'CHADEMO', 'COMBO1', 'COMBO2'].includes(v))) return false;
    }
    if (frame.destinations.some((d) => !d || (d.position !== null && !validPoint(d.position)) ||
        typeof d.charging !== 'boolean' || typeof d.final !== 'boolean' ||
        (d.seconds !== null && (!Number.isFinite(d.seconds) || d.seconds < 0 || d.seconds > 604800)) ||
        (d.metres !== null && (!Number.isFinite(d.metres) || d.metres < 0 || d.metres > 50000000)))) return false;
    if (frame.segments.some((s) => !s || typeof s.name !== 'string' || s.name.length > 100 || typeof s.charging !== 'boolean' || !validPoiId(s.poiId) ||
        (s.latitude !== undefined || s.longitude !== undefined) && !validPoint(s) ||
        (s.id !== undefined && (!Number.isSafeInteger(s.id) || s.id < 0)) ||
        (s.completed !== undefined && typeof s.completed !== 'boolean') ||
        (s.preferences !== null && (!s.preferences || typeof s.preferences.enabled !== 'boolean' ||
        (s.preferences.arrivalMinimum !== null && (!Number.isInteger(s.preferences.arrivalMinimum) || s.preferences.arrivalMinimum < 0 || s.preferences.arrivalMinimum > 100)))))) return false;
    return frame.route === null || (frame.state === 'active' && frame.route &&
        typeof frame.route.encoded === 'string' && frame.route.encoded.length <= 65536 && /^[?-~]+$/.test(frame.route.encoded) &&
        typeof frame.route.key === 'string' && /^\d+:\d+$/.test(frame.route.key) && Number.isFinite(frame.route.at));
}
function validTurnPoint(turn) {
    return !turn || turn.turnPoint === undefined ||
        (turn.kind === 'intersection' || turn.kind === 'branch') && validPoint(turn.turnPoint);
}
function validRoundaboutExit(turn) {
    if (!turn || turn.roundaboutExit === undefined) return true;
    const link = turn.roundaboutExit;
    return !!(turn.kind === 'roundabout' && link && validPoint(link.from) && validPoint(link.to));
}
function validate(frame) {
    return validFrame(frame) && validTraffic(frame) && validTurnPoint(frame.instruction) && validRoundaboutExit(frame.instruction);
}
function commandReceipt(frame) {
    const r = frame && frame.receipt;
    return r && Number.isSafeInteger(r.request) && r.request > 0 &&
        ['accepted', 'closed', 'busy', 'invalid', 'obsolete', 'cancelled'].includes(r.status) ? r : undefined;
}
function consume(receive) {
    const decoder = new StringDecoder('utf8');
    let partial = '';
    return (chunk) => {
        if (chunk.length > 2 * maxBytes) return false;
        const lines = (partial + decoder.write(chunk)).split('\n'); partial = lines.pop();
        if (Buffer.byteLength(partial, 'utf8') > maxBytes) return false;
        for (const line of lines) {
            if (Buffer.byteLength(line, 'utf8') > maxBytes) return false;
            let frame;
            try { frame = JSON.parse(line); } catch (_) { return false; }
            const receipt = commandReceipt(frame);
            if (!receipt) {
                if (!validFrame(frame)) return false;
                // Optional map annotations must not disconnect guidance.
                if (!validTraffic(frame)) delete frame.traffic;
                if (!validTurnPoint(frame.instruction)) delete frame.instruction.turnPoint;
                if (!validRoundaboutExit(frame.instruction)) delete frame.instruction.roundaboutExit;
            }
            receive(frame);
        }
        return true;
    };
}
function createNavigation() {
    let data, receivedAt, geometry = [], encoded, geometryKey, endpointKey, verifiedEndpoint, geometryError;
    let itinerary, itineraryKey, itineraryAt, preview, previewEncoded, previewKey;
    const fresh = now => data && now >= receivedAt && now - receivedAt <= 5000 && now >= data.at && now - data.at <= 5000;
    return {
        theme(now) { return fresh(now) ? data.theme : 'auto'; },
        receive(frame, now) {
            const route = frame && frame.route;
            const staleRoute = route && frame.routeKey && route.key !== frame.routeKey;
            data = staleRoute ? Object.assign({}, frame, { route: null, routeStatus: 'waiting' }) : frame;
            receivedAt = now;
            const candidate = frame && frame.controls && frame.controls.status === 'preview' && frame.controls.plan;
            const proposed = candidate && candidate.geometry;
            if (!proposed) { preview = previewEncoded = previewKey = undefined; }
            else if (previewEncoded !== proposed.encoded || previewKey !== proposed.key) {
                previewEncoded = proposed.encoded; previewKey = proposed.key; preview = undefined;
                const stops = frame.controls.stops;
                try {
                    const end = stops[stops.length - 1];
                    const path = decodePolyline(proposed.encoded);
                    if (path.length <= 960 && validPoint(candidate.origin) && validPoint(end) &&
                        distance(path[0], candidate.origin) <= 400 && distance(path[path.length - 1], end) <= 200)
                        preview = { key: proposed.key, points: path };
                } catch (_) {}
            }
            if (frame && frame.state === 'inactive') { itinerary = undefined; itineraryKey = undefined; }
            if (frame && frame.state === 'active' && frame.routeKey) {
                if (itineraryKey !== frame.routeKey) { itinerary = undefined; itineraryKey = frame.routeKey; }
                if (frame.segments.length) {
                    const ids = new Set(frame.segments.map(stop => stop.id));
                    const visited = itinerary ? itinerary.filter(stop => stop.completed && stop.id !== undefined && !ids.has(stop.id)) : [];
                    itinerary = visited.slice(0, 24 - frame.segments.length).concat(frame.segments);
                    itineraryAt = now;
                }
            }
            if (!route || staleRoute) {
                geometry = [];
                encoded = geometryKey = endpointKey = verifiedEndpoint = geometryError = null;
                return;
            }
            const final = frame.destinations.find((d) => d.final);
            const last = frame.segments[frame.segments.length - 1];
            const destination = final && final.position || (frame.state === 'active' && frame.routeKey === route.key && validPoint(last) ? last : null);
            // Some active frames retain arrival time and distance while omitting
            // the coordinates. Validate a refreshed export against the last
            // verified endpoint only for the same uninterrupted route.
            const point = destination || (geometryKey === route.key ? verifiedEndpoint : null);
            const end = point && point.latitude + ':' + point.longitude;
            if (geometryKey === route.key && encoded === route.encoded && endpointKey === end) return;
            geometryKey = route.key; encoded = route.encoded; endpointKey = end;
            try { geometry = routeGeometry(encoded, point); verifiedEndpoint = point; geometryError = null; }
            catch (err) { geometry = []; verifiedEndpoint = null; geometryError = err.message; }
        },
        snapshot(now) {
            if (!fresh(now)) return { state: 'unavailable', points: [], destinations: [], segments: [], theme: 'auto' };
            const current = data.route && now >= data.route.at;
            const stops = itinerary && data.state === 'active' && itineraryKey === data.routeKey &&
                now >= itineraryAt && now - itineraryAt < 15000 ? itinerary : data.segments;
            return Object.assign({}, data, { points: current ? geometry : [], geometryError, segments: stops, preview });
        }
    };
}
module.exports = { createNavigation, consume, decodePolyline, routeGeometry, validate, distance, commandReceipt };
