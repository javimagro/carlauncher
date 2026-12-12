'use strict';

// Offline only. Whitelist numeric counters; never echo URLs, tokens or raw logs.
const fs = require('fs');
const limit = 16 * 1024 * 1024;
const numeric = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
function counters(source, names) {
    const result = {};
    if (source && typeof source === 'object') names.forEach((name) => {
        if (numeric(source[name])) result[name] = source[name];
    });
    return result;
}
function difference(current, before) {
    return numeric(current) && numeric(before) && current >= before ? current - before : null;
}
function perSecond(count, duration) {
    return duration > 0 && count !== null ? Math.round(count * 1000 / duration) : null;
}
function traceInterval(row, previous) {
    const s = row.stats, a = s.audio || {}, q = s.pcmQueue || {}, alsa = a.alsa || {};
    const p = previous && previous.session === row.session && previous.stats.attempts === s.attempts ? previous.stats : {};
    const old = p.audio || {}, oldQueue = p.pcmQueue || {};
    const earlier = a.generation === old.generation && old.alsa || {};
    const dt = difference(alsa.nativeMs, earlier.nativeMs), frames = difference(alsa.frames, earlier.frames);
    // The device reports an accepted position and its pending frames together.
    // Use the elapsed sample time, since the two native reports can be separate.
    const newPosition = numeric(a.generation) && numeric(alsa.frames) && numeric(earlier.frames) &&
        difference(a.lastDeviceFrames, old.lastDeviceFrames) > 0;
    const played = newPosition ? difference(
        difference(a.lastDeviceFrames, a.lastDeviceDelayFrames),
        difference(old.lastDeviceFrames, old.lastDeviceDelayFrames)) : null;
    const age = difference(s.monoMs, alsa.monoMs);
    const lastFailure = typeof a.lastFailure === 'string' &&
        /^(?:alsa|unavailable|open|write|stall|pipe|format|timeout|(?:open|format|write|recover|stall|state|nonblock)=-?\d{1,6})$/.test(a.lastFailure) ? a.lastFailure : null;
    const interval = { at: new Date(s.at).toISOString(), session: row.session, attempt: s.attempts,
        phase: /^(?:sample|end|audio-(?:focus-(?:wait|lost|read|error)|connect(?:ing)?|ready|alsa|unavailable|open|write|stall|pipe|format|timeout))$/.test(s.phase) ? s.phase : null,
        backend: ['software', 'vaapi-start', 'vaapi'].includes(s.backend) ? s.backend : null,
        videoFormat: ['nv12', 'i420'].includes(s.format) ? s.format : null,
        gpuFallback: ['device', 'renderer', 'identity', 'helper', 'demux', 'stream', 'codec', 'scale', 'decode', 'timeout'].includes(s.gpuFallback) ? s.gpuFallback : null,
        aaUnderlay: typeof row.aaUnderlay === 'boolean' ? row.aaUnderlay : null,
        focus: ['held', 'waiting', 'released', 'busy', 'lost', 'read', 'lease', 'error', 'unused'].includes(a.focus) ? a.focus : null,
        alsaState: numeric(alsa.state) && alsa.state <= 8 ? alsa.state : null, lastFailure,
        sinkGeneration: numeric(a.generation) ? a.generation : null, alsaReportAgeMs: age,
        acceptedFramesPerSecond: perSecond(frames, dt),
        playedFramesPerSecond: perSecond(played, difference(s.monoMs, p.monoMs)),
        alsaDelayFrames: numeric(a.lastDeviceDelayFrames) ? a.lastDeviceDelayFrames : null,
        eagain: difference(alsa.eagain, earlier.eagain), recoveries: difference(alsa.recoveries, earlier.recoveries),
        pcmInputBytes: difference(q.receivedBytes, oldQueue.receivedBytes),
        pcmEmptyReads: difference(q.emptyReads, oldQueue.emptyReads),
        pcmQueuedMs: numeric(q.queuedBytes) ? Math.round(q.queuedBytes / 192) : null,
        overflowBytes: difference(q.overflowBytes, oldQueue.overflowBytes), skippedBytes: difference(q.skippedBytes, oldQueue.skippedBytes),
        sinkDroppedBytes: difference(a.droppedBytes, old.droppedBytes), notReadyBytes: difference(a.notReadyBytes, old.notReadyBytes),
        backpressure: difference(a.backpressure, old.backpressure), videoUnderruns: difference(s.underruns, p.underruns),
        pictures: difference(s.presented, p.presented), decoded: difference(s.decoded, p.decoded) };
    if (numeric(s.mixedFrames)) {
        const sameProgramme = s.programme === p.programme ? p : {};
        const elapsed = difference(s.monoMs, sameProgramme.monoMs);
        interval.mixer = { programme: ['radio', 'tv'].includes(s.programme) ? s.programme : null,
            output: typeof s.output === 'boolean' ? s.output : null,
            navigation: typeof s.navigation === 'boolean' ? s.navigation : null,
            producerFramesPerSecond: perSecond(difference(s.producerFrames, sameProgramme.producerFrames), elapsed),
            mixedFramesPerSecond: perSecond(difference(s.mixedFrames, sameProgramme.mixedFrames), elapsed),
            queuedMs: numeric(s.mixerQueuedBytes) ? Math.round(s.mixerQueuedBytes / 192) : null,
            overflowFrames: difference(s.mixerOverflowFrames, sameProgramme.mixerOverflowFrames),
            ticks: difference(s.ticks, sameProgramme.ticks), blockedTicks: difference(s.blockedTicks, sameProgramme.blockedTicks),
            paddedFrames: difference(s.paddedFrames, sameProgramme.paddedFrames) };
    }
    return interval;
}
function analyze(text, around) {
    if (Buffer.byteLength(text, 'utf8') > limit) throw new Error('TRACE_TOO_LARGE');
    const runs = [], timeline = []; let run, jsonRun, previous, video = null, audio = null, queue = null;
    for (const line of text.split(/\r?\n/)) {
        if (line.length > 65536) continue;
        const match = /\bPCM t=(\d{1,12}) frames=(\d{1,15}) eagain=(\d{1,12}) recover=(\d{1,12})(?:\s|$)/.exec(line);
        if (match && around === undefined) {
            const point = { ms: Number(match[1]), frames: Number(match[2]), waits: Number(match[3]), recoveries: Number(match[4]) };
            if (!run || point.ms < run.last.ms || point.frames < run.last.frames || point.waits < run.last.waits) {
                run = { first: point, last: point, samples: 0 }; runs.push(run);
            }
            run.last = point; run.samples++;
        }
        const at = line.indexOf('{');
        if (at < 0) continue;
        let value; try { value = JSON.parse(line.slice(at)); } catch (_) { continue; }
        if (!value || typeof value !== 'object') continue;
        const stats = value.stats || value;
        if (value.stats && numeric(value.session) && numeric(stats.attempts) && numeric(stats.at) && stats.at <= 8640000000000000 && numeric(stats.monoMs)) {
            if (around !== undefined && Math.abs(stats.at - around) > 10000) { previous = value; continue; }
            timeline.push(traceInterval(value, previous));
            if (timeline.length > 120) timeline.shift();
            const sink = stats.audio, a = sink && sink.alsa;
            if (a && numeric(sink.generation) && [a.nativeMs, a.frames, a.eagain, a.recoveries].every(numeric)) {
                const id = [value.session, stats.attempts, sink.generation].join('/');
                const point = { ms: a.nativeMs, frames: a.frames, waits: a.eagain, recoveries: a.recoveries };
                if (!jsonRun || jsonRun.id !== id || point.ms < jsonRun.last.ms || point.frames < jsonRun.last.frames) {
                    jsonRun = { id, first: point, last: point, samples: 0 }; runs.push(jsonRun);
                }
                if (!jsonRun.samples || point.ms !== jsonRun.last.ms || point.frames !== jsonRun.last.frames) {
                    jsonRun.samples++; jsonRun.last = point;
                }
            }
            previous = value;
        } else if (around !== undefined) continue;
        if (numeric(stats.presented)) {
            video = counters(stats, ['decoded', 'presented', 'dropped', 'underruns', 'reconnects', 'maxGapMs', 'maxDecodeGapMs', 'queued', 'fps']);
            if (stats.pcmQueue) queue = counters(stats.pcmQueue,
                ['receivedBytes', 'deliveredBytes', 'overflowBytes', 'skippedBytes', 'emptyReads', 'queuedBytes']);
        }
        const sink = stats.audio || value.sink;
        if (sink) audio = counters(sink, ['receivedBytes', 'submittedBytes', 'droppedBytes', 'notReadyBytes',
            'blockedBytes', 'backpressure', 'failures']);
    }
    const native = runs.map((r) => {
        const ms = r.last.ms - r.first.ms, frames = r.last.frames - r.first.frames;
        return { observations: r.samples, measuredMs: ms, acceptedFrames: frames,
            acceptedFramesPerSecond: ms > 0 ? Math.round(frames * 1000 / ms) : null,
            waitCount: r.last.waits - r.first.waits, recoveries: r.last.recoveries - r.first.recoveries };
    });
    const measured = native.filter((r) => r.measuredMs >= 5000);
    return { expectedFramesPerSecond: 48000, native, video, audio, pcmQueue: queue, timeline,
        insufficientPcmAcceptance: measured.length ? measured.some((r) => r.acceptedFramesPerSecond < 45600) : null,
        sinkDiscardedPcm: audio && numeric(audio.droppedBytes) ? audio.droppedBytes > 0 : null,
        queueDiscardedPcm: queue && numeric(queue.overflowBytes) && numeric(queue.skippedBytes) ?
            queue.overflowBytes > 0 || queue.skippedBytes > 0 : null,
        limits: ['ALSA acceptance is not audible sound.', 'Frame counters do not detect repeated pictures.',
            'Missing counters are unknown, not zero.', 'Video and queue snapshots describe the last reported decoder.'] };
}
if (require.main === module) {
    try {
        const args = process.argv.slice(2);
        let around;
        if (args[0] === '--at') {
            args.shift();
            const iso = args.shift() || '';
            around = Date.parse(iso);
            if (!/(?:Z|[+-]\d\d:\d\d)$/i.test(iso) || !Number.isFinite(around)) throw new Error('USAGE: --at requires ISO time with time zone');
        }
        if (!args.length) throw new Error('USAGE: node Analizar-Audio-TDT.js [--at ISO_TIME] TRACE [TRACE...]');
        const reports = args.map((file) => {
            if (fs.statSync(file).size > limit) throw new Error('TRACE_TOO_LARGE');
            return analyze(fs.readFileSync(file, 'utf8'), around);
        });
        console.log(JSON.stringify(reports, null, 2));
    } catch (error) {
        console.error(error.code || (/^(TRACE_|USAGE:)/.test(error.message) ? error.message : 'TRACE_INVALID'));
        process.exitCode = 1;
    }
}
module.exports = { analyze };
