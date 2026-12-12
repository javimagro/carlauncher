'use strict';

const fs = require('fs');
const net = require('net');
const path = require('path');
const { EventEmitter } = require('events');
const { spawn } = require('child_process');
const playAudio = require('./tdt-audio');
const { sources } = require('./audio-policy');
const { createMix, block } = require('./audio-mix');
const recoveryBackoff = [1000, 2500, 5000];
const temporaryOutputErrors = new Set(['audio-unavailable', 'audio-pipe', 'audio-stall', 'audio-write', 'audio-timeout']);
const cueSources = ['assistant', 'radar'];
const isCue = name => cueSources.includes(name);
const clockSources = ['tv', 'assistant'];
const silentBlock = Buffer.alloc(block);
const cueDrainTimeout = 1200;
const deviceRateWindow = 4000;

function startPlaybackClock(pump, clock, schedule = setTimeout, cancel = clearTimeout) {
    const interval = block / 192;
    let due = clock() + interval;
    let timer = schedule(tick, interval);
    function tick() {
        const now = clock();
        // Keep the cadence through timer jitter. After a long stall, allow one
        // immediate refill and resume the normal rate.
        due = Math.max(due + interval, now);
        timer = schedule(tick, Math.max(1, Math.ceil(due - now)));
        pump();
    }
    return () => cancel(timer);
}

function monotonicMs() {
    const value = process.hrtime();
    return value[0] * 1000 + value[1] / 1e6;
}

