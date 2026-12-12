'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { randomUUID } = require('node:crypto');
const { EventEmitter, once } = require('node:events');
const { PassThrough } = require('node:stream');
const { setTimeout: delay } = require('node:timers/promises');
const { createAudioPolicy } = require('../../native/javi-carlab/audio-policy');
const { createAudioOrchestrator } = require('../../native/javi-carlab/audio-orchestrator');
const { createMix, block } = require('../../native/javi-carlab/audio-mix');
const createOutlet = require('../../native/javi-carlab/audio-outlet');
const { serve, startPlaybackClock } = require('../../native/javi-carlab/audio-mixer');
const { createChime } = require('../../native/javi-carlab/road-alert-sound');
const { createRoadAlerts } = require('../../native/javi-carlab/road-alerts');
const { indexRegion, detect } = require('../../native/javi-carlab/road-alert-detector');
const playAudio = require('../../native/javi-carlab/tdt-audio');
const { callState, navigationSources, navigationState, observeInterruptions } =
    require('../../apps/javi_carlauncher/audio-interruptions');

function pcm(left, right = left) {
    const bytes = Buffer.alloc(block);
    for (let at = 0; at < block; at += 4) {
        bytes.writeInt16LE(left, at);
        bytes.writeInt16LE(right, at + 2);
    }
    return bytes;
}

test('telephone wins over navigation and assistant, radar waits for a verified window', () => {
    const updates = [];
    const policy = createAudioPolicy(value => updates.push(value));
    assert.deepEqual(policy.update({ visible: true, navigation: false }), {
        output: true, programme: 'radio', navigation: false, media: 1, assistant: true, radar: true
    });
    let mode = policy.update({ navigation: true });
    assert.equal(mode.media, .25);
    assert(!mode.radar && !mode.assistant);
    mode = policy.update({ assistant: true, call: true });
    assert(!mode.output && mode.media === 0);
    mode = policy.update({ navigation: false, call: false });
    assert(mode.output && mode.assistant && !mode.radar && mode.media === 0);
    mode = policy.update({ assistant: false, navigation: null, guiding: true });
    assert.equal(mode.media, 1);
    assert(!mode.radar);
    const count = updates.length;
    policy.update({ guiding: true });
    assert.equal(updates.length, count);
});

test('Android Auto blocks radar regardless of the speech route', () => {
    const policy = createAudioPolicy(() => {});
    assert.equal(policy.update({ visible: true, navigation: false, projected: true }).radar, false);
    assert.equal(policy.update({ projectionSpeech: false }).radar, false);
    const guidance = policy.update({ projectionSpeech: true });
    assert.equal(guidance.media, .25);
    assert.equal(guidance.radar, false);
    assert.equal(guidance.assistant, false);
    assert.equal(policy.update({ projectionSpeech: false }).radar, false);
    assert.equal(policy.update({ projectionSpeech: null }).radar, false);
    assert.equal(policy.update({ projected: false }).radar, true);
});

test('queued IPC keeps a brief interruption when the active policy has already recovered', async t => {
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'bmw-audio-policy-'));
    const messages = [], nextSend = [];
    const child = Object.assign(new EventEmitter(), { connected: true, pid: 1,
        send(message, done) { if (message.policy) { messages.push(message); nextSend.push(done); } else done(); },
        disconnect() { this.connected = false; setImmediate(() => this.emit('exit', 0)); },
        kill() { this.disconnect(); }
    });
    const mixer = createAudioOrchestrator(folder, {}, { warn() {} }, () => child);
    t.after(async () => { await mixer.close(); await fs.rm(folder, { recursive: true, force: true }); });
    mixer.update({ visible: true, navigation: false });
    child.emit('message', { path: mixer.outlet('radio', {}).mix.path });
    assert.equal(messages.length, 1);
    mixer.update({ call: true });
    mixer.update({ call: false, navigation: true });
    mixer.update({ navigation: false });
    assert.equal(messages.length, 1, 'there is only one policy write in flight');
    nextSend.shift()();
    assert.equal(messages.length, 2);
    assert.deepEqual(messages[1], {
        restrictions: { output: false, programme: 'radio', navigation: true, media: 0, assistant: false, radar: false },
        policy: { output: true, programme: 'radio', navigation: false, media: 1, assistant: true, radar: true }
    });
    nextSend.shift()();

    mixer.update({ navigation: true });
    mixer.update({ navigation: false });
    nextSend.shift()();
    assert.equal(messages.at(-1).policy.media, 1);
    assert.equal(messages.at(-1).restrictions, undefined, 'an already sent restriction is not repeated');

    mixer.update({ programme: 'tv' });
    mixer.update({ programme: 'radio' });
    nextSend.shift()();
    assert.equal(messages.at(-1).restrictions.programme, null, 'drop old media even when selection returns before send');
    assert.equal(messages.at(-1).policy.programme, 'radio');
    nextSend.shift()();
});

test('one compositor attenuates and sums radar with live media, flushes media for voice and calls', () => {
    const mix = createMix(), policy = createAudioPolicy(value => mix.update(value));
    policy.update({ visible: true, navigation: false });
    for (let i = 0; i < 18; i++) { mix.push('radio', pcm(12000)); mix.render(); }
    mix.push('radio', pcm(12000));
    mix.push('radar', pcm(8000));
    const radar = mix.render();
    assert.equal(radar.readInt16LE(0), 14950);
    policy.update({ navigation: true, programme: 'tv' });
    mix.push('radar', pcm(21000));
    mix.push('tv', pcm(12000));
    assert.equal(mix.render().readInt16LE(0), 1950, 'media rises gradually after the stronger radar duck');
    assert.equal(mix.snapshot().target, 0.25);
    mix.push('tv', pcm(12000));
    policy.update({ assistant: true, navigation: false });
    mix.push('assistant', pcm(9000));
    assert.equal(mix.render().readInt16LE(0), 11700);
    mix.push('assistant', pcm(9000));
    policy.update({ callOverlay: true });
    assert.equal(mix.render(), null);
    assert.equal(mix.size('assistant'), 0);
    assert.equal(mix.size('tv'), 0);
    policy.update({ callOverlay: false, assistant: false });
    assert.equal(mix.render(), null);
});

test('only the selected programme plays while the other decoder is still sending PCM', () => {
    const mix = createMix(), policy = createAudioPolicy(value => mix.update(value));
    policy.update({ visible: true, navigation: false, programme: 'radio' });
    for (let i = 0; i < 20; i++) mix.push('radio', pcm(16000));
    assert.equal(mix.size('radio'), 8 * block);
    assert.equal(mix.overflowFrames('radio'), 12 * block / 4);
    assert(mix.render().readInt16LE(block - 2) > 4000);

    policy.update({ programme: 'tv' });
    mix.push('radio', pcm(16000));
    assert.equal(mix.render(), null, 'radio stays quiet while the TV buffers');
    mix.push('tv', pcm(1000));
    assert(mix.render().readInt16LE(block - 2) < 1000);
    assert.equal(mix.size('radio'), 0);
    assert.equal(mix.overflowFrames('radio'), 12 * block / 4, 'switching and discarding late radio do not count as overflow');
    assert.equal(mix.overflowFrames('tv'), 0);

    mix.push('tv', pcm(1000));
    policy.update({ programme: 'radio' });
    mix.push('tv', pcm(1000));
    assert.equal(mix.render(), null, 'late TV packets cannot take over from radio');
    mix.push('radio', pcm(16000));
    assert(mix.render().readInt16LE(block - 2) > 4000);
    assert(!mix.push('assistant', Buffer.alloc(46 * block)));
});

test('the playback clock keeps its rate when the timer fires late and limits catch-up after a stall', () => {
    let now = 0, pending, elapsed = 0;
    const stop = startPlaybackClock(() => { elapsed += 20; }, () => now, (tick, delay) => {
        pending = { tick, delay };
        return pending;
    }, timer => {
        assert.equal(timer, pending);
        pending = null;
    });
    function tick(late) {
        now += pending.delay + late;
        pending.tick();
    }
    for (let i = 0; i < 50; i++) tick(2);
    assert.equal(elapsed, 1000);
    assert.equal(now, 1002, 'regular timer lateness does not accumulate');

    tick(200);
    assert.equal(pending.delay, 1);
    tick(0);
    assert.equal(pending.delay, 19, 'a long pause allows only one immediate refill');
    stop();
    assert.equal(pending, null);
});

test('two IPC PCM producers share one device and a call retires it', async (t) => {
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'audio-mixer-'));
    const address = process.platform === 'win32' ? '\\\\.\\pipe\\bmw-mix-' + randomUUID() : path.join(folder, 'a.sock');
    const written = [], launched = [];
    function stubOutput() {
        const device = Object.assign(new EventEmitter(), { exitCode: null, stdin: new PassThrough(),
            stdout: new PassThrough(), stderr: new PassThrough() });
        let frames = 0;
        device.stdin.on('data', frame => {
            written.push(Buffer.from(frame));
            frames += frame.length / 4;
            const report = frames;
            setImmediate(() => device.stdout.write('pcm ' + report + ' 0\n'));
        });
        device.kill = () => { if (device.exitCode === null) { device.exitCode = 0; setImmediate(() => device.emit('close', 0)); } };
        launched.push(device);
        setImmediate(() => device.stdout.write('ready\n'));
        return device;
    }
    const mixer = serve(address, { handshake: true }, stubOutput);
    const policy = createAudioPolicy(value => mixer.update(value));
    const deadline = async predicate => {
        for (let i = 0; i < 100; i++) {
            if (predicate()) return;
            await delay(20);
        }
        assert(predicate());
    };
    const tv = createOutlet({ path: address, source: 'tv' });
    const tvReady = once(tv.stdout, 'data');
    let radar;
    t.after(async () => { tv.kill(); if (radar) radar.kill(); await mixer.close(); await fs.rm(folder, { recursive: true, force: true }); });
    // The automatic radio/TV session may start while the service forks its
    // audio worker. A transient missing socket must not kill the programme.
    await delay(120);
    await new Promise((resolve, reject) => {
        mixer.onError(reject);
        mixer.start(resolve);
    });
    radar = createOutlet({ path: address, source: 'radar' });
    await Promise.all([tvReady, once(radar.stdout, 'data')]);
    let timing = '';
    tv.stdout.on('data', bytes => { timing += bytes.toString(); });
    policy.update({ visible: true, navigation: false, programme: 'tv' });
    tv.stdin.write(pcm(8000));
    radar.stdin.write(pcm(12000));
    await deadline(() => written.length > 0);
    assert.equal(launched.length, 1);
    assert.equal(written[0].readInt16LE(0), 19500);
    await deadline(() => timing.includes('pcm 960 0\n'));
    let radarReply = '';
    radar.stdout.on('data', bytes => { radarReply += bytes.toString(); });
    policy.update({ call: true });
    await deadline(() => launched[0].exitCode === 0);
    await deadline(() => timing.includes('reset\n') && radarReply.includes('failed\n'));
    const count = written.length;
    tv.stdin.write(pcm(10000));
    await delay(70);
    assert.equal(written.length, count);
    policy.update({ call: false });
    tv.stdin.write(pcm(10000));
    await deadline(() => written.length > count);
    assert.equal(launched.length, 2);

    policy.update({ assistant: true });
    await deadline(() => launched[1].exitCode === 0);
    const assistant = createOutlet({ path: address, source: 'assistant' });
    t.after(() => assistant.kill());
    await once(assistant.stdout, 'data');
    const drained = once(assistant, 'close');
    assistant.stdin.write(pcm(7000));
    assistant.stdin.end();
    const [exit] = await drained;
    assert.equal(exit, 0);
    assert.equal(launched.length, 3);
    assert.equal(written.at(-1).readInt16LE(0), 9100);
});

test('interrupting the assistant reports only speech played by the shared output', async t => {
    const { createAudio } = require('../../native/javi-carlab/assistant-audio');
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'bmw-mix-voice-clock-'));
    const address = process.platform === 'win32' ? '\\\\.\\pipe\\bmw-voice-' + randomUUID() : path.join(folder, 'a.sock');
    function processPeer() {
        const peer = Object.assign(new EventEmitter(), { exitCode: null,
            stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough() });
        peer.kill = () => { if (peer.exitCode === null) { peer.exitCode = 0; setImmediate(() => peer.emit('close', 0)); } };
        return peer;
    }
    const converter = processPeer();
    converter.stdin.resume();
    let frames = 0, device;
    const mixer = serve(address, { handshake: true }, () => {
        device = processPeer();
        device.stdin.on('data', frame => {
            frames += frame.length / 4;
            if (frames === 2880) setImmediate(() => device.stdout.write('pcm 2880 1440\n'));
        });
        setImmediate(() => device.stdout.write('ready\n'));
        return device;
    });
    const events = [];
    const assistant = createAudio({ ffmpeg: 'fixture', playback: { handshake: true, mix: { path: address, source: 'assistant' } } },
        event => events.push(event), { spawn: () => converter });
    t.after(async () => { assistant.close(); await mixer.close(); await fs.rm(folder, { recursive: true, force: true }); });
    await new Promise((resolve, reject) => {
        mixer.onError(reject);
        mixer.start(resolve);
    });
    createAudioPolicy(value => mixer.update(value)).update({ visible: true, navigation: false, assistant: true });
    assistant.pcm(Buffer.alloc(5760).toString('base64'));
    converter.stdout.write(Buffer.alloc(6 * block));
    for (let i = 0; i < 80 && frames < 5760; i++) await delay(25);
    assert.equal(frames, 5760, 'six complete audio blocks reached the device');
    await delay(50); // Let the device report traverse the mixer and the outlet.
    const discarded = once(device, 'close');
    assistant.interrupt(7);
    assert.deepEqual(events.find(event => event.type === 'audio-interrupted'),
        { type: 'audio-interrupted', id: 7, playedMs: 30 });
    await discarded;
});

