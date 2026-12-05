'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { setTimeout: delay } = require('node:timers/promises');
const catalog = require('../../native/javi-carlab/tdt-catalog');
const { createPlayer, createRing } = require('../../native/javi-carlab/tdt-player');
const { createTdt, layout } = require('../../native/javi-carlab/tdtworld');
const { resolve } = require('../../native/javi-carlab/tdt-logos');
const { Recorder, makeImage } = require('../../native/javi-carlab/vendor/kit_record');
const { drawHome } = require('../../native/javi-carlab/drivehub-view');
const { cards, width, height, viewport, createDriveHub } = require('../../native/javi-carlab/drivehub-state');

const first = { id: 'la1', epg: 'La1.TV', name: 'La 1', group: 'Generalistas', sources: ['https://example.com/uno.m3u8'] };
const second = { id: 'la2', epg: 'La2.TV', name: 'La 2', group: 'Generalistas', sources: ['https://example.com/dos.mpd'] };
const goodPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');

function int(n) {
    const bytes = Buffer.alloc(4);
    bytes.writeInt32BE(n);
    return bytes;
}

function time(n) {
    const bytes = Buffer.alloc(8);
    bytes.writeBigInt64BE(BigInt(n));
    return bytes;
}

function string(value) {
    const bytes = Buffer.from(value);
    return Buffer.concat([int(bytes.length), bytes]);
}

async function eventually(condition) {
    for (let i = 0; i < 60; i++) {
        if (condition()) return;
        await delay(20);
    }
    assert.ok(condition(), 'Timed out waiting for TDTWorld');
}

test('catalogues accept direct HLS and DASH, preserving programme aliases and time-keyed fanart', async () => {
    const json = { countries: [{ name: 'Spain', ambits: [{ name: 'Generalistas', channels: [{
        name: 'La 1', epg_id: 'La1.TV', options: [
            { format: 'youtube', url: 'https://example.com/live' },
            { format: 'm3u8', url: 'https://example.com/play?id=[DEVICE_ID]' },
            { format: 'm3u8', url: 'https://example.com/uno.m3u8' }
        ]
    }] }] }] };
    assert.deepEqual(catalog.parseCatalog(JSON.stringify(json))[0].sources, first.sources);
    const markdown = '## Nacionales\n| La 1 | [m3u8 # 1](https://example.com/uno.m3u8) | - | - | La1.TV | - |';
    assert.equal(catalog.parseMarkdown(markdown)[0].id, first.id);
    assert.deepEqual(catalog.parseM3u('#EXTINF:-1 tvg-id="La2.TV",La 2\nhttps://example.com/dos.mpd')[0].sources, second.sources);
    const start = 1794421200000;
    const end = start + 1800000;
    const guide = catalog.parseGuide(Buffer.concat([
        int(0x54444744), int(2), time(start), time(start), time(end), int(1), int(1),
        string('Informativo'), string('Noticias'), string('Información'), string(''), time(start), time(end),
        int(1), string(first.epg), int(0)
    ]));
    const programme = catalog.schedule(guide, first)[0];
    assert.deepEqual([programme.title, programme.start, programme.end], ['Informativo', start, end]);
    const images = catalog.parseFanart(Buffer.concat([
        int(0x54444641), int(1), int(1), string('La1.TV'), time(start), string('https://example.com/programa.jpg')
    ]));
    assert.equal(images.get(first.id + ':' + programme.start), 'https://example.com/programa.jpg');
    assert.equal(images.get(first.id + ':' + programme.end), undefined);
});

test('the isolated guide loader round-trips schedules with shared aliases and cancels outdated work', async t => {
    const { gzipSync } = require('node:zlib');
    const { createGuideLoader } = require('../../native/javi-carlab/tdt-guide-loader');
    const loader = createGuideLoader();
    t.after(() => loader.cancel());
    const bytes = gzipSync(Buffer.concat([
        int(0x54444744), int(2), time(10), time(10), time(20), int(1), int(1),
        string('Número uno'), string('Descripción'), string('Noticias'), string(''), time(10), time(20),
        int(2), string(first.epg), int(0), string(second.epg), int(0)
    ]));
    const { value, hash } = await loader.load('epg', bytes);
    assert.equal(hash.length, 64);
    assert.equal(value.aliases.get(first.epg)[0].title, 'Número uno');
    assert.equal(value.aliases.get(first.epg), value.aliases.get(second.epg));
    const obsolete = loader.load('epg', bytes);
    loader.cancel();
    await assert.rejects(obsolete, /no disponible/);
});

test('switching channel and programme discards fanart that arrives after the focus moved', async (t) => {
    const current = { title: 'Actual', start: 0, end: 100 };
    const next = { title: 'Siguiente', start: 100, end: 200 };
    const requested = [];
    let completeFirst;
    const fixture = {
        tdtChannels: [first, second],
        tdtGuide: { aliases: new Map([[first.epg, [current, next]], [second.epg, [current]]]) },
        tdtFanart: new Map([
            ['la1:0', 'https://example.com/actual.png'],
            ['la1:100', 'https://example.com/siguiente.png'],
            ['la2:0', 'https://example.com/otro.png']
        ])
    };
    const tdt = createTdt({ fixture, now: () => 50, get(url) {
        requested.push(url.split('/').pop());
        if (url.endsWith('/actual.png')) return new Promise((resolve) => { completeFirst = resolve; });
        return Promise.resolve(goodPng);
    } }, () => {});
    t.after(() => tdt.close());
    tdt.update(50, true);
    await eventually(() => completeFirst);
    const box = layout(904, 512);
    tdt.touch(box.detailX + 10, 150, 904, 512, 1);
    tdt.update(50, true);
    await eventually(() => tdt.state.art);
    const expected = tdt.state.art;
    completeFirst(goodPng);
    await delay(50);
    assert.equal(tdt.state.art, expected);
    assert.equal(tdt.program(tdt.selected(), 50, true).title, 'Siguiente');
    tdt.rotate(1);
    tdt.update(50, true);
    assert.equal(tdt.state.art, undefined);
    await eventually(() => tdt.state.art);
    assert.deepEqual(requested, ['actual.png', 'siguiente.png', 'otro.png']);
    assert.equal(tdt.program(tdt.selected(), 50, true).title, 'Actual');
});

