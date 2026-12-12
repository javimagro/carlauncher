'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { analyze } = require('../../tools/tdt-runtime/Analizar-Audio-TDT');
const { createTrace } = require('../../native/javi-carlab/tdt-trace');
test('offline audio diagnosis measures each helper separately and redacts unrelated trace data', () => {
    const text = [
        'URL https://example.com/?token=secret',
        'PCM t=1000 frames=36000 eagain=100 recover=0 state=3 avail=160',
        'PCM t=11000 frames=396000 eagain=1100 recover=0 state=3 avail=160',
        JSON.stringify({ stats: { presented: 200, fps: 20, password: 'secret', audio: { droppedBytes: 1000, token: 'secret' } } }),
        'PCM t=1000 frames=47400 eagain=10 recover=0 state=3 avail=160',
        'PCM t=11000 frames=521400 eagain=20 recover=0 state=3 avail=160'
    ].join('\n');
    const r = analyze(text);
    assert.equal(r.native.length, 2);
    assert.deepEqual(r.native.map((n) => n.acceptedFramesPerSecond), [36000, 47400]);
    assert.equal(r.insufficientPcmAcceptance, true);
    assert.equal(r.sinkDiscardedPcm, true);
    assert.equal(r.queueDiscardedPcm, null);
    assert(!JSON.stringify(r).includes('secret'));
});
test('missing samples never become a zero audio rate or evidence of working sound', () => {
    const r = analyze('PCM t=1000 frames=0 eagain=0 recover=0\n{"stats":null}\n{"sink":"bad"}');
    assert.equal(r.native[0].acceptedFramesPerSecond, null);
    assert.equal(r.insufficientPcmAcceptance, null);
    assert.equal(r.sinkDiscardedPcm, null);
    assert.equal(r.video, null);
    assert.equal(r.pcmQueue, null);
});

test('a marked interval separates ALSA throughput, stale reports, sink restarts and focus loss', () => {
    const base = Date.parse('2026-12-05T16:10:00Z');
    function row(ms, generation, accepted, reportMs, extras = {}) {
        return JSON.stringify({ session: 2, aaUnderlay: true, stats: { at: base + ms, monoMs: ms, attempts: 1,
            presented: Math.floor(ms / 50), backend: 'vaapi', pcmQueue: { receivedBytes: ms * 192 },
            audio: { generation, focus: 'held', alsa: { frames: accepted, nativeMs: reportMs, monoMs: reportMs ? reportMs + 100 : 0, eagain: ms / 10, recoveries: 0, state: 3 },
                ...extras }, url: 'private-string' } });
    }
    const text = [row(0, 1, 0, 0), row(1000, 1, 36000, 1000), row(2000, 1, 36000, 1000),
        row(3000, 2, 4800, 3000, { focus: 'lost' }), row(20000, 2, 90000, 20000)].join('\n');
    const { timeline, native, video } = analyze(text, base + 1000);
    assert.equal(timeline.length, 4);
    assert.equal(timeline[1].acceptedFramesPerSecond, 36000);
    assert.equal(timeline[1].pcmInputBytes, 192000);
    assert.equal(timeline[1].eagain, 100);
    assert.equal(timeline[2].alsaReportAgeMs, 900);
    assert.equal(timeline[2].acceptedFramesPerSecond, null);
    assert.equal(timeline[3].acceptedFramesPerSecond, null);
    assert.equal(timeline[3].focus, 'lost');
    assert.deepEqual(native.map(r => r.observations), [2, 1]);
    assert.equal(native[0].acceptedFramesPerSecond, 36000);
    assert.equal(video.presented, 60);
    assert(!JSON.stringify(timeline).includes('private-string'));
});