async function verifyCueDrain(t, source) {
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'bmw-mix-gong-clock-'));
    const address = process.platform === 'win32' ? '\\\\.\\pipe\\bmw-gong-' + randomUUID() : path.join(folder, 'a.sock');
    let frames = 0, device, replies = '';
    const mixer = serve(address, { handshake: true }, () => {
        device = Object.assign(new EventEmitter(), { exitCode: null,
            stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough() });
        device.stdin.on('data', frame => {
            frames += frame.length / 4;
            if (frames === 960) setImmediate(() => device.stdout.write('pcm 960 960\n'));
        });
        device.kill = () => { if (device.exitCode === null) { device.exitCode = 0; setImmediate(() => device.emit('close', 0)); } };
        setImmediate(() => device.stdout.write('ready\n'));
        return device;
    });
    let outlet;
    t.after(async () => { if (outlet) outlet.kill(); await mixer.close(); await fs.rm(folder, { recursive: true, force: true }); });
    await new Promise((resolve, reject) => {
        mixer.onError(reject);
        mixer.start(resolve);
    });
    createAudioPolicy(value => mixer.update(value)).update({ visible: true, navigation: false, assistant: source === 'assistant' });
    async function queueCue(sample) {
        outlet = createOutlet({ path: address, source });
        outlet.stdout.on('data', data => { replies += data.toString(); });
        await once(outlet.stdout, 'data');
        outlet.stdin.write(pcm(sample));
        outlet.stdin.end();
    }
    await queueCue(8000);
    for (let i = 0; i < 80 && !frames; i++) await delay(20);
    assert(frames >= 960);
    await delay(280);
    assert.equal(replies.includes('drained\n'), false, 'ALSA still reports the cue queued');
    assert(frames > 960, 'silence advances the playback clock after the last cue frame');
    device.stdout.write('pcm ' + frames + ' 0\n');
    for (let i = 0; i < 30 && !replies.includes('drained\n'); i++) await delay(20);
    assert(replies.includes('drained\n'));

    if (source === 'radar') {
        replies = '';
        await queueCue(9000);
        for (let i = 0; i < 100 && !replies.includes('failed\n'); i++) await delay(20);
        assert(replies.includes('failed\n'), 'a missing confirmation has a bounded timeout');
        assert.equal(replies.includes('drained\n'), false);
        return;
    }

    const { createAudio } = require('../../native/javi-carlab/assistant-audio');
    const converter = Object.assign(new EventEmitter(), { exitCode: null,
        stdin: new PassThrough(), stdout: new PassThrough() });
    converter.kill = () => { converter.exitCode = 0; };
    converter.stdin.resume();
    converter.stdin.once('end', () => { converter.exitCode = 0; converter.emit('close', 0); });
    const events = [];
    const voice = createAudio({ ffmpeg: 'fixture', playback: { handshake: true, mix: { path: address, source } } },
        event => events.push(event), { spawn: () => converter });
    t.after(() => voice.close());
    voice.pcm(Buffer.alloc(960).toString('base64'));
    converter.stdout.write(pcm(9000));
    voice.finish(22);
    for (let i = 0; i < 120 && !events.some(event => event.finished || event.failed); i++) await delay(20);
    assert.deepEqual(events.find(event => event.finished || event.failed), {
        type: 'audio-status', finished: true, id: 22, message: 'La salida multimedia no confirmó el final de la voz'
    });
}

test('the mixer waits for ALSA to play the end of a gong before confirming delivery', t => verifyCueDrain(t, 'radar'));
test('the mixer waits for ALSA to play the end of assistant speech before confirming delivery', t => verifyCueDrain(t, 'assistant'));

test('the mixer retains queued speech in order during transient PCM backpressure', async t => {
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'bmw-mix-pressure-'));
    const address = process.platform === 'win32' ? '\\\\.\\pipe\\bmw-pressure-' + randomUUID() : path.join(folder, 'a.sock');
    const samples = [], failures = [];
    let device, writtenFrames = 0;
    const mixer = serve(address, { handshake: true }, () => {
        device = Object.assign(new EventEmitter(), { exitCode: null, stdin: new EventEmitter(),
            stdout: new PassThrough(), stderr: new PassThrough() });
        device.stdin.write = frame => {
            samples.push(frame.readInt16LE(0));
            writtenFrames += frame.length / 4;
            setImmediate(() => device.stdout.write('pcm ' + writtenFrames + ' 0\n'));
            // write(false) has accepted the current block and wants a drain
            // before the next write.
            return samples.length > 1;
        };
        device.kill = () => { device.exitCode = 0; setImmediate(() => device.emit('close', 0)); };
        setImmediate(() => device.stdout.write('ready\n'));
        return device;
    }, status => failures.push(status));
    let outlet;
    t.after(async () => {
        if (outlet) outlet.kill();
        await mixer.close();
        await fs.rm(folder, { recursive: true, force: true });
    });
    await new Promise((resolve, reject) => { mixer.onError(reject); mixer.start(resolve); });
    createAudioPolicy(value => mixer.update(value)).update({ visible: true, assistant: true });
    outlet = createOutlet({ path: address, source: 'assistant' });
    let replies = '';
    outlet.stdout.on('data', data => { replies += data.toString(); });
    await once(outlet.stdout, 'data');
    const levels = [2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000];
    outlet.stdin.write(Buffer.concat(levels.map(pcm)));
    outlet.stdin.end();
    for (let i = 0; i < 80 && !samples.length; i++) await delay(15);
    assert.deepEqual(samples, [2600]);
    // Exceeds the 100 ms FIFO between the mixer and the native helper.
    await delay(240);
    assert.deepEqual(failures, [], 'a short block must not fail the current turn');
    assert(!replies.includes('drained\n'));
    device.stdin.emit('drain');
    for (let i = 0; i < 80 && !replies.includes('drained\n'); i++) await delay(15);
    assert(replies.includes('drained\n'));
    assert.deepEqual(samples.filter(Boolean), levels.map(level => Math.round(level * 1.3)));
});

test('navigation and cue cancellation discard queued device audio without releasing focus', async t => {
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'bmw-mix-duck-'));
    const address = process.platform === 'win32' ? '\\\\.\\pipe\\bmw-duck-' + randomUUID() : path.join(folder, 'a.sock');
    const devices = [], samples = [];
    let focusStarts = 0, focusCloses = 0;
    const mixer = serve(address, { handshake: true, bmwFocus: true, createFocus: () => ({
        start() { focusStarts++; return Promise.resolve(); },
        close() { focusCloses++; return Promise.resolve(); }
    }) }, () => {
        const device = Object.assign(new EventEmitter(), { exitCode: null, stdin: new PassThrough(),
            stdout: new PassThrough(), stderr: new PassThrough(), stopping: false });
        device.stdin.on('data', frame => samples.push(frame.readInt16LE(block - 2)));
        device.kill = () => {
            if (device.stopping) return;
            device.stopping = true;
            setTimeout(() => { device.exitCode = 0; device.emit('close', 0); }, 80);
        };
        devices.push(device);
        setImmediate(() => device.stdout.write('ready\n'));
        return device;
    });
    let tv, cue, radar;
    t.after(async () => { if (tv) tv.kill(); if (cue) cue.kill(); if (radar) radar.kill(); await mixer.close(); await fs.rm(folder, { recursive: true, force: true }); });
    await new Promise((resolve, reject) => { mixer.onError(reject); mixer.start(resolve); });
    const policy = createAudioPolicy(value => mixer.update(value));
    const deadline = async predicate => {
        const limit = Date.now() + 2000;
        while (!predicate() && Date.now() < limit) await delay(15);
        assert(predicate());
    };
    policy.update({ visible: true, navigation: false, assistant: true, programme: 'tv' });
    cue = createOutlet({ path: address, source: 'assistant' });
    tv = createOutlet({ path: address, source: 'tv' });
    await Promise.all([once(cue.stdout, 'data'), once(tv.stdout, 'data')]);
    cue.stdin.write(pcm(9000));
    await deadline(() => samples.includes(11700));
    policy.update({ navigation: true, assistant: false });
    assert(devices[0].stopping, 'the device may still hold samples of the interrupted voice');
    tv.stdin.write(pcm(12000));
    await delay(30);
    assert.equal(devices.length, 1, 'a replacement must wait until the old device closes');
    await deadline(() => devices.length === 2 && samples.length > 1);
    assert.equal(devices[0].exitCode, 0);
    assert(samples.at(-1) > 0 && samples.at(-1) <= 3900);
    assert.equal(focusStarts, 1);
    assert.equal(focusCloses, 0);

    policy.update({ navigation: false });
    radar = createOutlet({ path: address, source: 'radar' });
    await once(radar.stdout, 'data');
    radar.stdin.write(pcm(8000));
    await deadline(() => samples.includes(13000));
    radar.kill();
    await deadline(() => devices[1].stopping);
    const count = samples.length;
    tv.stdin.write(pcm(12000));
    await deadline(() => devices.length === 3 && samples.length > count);
    assert.equal(devices[1].exitCode, 0);
    assert.equal(focusStarts, 1);
    assert.equal(focusCloses, 0);
});

test('navigation cancels a pending media focus acquisition after a call', async t => {
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'bmw-focus-nav-'));
    const address = process.platform === 'win32' ? '\\\\.\\pipe\\bmw-focus-nav-' + randomUUID() : path.join(folder, 'a.sock');
    let radio, firstFocusReady, acquisitions = 0, releases = 0, opened = 0;
    const played = [];
    const mixer = serve(address, { handshake: true, bmwFocus: true, createFocus: () => ({
        start() {
            if (++acquisitions > 1) return Promise.resolve();
            return new Promise(resolve => { firstFocusReady = resolve; });
        },
        close() { releases++; return Promise.resolve(); }
    }) }, () => {
        opened++;
        const device = Object.assign(new EventEmitter(), { exitCode: null, stdin: new PassThrough(),
            stdout: new PassThrough(), stderr: new PassThrough() });
        device.stdin.on('data', frame => played.push(frame.readInt16LE(block - 2)));
        device.kill = () => { device.exitCode = 0; setImmediate(() => device.emit('close', 0)); };
        setImmediate(() => device.stdout.write('ready\n'));
        return device;
    });
    t.after(async () => {
        if (radio) radio.kill();
        await mixer.close();
        await fs.rm(folder, { recursive: true, force: true });
    });
    await new Promise((resolve, reject) => { mixer.onError(reject); mixer.start(resolve); });
    const policy = createAudioPolicy(value => mixer.update(value));
    policy.update({ visible: true, call: true, navigation: false });
    radio = createOutlet({ path: address, source: 'radio' });
    await once(radio.stdout, 'data');
    policy.update({ call: false });
    radio.stdin.write(pcm(8000));
    for (let i = 0; i < 80 && !firstFocusReady; i++) await delay(15);
    assert.equal(acquisitions, 1);

    policy.update({ navigation: true });
    firstFocusReady();
    radio.stdin.write(pcm(-14000));
    await delay(120);
    assert.equal(opened, 0, 'a late lease must not open PCM during the new locution');
    assert(releases >= 1);
    assert.equal(acquisitions, 1);
    assert.equal(policy.snapshot().radar, false);

    policy.update({ navigation: false });
    await delay(120);
    assert.equal(acquisitions, 1, 'samples from before and during the locution must not reopen ALSA');
    assert.deepEqual(played, []);

    radio.stdin.write(pcm(8000));
    for (let i = 0; i < 80 && !played.length; i++) await delay(15);
    assert.equal(acquisitions, 2);
    assert.equal(opened, 1);
    assert(played[0] > 0);
});

