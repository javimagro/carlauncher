'use strict';

const net = require('net');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');
const { sources } = require('./audio-policy');

function createOutlet(mix) {
    const peer = new EventEmitter();
    let wire, retry, stopped = false, draining = false, attempts = 0;
    peer.stdout = new PassThrough();
    peer.stderr = new PassThrough();
    peer.exitCode = null;
    peer.stdin = new EventEmitter();

    function ended(failed) {
        if (stopped) return;
        stopped = true;
        clearTimeout(retry);
        peer.exitCode = failed ? 1 : 0;
        peer.stdout.end();
        peer.stderr.end();
        peer.emit('close', peer.exitCode);
    }
    function connect() {
        let connected = false, retriable = false;
        wire = net.connect(mix.path, () => {
            connected = true;
            wire.write(Buffer.from([sources.indexOf(mix.source)]));
        });
        wire.pipe(peer.stdout, { end: false });
        wire.on('drain', () => peer.stdin.emit('drain'));
        wire.on('error', error => {
            retriable = !connected && ['ENOENT', 'ECONNREFUSED'].includes(error.code) && attempts++ < 10;
            if (!retriable && !stopped) peer.emit('error');
        });
        wire.on('close', failed => {
            if (stopped) return;
            if (retriable) retry = setTimeout(connect, 100);
            else ended(failed);
        });
    }

    peer.kill = () => { if (wire) wire.destroy(); ended(false); };
    peer.stdin.write = bytes => {
        if (!wire || wire.destroyed) throw new Error('OUTPUT_CLOSED');
        const size = Buffer.alloc(4);
        size.writeUInt32LE(bytes.length, 0);
        return wire.write(Buffer.concat([size, bytes]));
    };
    peer.stdin.end = () => {
        if (!wire || wire.destroyed || draining) return;
        draining = true;
        wire.write(Buffer.alloc(4));
    };
    connect();
    return peer;
}

module.exports = createOutlet;
