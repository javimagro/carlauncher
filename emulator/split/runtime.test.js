'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { spawnSync } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');
const { createPhotoLoader } = require('../../native/javi-carlab/photo-loader');
const { loadPhoto } = require('../../native/javi-carlab/drivehub-data');
const { captureReason, createGateProbe } = require('../../native/javi-carlab/controller-lease');
const { createInstallation } = require('../../native/javi-carlab/installation');
const playAudio = require('../../native/javi-carlab/tdt-audio');
const { createIsolatedPlayer } = require('../../native/javi-carlab/tdt-process');
const { createTdt } = require('../../native/javi-carlab/tdtworld');
const { dropImage } = require('../../native/javi-carlab/vendor/kit_record');

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');

test('image decoding outside the UI preserves pixels and cancels obsolete queued work', async (t) => {
    const photos = createPhotoLoader();
    t.after(() => photos.close());
    let release, requested = 0;
    const first = photos.load('https://example.org/one.png', () => new Promise((resolve) => { release = resolve; }), 32, 18);
    let current = true;
    const obsolete = assert.rejects(photos.load('https://example.org/two.png', () => { requested++; return png; }, 32, 18, false, () => current), /IMAGE_CANCELLED/);
    await delay(10);
    current = false;
    release(png);
    const image = await first;
    const reference = await loadPhoto('https://example.org/one.png', async () => png, 32, 18);
    assert.deepEqual(image.data, reference.data);
    dropImage(image); dropImage(reference);
    await obsolete;
    assert.equal(requested, 0);
    await assert.rejects(photos.load('not a URL', async () => png));
});

test('audio restarts only its failed sink, drains PCM and stops bounded retries on close', async (t) => {
    const pcm = new PassThrough(), peers = [], states = [], writes = [];
    const spawn = () => {
        const peer = new EventEmitter();
        peer.stdin = new PassThrough(); peer.stdout = new PassThrough(); peer.stderr = new PassThrough();
        peer.stdin.on('data', (bytes) => writes.push(Buffer.from(bytes)));
        peer.kill = () => {};
        peers.push(peer);
        return peer;
    };
    const output = playAudio(pcm, (state) => states.push(state), null, { handshake: true, retryMs: 15, maxRetries: 1 }, spawn, { warn() {} });
    t.after(() => output.close());
    pcm.write(Buffer.alloc(4));
    peers[0].stdout.write('ready\n');
    pcm.write(Buffer.from([1, 2, 3, 4]));
    peers[0].stderr.write('tdt-pcm: stall=-11\n');
    peers[0].emit('close', 8);
    pcm.write(Buffer.alloc(9600));
    assert.equal(pcm.isPaused(), false);
    await delay(35);
    assert.equal(peers.length, 2);
    peers[1].stdout.write('ready\n');
    pcm.write(Buffer.from([5, 6, 7, 8]));
    assert.deepEqual(writes, [Buffer.from([1, 2, 3, 4]), Buffer.from([5, 6, 7, 8])]);
    peers[0].emit('close', 8); // A late old-child event must not kill the new sink.
    assert.equal(states.at(-1), 'audio-ready');
    peers[1].emit('close', 8);
    await delay(45);
    assert.equal(peers.length, 2);
    output.close();
    pcm.write(Buffer.alloc(4));
    assert.equal(peers.length, 2);
});

test('a local channel logo loads only while TDT is open and remains cached on return', async (t) => {
    const channel = { id: 'la1', name: 'La 1', epg: 'La1.TV', sources: [] };
    const tdt = createTdt({ fixture: { tdtChannels: [channel] }, get: () => assert.fail('offline channel logo') }, () => {});
    t.after(() => tdt.close());
    tdt.update(0, true);
    tdt.update(1, false);
    await delay(20);
    assert.equal(tdt.logo(channel), undefined);
    for (let i = 0; i < 60 && !tdt.logo(channel); i++) { tdt.update(2, true); await delay(10); }
    const logo = tdt.logo(channel);
    assert(logo);
    tdt.update(3, false);
    tdt.update(4, true);
    assert.equal(tdt.logo(channel), logo);
});

