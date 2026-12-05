'use strict';

const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { fork } = require('node:child_process');
const { createIntegration } = require('../../native/javi-carlab/aa-integration');
const { createTdt } = require('../../native/javi-carlab/tdtworld');
const { simulatedFormat, monotonic } = require('./aa-format-worker-fixture');
function pause(ms) {
    const cell = new Int32Array(new SharedArrayBuffer(4)), end = monotonic() + ms;
    let remaining = ms;
    while (remaining > 0) {
        Atomics.wait(cell, 0, 0, Math.ceil(remaining));
        remaining = end - monotonic();
    }
}
async function until(check) {
    const end = monotonic() + 6000;
    while (!check()) {
        if (monotonic() > end) throw new Error('Timed out waiting for AA');
        await new Promise(resolve => setTimeout(resolve, 10));
    }
}

function scenario(t, owner, mode) {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'aa-tdt-'));
    const traceFile = path.join(directory, 'bridge.log');
    fs.writeFileSync(traceFile, '');
    const workers = [], surfaces = [], states = [];
    const options = {
        directory, capture: 'capture', ffmpeg: 'decoder', log: { warn() {} },
        inspect: async () => ({ pid: 77, starttime: '100', profile: 'mgu21-aa-20261115' }),
        createFocus(applet, changed) {
            setImmediate(() => changed({ state: 'ready' }));
            return { stop: () => Promise.resolve() };
        },
        forkProcess(file, args, opts) {
            const child = fork(require.resolve('./aa-format-worker-fixture'), [file, directory, mode || 'normal'],
                Object.assign({}, opts, { execPath: process.env.BMW_TEST_AA_NODE || process.execPath, execArgv: [] }));
            workers.push(child);
            return child;
        }
    };
    if (owner === 'ui') options.createFormat = callbacks => simulatedFormat(directory, Object.assign({ displayHeight: 572 }, callbacks));
    else options.formatHeight = 572;
    const integration = owner === 'ui' && process.env.BMW_TEST_AA_REFERENCE ?
        require(path.resolve(process.env.BMW_TEST_AA_REFERENCE, 'native/javi-carlab/aa-integration')).createIntegration : createIntegration;
    const api = integration({ video(id, file) { surfaces.push(file); } }, options);
    api.changed(() => states.push(api.status()));
    t.after(async () => {
        try { await api.close(); } catch (_) { /* Unconfirmed shutdown is exercised below. */ }
        fs.rmSync(directory, { recursive: true, force: true });
    });
    api.context({ state: 1, applet: 1000 }, 1000); api.ready({ video: true }); api.setVisible(true);
    function trace() {
        return fs.readFileSync(traceFile, 'utf8').trim().split('\n').filter(Boolean).map(line => {
            const [at, command] = line.split(' ');
            return { at: Number(at), command };
        });
    }
    function sequence() {
        const header = Buffer.alloc(24), fd = fs.openSync(surfaces[0], 'r');
        try { fs.readSync(fd, header, 0, header.length, 0); } finally { fs.closeSync(fd); }
        assert.equal(header.readUInt32LE(0), 0x4656474d);
        return header.readUInt32LE(16);
    }
    async function playing() {
        await until(() => {
            // OAP publishes context periodically while the launcher is active.
            api.context({ state: 1, applet: 1000 }, 1000);
            return api.status().state === 'playing' && trace().some(e => e.command === 'LEASE');
        });
    }
    return { api, workers, surfaces, states, directory, trace, sequence, playing };
}

function openTdt(directory, delay) {
    const cache = path.join(directory, 'tdt-es-domestic-channels.json');
    fs.writeFileSync(cache, JSON.stringify([{ id: 'test', name: 'Canal de prueba' }]));
    const tdt = createTdt({ tdtDirectory: directory, get: () => Promise.reject(new Error('offline')) }, () => {});
    const read = fs.readFileSync;
    let start, end;
    fs.readFileSync = function(file) {
        if (file === cache) {
            start = monotonic(); pause(delay); end = monotonic();
        }
        return read.apply(this, arguments);
    };
    try {
        tdt.update(Date.now(), true);
        assert.equal(tdt.state.channels[0].id, 'test');
    } finally { fs.readFileSync = read; tdt.close(); }
    assert(end >= start + delay);
    return { start, end };
}

