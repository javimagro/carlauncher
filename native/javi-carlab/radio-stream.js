'use strict';

const { spawn } = require('child_process');
const { PassThrough } = require('stream');
const playAudio = require('./tdt-audio');

function decodeArgs(url, network, verifyTls) {
    const args = ['-hide_banner', '-nostdin', '-loglevel', 'error', '-rw_timeout', '8000000',
        '-protocol_whitelist', 'http,https,tcp,tls,httpproxy,crypto'];
    if (network) args.push('-http_proxy', network.url);
    if (verifyTls && url.startsWith('https:')) args.push('-tls_verify', '1');
    return args.concat(['-re', '-i', url, '-map', '0:a:0', '-vn', '-sn', '-dn',
        '-ar', '48000', '-ac', '2', '-f', 's16le', 'pipe:1']);
}

function playStream(config, report, launch, output) {
    launch = launch || spawn;
    output = output || playAudio;
    const pcm = new PassThrough();
    let decoder, watchdog, retry, stopped = false, index = 0, recovered = false, status, closing;
    const show = (next) => {
        if (next !== status) { status = next; report(next); }
    };
    // The local emulator can verify the decoder without opening an audio device.
    if (config.audio.monitorOnly) pcm.resume();
    const audio = !config.audio.monitorOnly && output(pcm, (event) => {
        if (/^audio-focus-(lost|read|error)$/.test(event)) {
            show('interrupted'); close();
        } else if (/^audio-(unavailable|open|alsa|format|write|pipe|stall|timeout)$/.test(event)) {
            show('audio-error'); close();
        }
    }, null, Object.assign({}, config.audio, { maxRetries: 0 }), launch,
    { warn() {} });

    function stopDecoder() {
        clearTimeout(watchdog);
        if (!decoder) return Promise.resolve();
        const old = decoder;
        decoder = null;
        old.stdout.unpipe(pcm);
        old.kill();
        return new Promise(resolve => {
            const force = setTimeout(() => old.kill('SIGKILL'), 500);
            old.once('close', () => { clearTimeout(force); resolve(); });
        });
    }
    function close() {
        if (closing) return closing;
        stopped = true;
        clearTimeout(retry);
        closing = Promise.all([stopDecoder(), audio && audio.close()]);
        return closing;
    }
    function attempt() {
        if (stopped) return;
        const href = config.streams[index++];
        const launchOptions = { stdio: ['ignore', 'pipe', 'ignore'],
            env: Object.assign({}, process.env, { no_proxy: '127.0.0.1' }) };
        if (config.caFile) launchOptions.env.SSL_CERT_FILE = config.caFile;
        if (config.network) launchOptions.env.http_proxy = config.network.url;
        if (config.network && config.network.uid) {
            launchOptions.uid = launchOptions.gid = config.network.uid;
        }
        let peer;
        try {
            peer = launch(config.ffmpeg, decodeArgs(href, config.network, config.caFile), launchOptions);
        } catch (_) { next(); return; }
        decoder = peer;
        const failed = () => {
            if (decoder !== peer) return;
            stopDecoder().then(next);
        };
        function arm(ms) {
            clearTimeout(watchdog);
            watchdog = setTimeout(failed, ms);
        }
        let submitted = audio ? audio.stats().submittedBytes : 0;
        let lastProgress = Date.now();
        peer.stdout.pipe(pcm, { end: false });
        peer.stdout.on('data', (chunk) => {
            if (decoder !== peer) return;
            const bytes = audio ? audio.stats().submittedBytes : submitted + chunk.length;
            if (bytes > submitted) {
                submitted = bytes;
                lastProgress = Date.now();
                show('playing');
                arm(9000);
            } else if (Date.now() - lastProgress > 14000) {
                show('audio-error'); close();
            }
        });
        peer.once('error', failed);
        peer.once('exit', failed);
        arm(14000);
    }
    function next() {
        if (stopped) return;
        if (index >= config.streams.length) {
            if (recovered) { show('stream-error'); close(); return; }
            recovered = true;
            index = 0;
        }
        show('reconnecting');
        retry = setTimeout(attempt, 600);
    }

    show('connecting');
    attempt();
    return { close };
}

if (require.main === module) {
    let player;
    let closing = false;
    function stop() {
        if (closing) return;
        closing = true;
        Promise.resolve(player && player.close()).then(() => {
            if (process.connected) process.disconnect();
        });
    }
    process.once('disconnect', stop);
    process.once('SIGTERM', stop);
    process.once('message', (config) => {
        if (closing) return;
        player = playStream(config, status => {
            if (process.connected) process.send(status, () => {});
            if (status === 'audio-error' || status === 'interrupted' || status === 'stream-error')
                process.nextTick(stop);
        });
    });
}

module.exports = { decodeArgs, playStream };
