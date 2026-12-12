'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { fork } = require('node:child_process');
const { EventEmitter, once } = require('node:events');
const { PassThrough } = require('node:stream');
const { gzipSync } = require('node:zlib');
const { setTimeout: delay } = require('node:timers/promises');
const { createRadioUI, playerLayout, listLayout } = require('../../native/javi-carlab/radio-ui');
const { loadCatalog } = require('../../native/javi-carlab/radio-catalog');
const { guideParser, createRadioGuide } = require('../../native/javi-carlab/radio-guide');
const { createRadioPlayer } = require('../../native/javi-carlab/radio-player');
const { playStream } = require('../../native/javi-carlab/radio-stream');
const { createPhotoLoader } = require('../../native/javi-carlab/photo-loader');
const { createDriveHub } = require('../../native/javi-carlab/drivehub-state');

const stations = [
    { id: 'one', name: 'Onda Cero', groups: ['popular'], epg: 'OndaCero.Radio' },
    { id: 'two', name: 'LOS40', groups: ['popular', 'music'] },
    { id: 'three', name: 'Radio MARCA', groups: ['sports'] }
];
for (const station of stations) station.streams = ['https://radio.example/' + station.id];

async function until(condition, timeout = 10000) {
    const end = Date.now() + timeout;
    while (!condition() && Date.now() < end) await delay(15);
    assert(condition());
}

function setup(options = {}) {
    const plays = [], stops = [];
    const radio = createRadioUI(Object.assign({
        radioCatalog: () => stations,
        radioPlayer: { play(station, changed) { plays.push({ station, changed }); }, stop() { stops.push(true); } }
    }, options));
    return { radio, plays, stops };
}

test('loads DriveHub catalog and decodes the indexed station logo in the real image worker', async () => {
    const catalog = await loadCatalog();
    assert.equal(catalog.length, 486);
    assert.equal(new Set(catalog.map(s => s.id)).size, catalog.length);
    assert(catalog.every(s => s.streams.length && s.streams.every(url => /^https?:\/\//.test(url))));
    const station = catalog.find(s => s.name === 'Onda Cero');
    assert(station.logo && station.epg && station.groups.includes('popular'));
    const photo = createPhotoLoader();
    const { radio } = setup({ radioCatalog: () => [station], photo: photo.load });
    try {
        await until(() => !radio.state.loading);
        radio.update(Date.now(), true);
        await until(() => !!radio.stationImage(station));
    } finally { photo.close(); await radio.close(); }
});

test('filter groups combine, favorites are exclusive and the last station and filters survive a restart', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'radio-ip-'));
    const radioFile = path.join(dir, 'radio-ip.json');
    const { radio, plays } = setup({ radioFile });
    const w = 386, h = 468;
    try {
        await until(() => !radio.state.loading);
        radio.update(100, true);
        radio.touch(35, 75, w, h);
        radio.filter(2); radio.filter(3);
        assert.deepEqual(radio.rows().map(s => s.id), ['two', 'three']);
        radio.toggleFavorite(stations[2]);
        radio.filter(0);
        assert.deepEqual(radio.rows().map(s => s.id), ['three']);
        const layout = listLayout(w, h, radio.rows().length);
        assert(Math.abs(layout.rowTop - layout.rowsStart -
            (layout.rowsEnd - (layout.rowTop + layout.rowStep))) <= 1);
        radio.touch(w - 45, layout.rowTop + 29, w, h);
        assert.equal(radio.rows().length, 0);
        radio.toggleFavorite(stations[2]);
        radio.press(false);
        assert.equal(plays[0].station.id, 'three');
        assert.equal(radio.state.mode, 'playing');
        await radio.close();
        const restored = setup({ radioFile }).radio;
        try {
            await until(() => !restored.state.loading);
            assert.deepEqual(restored.state.filters, ['favorites']);
            assert.deepEqual(restored.rows().map(s => s.id), ['three']);
            assert.equal(restored.state.station.id, 'three');
        } finally { await restored.close(); }
    } finally { await radio.close(); await fs.rm(dir, { recursive: true, force: true }); }
});