test('the current TDT channel uses its offline logo and EPG until the information times out', async (t) => {
    const start = Date.UTC(2026, 10, 15, 11), end = start + 3600000;
    const guide = { aliases: new Map([[first.epg, [{ title: 'Informativo actual', description: 'Titulares de hoy',
        icon: 'https://example.com/actual.png', start, end }]]]) };
    let now = start + 900000, status;
    const requests = [];
    const tdt = createTdt({ fixture: { tdtChannels: [first, second], tdtGuide: guide }, now: () => now,
        async photo(url, get, w, h) { requests.push([url, w, h]); return makeImage(w, h, Buffer.alloc(w * h * 4)); },
        get: () => assert.fail('channel logos must be local'),
        tdtPlayer: { start(sources, callback) { status = callback; status('playing'); }, stop() {}, frame() { return null; } }
    }, () => {});
    t.after(() => tdt.close());
    tdt.update(now, true); tdt.press(false);
    await eventually(() => { tdt.update(now, true); return tdt.logo(first) && tdt.state.art; });
    assert.equal(tdt.state.playerChoice, undefined);
    assert.equal(tdt.logo(first).w, 90);
    assert(requests.some(([url, w, h]) => url.endsWith('/actual.png') && w === 96 && h === 128));

    function draw() {
        const cv = new Recorder(width, height), labels = [], tracks = [];
        const text = cv.text.bind(cv), rect = cv.roundRect.bind(cv);
        cv.text = (value, ...args) => { labels.push(value); return text(value, ...args); };
        cv.roundRect = (x, y, w, h, r, color) => { tracks.push({ x, y, w, h, color }); return rect(x, y, w, h, r, color); };
        const index = cards.findIndex((card) => card.id === 'tdtworld');
        drawHome(cv, { selected: index }, cards[index].x, { tdt, energy: [] }, () => null, now);
        return { labels, tracks };
    }
    const before = draw();
    for (const label of ['Informativo actual', 'Titulares de hoy', 'En directo · 15 min emitidos', tdt.time(start), tdt.time(end)]) {
        assert(before.labels.includes(label), label);
    }
    const fill = before.tracks.find((track) => track.color === '#49C5B6');
    const track = before.tracks.find((track) => Array.isArray(track.color) && track.h === 5);
    assert.equal(fill.w, track.w / 4);
    now += 5000;
    tdt.update(now, true);
    assert.equal(tdt.overlayVisible(now), false);
    assert.equal(tdt.state.art, undefined);
    assert(!draw().labels.includes('Informativo actual'));
    status('buffering');
    const waiting = draw();
    assert(waiting.labels.includes('Cargando vídeo…'));
    assert(!waiting.labels.includes('Volver'));
    const progress = waiting.tracks.find((track) => track.color === '#8DC8FF' && track.h === 6);
    assert(progress);
    now += 400;
    assert.notEqual(draw().tracks.find((track) => track.color === '#8DC8FF' && track.h === 6).x, progress.x);
    status('reconnecting');
    assert(draw().labels.includes('Reconectando con la emisión…'));
    status('playing');
    assert(!draw().tracks.some((track) => track.color === '#8DC8FF' && track.h === 6));
    assert.equal(tdt.overlayVisible(now), false, 'recovering one stream must not show the banner again');
    tdt.press(false);
    assert.equal(tdt.overlayVisible(now), true);
});

test('Carlinkit logos use country aliases and the same offline file in the channel list', async (t) => {
    const logos = require('../../native/javi-carlab/tdt-logos.json');
    assert.deepEqual(Object.keys(logos.regions).sort(), Object.keys(catalog.countries).sort());
    const local = resolve(logos, 'es', first);
    assert(Number.isInteger(local) && local !== logos.generic);
    const french = resolve(logos, 'fr', { name: 'France 2', epg: 'France2.fr@SD' });
    assert(Number.isInteger(french) && french !== local);
    assert.equal(resolve(logos, 'fr', { name: 'No existe en Carlinkit' }), undefined);
    const tdt = createTdt({ fixture: { tdtChannels: [first, second] }, get: () => assert.fail('must work offline') }, () => {});
    t.after(() => tdt.close());
    await eventually(() => { tdt.update(Date.now(), true); return tdt.logo(first) && tdt.logo(second); });
    assert.notEqual(tdt.logo(first), tdt.logo(second));
});

test('Atres retuning selects DASH before failing legacy HLS and never repeats an identical source', async () => {
    const hls = 'https://cdn.example.org/hlsts/master.m3u8';
    const legacy = 'https://cdn.example.org/hlslegacy/master.m3u8';
    const dash = 'https://cdn.example.org/dasht/manifest.mpd?session=fixture';
    const sources = [hls, legacy, legacy, dash].map((src) => ({ src }));
    sources.push({ src: 'https://cdn.example.org/protected.mpd', drm: true });
    const channel = { name: 'La Sexta', sources: [] };
    let lookups = 0;
    const resolve = () => catalog.resolveSources(channel, async () => {
        lookups++;
        return Buffer.from(JSON.stringify({ sourcesLive: sources }));
    });
    assert.deepEqual(await resolve(), [dash, hls, legacy]);
    assert.deepEqual(await resolve(), [dash, hls, legacy]);
    assert.equal(lookups, 2, 'each retune resolves current CDN credentials');
    assert.deepEqual(channel.sources, [], 'do not cache tokenized sources in the catalogue');
    const onlyHls = await catalog.resolveSources(channel, async () => JSON.stringify({ sourcesLive: [{ src: hls }] }));
    assert.deepEqual(onlyHls, [hls]);
    assert.deepEqual(await catalog.resolveSources(first, () => assert.fail()), first.sources);
});

test('changing channel retunes and hiding TDT releases playback; settings and last channel persist', async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tdt-settings-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const tuned = [];
    let stops = 0;
    const player = { start(sources, change) { tuned.push(sources[0]); change('playing'); }, stop() { stops++; } };
    const opts = { fixture: { tdtChannels: [first, second] }, tdtDirectory: dir, tdtPlayer: player };
    const tdt = createTdt(opts, () => {});
    t.after(() => tdt.close());
    tdt.update(Date.now(), true);
    tdt.press(true);
    assert.equal(tdt.state.mode, 'settings');
    assert.deepEqual(tdt.settings().map((item) => item.label), ['País', 'Duración de la información', 'Iniciar en el último canal', 'Audio']);
    tdt.rotate(1);
    tdt.press(false);
    assert.equal(tdt.state.prefs.seconds, 8);
    tdt.rotate(1);
    tdt.press(false);
    assert.equal(tdt.state.prefs.resume, true);
    tdt.press(true);
    assert.equal(tdt.state.mode, 'browse');
    assert.equal(tuned.length, 0);
    tdt.press(false);
    await eventually(() => tuned.length === 1);
    tdt.rotate(1);
    await eventually(() => tuned.length === 2);
    assert.deepEqual(tuned, first.sources.concat(second.sources));
    const before = stops;
    tdt.update(Date.now(), false);
    assert.equal(stops, before + 1);
    assert.equal(tdt.state.mode, 'browse');
    tdt.close();
    const restored = createTdt(opts, () => {});
    t.after(() => restored.close());
    assert.equal(restored.state.prefs.seconds, 8);
    assert.equal(restored.state.prefs.resume, true);
    assert.equal(restored.selected().id, second.id);
    restored.update(Date.now(), true);
    await eventually(() => tuned.length === 3);
    assert.equal(tuned[2], second.sources[0]);
});

