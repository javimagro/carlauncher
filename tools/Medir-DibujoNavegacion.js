'use strict';

// Run with Node 8 and a checkout with its installed artwork. No vehicle or network is required.
const path = require('path');
const base = path.resolve(process.argv[2] || path.join(__dirname, '..'), 'native/javi-carlab');
const { Recorder, imageById } = require(path.join(base, 'vendor/kit_record'));
const { drawNavigation } = require(path.join(base, 'navigation-view'));
const { createNavigationUI } = require(path.join(base, 'navigation-ui'));
const { loadArtwork } = require(path.join(base, 'drivehub-data'));

const location = { latitude: 40.41, longitude: -3.7 }, vehicle = { location };
const points = Array.from({ length: 12000 }, (_, i) => ({
    latitude: location.latitude + i * .000005, longitude: location.longitude + i * .000006
}));
const nav = { state: 'active', theme: 'day', points, destinations: [], segments: [] };
const ui = createNavigationUI({ createNavigationMap: () => ({
    draw() {}, status: () => ({ ready: true }), update() {}, close() {}
}) }, () => {});
const cv = new Recorder(1960, 520), times = [];
const moving = process.argv.includes('--movimiento');
let checksum = 0, words = 0;
try {
    ui.update(nav, vehicle, true, 1000);
    for (let i = 0; i < 220; i++) {
        cv.reset();
        if (moving) ui.state.camera = Object.assign({}, ui.state.camera, {
            latitude: location.latitude + i * .000011, longitude: location.longitude + i * .000013, bearing: i * .075
        });
        const start = process.hrtime();
        drawNavigation(cv, nav, vehicle, 1, 1000, ui);
        const elapsed = process.hrtime(start);
        if (i >= 20) {
            times.push(elapsed[0] * 1000 + elapsed[1] / 1e6);
            const commands = cv.words();
            words += commands.length;
            for (const word of new Uint32Array(commands.buffer, commands.byteOffset, commands.length))
                checksum = Math.imul(checksum ^ word, 16777619) >>> 0;
        }
    }
} finally { ui.close(); }
times.sort((a, b) => a - b);
const before = new Set(imageById.keys());
for (let i = 0; i < 5; i++) {
    const artwork = loadArtwork();
    if (!artwork('range')) throw new Error('Falta el atlas de la aplicación');
    if (artwork.close) artwork.close();
}
const backingBuffers = new Set();
for (const [id, img] of imageById) {
    if (!before.has(id)) backingBuffers.add(img.data.buffer);
}
console.log(JSON.stringify({ node: process.version, samples: times.length, moving, words, checksum,
    p50: times[100], p95: times[190], max: times[199],
    retainedAtlasBytes: Array.from(backingBuffers).reduce((total, buffer) => total + buffer.byteLength, 0) }));
