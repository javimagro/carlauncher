'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { setTimeout: delay } = require('node:timers/promises');
const playAudio = require('../../native/javi-carlab/tdt-audio');
const { createPcmQueue, createPcmPlayout } = require('../../native/javi-carlab/tdt-player');
const { block, createMix } = require('../../native/javi-carlab/audio-mix');

test('PCM accounting preserves stereo frames across odd chunks and distinguishes losses', () => {
    const q = createPcmQueue(16), data = Buffer.from(Array.from({ length: 32 }, (_, i) => i));
    q.push(data.slice(0, 3)); q.push(data.slice(3, 12));
    const out = Buffer.alloc(8);
    assert(q.take(8, out)); assert.deepEqual(out, data.slice(0, 8));
    q.push(data.slice(12, 31)); // 23 queued bytes -> discard 8, retaining frame alignment.
    assert(q.take(4)); // An explicit discard is counted separately from an overflow.
    assert.equal(q.take(16, Buffer.alloc(16)), false);
    q.push(data.slice(31));
    assert(q.take(8, out)); assert.deepEqual(out, data.slice(20, 28));
    const s = q.stats();
    assert.deepEqual(s, { receivedBytes: 32, deliveredBytes: 16, overflowBytes: 8,
        skippedBytes: 4, emptyReads: 1, queuedBytes: 4 });
    assert.equal(s.receivedBytes, s.deliveredBytes + s.overflowBytes + s.skippedBytes + s.queuedBytes);
});

test('a suspended presenter preserves every stereo sample and rebases within the queued audio', () => {
    const bytes = Buffer.alloc(192000);
    for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 37 + 11) % 256;
    const queue = createPcmQueue(bytes.length), writes = [];
    queue.push(bytes.slice(0, 37)); queue.push(bytes.slice(37));
    let wall = 0;
    const playout = createPcmPlayout(queue, {
        isReady: () => true, canWrite: () => true, deviceClock: () => null, write: block => writes.push(block)
    }, () => wall, bytes.length);
    playout.refill();
    assert.equal(queue.stats().deliveredBytes, 19200);
    wall = 650;
    assert.equal(playout.time(), 100, 'the picture cannot jump past the submitted reserve');
    playout.refill();
    assert.equal(queue.stats().deliveredBytes, 38400, 'one refill is bounded after a long delay');
    while (queue.bytes()) { wall += 50; playout.refill(); }
    assert.deepEqual(Buffer.concat(writes), bytes);
    assert.equal(queue.stats().skippedBytes, 0);
});

test('buffered live audio waits for a real drain while the video clock keeps moving', t => {
    const pcm = new PassThrough(), peer = new EventEmitter(), states = [], writes = [];
    peer.stdin = new EventEmitter(); peer.stderr = new PassThrough(); peer.kill = () => {};
    peer.stdin.write = (block) => { writes.push(block); return writes.length !== 1; };
    const source = Buffer.alloc(192000);
    for (let i = 0; i < source.length; i++) source[i] = (i * 13 + 7) % 256;
    const queue = createPcmQueue(source.length);
    const audio = playAudio(pcm, state => states.push(state), queue, { maxRetries: 0 }, () => peer, { warn() {} });
    t.after(() => audio.close());
    let wall = 0;
    const playout = createPcmPlayout(queue, audio, () => wall, source.length / 2);
    pcm.write(source); playout.refill();
    assert.equal(audio.canWrite(), false);
    for (wall = 50; wall <= 300; wall += 50) playout.refill();
    assert.equal(playout.time(), 350);
    assert.equal(writes.length, 1);
    assert.equal(audio.stats().pendingBytes, 0, 'waiting occurs in the existing decoded FIFO');
    peer.stdin.emit('drain');
    while (queue.bytes()) { wall += 50; playout.refill(); }
    assert.deepEqual(Buffer.concat(writes), source);
    assert.equal(audio.stats().failures, 0); assert.equal(audio.stats().droppedBytes, 0);
    assert.deepEqual(states, ['audio-connecting', 'audio-ready']);
});

