'use strict';

const fs = require('fs');
const net = require('net');

function consume(receive) {
    let partial = Buffer.alloc(0);
    return (chunk) => {
        // A stream can coalesce valid writes. Only the unfinished frame survives this call.
        const bytes = partial.length ? Buffer.concat([partial, chunk]) : chunk;
        let i = 0;
        for (; i + 4 <= bytes.length; i += 4) {
            const knob = bytes.readUInt16BE(i), press = bytes[i + 2], tilt = bytes[i + 3];
            if (knob === 0xffff && press === 0xfe) {
                if (tilt === 1 || tilt === 2) receive({ skip: tilt === 1 ? -1 : 1 });
                else if (tilt === 3) receive({ back: true });
                else if (tilt === 4) receive({ rotarySubscribed: true });
            } else receive({ knob, press, tilt });
        }
        partial = Buffer.from(bytes.slice(i));
        return true;
    };
}

function listen(endpoint, receive, stopped, readFrom = consume, disconnected = () => {}) {
    let owner = 0;
    let appliedOwner;
    let peer;
    let ready = false;
    try {
        if (fs.lstatSync(endpoint).isSocket()) fs.unlinkSync(endpoint);
    } catch (err) { if (err.code !== 'ENOENT') throw err; }

    function restrict() {
        fs.chmodSync(endpoint, 0o600);
        fs.chownSync(endpoint, owner, 0);
        appliedOwner = owner;
    }
    function dropPeer() {
        if (!peer) return;
        peer.destroy();
        peer = undefined;
        disconnected();
    }
    const server = net.createServer((socket) => {
        if (appliedOwner !== owner) { socket.destroy(); return; }
        dropPeer();
        peer = socket;
        const read = readFrom(receive);
        socket.on('data', (chunk) => { if (peer !== socket || !read(chunk)) socket.destroy(); });
        socket.on('error', () => {});
        socket.on('close', () => {
            if (peer !== socket) return;
            peer = undefined;
            disconnected();
        });
    });
    server.on('error', stopped);
    server.listen(endpoint, () => {
        ready = true;
        try { restrict(); } catch (err) { stopped(err); }
    });
    return {
        send(message) {
            if (!peer || peer.destroyed || peer.bufferSize || typeof message !== 'string' || Buffer.byteLength(message) > 65536) return false;
            peer.write(message, 'utf8');
            return true;
        },
        setOwner(uid) {
            if (uid !== owner) {
                owner = uid;
                dropPeer();
            }
            if (ready && owner !== appliedOwner) restrict();
        },
        close() { dropPeer(); server.close(); }
    };
}

module.exports = { consume, listen };
