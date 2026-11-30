'use strict';

// Deterministic HLS jitter + PCM + a blocked UI. No vehicle or remote stream.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { execFileSync, fork } = require('child_process');
const { createIsolatedPlayer } = require('../native/javi-carlab/tdt-process');
const { createPlayer } = require('../native/javi-carlab/tdt-player');

if (process.argv[2] === '--server') {
    const directory = process.argv[3];
    let failed = false;
    const server = http.createServer((req, res) => {
        const name = req.url.slice(1);
        if (!/^sample(?:\d+\.ts|\.m3u8)$/.test(name)) { res.writeHead(404); res.end(); return; }
        if (name === 'sample4.ts' && !failed) { failed = true; process.send({ fault: 503 }); res.writeHead(503); res.end(); return; }
        const ms = name === 'sample8.ts' || name === 'sample11.ts' ? 1400 : 0;
        setTimeout(() => fs.readFile(path.join(directory, name), (err, bytes) => {
            res.writeHead(err ? 404 : 200); res.end(err ? '' : bytes);
        }), ms);
    });
    server.listen(0, '127.0.0.1', () => process.send(server.address().port));
    process.once('disconnect', () => { server.close(); process.exit(0); });
} else if (process.argv[2] === '--sink') {
    let bytes = 0;
    const mode = process.argv[4];
    function record(chunk) {
        bytes += chunk.length;
        fs.appendFileSync(process.argv[3], chunk);
    }
    console.log('ready');
    if (mode === '--slow') {
        // Reproduce the 36,000 stereo frames/s measured on the i4. Read only
        // what the simulated device consumes so OS pipe pressure is real.
        let last = Date.now(), reported = 0;
        process.stdin.on('readable', () => {});
        const timer = setInterval(() => {
            const now = Date.now(), budget = Math.min(100, Math.max(0, now - last)) * 36;
            last = now;
            const frames = Math.min(budget, Math.floor(process.stdin.readableLength / 4));
            if (!frames) return;
            const chunk = process.stdin.read(frames * 4);
            if (!chunk) return;
            record(chunk);
            if (process.env.BMWLAUNCHER_TDT_PCM_CLOCK === '1' && bytes / 4 - reported >= 2400) {
                reported = bytes / 4;
                process.stdout.write('pcm ' + reported + ' 512\n');
            }
        }, 25);
        process.stdin.on('end', () => clearInterval(timer));
    } else {
        if (mode === '--block') setInterval(() => {}, 1000);
        process.stdin.on('data', (chunk) => { record(chunk); if (mode === '--block' && bytes >= 192000) process.stdin.pause(); });
    }
} else {
    const ffmpeg = process.argv[2];
    if (!ffmpeg) throw new Error('Uso: node tools/Probar-Reproduccion.js RUTA_FFMPEG [--inline] [--slow-audio|--block-audio|--no-audio]');
    const isolated = !process.argv.includes('--inline');
    const blockAudio = process.argv.includes('--block-audio'), noAudio = process.argv.includes('--no-audio');
    const slowAudio = process.argv.includes('--slow-audio');
    if (Number(blockAudio) + Number(noAudio) + Number(slowAudio) > 1) throw new Error('Selecciona un único modo de audio');
    const targetFrames = slowAudio ? 520 : 250;
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'bmw-playback-audit-'));
    execFileSync(ffmpeg, ['-nostdin', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=20',
        '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000', '-t', slowAudio ? '40' : '16', '-c:v', 'libx264', '-g', '20',
        '-c:a', 'aac', '-hls_time', '1', '-hls_list_size', '0', '-f', 'hls', path.join(directory, 'sample.m3u8')]);
    const server = fork(__filename, ['--server', directory], { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
    const audioFile = path.join(directory, 'audio.pcm');
    const reference = noAudio || blockAudio ? null : execFileSync(ffmpeg, ['-nostdin', '-loglevel', 'error',
        '-i', path.join(directory, 'sample.m3u8'), '-map', '0:a:0', '-vn', '-ac', '2', '-ar', '48000', '-f', 's16le', 'pipe:1'],
        { maxBuffer: 16 * 1024 * 1024 });
    let ring, seq = 0, blocked = false, advancesWhileBlocked = 0, stats, faults = 0, firstFrameMs = null;
    const gaps = []; let previousFrameAt = 0;
    const statuses = [];
    const factory = isolated ? createIsolatedPlayer : createPlayer;
    const player = factory({ video(id, file) { ring = file; } }, { directory, ffmpeg,
        audio: noAudio ? undefined : { command: process.execPath, args: [__filename, '--sink', audioFile].concat(
            blockAudio ? ['--block'] : slowAudio ? ['--slow'] : []), handshake: true },
        onStats: (value) => { stats = value; } });
    const header = Buffer.alloc(4);
    const readSequence = () => {
        const fd = fs.openSync(ring, 'r');
        try { fs.readSync(fd, header, 0, 4, 16); return header.readUInt32LE(0); }
        finally { fs.closeSync(fd); }
    };
    const start = Date.now();
    server.on('message', (event) => { if (event && event.fault) faults++; });
    server.once('message', (port) => {
        player.ready({ video: true });
        player.start(['http://127.0.0.1:' + port + '/sample.m3u8'], (state, detail) => statuses.push([state, detail || '']));
        const timer = setInterval(() => {
            if (ring) { const next = readSequence(); if (next !== seq) {
                const at = Date.now(); if (firstFrameMs === null) firstFrameMs = at - start;
                if (previousFrameAt) gaps.push(at - previousFrameAt); previousFrameAt = at; seq = next;
            } }
            if (seq >= 70 && !blocked) {
                blocked = true;
                const before = seq, until = Date.now() + 650;
                while (Date.now() < until) { /* Reproduce UI CPU starvation. */ }
                advancesWhileBlocked = readSequence() - before;
            }
            if (seq < targetFrames && Date.now() - start < (slowAudio ? 60000 : 35000)) return;
            clearInterval(timer);
            if (player.stats) stats = player.stats();
            const pcm = fs.existsSync(audioFile) ? fs.readFileSync(audioFile) : Buffer.alloc(0);
            const pcmBytes = pcm.length - pcm.length % 4;
            const audioStats = stats && stats.audio;
            // A sink may become ready after the first picture. Account for that
            // initial prefix explicitly and reject any later loss or sink restart.
            const initialLoss = audioStats && audioStats.notReadyBytes;
            const pcmContinuous = reference ? !!audioStats && pcmBytes > 0 && !audioStats.failures &&
                audioStats.droppedBytes === initialLoss &&
                pcm.subarray(0, pcmBytes).equals(reference.subarray(initialLoss, initialLoss + pcmBytes)) : null;
            player.stop();
            if (server.connected) server.disconnect();
            gaps.sort((a, b) => a - b);
            console.log(JSON.stringify({ isolated, blockAudio, slowAudio, noAudio, faults, firstFrameMs,
                ringObservedGapMs: { p50: gaps[Math.floor(gaps.length * .5)], p95: gaps[Math.floor(gaps.length * .95)], max: gaps[gaps.length - 1] },
                frames: seq, pcmBytes, initialLoss, pcmContinuous, advancesWhileBlocked, stats, statuses }, null, 2));
            if (seq < targetFrames || (!noAudio && !pcmBytes) || pcmContinuous === false || faults !== 1 || (isolated && advancesWhileBlocked < (slowAudio ? 5 : 8)) ||
                (!noAudio && (!stats || !stats.pcmQueue || stats.pcmQueue.overflowBytes > 0 || stats.pcmQueue.skippedBytes > 0)) ||
                (slowAudio && (!stats || !stats.audio || stats.audio.failures || !stats.audio.lastDeviceFrames)) ||
                (blockAudio && !noAudio && (!stats || !stats.audio || !stats.audio.failures))) process.exitCode = 1;
        }, 20);
    });
    server.on('error', (error) => { player.stop(); console.error(error.message); process.exitCode = 1; });
}