test('radio keeps logo playback and relocated actions while the former controls cannot skip', async t => {
    const { radio, plays } = setup({ autoStartRadio: true });
    t.after(() => radio.close());
    await until(() => !radio.state.loading);
    const w = 386, h = 512, layout = playerLayout(w, h);
    const tap = box => radio.touch(box.x + box.w / 2, box.y + box.h / 2, w, h);
    radio.update(100, true);
    plays[0].changed('playing');
    const station = radio.state.station;

    tap(layout.logo);
    assert.equal(radio.state.status, 'paused');
    tap(layout.logo);
    plays[1].changed('playing');
    assert.equal(radio.state.status, 'playing');
    tap(layout.favorite);
    assert.equal(radio.favorite(station), true);
    radio.touch(35, 75, w, h);
    assert.equal(radio.state.mode, 'list');
    tap(listLayout(w, h, radio.rows().length).back);
    radio.press(false);
    assert.equal(radio.state.mode, 'list');
    radio.back();

    radio.touch(40, h - 32, w, h);
    assert.equal(radio.state.station, station);
    assert.equal(plays.length, 2);
    radio.back();
    radio.skip(1);
    assert.notEqual(radio.state.station, station);
    assert.equal(plays.length, 3);
});

test('radio exposes the fifth row and scrolls the sixth into focus, then returns through the header arrow', async t => {
    const catalog = stations.concat(stations.map(s => ({ ...s, id: s.id + '-2' })));
    const { radio, plays } = setup({ radioCatalog: () => catalog });
    t.after(() => radio.close());
    await until(() => !radio.state.loading);
    radio.update(100, true);
    radio.open();
    assert.deepEqual(radio.visibleStations(), catalog.slice(0, 5));
    for (let i = 0; i < 4; i++) radio.rotate(1);
    assert.equal(radio.state.index, 4);
    assert.equal(radio.state.top, 0);
    radio.rotate(1);
    assert.equal(radio.state.index, 5);
    assert.deepEqual(radio.visibleStations(), catalog.slice(1));
    const w = 386, h = 512, layout = listLayout(w, h, catalog.length);
    radio.touch(w - 43, layout.rowTop + 4.5 * layout.rowStep, w, h);
    assert(radio.favorite(catalog[5]));
    assert.equal(plays.length, 0);
    for (let i = 0; i < 5; i++) radio.rotate(-1);
    radio.tilt(-1);
    radio.tilt(-1);
    radio.press(false);
    assert.equal(radio.state.mode, 'playing');
    assert.equal(plays.length, 0);
});

test('radio starts only when eligible, plays across cards, and ignores cancelled generations', async () => {
    const { radio, plays } = setup({ autoStartRadio: true });
    try {
        await until(() => !radio.state.loading);
        radio.update(100, true, false);
        assert.equal(plays.length, 0);
        radio.update(110, true, true);
        plays[0].changed('playing');
        radio.update(200, true, true); radio.update(300, true, true);
        assert(radio.levels.some(level => level > .025));
        radio.update(400, false, true);
        assert.equal(plays.length, 1);
        assert.equal(radio.state.status, 'playing');
        radio.update(500, false, false);
        plays[0].changed('playing');
        assert.equal(radio.state.status, 'paused');
        radio.update(600, false, true);
        assert.equal(plays.length, 2);
        radio.togglePlayback();
        radio.update(700, true, false); radio.update(800, true, true);
        assert.equal(plays.length, 2);
        radio.togglePlayback();
        assert.equal(plays.length, 3);
    } finally { await radio.close(); }
});

