'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { makeImage } = require('./vendor/kit_record');
const { drawVehicleMarker } = require('./navigation-vehicle-marker');
let loading = false, ready = false, archive = null, entries = {}, start = 0;
const images = Object.create(null), listeners = new Set();
// Application-lifetime atlas. Load once asynchronously; first frame need not wait.
function preload(done) {
    if (done) listeners.add(done);
    function finish() { ready = true; const callbacks = Array.from(listeners); listeners.clear(); callbacks.forEach((fn) => fn()); }
    if (ready) { if (done) { listeners.delete(done); setImmediate(done); } }
    else if (!loading) {
        loading = true;
        fs.readFile(path.join(__dirname, 'navigation-icons.rgba.gz'), (error, bytes) => {
            if (error || bytes.length > 512 * 1024) return finish();
            zlib.gunzip(bytes, (err, raw) => {
                try {
                    if (err || raw.length < 4 || raw.length > 8 * 1024 * 1024) return finish();
                    const offset = 4 + raw.readUInt32LE(0);
                    if (offset > 65536 || offset > raw.length) return finish();
                    const index = JSON.parse(raw.toString('utf8', 4, offset));
                    if (Object.keys(index).length > 256 || Object.keys(index).some((key) => {
                        const e = index[key]; return !Array.isArray(e) || e.length !== 3 || e[0] !== 72 || e[1] !== 72 ||
                            !Number.isInteger(e[2]) || e[2] < 0 || offset + e[2] + e[0] * e[1] * 4 > raw.length;
                    })) return finish();
                    archive = raw; start = offset; entries = index;
                } catch (_) { /* The geometric fallback stays usable if an asset is missing. */ }
                finish();
            });
        });
    }
    return () => listeners.delete(done);
}
// Exact reference atlas first; geometry also covers primitives absent from the atlas.
function icon(cv, name, x, y, ink, surface, scale) {
    scale = scale || 1;
    const alias = name === 'stop' ? 'close' : name === 'save-destination' ? 'recent' : name;
    const key = alias + '-' + String(ink).replace('#', '').toUpperCase(), entry = entries[key];
    if (entry && archive) {
        if (!images[key]) images[key] = makeImage(entry[0], entry[1], archive.subarray(start + entry[2], start + entry[2] + entry[0] * entry[1] * 4));
        cv.image(images[key], x - 18 * scale, y - 18 * scale, 36 * scale, 36 * scale); return true;
    }
    const path = (points, width) => cv.polyline(points.map((p) => [x + p[0] * scale, y + p[1] * scale]), (width || 2.5) * scale, ink);
    const ring = (r) => cv.arc(x, y, (r - 2) * scale, r * scale, 0, 360, ink);
    if (name === 'back') { path([[-1, -10], [-11, 0], [-1, 10]]); path([[-11, 0], [11, 0]]); }
    else if (name === 'next') path([[-5, -9], [4, 0], [-5, 9]]);
    else if (name === 'close' || name === 'stop') { path([[-8, -8], [8, 8]]); path([[8, -8], [-8, 8]]); }
    else if (name === 'settings') {
        ring(10); cv.circle(x, y, 4 * scale, surface);
        for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; path([[Math.cos(a) * 8, Math.sin(a) * 8], [Math.cos(a) * 15, Math.sin(a) * 15]], 5); }
    } else if (name === 'recent' || name === 'save-destination') path([[-9, 13], [-9, -13], [9, -13], [9, 13], [0, 8], [-9, 13]]);
    else if (name === 'chargers') {
        cv.roundRect(x - 12 * scale, y - 15 * scale, 18 * scale, 30 * scale, 2 * scale, ink);
        cv.polyline([[x - 3 * scale, y - 9 * scale], [x - 8 * scale, y + 1 * scale], [x - 2 * scale, y + 1 * scale], [x - 6 * scale, y + 10 * scale]], 2 * scale, surface);
        path([[11, -8], [11, 11], [7, 11]]); path([[8, -7], [14, -7]]);
    } else if (name === 'fuel') {
        cv.strokeRoundRect(x - 12 * scale, y - 14 * scale, 16 * scale, 27 * scale, 2 * scale, 2 * scale, ink);
        path([[-8, -8], [0, -8]]);
        path([[4, -2], [8, -2], [8, 8], [12, 8], [12, -6], [8, -10]]);
        path([[-15, 13], [7, 13]]);
    } else if (name === 'parking') {
        cv.strokeRoundRect(x - 15 * scale, y - 15 * scale, 30 * scale, 30 * scale, 5 * scale, 2 * scale, ink);
        path([[-4, 8], [-4, -8], [3, -8], [6, -6], [6, -2], [3, 0], [-4, 0]]);
    } else if (name === 'hospital') {
        path([[-11, 0], [11, 0]], 5); path([[0, -11], [0, 11]], 5);
    } else if (name === 'shopping') {
        cv.strokeRoundRect(x - 11 * scale, y - 5 * scale, 22 * scale, 17 * scale, 3 * scale, 2.5 * scale, ink);
        path([[-5, -5], [-5, -10], [-3, -13], [3, -13], [5, -10], [5, -5]]);
    } else if (name === 'beach') {
        path([[-14, 0], [-11, -6], [-5, -10], [2, -11], [9, -8], [13, -3], [14, 1], [-14, 0]]);
        path([[1, 1], [-2, 12], [2, 13]]);
    } else if (name === 'viewpoint') {
        path([[-11, -2], [-9, -10], [-4, -10], [-2, -2], [2, -2], [4, -10], [9, -10], [11, -2]]);
        for (const sign of [-1, 1]) cv.arc(x + 7 * sign * scale, y + 4 * scale, 4.5 * scale, 7 * scale, 0, 360, ink);
    } else if (name === 'metro') {
        path([[-11, 10], [-11, -10], [0, 3], [11, -10], [11, 10]], 3.2);
    } else if (name === 'rail-station' || name === 'bus-station') {
        cv.strokeRoundRect(x - 10 * scale, y - 13 * scale, 20 * scale, 23 * scale, 4 * scale, 2 * scale, ink);
        path([[-7, -3], [7, -3]]);
        for (const sign of [-1, 1]) cv.circle(x + sign * 5 * scale, y + 4 * scale, 1.8 * scale, ink);
        if (name === 'rail-station') {
            path([[-6, 10], [-10, 15]]); path([[6, 10], [10, 15]]);
        } else { path([[-6, 9], [-6, 13]], 4); path([[6, 9], [6, 13]], 4); }
    } else if (name === 'airport') {
        path([[0, -14], [0, 11]], 3);
        path([[-14, 3], [0, -4], [14, 3]], 3);
        path([[-5, 13], [0, 9], [5, 13]]);
    } else if (name === 'ferry') {
        path([[-13, 2], [0, -3], [13, 2], [9, 9], [-9, 9], [-13, 2]]);
        path([[-7, -1], [-7, -8], [7, -8], [7, -1]]); path([[0, -8], [0, -13]]);
        path([[-13, 13], [-8, 15], [0, 13], [8, 15], [13, 13]]);
    } else if (name === 'harbor') {
        cv.arc(x, y - 10 * scale, 2.4 * scale, 5 * scale, 0, 360, ink);
        path([[0, -5], [0, 13]]); path([[-7, -1], [7, -1]]);
        path([[-13, 3], [-11, 9], [-6, 12], [0, 13], [6, 12], [11, 9], [13, 3]]);
    } else if (name === 'water-sport') {
        for (const dy of [-5, 5]) {
            path([[-13, dy], [-9, dy + 3], [-5, dy + 3], [0, dy - 2],
                [5, dy + 3], [9, dy + 3], [13, dy]]);
        }
    } else if (name === 'education') {
        path([[-14, -4], [0, -10], [14, -4], [0, 2], [-14, -4]]);
        path([[-8, -1], [-8, 7], [0, 11], [8, 7], [8, -1]]); path([[13, -3], [13, 7]]);
    } else if (name === 'library') {
        path([[0, -7], [-8, -11], [-14, -10], [-14, 9], [-8, 8], [0, 12], [8, 8], [14, 9], [14, -10], [8, -11], [0, -7]], 2.5);
        path([[0, -7], [0, 12]]);
    } else if (name === 'culture') {
        path([[-13, 11], [-13, -11], [13, -11], [13, 11], [-13, 11]], 2.5);
        path([[-4, -10], [-5, -2], [-10, 4], [-13, 5]]);
        path([[4, -10], [5, -2], [10, 4], [13, 5]]);
    } else if (name === 'golf') {
        path([[-3, 10], [-3, -13], [11, -9], [-3, -4]]);
        path([[-11, 12], [5, 12]]);
    } else if (name === 'sport') {
        ring(12); path([[-10, -5], [0, -2], [10, -5]]); path([[0, -2], [0, 10]]);
    } else if (name === 'park') {
        path([[-11, 6], [-8, 1], [-10, 1], [-5, -6], [-7, -6], [0, -14], [7, -6], [5, -6],
            [10, 1], [8, 1], [11, 6], [-11, 6]]);
        path([[0, 7], [0, 13]], 3);
    } else if (name === 'amusement-park') {
        cv.arc(x, y - 3 * scale, 9.5 * scale, 11.5 * scale, 0, 360, ink);
        path([[-8, -3], [8, -3]]); path([[0, -12], [0, 6]]);
        path([[-7, 13], [0, -3], [7, 13]]); path([[-10, 13], [10, 13]]);
    } else if (name === 'service-area') {
        cv.strokeRoundRect(x - 13 * scale, y - 12 * scale, 26 * scale, 24 * scale, 4 * scale, 2 * scale, ink);
        path([[5, -6], [-3, -6], [-5, -4], [-5, -1], [4, 1], [5, 3], [5, 5], [3, 6], [-5, 6]], 2.8);
    } else if (name === 'rest-area') {
        path([[-14, 4], [14, 4]]); path([[-9, -5], [9, -5]]);
        path([[-4, -5], [-11, 12]]); path([[4, -5], [11, 12]]);
    } else if (name === 'town-hall') {
        path([[-13, 12], [-13, -2], [13, -2], [13, 12], [-13, 12]]);
        path([[0, -2], [0, -14], [10, -14], [7, -10], [0, -10]]);
        path([[-3, 12], [-3, 5], [3, 5], [3, 12]]);
    } else if (name === 'industry') {
        path([[-13, 11], [-13, -4], [-5, -9], [-5, -3], [3, -9], [3, -3], [8, -3],
            [8, -13], [13, -13], [13, 11], [-13, 11]]);
        path([[-8, 5], [-5, 5]]); path([[0, 5], [3, 5]]); path([[8, 5], [10, 5]]);
    } else if (name === 'castle') {
        path([[-12, 12], [-12, -11], [-8, -11], [-8, -6], [-4, -6], [-4, -11], [4, -11],
            [4, -6], [8, -6], [8, -11], [12, -11], [12, 12], [-12, 12]]);
        path([[-4, 12], [-4, 5], [-2, 2], [2, 2], [4, 5], [4, 12]]);
    } else if (name === 'landmark') {
        path([[-14, -5], [0, -13], [14, -5], [-14, -5]]);
        for (const dx of [-8, 0, 8]) path([[dx, -4], [dx, 10]]);
        path([[-14, 11], [14, 11]]);
    } else if (name === 'battery') {
        cv.strokeRoundRect(x - 14 * scale, y - 7 * scale, 26 * scale, 14 * scale, 2 * scale, 2 * scale, ink); path([[15, -3], [15, 3]], 3);
    } else if (name === 'camera-triangle') {
        drawVehicleMarker(cv, x, y + 2 * scale, 0, ink === '#F4F7FB', false, .65 * scale);
    } else if (name === 'camera-north') {
        const triangle = (points, color) => cv.triangle(points.map(([dx, dy]) => [x + dx * scale, y + dy * scale]), color);
        triangle([[0, -17], [-9, -2], [0, -2]], '#FF7378');
        triangle([[0, -17], [9, -2], [0, -2]], '#BD3F4C');
        triangle([[-9, 2], [0, 17], [0, 2]], ink);
        triangle([[0, 17], [9, 2], [0, 2]], '#7F9FC6');
    } else if (name === 'center') {
        cv.quad([[x, y - 16 * scale], [x + 11 * scale, y + 12 * scale], [x, y + 6 * scale], [x, y - 16 * scale]], ink);
        cv.quad([[x, y - 16 * scale], [x, y + 6 * scale], [x - 11 * scale, y + 12 * scale], [x, y - 16 * scale]], '#7F9FC6');
    } else if (name === 'fit') {
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => path([[a * 5, b * 13], [a * 13, b * 13], [a * 13, b * 5]]));
    } else if (name === 'audio' || name === 'audio-muted') {
        path([[-12, -5], [-6, -5], [1, -11], [1, 11], [-6, 5], [-12, 5], [-12, -5]]);
        if (name === 'audio-muted') { path([[6, -4], [14, 4]]); path([[6, 4], [14, -4]]); }
        else { cv.arc(x + 2 * scale, y, 7 * scale, 9 * scale, -55, 55, ink); cv.arc(x + 2 * scale, y, 12 * scale, 14 * scale, -55, 55, ink); }
    } else if (name === 'assistant') {
        cv.strokeRoundRect(x - 5 * scale, y - 14 * scale, 10 * scale, 20 * scale, 5 * scale, 2 * scale, ink);
        path([[-10, 0], [-10, 5], [-5, 11], [5, 11], [10, 5], [10, 0]]); path([[0, 11], [0, 16]]);
    } else if (name === 'search') { cv.arc(x - 3 * scale, y - 3 * scale, 7 * scale, 9 * scale, 0, 360, ink); path([[4, 4], [12, 12]]); }
    else if (name === 'page-up' || name === 'page-down') { const d = name === 'page-up' ? -1 : 1; path([[-9, -4 * d], [0, 5 * d], [9, -4 * d]]); }
    else if (name === 'circle-plus') { ring(11); path([[-6, 0], [6, 0]]); path([[0, -6], [0, 6]]); }
    else if (name === 'info') { ring(12); path([[0, -1], [0, 8]]); cv.circle(x, y - 6 * scale, 1.5 * scale, ink); }
    else if (name === 'check') path([[-7, 0], [-2, 5], [8, -6]]);
    else if (name === 'clock') { ring(10); path([[0, -6], [0, 0], [5, 3]]); }
    else if (name === 'destination') { path([[-8, 14], [-8, -13], [10, -13], [10, 1], [-8, 1]]); path([[-7, -6], [9, -6]]); path([[1, -12], [1, 0]]); }
    else if (name === 'route-panel') { path([[-10, 12], [-10, -4], [8, -4], [8, -12]]); cv.circle(x - 10 * scale, y + 12 * scale, 3 * scale, ink); path([[3, -8], [8, -13], [13, -8]]); }
    else return false;
    return true;
}
module.exports = { icon, preload };
