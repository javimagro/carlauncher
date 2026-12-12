'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const createSession = require('../../native/javi-carlab/drivehub-session');
const { createNavigationRenderTrace } = require('../../native/javi-carlab/navigation-render-trace');
const { layout } = require('../../native/javi-carlab/aa-view');
const { application, renderer } = require('../../tools/Medir-FotogramasMapa');
const { sample, summary } = require('../../tools/Medir-RecursosMapa');

const resourceTargets = [{ role: 'BMWLauncher', pid: 23 }, { role: 'Renderer', pid: 24 }];

function resourceReader({ user, system, start, rss, replaced, vanished }) {
    let statReads = 0;
    return file => {
        if (file === '/proc/stat') return 'cpu 101 2 3 400 5 6 7 8 1 4\ncpu0 10 2 3 4 5 6 7 8\n';
        if (file.startsWith('/proc/24/') || vanished && file.endsWith('/status'))
            throw Object.assign(Error('Missing'), { code: 'ENOENT' });
        if (file.endsWith('/status')) return `Name:\tfixture\nVmRSS:\t${rss} kB\n`;
        const fields = Array(30).fill(0);
        fields[0] = 'S'; fields[11] = user; fields[12] = system;
        fields[19] = ++statReads === 2 && replaced ? start + 1 : start;
        return '23 (worker with ) in name) ' + fields.join(' ');
    };
}

test('resource samples exclude guest ticks, omit names and reject PID reuse during a read', () => {
    const data = { user: 25, system: 7, start: 1234, rss: 4096 };
    const now = (() => { let time = 10; return () => time++; })();
    assert.deepEqual(sample(resourceTargets, resourceReader(data), now), {
        startUs: 10, endUs: 11, total: 532,
        processes: [{ start: 1234, ticks: 32, rssKiB: 4096 }, null]
    });
    assert.deepEqual(sample(resourceTargets, resourceReader({ ...data, replaced: true }), now).processes, [null, null]);
    assert.deepEqual(sample(resourceTargets, resourceReader({ ...data, vanished: true }), now).processes, [null, null]);
});

test('resource summary keeps CPU and RSS separate across missing observations and a restarted PID', () => {
    const value = (start, ticks, rssKiB) => ({ start, ticks, rssKiB });
    const samples = [
        { total: 1000, processes: [value(100, 54, 1000), null] },
        { total: 1100, processes: [value(100, 64, 1300), null] },
        { total: 1220, processes: [null, null] },
        { total: 1300, processes: [value(100, 95, 1100), null] },
        { total: 1400, processes: [value(200, 21, null), null] },
        { total: 1500, processes: [value(200, 44, 500), null] },
        { total: 1600, processes: [value(200, 245, 520), null] }
    ];
    const [launcher, native] = summary(resourceTargets, samples);
    assert.equal(launcher.unavailable, 1);
    assert.deepEqual(launcher.instances, [
        { start: 100, samples: 3, cpuIntervals: 1, cpuPercentSystem: 10,
            firstRssKiB: 1000, lastRssKiB: 1100, peakRssKiB: 1300 },
        { start: 200, samples: 3, cpuIntervals: 1, cpuPercentSystem: 23,
            firstRssKiB: 500, lastRssKiB: 520, peakRssKiB: 520 }
    ]);
    assert.deepEqual(native, { role: 'Renderer', pid: 24, unavailable: 7, instances: [] });
});