test('Spanish catalogues exclude foreign entries and preview countries return independent lists', () => {
    const entry = (name) => ({ name, epg_id: name, options: [{ format: 'm3u8', url: first.sources[0] }] });
    const region = (name, channel) => ({ name, ambits: [{ name: 'Generalistas', channels: [entry(channel)] }] });
    ['Spain', 'España'].forEach((name) => {
        const result = catalog.parseCatalog(JSON.stringify({ countries: [region('France', 'France 2'), region(name, 'La 1')] }));
        assert.deepEqual(result.map((item) => item.name), ['La 1']);
    });
    assert.throws(() => catalog.parseCatalog(JSON.stringify({ countries: [region('France', 'France 2')] })), /Catálogo vacío/);
    const markdown = '## Nacionales\n| La 1 | [m3u8](https://example.com/uno.m3u8) | - | - | La1.TV | - |\n'
        + '## Int. Francia\n| France 2 | [m3u8](https://example.com/dos.m3u8) | - | - | France2 | - |';
    assert.deepEqual(catalog.parseMarkdown(markdown).map((item) => item.name), ['La 1']);
    const { previewChannels } = require('../../native/javi-carlab/tdtworld-data');
    const spanish = previewChannels('es'), portuguese = previewChannels('pt');
    assert.equal(portuguese[0].name, 'RTP 1');
    assert.equal(spanish[0].name, 'La 1');
    spanish[0].name = 'changed in caller';
    assert.equal(previewChannels('es')[0].name, 'La 1');
});

test('changing country replaces the displayed catalogue and ignores a late response from the previous country', async (t) => {
    const { layout } = require('../../native/javi-carlab/tdtworld');
    const { viewport } = require('../../native/javi-carlab/drivehub-state');
    const { w, h } = viewport, rows = layout(w, h);
    function nextCountry(tdt) {
        if (tdt.state.mode !== 'settings') tdt.touch(rows.actionX + 10, 17, w, h);
        tdt.touch(w - 45, rows.settingsTop + 15, w, h);
    }
    const demo = createTdt({ fixture: {} }, () => {});
    t.after(() => demo.close());
    assert.equal(demo.selected().name, 'La 1');
    nextCountry(demo); assert.equal(demo.selected().name, 'RTP 1');
    nextCountry(demo); assert.equal(demo.selected().name, 'Das Erste');

    let resolveSpain;
    const live = createTdt({ get(url) {
        if (url.endsWith('/tv.json')) return new Promise((resolve) => { resolveSpain = resolve; });
        if (url.endsWith('/pt.m3u')) return Promise.resolve(Buffer.from('#EXTINF:-1 tvg-id="RTP1.pt",RTP 1\nhttps://example.com/rtp.m3u8'));
        return Promise.reject(new Error('offline'));
    } }, () => {});
    t.after(() => live.close());
    live.update(1000, true);
    nextCountry(live);
    assert.deepEqual(live.state.channels, []);
    live.update(1000, true);
    await eventually(() => live.selected());
    resolveSpain(Buffer.from(JSON.stringify({ countries: [{ name: 'Spain', ambits: [{ channels: [{ name: 'La 1' }] }] }] })));
    await delay(10);
    assert.deepEqual(live.state.channels.map((channel) => channel.name), ['RTP 1']);
});

test('a late disk catalogue follows the latest country and waits for focus before restoring', async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tdt-country-'));
    const reads = [], original = fs.createReadStream;
    t.mock.method(fs, 'createReadStream', function(file, options) {
        if (!file.endsWith('-channels.json')) return original.call(this, file, options);
        const stream = new PassThrough();
        reads.push({ file: path.basename(file), stream });
        return stream;
    });
    const tdt = createTdt({ tdtDirectory: dir, get: async () => { throw new Error('offline'); } }, () => {});
    t.after(async () => { await tdt.close(); fs.rmSync(dir, { recursive: true, force: true }); });
    tdt.update(1000, true);
    tdt.press(true);
    tdt.press(false);
    tdt.update(1010, true);
    tdt.press(false);
    tdt.update(1020, true);
    assert.deepEqual(reads.map(read => read.file), ['tdt-es-domestic-channels.json']);
    reads[0].stream.end(JSON.stringify([first]));
    await eventually(() => reads.length === 2);
    assert.equal(reads[1].file, 'tdt-de-channels.json');
    assert.equal(tdt.selected(), undefined);
    tdt.update(1030, false);
    reads[1].stream.end(JSON.stringify([second]));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(tdt.selected(), undefined);
    tdt.update(1040, true);
    assert.equal(reads.length, 3);
    const german = { id: 'daserste', name: 'Das Erste', sources: [] };
    reads[2].stream.end(JSON.stringify([null, { id: 'incomplete' }, german]));
    await eventually(() => tdt.selected());
    assert.deepEqual(tdt.state.channels, [german]);
});

test('TDT retires its catalogue and guide before processing late bytes or starting a fallback', async t => {
    const calls = [];
    const tdt = createTdt({ get(url, limit, timeout, owner) {
        return new Promise((resolve, reject) => calls.push({ url, owner, resolve, reject }));
    } }, () => {});
    t.after(() => tdt.close());
    tdt.update(1000, true);
    const old = calls.slice();
    assert.equal(old.length, 2);
    tdt.update(1010, false);
    assert.ok(old.every(job => job.owner.cancelled));
    tdt.update(1020, true);
    assert.equal(calls.length, 4);
    let reads = 0;
    for (const job of old) job.resolve({ toString() { reads++; return '{}'; } });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(reads, 0); assert.equal(calls.length, 4); assert.equal(tdt.state.status, 'loading');
    await tdt.close();
    for (const job of calls.slice(2)) job.reject(Error('offline'));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(calls.length, 4);
});

