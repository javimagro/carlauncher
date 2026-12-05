'use strict';

const crypto = require('crypto');
const fs = require('fs');
const { spawn } = require('child_process');
const playAudio = require('./tdt-audio.js');
const vaapi = require('./tdt-vaapi');
const { mediaUrl } = require('./tdt-catalog');
const { makeImage, dropImage } = require('./vendor/kit_record.js');

const videoId = 1;
const slots = 3;
const headerSize = 64;

function hlsPrograms(bytes, width, height) {
    const lines = String(bytes).split(/\r?\n/);
    const sessionData = lines.some(line => line.startsWith('#EXT-X-SESSION-') || line.startsWith('#EXT-X-DEFINE:'));
    let index = 0;
    let choice, low;
    lines.forEach((line, row) => {
        if (!line.startsWith('#EXT-X-STREAM-INF:')) return;
        const program = index++;
        const match = /(?:^|[:,])RESOLUTION=(\d{1,5})x(\d{1,5})(?:,|$)/.exec(line);
        if (!match) return;
        const w = Number(match[1]), h = Number(match[2]);
        if (!w || !h) return;
        const fits = w <= width && h <= height;
        const pixels = w * h;
        const reported = /(?:^|[:,])BANDWIDTH=(\d{1,12})(?:,|$)/.exec(line);
        const bandwidth = (reported && Number(reported[1])) || Infinity;
        if (!choice || (fits && !choice.fits) ||
            (fits === choice.fits && (pixels === choice.pixels ? bandwidth < choice.bandwidth :
                fits ? pixels > choice.pixels : pixels < choice.pixels))) {
            choice = { index: program, fits, pixels, bandwidth };
        }
        if (!low || bandwidth < low.bandwidth || (bandwidth === low.bandwidth && pixels < low.pixels))
            low = { index: program, bandwidth, pixels, line, uri: lines[row + 1] };
    });
    const program = choice && choice.index;
    if (!low || low.index === program) return { program };
    const codecs = /(?:^|[:,])CODECS="([^"]+)"/i.exec(low.line);
    const uri = !sessionData && !/(?:^|[:,])(?:AUDIO|VIDEO|SUBTITLES|CLOSED-CAPTIONS)=/i.test(low.line) &&
        codecs && /\bavc[13]\./i.test(codecs[1]) && /\bmp4a\./i.test(codecs[1]) ? mediaUrl(low.uri) : '';
    // A standalone absolute rendition avoids probing every video stream again.
    // Keep the master when it declares external tracks or controls encryption.
    const fallback = uri.startsWith('https://') ? { url: uri } : { program: low.index };
    return { program, fallback };
}

function videoFailure(stderr, fallback) {
    const http = /(?:HTTP error |Server returned )([45]\d{2})/.exec(stderr);
    if (http) return 'HTTP ' + http[1];
    if (/timed out/i.test(stderr)) return 'tiempo agotado';
    return fallback;
}

function decoderFailureKind(stderr) {
    if (/Stream map[^\n]*a:0[^\n]*matches no streams/i.test(stderr)) return 'audio-missing';
    if (/Stream map[^\n]*matches no streams/i.test(stderr)) return 'stream-map';
    if (/not supported by the bitstream filter|Codec .* is not supported by.*h264_mp4toannexb/i.test(stderr)) return 'codec';
    if (/(?:HTTP error |Server returned )(?:429|5\d{2})|timed out|Connection (?:reset|refused)|End of file|Temporary failure in name resolution|Network is unreachable|TLS handshake/i.test(stderr)) return 'network';
    return 'decoder';
}

function write(fd, bytes, offset) {
    for (let at = 0; at < bytes.length;) {
        const n = fs.writeSync(fd, bytes, at, bytes.length - at, offset + at);
        if (!n) throw new Error('Escritura de vídeo incompleta');
        at += n;
    }
}