test('a terminal decoder failure closes the isolated worker and its proxy', async (t) => {
    let closed = 0;
    const player = createIsolatedPlayer({ video() {} }, {
        ffmpeg: path.join(os.tmpdir(), 'bmw-no-such-ffmpeg-binary'),
        proxy: async () => ({ url: 'http://127.0.0.1:1', close() { closed++; } })
    });
    t.after(() => player.stop());
    player.ready({ video: true });
    await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('decoder did not report failure')), 5000);
        player.start(['https://example.org/missing.mpd'], (state) => {
            if (state === 'unavailable' || state === 'error') { clearTimeout(timeout); resolve(); }
        });
    });
    assert.equal(closed, 1);
    assert.equal(player.frame(), undefined);
});

test('an abrupt multimedia-worker exit removes only its validated shared ring', async (t) => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'bmw-ring-owner-'));
    const ring = path.join(directory, 'mgu-video-bmwlauncher-0123456789abcdef');
    fs.writeFileSync(ring, Buffer.alloc(64));
    const peer = new EventEmitter();
    peer.stderr = new PassThrough(); peer.connected = true; peer.exitCode = 1;
    peer.send = () => {}; peer.disconnect = () => { peer.connected = false; }; peer.kill = () => {};
    const player = createIsolatedPlayer({ video() {} }, { directory, forkProcess: () => peer });
    t.after(() => { player.stop(); assert.equal(path.dirname(directory), path.resolve(os.tmpdir())); fs.rmSync(directory, { recursive: true }); });
    player.ready({ video: true });
    player.start(['https://example.org/test.mpd'], () => {});
    await delay(10);
    peer.emit('message', { type: 'video', file: ring });
    assert.deepEqual(player.frame(), { id: 1 });
    peer.emit('exit', 1);
    await delay(20);
    assert.equal(fs.existsSync(ring), false);
    assert.equal(player.frame(), undefined);
});

test('capture requires current context and yields on coverage, missing input or exit failure', () => {
    const state = { visible: true, contextAt: 1000, gate: true, returnContext: {}, ccuReady: true, screenConfirmed: true };
    assert.equal(captureReason(state, 1700), 'Captura activa');
    assert.notEqual(captureReason(state, 1801), 'Captura activa');
    for (const key of ['visible', 'gate', 'returnContext', 'ccuReady', 'screenConfirmed'])
        assert.notEqual(captureReason(Object.assign({}, state, { [key]: false }), 1100), 'Captura activa');
    assert.notEqual(captureReason(Object.assign({}, state, { exitFailed: true }), 1100), 'Captura activa');
});

test('installation and gate discovery use the actual OAP identity and invalidate a dead HMI', async (t) => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'bmw-runtime-test-'));
    t.after(() => { assert.equal(path.dirname(directory), path.resolve(os.tmpdir())); fs.rmSync(directory, { recursive: true }); });
    fs.mkdirSync(path.join(directory, 'oap_12201/security'), { recursive: true });
    fs.mkdirSync(path.join(directory, 'oap_13330/rhmiData'), { recursive: true });
    fs.writeFileSync(path.join(directory, 'oap_12201/security/uids.txt'), '13330=javi_carlauncher\n');
    fs.writeFileSync(path.join(directory, 'oap_13330/rhmiData/application.json'), JSON.stringify({ application: { name: 'javi_carlauncher', appletId: 88 } }));
    const inspect = createInstallation(directory, 'javi_carlauncher');
    assert.deepEqual(await inspect(), { uid: 13330, applet: 88 });
    fs.mkdirSync(path.join(directory, '42'));
    fs.writeFileSync(path.join(directory, '42/comm'), 'Hmi8\n');
    fs.writeFileSync(path.join(directory, '42/maps'), '10000000-10001000 r-xp 0 0 0 /var/opt/javi-ccu-gate/current/javi-ccu-gate.so\n');
    const probe = createGateProbe(directory);
    assert.equal(await probe(), true);
    fs.writeFileSync(path.join(directory, '42/comm'), 'another-process\n');
    assert.equal(await probe(), false);
    fs.unlinkSync(path.join(directory, 'oap_13330/rhmiData/application.json'));
    assert.deepEqual(await createInstallation(directory, 'javi_carlauncher')(), { uid: 13330 },
        'the data socket can use the registered UID while rebuilding RHMI');
});