test('the assistant keeps only the TDT catalogue it still needs when the card is hidden', async t => {
    for (const stillWaiting of [true, false]) {
        let alive = true, parsed = 0;
        const calls = [];
        const tdt = createTdt({ get(url, limit, timeout, owner) {
            return new Promise(resolve => calls.push({ url, owner, resolve }));
        } }, () => {});
        t.after(() => tdt.close());
        tdt.update(1000, true);
        const request = tdt.prepareChannels(() => alive);
        tdt.update(1010, false);
        const channels = calls.find(job => job.url.endsWith('/tv.json'));
        const guide = calls.find(job => job.url.endsWith('/version.json'));
        assert.ok(!channels.owner.cancelled); assert.equal(guide.owner.cancelled, true);
        alive = stillWaiting;
        channels.resolve({ toString() {
            parsed++;
            return JSON.stringify({ countries: [{ name: 'Spain', ambits: [{ name: 'Generalistas',
                channels: [{ name: 'La 1', options: [] }] }] }] });
        } });
        assert.equal(await request, stillWaiting ? 'ready' : 'cancelled');
        assert.equal(parsed, stillWaiting ? 1 : 0);
        assert.equal(calls.length, 2);
        if (!stillWaiting) assert.equal(channels.owner.cancelled, true);
    }
});

test('hiding TDT aborts direct HTTPS and redirects without starting the fallback', async t => {
    const calls = [];
    t.mock.method(require('node:https'), 'get', (options, response) => {
        const request = new (require('node:events').EventEmitter)();
        request.destroy = error => {
            request.destroyed = true;
            request.emit('error', error); request.emit('close');
        };
        calls.push({ request, options, response });
        return request;
    });
    const tdt = createTdt({}, () => {});
    t.after(() => tdt.close());
    tdt.update(1000, true);
    assert.equal(calls.length, 2);
    calls[0].response({ statusCode: 302, headers: { location: 'https://example.invalid/catalog' }, resume() {} });
    assert.equal(calls.length, 3);
    tdt.update(1010, false);
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(calls.every(({ request }) => request.destroyed));
    assert.equal(calls.length, 3);
});

test('the current catalogue and an old cache use the default Carlinkit order', async (t) => {
    const names = ['La 1', 'La 2', 'Antena 3', 'Cuatro', 'Telecinco', 'laSexta', '24h',
        'Neox', 'Nova', 'Mega', 'FDF', 'Divinity', 'Energy', 'Be Mad', 'Local B', 'Local A', 'Atreseries'];
    const raw = names.slice(0, 14).reverse().concat(names.slice(14));
    const source = raw.map(name => ({ name, epg_id: name === '24h' ? '24Horas.TV' : undefined, options: [] }));
    const fresh = await catalog.loadCatalog('es', async () => Buffer.from(JSON.stringify({ countries: [
        { name: 'Spain', ambits: [{ name: 'Generalistas', channels: source }] }
    ] })));
    assert.deepEqual(fresh.map(item => item.name), names);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tdt-order-'));
    fs.writeFileSync(path.join(dir, 'tdt-es-domestic-channels.json'), JSON.stringify(raw.map(name => ({
        name, id: catalog.key(name), sources: []
    }))));
    fs.writeFileSync(path.join(dir, 'tdt-settings.json'), JSON.stringify({ resume: true, last: { es: 'cuatro' } }));
    const tdt = createTdt({ tdtDirectory: dir, get: async () => { throw new Error('offline'); } }, () => {});
    t.after(() => { tdt.close(); fs.rmSync(dir, { recursive: true, force: true }); });
    assert.equal(await tdt.prepareChannels(() => true), 'ready');
    assert.deepEqual(tdt.state.channels.map(item => item.name), names);
    assert.equal(tdt.selected().id, 'cuatro');
    assert.deepEqual(catalog.orderChannels('pt', [{ name: 'RTP Notícias' }, { name: 'RTP 1 HD' }, { name: 'TVI' }])
        .map(item => item.name), ['RTP 1 HD', 'TVI', 'RTP Notícias']);
});

test('Cuatro requests the official emission when selected and discards it if the card closes', async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tdt-cuatro-'));
    fs.writeFileSync(path.join(dir, 'tdt-es-domestic-channels.json'), JSON.stringify([
        { name: 'Cuatro', id: 'cuatro', epg: 'Cuatro.TV', sources: [] }
    ]));
    const requests = [], starts = [];
    const tdt = createTdt({ tdtDirectory: dir, get: async () => { throw new Error('offline'); },
        tdtMediaset(code) {
            assert.equal(code, 'CT');
            let resolve;
            const request = { result: new Promise(done => { resolve = done; }), resolve,
                cancel() { this.cancelled = true; } };
            requests.push(request);
            return request;
        },
        tdtPlayer: { start(sources, changed) { starts.push(sources); changed('playing'); }, stop() {} }
    }, () => {});
    t.after(() => { tdt.close(); fs.rmSync(dir, { recursive: true, force: true }); });
    tdt.update(Date.now(), true);
    await eventually(() => tdt.selected());
    assert.equal(requests.length, 0);
    tdt.press(false);
    assert.equal(requests.length, 1);
    tdt.update(Date.now(), false);
    assert.equal(requests[0].cancelled, true);
    requests[0].resolve(['https://example.com/old.m3u8']);
    await delay(5);
    assert.deepEqual(starts, []);
    tdt.update(Date.now(), true);
    tdt.press(false);
    assert.equal(requests.length, 2);
    requests[1].resolve(['https://example.com/current.m3u8']);
    await eventually(() => tdt.state.playback === 'playing');
    assert.deepEqual(starts, [['https://example.com/current.m3u8']]);
});

test('Mediaset authorizes Cuatro before requesting DAI and rejects an unexpected manifest host', async () => {
    const { resolveMediaset } = require('../../native/javi-carlab/tdt-mediaset');
    const requests = [];
    const request = async (url, body, auth) => {
        requests.push({ url, body, auth });
        if (requests.length === 1) return { isOk: true, response: { sid: 'test&session', beToken: 'test-token' } };
        if (requests.length === 2) return { isOk: true, response: { dai: { assetKey: 'test-asset' } } };
        return { stream_manifest: 'https://directos.mediasetinfinity.es/test/live.m3u8' };
    };
    assert.deepEqual(await resolveMediaset('CT', request), ['https://directos.mediasetinfinity.es/test/live.m3u8']);
    assert.equal(requests[1].body.channelCode, 'CT');
    assert.equal(new URL(requests[1].url).searchParams.get('sid'), 'test&session');
    assert.equal(requests[2].auth, undefined);
    assert.equal(new URL(requests[2].url).hostname, 'dai.google.com');
    requests.length = 0;
    await assert.rejects(resolveMediaset('CT', async (...args) => {
        const value = await request(...args);
        return requests.length === 3 ? { stream_manifest: 'https://example.com/live.m3u8' } : value;
    }), /mediaset-manifest/);
});