test('taking the audio output for the assistant waits for the former ALSA process to close', async t => {
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'bmw-mix-handoff-'));
    const address = process.platform === 'win32' ? '\\\\.\\pipe\\bmw-handoff-' + randomUUID() : path.join(folder, 'a.sock');
    const devices = [], played = [];
    let focusOwners = 0, focusReleases = 0;
    const mixer = serve(address, { handshake: true, bmwFocus: true, createFocus: () => ({
        start() { focusOwners++; return Promise.resolve(); },
        close() { focusReleases++; return Promise.resolve(); }
    }) }, () => {
        const device = Object.assign(new EventEmitter(), { exitCode: null, stdin: new PassThrough(),
            stdout: new PassThrough(), stderr: new PassThrough(), stopping: false });
        device.stdin.on('data', frame => played.push(frame.readInt16LE(block - 2)));
        device.finish = () => {
            if (device.exitCode !== null) return;
            device.exitCode = 0;
            device.emit('close', 0);
        };
        device.kill = () => {
            device.stopping = true;
            if (devices[0] !== device) setImmediate(device.finish);
        };
        devices.push(device);
        setImmediate(() => device.stdout.write('ready\n'));
        return device;
    });
    let radio, voice;
    t.after(async () => {
        if (devices[0]) devices[0].finish();
        if (radio) radio.kill();
        if (voice) voice.kill();
        await mixer.close();
        await fs.rm(folder, { recursive: true, force: true });
    });
    async function waitFor(check) {
        const until = Date.now() + 2000;
        while (!check() && Date.now() < until) await delay(15);
        assert(check());
    }
    await new Promise((resolve, reject) => { mixer.onError(reject); mixer.start(resolve); });
    const policy = createAudioPolicy(value => mixer.update(value));
    policy.update({ visible: true, navigation: false });
    radio = createOutlet({ path: address, source: 'radio' });
    voice = createOutlet({ path: address, source: 'assistant' });
    await Promise.all([once(radio.stdout, 'data'), once(voice.stdout, 'data')]);
    radio.stdin.write(pcm(-9000));
    await waitFor(() => played.length === 1);

    policy.update({ assistant: true });
    voice.stdin.write(pcm(9000));
    assert(devices[0].stopping);
    assert.equal(focusReleases, 1, 'focus release has already returned before the PCM process closes');
    await delay(120);
    assert.equal(devices.length, 1, 'the replacement must wait even after the focus release');
    assert.equal(focusOwners, 1);

    devices[0].finish();
    await waitFor(() => played.includes(11700));
    assert.equal(devices.length, 2);
    assert.equal(focusOwners, 2);
});

test('a live outlet reconnects after its mixer socket disappears', async t => {
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'bmw-outlet-restart-'));
    const address = process.platform === 'win32' ? '\\\\.\\pipe\\bmw-outlet-' + randomUUID() : path.join(folder, 'a.sock');
    const written = [], statuses = [];
    let mixer;
    async function listen() {
        mixer = serve(address, { handshake: true }, () => {
            const device = Object.assign(new EventEmitter(), { exitCode: null, stdin: new PassThrough(),
                stdout: new PassThrough(), stderr: new PassThrough() });
            device.stdin.on('data', frame => written.push(frame.readInt16LE(block - 2)));
            device.kill = () => { device.exitCode = 0; device.emit('close', 0); };
            setImmediate(() => device.stdout.write('ready\n'));
            return device;
        });
        await new Promise((resolve, reject) => { mixer.onError(reject); mixer.start(resolve); });
        createAudioPolicy(value => mixer.update(value)).update({ visible: true, navigation: false });
    }
    const input = new PassThrough();
    const audio = playAudio(input, status => statuses.push(status), null,
        { mix: { path: address, source: 'radio' }, handshake: true, maxRetries: 0 },
        () => assert.fail('radio should use the mixer'), { warn() {} });
    t.after(async () => { audio.close(); if (mixer) await mixer.close(); await fs.rm(folder, { recursive: true, force: true }); });
    async function waitForOutput(value) {
        const deadline = Date.now() + 3000;
        while (!written.some(value) && Date.now() < deadline) { input.write(pcm(9000)); await delay(25); }
        assert(written.some(value), statuses.join(', '));
    }
    await listen();
    await waitForOutput(sample => sample > 0);
    const before = written.length;
    await mixer.close();
    await delay(60);
    input.write(pcm(-32000));
    await listen();
    await waitForOutput((sample, index) => index >= before && sample > 0);
    assert.equal(statuses.filter(status => status === 'audio-ready').length, 2);
    assert(written.slice(before).every(sample => sample >= 0));
});

test('default gain increases moderate samples and leaves headroom for peaks', () => {
    const mix = createMix();
    mix.update({ output: true, media: 0, assistant: true, radar: true });
    const signal = pcm(10000);
    signal.writeInt16LE(28000, 0);
    signal.writeInt16LE(-28000, 2);
    mix.push('assistant', signal);
    const rendered = mix.render();
    const peak = rendered.readInt16LE(0);
    assert(peak > 28000 && peak < 32767);
    assert.equal(rendered.readInt16LE(2), -peak);
    assert.equal(rendered.readInt16LE(4), 13000);
});

test('a closed mixer socket cannot confirm the delivery of a cue', async t => {
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'bmw-drain-'));
    const address = process.platform === 'win32' ? '\\\\.\\pipe\\bmw-drain-' + randomUUID() : path.join(folder, 'a.sock');
    const server = net.createServer({ allowHalfOpen: true }, socket => {
        let bytesReceived = 0;
        socket.on('data', bytes => {
            bytesReceived += bytes.length;
            if (bytesReceived === 1 + 4 + block + 4) socket.end();
        });
        socket.write('ready\n');
    });
    server.listen(address);
    await once(server, 'listening');
    const input = new EventEmitter();
    let audio;
    t.after(async () => {
        if (audio) audio.close();
        await new Promise(resolve => server.close(resolve));
        await fs.rm(folder, { recursive: true, force: true });
    });
    const result = await new Promise(resolve => {
        audio = playAudio(input, status => {
            if (status === 'audio-ready') {
                audio.write(pcm(9000));
                audio.drain(() => resolve('delivered'));
            } else if (status === 'audio-unavailable') resolve('unavailable');
        }, { push() {} }, { handshake: true, maxRetries: 0, mix: { path: address, source: 'radar' } },
        () => assert.fail('the outlet uses the mixer'), { warn() {} });
        input.emit('data', Buffer.alloc(0));
    });
    assert.equal(result, 'unavailable');
});

test('the packaged Linux output recovers a failed device, handles a call and delivers the real gong',
    { skip: process.platform !== 'linux' || !process.env.BMW_TEST_PACKAGED_PCM }, async t => {
        const { spawn } = require('node:child_process');
        const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'bmw-alsa-'));
        const address = path.join(folder, 'a.sock'), capture = path.join(folder, 'pcm.raw');
        const config = path.join(folder, 'asound.conf');
        const ducked = path.join(folder, 'ducked.raw'), duckedConfig = path.join(folder, 'ducked.conf');
        const fileDevice = output => 'pcm.verify { type file slave.pcm { type null } file "' + output + '" format raw }\n';
        const recovered = path.join(folder, 'recovered.raw'), recoveryConfig = path.join(folder, 'recovered.conf');
        await Promise.all([fs.writeFile(config, fileDevice(capture)), fs.writeFile(duckedConfig, fileDevice(ducked)),
            fs.writeFile(recoveryConfig, fileDevice(recovered))]);
        let alsaConfig = config, focusStarts = 0;
        const helper = path.resolve(__dirname, '../../native/javi-carlab/bin/tdt-pcm');
        let nativeDevice, nativeExit, busy = false;
        const failures = [];
        const mixer = serve(address, { command: '/lib64/ld-linux-x86-64.so.2', handshake: true, args: [helper, 'verify'],
            bmwFocus: true, createFocus: () => ({
                start: () => { focusStarts++; return busy ? Promise.reject(new Error('busy')) : Promise.resolve(); },
                close: () => Promise.resolve()
            }) },
            (command, args, options) => {
                const child = spawn(command, args, { ...options, env: { ...options.env, ALSA_CONFIG_PATH: alsaConfig } });
                nativeDevice = child;
                nativeExit = once(child, 'close');
                return child;
            }, status => failures.push(status));
        await new Promise((resolve, reject) => {
            mixer.onError(reject);
            mixer.start(resolve);
        });
        const tv = createOutlet({ path: address, source: 'tv' });
        t.after(async () => { tv.kill(); await mixer.close(); await fs.rm(folder, { recursive: true, force: true }); });
        await once(tv.stdout, 'data');
        const policy = createAudioPolicy(value => mixer.update(value));
        policy.update({ visible: true, navigation: false, programme: 'tv' });
        let reports = '';
        tv.stdout.on('data', bytes => { reports += bytes; });
        async function waitForPcm(file) {
            const until = Date.now() + 2300;
            while (Date.now() < until) {
                tv.stdin.write(pcm(12000));
                await delay(20);
                const info = await fs.stat(file).catch(error => { if (error.code !== 'ENOENT') throw error; });
                if (info && info.size >= block && reports.includes('pcm ')) return;
            }
            assert.fail('ALSA file plugin did not write a complete PCM block');
        }
        await waitForPcm(capture);
        assert.match(reports, /pcm \d+ 0/);

        const unduckedExit = nativeExit;
        alsaConfig = duckedConfig; reports = '';
        policy.update({ navigation: true });
        await unduckedExit;
        await waitForPcm(ducked);
        assert.equal(focusStarts, 1, 'a locution reopens ALSA without a new focus request');
        const attenuated = await fs.readFile(ducked);
        assert(attenuated.readInt16LE(block - 2) > 0);
        for (let at = 0; at + 1 < attenuated.length; at += 2)
            assert(Math.abs(attenuated.readInt16LE(at)) <= 3900, 'media samples stay at or below 25% of normal amplitude');

        const interrupted = nativeExit;
        alsaConfig = recoveryConfig; reports = '';
        policy.update({ navigation: false });
        assert(nativeDevice.kill('SIGKILL'));
        await interrupted;
        await waitForPcm(recovered);
        assert.equal(focusStarts, 2);
        assert.equal(tv.exitCode, null, 'TDT continues through replacement of the native helper');
        assert.deepEqual(failures, ['audio-unavailable']);

        policy.update({ call: true });
        await nativeExit;
        const captured = await fs.readFile(recovered);
        assert(captured.readInt16LE(block - 2) > 0);
        tv.stdin.write(pcm(26000));
        await delay(100);
        assert.equal((await fs.stat(recovered)).size, captured.length);

        tv.kill();
        await fs.unlink(capture);
        alsaConfig = config;
        policy.update({ call: false });
        const chime = createChime({
            ffmpeg: process.env.BMW_TEST_FFMPEG || path.resolve(__dirname, '../../native/javi-carlab/bin/ffmpeg'),
            playback: { handshake: true, mix: { path: address, source: 'radar' } }
        });
        t.after(() => chime.stop());
        function gong() {
            return new Promise(resolve => assert(chime.play(false, resolve)));
        }
        busy = true;
        const attempts = focusStarts;
        assert.equal(await gong(), 'output');
        assert.equal(focusStarts, attempts + 1);
        await assert.rejects(fs.stat(capture), { code: 'ENOENT' });
        busy = false;
        await delay(1050);
        assert.equal(await gong(), 'delivered');
        const waveform = await fs.readFile(capture);
        assert(waveform.length > block * 8);
        let maximum = 0;
        for (let at = 0; at + 1 < waveform.length; at += 2)
            maximum = Math.max(maximum, Math.abs(waveform.readInt16LE(at)));
        assert(maximum > 100, 'actual radar PCM reached ALSA');
    });

async function packagedCapture(t, prefix) {
    const { spawn } = require('node:child_process');
    const { writeFileSync } = require('node:fs');
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
    const address = path.join(folder, 'a.sock'), captures = [];
    const helper = path.resolve(__dirname, '../../native/javi-carlab/bin/tdt-pcm');
    const mixer = serve(address, { command: '/lib64/ld-linux-x86-64.so.2', handshake: true, args: [helper, 'verify'] },
        (command, args, options) => {
            const index = captures.length;
            const file = path.join(folder, 'samples-' + index + '.raw');
            const config = path.join(folder, 'alsa-' + index + '.conf');
            writeFileSync(config, 'pcm.verify { type file slave.pcm { type null } file "' + file + '" format raw }\n');
            captures.push(file);
            return spawn(command, args, { ...options, env: { ...options.env, ALSA_CONFIG_PATH: config } });
        });
    t.after(async () => {
        await mixer.close();
        await fs.rm(folder, { recursive: true, force: true });
    });
    async function waitFor(check, description) {
        const until = Date.now() + 5500;
        while (Date.now() < until) {
            if (await check()) return;
            await delay(20);
        }
        assert.fail(description);
    }
    async function recorded(index) {
        if (!captures[index]) return Buffer.alloc(0);
        try { return await fs.readFile(captures[index]); }
        catch (error) {
            if (error.code !== 'ENOENT') throw error;
            return Buffer.alloc(0);
        }
    }
    await new Promise((resolve, reject) => { mixer.onError(reject); mixer.start(resolve); });
    const policy = createAudioPolicy(value => mixer.update(value));
    return { address, captures, policy, waitFor, recorded };
}

function hasSamples(bytes, check) {
    for (let at = 0; at + 1 < bytes.length; at += 2) {
        if (check(bytes.readInt16LE(at))) return true;
    }
    return false;
}

