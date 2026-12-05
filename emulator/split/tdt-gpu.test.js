const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { createPlayer } = require('../../native/javi-carlab/tdt-player');
const turn = () => new Promise(resolve => setImmediate(resolve));
const frame = Buffer.alloc(640 * 360 * 3 / 2, 42);

function setup(t, videoNv12, deviceGroup = async () => 44) {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'tdt-nv12-'));
    const calls = [], attached = [], stats = [];
    const player = createPlayer({ video: (id, file) => attached.push(file) }, {
        directory, ffmpeg: 'software', gpuDemux: 'demux', gpuDecoder: 'gpu', bufferSeconds: 0, deviceGroup,
        audio: { command: 'pcm', args: [] }, trace: true, onStats: s => stats.push(s),
        proxy: () => ({ uid: 12252, url: 'http://dummy@localhost', close() {} }), log: { warn() {} },
        spawnProcess(cmd, args, options) {
            const peer = new EventEmitter();
            const streams = Array.from({ length: 4 }, () => new PassThrough());
            Object.assign(peer, { stdin: streams[0], stdout: streams[1], stderr: streams[2], stdio: streams, exitCode: null });
            peer.kill = () => {
                if (peer.exitCode !== null) return;
                peer.exitCode = 1; process.nextTick(() => peer.emit('close', 1));
            };
            calls.push({ cmd, args, options, peer });
            return peer;
        }
    });
    t.after(() => { player.stop(); fs.rmSync(directory, { recursive: true, force: true }); });
    player.ready({ video: true, videoNv12 });
    player.start(['http://example.invalid/canal'], () => {});
    return { player, calls, attached, stats };
}

test('negotiated NV12 uses compressed video and the original PCM stream, replaces the ring on GPU loss', async t => {
    const { player, calls, attached, stats } = setup(t, true);
    await turn();
    const [input, gpu] = calls;
    assert.deepEqual(calls.map(x => x.cmd), ['demux', 'gpu']);
    assert.deepEqual([input.options.uid, input.options.gid, gpu.options.uid, gpu.options.gid], [12252, 12252, 12252, 44]);
    assert(input.args.includes('copy') && input.args.includes('mpegts') && input.args.includes('pipe:3'));
    assert(gpu.args.includes('vaapi') && gpu.args.includes('nv12') && gpu.args.some(arg => arg.includes('scale_vaapi=')));
    assert(!gpu.args.some(arg => arg.includes('http')));
    input.peer.stdout.write(Buffer.from('transport'));
    assert.equal(gpu.peer.stdin.read().toString(), 'transport');
    gpu.peer.stdout.write(frame);
    const old = attached[0];
    const data = fs.readFileSync(old);
    assert.equal(data.readUInt32LE(36), 1);
    assert.equal(data.readUInt32LE(16), 1);
    assert.equal(data[64 + frame.length * data.readUInt32LE(20)], 42);
    gpu.peer.stderr.write('scale_vaapi failure');
    gpu.peer.emit('close', 1);
    await turn();
    assert.deepEqual(calls.map(x => x.cmd), ['demux', 'gpu', 'software']);
    assert.equal(input.peer.exitCode, 1);
    assert(fs.existsSync(old));
    assert(calls[2].args.includes('yuv420p') && calls[2].args.includes('pipe:3'));
    gpu.peer.stdout.write(frame); // late frame from failed attempt
    assert.equal(fs.readFileSync(old).readUInt32LE(16), 1);
    calls[2].peer.stdout.write(frame);
    assert.equal(fs.existsSync(old), false);
    assert.equal(fs.readFileSync(attached[1]).readUInt32LE(36), 0);
    player.stop();
    assert.equal(stats[0].backend, 'vaapi');
    assert.equal(stats[stats.length - 1].gpuFallback, 'scale');
});

test('an older renderer, absent device or cancelled probe never starts the GPU helper', async t => {
    for (const [cap, group] of [[false, 44], [true, null]]) {
        const { player, calls } = setup(t, cap, async () => group);
        await turn();
        assert.deepEqual(calls.map(x => x.cmd), ['software']);
        assert(calls[0].args.includes('yuv420p'));
        player.stop();
    }
    let finish;
    const { player, calls } = setup(t, true, () => new Promise(resolve => { finish = resolve; }));
    await turn(); player.stop(); finish(44); await turn();
    assert.equal(calls.length, 0);
});

test('a missing helper falls back once and cancellation closes a live hardware pair', async t => {
    const { player, calls } = setup(t, true);
    await turn();
    calls[1].peer.emit('error', Object.assign(new Error('missing'), { code: 'ENOENT' }));
    calls[1].peer.emit('close', -2);
    await turn();
    assert.deepEqual(calls.map(x => x.cmd), ['demux', 'gpu', 'software']);
    assert(calls[2].args.includes('pipe:3'));
    player.stop();
    const live = setup(t, true);
    await turn(); live.player.stop();
    assert(live.calls.every(x => x.peer.exitCode !== null));
});

test('an unsupported channel codec retries the same source with audio using the software decoder', async t => {
    const { player, calls, stats } = setup(t, true);
    await turn();
    const [input, gpu] = calls;
    input.peer.stderr.write('Codec hevc (173) is not supported by the bitstream filter h264_mp4toannexb');
    input.peer.stdout.end();
    await turn();
    input.peer.emit('close', 1);
    gpu.peer.emit('close', 1);
    await turn();
    assert.deepEqual(calls.map(x => x.cmd), ['demux', 'gpu', 'software']);
    assert(calls[2].args.includes('http://example.invalid/canal') && calls[2].args.includes('pipe:3'));
    player.stop();
    assert.equal(stats[stats.length - 1].gpuFallback, 'codec');
});