test('the Spanish catalogue keeps distinct signals with shared programme IDs', () => {
    const rows = [
        ['Canal Sur Andalucía', 'CanalSurA.TV', 'andalucia'], ['Canal Sur 2 Accesible', 'CanalSurA.TV', 'accesible'],
        ['La 8 Ávila', 'La8CyL.TV', 'avila'], ['La 8 Bierzo', 'La8CyL.TV', 'bierzo'],
        ['La 8 Bierzo', 'La8CyL.TV', 'bierzo-backup']
    ];
    const source = rows.map(([name, epg_id, ref]) => ({ name, epg_id,
        options: [{ format: 'm3u8', url: 'https://example.com/' + ref + '.m3u8' }] }));
    const json = JSON.stringify({ countries: [{ name: 'Spain', ambits: [{ name: 'Autonómicos', channels: source }] }] });
    const markdown = '## Autonómicos\n' + rows.map(([name, epg, ref]) =>
        `| ${name} | [m3u8](https://example.com/${ref}.m3u8) | - | - | ${epg} | - |`).join('\n');
    const entries = catalog.parseCatalog(json);
    assert.deepEqual(catalog.parseMarkdown(markdown), entries);
    assert.deepEqual(entries.map(({ id, epg, sources }) => [id, epg, sources.length]), [
        ['canalsura', 'CanalSurA.TV', 1], ['canalsura-canalsur2accesible', 'CanalSurA.TV', 1],
        ['la8cyl', 'La8CyL.TV', 1], ['la8cyl-la8bierzo', 'La8CyL.TV', 2]
    ]);
});

test('every verified Mediaset channel selects its own code, with direct-first and country checks', async () => {
    const channels = [['Cuatro HD', 'Cuatro.TV', 'CT'], ['Telecinco', 'Telecinco.TV', 'T5'],
        ['Factoría de Ficción HD', '', 'FD'], ['Energy', 'Energy.TV', 'EN'], ['Divinity', 'Divinity.TV', 'DV'],
        ['Be Mad', 'Bemad.TV', 'BM'], ['Boing', 'Boing.TV', 'BO']];
    const never = () => assert.fail('unexpected network request');
    for (const [name, epg, expected] of channels) {
        const item = { name, epg, sources: [] };
        assert.deepEqual(await catalog.resolveSources(item, never, 'es', code => [code]), [expected]);
        assert.deepEqual(await catalog.resolveSources(item, never, 'it', never), []);
        item.sources = ['https://example.com/direct.m3u8'];
        assert.equal(await catalog.resolveSources(item, never, 'es', never), item.sources);
    }
    const { resolveMediaset } = require('../../native/javi-carlab/tdt-mediaset');
    await assert.rejects(resolveMediaset('UNKNOWN', never), /mediaset-channel/);
    assert.deepEqual(await catalog.resolveSources({ name: 'Mediaset Comedia', sources: [] }, never, 'es', never), []);
});

test('the confirmed Spanish alternatives are selected only without a direct source', async () => {
    const never = () => assert.fail('unexpected provider lookup');
    for (const [name, network] of [['EsTuTele', '16818'], ['12TV Alicante', '16126'],
        ['TeleVigo', '16113'], ['Cocina Familiar', '16114']]) {
        const item = { name, sources: [] };
        const [source] = await catalog.resolveSources(item, never, 'es', never);
        const url = new URL(source);
        assert.equal(url.protocol, 'https:');
        assert.equal(url.port, '');
        assert.equal(url.searchParams.get('network_id'), network);
        assert.deepEqual([...url.searchParams.keys()], ['network_id', 'live', 'avod']);
        assert.deepEqual(await catalog.resolveSources(item, never, 'pt', never), []);
        item.sources = ['https://example.com/main.m3u8'];
        assert.equal(await catalog.resolveSources(item, never, 'es', never), item.sources);
    }
});

test('player channel picker waits for confirmation and selecting the current channel does not retune', async (t) => {
    const tuned = [];
    const tdt = createTdt({ fixture: { tdtChannels: [first, second] }, tdtPlayer: {
        start(sources, change) { tuned.push(sources[0]); change('playing'); }, stop() {}
    } }, () => {});
    t.after(() => tdt.close());
    tdt.update(Date.now(), true); tdt.press(false);
    await eventually(() => tuned.length === 1);
    tdt.press(true);
    tdt.touch(42, 18, viewport.w, viewport.h);
    assert.equal(tdt.state.playerChoice, undefined, 'long press and the former touch button cannot open the list');
    tdt.horizontalTilt('left'); tdt.tilt(1);
    assert.equal(tdt.state.playerChoice, 1);
    assert.equal(tdt.selected().id, first.id);
    assert.equal(tuned.length, 1);
    tdt.press(false);
    await eventually(() => tuned.length === 2);
    assert.equal(tdt.selected().id, second.id);
    assert.equal(tdt.state.playerChoice, undefined);
    tdt.horizontalTilt('left'); tdt.press(false);
    assert.equal(tuned.length, 2);
    assert.equal(tdt.state.playerChoice, undefined);
});

test('playback covers the entire card at video aspect ratio and hides the header and channels button', async (t) => {
    const now = 1000;
    const tdt = createTdt({ now: () => now, fixture: { tdtChannels: [first] }, tdtPlayer: {
        start(sources, change) { change('playing'); }, stop() {}, frame: () => ({ id: 8 })
    } }, () => {});
    t.after(() => tdt.close());
    tdt.update(now, true); tdt.press(false);
    await eventually(() => tdt.state.playback === 'playing');
    const index = cards.findIndex(card => card.id === 'tdtworld');
    const cv = new Recorder(width, height), labels = [];
    let activeClip, video;
    const text = cv.text.bind(cv), clip = cv.clip.bind(cv);
    cv.text = (label, ...args) => { labels.push(label); return text(label, ...args); };
    cv.clip = (...args) => { activeClip = args; return clip(...args); };
    cv.video = (id, x, y, w, h) => { video = { id, x, y, w, h, clip: activeClip }; };
    drawHome(cv, { selected: index }, cards[index].x, { tdt, energy: [] }, () => null, now);
    assert.equal(video.id, 8);
    assert.deepEqual(video.clip, [viewport.x + 2, viewport.y + 2, viewport.w - 4, viewport.h - 4]);
    assert(Math.abs(video.w / video.h - 16 / 9) < 1e-10);
    assert(video.x <= video.clip[0] && video.x + video.w >= video.clip[0] + video.clip[2]);
    assert(video.y <= video.clip[1] && video.y + video.h >= video.clip[1] + video.clip[3]);
    assert(!labels.includes('TDTWORLD') && !labels.includes('Canales'));
});