test('an enabled mixer writes bounded audio counters through its normal child process',
    { skip: process.platform !== 'linux' || !process.env.BMW_TEST_PACKAGED_PCM }, async t => {
        const { fork } = require('node:child_process');
        const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'bmw-mix-trace-'));
        const file = path.join(folder, 'audio-mix.jsonl');
        const output = { command: '/lib64/ld-linux-x86-64.so.2', handshake: true,
            args: [path.resolve(__dirname, '../../native/javi-carlab/bin/tdt-pcm'), 'null'] };
        const mixer = createAudioOrchestrator(folder, output, { warn() {} }, (script, args, options) =>
            fork(script, args, { ...options, env: { ...process.env, JAVI_AUDIO_MIX_TRACE: '1' } }));
        const radio = createOutlet(mixer.outlet('radio', output).mix);
        let feed;
        t.after(async () => {
            clearInterval(feed);
            radio.kill();
            await mixer.close();
            await fs.rm(folder, { recursive: true, force: true });
        });
        mixer.update({ visible: true, programme: 'radio' });
        await once(radio.stdout, 'data');
        feed = setInterval(() => radio.stdin.write(pcm(3210)), 15);
        const until = Date.now() + 5500;
        while (Date.now() < until) {
            const text = await fs.readFile(file, 'utf8').catch(error => {
                if (error.code !== 'ENOENT') throw error;
                return '';
            });
            const rows = text.trim().split('\n').filter(Boolean).map(JSON.parse);
            const row = rows.find(item => item.stats.programme === 'radio' && item.stats.audio && item.stats.audio.alsa);
            if (row) {
                assert.equal((await fs.stat(file)).mode & 0o777, 0o600);
                assert(row.stats.producerFrames >= row.stats.mixedFrames && row.stats.mixedFrames > 0);
                assert(row.stats.audio.alsa.frames > 0);
                assert.equal(row.stats.audio.generation, row.stats.attempts);
                assert(!text.includes(output.command));
                return;
            }
            await delay(20);
        }
        assert.fail('the child must sample radio PCM and ALSA activity without publishing its command');
    });

async function packagedAssistant(t, programme, capture) {
    const { createAssistant } = require('../../native/javi-carlab/assistant');
    const { createConfig } = require('../../native/javi-carlab/assistant-config');
    let media, assistant, liveMedia;
    t.after(() => {
        clearInterval(liveMedia);
        if (assistant) assistant.close();
        if (media) media.kill();
    });
    const { address, captures, policy, waitFor, recorded } = await packagedCapture(t, 'bmw-assistant-alsa-');
    policy.update({ visible: true, navigation: false, programme });
    media = createOutlet({ path: address, source: programme });
    await once(media.stdout, 'data');
    await waitFor(async () => {
        media.stdin.write(pcm(-8000));
        return hasSamples(await recorded(0), value => value < -9000);
    }, 'the live programme reaches the first ALSA device');

    const config = createConfig();
    await config.update({ key: 'synthetic_key_never_sent' });
    let receive;
    const sent = [];
    assistant = createAssistant({ config, assistantAudio: {
        capture: capture || { command: process.execPath, args: ['-e',
            'const frame = Buffer.alloc(960); for (let i = 0; i < frame.length; i += 2) frame.writeInt16LE(700, i);' +
            'setInterval(() => process.stdout.write(frame), 20);'] },
        ffmpeg: process.env.BMW_TEST_FFMPEG || path.resolve(__dirname, '../../native/javi-carlab/bin/ffmpeg'),
        playback: { handshake: true, mix: { path: address, source: 'assistant' } }
    }, assistantConnect(credentials, emit) {
        receive = emit;
        return { send(message) { sent.push(message); }, close() {} };
    } }, () => {}, () => policy.update({ assistant: assistant.state.busy }));
    await assistant.ready;
    assistant.setVisible(true);
    liveMedia = setInterval(() => {
        if (assistant.state.busy) media.stdin.write(pcm(-14000));
    }, 12);
    async function anySpeechCapture(check) {
        for (let index = 1; index < captures.length; index++) {
            if (hasSamples(await recorded(index), check)) return true;
        }
        return false;
    }
    async function verifyFreshMedia() {
        assert(!assistant.state.busy);
        // ALSA's file plugin retains its latest buffer until more PCM arrives.
        await waitFor(() => {
            media.stdin.write(pcm(-5000));
            return anySpeechCapture(value => value < -5000 && value > -8000);
        }, 'fresh media samples return after the session');
        assert(!(await anySpeechCapture(value => value < -12000)),
            'muted media samples stay out of speech and never replay');
    }
    async function startVoice() {
        receive = undefined;
        assert(assistant.toggleVoice());
        await waitFor(() => receive, 'the first microphone samples start the provider connection');
        receive({ type: 'ready' });
    }
    return { assistant, sent, policy, waitFor, recorded, anySpeechCapture, verifyFreshMedia, startVoice,
        receive(event) { receive(event); } };
}

function assistantPcm(value, milliseconds) {
    const voice = Buffer.alloc(milliseconds * 48);
    for (let at = 0; at < voice.length; at += 2) voice.writeInt16LE(value, at);
    return voice;
}

async function verifyAssistantHandoff(t, programme) {
    const { assistant, receive, waitFor, recorded, verifyFreshMedia } = await packagedAssistant(t, programme);
    assert(assistant.submit('Prueba local de voz'));
    receive({ type: 'ready' });
    receive({ type: 'audio', data: assistantPcm(7000, 500).toString('base64') });
    receive({ type: 'turn' });
    assert(assistant.state.busy);
    await waitFor(() => !assistant.state.busy, 'the assistant receives its playback confirmation');
    assert.match(assistant.state.audio, /entregada a la salida multimedia/);
    await verifyFreshMedia();
    const speech = await recorded(1);
    let voiceFrames = 0;
    for (let at = 0; at + 3 < speech.length; at += 4) {
        const left = speech.readInt16LE(at), right = speech.readInt16LE(at + 2);
        // FFmpeg distributes the mono input between the stereo channels.
        if (left > 4000 && right > 4000 && Math.abs(left - right) <= 1) voiceFrames++;
    }
    assert(voiceFrames >= 24 * 960, 'ALSA recorded the half-second response in stereo: ' + voiceFrames + ' frames');
}

for (const programme of ['radio', 'tv']) {
    test('packaged audio mutes ' + programme + ' during assistant speech and resumes with fresh samples',
        { skip: process.platform !== 'linux' || !process.env.BMW_TEST_PACKAGED_PCM },
        t => verifyAssistantHandoff(t, programme));
}

test('packaged live audio cuts interrupted speech, keeps the microphone active and holds radio mute',
    { skip: process.platform !== 'linux' || !process.env.BMW_TEST_PACKAGED_PCM }, async t => {
        const { assistant, receive, sent, policy, waitFor, anySpeechCapture, verifyFreshMedia, startVoice } =
            await packagedAssistant(t, 'radio');
        const capturedMic = message => message.op === 'pcm' &&
            Buffer.from(message.data, 'base64').readInt16LE(0) === 700;

        await startVoice();
        await waitFor(() => sent.some(capturedMic), 'the capture worker forwards synthetic microphone PCM');
        const uninterruptedMs = 1400;
        const oldVoice = Buffer.concat([assistantPcm(7000, uninterruptedMs), assistantPcm(14500, 400)]);
        receive({ type: 'audio', data: oldVoice.toString('base64'), item: 'first', index: 0 });
        receive({ type: 'turn' });
        await waitFor(() => anySpeechCapture(value => value > 4000), 'the first answer reaches ALSA before the interruption');

        const interruptedAt = sent.length;
        receive({ type: 'speech-start' });
        await waitFor(() => sent.some(message => message.op === 'truncate'), 'the cut reaches the provider');
        const truncate = sent.find(message => message.op === 'truncate');
        assert.equal(truncate.item, 'first');
        assert.equal(truncate.index, 0);
        assert(truncate.audioMs > 0 && truncate.audioMs < uninterruptedMs,
            'the cut reports the played prefix in milliseconds: ' + truncate.audioMs);
        await waitFor(() => sent.slice(interruptedAt).some(capturedMic), 'microphone PCM continues across the cut');
        assert.equal(assistant.state.status, 'listening');
        assert.equal(policy.snapshot().media, 0);

        receive({ type: 'speech-end' });
        receive({ type: 'audio', data: assistantPcm(-11000, 500).toString('base64'), item: 'second', index: 0 });
        receive({ type: 'turn' });
        await waitFor(() => assistant.state.status === 'listening', 'the second answer ends and returns to listening');
        assert(await anySpeechCapture(value => value < -8500 && value > -11600), 'the new answer reaches ALSA');
        assert(assistant.state.busy);
        assert.equal(policy.snapshot().media, 0);
        assert.equal(assistant.toggleVoice(), false);
        await verifyFreshMedia();
        assert(!(await anySpeechCapture(value => value > 10000)), 'the interrupted answer never plays its marked tail');
    });

test('the live audio worker releases an exclusive microphone before another conversation captures',
    { skip: process.platform !== 'linux' || !process.env.BMW_TEST_PACKAGED_PCM }, async t => {
        const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'bmw-capture-exclusive-'));
        const lock = path.join(folder, 'device');
        t.after(() => fs.rm(folder, { recursive: true, force: true }));
        const command = `
            const fs = require('node:fs');
            const device = process.argv[1];
            fs.writeFileSync(device, String(process.pid), { flag: 'wx' });
            const frames = setInterval(() => process.stdout.write(Buffer.alloc(960, 1)), 20);
            process.once('SIGTERM', () => {
                clearInterval(frames);
                setTimeout(() => fs.rmSync(device, { force: true }), 275);
            });
        `;
        const { assistant, sent, policy, waitFor, startVoice } = await packagedAssistant(t, 'radio', {
            command: process.execPath, args: ['-e', command, lock]
        });
        const isPcm = message => message.op === 'pcm';
        await startVoice();
        await waitFor(() => sent.some(isPcm), 'the first capture owns the synthetic device');
        const firstOwner = await fs.readFile(lock, 'utf8');

        assert.equal(assistant.toggleVoice(), false);
        const firstSessionLength = sent.length;
        const starting = startVoice();
        assert.equal(assistant.state.indicator, 'connecting');
        assert.equal(policy.snapshot().media, 0);
        await starting;
        await waitFor(() => sent.slice(firstSessionLength).some(isPcm), 'the second conversation captures after the first exits');
        assert.notEqual(await fs.readFile(lock, 'utf8'), firstOwner);
        assert.equal(assistant.state.indicator, 'listening');
        assert.equal(assistant.toggleVoice(), false);
        await waitFor(async () => !(await fs.stat(lock).catch(error => {
            if (error.code !== 'ENOENT') throw error;
            return null;
        })), 'the second capture releases the synthetic device');
    });

test('the packaged radar keeps playing and ducks the selected programme across a radio to TV change',
    { skip: process.platform !== 'linux' || !process.env.BMW_TEST_PACKAGED_PCM }, async t => {
        let radio, tv, chime, feed;
        t.after(() => {
            clearInterval(feed);
            if (chime) chime.stop();
            if (radio) radio.kill();
            if (tv) tv.kill();
        });
        const { address, captures, policy, waitFor, recorded } = await packagedCapture(t, 'bmw-radar-switch-');
        policy.update({ visible: true, navigation: false, programme: 'radio' });
        radio = createOutlet({ path: address, source: 'radio' });
        tv = createOutlet({ path: address, source: 'tv' });
        chime = createChime({
            ffmpeg: process.env.BMW_TEST_FFMPEG || path.resolve(__dirname, '../../native/javi-carlab/bin/ffmpeg'),
            playback: { handshake: true, mix: { path: address, source: 'radar' } }
        });
        await Promise.all([once(radio.stdout, 'data'), once(tv.stdout, 'data')]);

        // Opposite channels identify each programme independently of the mono bell.
        // Left minus right measures media; left plus right measures the bell.
        const radioPcm = pcm(12000, -12000), tvPcm = pcm(-8000, 8000);
        feed = setInterval(() => { radio.stdin.write(radioPcm); tv.stdin.write(tvPcm); }, 16);
        async function findFrame(check) {
            const bytes = await recorded(0);
            for (let at = 0; at + 3 < bytes.length; at += 4) {
                const left = bytes.readInt16LE(at), right = bytes.readInt16LE(at + 2);
                if (check(left - right, Math.abs(left + right))) return at;
            }
            return -1;
        }
        await waitFor(async () => (await findFrame((media, gong) => media === 31200 && gong < 3)) >= 0,
            'the radio reaches its normal volume');
        let outcome;
        assert(chime.play(false, result => { outcome = result; }));
        await waitFor(async () => (await findFrame((media, gong) => Math.abs(media - 3900) <= 2 && gong > 100)) >= 0,
            'the real bell plays with the radio at 12.5 percent');

        policy.update({ programme: 'tv' });
        const duckedTv = (media, gong) => Math.abs(media + 2600) <= 2 && gong > 100;
        await waitFor(async () => (await findFrame(duckedTv)) >= 0, 'the same bell plays over TV at 12.5 percent');
        await waitFor(() => outcome, 'the mixer confirms the end of the bell after changing programmes');
        assert.equal(outcome, 'delivered');
        await waitFor(async () => (await findFrame((media, gong) => media === -20800 && gong < 3)) >= 0,
            'TV reaches its normal volume once the bell ends');

        assert.equal(captures.length, 1, 'the switch preserves the ALSA device across the bell');
        const fromTv = await findFrame(duckedTv), bytes = await recorded(0);
        for (let at = fromTv; at + 3 < bytes.length; at += 4)
            assert(bytes.readInt16LE(at) - bytes.readInt16LE(at + 2) < 3, 'late radio stays out once TV starts');
    });

