'use strict';

const fs = require('fs');
const path = require('path');
const { fork } = require('child_process');
const { createAudioPolicy } = require('./audio-policy');

const restartDelays = [250, 750, 1500];

function createAudioOrchestrator(base, config, log, launch = fork) {
    const directory = fs.mkdtempSync(path.join(base, 'mix-'));
    const address = path.join(directory, 'audio.sock');
    let worker, latest, restrictions, restartTimer, attempts = 0, closing, reaped = Promise.resolve();
    const policy = createAudioPolicy(value => {
        restrictions = restrictions ? {
            output: restrictions.output && value.output,
            programme: restrictions.programme === value.programme ? value.programme : null,
            navigation: restrictions.navigation || value.navigation,
            media: Math.min(restrictions.media, value.media),
            assistant: restrictions.assistant && value.assistant,
            radar: restrictions.radar && value.radar
        } : value;
        latest = value;
        flush();
    });

    function flush() {
        const peer = worker;
        if (!peer || !peer.ready || peer.sending || !latest || closing || !peer.child.connected) return;
        peer.sending = true;
        const message = { policy: latest };
        if (restrictions && Object.keys(latest).some(key => latest[key] !== restrictions[key])) message.restrictions = restrictions;
        latest = restrictions = null;
        peer.child.send(message, () => {
            if (worker !== peer) return;
            peer.sending = false;
            flush();
        });
    }

    function retry() {
        if (closing) return;
        if (attempts === restartDelays.length) {
            log.warn('BMWLauncher: mezclador de audio no disponible');
            return;
        }
        restartTimer = setTimeout(start, restartDelays[attempts++]);
    }

    function start() {
        if (closing) return;
        let child;
        try {
            child = launch(path.join(__dirname, 'audio-mixer.js'), [directory], {
                stdio: ['ignore', 'ignore', 'ignore', 'ipc']
            });
        } catch (_) { retry(); return; }
        const peer = worker = { child, ready: false, sending: false };
        const deadline = setTimeout(() => child.kill('SIGKILL'), 4000);
        peer.ended = new Promise(resolve => {
            function exited() {
                if (worker !== peer) return;
                clearTimeout(deadline);
                worker = null;
                // Node removes its socket on graceful close. A crashed worker
                // can leave it on disk, so remove it before launching another.
                reaped = new Promise(done => fs.unlink(address, () => done()));
                reaped.then(() => {
                    if (peer.ready && Date.now() - peer.readyAt >= 5000) attempts = 0;
                    resolve();
                    retry();
                });
            }
            // With IPC and ignored stdio, an explicit disconnect can
            // produce exit without close on both Node 8 and later runtimes.
            child.once('exit', exited);
            child.on('error', () => { if (!child.pid) exited(); });
        });
        child.on('message', value => {
            if (worker !== peer || closing || !value) return;
            if (value.path === address && !peer.ready) {
                clearTimeout(deadline);
                peer.ready = true;
                peer.readyAt = Date.now();
                latest = policy.snapshot();
                restrictions = null;
                flush();
            } else if (/^audio-(focus-(lost|read|error)|alsa|open|unavailable|format|write|pipe|stall|timeout|slow-device)$/.test(value.status)) {
                log.warn('BMWLauncher: salida de audio: ' + value.status);
            }
        });
        if (child.connected) child.send({ config }, () => {});
    }

    start();
    return {
        update: policy.update,
        snapshot: policy.snapshot,
        outlet(source, playback) {
            if (!playback) return playback;
            return Object.assign({}, playback, { bmwFocus: false, handshake: true, mix: { path: address, source } });
        },
        close() {
            if (closing) return closing;
            clearTimeout(restartTimer);
            const peer = worker;
            closing = (peer ? peer.ended : reaped).then(() => new Promise(resolve => fs.rmdir(directory, () => resolve())));
            if (peer) {
                if (peer.child.connected) peer.child.disconnect();
                const fuse = setTimeout(() => peer.child.kill('SIGKILL'), 25000);
                peer.ended.then(() => clearTimeout(fuse));
            }
            return closing;
        }
    };
}

module.exports = { createAudioOrchestrator };