test('BMW map instrumentation measures drawing separately and flushes before the view is hidden', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: 1000 });
    const gpu = Object.assign(new EventEmitter(), { place() {}, claim() {}, show() {}, grab() {}, frame: () => false, close() {} });
    const aa = { ready() {}, frame() {}, status: () => ({ state: 'waiting' }), setVisible() {}, close() {} };
    const batches = [], session = createSession(gpu, { fixture: {}, aa,
        area: () => ({ x: 0, y: 0, w: 1960, h: 520, scale: 1 }), navigationRenderTrace: batch => batches.push(batch) });
    try {
        session.show(true);
        gpu.emit('ready', {}, { touch: true });
        gpu.emit('state', { onScreen: true });
        t.mock.timers.tick(100);
        session.show(false);
        assert.deepEqual(batches, [], 'AA must stay outside the map trace');
        session.show(true);
        gpu.emit('state', { onScreen: true });
        for (const target of [layout.settings, layout.bmw]) {
            gpu.emit('touch', 'down', target.x + 8, target.y + 8);
            gpu.emit('touch', 'up', target.x + 8, target.y + 8);
        }
        t.mock.timers.tick(100);
        gpu.emit('state', { covered: true, onScreen: false });
        assert.equal(batches.length, 1);
        const [stats] = application('BMWLauncher mapa-render ' + JSON.stringify({ pid: 23, frames: batches[0] }));
        assert.ok(stats.frames > 0 && stats.mapMs.n === stats.frames && stats.wordsBytes > 0);
        assert.ok(stats.mapMs.max <= stats.drawHomeMs.max);
        assert.equal(stats.clientFalse, stats.frames);
        t.mock.timers.tick(100);
        assert.equal(batches.length, 1);
    } finally { await session.close(); }
});

test('application frame batches are bounded and false socket writes remain unconfirmed', () => {
    let time = 10;
    const batches = [], trace = createNavigationRenderTrace(batch => batches.push(batch), () => time);
    for (let i = 0; i < 65; i++) {
        const started = time;
        time += 8;
        trace.complete({ started, mapUs: 2 }, started + 5, i % 2 === 0, 100);
    }
    assert.deepEqual(batches.map(batch => batch.length), [64]);
    trace.flush();
    trace.flush();
    assert.deepEqual(batches.map(batch => batch.length), [64, 1]);
    const valid = application('BMWLauncher mapa-render {"pid":42,"frames":[[0,2,5,8,100,false],[0,2,5,8,100,0],[10,3,16,24,110,1]]}');
    assert.equal(valid[0].frames, 2);
    assert.equal(valid[0].clientFalse, 1);
    assert.equal(valid[0].wordsBytes, 210);
});

test('native frame traces separate exact repeats, skipped draws and partial frames across reconnects', () => {
    const trace = [
        '1 R callback 10 javi_carlab_frame', // First reception predates the trace.
        '1000 R frame-rx 11 javi_carlab_frame', '1100 R frame-same 11 javi_carlab_frame',
        '2000 R frame-rx 12 javi_carlab_frame',
        '2400 R frame-rx 30 other_app', '2500 R draw-start 30 other_app',
        '3000 R frame-rx 13 javi_carlab_frame', '4000 R draw-start 13 javi_carlab_frame',
        '4500 R draw-end 13 javi_carlab_frame', '5000 R commit 13 javi_carlab_frame',
        '8000 R callback 13 javi_carlab_frame',
        '9000 R frame-rx 14 javi_carlab_frame', '10000 R draw-start 14 javi_carlab_frame',
        '10600 R draw-end 14 javi_carlab_frame', '11000 R commit 14 javi_carlab_frame',
        '18000 R callback 14 javi_carlab_frame', '19000 R frame-rx 15 javi_carlab_frame',
        '20000 R frame-rx 1 javi_carlab_frame', '21000 R draw-start 1 javi_carlab_frame',
        '22000 R commit 1 javi_carlab_frame'
    ].join('\n');
    const [first, second] = renderer(trace);
    assert.equal(first.received, 5);
    assert.equal(first.identical, 1);
    assert.equal(first.skippedBeforeLaterDraw, 1);
    assert.equal(first.unresolved, 1);
    assert.equal(first.callbackHz, 100);
    assert.equal(first.drawMs.p95, .6);
    assert.deepEqual(first.commitToCallbackMs, { n: 2, mean: 5, p50: 3, p95: 7, max: 7 });
    assert.equal(second.committed, 1);
    assert.equal(second.compositorCallbacks, 0);
    assert.equal(second.commitToCallbackMs.p95, null);
});