test('native navigation defers the packaged radar cue and a passed camera stays quiet',
    { skip: process.platform !== 'linux' || !process.env.BMW_TEST_PACKAGED_PCM }, async t => {
        const { spawn } = require('node:child_process');
        const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'bmw-radar-deferred-'));
        const capture = path.join(folder, 'radar.raw'), address = path.join(folder, 'out.sock');
        const config = path.join(folder, 'alsa.conf');
        await fs.writeFile(config, 'pcm.verify { type file slave.pcm { type null } file "' + capture + '" format raw }\n');
        const mixer = serve(address, { command: '/lib64/ld-linux-x86-64.so.2', handshake: true,
            args: [path.resolve(__dirname, '../../native/javi-carlab/bin/tdt-pcm'), 'verify'] },
            (command, args, options) => spawn(command, args, { ...options, env: { ...options.env, ALSA_CONFIG_PATH: config } }));
        t.after(async () => { await mixer.close(); await fs.rm(folder, { recursive: true, force: true }); });
        await new Promise((resolve, reject) => { mixer.onError(reject); mixer.start(resolve); });

        const policy = createAudioPolicy(value => mixer.update(value));
        policy.update({ visible: true, guiding: true });
        const bmw = { sourceID: 993, connectionState: 'CS_CONNECTED' };
        let routes = [bmw], subscribe, observations, alerts, time;
        const observer = observeInterruptions({ async buildAndInitTypedProxy(name) {
            if (name.endsWith('.ConnectivityAggregator')) return { aggregatedCallState: { async getValue() { return 'DISCONNECTED'; } } };
            return {
                listOfMainConnections: { async subscribe(callback) { subscribe = callback; } },
                async getListMainSources() {
                    return { amError: 0, listMainSources: [
                        { sourceID: bmw.sourceID, name: 'SpeechNavigationTTSSource' }
                    ] };
                },
                async getListMainConnections() { return { amError: 0, listConnections: routes }; }
            };
        } }, report => {
            observations = report;
            const state = policy.update(report);
            if (alerts) alerts.setQuiet(!state.radar, time);
        });
        t.after(() => observer.close());
        async function waitFor(predicate) {
            const deadline = Date.now() + 5500;
            while (!predicate() && Date.now() < deadline) await delay(20);
            assert(predicate());
        }
        await waitFor(() => subscribe && observations && observations.navigation === true);
        const updateRoutes = value => { routes = value; subscribe(value); };

        const xy = east => ({ longitude: east / 111195, latitude: 0 });
        const region = indexRegion([[1, 10, 1, 2, 0, 0, 0, xy(600).longitude, 1]],
            [['test:camera', 'fixed_speed_camera', 0, xy(240).longitude, 50, [[10, 'enforcement', 90]]]]);
        const realChime = createChime({
            ffmpeg: process.env.BMW_TEST_FFMPEG || path.resolve(__dirname, '../../native/javi-carlab/bin/ffmpeg'),
            playback: { handshake: true, mix: { path: address, source: 'radar' } }
        });
        let attempts = 0, outcome, delayFix = false, finishFix;
        alerts = createRoadAlerts({ now: () => time, start() {
            const tracker = new EventEmitter();
            tracker.send = message => {
                const report = { seq: message.seq, alert: detect(region, message.position, message.heading) };
                if (delayFix) finishFix = () => tracker.emit('message', report);
                else tracker.emit('message', report);
            };
            tracker.kill = () => {};
            return tracker;
        }, chime: { stop: realChime.stop, play(warning, done) {
            attempts++;
            return realChime.play(warning, result => { outcome = result; done(result); });
        } } }, () => {});
        t.after(() => alerts.suspend());
        function approach(mode, at, east) {
            time = at;
            return alerts.update(mode, { location: xy(east), speed: 40 }, at, at, null, !policy.snapshot().radar, at);
        }

        approach('bmw', 1000, 0);
        approach('bmw', 2000, 15);
        assert.equal(approach('bmw', 3700, 34).id, 'test:camera');
        approach('bmw', 6400, 63);
        approach('bmw', 9000, 90);
        assert.equal(attempts, 0, 'the confirmed camera remains visible during the BMW instruction');
        await assert.rejects(fs.stat(capture), { code: 'ENOENT' });
        updateRoutes([]);
        approach('bmw', 9100, 91);
        await waitFor(() => outcome);
        assert.equal(outcome, 'delivered');
        const waveform = await fs.readFile(capture);
        assert(waveform.length > block * 8 && waveform.some(byte => byte !== 0));

        updateRoutes([bmw]);
        approach('bmw', 30000, 190);
        approach('bmw', 31000, 205);
        assert.equal(approach('bmw', 32700, 224).id, 'test:camera');
        delayFix = true;
        updateRoutes([]);
        assert.equal(approach('bmw', 35300, 253).id, 'test:camera');
        assert.equal(attempts, 1, 'BMW speech can end while the detector is still checking the new fix');
        finishFix();
        delayFix = false;
        assert.equal(approach('bmw', 35300, 253), null);
        assert.equal(attempts, 1, 'the completed check prevents the gong for a passed camera');
    });

test('replacing the mixer process keeps live audio connected and applies an intervening call',
    { skip: process.platform !== 'linux' || !process.env.BMW_TEST_PACKAGED_PCM }, async t => {
        const { fork } = require('node:child_process');
        const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'bmw-mix-restart-'));
        const captures = [path.join(folder, 'before.raw'), path.join(folder, 'after.raw')];
        const configs = captures.map((file, i) => path.join(folder, 'alsa-' + i + '.conf'));
        await Promise.all(configs.map((file, i) => fs.writeFile(file,
            'pcm.verify { type file slave.pcm { type null } file "' + captures[i] + '" format raw }\n')));
        const workers = [], statuses = [];
        const output = {
            command: '/lib64/ld-linux-x86-64.so.2',
            args: [path.resolve(__dirname, '../../native/javi-carlab/bin/tdt-pcm'), 'verify'],
            handshake: true
        };
        const mix = createAudioOrchestrator(folder, output, { warn() {} }, (file, args, options) => {
            const worker = fork(file, args, { ...options, env: { ...process.env, ALSA_CONFIG_PATH: configs[workers.length] } });
            workers.push(worker);
            return worker;
        });
        const input = new PassThrough();
        const playback = mix.outlet('radio', output);
        const live = playAudio(input, status => statuses.push(status), null, { ...playback, maxRetries: 0 },
            () => assert.fail('radio should keep using the mixer'), { warn() {} });
        t.after(async () => { live.close(); await mix.close(); await fs.rm(folder, { recursive: true, force: true }); });
        async function waitFor(test, value) {
            const until = Date.now() + 3500;
            while (!(await test()) && Date.now() < until) { input.write(pcm(value)); await delay(20); }
            assert(await test(), statuses.join(', '));
        }
        async function captured(file) {
            const info = await fs.stat(file).catch(error => { if (error.code !== 'ENOENT') throw error; });
            return !!info && info.size >= block;
        }
        mix.update({ visible: true, navigation: false });
        await waitFor(() => captured(captures[0]), 9000);

        mix.update({ call: true });
        assert(workers[0].kill('SIGKILL'));
        await waitFor(() => statuses.filter(status => status === 'audio-ready').length === 2, -32000);
        assert.equal(workers.length, 2);
        input.write(pcm(-32000));
        await delay(100);
        await assert.rejects(fs.stat(captures[1]), { code: 'ENOENT' });

        mix.update({ call: false });
        await waitFor(() => captured(captures[1]), 8000);
        const restored = await fs.readFile(captures[1]);
        assert(restored.readInt16LE(block - 2) > 0);
        for (let at = 0; at + 1 < restored.length; at += 2) assert(restored.readInt16LE(at) >= 0);
        assert(!statuses.includes('audio-unavailable'));
        live.close();
        await mix.close();
        await assert.rejects(fs.stat(path.dirname(playback.mix.path)), { code: 'ENOENT' });
    });

async function checkMediaRecovery(t, failDevice) {
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'bmw-focus-'));
    const address = process.platform === 'win32' ? '\\\\.\\pipe\\bmw-focus-' + randomUUID() : path.join(folder, 'a.sock');
    let attempts = 0, lost, stall, launches = 0;
    const written = [], reports = [];
    const mixer = serve(address, { bmwFocus: true, handshake: true, createFocus(notify) {
        return {
            start() { attempts++; lost = notify; return Promise.resolve(); },
            close() { return Promise.resolve(); }
        };
    } }, () => {
        launches++;
        const peer = Object.assign(new EventEmitter(), { exitCode: null,
            stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough() });
        peer.kill = () => { peer.exitCode = 0; };
        stall = () => { peer.exitCode = 8; peer.emit('close', 8); };
        peer.stdin.on('data', frame => written.push(frame.readInt16LE(block - 2)));
        setImmediate(() => peer.stdout.write('ready\n'));
        return peer;
    }, status => reports.push(status));
    await new Promise((resolve, reject) => {
        mixer.onError(reject);
        mixer.start(resolve);
    });
    const radio = createOutlet({ path: address, source: 'radio' });
    t.after(async () => { radio.kill(); await mixer.close(); await fs.rm(folder, { recursive: true, force: true }); });
    await once(radio.stdout, 'data');
    const policy = createAudioPolicy(value => mixer.update(value));
    policy.update({ visible: true, navigation: false });
    radio.stdin.write(pcm(9000));
    const initialDeadline = Date.now() + 1500;
    while (!written.length && Date.now() < initialDeadline) await delay(20);
    assert(written[0] > 0);

    if (failDevice) stall();
    else lost('lost');
    radio.stdin.write(pcm(-32000));
    await delay(200);
    assert.equal(launches, 1);
    assert.equal(attempts, 1);
    assert.equal(written.length, 1);
    assert.deepEqual(reports, [failDevice ? 'audio-stall' : 'audio-focus-lost']);
    assert.equal(radio.exitCode, null, 'the outage must not close the live producer');
    const recoveryDeadline = Date.now() + 2500;
    while (written.length === 1 && Date.now() < recoveryDeadline) {
        radio.stdin.write(pcm(8000));
        await delay(20);
    }
    assert.equal(attempts, 2);
    assert.equal(launches, 2);
    assert(written[1] > 0);
    assert.equal(radio.exitCode, null, 'radio producer kept its socket and decoder');
}

test('media resumes after native focus loss without replaying what arrived during backoff', t => checkMediaRecovery(t, false));
test('media resumes after a stalled PCM helper without closing the producer or replaying old audio', t => checkMediaRecovery(t, true));

test('a persistently slow and full PCM device renews its lease once without stopping the stream', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'bmw-slow-device-'));
    const address = process.platform === 'win32' ? '\\\\.\\pipe\\bmw-slow-device-' + randomUUID() : path.join(folder, 'a.sock');
    const devices = [], reports = [];
    let activeLeases = 0, rate = 48000, radio, wall = 0;
    const mixer = serve(address, { bmwFocus: true, handshake: true, createFocus() {
        return {
            start() { assert.equal(++activeLeases, 1); return Promise.resolve(); },
            close() { activeLeases--; return Promise.resolve(); }
        };
    } }, () => {
        const device = Object.assign(new EventEmitter(), { exitCode: null, frames: 0,
            stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough() });
        let nativeMs = 1000, waits = 0;
        device.stdin.on('data', bytes => {
            const frames = bytes.length / 4;
            device.frames += frames;
            nativeMs += frames * 1000 / rate;
            waits += 2;
            const report = `pcm ${device.frames} ${Math.min(3072, device.frames)}\n` +
                `alsa ${device.frames} ${waits} 0 3 ${Math.floor(nativeMs)}\n`;
            setImmediate(() => { if (device.exitCode === null) device.stdout.write(report); });
        });
        device.kill = () => {
            if (device.exitCode === null) { device.exitCode = 0; setImmediate(() => device.emit('close', 0)); }
        };
        devices.push(device);
        setImmediate(() => device.stdout.write('ready\n'));
        return device;
    }, status => reports.push(status), undefined, () => wall);
    t.after(async () => {
        if (radio) radio.kill();
        await mixer.close();
        await fs.rm(folder, { recursive: true, force: true });
    });
    await new Promise((resolve, reject) => {
        mixer.onError(reject);
        mixer.start(resolve);
    });
    radio = createOutlet({ path: address, source: 'radio' });
    await once(radio.stdout, 'data');
    createAudioPolicy(value => mixer.update(value)).update({ visible: true, navigation: false });
    async function feedUntil(predicate) {
        for (let turn = 0; turn < 300 && !predicate(); turn++) {
            radio.stdin.write(pcm(8000));
            await new Promise(resolve => setImmediate(resolve));
            wall += 20;
            t.mock.timers.tick(20);
            await new Promise(resolve => setImmediate(resolve));
        }
        assert(predicate(), JSON.stringify({ frames: devices.map(device => device.frames), reports }));
    }
    await feedUntil(() => devices[0] && devices[0].frames >= 48000 * 4.2);
    assert.deepEqual(reports, [], 'write contention at the expected rate must not renew the device');
    rate = 36000;
    await feedUntil(() => devices.length === 2);
    assert.deepEqual(reports, ['audio-slow-device']);
    assert.equal(devices[0].exitCode, 0);
    await feedUntil(() => devices[1].frames >= 36000 * 4.2);
    assert.equal(devices.length, 2, 'persistent slowness cannot restart the same stream again');
    assert.equal(radio.exitCode, null, 'the producer stays connected across renewal');
});

