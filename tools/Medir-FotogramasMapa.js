'use strict';

const fs = require('fs');

const prefix = 'BMWLauncher mapa-render ';
const layer = 'javi_carlab_frame';
const limit = 16 * 1024 * 1024;

function milliseconds(samples) {
    samples.sort((a, b) => a - b);
    const percentile = q => samples.length ? samples[Math.ceil(q * samples.length) - 1] / 1000 : null;
    const mean = samples.length ? samples.reduce((sum, sample) => sum + sample, 0) / samples.length / 1000 : null;
    return { n: samples.length, mean, p50: percentile(.5), p95: percentile(.95), max: percentile(1) };
}

function application(text) {
    const processes = new Map();
    for (const line of text.split('\n')) {
        const index = line.indexOf(prefix);
        if (index < 0) continue;
        let batch;
        try { batch = JSON.parse(line.slice(index + prefix.length)); } catch (_) { continue; }
        if (!batch || !Number.isSafeInteger(batch.pid) || !Array.isArray(batch.frames) || batch.frames.length > 64) continue;
        if (!processes.has(batch.pid)) processes.set(batch.pid, []);
        const frames = processes.get(batch.pid);
        for (const frame of batch.frames) {
            if (!Array.isArray(frame) || frame.length !== 6 || !frame.slice(0, 5).every(n => Number.isSafeInteger(n) && n >= 0)) continue;
            const [begin, map, built, end, bytes, result] = frame;
            if (built < begin + map || end < built || ![0, 1, null].includes(result)) continue;
            frames.push({ begin, map, built, end, bytes, result });
        }
    }
    return [...processes].filter(([, frames]) => frames.length).map(([pid, frames]) => ({
        pid,
        rangeUs: [frames[0].begin, frames[frames.length - 1].end],
        frames: frames.length,
        clientTrue: frames.filter(f => f.result === 1).length,
        clientFalse: frames.filter(f => f.result === 0).length,
        clientUnknown: frames.filter(f => f.result === null).length,
        wordsBytes: frames.reduce((sum, f) => sum + f.bytes, 0),
        mapMs: milliseconds(frames.map(f => f.map)),
        drawHomeMs: milliseconds(frames.map(f => f.built - f.begin)),
        frameCallMs: milliseconds(frames.map(f => f.end - f.built))
    }));
}

function renderer(text) {
    const sessions = [];
    let frames = new Map(), last = 0;
    function finish() {
        if (frames.size) sessions.push(summarize(frames));
        frames = new Map();
    }
    for (const line of text.replace(/^\uFEFF/, '').split('\n')) {
        const match = /^(\d+) R (frame-rx|frame-same|draw-start|draw-end|commit|callback) (\d+) (\S+)\s*$/.exec(line);
        if (!match || match[4] !== layer) continue;
        const [, time, step, seq] = match, us = Number(time), n = Number(seq);
        if (!Number.isSafeInteger(us) || !Number.isSafeInteger(n) || !n) continue;
        if (step === 'frame-rx') {
            if (n <= last) finish();
            last = n;
            frames.set(n, { n, 'frame-rx': us });
        } else {
            const frame = frames.get(n);
            if (frame && frame[step] === undefined && us >= frame['frame-rx']) frame[step] = us;
        }
    }
    finish();
    return sessions;
}

function summarize(index) {
    const frames = [...index.values()];
    const drawn = frames.filter(f => f['draw-start'] !== undefined);
    const lastDraw = drawn.length ? drawn[drawn.length - 1].n : 0;
    const identical = frames.filter(f => f['frame-same'] !== undefined);
    const left = frames.filter(f => f['frame-same'] === undefined && f['draw-start'] === undefined);
    const callbacks = frames.filter(f => f.callback !== undefined).map(f => f.callback).sort((a, b) => a - b);
    const phase = (from, to) => milliseconds(frames.filter(f => f[to] >= f[from]).map(f => f[to] - f[from]));
    const callbackSpan = callbacks[callbacks.length - 1] - callbacks[0];
    return {
        rangeUs: [frames[0]['frame-rx'], frames[frames.length - 1]['frame-rx']],
        received: frames.length,
        identical: identical.length,
        drawn: drawn.length,
        committed: frames.filter(f => f.commit !== undefined).length,
        compositorCallbacks: callbacks.length,
        skippedBeforeLaterDraw: left.filter(f => f.n < lastDraw).length,
        unresolved: left.filter(f => f.n >= lastDraw).length,
        callbackHz: callbackSpan > 0 ? (callbacks.length - 1) * 1000000 / callbackSpan : null,
        receiveToDrawMs: phase('frame-rx', 'draw-start'),
        drawMs: phase('draw-start', 'draw-end'),
        drawEndToCommitMs: phase('draw-end', 'commit'),
        commitToCallbackMs: phase('commit', 'callback'),
        callbackIntervalMs: milliseconds(callbacks.slice(1).map((t, i) => t - callbacks[i]))
    };
}

function read(filename) {
    // The production renderer caps its trace at 8 MiB. Keep offline inputs bounded as well.
    const fd = fs.openSync(filename, 'r');
    try {
        const stat = fs.fstatSync(fd);
        if (!stat.isFile() || stat.size > limit) throw new Error('Se requiere un archivo de registro de hasta 16 MiB');
        const buffer = Buffer.alloc(stat.size);
        let length = 0;
        while (length < buffer.length) {
            const count = fs.readSync(fd, buffer, length, buffer.length - length, null);
            if (!count) break;
            length += count;
        }
        return buffer.toString('utf8', 0, length);
    } finally { fs.closeSync(fd); }
}

if (require.main === module) {
    try {
        if (process.argv.length !== 4) throw new Error('Uso: node tools/Medir-FotogramasMapa.js <registro-BMWLauncher> <traza-Renderer>');
        const app = application(read(process.argv[2])), native = renderer(read(process.argv[3]));
        process.stdout.write(JSON.stringify({ application: app, renderer: native }, null, 2) + '\n');
        if (!app.length || !native.length) {
            process.stderr.write('Falta una traza válida de BMWLauncher o del Renderer.\n');
            process.exitCode = 1;
        }
    } catch (error) {
        process.stderr.write(error.message + '\n');
        process.exitCode = 1;
    }
}

module.exports = { application, renderer };
