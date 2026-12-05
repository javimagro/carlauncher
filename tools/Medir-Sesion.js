'use strict';

// Local bench, Node 8. Use the same script and runtime for both checkouts.
const path = require('path'), { EventEmitter } = require('events');
const root = path.resolve(process.argv[2] || '.'), cycles = Number(process.argv[3] || 4), steps = Number(process.argv[4] || 240);
const now = () => { const t = process.hrtime(); return t[0] * 1000 + t[1] / 1e6; };
const stats = series => {
    if (!series.length) return null;
    const sorted = series.slice().sort((a, b) => a - b);
    const at = p => +sorted[Math.ceil(p * sorted.length) - 1].toFixed(3);
    return { n: sorted.length, p50: at(.50), p95: at(.95), max: at(1) };
};
const start = now(), createSession = require(path.join(root, 'native/javi-carlab/drivehub-session'));
const loadedMs = now() - start;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const memory = [], latency = [], first = [], intervals = [], fpsGaps = [];
let frames = 0, words = 0, network = 0, hiddenFrames = 0, peakRss = 0, nextSnapshot = start;
const samples = [];
async function oneCycle() {
    const at = now(), gpu = new EventEmitter();
    let since = 0, lastFrame, hidden = false;
    Object.assign(gpu, { place() {}, claim() {}, show() {}, close() {}, frame(cv) {
        const tick = now();
        if (!lastFrame) first.push(tick - at);
        if (hidden) hiddenFrames++;
        if (since) { latency.push(tick - since); since = 0; }
        if (lastFrame && !hidden) fpsGaps.push(tick - lastFrame);
        lastFrame = tick; frames++; words += cv.words().length;
    } });
    const session = createSession(gpu, { useOap: true, area: () => ({ scale: 1 }),
        fixture: { news: [] }, get: () => { network++; return Promise.reject(new Error('OFFLINE_FIXTURE')); } });
    try {
        gpu.emit('ready', {}, { touch: true }); session.show(true); gpu.emit('state', { onScreen: true });
        for (let i = 0; i < steps; i++) {
            if (i % 40 === 26) { hidden = true; gpu.emit('state', { onScreen: false }); }
            if (i % 40 === 32) { hidden = false; lastFrame = now(); gpu.emit('state', { onScreen: true }); }
            const t = Date.now(), moving = i % 40 < 25;
            const row = (signal, fields) => ({ signal, fields, status: 'sample', sampledAt: t, freshForMs: 4000 });
            session.telemetry([row('statusChargeOfBatteryHybrid', { displayChargingConditionHighVoltageStorage: 142 }),
                row('displayRangeElectricVehicle', { displayRangeElectricVehicle: 318 }), row('statusCarSpeed2', { speedVehicleCentreOfGravity: moving ? (i % 120) * 64 : 0 }),
                row('rawPositionData', { 'position.coordinatesValid': moving, 'position.latitude': 40 + i / 10000,
                    'position.longitude': -3 + Math.sin(i / 10) / 1000 })]);
            if (!hidden && i % 3 === 0) {
                since = now();
                session.controller({ knob: Math.abs(i % 24 - 12), press: 0, tilt: 0 });
            }
            if (i % 20 === 0) {
                const usage = process.memoryUsage();
                peakRss = Math.max(peakRss, usage.rss);
                if (now() >= nextSnapshot) {
                    samples.push({ s: Math.round((now() - start) / 1000), rss: usage.rss, heapUsed: usage.heapUsed,
                        external: usage.external, handles: process._getActiveHandles().length });
                    nextSnapshot = now() + 30000;
                }
            }
            await wait(36);
        }
    } finally { await session.close(); }
}
(async () => {
    const cpu = process.cpuUsage(); let last = now();
    const timer = setInterval(() => { const t = now(); intervals.push(Math.max(0, t - last - 10)); last = t; }, 10);
    try {
        for (let c = 0; c < cycles; c++) {
            await oneCycle(); await wait(100);
            if (global.gc) global.gc();
            memory.push(process.memoryUsage());
        }
    } finally { clearInterval(timer); }
    console.log(JSON.stringify({ platform: process.platform, node: process.version, cycles, steps, elapsedMs: now() - start,
        loadedMs, firstFrameMs: first, inputToRecorderMs: stats(latency), loopDelayMs: stats(intervals),
        visibleFrameGapMs: stats(fpsGaps), frames, words, network, hiddenFrames, peakRss,
        cpuMicroseconds: process.cpuUsage(cpu), memoryAfterClose: memory, samples }, null, 2));
    if (hiddenFrames || network) process.exitCode = 1;
})().catch(err => { console.error(err); process.exitCode = 1; });