test('FrontCCU keeps the direct TV focus, opens and closes the list on tilt and retunes on rotation', async (t) => {
    const tuned = [];
    const tdt = createTdt({ fixture: { tdtChannels: [first, second] }, tdtPlayer: {
        start(sources, change) { tuned.push(sources[0]); change('playing'); }, stop() {}
    } }, () => {});
    t.after(() => tdt.close());
    const panel = createDriveHub(() => {}, Date.now, tdt);
    const tv = cards.findIndex(card => card.id === 'tdtworld');
    panel.selectCard(tv); tdt.update(Date.now(), true); tdt.press(false);
    await eventually(() => tuned.length === 1);
    const knob = (position, tilt) => panel.controller({ knob: position, tilt, press: 0 });
    knob(20, 0); knob(20, 10); knob(20, 11);
    assert.equal(tdt.state.playerChoice, 0, 'a short tilt followed by a held tilt opens only once');
    knob(21, 0);
    await eventually(() => tuned.length === 2);
    assert.equal(tdt.state.playerChoice, 1);
    knob(21, 4);
    assert.equal(tdt.state.playerChoice, undefined);
    knob(20, 0);
    await eventually(() => tuned.length === 3);
    assert.deepEqual(tuned, [first.sources[0], second.sources[0], first.sources[0]]);
    knob(20, 10); knob(20, 0); knob(20, 10);
    assert.equal(tdt.state.playerChoice, undefined);
    assert.equal(panel.state.selected, tv);
});

test('touching a different row starts playback immediately and leaving the card cancels a pending tune', async (t) => {
    const tuned = [], { layout } = require('../../native/javi-carlab/tdtworld');
    const { viewport } = require('../../native/javi-carlab/drivehub-state');
    const { w, h } = viewport, rows = layout(w, h);
    const tdt = createTdt({ fixture: { tdtChannels: [first, second] }, tdtPlayer: {
        start(sources, change) { tuned.push(sources[0]); change('playing'); }, stop() {}
    } }, () => {});
    t.after(() => tdt.close());
    tdt.update(Date.now(), true);
    tdt.touch(46, rows.top + rows.rowHeight + 18, w, h);
    assert.equal(tdt.state.mode, 'player');
    await eventually(() => tuned.length === 1);
    assert.deepEqual(tuned, second.sources);
    tdt.touch(rows.actionX + 10, 18, w, h);
    assert.equal(tdt.state.mode, 'player');
    tdt.back();
    tdt.rotate(-1); assert.equal(tdt.selected().id, first.id); assert.equal(tuned.length, 1);
    tdt.press(false); tdt.update(Date.now(), false);
    await delay(10);
    assert.deepEqual(tuned, second.sources);
});

test('Back stops playback, discards delayed statuses and keeps the playing channel selected', async (t) => {
    let status;
    let stops = 0;
    const tdt = createTdt({ fixture: { tdtChannels: [first, second] }, tdtPlayer: {
        start(sources, change) { status = change; change('playing'); }, stop() { stops++; }
    } }, () => {});
    t.after(() => tdt.close());
    tdt.update(Date.now(), true);
    tdt.rotate(1);
    tdt.press(false);
    await eventually(() => tdt.state.playback === 'playing');
    tdt.horizontalTilt('left');
    tdt.tilt(-1);
    const before = stops;
    tdt.back();
    assert.equal(stops, before + 1);
    assert.equal(tdt.state.mode, 'browse');
    assert.equal(tdt.selected().id, second.id);
    assert.equal(tdt.state.playerChoice, undefined);
    status('playing');
    tdt.back();
    assert.equal(tdt.state.playback, 'idle');
    assert.equal(stops, before + 1);
});

test('shared video rotates slots and records the renderer video operation', (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tdt-ring-'));
    const ring = createRing(dir, 16, 16);
    t.after(() => { if (fs.existsSync(ring.file)) ring.close(); fs.rmdirSync(dir); });
    for (let i = 1; i <= 4; i++) ring.push(Buffer.alloc(384, i));
    const bytes = fs.readFileSync(ring.file);
    assert.equal(bytes.readUInt32LE(0), 0x4656474d);
    assert.equal(bytes.readUInt32LE(16), 4);
    const slot = bytes.readUInt32LE(20);
    assert.equal(slot, 1);
    assert.equal(bytes[64 + slot * 384], 4);
    const cv = new Recorder(1960, 520);
    cv.video(1, 1059, 49, 888, 462);
    assert.equal(cv.words()[0], 19);
    assert.equal(cv.words()[6], 1);
    ring.close();
    assert.ok(!fs.existsSync(ring.file));
});

test('video continues through audio backpressure and keeps its last frame while reconnecting', async (t) => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'tdt-reconnect-'));
    const decoders = [];
    const audioWrites = [];
    const states = [];
    const diagnostics = [];
    const videoDiagnostics = [];
    let attachment;
    let sink;
    const player = createPlayer({ video(id, file) { attachment = file; } }, {
        directory,
        bufferSeconds: 0,
        get: async () => Buffer.from('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=3000000,RESOLUTION=1280x720\nhi.m3u8\n'
            + '#EXT-X-STREAM-INF:BANDWIDTH=1100000,RESOLUTION=640x360,AUDIO="aac"\nlo.m3u8\n'),
        audio: { command: 'sink', args: [], handshake: true },
        log: { warn() {} },
        spawnProcess(command, args) {
            const child = new EventEmitter();
            child.kill = () => {};
            child.stdout = new PassThrough();
            child.stderr = new PassThrough();
            if (command === 'sink') {
                sink = child;
                child.stdin = new EventEmitter();
                child.stdin.write = (bytes) => { audioWrites.push(bytes); return false; };
            } else {
                assert(args.includes('pipe:3'));
                assert(args.includes('0:p:1:v:0'));
                assert(args.includes('0:p:1:a:0'));
                child.stdio = [null, child.stdout, child.stderr, new PassThrough()];
                decoders.push(child);
            }
            return child;
        }
    });
    t.after(() => { player.stop(); fs.rmdirSync(directory); });
    player.ready({ video: true });
    player.start(first.sources, (status, diagnostic) => {
        states.push(status);
        if (diagnostic) (status.startsWith('audio-') ? diagnostics : videoDiagnostics).push(diagnostic);
    });
    await new Promise((resolve) => setImmediate(resolve));
    const frame = Buffer.alloc(640 * 360 * 3 / 2);
    const decoder = decoders[0];
    decoder.stdio[3].write(Buffer.alloc(1, 1));
    sink.stdout.write('ready\n');
    decoder.stdio[3].write(Buffer.alloc(3, 2));
    decoder.stdio[3].write(Buffer.alloc(8, 3));
    decoder.stdout.write(frame);
    decoder.stdout.write(frame);
    assert.equal(decoder.stdio[3].isPaused(), false);
    assert.deepEqual(audioWrites, [Buffer.from([1, 2, 2, 2])]);
    const file = attachment;
    assert.equal(fs.readFileSync(file).readUInt32LE(16), 2);
    sink.stderr.write('tdt-pcm: format=');
    sink.stderr.write('-22\n');
    sink.emit('close', 5);
    assert(states.includes('audio-format'));
    assert.deepEqual(diagnostics, ['format=-22']);
    decoder.stderr.write('Server returned 503 Service Unavailable\n');
    decoder.emit('close', 1);
    assert.equal(states[states.length - 1], 'reconnecting');
    assert.deepEqual(player.frame(), { id: 1 });
    assert.equal(attachment, file);
    assert.deepEqual(videoDiagnostics, ['HTTP 503']);
    for (let i = 0; i < 50 && decoders.length < 2; i++) await delay(40);
    assert.equal(decoders.length, 2);
    decoders[1].stdout.write(frame);
    assert.equal(states[states.length - 1], 'playing');
    assert.equal(fs.readFileSync(file).readUInt32LE(16), 3);
});

