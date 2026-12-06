'use strict';

const { EventEmitter } = require('events');
const { owned } = require('./drivehub-network');

// DriveHub: forecast age 10 minutes, movement 1 km, periodic check every minute.
const refreshMs = 10 * 60 * 1000, checkMs = 60000, movementKm = 1;
const nameSource = 'ign-wms';
const validLocation = (p) => !!p && Number.isFinite(p.latitude) && Math.abs(p.latitude) <= 90 &&
    Number.isFinite(p.longitude) && Math.abs(p.longitude) <= 180;
function distance(a, b) {
    const lat = (a.latitude + b.latitude) * Math.PI / 360;
    return 111.2 * Math.hypot(a.latitude - b.latitude, (a.longitude - b.longitude) * Math.cos(lat));
}
const rounded = (point) => ({ latitude: Number(point.latitude.toFixed(3)), longitude: Number(point.longitude.toFixed(3)) });
function nameFor(location, get) {
    const { longitude, latitude } = location, halfSpan = 0.0001;
    const bounds = [longitude - halfSpan, latitude - halfSpan, longitude + halfSpan, latitude + halfSpan];
    // Identify the centre pixel against the administrative polygons. Asking
    // API-Features for a point-sized bbox matches enclosing rectangles.
    const layer = 'AU.AdministrativeUnit';
    const url = 'https://www.ign.es/wms-inspire/unidades-administrativas?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetFeatureInfo' +
        '&LAYERS=' + layer + '&QUERY_LAYERS=' + layer + '&STYLES=&SRS=EPSG:4326&WIDTH=101&HEIGHT=101&X=50&Y=50' +
        '&FORMAT=image/png&INFO_FORMAT=application/json&FEATURE_COUNT=8&propertyName=nationallevel,nameunit&BBOX=' +
        bounds.map(value => value.toFixed(6)).join(',');
    return Promise.resolve().then(() => get(url, 16 * 1024)).then((bytes) => {
        const { features } = JSON.parse(bytes.toString('utf8'));
        if (!Array.isArray(features)) return {};
        const municipalities = new Set(), provinces = new Set();
        for (const feature of features) {
            const p = feature && feature.properties;
            if (!p || typeof p.nameunit !== 'string' || typeof p.nationallevel !== 'string') continue;
            const name = p.nameunit.slice(0, 100).replace(/[\x00-\x1f\x7f]/g, ' ').trim();
            if (!name) continue;
            if (p.nationallevel.endsWith('/4thOrder')) municipalities.add(name);
            else if (p.nationallevel.endsWith('/3rdOrder')) provinces.add(name);
        }
        if (municipalities.size === 1) return { name: municipalities.values().next().value, nameKind: 'municipality' };
        return provinces.size === 1 ? { name: provinces.values().next().value, nameKind: 'province' } : {};
    }).catch(() => ({}));
}
function createWeather(options, changed) {
    const clock = options.now || Date.now;
    let cache, classifySavedName = false;
    function restore(item) {
        if (cache || !item || !validLocation(item.location) || !Number.isFinite(item.at)) return;
        const v = item.value;
        if (!v || !Number.isFinite(v.temp) || typeof v.name !== 'string' || v.name.length > 100 ||
            !Array.isArray(v.hours) || v.hours.length > 3 || !v.hours.every(h => h && typeof h.time === 'string') ||
            !Array.isArray(v.dailyRain) || v.dailyRain.length > 7 || !v.dailyRain.every(day =>
                day && typeof day.label === 'string' && Array.isArray(day.hours) && day.hours.length <= 25 &&
                day.hours.every(h => h && typeof h.label === 'string'))) return;
        classifySavedName = item.nameSource === nameSource && !!v.name && v.nameKind !== 'province' && v.nameKind !== 'municipality';
        cache = item.nameSource === nameSource && !classifySavedName ? item :
            Object.assign({}, item, { value: Object.assign({}, v, { name: '', nameKind: undefined }) });
    }
    restore(options.cache);
    let location, pending, active = false, closed = false, checkAt = 0, retryAt = 0, failed = false;
    let value, status = 'location';
    function usable(now) {
        // A saved forecast from a previous run needs a nearby fix. A forecast
        // already shown stays visible until its replacement arrives or it expires.
        return active && cache && now >= cache.at && now - cache.at < refreshMs * 2 &&
            (value === cache.value || location && distance(cache.location, location) < movementKm) ? cache.value : undefined;
    }
    function publish(now) {
        const next = usable(now);
        if (next) next.previousLocation = !location || distance(cache.location, location) >= movementKm;
        const nextStatus = failed ? 'offline' : next ? 'ready' : !location ? 'location' : 'loading';
        if (next !== value || nextStatus !== status) { value = next; status = nextStatus; changed(value, status, cache && cache.at); }
    }
    function cancelPending() {
        if (!pending || pending.cancelled) return;
        pending.cancelled = true;
        pending.emit('cancel');
    }
    function suspend() {
        if (active) { active = false; cancelPending(); checkAt = 0; }
    }
    return {
        update(point, now, visible) {
            if (closed) return;
            if (!visible) { suspend(); return; }
            active = true;
            if (!validLocation(point)) {
                if (location) { cancelPending(); checkAt = retryAt = 0; failed = false; }
                location = undefined; publish(now); return;
            }
            location = { latitude: point.latitude, longitude: point.longitude };
            publish(now);
            if (pending && distance(pending.location, location) >= movementKm) cancelPending();
            if (pending || now < retryAt || now < checkAt) return;
            checkAt = now + checkMs;
            const recent = cache && cache.nameSource === nameSource && now >= cache.at &&
                now - cache.at < refreshMs && distance(cache.location, location) < movementKm;
            if (recent && !classifySavedName) return;
            const request = new EventEmitter();
            request.location = location; pending = request;
            const valid = () => !closed && active && !request.cancelled && location && distance(request.location, location) < movementKm;
            const get = async (url, limit) => {
                if (!valid()) throw Error('CANCELLED');
                const bytes = await owned(options.get, url, limit, request);
                if (!valid()) throw Error('CANCELLED');
                return bytes;
            };
            const requestPoint = rounded(location);
            Promise.resolve().then(() => {
                if (!valid()) return;
                const savedName = cache && cache.nameSource === nameSource &&
                    distance(cache.location, request.location) < 0.025 && cache.value.name && cache.value.nameKind &&
                    { name: cache.value.name, nameKind: cache.value.nameKind };
                const name = savedName || nameFor(request.location, get);
                const forecast = recent ? Promise.resolve(cache.value) : get(options.url(requestPoint), 512 * 1024)
                    .then((bytes) => valid() ? options.parse(JSON.parse(bytes.toString('utf8')), '') : undefined);
                return Promise.all([forecast, name]);
            }).then((result) => {
                if (!result || !valid()) return;
                const [forecast, name] = result;
                if (!forecast) return;
                cache = { location: recent ? cache.location : request.location, at: recent ? cache.at : clock(), nameSource,
                    value: Object.assign({}, forecast, { name: name.name || '', nameKind: name.nameKind }) };
                classifySavedName = false;
                if (options.store) options.store(cache);
                retryAt = 0; failed = false;
            }).catch(() => {
                if (!valid()) return;
                retryAt = clock() + checkMs; failed = true;
                cancelPending();
            }).then(() => {
                pending = undefined;
                if (!valid()) checkAt = 0;
                if (!closed && active) publish(clock());
            });
        },
        restore,
        snapshot: usable,
        suspend,
        close() { closed = true; suspend(); }
    };
}
function weatherPlace(weather) {
    const place = weather.nameKind === 'province' ? 'Prov. de ' + weather.name : weather.name;
    if (weather.previousLocation) return place ? 'Anterior · ' + place : 'Posición anterior';
    return place;
}
module.exports = { createWeather, distance, validLocation, refreshMs, movementKm, weatherPlace };
