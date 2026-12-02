'use strict';

// DriveHub: forecast age 10 minutes, movement 1 km, periodic check every minute.
const refreshMs = 10 * 60 * 1000, checkMs = 60000, movementKm = 1;
const validLocation = (p) => !!p && Number.isFinite(p.latitude) && Math.abs(p.latitude) <= 90 &&
    Number.isFinite(p.longitude) && Math.abs(p.longitude) <= 180;
function distance(a, b) {
    const lat = (a.latitude + b.latitude) * Math.PI / 360;
    return 111.2 * Math.hypot(a.latitude - b.latitude, (a.longitude - b.longitude) * Math.cos(lat));
}
const rounded = (point) => ({ latitude: Number(point.latitude.toFixed(3)), longitude: Number(point.longitude.toFixed(3)) });
function nameFor(location, get) {
    const point = location.longitude + ',' + location.latitude;
    const url = 'https://api-features.ign.es/collections/administrativeunit/items?bbox=' + point + ',' + point +
        '&limit=1&skipGeometry=true&f=json';
    return Promise.resolve().then(() => get(url, 16 * 1024)).then((bytes) => {
        const { features } = JSON.parse(bytes.toString('utf8'));
        const properties = Array.isArray(features) && features[0] && features[0].properties;
        const name = properties && /^(Municipio|Provincia)$/i.test(properties.nationallevelname) && properties.nameunit;
        return typeof name === 'string' ? name.slice(0, 100).replace(/[\x00-\x1f\x7f]/g, ' ').trim() : '';
    }).catch(() => '');
}
function createWeather(options, changed) {
    const clock = options.now || Date.now;
    let cache = options.cache;
    if (!cache || !validLocation(cache.location) || !Number.isFinite(cache.at) || !cache.value || !Number.isFinite(cache.value.temp)) cache = null;
    if (cache && cache.value.name === 'Ubicación actual') {
        cache = Object.assign({}, cache, { value: Object.assign({}, cache.value, { name: '' }) });
    }
    let location, active = false, closed = false, pending = false, generation = 0, checkAt = 0, retryAt = 0, failed = false;
    let value, status = 'location';
    function usable(now) {
        // A saved forecast from a previous run needs a nearby fix. A forecast
        // already shown stays visible until its replacement arrives or it expires.
        return active && cache && now >= cache.at && now - cache.at < refreshMs * 2 &&
            (value === cache.value || location && distance(cache.location, location) < movementKm) ? cache.value : undefined;
    }
    function publish(now) {
        const next = usable(now);
        const nextStatus = failed ? 'offline' : next ? 'ready' : !location ? 'location' : 'loading';
        if (next !== value || nextStatus !== status) { value = next; status = nextStatus; changed(value, status, cache && cache.at); }
    }
    function suspend() {
        if (active) { active = false; generation++; checkAt = 0; }
    }
    return {
        update(point, now, visible) {
            if (closed) return;
            if (!visible) { suspend(); return; }
            active = true;
            if (!validLocation(point)) {
                if (location) { generation++; checkAt = retryAt = 0; failed = false; }
                location = undefined; publish(now); return;
            }
            location = { latitude: point.latitude, longitude: point.longitude };
            publish(now);
            if (pending || now < retryAt || now < checkAt) return;
            checkAt = now + checkMs;
            if (cache && now >= cache.at && now - cache.at < refreshMs && distance(cache.location, location) < movementKm) return;
            const request = { location, generation };
            const valid = () => !closed && active && request.generation === generation && location && distance(request.location, location) < movementKm;
            const requestPoint = rounded(location);
            pending = true;
            Promise.resolve().then(() => {
                if (!valid()) return;
                const previous = cache && rounded(cache.location);
                const savedName = previous && previous.latitude === requestPoint.latitude && previous.longitude === requestPoint.longitude && cache.value.name;
                const name = savedName || nameFor(requestPoint, options.get);
                const forecast = Promise.resolve().then(() => options.get(options.url(requestPoint), 512 * 1024))
                    .then((bytes) => valid() ? options.parse(JSON.parse(bytes.toString('utf8')), '') : undefined);
                return Promise.all([forecast, name]);
            }).then((result) => {
                if (!result || !valid()) return;
                const [forecast, name] = result;
                if (!forecast) return;
                cache = { location: request.location, at: clock(), value: Object.assign(forecast, { name }) };
                if (options.store) options.store(cache);
                retryAt = 0; failed = false;
            }).catch(() => {
                if (!valid()) return;
                retryAt = clock() + checkMs; failed = true;
            }).then(() => {
                pending = false;
                if (!valid()) checkAt = 0;
                if (!closed && active) publish(clock());
            });
        },
        snapshot: usable,
        suspend,
        close() { closed = true; suspend(); }
    };
}
module.exports = { createWeather, distance, validLocation, refreshMs, movementKm };