test('playout starts with buffered video, preserves the last frame on depletion and resumes', async (t) => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now: 1000 });
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'tdt-buffer-'));
    const decoder = new EventEmitter();
    decoder.kill = () => {};
    decoder.stdout = new PassThrough();
    decoder.stderr = new PassThrough();
    const statuses = [];
    let attachment;
    const player = createPlayer({ video(id, file) { attachment = file; } }, {
        directory, bufferSeconds: 0.15, clock: Date.now, spawnProcess: () => decoder
    });
    t.after(() => { player.stop(); fs.rmdirSync(directory); });
    player.ready({ video: true });
    player.start(first.sources, (status) => statuses.push(status));
    await new Promise((resolve) => setImmediate(resolve));
    const frame = Buffer.alloc(640 * 360 * 3 / 2);
    decoder.stdout.write(frame);
    decoder.stdout.write(frame);
    t.mock.timers.tick(50);
    assert.equal(attachment, undefined);
    decoder.stdout.write(frame);

    for (let i = 0; i < 4; i++) t.mock.timers.tick(50);
    assert.deepEqual(statuses, ['playing', 'buffering']);
    const file = attachment;
    assert.equal(fs.readFileSync(file).readUInt32LE(16), 3);

    for (let i = 0; i < 3; i++) decoder.stdout.write(frame);
    t.mock.timers.tick(50);
    assert.deepEqual(statuses, ['playing', 'buffering', 'playing']);
    assert.equal(attachment, file);
    assert.ok(fs.readFileSync(file).readUInt32LE(16) > 3);
});


test('after video starvation, playout skips stale pictures and PCM keeps its exact sample sequence', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now: 1000 });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tdt-sync-'));
    const decoder = new EventEmitter(), sink = new EventEmitter(), chunks = [], states = [];
    for (const child of [decoder, sink]) {
        child.stdout = new PassThrough(); child.stderr = new PassThrough(); child.kill = () => {};
    }
    decoder.stdio = [null, decoder.stdout, decoder.stderr, new PassThrough()];
    sink.stdin = new EventEmitter();
    sink.stdin.write = bytes => { chunks.push(Buffer.from(bytes)); return true; };
    let ring;
    const player = createPlayer({ video(id, file) { ring = file; } }, {
        directory: dir, bufferSeconds: 0.15, clock: Date.now,
        audio: { command: 'sink', handshake: true }, spawnProcess: command => command === 'sink' ? sink : decoder
    });
    t.after(() => { player.stop(); fs.rmdirSync(dir); });
    player.ready({ video: true });
    player.start(first.sources, status => states.push(status));
    await new Promise(resolve => setImmediate(resolve));
    const frameBytes = 640 * 360 * 3 / 2;
    const frame = value => decoder.stdout.write(Buffer.alloc(frameBytes, value));
    function picture() {
        const bytes = fs.readFileSync(ring);
        return bytes[64 + bytes.readUInt32LE(20) * frameBytes];
    }
    const source = [];
    function step() {
        const audio = Buffer.alloc(9600, source.length + 1);
        source.push(audio);
        decoder.stdio[3].write(audio);
        t.mock.timers.tick(50);
    }
    [1, 2, 3].forEach(frame);
    const firstAudio = Buffer.alloc(9600, 1);
    source.push(firstAudio);
    decoder.stdio[3].write(firstAudio);
    sink.stdout.write('ready\n');
    t.mock.timers.tick(50);
    for (let i = 1; i < 8; i++) step();
    assert.equal(picture(), 3);
    assert(states.includes('buffering'));
    for (let i = 4; i <= 11; i++) frame(i);
    step();
    assert(picture() >= 8, 'video catches up to the PCM clock');
    const output = Buffer.concat(chunks);
    assert(output.length >= 7 * 9600, 'received ' + output.length + ' PCM bytes');
    assert.deepEqual(output, Buffer.concat(source).subarray(0, output.length));
});

test('a segment burst applies video backpressure and plays every queued frame', async (t) => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now: 1000 });
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'tdt-burst-'));
    const decoder = new EventEmitter();
    decoder.kill = () => {};
    decoder.stdout = new PassThrough(); decoder.stderr = new PassThrough();
    let attachment;
    const player = createPlayer({ video(id, file) { attachment = file; } }, {
        directory, bufferSeconds: 0.15, clock: Date.now, spawnProcess: () => decoder
    });
    t.after(() => { player.stop(); fs.rmdirSync(directory); });
    player.ready({ video: true }); player.start(first.sources, () => {});
    await new Promise((resolve) => setImmediate(resolve));
    decoder.stdout.write(Buffer.alloc(640 * 360 * 3 / 2 * 10));
    assert.equal(decoder.stdout.isPaused(), true);
    for (let i = 0; i < 10; i++) t.mock.timers.tick(50);
    assert.equal(fs.readFileSync(attachment).readUInt32LE(16), 10);
    assert.equal(decoder.stdout.isPaused(), false);
    // Cancelling another full burst releases the pipe and ignores old frames.
    decoder.stdout.write(Buffer.alloc(640 * 360 * 3 / 2 * 10));
    assert.equal(decoder.stdout.isPaused(), true);
    player.stop();
    assert.equal(decoder.stdout.isPaused(), false);
    assert.equal(attachment, null);
});

