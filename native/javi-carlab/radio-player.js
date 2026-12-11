'use strict';

const path = require('path');
const { fork } = require('child_process');
const { EventEmitter } = require('events');

function createRadioPlayer(options) {
    let active;
    let retiring = Promise.resolve();
    function stop() {
        const job = active;
        if (!job) return retiring;
        active = null;
        job.owner.cancelled = true;
        job.owner.emit('cancel');
        if (job.network) job.network.close();
        if (job.child) {
            const child = job.child;
            const deadline = setTimeout(() => child.kill('SIGKILL'), 25000);
            retiring = job.ended.then(() => clearTimeout(deadline));
            if (child.connected) child.disconnect();
        }
        return retiring;
    }
    return {
        stop,
        play(station, changed) {
            stop();
            if (!options || !options.audio) { changed('audio-error'); return; }
            const job = { owner: new EventEmitter() };
            active = job;
            changed('connecting');
            retiring.then(() => {
                if (active !== job) return null;
                return options.proxy ? options.proxy(job.owner, station.streams) : {};
            }).then(network => {
                if (active !== job) { if (network && network.close) network.close(); return; }
                job.network = network.close ? network : null;
                const child = (options.fork || fork)(path.join(__dirname, 'radio-stream.js'), [], {
                    stdio: ['ignore', 'ignore', 'ignore', 'ipc']
                });
                job.child = child;
                job.ended = new Promise(resolve => {
                    // A parent-initiated IPC disconnect can omit 'close' on Windows.
                    child.once('exit', resolve);
                    child.once('error', resolve);
                    child.once('close', resolve);
                });
                child.on('message', state => {
                    if (active !== job) return;
                    if (state === 'playing' || state === 'reconnecting') changed(state);
                    if (state === 'audio-error' || state === 'stream-error' || state === 'interrupted') fail(state);
                });
                child.once('error', () => fail('audio-error'));
                child.once('exit', () => fail('stream-error'));
                child.send({
                    streams: station.streams, ffmpeg: options.ffmpeg, audio: options.audio, caFile: options.caFile,
                    network: job.network && { uid: network.uid, url: network.url }
                }, error => { if (error) fail('audio-error'); });
            }).catch(() => fail('offline'));
            function fail(state) {
                if (active !== job) return;
                stop();
                changed(state);
            }
        }
    };
}

module.exports = { createRadioPlayer };