test('mando navigates the carousel, then the list and favorites, and skip follows the filter with wraparound', async () => {
    const { radio, plays } = setup();
    try {
        await until(() => !radio.state.loading);
        const panel = createDriveHub(() => {}, Date.now, null, radio);
        radio.update(0, true);
        panel.controller({ knob: 0, press: 0, tilt: 0 });
        panel.controller({ knob: 1, press: 0, tilt: 0 });
        assert.equal(panel.state.selected, 1);
        radio.open();
        radio.tilt(-1);
        assert.equal(radio.state.filterFocus, 0);
        radio.rotate(1);
        radio.press(false);
        assert.deepEqual(radio.state.filters, ['popular']);
        radio.tilt(1);
        assert.equal(radio.state.filterFocus, -1);
        panel.controller({ knob: 2, press: 0, tilt: 0 });
        assert.equal(panel.state.selected, 1);
        assert.equal(radio.state.index, 1);
        radio.press(true);
        assert(radio.favorite(stations[1]));
        radio.press(false);
        assert.equal(plays[0].station.id, 'two');
        radio.setFilters(['popular']);
        radio.skip(1);
        assert.equal(plays[1].station.id, 'one');
    } finally { await radio.close(); }
});

test('a late photo after hiding is released and is requested again upon return', async () => {
    const station = { ...stations[0], logo: [0, 100] };
    const pending = [];
    const { radio } = setup({ radioCatalog: () => [station], photo: (...args) =>
        new Promise(resolve => pending.push({ resolve, current: args.at(-1) })) });
    try {
        await until(() => !radio.state.loading);
        radio.update(100, true); radio.update(120, false);
        assert(!pending[0].current());
        const { makeImage } = require('../../native/javi-carlab/vendor/kit_record');
        pending[0].resolve(makeImage(1, 1, Buffer.alloc(4)));
        await delay(0);
        assert.equal(radio.stationImage(station), undefined);
        radio.update(150, true);
        assert.equal(pending.length, 2);
    } finally { await radio.close(); }
});

test('guide reads offsets across midnight, handles missing stop and decodes the compressed feed in isolation', async () => {
    const now = Date.now();
    const format = (offset) => new Date(now + offset).toISOString().slice(0, 19).replace(/\D/g, '') + ' +0000';
    const xml = '<tv><programme channel="OndaCero.Radio" start="' + format(-60000) +
        '"><title>Noticias &amp; trÃ¡fico</title></programme><programme channel="OndaCero.Radio" start="' + format(60000) +
        '" stop="' + format(3600000) + '"><title>Deporte</title></programme></tv>';
    const parser = guideParser(Date.parse('2026-12-11T00:00:00+01:00'));
    parser.write('<tv><programme start="20261210235900 +0100" stop="20261211000100 +0100" channel="r"><title>Directo</title></programme></tv>');
    const item = parser.finish().r[0];
    assert.equal(item.end - item.start, 120000);

    const refreshed = new EventEmitter();
    const guide = createRadioGuide(async () => gzipSync(xml), () => refreshed.emit('ready'));
    const ready = once(refreshed, 'ready');
    guide.update(now, true);
    await ready;
    const show = guide.programme(stations[0], now);
    assert.equal(show.name, 'Noticias & trÃ¡fico');
    assert.equal(show.end - show.start, 120000);
    guide.update(now, false);
});

test('a proxy resolving after a retune is closed without spawning its decoder', async () => {
    const pending = [], children = [];
    class Worker extends EventEmitter {
        connected = true;
        send(options) { this.options = options; }
        disconnect() { this.connected = false; this.emit('close'); }
    }
    const radio = createRadioPlayer({ audio: {}, proxy: (owner, streams) =>
        new Promise(resolve => pending.push({ owner, streams, resolve })),
    fork: () => { const child = new Worker(); children.push(child); return child; } });
    try {
        radio.play(stations[0], () => {});
        await until(() => pending.length === 1);
        radio.play(stations[1], () => {});
        await until(() => pending.length === 2);
        assert(pending[0].owner.cancelled);
        let closed = false;
        pending[0].resolve({ close() { closed = true; } });
        pending[1].resolve({ url: 'http://localhost:23', close() {} });
        await until(() => children.length === 1);
        assert(closed);
        assert.deepEqual(children[0].options.streams, stations[1].streams);
    } finally { await radio.stop(); }
});