function createRing(directory, w, h, nv12) {
    const file = directory + '/mgu-video-bmwlauncher-' + crypto.randomBytes(8).toString('hex');
    const fd = fs.openSync(file, 'wx', 0o600);
    const size = w * h * 3 / 2;
    const header = Buffer.alloc(headerSize);
    [0x4656474d, 1, w, h, 0, 0, slots, 1, 0, nv12 ? 1 : 0].forEach((value, i) => header.writeUInt32LE(value, i * 4));
    const cursor = Buffer.alloc(4);
    let seq = 0;
    let slot = 0;
    function close(keepFile) {
        try { fs.closeSync(fd); } finally { if (keepFile !== true) fs.unlinkSync(file); }
    }
    try {
        fs.ftruncateSync(fd, headerSize + slots * size);
        write(fd, header, 0);
    } catch (error) { close(); throw error; }
    return {
        file, close, nv12: !!nv12,
        push(frame) {
            slot = (slot + 1) % slots;
            write(fd, frame, headerSize + slot * size);
            seq = (seq + 1) >>> 0;
            cursor.writeUInt32LE(slot, 0);
            write(fd, cursor, 20);
            cursor.writeUInt32LE(seq, 0);
            write(fd, cursor, 16);
        }
    };
}

function createPcmQueue(limit) {
    if (!Number.isSafeInteger(limit) || limit < 4 || limit % 4) throw new Error('Límite PCM inválido');
    const chunks = [];
    let queued = 0;
    let offset = 0;
    const stats = { receivedBytes: 0, deliveredBytes: 0, overflowBytes: 0, skippedBytes: 0, emptyReads: 0 };

    function consume(length, target) {
        for (let at = 0; at < length;) {
            const chunk = chunks[0];
            const count = Math.min(length - at, chunk.length - offset);
            if (target) chunk.copy(target, at, offset, offset + count);
            at += count;
            offset += count;
            if (offset === chunk.length) { chunks.shift(); offset = 0; }
        }
        queued -= length;
        return true;
    }
    function take(length, target) {
        if (!Number.isSafeInteger(length) || length < 0 || length % 4 || (target && target.length < length))
            throw new Error('Bloque PCM inválido');
        if (queued < length) { stats.emptyReads++; return false; }
        consume(length, target);
        if (target) stats.deliveredBytes += length; else stats.skippedBytes += length;
        return true;
    }

    return {
        push(chunk) {
            if (!chunk.length) return;
            chunks.push(chunk);
            queued += chunk.length;
            stats.receivedBytes += chunk.length;
            if (queued > limit) {
                const removed = Math.ceil((queued - limit) / 4) * 4;
                consume(removed);
                stats.overflowBytes += removed;
            }
        },
        take,
        bytes: () => queued,
        stats: () => Object.assign({}, stats, { queuedBytes: queued })
    };
}