test('a current radar gong can use the next device opening during media backoff', async t => {
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'bmw-radar-retry-'));
    const address = process.platform === 'win32' ? '\\\\.\\pipe\\bmw-radar-retry-' + randomUUID() : path.join(folder, 'a.sock');
    const devices = [], played = [];
    const mixer = serve(address, { handshake: true }, () => {
        const device = Object.assign(new EventEmitter(), { exitCode: null,
            stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough() });
        device.stdin.on('data', frame => played.push(frame.readInt16LE(block - 2)));
        device.kill = () => {
            if (device.exitCode === null) { device.exitCode = 0; setImmediate(() => device.emit('close', 0)); }
        };
        devices.push(device);
        setImmediate(() => device.stdout.write('ready\n'));
        return device;
    });
    let radio, radar;
    t.after(async () => {
        if (radio) radio.kill();
        if (radar) radar.kill();
        await mixer.close();
        await fs.rm(folder, { recursive: true, force: true });
    });
    await new Promise((resolve, reject) => { mixer.onError(reject); mixer.start(resolve); });
    createAudioPolicy(value => mixer.update(value)).update({ visible: true, navigation: false });
    radio = createOutlet({ path: address, source: 'radio' });
    await once(radio.stdout, 'data');
    radio.stdin.write(pcm(8000));
    for (let i = 0; i < 80 && !played.length; i++) await delay(15);
    assert.equal(played.length, 1);

    devices[0].exitCode = 8;
    devices[0].emit('close', 8);
    radio.stdin.write(pcm(-32000));
    await delay(100);
    assert.equal(devices.length, 1, 'radio keeps its recovery delay');
    radar = createOutlet({ path: address, source: 'radar' });
    await once(radar.stdout, 'data');
    let response = '';
    radar.stdout.on('data', bytes => { response += bytes; });
    radar.stdin.write(pcm(9000));
    for (let i = 0; i < 80 && played.length === 1 && !response.includes('failed'); i++) await delay(15);
    assert(!response.includes('failed'), 'media retry cannot reject an eligible radar gong');
    assert.equal(devices.length, 2);
    assert.equal(played[1], 14625, 'the gong plays without the stale radio samples');
    assert.equal(radio.exitCode, null);
});

test('media recovery preserves radio and yields the next attempt to a new assistant turn', async t => {
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'bmw-voice-outage-'));
    const address = process.platform === 'win32' ? '\\\\.\\pipe\\bmw-voice-outage-' + randomUUID() : path.join(folder, 'a.sock');
    const devices = [], played = [], failures = [];
    const mixer = serve(address, { handshake: true }, () => {
        const device = Object.assign(new EventEmitter(), { exitCode: null,
            stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough() });
        device.stdin.on('data', frame => played.push(frame.readInt16LE(block - 2)));
        device.kill = () => {
            if (device.exitCode === null) { device.exitCode = 0; setImmediate(() => device.emit('close', 0)); }
        };
        devices.push(device);
        setImmediate(() => device.stdout.write('ready\n'));
        return device;
    }, status => failures.push(status));
    let radio, voice;
    t.after(async () => {
        if (radio) radio.kill();
        if (voice) voice.kill();
        await mixer.close();
        await fs.rm(folder, { recursive: true, force: true });
    });
    await new Promise((resolve, reject) => { mixer.onError(reject); mixer.start(resolve); });
    const policy = createAudioPolicy(value => mixer.update(value));
    policy.update({ visible: true, navigation: false, assistant: true });
    radio = createOutlet({ path: address, source: 'radio' });
    voice = createOutlet({ path: address, source: 'assistant' });
    let voiceStatus = '';
    voice.stdout.on('data', bytes => { voiceStatus += bytes; });
    await Promise.all([once(radio.stdout, 'data'), once(voice.stdout, 'data')]);
    radio.stdin.write(pcm(-14000));
    voice.stdin.write(pcm(9000));
    for (let i = 0; i < 80 && !played.length; i++) await delay(15);
    assert.deepEqual(played, [11700]);

    devices[0].exitCode = 8;
    devices[0].emit('close', 8);
    await delay(120);
    assert(voiceStatus.includes('failed\n'), 'the active voice is cancelled');
    assert.deepEqual(failures, ['audio-stall']);
    assert.equal(radio.exitCode, null, 'the muted live stream must remain connected');
    assert.equal(devices.length, 1);

    policy.update({ assistant: false });
    radio.stdin.write(pcm(-14000));
    await delay(160);
    assert.equal(devices.length, 1, 'recovery observes the backoff');
    for (let i = 0; i < 100 && played.length < 2; i++) {
        radio.stdin.write(pcm(8000));
        await delay(20);
    }
    assert.equal(devices.length, 2);
    assert(played.length >= 2 && played.every(value => value > 0), 'only new radio samples return');
    assert.equal(radio.exitCode, null);

    // Fail the media device again just before starting another voice turn.
    // The live producer stays connected, but its retry delay must not reject
    // the first voice block belonging to the new audio owner.
    const restored = played.length;
    devices[1].exitCode = 8;
    devices[1].emit('close', 8);
    policy.update({ assistant: true });
    voice.kill();
    voice = createOutlet({ path: address, source: 'assistant' });
    await once(voice.stdout, 'data');
    let response = '';
    voice.stdout.on('data', bytes => { response += bytes; });
    radio.stdin.write(pcm(32000));
    voice.stdin.write(pcm(-9000));
    for (let i = 0; i < 80 && played.length === restored && !response.includes('failed'); i++) await delay(15);
    assert(!response.includes('failed'), 'media retry cannot reject a fresh assistant turn');
    assert.equal(devices.length, 3);
    assert.equal(played[restored], -11700, 'the new device receives the voice with radio muted');
    assert.equal(radio.exitCode, null);
});

test('native read-only observer derives calls and selected navigation sources, and ignores late reports', async t => {
    t.mock.timers.enable({ apis: ['Date'], now: 10000 });
    const listed = { amError: 'E_OK', listMainSources: [
        { sourceID: 993, name: 'SpeechNavigationTTSSource' },
        { sourceID: 271, name: 'AndroidAutoGuidance' },
        { sourceID: 273, name: 'AndroidAutoMedia' },
        { sourceID: 274, name: 'AndroidAutoVoice' },
        { sourceID: 1046, name: 'OAPGenericMedia' }
    ] };
    const ids = navigationSources(listed);
    assert.equal(callState('INCOMING'), true);
    assert.equal(callState('DISCONNECTED'), false);
    assert.equal(callState(99), null);
    assert.equal(navigationState([{ sourceID: 993, connectionState: 'CS_CONNECTED' }], ids), true);
    assert.equal(navigationState([{ sourceID: 993, connectionState: 4 }], ids), false);
    assert.equal(navigationState([{ sourceID: 130, connectionState: 2 }], ids), false);
    assert.equal(navigationState([], null), null);

    const messages = [], subscriptions = {}, unsubscribed = [];
    let cancelled = 0;
    function attribute(name, value) {
        return {
            async getValue() { return value; },
            async subscribe(handler) { subscriptions[name] = handler; return name; },
            async unsubscribe(id) { unsubscribed.push(id); }
        };
    }
    const monitor = observeInterruptions({ async buildAndInitTypedProxy(name) {
        if (name.endsWith('.ConnectivityAggregator')) {
            return { aggregatedCallState: attribute('call', 'DISCONNECTED'), shutdown() { cancelled++; } };
        }
        if (name.endsWith('.MediaSource')) {
            return {
                sources: attribute('sources', [{ sourceId: 'aa', playerType: 'AA' },
                    { sourceId: 'fm', playerType: 'TUNER_RADIO' }]),
                activeSourceId: attribute('media', 'aa'),
                shutdown() { cancelled++; }
            };
        }
        assert(name.endsWith('.CommandControl'));
        return {
            listOfMainConnections: attribute('nav', []),
            async getListMainSources() { return listed; },
            async getListMainConnections() { return { amError: 0, listConnections: [] }; },
            shutdown() { cancelled++; }
        };
    } }, message => messages.push(message));
    try {
        await delay(0);
        subscriptions.nav([{ sourceID: 993, connectionState: 2 }]);
        subscriptions.call('ACTIVE');
        const { sampleRouteAt, builtinRadio, builtinRadioAt, ...first } = messages.at(-1);
        assert(Number.isFinite(sampleRouteAt));
        assert.equal(builtinRadio, false);
        assert(Number.isFinite(builtinRadioAt));
        assert.deepEqual(first, { state: 'interruptions', call: true, navigation: true, projectionSpeech: false,
            projectionMedia: false, sampleRoute: false });
        subscriptions.call('DISCONNECTED');
        const media = { sourceID: 273, connectionState: 2 };
        subscriptions.nav([media]);
        const { sampleRouteAt: mediaAt, builtinRadio: other, builtinRadioAt: otherAt, ...next } = messages.at(-1);
        assert(mediaAt >= sampleRouteAt);
        assert.equal(other, false);
        assert(otherAt <= mediaAt);
        assert.deepEqual(next, { state: 'interruptions', call: false, navigation: false, projectionSpeech: false,
            projectionMedia: true, sampleRoute: false });
        subscriptions.nav([media, { sourceID: 1046, connectionState: 'CS_DISCONNECTING' }]);
        assert.equal(messages.at(-1).sampleRoute, true);
        subscriptions.nav([media]);
        assert.equal(messages.at(-1).sampleRoute, false);
        subscriptions.nav([media, { sourceID: 271, connectionState: 1 }]);
        assert.equal(messages.at(-1).projectionSpeech, true);
        subscriptions.nav([media, { sourceID: 271, connectionState: 4 }]);
        assert.equal(messages.at(-1).projectionSpeech, false);
        subscriptions.nav([media, { sourceID: 274, connectionState: 2 }]);
        assert.equal(messages.at(-1).projectionSpeech, true);
        subscriptions.nav([media, { sourceID: 274, connectionState: 'CS_UNKNOWN' }]);
        assert.equal(messages.at(-1).projectionSpeech, null);
        const verifiedOtherAt = messages.at(-1).builtinRadioAt;
        subscriptions.media('unknown-source');
        assert.equal(messages.at(-1).builtinRadio, false, 'a brief unclassified source preserves the transition to Radio');
        assert.equal(messages.at(-1).builtinRadioAt, verifiedOtherAt, 'an unclassified source does not renew the observation');
        subscriptions.media('fm');
        assert.equal(messages.at(-1).builtinRadio, true);
        subscriptions.media('unknown-source');
        assert.equal(messages.at(-1).builtinRadio, undefined);
        subscriptions.media('aa');
        t.mock.timers.tick(3000);
        subscriptions.media('unknown-source');
        assert.equal(messages.at(-1).builtinRadio, undefined, 'an old non-tuner observation expires');
    } finally { await monitor.close(); }
    assert.equal(cancelled, 3);
    assert.deepEqual(unsubscribed.sort(), ['call', 'media', 'nav']);
    const last = messages.length;
    subscriptions.call('DIALING');
    assert.equal(messages.length, last);
});

async function launcherAudio(t, { audioPolicy, assistantAudio } = {}) {
    if (!assistantAudio) t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: 1000 });
    const createSession = require('../../native/javi-carlab/drivehub-session');
    const { createConfig } = require('../../native/javi-carlab/assistant-config');
    const { toolbar } = require('../../native/javi-carlab/navigation-layout');
    const config = createConfig();
    await config.update({ key: 'test_audio_session_only_never_sent' });
    const gpu = Object.assign(new EventEmitter(), { place() {}, claim() {}, frame() {}, show() {}, close() {} });
    const policy = audioPolicy || createAudioPolicy(() => {}), events = [], sent = [];
    let receive;
    const session = createSession(gpu, { config, area: () => ({ scale: 1 }), fixture: { news: [], tdtChannels: [] }, audioPolicy: policy,
        assistantAudio: assistantAudio || { capture: {}, playback: {} },
        assistantConnect(credentials, emit) {
            events.push('connected');
            receive = emit;
            return { send(message) { sent.push(message); }, close() { events.push('session closed'); } };
        },
        assistantAudioFactory: assistantAudio ? undefined : (options, emit) => ({
            listen() { events.push('microphone opened'); emit({ type: 'capture-ready' }); }, close() { events.push('microphone closed'); }
        })
    });
    t.after(() => session.close());
    await Promise.resolve();
    gpu.emit('ready', {}, { touch: true });
    session.show(true);
    function tapMicrophone() {
        const { x, y, size, step } = toolbar(false);
        for (const phase of ['down', 'up']) gpu.emit('touch', phase, x + size / 2, y + 5 * step + size / 2);
    }
    function confirm() {
        gpu.emit('state', { onScreen: true });
        if (!assistantAudio) t.mock.timers.tick(40);
    }
    return { gpu, session, policy, events, sent, confirm, tapMicrophone,
        providerConnected: () => !!receive,
        providerReady: () => receive({ type: 'ready' }), providerEvent: event => receive(event) };
}