test('the data socket retries the same registered UID after a transient ownership failure', () => {
    const module = { exports: {} };
    const server = new EventEmitter();
    server.listen = (endpoint, done) => done();
    server.close = () => {};
    let accept;
    const netMock = { createServer(callback) { accept = callback; return server; } };
    const changes = [];
    const fsMock = {
        lstatSync: () => ({ isSocket: () => false }),
        chmodSync() {},
        chownSync(endpoint, uid) {
            changes.push(uid);
            if (changes.length === 2) throw new Error('one failed chown');
        }
    };
    const source = fs.readFileSync(path.resolve(__dirname, '../../native/javi-carlab/controller-input.js'), 'utf8');
    vm.runInNewContext(source, { module, Buffer, require: id => id === 'fs' ? fsMock : netMock });
    const link = module.exports.listen('telemetry.sock', () => {}, assert.fail);
    assert.throws(() => link.setOwner(13330), /failed chown/);
    let rejected = false;
    accept({ destroy() { rejected = true; } });
    assert.equal(rejected, true);
    link.setOwner(13330);
    link.setOwner(13330);
    assert.deepEqual(changes, [0, 13330, 13330]);
    link.close();
});

test('installing BMWLauncher requests its ID8 controller filter and every worker is packaged', () => {
    const repository = require('../../mgu-repo.json');
    const app = repository.components.find((item) => item.id === 'javi_carlauncher');
    assert.equal(app.requires['javi-ccu-gate'], '1.1.0');
    const renderer = require('../../native/javi-carlab/component.json');
    for (const name of ['photo-loader.js', 'photo-worker.js', 'tdt-process.js', 'tdt-worker.js', 'tdt-audio.js', 'tdt-dash.js', 'tdt-dash-relay.js', 'installation.js']) {
        assert(renderer.files.some((item) => item.path === name));
        assert(fs.existsSync(path.join(__dirname, '../../native/javi-carlab', name)));
    }
});

test('the installed graphics motor loads its startup modules before connecting to the renderer', t => {
    const source = path.resolve(__dirname, '../../native/javi-carlab');
    const installed = fs.mkdtempSync(path.join(os.tmpdir(), 'bmwlauncher-installed-'));
    t.after(() => {
        assert.equal(path.dirname(installed), path.resolve(os.tmpdir()));
        fs.rmSync(installed, { recursive: true, force: true });
    });
    const manifest = require(path.join(source, 'component.json'));
    for (const file of manifest.files) {
        const destination = path.join(installed, file.path);
        fs.mkdirSync(path.dirname(destination), { recursive: true });
        fs.copyFileSync(path.join(source, file.from || file.path), destination);
    }

    // Stop at the first device-only dependency, after the startup imports.
    const program = `
        const Module = require('module'), load = Module._load, renderer = {};
        Module._load = function (id) {
            if (id === '/var/opt/mgu-render/current/mgu_render_client.js') throw renderer;
            return load.apply(this, arguments);
        };
        try {
            require(process.argv[1]);
            throw new Error('The motor did not reach the renderer');
        } catch (error) {
            if (error !== renderer) throw error;
        }
    `;
    // Give cold subprocesses time to read the installed modules on Windows.
    const result = spawnSync(process.execPath, ['-e', program, path.join(installed, 'service.js')], {
        encoding: 'utf8', env: { ...process.env, JAVI_DRIVEHUB_TALL: '0' }, timeout: 15000
    });
    if (result.error) throw result.error;
    assert.equal(result.status, 0, result.stderr);
});