function serve(socketPath, config, launch = spawn, report = () => {}, record, clock = monotonicMs) {
    const peers = new Map(), sockets = new Set(), mix = createMix();
    let clockInput;
    let policy = { output: false, media: 0, assistant: false, radar: false };
    let sink, previous, device, deviceClosed, idle = 0, failed = false, closed = false, stopClock;
    let recoveryAttempts = 0, retryAt = 0, readyAt, failedAt = 0, lastReportAt = -Infinity;
    let frames = 0, playbackRanges = [], lastCue;
    let rateSample;
    let generation = 0, lastSampleAt = -Infinity, ticks = 0, blockedTicks = 0, paddedFrames = 0;
    const received = { radio: 0, tv: 0 };
    function sample() {
        const now = clock();
        ticks++;
        if (sink && sink.isReady() && !sink.canWrite()) blockedTicks++;
        if (now - lastSampleAt < 1000) return;
        lastSampleAt = now;
        const programme = policy.programme || null, stats = sink && sink.stats();
        record({ at: Date.now(), monoMs: Math.round(now), attempts: generation, programme,
            output: policy.output, navigation: !!policy.navigation, ticks, blockedTicks, paddedFrames,
            mixedFrames: frames, producerFrames: programme ? received[programme] : null,
            mixerQueuedBytes: programme ? mix.size(programme) : 0,
            mixerOverflowFrames: programme ? mix.overflowFrames(programme) : null,
            audio: stats ? Object.assign(stats, { generation }) : null });
    }
    function resetClock() {
        playbackRanges = [];
        rateSample = undefined;
        for (const name of cueSources) {
            const cue = peers.get(name);
            if (!cue || !cue.deviceEnd) continue;
            cue.deviceEnd = 0;
            if (!cue.confirmed) cue.incomplete = true;
        }
        const tv = peers.get('tv');
        if (tv) {
            tv.played = tv.reported = 0;
            if (!tv.socket.bufferSize) tv.socket.write('reset\n');
        }
    }
    function updateProgress(range, played) {
        const peer = range.peer;
        peer.played = Math.max(peer.played, range.origin + Math.min(range.end, played) - range.start);
    }
    function playbackClock(device) {
        if (!device || device.lastDeviceFrames === null) return;
        const played = device.lastDeviceFrames - device.lastDeviceDelayFrames;
        for (const name of cueSources) {
            const cue = peers.get(name);
            if (cue && cue.deviceEnd && played >= cue.deviceEnd) cue.confirmed = true;
        }
        while (playbackRanges.length && playbackRanges[0].end <= played) updateProgress(playbackRanges.shift(), played);
        const range = playbackRanges[0];
        if (range && played > range.start) updateProgress(range, played);
        for (const name of clockSources) {
            const peer = peers.get(name);
            if (!peer || peer.done || peer.played <= peer.reported || peer.socket.bufferSize) continue;
            peer.reported = peer.played;
            peer.socket.write('pcm ' + peer.played + ' 0\n');
        }
    }
    function openDevice(command, args, options) {
        const child = launch(command, args, options);
        generation++;
        device = child;
        deviceClosed = new Promise(resolve => child.once('close', () => {
            if (device === child) device = null;
            resolve();
        }));
        return child;
    }
    function retire() {
        const old = sink;
        sink = null;
        readyAt = lastCue = undefined;
        if (old) {
            frames = 0;
            resetClock();
            const focusReleased = old.close();
            // The focus lease can end before the helper closes its PCM handle.
            const pcmReleased = device && device.exitCode === null && device.signalCode == null ? deviceClosed : undefined;
            const released = previous = Promise.all([focusReleased, pcmReleased]);
            released.then(() => { if (previous === released) previous = null; });
        }
    }
    function renewSlowDevice(stats) {
        const programme = peers.get(policy.programme);
        const sample = stats && stats.alsa;
        if (!config.bmwFocus || !programme || programme.done || programme.drain || programme.renewedDevice ||
            policy.media !== 1 || policy.navigation || cueSources.some(name => peers.has(name) && !peers.get(name).done) ||
            !sample || sample.state !== 3 || sample.nativeMs < 0 || !(stats.lastDeviceDelayFrames >= 2048) ||
            sample.frames - stats.lastDeviceFrames > 4800) {
            rateSample = undefined;
            return false;
        }
        if (!rateSample || sample.nativeMs < rateSample.nativeMs) rateSample = sample;
        const elapsed = sample.nativeMs - rateSample.nativeMs;
        if (elapsed < deviceRateWindow) return false;
        const rate = (sample.frames - rateSample.frames) * 1000 / elapsed;
        const waits = (sample.eagain - rateSample.eagain) * 1000 / elapsed;
        rateSample = sample;
        // The slow openings in the i4 accepted about 36,000 frames/s with
        // sustained write contention. Keep the stream live during one renewal.
        if (!(rate > 0 && rate < 43000 && waits >= 20)) return false;
        programme.renewedDevice = true;
        mix.remove(policy.programme);
        retire();
        report('audio-slow-device');
        return true;
    }
    function flushOutput() {
        if (!sink || !frames) return;
        // The native helper also buffers PCM after the mix queue has emptied.
        // Reopen the device only after it closes and preserve the media lease.
        sink.flush();
        frames = 0;
        lastCue = undefined;
        resetClock();
    }
    function outputError(status, reason) {
        if (!/^audio-(focus-(lost|read|error)|alsa|open|unavailable|format|write|pipe|stall|timeout)$/.test(status)) return;
        const focusError = status.indexOf('audio-focus-') === 0;
        const recoverable = focusError ? ['lost', 'busy', 'read'].includes(reason) : temporaryOutputErrors.has(status);
        const programme = peers.get(policy.programme);
        const canRetry = recoverable && programme && !programme.done && !programme.drain &&
            recoveryAttempts < recoveryBackoff.length;
        failed = !canRetry;
        failedAt = clock();
        if (canRetry) retryAt = failedAt + recoveryBackoff[recoveryAttempts++];
        if (failedAt - lastReportAt >= 15000) {
            lastReportAt = failedAt;
            report(status);
        }
        for (const name of sources) mix.remove(name);
        retire();
        for (const [name, peer] of peers) {
            if (peer.socket.destroyed || peer.done) continue;
            if (canRetry && !isCue(name)) continue;
            peer.done = true;
            peer.socket.end(focusError && !isCue(name) ? 'focus-lost\n' : 'failed\n');
        }
    }
    function pump() {
        if (!policy.output || failed || clock() < retryAt) return;
        const stats = sink && sink.stats();
        if (renewSlowDevice(stats)) return;
        const hasPCM = sources.some(name => mix.size(name) >= 4);
        playbackClock(stats);
        if (!hasPCM) {
            const awaitingCue = cueSources.some(name => {
                const cue = peers.get(name);
                return cue && cue.drain && !cue.done && cue.deviceEnd && !cue.confirmed && !cue.incomplete;
            });
            if (awaitingCue && sink && sink.isReady()) {
                // The native helper reports its playback position after writes.
                if (sink.canWrite()) {
                    frames += block / 4;
                    if (record) paddedFrames += block / 4;
                    sink.write(silentBlock, frames / 48);
                }
            } else if (++idle > 25) retire();
        }
        if (hasPCM) {
            idle = 0;
            if (!sink) {
                if (policy.navigation || previous) return;
                clockInput = new EventEmitter();
                sink = playAudio(clockInput, outputError, { push() {} },
                    Object.assign({}, config, { maxRetries: 0 }), openDevice, { warn() {} }, clock);
            }
            // Open and drain only through the single native PCM owner.
            if (sink && !sink.isReady()) clockInput.emit('data', Buffer.alloc(0));
            // Keep PCM in the source queues while the device pipe drains.
            if (sink && sink.isReady() && sink.canWrite()) {
                if (readyAt === undefined) readyAt = clock();
                if (recoveryAttempts && clock() - readyAt >= 5000) recoveryAttempts = 0;
                const tv = peers.get('tv');
                const frame = mix.render(clock(), tv && tv.drain);
                if (frame) {
                    const { media, mediaFrames, foreground, voiceFrames } = mix.snapshot();
                    if (record) paddedFrames += block / 4 - Math.max(mediaFrames, voiceFrames);
                    const clockSource = foreground === 'assistant' ? foreground : media === 'tv' ? media : null;
                    const clockFrames = clockSource === 'assistant' ? voiceFrames : mediaFrames;
                    const peer = peers.get(clockSource);
                    if (peer && clockFrames) {
                        const origin = peer.frames - mix.size(clockSource) / 4 - clockFrames;
                        playbackRanges.push({ peer, start: frames, end: frames + clockFrames, origin });
                        if (playbackRanges.length > 50) playbackRanges.shift();
                    }
                    const cue = peers.get(foreground);
                    if (cue) {
                        cue.deviceEnd = frames + voiceFrames;
                        cue.confirmed = false;
                    }
                    frames += block / 4;
                    sink.write(frame, frames / 48);
                    if (sink && cue) lastCue = foreground;
                }
            }
        }
        const now = clock();
        for (const [name, peer] of peers) {
            if (!peer.drain || peer.done || mix.size(name) >= 4) continue;
            const cue = isCue(name);
            if (!peer.due) peer.due = now + (cue ? cueDrainTimeout : 180);
            const delivered = cue ? peer.confirmed && !peer.incomplete : now >= peer.due;
            if (!delivered && !peer.incomplete && now < peer.due) continue;
            peer.done = true;
            if (lastCue === name) {
                if (delivered) lastCue = undefined;
                else flushOutput();
            }
            const result = delivered ? 'drained' : name === 'assistant' ? 'unconfirmed' : 'failed';
            peer.socket.end(result + '\n');
        }
    }

    const server = net.createServer({ allowHalfOpen: true }, socket => {
        if (sockets.size >= sources.length + 2) { socket.destroy(); return; }
        sockets.add(socket);
        let role, pending = Buffer.alloc(0), retiring = false;
        const peer = { socket, drain: false, due: 0, frames: 0, played: 0, reported: 0 };
        const timeout = setTimeout(() => { if (!role) socket.destroy(); }, 1200);
        socket.on('error', () => {});
        socket.once('close', () => {
            clearTimeout(timeout);
            sockets.delete(socket);
            if (peers.get(role) === peer) {
                peers.delete(role);
                mix.remove(role);
                if (lastCue === role && !peer.done) flushOutput();
            }
        });
        socket.on('end', () => { if (!peer.drain) socket.destroy(); });
        socket.on('data', bytes => {
            if (peer.done) return;
            if (retiring || (role && peers.get(role) !== peer)) { socket.destroy(); return; }
            if (!role) {
                role = sources[bytes[0]];
                if (!role) { socket.destroy(); return; }
                clearTimeout(timeout);
                const replaced = peers.get(role);
                if (replaced) {
                    mix.remove(role);
                    if (lastCue === role && !replaced.done) flushOutput();
                    replaced.socket.destroy();
                }
                peers.set(role, peer);
                if (role === policy.programme && failed) {
                    failed = false;
                    recoveryAttempts = retryAt = 0;
                }
                socket.write('ready\n');
                bytes = bytes.slice(1);
            }
            const frames = pending.length ? Buffer.concat([pending, bytes]) : bytes;
            let at = 0;
            while (frames.length - at >= 4) {
                const length = frames.readUInt32LE(at);
                if (length === 0) {
                    retiring = peer.drain = true;
                    if (frames.length - at !== 4) socket.destroy();
                    return;
                }
                if (length > 65536 || length % 4) { socket.destroy(); return; }
                if (frames.length - at - 4 < length) break;
                if (isCue(role)) {
                    const now = clock();
                    if (!policy.output || !policy[role] || (role !== 'radar' && now < retryAt) ||
                        (failed && now - failedAt < 1000)) {
                        peer.done = true;
                        socket.end('failed\n'); return;
                    }
                    // A later cue can request the now-free source even if
                    // no live programme or policy transition reset the sink.
                    failed = false;
                    // A current gong may use the pending media retry without
                    // resetting the device's recovery attempt count.
                    if (role === 'radar') retryAt = 0;
                }
                peer.frames += length / 4;
                if (record && !isCue(role)) received[role] += length / 4;
                if ((!policy.navigation || sink) && !failed && clock() >= retryAt &&
                    !mix.push(role, frames.slice(at + 4, at + 4 + length))) { socket.destroy(); return; }
                at += 4 + length;
            }
            pending = Buffer.from(frames.slice(at));
        });
    });
    function update(value) {
        const programmeChanged = policy.programme !== value.programme;
        const cutMedia = policy.media > 0 && value.media === 0;
        // A new conversation can acquire the output during a media retry.
        const wake = programmeChanged || policy.output !== value.output ||
            policy.navigation !== value.navigation || policy.assistant !== value.assistant ||
            (cutMedia && value.assistant);
        const startsNavigation = !policy.navigation && value.navigation;
        policy = value;
        mix.update(value);
        if (wake) {
            failed = false;
            recoveryAttempts = retryAt = 0;
        }
        const interruptedOpen = startsNavigation && sink && !sink.isReady();
        if (cutMedia || !policy.output || interruptedOpen) retire();
        else if (startsNavigation || (lastCue ? !policy[lastCue] : programmeChanged)) flushOutput();
        // Wait for live PCM after the locution if there was no active output.
        if (startsNavigation && !sink && policy.programme) mix.remove(policy.programme);
        for (const [name, peer] of peers) {
            const interrupted = isCue(name) ? !policy.output || !policy[name] : peer.drain && !policy.output;
            if (!peer.done && interrupted) {
                peer.done = true;
                peer.socket.end('failed\n');
            }
        }
    }
    return {
        start(ready) {
            server.listen(socketPath, () => {
                if (process.platform !== 'win32') fs.chmodSync(socketPath, 0o600);
                stopClock = startPlaybackClock(record ? () => { sample(); pump(); } : pump, clock);
                ready();
            });
        },
        onError(error) { server.on('error', error); },
        update,
        close() {
            if (closed) return previous;
            closed = true;
            if (stopClock) stopClock();
            for (const socket of sockets) socket.destroy();
            server.close();
            retire();
            return previous;
        }
    };
}

if (require.main === module) {
    const directory = process.argv[2];
    const address = path.join(directory, 'audio.sock');
    const trace = process.env.JAVI_AUDIO_MIX_TRACE === '1' ? require('./tdt-trace')
        .createTrace(path.join(path.dirname(directory), 'audio-mix.jsonl'), console, 'BMWLauncher: diagnóstico de audio') : null;
    let mixer, ending = false;
    function close() {
        if (ending) return;
        ending = true;
        Promise.resolve(mixer && mixer.close()).then(() => {
            if (process.connected) process.disconnect();
        });
    }
    process.on('message', message => {
        if (ending) return;
        if (message.config && !mixer) {
            mixer = serve(address, message.config, spawn, status => {
                if (process.connected) process.send({ status }, () => {});
            }, trace ? stats => trace(process.pid, stats) : undefined);
            mixer.onError(close);
            mixer.start(() => { if (process.connected) process.send({ path: address }, () => {}); });
        } else if (mixer && message.policy) {
            if (message.restrictions) mixer.update(message.restrictions);
            mixer.update(message.policy);
        } else if (message.stop) close();
    });
    process.once('disconnect', close);
    process.once('SIGTERM', close);
}

module.exports = { serve, startPlaybackClock };