test('a native call cuts the packaged voice and microphone until radio returns with fresh PCM',
    { skip: process.platform !== 'linux' || !process.env.BMW_TEST_PACKAGED_PCM }, async t => {
        let ui, observer, radio, feed, phone;
        t.after(async () => {
            clearInterval(feed);
            if (observer) await observer.close();
            if (ui) await ui.session.close();
            if (radio) radio.kill();
        });
        const { address, captures, policy, waitFor, recorded } = await packagedCapture(t, 'bmw-call-voice-');
        const microphone = path.join(path.dirname(address), 'capturing');
        const capture = `
            const fs = require('node:fs');
            const state = process.argv[1];
            fs.writeFileSync(state, 'active');
            process.once('SIGTERM', () => { fs.rmSync(state, { force: true }); process.exit(0); });
            setInterval(() => process.stdout.write(Buffer.alloc(960, 1)), 20);
        `;
        ui = await launcherAudio(t, { audioPolicy: policy, assistantAudio: {
            capture: { command: process.execPath, args: ['-e', capture, microphone] },
            ffmpeg: process.env.BMW_TEST_FFMPEG || path.resolve(__dirname, '../../native/javi-carlab/bin/ffmpeg'),
            playback: { handshake: true, mix: { path: address, source: 'assistant' } }
        } });
        let call = 'DISCONNECTED';
        observer = observeInterruptions({ async buildAndInitTypedProxy(name) {
            if (!name.endsWith('.ConnectivityAggregator')) throw new Error('test no navigation source');
            return { aggregatedCallState: { async getValue() { return call; }, subscribe(callback) { phone = callback; } } };
        } }, report => ui.session.audioInterruptions(report));
        ui.confirm();
        await waitFor(() => phone && policy.snapshot().output, 'the launcher and phone observer are ready');
        radio = createOutlet({ path: address, source: 'radio' });
        await once(radio.stdout, 'data');
        let radioBlock = pcm(-8000);
        feed = setInterval(() => radio.stdin.write(radioBlock), 16);
        await waitFor(async () => hasSamples(await recorded(0), value => value < -9000), 'radio is playing before the call');

        ui.tapMicrophone();
        await waitFor(ui.providerConnected, 'microphone PCM opens the simulated provider');
        ui.providerReady();
        const isPcm = message => message.op === 'pcm';
        await waitFor(() => ui.sent.some(isPcm), 'the capture worker forwards microphone samples');
        radioBlock = pcm(-14000);
        const voice = Buffer.concat([assistantPcm(7000, 1400), assistantPcm(14500, 400)]);
        ui.providerEvent({ type: 'audio', data: voice.toString('base64') });
        ui.providerEvent({ type: 'turn' });
        await waitFor(async () => hasSamples(await recorded(1), value => value > 4000), 'the response reaches ALSA before the call');

        phone(call = 'INCOMING');
        const sentBeforeCut = ui.sent.filter(isPcm).length;
        assert.equal(policy.snapshot().output, false);
        assert.equal(ui.events.at(-1), 'session closed');
        await waitFor(async () => !(await fs.stat(microphone).catch(error => {
            if (error.code !== 'ENOENT') throw error;
            return null;
        })), 'the capture process closes its simulated microphone');
        await delay(120);
        assert.equal(captures.length, 2, 'the call keeps ALSA closed while radio keeps sending');
        assert.equal(ui.sent.filter(isPcm).length, sentBeforeCut);

        radioBlock = pcm(-5000);
        phone(call = 'DISCONNECTED');
        await waitFor(async () => hasSamples(await recorded(2), value => value < -5000 && value > -8000),
            'new radio samples reach ALSA after hanging up');
        assert(!hasSamples(await recorded(1), value => value > 10000), 'the interrupted answer never reaches its marked tail');
        assert(!hasSamples(await recorded(2), value => value < -12000 || value > 1000), 'the radio resumes without the muted media or voice');
        assert.equal(ui.sent.filter(isPcm).length, sentBeforeCut);
        assert.deepEqual(ui.events, ['connected', 'session closed']);
    });

test('live media survives card swipes and TDT resumes after a telephone overlay', async (t) => {
    const createSession = require('../../native/javi-carlab/drivehub-session');
    const { Recorder } = require('../../native/javi-carlab/vendor/kit_record');
    const { cards, viewport } = require('../../native/javi-carlab/drivehub-state');
    const { playerLayout } = require('../../native/javi-carlab/radio-ui');
    t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: 1000 });
    const gpu = new EventEmitter();
    Object.assign(gpu, { place() {}, claim() {}, show() {}, close() {}, frame() {} });
    let radioStarts = 0, radioStops = 0, radioRunning = false, tvStarts = 0, tvStops = 0, tvRunning = false;
    let pictureDraws = 0;
    const source = { id: 21 };
    const video = Recorder.prototype.video;
    t.mock.method(Recorder.prototype, 'video', function (id, ...args) {
        if (id === source.id) pictureDraws++;
        return video.call(this, id, ...args);
    });
    const audioPolicy = createAudioPolicy(() => {});
    const fixture = { news: [], tdtChannels: [{ id: 'tv', name: 'TV de prueba', sources: ['https://tv.invalid/live'] }] };
    const session = createSession(gpu, { area: () => ({ scale: 1 }), fixture, audioPolicy,
        autoStartRadio: true,
        radioCatalog: () => [{ id: 'one', name: 'Radio de prueba', groups: [] }],
        radioPlayer: {
            play(station, change) { radioStarts++; radioRunning = true; change('playing'); },
            stop() { if (radioRunning) radioStops++; radioRunning = false; }
        },
        tdtPlayer: {
            ready() {},
            start(sources, change) { tvStarts++; tvRunning = true; change('playing'); },
            stop() { if (tvRunning) tvStops++; tvRunning = false; },
            frame: () => tvRunning ? source : undefined
        }
    });
    t.after(() => session.close());
    gpu.emit('ready', {}, { touch: true });
    session.show(true);
    gpu.emit('state', { onScreen: true });
    await new Promise(resolve => setImmediate(resolve));
    const tick = () => t.mock.timers.tick(400);
    const swipe = direction => {
        const first = viewport.x + (direction > 0 ? 640 : 200);
        const last = viewport.x + (direction > 0 ? 200 : 640);
        gpu.emit('touch', 'down', first, 220);
        gpu.emit('touch', 'move', last, 220);
        gpu.emit('touch', 'up', last, 220);
        tick();
    };
    tick();
    assert.equal(radioStarts, 1);
    swipe(1);
    swipe(1);
    swipe(1);
    assert.equal(audioPolicy.snapshot().programme, 'radio');
    assert.equal(radioStops, 0, 'browsing TDT keeps radio');

    const tuneTdt = async () => {
        for (const press of [0, 1, 0]) session.controller({ knob: 20, press, tilt: 0 });
        await new Promise(resolve => setImmediate(resolve));
        tick();
    };
    await tuneTdt();
    assert.equal(audioPolicy.snapshot().programme, 'tv');
    assert.equal(tvStarts, 1);
    assert.equal(radioStops, 1);

    swipe(-1);
    assert.equal(audioPolicy.snapshot().programme, 'tv');
    assert.equal(tvStops, 0, 'leaving the TV card keeps its player');
    const framesInNews = pictureDraws;
    swipe(1);
    assert(pictureDraws > framesInNews, 'returning draws the same video source');
    assert.equal(tvStarts, 1, 'there is no retune on return');

    session.audioInterruptions({ call: true, navigation: false });
    assert.equal(audioPolicy.snapshot().output, false);
    assert.equal(tvStops, 0, 'a call with the layer visible keeps video');
    session.show(false, false, true);
    assert.equal(tvStops, 1, 'the hidden layer releases its decoder');
    tick();
    assert.equal(tvStarts, 1);
    session.show(true);
    tick();
    assert.equal(tvStarts, 1, 'show alone cannot restore video');
    gpu.emit('state', { onScreen: true });
    tick();
    assert.equal(tvStarts, 1, 'the decoder stays closed while the call is active');
    session.audioInterruptions({ call: false, navigation: false });
    tick();
    await new Promise(resolve => setImmediate(resolve));
    tick();
    assert.equal(tvStarts, 2, 'the same channel resumes after the confirmed hangup');
    assert.equal(audioPolicy.snapshot().programme, 'tv');
    assert.equal(audioPolicy.snapshot().media, 1);

    gpu.emit('state', { onScreen: false, covered: true });
    assert.equal(tvStops, 2, 'the renderer can hide the layer before the OAP reports a call');
    gpu.emit('state', { onScreen: true, covered: false });
    session.show(true);
    tick();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(tvStarts, 2, 'a brief cover without a call leaves the TDT player closed');
    await tuneTdt();

    gpu.emit('state', { onScreen: false, covered: true });
    assert.equal(tvStops, 3);
    session.show(false, false, true, true);
    session.audioInterruptions({ call: true, navigation: false });
    session.audioInterruptions({ call: false, navigation: false });
    gpu.emit('state', { onScreen: true, covered: false });
    session.show(true);
    gpu.emit('state', { onScreen: true, covered: false });
    tick();
    await new Promise(resolve => setImmediate(resolve));
    tick();
    assert.equal(tvStarts, 4, 'TDT resumes even when the telephone context arrives after the renderer cover');

    gpu.emit('state', { onScreen: false, covered: true });
    assert.equal(tvStops, 4);
    session.audioInterruptions({ call: true, navigation: false });
    session.audioInterruptions({ call: false, navigation: false });
    gpu.emit('state', { onScreen: true, covered: false });
    session.show(true);
    tick();
    await new Promise(resolve => setImmediate(resolve));
    tick();
    assert.equal(tvStarts, 5, 'the OAP can confirm a call before the launcher loses its context');

    session.show(false, false, true);
    assert.equal(tvStops, 5);
    session.show(false);
    session.show(true);
    gpu.emit('state', { onScreen: true });
    tick();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(tvStarts, 5, 'leaving the launcher from the call cancels the retune');
    await tuneTdt();
    assert.equal(tvStarts, 6);

    swipe(-1);
    swipe(-1);
    const logo = playerLayout(cards[1].w, viewport.h).logo;
    const x = viewport.x + logo.x + logo.w / 2, y = viewport.y + logo.y + logo.h / 2;
    gpu.emit('touch', 'down', x, y);
    gpu.emit('touch', 'up', x, y);
    tick();
    assert.equal(audioPolicy.snapshot().programme, 'radio');
    assert.equal(radioStarts, 2);
    assert.equal(tvStops, 6);
    session.show(false);
    assert.equal(radioStops, 2, 'leaving the launcher releases audio');
});

test('iDrive radio selection starts Radio IP only on the confirmed launcher layer', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: 1000 });
    const createSession = require('../../native/javi-carlab/drivehub-session');
    const { layout } = require('../../native/javi-carlab/aa-view');
    const gpu = Object.assign(new EventEmitter(), { place() {}, claim() {}, frame() {}, show() {}, close() {} });
    const stations = [], projection = [];
    const policy = createAudioPolicy(() => {});
    const session = createSession(gpu, { fixture: { news: [] }, area: () => ({ scale: 1 }),
        audioPolicy: policy,
        aa: {
            ready() {}, frame() {}, status: () => ({ state: 'waiting-connection' }),
            setVisible(value) { projection.push(value); }, close() {}
        },
        radioCatalog: () => [{ id: 'saved', name: 'Radio de prueba', groups: [] }],
        radioPlayer: { play(station, update) { stations.push(station.id); update('playing'); }, stop() {} }
    });
    t.after(() => session.close());
    const source = (builtinRadio, builtinRadioAt = Date.now()) => session.audioInterruptions({
        call: false, navigation: false, projectionMedia: true, builtinRadio, builtinRadioAt
    });
    const tap = box => {
        for (const phase of ['down', 'up']) gpu.emit('touch', phase, box.x + box.w / 2, box.y + box.h / 2);
    };
    gpu.emit('ready', {}, { touch: true, video: true });
    session.show(true);
    await new Promise(resolve => setImmediate(resolve));
    source(false);
    source(true);
    gpu.emit('state', { onScreen: true });
    t.mock.timers.tick(100);
    assert.deepEqual(projection, [true]);
    assert.equal(policy.snapshot().output, false, 'the active native media route owns the audio in Android Auto');
    source(true);
    assert.deepEqual(stations, [], 'a source selected before the layer was confirmed stays native');

    source(false);
    source(true, Date.now() - 1500);
    assert.deepEqual(stations, [], 'a late source observation must not reclaim the sound');
    source(false);
    source(true);
    session.confirmNativeRadio(Date.now() - 1);
    assert.deepEqual(projection, [true], 'an older Hmi8 read does not claim the source');
    session.confirmNativeRadio(Date.now());
    assert.deepEqual(projection, [true, false]);
    assert.equal(policy.snapshot().media, 1, 'the tuner selection retakes audio even while the old media route is still reported');
    source(true);
    assert.deepEqual(stations, ['saved'], 'a new tuner selection retakes audio once');

    source(false);
    source(true);
    session.show(false);
    session.confirmNativeRadio(Date.now());
    assert.deepEqual(stations, ['saved'], 'leaving before the context reply cancels the retune');
    source(false);
    source(true);
    session.confirmNativeRadio(Date.now());
    assert.deepEqual(stations, ['saved'], 'choosing radio in the native UI never starts Radio IP');

    session.show(true);
    gpu.emit('state', { onScreen: true });
    t.mock.timers.tick(100);
    tap(layout.settings);
    tap(layout.aa);
    tap(layout.settings);
    tap(layout.radio);
    assert.equal(projection.at(-1), false);
    assert.deepEqual(stations, ['saved', 'saved', 'saved']);
});