test('a slow TDT catalogue read leaves a single AA format and video surface in the worker', async t => {
    for (const owner of process.env.BMW_TEST_AA_REFERENCE ? ['ui', 'worker'] : ['worker']) {
        const s = scenario(t, owner);
        await s.playing();
        const before = s.sequence();
        const { start, end } = openTdt(s.directory, 1100);
        const frames = s.sequence() - before;
        const renewals = s.trace().filter(e => e.command === 'LEASE' && e.at >= start && e.at <= end);
        if (owner === 'ui') {
            await until(() => s.states.some(v => v.state === 'retrying' && v.detail === 'bridge-lease-expired'));
            assert.equal(renewals.length, 0);
        } else {
            await until(() => s.trace().some(e => e.command === 'LEASE' && e.at > end));
            assert(renewals.length >= 3);
            const grants = s.trace().filter(e => e.command === 'SET' || e.command === 'LEASE');
            const maxGap = Math.max(...grants.slice(1).map((e, i) => e.at - grants[i].at));
            assert(maxGap < 1000);
            assert(frames > 0); assert.equal(s.api.status().state, 'playing');
            assert.equal(s.surfaces.length, 1); assert.equal(s.workers.length, 1);
            assert.equal(s.states.some(v => v.state === 'retrying'), false);
            assert.equal(s.trace().some(e => e.command === 'RESTORE'), false);
            t.diagnostic('Worker max interval between grants: ' + maxGap.toFixed(1) + ' ms');
        }
        t.diagnostic(owner + ': UI blocked ' + (end - start).toFixed(1) + ' ms, ' + renewals.length +
            ' renewals and ' + frames + ' synthetic frames during the pause');
        s.api.setVisible(false); await s.api.close();
        const commands = s.trace().map(e => e.command);
        assert.equal(commands.filter(c => c === 'SET').length, 1);
        assert.deepEqual(commands.slice(commands.indexOf('RESTORE')), ['RESTORE', 'CLOSE']);
    }
});

test('a longer UI stall makes the worker restore autonomously and release its surface', async t => {
    const s = scenario(t, 'worker'); await s.playing();
    const { start, end } = openTdt(s.directory, 2200);
    const trace = s.trace(), restore = trace.find(e => e.command === 'RESTORE');
    assert(restore && restore.at > start && restore.at < end);
    assert.deepEqual(trace.slice(trace.indexOf(restore)).map(e => e.command), ['RESTORE', 'CLOSE']);
    await until(() => s.states.some(v => v.state === 'retrying'));
    t.diagnostic('Parent after the long pause: ' + s.states.find(v => v.state === 'retrying').detail);
    assert.equal(s.api.frame(), undefined);
    assert.equal(s.api.status().reconnecting, true);
    s.api.setVisible(false); await s.api.close();
});

test('IPC disconnect restores in the worker and a missing acknowledgement prevents reacquisition', async t => {
    const s = scenario(t, 'worker'); await s.playing();
    s.workers[0].disconnect();
    await until(() => s.api.status().detail === 'format-restoration-unconfirmed');
    assert.deepEqual(s.trace().slice(-2).map(e => e.command), ['RESTORE', 'CLOSE']);
    s.api.setVisible(false); s.api.setVisible(true);
    assert.equal(s.workers.length, 1);
    await assert.rejects(s.api.close(), /format-restoration-unconfirmed/);
});

test('a worker cannot confirm withdrawal when the bridge never observes restoration', async t => {
    const s = scenario(t, 'worker', 'no-restore'); await s.playing();
    await assert.rejects(s.api.close(), /format-restoration-unconfirmed/);
    assert.equal(s.trace().filter(e => e.command === 'RESTORE').length, 1);
    assert.equal(s.workers.length, 1);
});
