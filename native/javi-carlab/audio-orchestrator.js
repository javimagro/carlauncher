'use strict';

const fs = require('fs');
const path = require('path');
const { fork } = require('child_process');
const { createAudioPolicy } = require('./audio-policy');

function createAudioOrchestrator(base, config, log) {
    const directory = fs.mkdtempSync(path.join(base, 'mix-'));
    const address = path.join(directory, 'audio.sock');
    const worker = fork(path.join(__dirname, 'audio-mixer.js'), [directory], {
        stdio: ['ignore', 'ignore', 'ignore', 'ipc']
    });
    let ready = false, closing = false, sent = false, latest;
    const ended = new Promise(resolve => {
        worker.once('exit', resolve);
        worker.once('error', resolve);
    }).then(() => {
        fs.unlink(address, () => fs.rmdir(directory, () => {}));
        if (!closing) log.warn('BMWLauncher: mezclador de audio no disponible');
    });
    function flush() {
        if (!ready || sent || !latest || closing || !worker.connected) return;
        sent = true;
        const policy = latest;
        latest = null;
        worker.send({ policy }, () => { sent = false; flush(); });
    }
    const policy = createAudioPolicy(value => { latest = value; flush(); });
    worker.on('message', value => {
        if (value && value.path === address) { ready = true; flush(); }
        else if (!closing && value && /^audio-(focus-(lost|read|error)|alsa|open|unavailable|format|write|pipe|stall|timeout)$/.test(value.status))
            log.warn('BMWLauncher: salida de audio: ' + value.status);
    });
    worker.send({ config }, () => {});
    return {
        update: policy.update,
        snapshot: policy.snapshot,
        outlet(source, playback) {
            if (!playback) return playback;
            return Object.assign({}, playback, { bmwFocus: false, handshake: true, mix: { path: address, source } });
        },
        close() {
            if (closing) return ended;
            closing = true;
            if (worker.connected) worker.disconnect();
            const fuse = setTimeout(() => worker.kill('SIGKILL'), 25000);
            return ended.then(() => clearTimeout(fuse));
        }
    };
}

module.exports = { createAudioOrchestrator };
