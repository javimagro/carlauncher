'use strict';

const limit = 960;
const point = p => p && Number.isFinite(p.latitude) && Math.abs(p.latitude) <= 90 &&
    Number.isFinite(p.longitude) && Math.abs(p.longitude) <= 180;
const near = (a, b) => {
    const radians = Math.PI / 180;
    const dLat = (a.latitude - b.latitude) * radians, dLon = (a.longitude - b.longitude) * radians;
    const h = Math.pow(Math.sin(dLat / 2), 2) + Math.cos(a.latitude * radians) * Math.cos(b.latitude * radians) * Math.pow(Math.sin(dLon / 2), 2);
    return 12742000 * Math.asin(Math.sqrt(Math.min(1, h)));
};
const key = r => r && Number.isSafeInteger(r.sessionID) && Number.isSafeInteger(r.routeHandle) &&
    r.sessionID >= 0 && r.routeHandle > 0 && r.routeHandle < 0xffffffff ? r.sessionID + ':' + r.routeHandle : null;

function encode(points) {
    let a = 0, b = 0, encoded = '';
    function delta(val) {
        let v = val < 0 ? -val * 2 - 1 : val * 2;
        while (v >= 32) { encoded += String.fromCharCode((v & 31) + 95); v >>>= 5; }
        encoded += String.fromCharCode(v + 63);
    }
    for (const p of points) {
        const lat = Math.round(p.latitude * 1e5), lon = Math.round(p.longitude * 1e5);
        delta(lat - a); delta(lon - b); a = lat; b = lon;
    }
    return encoded;
}

function readPreview(query, route, start, stops, metres) {
    const identity = key(route);
    if (!identity || !Number.isFinite(metres) || metres < 100 || metres > 2500000 ||
        !point(start) || !Array.isArray(stops) || !stops.length || stops.length > 24 || !stops.every(point))
        return Promise.resolve(null);
    const step = Math.max(35, metres / (limit - 1));
    const count = Math.ceil(metres / step) + 1;
    const offsets = Array.from({ length: count }, (_, i) => metres * (count - 1 - i) / (count - 1));
    return Promise.resolve().then(() => query(route, offsets)).then(reply => {
        if (!reply || key(reply.route) !== identity || !Array.isArray(reply.points) || reply.points.length !== count) return null;
        const points = reply.points;
        if (!points.every(point) || near(points[0], start) > 400 || near(points[count - 1], stops[stops.length - 1]) > 200) return null;
        let length = 0, next = 0;
        const interval = metres / (count - 1);
        for (let i = 0; i < count; i++) {
            if (i) {
                const span = near(points[i - 1], points[i]);
                if (span > interval + 35) return null;
                length += span;
            }
            if (next < stops.length && near(points[i], stops[next]) <= Math.max(90, interval * .61)) next++;
        }
        // Reject unrelated or shortened geometry, including routes that skip their chargers.
        if (next !== stops.length || length < metres * .72 || length > metres * 1.08) return null;
        return { key: identity, encoded: encode(points) };
    }, () => null);
}

module.exports = { readPreview };