// Keep a 100 ms lead using the reported ALSA position when available.
function createPcmPlayout(queue, output, clock, highWater) {
    const framesPerMs = 48, frameBytes = 4, leadMs = 100;
    let previous = clock(), mediaTime = previous, nextWrite;
    function time() {
        const wall = clock();
        const elapsed = wall - previous;
        const device = output.deviceClock();
        if (device && nextWrite !== undefined && wall - device.wall <= 250) {
            // Interpolate between 50-ms reports, bounded by submitted audio.
            // A late report or a sink replacement must never rewind the picture.
            mediaTime = Math.max(mediaTime, Math.min(mediaTime + elapsed, nextWrite, device.time + wall - device.wall));
            previous = wall;
            return mediaTime;
        }
        // If the whole worker was suspended, the device could only play the
        // samples already sent. Rebase both schedules at the end of that reserve.
        const reserve = nextWrite === undefined ? 0 : nextWrite - mediaTime;
        mediaTime += elapsed > leadMs && reserve > 0 && output.isReady() && output.canWrite()
            ? Math.min(elapsed, reserve) : elapsed;
        previous = wall;
        return mediaTime;
    }
    function refill() {
        const at = time();
        if (nextWrite === undefined) nextWrite = at;
        if (!output.canWrite()) {
            // The decoded FIFO reserves one second beyond its high-water mark.
            // If a full producer also has half that reserve overdue at the pipe,
            // free the failed sink while there is room for the next FFmpeg chunk.
            // With room to spare the ordinary no-drain timeout remains in charge.
            if (queue.bytes() < highWater || at - nextWrite <= 500) return;
            output.retireBlocked();
            if (!output.canWrite()) return;
        }
        const target = at + (output.isReady() ? leadMs : 0);
        let due = Math.min(leadMs * framesPerMs, Math.floor((target - nextWrite) * framesPerMs));
        while (due > 0 && output.canWrite()) {
            const frames = Math.min(due, 50 * framesPerMs, Math.floor(queue.bytes() / frameBytes));
            if (!frames) break;
            const block = Buffer.allocUnsafe(frames * frameBytes);
            queue.take(block.length, block);
            nextWrite += frames / framesPerMs;
            due -= frames;
            output.write(block, nextWrite);
        }
        // Nothing decoded during a source gap. Do not build up a claim on
        // future samples or issue an unbounded burst when the source resumes.
        if (queue.bytes() < frameBytes && nextWrite < at) nextWrite = at;
    }
    return { refill, time };
}

function monotonicMs() {
    const t = process.hrtime();
    return t[0] * 1000 + t[1] / 1e6;
}

