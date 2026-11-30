'use strict';

const { spawn } = require('node:child_process');

// Only the Windows preview encodes the selected channel's decoded PCM for HTML audio.
function playback(ffmpeg, send) {
    const args = ['-nostdin', '-hide_banner', '-loglevel', 'error', '-f', 's16le', '-ar', '48000', '-ac', '2',
        '-i', 'pipe:0', '-c:a', 'libmp3lame', '-b:a', '128k', '-write_xing', '0', '-id3v2_version', '0',
        '-flush_packets', '1', '-f', 'mp3', 'pipe:1'];
    let current;
    return {
        ffmpeg, preview: true, audio: { command: ffmpeg, args },
        spawnProcess(file, argv, options) {
            if (argv !== args) return spawn(file, argv, options);
            const encoder = spawn(file, argv, { ...options, stdio: ['pipe', 'pipe', 'pipe'] });
            current = encoder;
            encoder.stdout.on('data', bytes => {
                if (current !== encoder || encoder.killed) return;
                encoder.stdout.pause();
                send({ type: 'tdt-mp3', bytes }, () => encoder.stdout.resume());
            });
            encoder.once('close', () => { if (current === encoder) current = undefined; });
            return encoder;
        }
    };
}

function listeners() {
    const clients = new Set();
    return {
        connect(res) {
            if (clients.size >= 4) {
                res.writeHead(503).end();
                return;
            }
            res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store', 'Accept-Ranges': 'none' });
            res.flushHeaders();
            clients.add(res);
            res.once('close', () => clients.delete(res));
        },
        publish(message) {
            if (!message || message.type !== 'tdt-mp3' || !Buffer.isBuffer(message.bytes)) return;
            for (const client of clients) {
                // A slow tab must not stall the channel or accumulate an audio history.
                if (!client.write(message.bytes) && client.writableLength > 64 * 1024) {
                    clients.delete(client);
                    client.destroy();
                }
            }
        }
    };
}
module.exports = { playback, listeners };