test('the device clock measures playback separately from acceptance and pending audio', () => {
    function row(ms, generation, accepted, delay) {
        return JSON.stringify({ session: 8, stats: { at: ms, monoMs: ms, attempts: 1,
            audio: { generation, lastDeviceFrames: accepted, lastDeviceDelayFrames: delay,
                alsa: { frames: accepted, nativeMs: ms, monoMs: ms, eagain: 0, recoveries: 0 } } } });
    }
    const text = [row(0, 1, 8000, 1000), row(1000, 1, 44000, 3000),
        row(2000, 1, 80000, 3000), row(3000, 1, 80000, 3000), row(4000, 1, 116000, undefined),
        row(5000, 2, 4000, 0), row(6000, 2, 4200, 200)].join('\n');
    const { timeline } = analyze(text);
    assert.deepEqual(timeline.map(s => s.playedFramesPerSecond), [null, 34000, 36000, null, null, null, 0]);
    assert.equal(timeline[1].acceptedFramesPerSecond, 36000);
});

test('a shared mixer trace distinguishes a slow PCM device from an empty programme queue', () => {
    function row(ms, programme, accepted, produced, mixed, queued, padded, blocked, overflow) {
        return JSON.stringify({ session: 8, stats: { at: ms, monoMs: ms, attempts: programme === 'radio' ? 1 : 2,
            programme, producerFrames: produced, mixedFrames: mixed, mixerQueuedBytes: queued,
            ticks: ms / 20, paddedFrames: padded, blockedTicks: blocked, output: true, navigation: false, mixerOverflowFrames: overflow,
            audio: { generation: programme === 'radio' ? 1 : 2,
                alsa: { frames: accepted, nativeMs: ms, monoMs: ms, eagain: blocked, recoveries: 0 } } } });
    }
    const text = [row(1000, 'radio', 36000, 48000, 36000, 30000, 0, 10, 4500),
        row(2000, 'radio', 72000, 96000, 72000, 30000, 0, 20, 16500),
        row(3000, 'tv', 48000, 32000, 48000, 0, 16000, 20, 0),
        row(4000, 'tv', 96000, 64000, 96000, 0, 32000, 20, 0)].join('\n');
    const { timeline } = analyze(text);
    const [, slow, changed, empty] = timeline;
    assert.equal(slow.acceptedFramesPerSecond, 36000);
    assert.equal(slow.mixer.producerFramesPerSecond, 48000);
    assert.equal(slow.mixer.blockedTicks, 10);
    assert.equal(slow.mixer.paddedFrames, 0);
    assert.equal(slow.mixer.overflowFrames, 12000);
    assert(slow.mixer.queuedMs > 0);
    assert.equal(changed.mixer.producerFramesPerSecond, null);
    assert.equal(changed.acceptedFramesPerSecond, null);
    assert.equal(changed.mixer.overflowFrames, null);
    assert.equal(empty.acceptedFramesPerSecond, 48000);
    assert.equal(empty.mixer.producerFramesPerSecond, 32000);
    assert.equal(empty.mixer.blockedTicks, 0);
    assert.equal(empty.mixer.paddedFrames, 16000);
    assert.equal(empty.mixer.overflowFrames, 0);
});

test('the service retains the most recent 120 complete observations across retunes', async t => {
    const fs = require('node:fs/promises'), path = require('node:path'), os = require('node:os');
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tdt-trace-'));
    t.after(() => fs.rm(dir, { recursive: true, force: true }));
    const file = path.join(dir, 'audio.jsonl'), errors = [];
    const record = createTrace(file, { warn: error => errors.push(error) });
    for (let i = 0; i < 125; i++) record(i < 90 ? 1 : 2, { presented: i }, true);
    const until = Date.now() + 5000;
    let rows = [];
    while (Date.now() < until) {
        try {
            // Reading the initial snapshot can prevent the second rename on Windows.
            if ((await fs.stat(file)).size > 1024) {
                rows = (await fs.readFile(file, 'utf8')).trim().split('\n').map(JSON.parse);
                break;
            }
        }
        catch (err) { if (err.code !== 'ENOENT') throw err; }
        await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.equal(rows.length, 120);
    assert.deepEqual([rows[0].session, rows[0].stats.presented, rows[119].session, rows[119].stats.presented], [1, 5, 2, 124]);
    assert.deepEqual(errors, []);
});
