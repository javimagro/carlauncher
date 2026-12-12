'use strict';
const { createFocus } = require('./tdt-audio-focus');
const createOutlet = require('./audio-outlet');

// Audio failure never pauses FFmpeg's PCM pipe or restarts its video decoder.
function playAudio(pcm, changed, queue, audio, spawn, log, clock, previousFocus) {
    const stats = { receivedBytes: 0, submittedBytes: 0, droppedBytes: 0,
        notReadyBytes: 0, blockedBytes: 0, backpressure: 0, failures: 0, fifoRetirements: 0,
        lastDeviceFrames: null, lastDeviceDelayFrames: null, generation: 0, lastFailure: null,
        alsa: null, focus: audio.bmwFocus ? 'waiting' : 'unused' };
    let sink, ready = false, blocked = false, stopped = false, flushing = false;
    let timer, stalled, retry, draining;
    let failures = 0, readySince;
    const liveMix = audio.mix && ['radio', 'tv'].includes(audio.mix.source);
    const now = clock || Date.now;
    let sentFrames = 0, mediaOrigin, deviceReport;
    let tail = Buffer.alloc(0);
    // At 48 kHz stereo S16LE this holds at most 100 ms while the pipe drains.
    // Never splice later PCM onto a gap: overflow retires this sink generation.
    const pending = [];
    const pendingLimit = 19200;
    let pendingBytes = 0;
    function discardPending() {
        stats.droppedBytes += pendingBytes; stats.blockedBytes += pendingBytes;
        pending.length = 0; pendingBytes = 0;
    }
    const retryMs = audio.retryMs || 2000;
    const maxRetries = audio.maxRetries === undefined ? 3 : audio.maxRetries;
    let focus, focusReady = !audio.bmwFocus, focusPending = false, focusFailed = false;

    function release() {
        clearTimeout(timer);
        clearTimeout(stalled);
        draining = undefined;
        discardPending();
        timer = stalled = undefined;
        const old = sink;
        sink = null;
        ready = blocked = false;
        sentFrames = 0; mediaOrigin = deviceReport = undefined;
        if (old) {
            old.kill();
            const force = setTimeout(() => { if (old.exitCode === null) old.kill('SIGKILL'); }, 500);
            force.unref();
        }
    }
    function flush() {
        if (!sink || stopped || flushing) return;
        flushing = true;
        sink.once('close', () => { flushing = false; });
        release();
    }
    function fail(peer, reason, detail, lostSocket) {
        if (stopped || sink !== peer) return;
        const reconnect = liveMix && lostSocket && !draining;
        if (reconnect && readySince !== undefined && now() - readySince >= 5000) failures = 0;
        readySince = undefined;
        const canRetry = failures++ < (reconnect ? 3 : maxRetries);
        stats.failures++;
        stats.lastFailure = detail || reason;
        release();
        if (!reconnect || !canRetry) {
            log.warn('TDTWorld: salida de audio: ' + reason + (detail ? ' (' + detail + ')' : ''));
            changed('audio-' + reason, detail);
        }
        if (canRetry && !stopped) {
            retry = setTimeout(() => { retry = null; open(); }, (reconnect ? 250 : retryMs) * failures);
        } else if (focus) { focusFailed = true; focusReady = false; stats.focus = 'released'; focus.close(); }
    }
    function open() {
        if (stopped || sink || flushing) return;
        if (!focusReady) {
            if (focusPending || focusFailed) return;
            focusPending = true;
            changed('audio-focus-wait');
            const lost = (reason) => {
                if (stopped) return;
                focusFailed = true; focusReady = false;
                stats.focus = ['lost', 'read', 'busy', 'lease'].includes(reason) ? reason : 'error';
                clearTimeout(retry); retry = null; release();
                if (focus) focus.close();
                changed(reason === 'lost' ? 'audio-focus-lost' : reason === 'read' ? 'audio-focus-read' : 'audio-focus-error', reason);
            };
            const acquire = () => {
                if (stopped) return;
                focus = (audio.createFocus || createFocus)(lost);
                return focus.start();
            };
            const acquired = previousFocus ? previousFocus.then(acquire) : acquire();
            acquired.then(() => {
                focusPending = false;
                if (stopped || focusFailed) { if (focus) focus.close(); return; }
                stats.focus = 'held'; focusReady = true; open();
            }, err => { focusPending = false; lost(err && err.message); });
            return;
        }
        let peer;
        const options = { stdio: ['pipe', audio.handshake ? 'pipe' : 'ignore', 'pipe'] };
        if (clock && queue && audio.handshake)
            options.env = Object.assign({}, process.env, { BMWLAUNCHER_TDT_PCM_CLOCK: '1', BMWLAUNCHER_TDT_PCM_DIAG: '1' });
        stats.generation++;
        stats.alsa = null; stats.lastDeviceFrames = stats.lastDeviceDelayFrames = null;
        try { peer = audio.mix ? createOutlet(audio.mix) : spawn(audio.command, audio.args, options); }
        catch (_) { fail(sink, 'unavailable'); return; }
        sink = peer;
        changed('audio-connecting');
        if (stopped || sink !== peer) return;
        let diagnostic = '', stderr = '', reply = '';
        const failure = (reason, lostSocket) => fail(peer, reason, diagnostic, lostSocket);
        peer.on('error', () => failure('unavailable', true));
        peer.on('close', (code) => {
            if (sink === peer && draining && code === 0 && !audio.mix) {
                const done = draining;
                sink = null;
                release();
                done();
            } else failure({ 3: 'alsa', 4: 'open', 5: 'format', 7: 'write', 8: 'stall' }[code] || 'unavailable', true);
        });
        peer.stderr.on('data', (chunk) => {
            stderr = (stderr + String(chunk)).slice(-512);
            const found = /(?:^|\n)tdt-pcm: ((?:open|format|write|recover|stall|state|nonblock)=-?\d{1,6})\r?\n/g;
            let match;
            while ((match = found.exec(stderr))) diagnostic = match[1];
        });
        peer.stdin.on('error', () => {
            if (sink !== peer) return;
            blocked = true;
            if (!stalled) stalled = setTimeout(() => failure('pipe'), 2500);
        });
        peer.stdin.on('drain', () => {
            if (sink !== peer) return;
            blocked = false;
            clearTimeout(stalled);
            stalled = undefined;
            while (sink === peer && !blocked && pending.length) {
                const bytes = pending.shift(); pendingBytes -= bytes.length;
                submit(peer, bytes);
            }
            if (sink === peer && draining && !pending.length) peer.stdin.end();
        });
        if (!audio.handshake) { ready = true; changed('audio-ready'); return; }
        peer.stdout.on('data', (chunk) => {
            if (sink !== peer) return;
            const lines = (reply + String(chunk)).split('\n');
            reply = lines.pop().slice(-96);
            for (const line of lines) {
                if (sink !== peer) break;
                if (!ready && line === 'ready') {
                    clearTimeout(timer);
                    ready = true;
                    readySince = now();
                    changed('audio-ready');
                } else if (audio.mix && line === 'failed') {
                    failure('unavailable');
                } else if (audio.mix && line === 'focus-lost') {
                    failure('focus-lost');
                } else if (audio.mix && draining && (line === 'drained' || line === 'unconfirmed' && audio.mix.source === 'assistant')) {
                    const done = draining;
                    release();
                    done(line === 'drained');
                } else if (audio.mix && line === 'reset') {
                    deviceReport = undefined;
                    stats.lastDeviceFrames = stats.lastDeviceDelayFrames = null;
                } else if (clock && line.indexOf('alsa ') === 0) {
                    const sample = /^alsa (\d{1,15}) (\d{1,15}) (\d{1,15}) (-1|[0-8]) (-1|\d{1,15})$/.exec(line);
                    if (sample) stats.alsa = { frames: Number(sample[1]), eagain: Number(sample[2]),
                        recoveries: Number(sample[3]), state: Number(sample[4]), nativeMs: Number(sample[5]), monoMs: Math.round(clock()) };
                } else if (clock && mediaOrigin !== undefined) {
                    const match = /^pcm (\d{1,15}) (\d{1,5})$/.exec(line);
                    if (!match) continue;
                    const accepted = Number(match[1]), delay = Number(match[2]);
                    if (accepted > sentFrames || delay > accepted || delay > 48000 ||
                        (deviceReport && accepted <= deviceReport.accepted)) continue;
                    deviceReport = { accepted, delay, wall: clock(), time: mediaOrigin + (accepted - delay) / 48 };
                    stats.lastDeviceFrames = accepted; stats.lastDeviceDelayFrames = delay;
                }
            }
        });
        timer = setTimeout(() => failure('timeout'), 4000);
    }
    function submit(peer, bytes, mediaEnd) {
        try {
            const accepted = peer.stdin.write(bytes);
            sentFrames += bytes.length / 4;
            if (mediaEnd !== undefined) mediaOrigin = mediaEnd - sentFrames / 48;
            stats.submittedBytes += bytes.length; // Pipe submission, not audible playback.
            if (!accepted) {
                stats.backpressure++; blocked = true;
                stalled = setTimeout(() => fail(peer, 'pipe'), 2500);
            }
        } catch (error) {
            stats.droppedBytes += bytes.length; stats.blockedBytes += bytes.length;
            fail(peer, 'pipe', undefined, error && error.message === 'OUTPUT_CLOSED');
        }
    }
    function write(bytes, mediaEnd) {
        if (stopped || !ready) {
            stats.droppedBytes += bytes.length; stats.notReadyBytes += bytes.length;
            return;
        }
        if (blocked) {
            if (pendingBytes + bytes.length <= pendingLimit) {
                pending.push(Buffer.from(bytes)); pendingBytes += bytes.length;
            } else {
                stats.droppedBytes += bytes.length; stats.blockedBytes += bytes.length;
                fail(sink, 'pipe');
            }
            return;
        }
        submit(sink, bytes, mediaEnd);
    }
    pcm.on('data', (bytes) => {
        if (stopped) return;
        stats.receivedBytes += bytes.length;
        if (queue) queue.push(bytes);
        if (!sink && !retry && failures === 0) open();
        if (queue) return;
        const buffer = tail.length ? Buffer.concat([tail, bytes]) : bytes;
        const length = buffer.length - buffer.length % 4;
        tail = Buffer.from(buffer.slice(length));
        if (length) write(buffer.slice(0, length));
    });
    pcm.on('error', () => { if (sink) fail(sink, 'unavailable'); });
    return {
        write,
        flush,
        isReady: () => ready,
        canWrite: () => !blocked && !stopped,
        deviceClock: () => deviceReport,
        retireBlocked() { if (blocked && sink) { stats.fifoRetirements++; fail(sink, 'pipe'); } },
        drain(done) {
            if (!sink || !ready) { done(); return; }
            const peer = sink;
            draining = done;
            timer = setTimeout(() => fail(peer, 'stall'), 4000);
            if (!pending.length) peer.stdin.end();
        },
        stats: () => Object.assign({}, stats, { ready, blocked, pendingBytes }),
        close() { stopped = true; clearTimeout(retry); release(); return focus ? focus.close() : previousFocus; }
    };
}

module.exports = playAudio;