test('Android Auto suspends queued radar and yields the media focus only while projection audio is active', async t => {
    const { layout } = require('../../native/javi-carlab/aa-view');
    const ui = await launcherAudio(t);
    ui.confirm();
    ui.session.audioInterruptions({ navigation: false, projectionSpeech: false });
    assert.equal(ui.policy.snapshot().radar, true);
    const tap = box => {
        for (const phase of ['down', 'up']) ui.gpu.emit('touch', phase, box.x + box.w / 2, box.y + box.h / 2);
    };
    tap(layout.settings);
    tap(layout.aa);
    assert.equal(ui.policy.snapshot().radar, false);
    assert.equal(ui.policy.snapshot().media, 1);
    ui.session.audioInterruptions({ navigation: false, projectionSpeech: false, projectionMedia: true });
    assert.equal(ui.policy.snapshot().output, false, 'Android Auto media takes priority over Radio IP and TDT');
    ui.session.audioInterruptions({ navigation: false, projectionSpeech: false });
    assert.equal(ui.policy.snapshot().output, false, 'a lost observation does not reclaim the audio');
    ui.session.audioInterruptions({ navigation: false, projectionSpeech: false, projectionMedia: false });
    assert.equal(ui.policy.snapshot().media, 1, 'direct media resumes when BMW confirms the end of projected audio');
    ui.session.audioInterruptions({ navigation: false, projectionSpeech: false, projectionMedia: true });
    tap(layout.settings);
    tap(layout.radio);
    assert.equal(ui.policy.snapshot().media, 1, 'an explicit return to Radio IP leaves the projection');
    assert.equal(ui.policy.snapshot().radar, true);
});

test('the map microphone waits for the renderer to confirm the visible layer', async t => {
    const ui = await launcherAudio(t);
    ui.tapMicrophone();
    assert.deepEqual(ui.events, []);
    ui.confirm();
    ui.tapMicrophone();
    assert.deepEqual(ui.events, ['microphone opened', 'connected']);
});

test('launcher visibility, native calls and navigation govern audio and the microphone', async t => {
    const ui = await launcherAudio(t);
    ui.confirm();
    assert.equal(ui.policy.snapshot().media, 1);
    ui.tapMicrophone(); ui.providerReady();
    assert.equal(ui.policy.snapshot().media, 0);
    assert.deepEqual(ui.events.slice(-2), ['microphone opened', 'connected']);

    ui.session.audioInterruptions({ call: true, navigation: false, projectionSpeech: false });
    assert.equal(ui.policy.snapshot().output, false);
    assert.deepEqual(ui.events.slice(-2), ['session closed', 'microphone closed']);
    ui.session.audioInterruptions({ call: false, navigation: true, projectionSpeech: false });
    assert.equal(ui.policy.snapshot().media, 0.25);
    assert.equal(ui.policy.snapshot().radar, false);
    ui.session.audioInterruptions({ call: false, navigation: false, projectionSpeech: false });
    ui.tapMicrophone(); ui.providerReady();

    ui.gpu.emit('closed');
    assert.equal(ui.policy.snapshot().output, false, 'CLOSED silences the output before querying the layer again');
    assert.deepEqual(ui.events.slice(-2), ['session closed', 'microphone closed']);
    ui.confirm();
    assert.equal(ui.policy.snapshot().media, 1);
    assert.deepEqual(ui.events.slice(-1), ['microphone closed']);
});

test('a confirmed native call keeps media and the microphone muted through lost status', async t => {
    const ui = await launcherAudio(t);
    ui.confirm();
    ui.tapMicrophone();
    ui.providerReady();
    ui.session.audioInterruptions({ call: true, navigation: false, projectionSpeech: false });
    assert.deepEqual(ui.events.slice(-2), ['session closed', 'microphone closed']);

    t.mock.timers.tick(2800);
    assert.equal(ui.policy.snapshot().output, false, 'an expired status cannot end a confirmed call');
    ui.session.audioInterruptions({ call: null, navigation: false, projectionSpeech: false });
    assert.equal(ui.policy.snapshot().media, 0);
    ui.session.audioInterruptions(null);
    assert.equal(ui.policy.snapshot().radar, false);
    ui.tapMicrophone();
    assert.equal(ui.events.filter(event => event === 'connected').length, 1);

    ui.session.audioInterruptions({ call: false, navigation: false, projectionSpeech: false });
    assert.equal(ui.policy.snapshot().media, 1);
    assert.equal(ui.policy.snapshot().radar, true);
    ui.tapMicrophone();
    ui.providerReady();
    assert.equal(ui.events.filter(event => event === 'microphone opened').length, 2);
});

test('BMW and Android Auto keep media attenuated until both active speech routes end', async t => {
    const ui = await launcherAudio(t);
    ui.confirm();
    ui.tapMicrophone();
    ui.providerReady();
    ui.session.audioInterruptions({ call: false, navigation: true, projectionSpeech: true });
    assert.equal(ui.policy.snapshot().media, 0.25);
    assert.deepEqual(ui.events.slice(-2), ['session closed', 'microphone closed']);

    t.mock.timers.tick(2800);
    assert.equal(ui.policy.snapshot().media, 0.25, 'a stale report cannot end an active speech route');
    ui.session.audioInterruptions(null);
    assert.equal(ui.policy.snapshot().radar, false);
    ui.session.audioInterruptions({ call: false, navigation: false, projectionSpeech: null });
    assert.equal(ui.policy.snapshot().media, 0.25, 'BMW ending does not end the Android Auto route');
    ui.tapMicrophone();
    assert.equal(ui.events.filter(event => event === 'connected').length, 1);

    ui.session.audioInterruptions({ call: false, navigation: null, projectionSpeech: false });
    assert.equal(ui.policy.snapshot().media, 1);
    ui.tapMicrophone();
    ui.providerReady();
    assert.equal(ui.events.filter(event => event === 'microphone opened').length, 2);
});

test('native navigation interrupts an active assistant microphone and prevents another capture', async t => {
    const { createAssistant } = require('../../native/javi-carlab/assistant');
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'audio-assistant-'));
    let event, started = 0, closed = 0;
    const assistant = createAssistant({
        assistantDirectory: folder,
        assistantAudio: { capture: {}, playback: {} },
        assistantConnect(credentials, emit) {
            event = emit;
            return { close() {}, send() {} };
        },
        assistantAudioFactory(options, emit) {
            return { listen() { started++; emit({ type: 'capture-ready' }); }, close() { closed++; } };
        }
    }, () => {}, () => {});
    t.after(async () => { assistant.close(); await fs.rm(folder, { recursive: true, force: true }); });
    await assistant.ready;
    assistant.setVisible(true);
    await assistant.configure({ provider: 'openai', key: 'local_fixture_provider_key' });
    assert(assistant.toggleVoice());
    event({ type: 'ready' });
    assert.equal(started, 1);
    assistant.setAudioBlocked(true);
    assert.equal(closed, 1);
    assert.equal(assistant.toggleVoice(), false);
    assert.equal(started, 1);
    assistant.setAudioBlocked(false);
    assert(assistant.toggleVoice());
    event({ type: 'ready' });
    assert.equal(started, 2);
});

test('a stalled telephone read retires its proxy and a fresh observer can report hangup', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now: 10000 });
    const settle = () => new Promise(resolve => setImmediate(resolve));
    const messages = [], subscriptions = [], unsubscribed = [], disposed = [];
    let proxies = 0, reads = 0, lateRead;
    const observer = observeInterruptions({ async buildAndInitTypedProxy(name) {
        if (!name.endsWith('.ConnectivityAggregator')) throw new Error('test no navigation source');
        const id = ++proxies;
        return {
            aggregatedCallState: {
                getValue() {
                    if (id > 1) return 'DISCONNECTED';
                    if (++reads === 1) return 'ACTIVE';
                    return new Promise(resolve => { lateRead = resolve; });
                },
                subscribe(handler) { subscriptions.push(handler); return id; },
                unsubscribe(handle) {
                    unsubscribed.push(handle);
                    if (handle === 1) return new Promise(() => {});
                }
            },
            shutdown() { disposed.push(id); }
        };
    } }, report => messages.push(report));
    t.after(() => observer.close());
    await settle();
    assert.equal(messages.at(-1).call, true);

    t.mock.timers.tick(1000);
    await settle();
    assert.equal(typeof lateRead, 'function');
    t.mock.timers.tick(3000);
    await settle();
    assert.equal(reads, 2, 'keep only one in-flight request per proxy');
    assert.deepEqual(unsubscribed, [1]);
    assert.deepEqual(disposed, [1]);

    t.mock.timers.tick(2000);
    await settle();
    assert.equal(proxies, 2);
    assert.equal(messages.at(-1).call, false);
    const count = messages.length;
    lateRead('ACTIVE');
    subscriptions[0]('ACTIVE');
    await settle();
    assert.equal(messages.length, count, 'a retired proxy cannot reintroduce the old call');
    await observer.close();
    t.mock.timers.tick(5000);
    assert.equal(proxies, 2);
    assert.deepEqual(disposed, [1, 2]);
});

test('closing the interruption observer does not wait for a stalled unsubscribe', async t => {
    const reports = [], unsubscribed = [], disposed = [];
    let subscribed, finishUnsubscribe, closing;
    const observer = observeInterruptions({ async buildAndInitTypedProxy(name) {
        if (!name.endsWith('.ConnectivityAggregator')) throw new Error('test no navigation source');
        return {
            aggregatedCallState: {
                async getValue() { return 'ACTIVE'; },
                subscribe(handler) { subscribed = handler; return 7; },
                unsubscribe(id) {
                    unsubscribed.push(id);
                    return new Promise(resolve => { finishUnsubscribe = resolve; });
                }
            },
            shutdown() { disposed.push('telephone'); }
        };
    } }, report => reports.push(report));
    t.after(async () => {
        if (finishUnsubscribe) finishUnsubscribe();
        await (closing || observer.close());
    });
    const settle = () => new Promise(resolve => setImmediate(resolve));
    await settle();
    assert.equal(reports.at(-1).call, true);

    let released = false;
    closing = observer.close().then(() => { released = true; });
    await settle();
    assert.deepEqual(unsubscribed, [7]);
    assert.deepEqual(disposed.slice(), ['telephone'], 'proxy shutdown can cancel the stalled subscription request');
    assert(released, 'the transport can start the replacement observer');
    const count = reports.length;
    subscribed('DISCONNECTED');
    assert.equal(reports.length, count, 'a retired subscription cannot clear the last call state');
});

test('a retired navigation source query cannot issue a late connections query', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now: 10000 });
    const settle = () => new Promise(resolve => setImmediate(resolve));
    const queried = [], reports = [];
    const sources = id => ({ amError: 0, listMainSources: [{ sourceID: id, name: 'SpeechNavigationTTSSource' }] });
    let generation = 0, oldDiscovery;
    const observer = observeInterruptions({ async buildAndInitTypedProxy(name) {
        if (!name.endsWith('.CommandControl')) throw new Error('test no telephone source');
        const id = ++generation;
        return {
            getListMainSources() {
                if (id === 1) return new Promise(resolve => { oldDiscovery = resolve; });
                return Promise.resolve(sources(112));
            },
            async getListMainConnections() {
                queried.push(id);
                return { amError: 0, listConnections: [{ sourceID: 112, connectionState: 2 }] };
            },
            shutdown() {}
        };
    } }, report => reports.push(report));
    t.after(() => observer.close());
    await settle();
    t.mock.timers.tick(3000);
    await settle();
    t.mock.timers.tick(2000);
    await settle();
    assert.equal(generation, 2);
    assert.equal(reports.at(-1).navigation, true);

    oldDiscovery(sources(111));
    await settle();
    assert.deepEqual(queried, [2]);
    t.mock.timers.tick(350);
    await settle();
    assert.equal(reports.at(-1).navigation, true, 'the source identifiers belong to the replacement proxy');
});

test('a late native reporter retries availability and stop cancels the subscription retry', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now: 10000 });
    let calls = 0;
    const valid = { async getValue() { return 0; }, async subscribe() { return 1; }, async unsubscribe() {} };
    const observer = observeInterruptions({ async buildAndInitTypedProxy(name) {
        if (!name.endsWith('.ConnectivityAggregator')) throw new Error('test no navigation source');
        if (++calls === 1) throw new Error('temporarily unavailable');
        return { aggregatedCallState: valid, shutdown() {} };
    } }, () => {});
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(calls, 1);
    t.mock.timers.tick(2000);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(calls, 2);
    await observer.close();
    t.mock.timers.tick(5000);
    assert.equal(calls, 2);
});