test('stopping an actual worker after IPC disconnect lets the next selection start', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'radio-ip-worker-'));
    const worker = path.join(dir, 'worker.js');
    await fs.writeFile(worker, "process.on('message', () => process.send('playing')); process.on('disconnect', () => process.exit(0));");
    const player = createRadioPlayer({ audio: {}, fork: (_, args, options) => fork(worker, args, options) });
    try {
        for (const station of stations.slice(0, 2)) {
            let playing = false;
            player.play(station, status => { if (status === 'playing') playing = true; });
            await until(() => playing);
            await player.stop();
        }
    } finally { await player.stop(); await fs.rm(dir, { recursive: true, force: true }); }
});

test('an alternate stream is selected after decoder failure and confirms only once PCM reaches the sink', async () => {
    const children = [], states = [];
    let submittedBytes = 0;
    function spawn(command, args) {
        const child = new EventEmitter();
        child.stdout = new PassThrough();
        child.kill = () => setImmediate(() => child.emit('close'));
        children.push({ child, args });
        return child;
    }
    const player = playStream({ streams: ['http://radio.example/broken', 'https://radio.example/live.m3u8'],
        ffmpeg: 'ffmpeg', audio: {}, network: { uid: 1001, url: 'http://localhost:23' }, caFile: 'ca.pem' },
    state => states.push(state), spawn, pcm => {
        pcm.on('data', bytes => { submittedBytes += bytes.length; });
        return { stats: () => ({ submittedBytes }), close() {} };
    });
    try {
        children[0].child.emit('exit', 1);
        await until(() => children.length === 2);
        assert.deepEqual(states, ['connecting', 'reconnecting']);
        const active = children[1];
        assert(active.args.includes('https://radio.example/live.m3u8'));
        assert(active.args.includes('-http_proxy') && active.args.includes('0:a:0'));
        active.child.stdout.write(Buffer.alloc(1920));
        assert.deepEqual(states, ['connecting', 'reconnecting', 'playing']);
    } finally { await player.close(); }
});

test('silent radio monitoring waits for decoded PCM with no audio device', async () => {
    const states = [], child = new EventEmitter();
    child.stdout = new PassThrough();
    child.kill = () => setImmediate(() => child.emit('close'));
    const player = playStream({ streams: ['https://radio.example/live'], ffmpeg: 'ffmpeg', audio: { monitorOnly: true } },
        state => states.push(state), () => child, () => assert.fail('an audio device must not be opened'));
    try {
        assert.deepEqual(states, ['connecting']);
        child.stdout.write(Buffer.alloc(1920));
        assert.deepEqual(states, ['connecting', 'playing']);
    } finally { await player.close(); }
});

test('radio IP is packaged and the OAP can only observe the native media source', async () => {
    const root = path.join(__dirname, '../..');
    const native = require('../../native/javi-carlab/component.json');
    const oap = require('../../apps/javi_carlauncher/mgu-app.json');
    assert(!oap.modules.some(name => name.startsWith('radio')));
    const { proxies } = JSON.parse(await fs.readFile(path.join(root, 'apps/javi_carlauncher/package/manifest.json'), 'utf8'));
    assert(!Object.keys(proxies).some(name => name.includes('TunerFmAmDab')));
    assert.deepEqual(proxies['de.bmw.infotainment.entertainment.mediasource.MediaSource'], {
        instances: ['1'], attributes: { sources: 'r', activeSourceId: 'rs' }
    });
    for (const name of ['radio-catalog.js', 'radio-catalog.json.gz', 'radio-logos.bin', 'radio-guide.js', 'radio-player.js',
        'radio-stream.js', 'radio-ui.js', 'radio-view.js']) {
        assert(native.files.some(file => file.path === name && file.from === name));
        await fs.access(path.join(root, 'native/javi-carlab', name));
    }
});
