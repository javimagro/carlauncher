'use strict';

const fs = require('fs');
const EventEmitter = require('events');
const device = '/dev/dri/renderD128';
const videoGroup = 44; // Group verified for the MGU21 render node in the i4.

function deviceGroup() {
    return new Promise(resolve => fs.lstat(device, (err, stat) => resolve(
        !err && stat.isCharacterDevice() && stat.gid === videoGroup && (stat.mode & 0o060) === 0o060 ? videoGroup : null)));
}

// The network process keeps the app UID/GID. Only this pipe-only decoder gets
// the render node's group. No URL, proxy secret or network protocol reaches it.
function decodeNv12(transport, spawn, executable, uid, gid, w, h, fps) {
    const pair = new EventEmitter();
    const filter = 'fps=' + fps + ',scale_vaapi=w=' + w + ':h=' + h +
        ':force_original_aspect_ratio=decrease:force_divisible_by=2:reset_sar=1:format=nv12:out_color_matrix=bt709:out_range=limited' +
        ',hwdownload,format=nv12,pad=' + w + ':' + h + ':(ow-iw)/2:(oh-ih)/2';
    const args = ['-nostdin', '-hide_banner', '-loglevel', 'error', '-init_hw_device', 'vaapi=tdt:' + device,
        '-hwaccel', 'vaapi', '-hwaccel_device', 'tdt', '-hwaccel_output_format', 'vaapi',
        '-max_pixels', String(1920 * 1088), '-threads', '1', '-filter_threads', '1', '-protocol_whitelist', 'pipe',
        '-f', 'mpegts', '-i', 'pipe:0', '-map', '0:v:0', '-an', '-vf', filter,
        '-pix_fmt', 'nv12', '-f', 'rawvideo', 'pipe:1'];
    let hardware;
    try {
        hardware = spawn(executable, args, { uid, gid, env: { LANG: 'C' }, stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (err) {
        // A synchronous spawn failure still leaves the demuxer owned by the caller.
        transport.gpuFailure = 'helper';
        process.nextTick(() => transport.emit('error', err));
        return transport;
    }
    pair.stdout = hardware.stdout;
    pair.stderr = transport.stderr;
    pair.stdio = [null, pair.stdout, pair.stderr, transport.stdio[3]];
    pair.exitCode = null;
    let inputEnded = false, upstreamDone = false, hardwareDone = false, upstreamCode, hardwareCode, tail = '', stopped = false;
    function finish() {
        if (!upstreamDone || !hardwareDone) return;
        pair.exitCode = upstreamCode || hardwareCode || 0;
        pair.emit('close', pair.exitCode);
    }
    pair.kill = signal => {
        stopped = true;
        transport.stdout.unpipe(hardware.stdin);
        hardware.stdin.destroy();
        transport.stdout.resume();
        if (!upstreamDone) transport.kill(signal);
        if (!hardwareDone) hardware.kill(signal);
    };
    // EPIPE follows a decoder failure. Its exit/stderr gives the actual reason.
    hardware.stdin.on('error', () => {});
    hardware.stderr.on('data', bytes => { tail = (tail + bytes.toString()).slice(-1024); });
    hardware.on('error', () => { pair.gpuFailure = 'helper'; });
    transport.on('error', err => { pair.gpuFailure = 'demux'; pair.emit('error', err); });
    transport.stdout.once('end', () => { inputEnded = true; });
    transport.once('close', code => { upstreamDone = true; upstreamCode = code; finish(); });
    hardware.once('close', (code, signal) => {
        hardwareDone = true; hardwareCode = code || (signal ? 1 : 0);
        if (hardwareCode && !stopped) {
            pair.gpuFailure = pair.gpuFailure || (/device creation|open .*renderD|VA display|vaInitialize|device set/i.test(tail)
                ? 'device' : /scale_vaapi|hwdownload|filter/i.test(tail) ? 'scale' : 'decode');
            // A rejected device/stream can close before the first network packet.
            // Let the owner perform the bounded software retry and reap both children.
            if (!upstreamDone && !inputEnded) {
                pair.emit('error', new Error('GPU_DECODER'));
            }
        }
        finish();
    });
    transport.stdout.pipe(hardware.stdin);
    return pair;
}

module.exports = { deviceGroup, decodeNv12 };
