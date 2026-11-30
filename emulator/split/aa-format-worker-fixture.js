'use strict';

// Starts the shipped playback worker in a separate process. BMW's socket,
// capture and decoder are the test doubles. IPC, timers and MGVF are real.
const fs = require('fs'), path = require('path'), EventEmitter = require('events');
const { PassThrough } = require('stream');
const { fixture } = require('./aa-format-fixture');

function monotonic() {
    const t = process.hrtime();
    return t[0] * 1000 + t[1] / 1000000;
}
function simulatedFormat(directory, options, noRestore) {
    return fixture(Object.assign({}, options, {
        clock: { now: monotonic, setTimeout, clearTimeout, setInterval, clearInterval }, noRestore,
        trace(command) { fs.appendFileSync(path.join(directory, 'bridge.log'), monotonic() + ' ' + command + '\n'); }
    })).client;
}
function spawnSimulated(file) {
    const child = new EventEmitter(), capture = file === 'capture';
    child.stdout = new PassThrough(); child.stderr = new PassThrough(); child.stdin = new PassThrough();
    child.stdin.resume();
    let timer, closed = false;
    child.kill = () => {
        if (closed) return;
        closed = true; clearInterval(timer);
        if (capture) child.stderr.write('{"type":"closed","code":"complete"}\n');
        child.stderr.end(); child.stdout.end();
        child.emit('exit', 0, null); child.emit('close', 0, null);
    };
    child.stdin.once('finish', child.kill);
    if (capture) {
        setImmediate(() => child.stderr.write('{"type":"armed"}\n'));
        timer = setInterval(() => child.stderr.write('{"type":"stats","frames":0}\n'), 250);
    } else {
        const pixels = Buffer.alloc(1168 * 580 * 3 / 2, 81);
        timer = setInterval(() => child.stdout.write(pixels), 100);
    }
    return child;
}
if (require.main === module) {
    const workerDirectory = path.dirname(process.argv[2]);
    const playback = require(path.join(workerDirectory, 'aa-player'));
    const format = require(path.join(workerDirectory, 'aa-format'));
    const createPlayer = playback.createPlayer;
    playback.createPlayer = (options, send) => createPlayer(Object.assign({}, options, { spawnProcess: spawnSimulated }), send);
    format.createFormat = options => simulatedFormat(process.argv[3], options, process.argv[4] === 'no-restore');
    require(process.argv[2]);
}
module.exports = { simulatedFormat, monotonic };