test('an initial HTTP failure retries with audio and never downgrades silently to video only', async (t) => {
    const decoders = [], states = [];
    const player = createPlayer({ video() {} }, { directory: os.tmpdir(), audio: { command: 'sink', args: [] },
        log: { warn() {} }, spawnProcess(command, args) {
            assert.notEqual(command, 'sink');
            const peer = new EventEmitter(); peer.kill = () => {};
            peer.stdout = new PassThrough(); peer.stderr = new PassThrough();
            peer.stdio = [null, peer.stdout, peer.stderr, new PassThrough()];
            decoders.push({ peer, args }); return peer;
        } });
    t.after(() => player.stop());
    player.ready({ video: true }); player.start(first.sources, (status) => states.push(status));
    await delay(10);
    decoders[0].peer.stderr.write('HTTP error 503 Service Unavailable\n');
    decoders[0].peer.emit('close', 1);
    assert(states.includes('reconnecting'));
    assert.equal(decoders.length, 1, 'retry is bounded and delayed');
    for (let i = 0; i < 30 && decoders.length < 2; i++) await delay(50);
    assert.equal(decoders.length, 2);
    assert(decoders[1].args.includes('pipe:3'), 'a network fault must not remove the PCM output');
    assert(!states.includes('audio-unavailable'));
});

for (const mode of ['HLS', 'HLS muxed', 'DASH']) {
    test(mode + ' cold tune lowers bandwidth once after a timeout and retains the PCM pipe', async t => {
        t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 });
        const catalogUrl = 'https://cdn.example.org/live.' + (mode === 'DASH' ? 'mpd' : 'm3u8');
        const lowUrl = mode === 'HLS muxed' ? 'https://cdn.example.org/low.m3u8' : 'low.m3u8';
        const dashUrl = 'http://127.0.0.1:1234/dash/cap/master.m3u8?source=';
        const manifest = [
            '#EXTM3U', '#EXT-X-STREAM-INF:BANDWIDTH=400000,RESOLUTION=384x216,CODECS="avc1.4d001f,mp4a.40.2"', lowUrl,
            '#EXT-X-STREAM-INF:BANDWIDTH=1400000,RESOLUTION=640x360', 'normal.m3u8',
            '#EXT-X-STREAM-INF:BANDWIDTH=3000000,RESOLUTION=1280x720', 'high.m3u8'
        ].join('\n');
        let probes = 0;
        const args = [], states = [];
        const player = createPlayer({ video() {} }, {
            audio: {}, clock: Date.now, log: { warn() {} },
            proxy: () => ({ dashUrl, url: 'http://127.0.0.1:1234', close() {} }),
            get: async () => { probes++; return manifest; },
            spawnProcess(command, options) {
                args.push(options);
                const peer = new EventEmitter(); peer.kill = () => {};
                peer.stdout = new PassThrough(); peer.stderr = new PassThrough();
                peer.stdio = [null, peer.stdout, peer.stderr, new PassThrough()];
                return peer;
            }
        });
        t.after(() => player.stop());
        player.ready({ video: true });
        player.start([catalogUrl], state => states.push(state));
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(probes, mode === 'DASH' ? 0 : 1);
        assert.equal(args.length, 1);
        if (mode === 'DASH') assert(args[0].includes(dashUrl + encodeURIComponent(catalogUrl)));
        else assert(args[0].includes('0:p:1:v:0'));
        t.mock.timers.tick(16000);
        assert.deepEqual(states, ['reconnecting']);
        t.mock.timers.tick(1000);
        assert.equal(args.length, 2);
        if (mode === 'HLS') {
            assert(args[1].includes('0:p:0:v:0'));
            assert(args[1].includes('0:p:0:a:0'));
        } else if (mode === 'HLS muxed') {
            assert(args[1].includes(lowUrl));
            assert(args[1].includes('0:a:0'));
        } else assert(args[1].includes(dashUrl + encodeURIComponent(catalogUrl) + '&quality=low'));
        assert(args[1].includes('pipe:3'));
        t.mock.timers.tick(16000);
        assert.deepEqual(states, ['reconnecting', 'error']);
        t.mock.timers.tick(2000);
        assert.equal(args.length, 2);
    });
}

test('decoded PCM is throttled only with buffered video and drains after sink failure or cancellation', async (t) => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now: 1000 });
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'tdt-pcm-flow-'));
    const decoder = new EventEmitter(), sink = new EventEmitter();
    decoder.kill = sink.kill = () => {};
    decoder.stdout = new PassThrough(); decoder.stderr = new PassThrough();
    decoder.stdio = [null, decoder.stdout, decoder.stderr, new PassThrough()];
    sink.stdin = new PassThrough(); sink.stderr = new PassThrough(); sink.stdin.resume();
    let attachment;
    const player = createPlayer({ video(id, file) { attachment = file; } }, {
        directory, bufferSeconds: 0.15, clock: Date.now, audio: { command: 'sink', args: [], maxRetries: 0 },
        log: { warn() {} }, spawnProcess: (command) => command === 'sink' ? sink : decoder
    });
    t.after(() => { player.stop(); fs.rmdirSync(directory); });
    player.ready({ video: true }); player.start(first.sources, () => {});
    await new Promise((resolve) => setImmediate(resolve));
    decoder.stdio[3].write(Buffer.alloc(64000));
    assert.equal(decoder.stdio[3].isPaused(), false, 'PCM alone must not prevent the first video frame');
    decoder.stdout.write(Buffer.alloc(640 * 360 * 3 / 2 * 6));
    assert.equal(decoder.stdio[3].isPaused(), true, 'preserve decoded-ahead PCM instead of dropping it');
    sink.emit('close', 8);
    for (let i = 0; i < 6; i++) t.mock.timers.tick(50);
    assert.equal(fs.readFileSync(attachment).readUInt32LE(16), 6);
    assert.equal(decoder.stdio[3].isPaused(), false, 'ALSA failure must not leave the decoder blocked');
    decoder.stdio[3].write(Buffer.alloc(64000));
    decoder.stdout.write(Buffer.alloc(640 * 360 * 3 / 2 * 6));
    assert.equal(decoder.stdio[3].isPaused(), true);
    player.stop();
    assert.equal(decoder.stdio[3].isPaused(), false);
    assert.equal(decoder.stdout.isPaused(), false);
});

test('only a confirmed missing audio stream permits a video-only recovery', async (t) => {
    const decoders = [], states = [];
    const player = createPlayer({ video() {} }, { directory: os.tmpdir(), audio: { command: 'sink', args: [] },
        log: { warn() {} }, spawnProcess(command, args) {
            const peer = new EventEmitter(); peer.kill = () => {};
            peer.stdout = new PassThrough(); peer.stderr = new PassThrough();
            peer.stdio = [null, peer.stdout, peer.stderr, new PassThrough()];
            decoders.push({ peer, args }); return peer;
        } });
    t.after(() => player.stop()); player.ready({ video: true });
    player.start(first.sources, (status) => states.push(status)); await delay(10);
    decoders[0].peer.stderr.write("Stream map '0:a:0' matches no streams.\n");
    decoders[0].peer.emit('close', 1);
    assert.equal(decoders.length, 2);
    assert(!decoders[1].args.includes('pipe:3'));
    assert(states.includes('audio-unavailable'));
});