function createPlayer(gpu, { ffmpeg = 'ffmpeg', gpuDecoder, gpuDemux, deviceGroup = vaapi.deviceGroup, caFile, proxy, audio, directory = '/dev/shm', preview = false,
    bufferSeconds = preview ? 0 : 2, pacedInput = preview, get, log = console, spawnProcess = spawn,
    clock = monotonicMs, onStats = () => {}, trace = false } = {}) {
    const w = preview ? 320 : 640;
    const h = preview ? 180 : 360;
    const fps = preview ? 8 : 20;
    const size = preview ? w * h * 4 : w * h * 3 / 2;
    const prebuffer = Math.ceil(fps * bufferSeconds);
    const maxFrames = 2 * prebuffer;
    const pcmSize = 48000 * 4 / fps;
    let capable = preview;
    let nv12Available = false;
    let job;
    let surface;

    function clearDecoder(current) {
        clearTimeout(current.timer);
        clearTimeout(current.playout);
        clearInterval(current.pcmTimer);
        current.pcmTimer = null;
        clearInterval(current.statsTimer);
        if (current.report && trace) current.report('end');
        current.report = null;
        const video = current.video;
        current.video = null;
        if (current.closeAudio) { current.focusRelease = current.closeAudio(); current.closeAudio = null; }
        if (video) {
            video.kill();
            // A paused pipe must still close after cancellation; its callbacks
            // already reject this generation before copying any bytes.
            if (video.stdout) video.stdout.resume();
            if (video.stdio && video.stdio[3]) video.stdio[3].resume();
            const force = setTimeout(() => { if (video.exitCode === null) video.kill('SIGKILL'); }, 500);
            force.unref();
        }
    }

    function stop() {
        if (!job) return;
        const current = job;
        job = undefined;
        clearTimeout(current.retryTimer);
        clearDecoder(current);
        if (current.ring) {
            gpu.video(videoId, null);
            try { current.ring.close(); }
            catch (error) { log.warn('TDTWorld: búfer de vídeo: ' + error.code); }
        }
        if (surface && surface.image) dropImage(surface.image);
        surface = undefined;
        if (current.network) current.network.close();
    }

    function input(source, network) {
        const relayed = network && network.dashUrl && source.startsWith(network.dashUrl);
        const args = ['-nostdin', '-hide_banner', '-loglevel', 'error', '-rw_timeout', '8000000',
            '-reconnect', '1', '-reconnect_on_network_error', '1', '-reconnect_streamed', '1',
            '-reconnect_on_http_error', '429,5xx', '-reconnect_max_retries', '2', '-reconnect_delay_max', '2'];
        if (network && !relayed) args.push('-http_proxy', network.url);
        if (caFile && !relayed) args.push('-tls_verify', '1');
        // For adapted DASH, HTTPS and certificate verification belong to the
        // network relay. FFmpeg only sees capability-protected loopback HTTP.
        args.push('-protocol_whitelist', relayed ? 'http,tcp' : 'http,https,tcp,tls,httpproxy,crypto');
        if (pacedInput) args.push('-re');
        if (prebuffer && pacedInput) args.push('-readrate_initial_burst', String(bufferSeconds + 0.5), '-readrate_catchup', '1.5');
        args.push('-i', source);
        return args;
    }

    function decodeProcess(executable, args, network, withAudio) {
        const options = { stdio: withAudio ? ['ignore', 'pipe', 'pipe', 'pipe'] : ['ignore', 'pipe', 'pipe'] };
        options.env = Object.assign({}, process.env, { no_proxy: '127.0.0.1' });
        if (caFile) options.env.SSL_CERT_FILE = caFile;
        if (network && network.uid) { options.uid = network.uid; options.gid = network.uid; }
        return spawnProcess(executable, args, options);
    }

    function decode(current, source, program, withAudio, failed, changed) {
        const scale = 'fps=' + fps + ',scale=' + w + ':' + h
            + ':force_original_aspect_ratio=decrease:out_color_matrix=bt709,pad=' + w + ':' + h + ':(ow-iw)/2:(oh-ih)/2';
        const selector = program === undefined ? '0:' : '0:p:' + program + ':';
        const hardware = !!current.videoGroup;
        const args = input(source, current.network).concat(['-map', selector + 'v:0', '-an'], hardware
            ? ['-c:v', 'copy', '-bsf:v', 'h264_mp4toannexb', '-muxdelay', '0', '-f', 'mpegts', 'pipe:1']
            : ['-vf', scale, '-pix_fmt', preview ? 'rgba' : 'yuv420p', '-f', 'rawvideo', 'pipe:1']);
        if (withAudio) args.push('-map', selector + 'a:0', '-vn', '-ac', '2', '-ar', '48000', '-f', 's16le', 'pipe:3');
        let transport;
        try { transport = decodeProcess(hardware ? gpuDemux : ffmpeg, args, current.network, withAudio); }
        catch (err) {
            if (!hardware) throw err;
            current.stats.gpuFallback = 'demux';
            current.videoGroup = null;
            return decode(current, source, program, withAudio, failed, changed);
        }
        const video = hardware ? vaapi.decodeNv12(transport, spawnProcess, gpuDecoder, current.network.uid, current.videoGroup, w, h, fps) : transport;
        current.video = video;
        const frames = [];
        const spareFrames = [];
        const queue = withAudio && prebuffer ? createPcmQueue((maxFrames + fps) * pcmSize) : null;
        let pcmPaused = false, pcmPauses = 0;
        function updatePcmFlow() {
            if (!queue || job !== current || current.video !== video) return;
            // Both streams have bounded decoded-ahead queues. Stop the PCM producer
            // only when video is also buffered. Sink readiness/failure never controls
            // this valve; the presentation clock drains PCM even with ALSA unavailable.
            // Leave one second of headroom for the current pipe chunk.
            if (pcmPaused && (queue.bytes() <= prebuffer * pcmSize || frames.length < prebuffer)) {
                pcmPaused = false; video.stdio[3].resume();
            } else if (!pcmPaused && queue.bytes() >= maxFrames * pcmSize && frames.length >= prebuffer) {
                pcmPaused = true; pcmPauses++; video.stdio[3].pause();
            }
        }
        let output, pcmPlayout;
        if (withAudio) {
            const receiver = queue && { push(bytes) { queue.push(bytes); updatePcmFlow(); } };
            const audioState = (state, detail) => {
                changed(state, detail);
                if (trace && current.report && job === current && current.video === video) current.report(state);
            };
            output = playAudio(video.stdio[3], audioState, receiver, audio, spawnProcess, log, clock, current.focusRelease);
            if (queue) pcmPlayout = createPcmPlayout(queue, output, clock, maxFrames * pcmSize);
            current.closeAudio = output.close;
        }
        else if (audio) changed('audio-unavailable');
        let diagnostic = '';
        video.stderr.on('data', (chunk) => {
            diagnostic = (diagnostic + String(chunk)).slice(-1000);
        });
        let offset = 0;
        let ready = false;
        let playing = false;
        let decoderEnded;
        let frame = Buffer.allocUnsafe(size);
        let pendingBytes;
        let deadline, previousFrame = 0;
        const stats = current.stats;
        let lastDecoded = 0;
        stats.attempts++;
        stats.backend = hardware ? 'vaapi-start' : 'software';
        stats.format = null;
        stats.audioEnabled = !!withAudio;
        current.report = phase => onStats(Object.assign({}, stats, { monoMs: Math.round(clock()), at: Date.now(),
            phase, queued: frames.length, fps,
            pcmQueue: queue ? Object.assign(queue.stats(), { producerPaused: pcmPaused, producerPauses: pcmPauses }) : null,
            audio: output ? output.stats() : null }));
        current.statsTimer = setInterval(() => current.report('sample'), trace ? 1000 : 5000);
        function present(bytes) {
            try {
                if (preview) {
                    if (surface) dropImage(surface.image);
                    surface = { image: makeImage(w, h, Buffer.from(bytes)) };
                } else {
                    if (!current.ring || current.ring.nv12 !== hardware) {
                        const old = current.ring;
                        const ring = createRing(directory, w, h, hardware);
                        try { ring.push(bytes); gpu.video(videoId, ring.file); }
                        catch (err) { ring.close(); throw err; }
                        current.ring = ring;
                        if (old) old.close();
                    } else current.ring.push(bytes);
                    stats.backend = hardware ? 'vaapi' : 'software';
                    stats.format = hardware ? 'nv12' : 'i420';
                    surface = { id: videoId };
                }
            } catch (_) { failed(video, 'unavailable'); return; }
            const at = clock();
            if (previousFrame) stats.maxGapMs = Math.max(stats.maxGapMs, Math.round(at - previousFrame));
            previousFrame = at;
            stats.presented++;
            if (!playing) {
                playing = true;
                changed('playing');
            } else if (preview) changed('frame');
        }
        if (prebuffer) {
            const playoutTime = pcmPlayout ? pcmPlayout.time : clock;
            function feedAudio() {
                if (job !== current || current.video !== video) return;
                pcmPlayout.refill();
                updatePcmFlow();
            }
            const tick = () => {
                if (job !== current || current.video !== video) return;
                try {
                    if (decoderEnded && !frames.length) { failed(video, 'error', ready, decoderEnded.reason, decoderEnded.kind); return; }
                    if (!frames.length) {
                        if (playing) { playing = false; stats.underruns++; changed('buffering'); }
                        if (!pcmPlayout) deadline = undefined;
                        return;
                    }
                    if (deadline === undefined && !decoderEnded && frames.length < prebuffer) return;
                    if (pcmPlayout && !current.pcmTimer) {
                        current.pcmTimer = setInterval(feedAudio, 50);
                        feedAudio();
                        if (job !== current || current.video !== video) return;
                    }
                    const at = playoutTime();
                    if (deadline === undefined) deadline = at;
                    if (at < deadline) return;
                    const frameMs = 1000 / fps;
                    const behind = Math.floor((at - deadline) / frameMs);
                    const skip = Math.min(behind, pcmPlayout ? frames.length : frames.length - 1);
                    for (let i = 0; i < skip; i++) spareFrames.push(frames.shift());
                    stats.dropped += skip;
                    deadline += skip * frameMs;
                    if (frames.length) {
                        const next = frames.shift();
                        present(next);
                        spareFrames.push(next);
                        deadline = pcmPlayout ? deadline + frameMs : deadline + (behind - skip + 1) * frameMs;
                    }
                    updatePcmFlow();
                    if (video.stdout.isPaused() && frames.length <= prebuffer) {
                        const pending = pendingBytes;
                        pendingBytes = undefined;
                        if (pending) receiveVideo(pending);
                        if (job === current && current.video === video && frames.length < maxFrames) video.stdout.resume();
                    }
                } finally {
                    if (job === current && current.video === video) {
                        const next = frames.length && deadline !== undefined ? deadline - playoutTime() : 1000 / fps;
                        current.playout = setTimeout(tick, Math.max(1, next));
                    }
                }
            };
            current.playout = setTimeout(tick, 1000 / fps);
        }
        function timedOut() { failed(video, 'error', ready, videoFailure(diagnostic, 'sin fotogramas'), 'timeout'); }
        current.timer = setTimeout(timedOut, 16000);
        function receiveVideo(bytes) {
            if (current !== job || current.video !== video) return;
            let position = 0;
            while (position < bytes.length) {
                const count = Math.min(size - offset, bytes.length - position);
                bytes.copy(frame, offset, position, position + count);
                position += count;
                offset += count;
                if (offset !== size) continue;
                offset = 0;
                ready = true;
                stats.decoded++;
                const decodedAt = clock();
                if (lastDecoded) stats.maxDecodeGapMs = Math.max(stats.maxDecodeGapMs, Math.round(decodedAt - lastDecoded));
                lastDecoded = decodedAt;
                diagnostic = '';
                if (prebuffer) {
                    frames.push(frame);
                    frame = spareFrames.pop() || Buffer.allocUnsafe(size);
                    updatePcmFlow();
                } else present(frame);
                if (job !== current || current.video !== video) return;
                clearTimeout(current.timer);
                current.timer = setTimeout(timedOut, 12000);
                if (prebuffer && frames.length >= maxFrames) {
                    // HLS can decode a whole segment in a burst. Preserve those
                    // frames in the producer instead of deleting future playout.
                    // Audio remains drained by its independent listener.
                    video.stdout.pause();
                    if (position < bytes.length) pendingBytes = bytes.slice(position);
                    break;
                }
            }
        }
        video.stdout.on('data', receiveVideo);
        video.on('error', (error) => failed(video, error.code === 'ENOENT' ? 'unavailable' : 'error', ready));
        video.on('close', (code) => {
            if (job !== current || current.video !== video) return;
            const reason = videoFailure(diagnostic, code ? 'decodificador ' + code : 'fin de emisión');
            if (prebuffer && frames.length) {
                clearTimeout(current.timer);
                decoderEnded = { reason, kind: decoderFailureKind(diagnostic) };
            } else failed(video, 'error', ready, reason, decoderFailureKind(diagnostic));
        });
    }

    return {
        ready(info) { capable = preview || !!(info && info.video && gpu.video); nv12Available = !!(info && info.videoNv12); },
        frame: () => surface,
        stop,
        start(sources, changed, mode) {
            stop();
            if (mode === 'bmw-sample') { changed('error', 'Prueba BMW disponible solo en la MGU'); return; }
            if (!capable) { changed('unavailable'); return; }
            const current = { stats: { decoded: 0, presented: 0, underruns: 0, dropped: 0, maxGapMs: 0,
                maxDecodeGapMs: 0, attempts: 0, reconnects: 0, qualityFallbacks: 0, audioEnabled: false, dashAdapted: false } };
            job = current;
            let index = 0;
            async function nextSource() {
                const source = sources[index++];
                let program, fallback, direct;
                let inputUrl = source;
                if (current.network && current.network.dashUrl && /\.mpd(?:[?#]|$)/i.test(source)) {
                    // The relay validates the MPD itself. Fetching it here as well
                    // makes cold tuning depend on two requests to the same origin.
                    inputUrl = current.network.dashUrl + encodeURIComponent(source);
                    fallback = { url: inputUrl + '&quality=low' };
                    direct = { url: source };
                } else if (get && /\.m3u8(?:[?#]|$)/i.test(source)) {
                    try {
                        const selected = hlsPrograms(await get(source, 256 * 1024, 4000), w, h);
                        program = selected.program;
                        if (selected.fallback) fallback = Object.assign({ url: source }, selected.fallback);
                    }
                    catch (_) { /* Let FFmpeg open the original source. */ }
                }
                try { attempt({ url: inputUrl, program, fallback, direct }, !!audio); }
                catch (_) { if (job === current) { stop(); changed('error'); } }
            }
            function attempt(candidate, withAudio, retry = true) {
                if (job !== current) return;
                const { url, program, fallback, direct } = candidate;
                const started = clock();
                current.stats.dashAdapted = !!(current.network && current.network.dashUrl && url.startsWith(current.network.dashUrl));
                function reconnect(next, detail) {
                    current.stats.reconnects++;
                    changed('reconnecting', detail);
                    if (job === current) current.retryTimer = setTimeout(() => attempt(next, withAudio, false), 1000);
                }
                const fail = (video, status, decoded, detail, kind) => {
                    if (current !== job || current.video !== video) return;
                    const retrySoftware = current.videoGroup && kind !== 'network' && kind !== 'stream-map' && kind !== 'audio-missing' &&
                        (video.gpuFailure || kind === 'timeout' || (!decoded && status === 'error'));
                    if (retrySoftware)
                        current.stats.gpuFallback = kind === 'codec' ? kind : video.gpuFailure || (kind === 'timeout' ? 'timeout' : 'stream');
                    clearDecoder(current);
                    if (retrySoftware) {
                        current.videoGroup = null;
                        attempt(candidate, withAudio, retry);
                        return;
                    }
                    if (detail) log.warn('TDTWorld: vídeo: ' + detail);
                    const interrupted = decoded || kind === 'network' || kind === 'timeout';
                    if (status === 'error' && interrupted && fallback) {
                        current.stats.qualityFallbacks++;
                        reconnect(Object.assign({}, fallback, { direct }), detail);
                    } else if (status === 'error' && !decoded && direct && !interrupted) {
                        attempt(direct, withAudio, retry);
                    } else if (status === 'error' && program !== undefined && !decoded && (kind === 'stream-map' || kind === 'audio-missing')) {
                        attempt(Object.assign({}, candidate, { program: undefined, fallback: undefined }), withAudio, retry);
                    } else if (status === 'error' && withAudio && !decoded && kind === 'audio-missing') {
                        attempt(candidate, false, retry);
                    } else if (status === 'error' && interrupted && (retry || clock() - started >= 60000)) {
                        reconnect(candidate, detail);
                    } else if (status === 'error' && index < sources.length) {
                        changed(surface ? 'reconnecting' : 'loading', detail);
                        nextSource();
                    }
                    else { stop(); changed(status, detail); }
                };
                try { decode(current, url, program, withAudio, fail, changed); }
                catch (_) { if (job === current) { stop(); changed('unavailable', 'inicio del decodificador'); } }
            }
            Promise.resolve().then(() => proxy && proxy()).then(async (network) => {
                if (job !== current) { if (network) network.close(); return; }
                current.network = network;
                if (!preview && gpuDecoder && gpuDemux) {
                    if (!nv12Available) current.stats.gpuFallback = 'renderer';
                    else if (!network || !Number.isSafeInteger(network.uid) || network.uid <= 0) current.stats.gpuFallback = 'identity';
                    else {
                        current.videoGroup = await deviceGroup();
                        if (job !== current) return;
                        if (!current.videoGroup) current.stats.gpuFallback = 'device';
                    }
                }
                return nextSource();
            }).catch(() => {
                if (job === current) { stop(); changed('error'); }
            });
        }
    };
}

module.exports = { createPlayer, createRing, createPcmQueue, createPcmPlayout, hlsPrograms };