test('a device that immediately accepts the entire reserve cannot accelerate a live channel', () => {
    const queue = createPcmQueue(192000);
    queue.push(Buffer.alloc(192000));
    let wall = 0, report;
    const playout = createPcmPlayout(queue, {
        isReady: () => true, canWrite: () => true, deviceClock: () => report,
        write(block, end) { report = { wall, time: end }; }
    }, () => wall, 192000);
    playout.refill();
    for (let tick = 1; tick <= 12; tick++) {
        wall += 50; playout.refill();
        assert.equal(playout.time(), wall);
    }
    assert.equal(queue.stats().deliveredBytes, (wall + 100) * 192);
});

test('live playout follows actual ALSA progress and lets video continue if its reports stop', t => {
    const pcm = new PassThrough(), peer = new EventEmitter();
    peer.stdin = new EventEmitter(); peer.stdout = new PassThrough(); peer.stderr = new PassThrough();
    peer.stdin.write = () => true; peer.kill = () => {};
    let wall = 0;
    const queue = createPcmQueue(960000), clock = () => wall;
    const audio = playAudio(pcm, () => {}, queue, { handshake: true, maxRetries: 0 }, (name, args, opts) => {
        assert.equal(opts.env.BMWLAUNCHER_TDT_PCM_CLOCK, '1'); return peer;
    }, { warn() {} }, clock);
    t.after(() => audio.close());
    pcm.write(Buffer.alloc(900000)); peer.stdout.write('rea'); peer.stdout.write('dy\n');
    const playout = createPcmPlayout(queue, audio, clock, 768000);
    playout.refill();
    for (let step = 1; step <= 60; step++) {
        wall = step * 50;
        peer.stdout.write('pcm ' + (step * 1800)); peer.stdout.write(' 512\n');
        playout.refill();
    }
    const position = playout.time();
    assert.equal(audio.stats().lastDeviceFrames, 108000); assert.equal(audio.stats().lastDeviceDelayFrames, 512);
    assert.ok(Math.abs(position - (108000 - 512) / 48) < 1);
    assert.ok(audio.stats().submittedBytes / 192 <= position + 101);
    peer.stdout.write('pcm 999999999999 0\npcm 4000 0\n');
    assert.equal(audio.stats().lastDeviceFrames, 108000);
    for (let i = 0; i < 12; i++) { wall += 50; playout.refill(); }
    assert.ok(playout.time() > position + 350, 'video switches back to monotonic time when ALSA is silent');
    peer.emit('close', 8); peer.stdout.write('pcm 110000 0\n');
    assert.equal(audio.deviceClock(), undefined, 'a retired output cannot steer a new timeline');
});

test('a slow shared device spends its PCM capacity on TV audio instead of padded blocks', () => {
    const mix = createMix(), queue = createPcmQueue(2400000);
    queue.push(Buffer.alloc(2400000));
    mix.update({ output: true, programme: 'tv', media: 1 });
    const ranges = [];
    let wall = 0, submitted = 0, played = 0, accepted = 0, produced = 0, report, origin, previous;
    let useful = 0, filler = 0;
    const playout = createPcmPlayout(queue, {
        isReady: () => true, canWrite: () => true, deviceClock: () => report,
        write(bytes, end) {
            produced += bytes.length / 4;
            origin = end - produced / 48;
            mix.push('tv', bytes);
        }
    }, () => wall, 768000);

    for (wall = 0; wall <= 8000; wall++) {
        if (wall % 50 === 0) playout.refill();
        if (wall % 20 === 0 && submitted - accepted < 2560) {
            const frame = mix.render(wall);
            if (frame) {
                const length = mix.snapshot().mediaFrames;
                ranges.push({ start: submitted, origin: produced - mix.size('tv') / 4 - length, length });
                submitted += frame.length / 4;
                if (wall > 2000) {
                    useful += length;
                    filler += frame.length / 4 - length;
                }
            }
        }
        played += Math.min(36, accepted - played);
        accepted += Math.min(3072 - (accepted - played), submitted - accepted);
        if (wall % 50 === 0 && produced) {
            while (ranges.length > 1 && ranges[1].start <= played) previous = ranges.shift();
            const range = ranges[0];
            const progress = range && range.start <= played ? range.origin + Math.min(played - range.start, range.length) :
                previous ? previous.origin + previous.length : 0;
            report = { wall, time: origin + progress / 48 };
        }
    }
    assert.equal(filler, 0);
    assert(Math.abs(useful / 6 - 36000) < 200, 'the TV fills the PCM capacity available at the device');
    assert.equal(queue.stats().overflowBytes, 0);
    assert.equal(queue.stats().skippedBytes, 0);
});

test('a short TV tail is released on a real gap, at end of stream or when the radar must play', () => {
    const mix = createMix(), half = Buffer.alloc(block / 2, 1);
    mix.update({ output: true, programme: 'tv', media: 1, radar: true });
    mix.push('tv', half);
    assert.equal(mix.render(0), null);
    assert.equal(mix.render(59), null);
    assert.equal(mix.render(60).length, block);
    assert.equal(mix.snapshot().mediaFrames, block / 8);

    mix.push('tv', half);
    assert.equal(mix.render(61, true).length, block);
    mix.push('tv', half);
    assert.equal(mix.render(62), null);
    mix.push('radar', Buffer.alloc(block, 1));
    assert.equal(mix.render(63).length, block);
    assert.equal(mix.snapshot().foreground, 'radar');
});

test('audio preserves PCM during short backpressure and accounts readiness drops', () => {
    const pcm = new PassThrough(), peer = new EventEmitter(), writes = [];
    peer.stdin = new EventEmitter(); peer.stdout = new PassThrough(); peer.stderr = new PassThrough(); peer.kill = () => {};
    peer.stdin.write = (bytes) => { writes.push(Buffer.from(bytes)); return false; };
    const output = playAudio(pcm, () => {}, null, { handshake: true }, () => peer, { warn() {} });
    try {
        pcm.write(Buffer.alloc(4, 1)); peer.stdout.write('ready\n');
        pcm.write(Buffer.alloc(8, 2)); pcm.write(Buffer.alloc(12, 3));
        assert.deepEqual(writes, [Buffer.alloc(8, 2)]);
        const s = output.stats();
        assert.equal(s.receivedBytes, s.submittedBytes + s.droppedBytes + s.pendingBytes);
        assert.equal(s.notReadyBytes, 4); assert.equal(s.blockedBytes, 0);
        assert.equal(s.pendingBytes, 12);
        peer.stdin.emit('drain');
        assert.deepEqual(writes, [Buffer.alloc(8, 2), Buffer.alloc(12, 3)]);
        assert.equal(output.stats().pendingBytes, 0);
        assert.equal(s.droppedBytes, s.notReadyBytes + s.blockedBytes);
    } finally { output.close(); }
});

test('synchronous audio launch failures have bounded retries while PCM keeps draining', async (t) => {
    const pcm = new PassThrough(); let launches = 0;
    const output = playAudio(pcm, () => {}, null, { retryMs: 5, maxRetries: 1 },
        () => { launches++; throw new Error('launch unavailable'); }, { warn() {} });
    t.after(() => output.close());
    for (let n = 0; n < 20; n++) pcm.write(Buffer.alloc(4));
    await delay(30);
    for (let n = 0; n < 20; n++) pcm.write(Buffer.alloc(4));
    assert.equal(launches, 2);
    assert.equal(output.stats().failures, 2);
    assert.equal(pcm.isPaused(), false);
});

test('closing audio from a failure callback cancels any retry', async () => {
    const pcm = new PassThrough(); let launches = 0, output;
    const peer = new EventEmitter();
    peer.stdin = new PassThrough(); peer.stderr = new PassThrough(); peer.kill = () => {};
    output = playAudio(pcm, (state) => { if (state === 'audio-stall') output.close(); }, null,
        { retryMs: 5 }, () => { launches++; return peer; }, { warn() {} });
    pcm.write(Buffer.alloc(4)); peer.emit('close', 8);
    await delay(20);
    assert.equal(launches, 1);
});
