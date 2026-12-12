'use strict';

const { EventEmitter } = require('node:events');
const test = require('node:test');
const assert = require('node:assert/strict');
const { tileId, tileOrigin, tileParents, tileWindow, tileCorners, mapDetailLevel, decodeRoads, decodeTerrain } = require('../../native/javi-carlab/cockpit-nds-tiles');
const { readIndex, memberRequests, createSource } = require('../../native/javi-carlab/cockpit-nds-source');
const { createMapLoader } = require('../../native/javi-carlab/cockpit-map-loader');
const { createMapPreview } = require('../../native/javi-carlab/cockpit-map-preview');
const { geo, world } = require('../../native/javi-carlab/navigation-map');
const { drawFreeMap, mapOrientation } = require('../../native/javi-carlab/cockpit-free-map');
const { pack } = require('../../native/javi-carlab/cockpit-nds-worker');
const { Canvas } = require('../../native/javi-carlab/vendor/kit_canvas');
const { drawTerrain } = require('../../native/javi-carlab/cockpit-map-terrain');

const malta = { latitude: 35.89, longitude: 14.46, at: 9000 };

function containing(position, level) {
    const span = 180 / (2 ** level);
    return tileId(level, Math.floor(position.longitude / span), Math.floor(position.latitude / span));
}

test('NDS signed Morton IDs round-trip and cover all four corners of the visible map', () => {
    for (const [level, x, y] of [[11, 164, 408], [11, -24, 559], [13, -8192, -4096], [15, 32767, 16383]]) {
        assert.deepEqual(tileOrigin(tileId(level, x, y)), { level, x, y });
    }
    for (const location of [malta, { latitude: 40.4, longitude: -3.71, at: 9000 }, { latitude: 0, longitude: 179.99, at: 9000 }]) {
        for (const zoom of [11.1, 13.5, 14.4, 16.5]) {
            const ids = tileWindow(location, undefined, 1025, 622, zoom);
            assert(ids.length && ids.length <= 64);
            const { level } = tileOrigin(ids[0]);
            const [x, y] = world(location, zoom);
            for (const [dx, dy] of [[-512, -311], [512, -311], [-512, 311], [512, 311]]) {
                assert(ids.includes(containing(geo(x + dx, y + dy, zoom), level)));
            }
        }
    }
});

test('the movement lookahead adds local tiles beyond the static window', () => {
    const position = { latitude: 40.4, longitude: -3.71, at: 9000 };
    const zoom = 16.5, [x, y] = world(position, zoom);
    const staticKeys = new Set(tileWindow(position, undefined, 1025, 622, zoom));
    const previous = { ...geo(x - 220, y, zoom), at: position.at - 1000 };
    const moving = tileWindow(position, previous, 1025, 622, zoom);
    const added = moving.filter(id => !staticKeys.has(id));
    assert(added.length);
    assert(Math.min(...added.map(id => tileOrigin(id).x)) > tileOrigin(containing(position, 15)).x);
});

test('zoom near a level boundary does not repeatedly select different streets', () => {
    let level = mapDetailLevel(15.05);
    for (const zoom of [15.12, 15.09, 15.18, 15.02]) {
        level = mapDetailLevel(zoom, level);
        assert.equal(level, 13);
    }
    assert.equal(mapDetailLevel(15.30, level), 15);
    assert.equal(mapDetailLevel(15.03, 15), 15);
    assert.equal(mapDetailLevel(14.86, 15), 13);
    assert.equal(mapDetailLevel(13.71, 13), 13);
});

test('adding prefetched tiles never drops a short roundabout from a visible road tile', () => {
    const roundabout = { kind: 'linked', points: [malta, { latitude: 35.892, longitude: 14.463 },
        { latitude: 35.894, longitude: 14.46 }, { latitude: 35.892, longitude: 14.457 }, malta] };
    const longRoad = { kind: 'linked', points: Array.from({ length: 7 }, () => malta) };
    const tile = { roads: Array(1180).fill(longRoad).concat(roundabout), terrain: [] };
    const key = tileId(11, 164, 408);
    const initial = pack([[key, tile]])[0][1];
    const expanded = pack([[key, tile], [tileId(11, 165, 408), tile], [tileId(11, 163, 408), tile]]);
    assert.deepEqual(expanded.find(row => row[0] === key)[1], initial);
    assert.equal(initial.at(-1).length, roundabout.points.length * 2 + 1);
});

test('turned map windows cover every corner with the vehicle below the centre', () => {
    const w = 1025, h = 622, zoom = 14.5, [x, y] = world(malta, zoom);
    for (const bearing of [0, 42, 90, 225, -69]) {
        const o = mapOrientation(w, h, bearing);
        const ids = tileWindow(malta, undefined, w, h, zoom, o);
        assert(ids.length && ids.length <= 64);
        const level = tileOrigin(ids[0]).level;
        for (const [sx, sy] of [[0, 0], [w, 0], [0, h], [w, h]]) {
            const dx = sx - o.x, dy = sy - o.y;
            assert(ids.includes(containing(geo(x + dx * o.cos - dy * o.sin, y + dx * o.sin + dy * o.cos, zoom), level)));
        }
    }
});

test('the product index joins neighboring region members and rejects external or parent paths', () => {
    const origin = tileId(11, 160, 404);
    const input = [
        `11\t${origin}\t5\t8\tfile:E35/NHE35BC5.NDS`,
        `11\t${tileId(11, 164, 404)}\t7\t8\tME__/EAA/NHEAABC5.NDS`,
        `11\t${origin}\t10\t8\tfile:../E11/NHE11BC5.NDS`,
        `11\t${origin}\t10\t8\thttps://example.invalid/map.NDS`
    ];
    const index = readIndex(Buffer.from(input.join('\n')), '/map/ME__');
    const selected = tileId(11, 164, 405);
    const { files } = memberRequests([selected], index);
    assert.equal(files.size, 2);
    for (const requested of files.values()) assert.deepEqual(Array.from(requested), [selected]);
});

test('BMD lines decode signed deltas and reject an out-of-range group', () => {
    const bits = [[0, 8], [1, 8], [2, 8], [1, 16], [0, 1], [2, 4], [8190, 13], [1, 13],
        [3, 4], [5, 4], [14, 4]].map(([value, n]) => value.toString(2).padStart(n, '0')).join('');
    const payload = Buffer.from((bits + '0'.repeat((8 - bits.length % 8) % 8)).match(/.{8}/g).map(value => parseInt(value, 2)));
    const header = Buffer.from([0x40, 0, 0, 0, 5]);
    const id = tileId(11, 164, 408);
    const [road] = decodeRoads(Buffer.concat([header, payload]), id);
    assert.equal(road.points.length, 2);
    assert(road.points[1].longitude > road.points[0].longitude && road.points[1].latitude < road.points[0].latitude);
    header.writeUInt32BE(50, 1);
    assert.throws(() => decodeRoads(Buffer.concat([header, payload]), id), /BMD offsets/);
});

test('BMD road classes survive both attribute encodings and control cockpit stroke width', () => {
    const palette = [[0x0080, 17], [0xa184, 17], [0x8100, 17]];
    const attributeWords = [
        [[0, 1], [1, 8]],                 // local street from the palette
        [[1, 1], [0xc180, 17]],           // service road with inline attributes
        [[0, 1], [2, 8]],                 // collector road from the palette
        [[1, 1], [0x6180, 17]],           // arterial with inline attributes
        [[0, 1], [0, 8]],                 // highway from the palette
        [[0, 1], [3, 8]],                 // out-of-range palette entry
        [[1, 1], [0x1e000, 17]]           // unrecognised attribute value
    ];
    const bits = [[3, 8], ...palette, [1, 8], [1, 8], [attributeWords.length, 16]];
    attributeWords.forEach((attribute, index) => {
        bits.push([0, 1], ...attribute, [2, 4], [0, 13], [index * 10, 13], [5, 4], [20, 6], [0, 6]);
    });
    const binary = bits.map(([value, n]) => value.toString(2).padStart(n, '0')).join('');
    const raw = Buffer.concat([Buffer.from([0x40, 0, 0, 0, 5]),
        Buffer.from(binary.padEnd(Math.ceil(binary.length / 8) * 8, '0').match(/.{8}/g).map(value => parseInt(value, 2)))]);
    const id = tileId(11, 164, 408);
    const roads = decodeRoads(raw, id);
    const kinds = ['local', 'service', 'collector', 'arterial', 'highway', 'linked', 'linked'];
    assert.deepEqual(roads.map(road => road.kind), kinds);
    assert.deepEqual(pack([[id, { roads, terrain: [] }]])[0][1].map(road => road[0]), kinds);
    const widths = [];
    const cv = { line(x1, y1, x2, y2, width) { widths.push(width); }, blit() {} };
    const area = { x: 0, y: 0, w: 600, h: 400 };
    for (const zoom of [15.7, 16.5]) {
        widths.length = 0;
        const ordered = [roads[1], roads[0], roads[2], roads[3], roads[4]];
        for (const road of ordered) {
            assert.equal(drawFreeMap(cv, area, road.points[0], zoom, [road]), 0);
        }
        assert.equal(widths.length, ordered.length);
        assert.ok(widths.every((width, i) => i === 0 || width > widths[i - 1]));
    }
});

test('a detail tile with auxiliary lines also shows the parent street network', t => {
    const worker = new EventEmitter();
    let request;
    worker.send = value => { request = value; };
    worker.kill = () => worker.emit('exit');
    const loader = createMapLoader({ start: () => worker });
    t.after(() => loader.close());
    const id = containing(malta, 15), [, parent, base] = tileParents(id);
    const line = kind => [kind, 35890000, 14460000, 35892000, 14464000];
    loader.update([id], 1000);
    worker.emit('message', { seq: request.seq, version: 'test',
        tiles: [[id, [line('road')], []], [parent, [line('road')], []], [base, [line('local'), line('arterial')], []]] });
    assert.deepEqual(loader.roads([id]).map(road => road.kind), ['road', 'road', 'local', 'arterial']);
});

test('the latest GPS window reuses overlapping data and ignores replies after hiding', t => {
    const requests = [];
    const worker = new EventEmitter();
    worker.send = value => requests.push(value);
    worker.kill = () => worker.emit('exit');
    const loader = createMapLoader({ start: () => worker });
    t.after(() => loader.close());
    const a = tileId(11, 164, 408), b = tileId(11, 165, 408), c = tileId(11, 166, 408);
    const points = [malta, { latitude: 35.892, longitude: 14.464 }];
    const [, [line]] = pack([[a, { roads: [{ kind: 'linked', points }], terrain: [] }]])[0];
    loader.update([a, b], 1000);
    loader.update([b, c], 2000);
    assert.equal(requests.length, 1);
    worker.emit('message', { seq: requests[0].seq, tiles: [[a, [line], []], [b, [line], []]] });
    assert.equal(loader.roads([b, c]).length, 1);
    assert.equal(loader.roads([b, c])[0].kind, 'linked');
    assert.equal(requests.length, 2, 'the new window is sent immediately after the obsolete reply');
    loader.update([b, c], 3000);
    assert.equal(requests.length, 2);
    worker.emit('message', { seq: requests[1].seq, tiles: [[b, [line], []], [c, [line], []]] });
    assert.equal(loader.roads([b, c]).length, 2);
    assert.equal(loader.roads([a]).length, 0, 'a tile no longer wanted was never materialized');
    loader.suspend();
    const revision = loader.revision();
    worker.emit('message', { seq: requests[1].seq, tiles: [[a, [line], []]] });
    assert.equal(loader.revision(), revision);
});

test('a partial map reply preserves visible streets until the map product changes', t => {
    const worker = new EventEmitter();
    let request;
    worker.send = value => { request = value; };
    worker.kill = () => {};
    const loader = createMapLoader({ start: () => worker });
    t.after(() => loader.close());
    const near = tileId(11, 164, 408), margin = tileId(11, 165, 408);
    const points = [malta, { latitude: 35.892, longitude: 14.464 }];
    loader.update([near], 1000);
    worker.emit('message', { seq: request.seq, version: 'a', tiles: pack([
        [near, { roads: [{ kind: 'linked', points }], terrain: [] }]
    ]) });
    const street = loader.roads([near])[0];
    assert(street);
    loader.update([near, margin], 2000);
    worker.emit('message', { seq: request.seq, version: 'a', incomplete: true, tiles: [[near, [], []]] });
    assert.equal(loader.roads([near])[0], street);
    loader.update([near, margin], 8000);
    worker.emit('message', { seq: request.seq, version: 'b', tiles: [[near, [], []]] });
    assert.equal(loader.roads([near]).length, 0);
});

test('the main map keeps POIs from an unread cell until its retry confirms the result', t => {
    const worker = new EventEmitter(), requests = [];
    worker.send = value => requests.push(value);
    worker.kill = () => {};
    const loader = createMapLoader({ start: () => worker });
    t.after(() => loader.close());
    const centre = [0, 2000], near = containing({ latitude: .0001, longitude: .0001 }, 13);
    const west = tileId(13, -1, 0), east = tileId(13, 1, 0);
    const library = { id: 'm:15:poi', category: 15060, latitude: .0001, longitude: .002, name: 'Biblioteca' };
    const charger = { id: 'm:16:charger', category: 13000, latitude: .0001, longitude: .003, name: 'Cargador' };
    const previous = { id: 'm:17:poi', category: 21080, latitude: .0001, longitude: -.003, name: 'Auditorio' };
    const newPoint = { id: 'm:18:poi', category: 21080, latitude: .0001, longitude: .026, name: 'Centro cultural' };
    const update = (ids, now) => loader.update(ids, now, { viewRoads: true, names: true, poiKeys: ids, roadNameCentre: centre });
    const base = (version = 'v1') => {
        const { seq, keys } = requests.at(-1);
        worker.emit('message', { seq, version, tiles: keys.map(key => [key, [], []]) });
        return seq;
    };
    const places = (seq, localPois, rest) =>
        worker.emit('message', { seq, version: 'v1', mapNames: [], localPois, ...rest });
    update([west, near], 1000);
    const first = base();
    places(first, [charger, library, previous]);
    assert.deepEqual(loader.localPois(), [charger, library, previous]);

    update([near, east], 2000);
    const incomplete = base();
    places(incomplete, [newPoint], { incompletePoiKeys: [near] });
    assert.deepEqual(loader.localPois().map(point => point.id).sort(), [charger, library, newPoint].map(point => point.id).sort());
    assert.equal(loader.localPois()[0], charger, 'a retained charger is still ranked ahead of the other points');
    places(first, [previous], { incompletePoiKeys: [west] });
    assert.equal(loader.localPois().length, 3, 'an obsolete window does not replace the current one');
    update([near, east], 6999);
    assert.equal(requests.length, 2);
    update([near, east], 7000);
    assert.equal(requests.length, 3, 'retry the unread cell without waiting a minute');
    places(base(), [newPoint]);
    assert.deepEqual(loader.localPois(), [newPoint], 'an empty confirmed cell removes the old points');

    update([near], 9000);
    base('v2');
    assert.deepEqual(loader.localPois(), [], 'a different map product has its own points');
});

test('the main map keeps independent street names and POI ownership across window changes', t => {
    const child = new EventEmitter(), requests = [];
    child.send = request => requests.push(request);
    child.kill = () => {};
    const loader = createMapLoader({ start: () => child });
    t.after(() => loader.close());
    const west = tileId(13, 0, 0), east = tileId(13, 1, 0);
    const place = (id, longitude) => ({ id, name: id, category: 20050, latitude: .005, longitude });
    const westPin = place('west', .006), eastPin = place('east', .024), fartherPin = place('farther', .026);
    const labels = (key, centre) => ({ viewRoads: true, names: true, poiKeys: [key],
        poiCentre: centre, roadNameCentre: [5000, 5000] });
    const reply = (request, payload, version = 'v1') => child.emit('message', { seq: request.seq, version, ...payload });

    loader.update([west], 1000, labels(west, [5000, 6000]));
    const first = requests[0];
    assert.equal(first.splitPois, true);
    reply(first, { tiles: [[west, [], []]] });
    reply(first, { mapNames: [westPin] });
    assert.deepEqual(loader.mapNames(), [westPin]);
    assert.deepEqual(loader.localPois(), []);
    reply(first, { poiData: true, localPois: [westPin] });
    assert.deepEqual(loader.localPois(), [westPin]);

    loader.update([east], 1500, labels(east, [5000, 24000]));
    const second = requests[1];
    reply(second, { tiles: [[east, [], []]] });
    reply(second, { poiData: true, localPois: [eastPin] }, 'foreign');
    assert.deepEqual(loader.localPois(), [westPin], 'a reply from another product cannot clear the visible pins');
    reply(second, { poiData: true, localPois: [eastPin] });
    assert.deepEqual(loader.localPois(), [eastPin], 'POIs can arrive ahead of the optional street names');
    reply(first, { mapNames: [], localPois: [] });
    reply(first, { poiData: true, localPois: [] });
    assert.deepEqual(loader.mapNames(), [westPin]);
    assert.deepEqual(loader.localPois(), [eastPin]);

    loader.update([east], 2100, labels(east, [5000, 26000]));
    const refresh = requests[2];
    assert.equal(refresh.poisOnly, true, 'a visible pin set can rerank without waiting for street names');
    assert.equal(refresh.baseSeq, second.seq);
    reply(refresh, { poiRefresh: true, baseSeq: second.seq, localPois: [fartherPin] });
    reply(second, { mapNames: [eastPin], localPois: [eastPin] });
    assert.deepEqual(loader.mapNames(), [eastPin]);
    assert.deepEqual(loader.localPois(), [fartherPin], 'a late combined reply cannot replace the reranked points');
});

test('a reserve survives incomplete terrain only while the same BMW point is awaiting confirmation', t => {
    const worker = new EventEmitter(), requests = [];
    worker.send = value => requests.push(value);
    worker.kill = () => {};
    const loader = createMapLoader({ start: () => worker });
    t.after(() => loader.close());
    const centre = [1000, 1000], tile = tileId(13, 0, 0), east = tileId(13, 1, 0);
    const reserve = { id: 'm:1:poi', category: 20030, outdoor: 'reserve',
        latitude: .001, longitude: .001, name: 'Marjal de ensayo' };
    const other = { ...reserve, id: 'm:2:poi', longitude: .002 };
    const park = { ...reserve, id: 'm:3:poi', longitude: .003, outdoor: 'park' };
    const remote = { ...reserve, id: 'm:4:poi', longitude: .024 };
    function receive(keys, now, localPois, pendingProtectedSites) {
        loader.update(keys, now, { viewRoads: true, names: true, poiKeys: keys, roadNameCentre: centre });
        const { seq } = requests.at(-1), version = 'v1';
        worker.emit('message', { seq, version, tiles: keys.map(key => [key, [], []]) });
        worker.emit('message', { seq, version, mapNames: [], localPois, pendingProtectedSites });
    }
    receive([tile, east], 1000, [reserve, other, park, remote]);
    receive([tile], 5000, [], [reserve.id, park.id, remote.id, 'm:5:poi']);
    assert.deepEqual(loader.localPois(), [reserve]);
    receive([tile, east], 10000, []);
    assert.deepEqual(loader.localPois(), [], 'confirmed terrain can remove the point');
});

test('a budgeted main-map window cannot replace a full road tile already on screen', t => {
    const worker = new EventEmitter(), requests = [];
    worker.send = value => requests.push(value);
    worker.kill = () => {};
    const loader = createMapLoader({ start: () => worker });
    t.after(() => loader.close());
    const west = tileId(15, 2638, 6541), east = tileId(15, 2639, 6541);
    const [, parent] = tileParents(west);
    const layers = { viewRoads: true };
    const local = ['local', 35890000, 14461000, 35892000, 14464000];
    const service = ['service', 35890000, 14462000, 35892000, 14465000];
    const update = (keys, now) => loader.update(keys, now, layers);
    const reply = (roads, sliced, version = 'a') => worker.emit('message', {
        seq: requests[requests.length - 1].seq, version, tiles: [[parent, roads, [], sliced]]
    });

    update([west], 1000);
    reply([local, service], false);
    const full = loader.roads([west]);
    update([west, east], 1250);
    reply([local], true);
    assert.deepEqual(loader.roads([west, east]), full);

    update([east], 1500);
    reply([local], true, 'b');
    assert.deepEqual(loader.roads([east]).map(road => road.kind), ['local']);
    update([west, east], 1750);
    reply([local, service], false, 'b');
    assert.deepEqual(loader.roads([east]).map(road => road.kind), ['local', 'service']);
});

test('a later complete tile adds roads to a previously partial read across regions', t => {
    let request;
    const worker = new EventEmitter();
    worker.send = value => { request = value; };
    worker.kill = () => {};
    const loader = createMapLoader({ start: () => worker });
    t.after(() => loader.close());
    const id = tileId(15, 2638, 6541);
    const roads = [['linked', 35890000, 14461000, 35892000, 14464000],
        ['road', 35890000, 14462000, 35892000, 14465000]];
    loader.update([id], 1000);
    worker.emit('message', { seq: request.seq, version: 'test', incomplete: true, tiles: [[id, roads.slice(0, 1), []]] });
    assert.equal(loader.roads([id]).length, 1);
    loader.update([id], 6000);
    worker.emit('message', { seq: request.seq, version: 'test', tiles: [[id, roads, []]] });
    assert.deepEqual(loader.roads([id]).map(road => road.kind), ['linked', 'road']);
});

test('turning within the same window fills newly visible clipped tiles without renewing terrain or names', t => {
    const worker = new EventEmitter(), requests = [];
    worker.send = value => requests.push(value);
    worker.kill = () => {};
    const loader = createMapLoader({ start: () => worker });
    t.after(() => loader.close());
    const west = tileId(11, 1040, 770), east = tileId(11, 1041, 770);
    const keys = [west, east];
    const road = ['arterial', 39000000, 2800000, 39100000, 2800000];
    const land = ['land', 39000000, 2800000, 39100000, 2800000, 39100000, 2810000];
    const update = (now, viewPriority, viewZoom = 12.35) => loader.update(keys, now,
        { viewRoads: true, landCover: true, names: true, viewPriority, viewZoom });

    update(1000, [west]);
    const base = requests[0];
    worker.emit('message', { seq: base.seq, version: 'a', tiles: [[west, [road], [land], true], [east, [], [land], true]] });
    const terrain = loader.terrain(keys).map(tile => tile.terrain);
    const before = loader.roads(keys);
    update(1250, [west, east]);
    const turn = requests[1];
    assert.deepEqual(turn.roadTargets, [east]);
    assert.equal(turn.landCover, undefined);
    assert.equal(turn.names, undefined);
    assert.equal(loader.roads(keys), before);

    // The full-window label response still belongs to the original request.
    const names = [{ name: 'Locality' }];
    worker.emit('message', { seq: base.seq, version: 'a', mapNames: names });
    assert.equal(loader.mapNames(), names);
    worker.emit('message', { seq: turn.seq, version: 'a', roadRefresh: true, roadTiles: [[east, [road], [], false]] });
    assert.equal(loader.roads(keys).length, 2);
    loader.terrain(keys).forEach((tile, i) => assert.equal(tile.terrain, terrain[i]));

    update(2100, [east, west]);
    assert.equal(requests.length, 2);
    update(2350, [west, east], 14.5);
    assert.deepEqual(requests[2].roadTargets, [west, east]);
    update(2600, [east], 14.5);
    // The old reply is ignored when the clipped tile leaves the panel.
    worker.emit('message', { seq: requests[2].seq, version: 'a', roadRefresh: true,
        roadTiles: [[west, [['local', 39000000, 2800000, 39100000, 2800000]], [], false],
            [east, [['local', 39000000, 2900000, 39100000, 2900000]], [], false]] });
    assert.deepEqual(loader.roads(keys).map(value => value.kind), ['arterial', 'arterial', 'local']);
    update(3400, [west, east], 14.5);
    assert.deepEqual(requests[3].roadTargets, [west]);
    loader.hideView();
    worker.emit('message', { seq: requests[3].seq, version: 'a', roadRefresh: true,
        roadTiles: [[west, [['service', 39000000, 2800000, 39100000, 2800000]], [], false]] });
    assert.deepEqual(loader.roads(keys).map(value => value.kind), ['arterial', 'arterial', 'local']);
});

test('an obsolete tile is rejected before its coordinates are accessed; its shared parent stays available', t => {
    const worker = new EventEmitter(), requests = [];
    worker.send = value => requests.push(value); worker.kill = () => {};
    const loader = createMapLoader({ start: () => worker }); t.after(() => loader.close());
    const a = tileId(15, 1, 1), b = tileId(15, 2, 1), far = tileId(15, 500, 500);
    const parent = tileId(13, 0, 0);
    const stale = ['road', 0, 0, 1, 1];
    Object.defineProperty(stale, 1, { get() { throw Error('Obsolete vertex accessed'); } });
    loader.update([a], 1000); loader.update([b], 1100);
    worker.emit('message', { seq: requests[0].seq, tiles: [[a, [stale], []], [parent, [['linked', 0,0,1,1]], []]] });
    assert.equal(requests.length, 2);
    assert.equal(loader.roads([b])[0].kind, 'linked');
    loader.update([far], 1200);
    const revision = loader.revision();
    worker.emit('message', { seq: requests[1].seq, tiles: [[b, [stale], []]] });
    assert.deepEqual(requests[2].keys, [far]);
    assert.equal(loader.revision(), revision);
    worker.emit('message', { seq: requests[2].seq, tiles: [] });
    assert.equal(loader.loading(), false);
});

test('BMD terrain distinguishes urban parks, woodland and water and preserves strip breaks', () => {
    const types = [0x9f, 0x34, 0x97, 0x84, 0x51, 0x82, 0x4a, 0x4b, 0x52, 0x59, 0x95, 0x99,
        0x06, 0x38, 0x3a, 0x3b, 0x40, 0x53, 0x54, 0x56, 0x61, 0x88, 0x96, 0xb1, 0xb3,
        0x01, 0x03, 0x04, 0x05, 0x11, 0x1a, 0xb2, 0xb5, 0xb6, 0xc0];
    const fields = [[types.length, 8]];
    for (const type of types) {
        fields.push([type, 8], [1, 16], [0, 1], [6, 4], [100, 13], [50, 13], [3, 4], [0, 2]);
        for (const [dx, dy, flags] of [[5, 0, 0], [0, 5, 1], [7, 7, 0], [-4, 0, 0], [0, 4, 2]])
            fields.push([dx & 15, 4], [dy & 15, 4], [flags, 2]);
    }
    let bits = fields.map(([value, n]) => value.toString(2).padStart(n, '0')).join('');
    bits = bits.padEnd(Math.ceil(bits.length / 8) * 8, '0');
    const blob = Buffer.concat([Buffer.from([0x80, 0, 0, 0, 5]),
        Buffer.from(bits.match(/.{8}/g).map(value => parseInt(value, 2)))]);
    const id = tileId(13, 658, 1633), decoded = decodeTerrain(blob, id);
    assert.deepEqual(decoded.map(mesh => [mesh.kind, mesh.points.length]),
        [['land', 3], ['land', 3], ['urban', 3], ['urban', 3], ['water', 3], ['water', 3]]);
    const layers = ['park', 'woodland', 'airfield', 'runway', 'protected', 'recreation', 'canal', 'coastalWater'];
    assert.deepEqual(decodeTerrain(blob, id, true).slice(decoded.length).map(mesh => [mesh.kind, mesh.points.length]),
        layers.flatMap(kind => [[kind, 3], [kind, 3]]));
    assert.deepEqual(decodeTerrain(blob, id, true, true).slice(decoded.length).map(mesh => [mesh.kind, mesh.points.length]),
        layers.map(kind => kind === 'recreation' ? 'golfCourse' : kind)
            .concat('commercialArea', 'industrialCommercial', 'square', 'gardenSquare', 'parkingArea', 'cemetery',
            'recreation', 'amusementPark', 'animalPark', 'beach', 'riverSurface', 'education', 'healthcare')
            .flatMap(kind => [[kind, 3], [kind, 3]]));
    assert(decoded[1].points[0].longitude > decoded[0].points[2].longitude);
    assert(decoded[1].points[0].latitude > decoded[0].points[2].latitude);
    const downtown = tileId(15, 2632, 6532);
    const footprintKinds = ['buildingFootprint', 'commercialFootprint', 'commercialFootprint', 'terminalFootprint',
        'landmarkFootprint', 'healthcareFootprint', 'landmarkFootprint'];
    const footprints = meshes => meshes.filter(mesh => mesh.kind.endsWith('Footprint')).map(mesh => [mesh.kind, mesh.points.length]);
    assert.deepEqual(footprints(decodeTerrain(blob, downtown, true, true)), footprintKinds.flatMap(kind => [[kind, 3], [kind, 3]]));
    assert.deepEqual(footprints(decodeTerrain(blob, downtown, true)), []);
    assert.deepEqual(footprints(decodeTerrain(blob, id, true, true)), []);
    assert.throws(() => decodeTerrain(blob.subarray(0, -1), id), /BMD size/);
});

test('optional central terrain leaves room for complete baseline tiles', () => {
    const first = tileId(11, 40, 350), second = tileId(13, 160, 1400);
    const land = count => ({ kind: 'land', points: Array(count).fill(malta) });
    const footprints = { kind: 'buildingFootprint', points: Array(50).fill(malta) };
    const commercial = { kind: 'commercialFootprint', points: Array(50).fill(malta) };
    const records = (kind, count) => pack([
        [first, { roads: [], terrain: [land(20000), { kind, points: Array(count).fill(malta) }] }],
        [second, { roads: [], terrain: [land(15000), commercial, footprints] }]
    ], [second]).map(record => record[2].map(mesh => mesh[0]));
    for (const kind of ['canal', 'industrialCommercial', 'commercialArea', 'cemetery', 'animalPark', 'beach', 'education', 'healthcare']) {
        assert.deepEqual(records(kind, 1001), [['land'], ['land', 'buildingFootprint', 'commercialFootprint']]);
        assert.deepEqual(records(kind, 1000), [['land', kind], ['land']]);
        assert.deepEqual(records(kind, 950), [['land', kind], ['land', 'buildingFootprint']]);
    }
});

test('a dense main-map packet reserves complete routes at the current scale across the visible tiles', () => {
    const near = containing(malta, 11), { x, y } = tileOrigin(near);
    const next = tileId(11, x, y + 1), border = tileId(11, x, y - 1);
    const line = (kind, count) => ({ kind, points: Array(count).fill(malta) });
    const filler = Array.from({ length: 205 }, () => line('local', 200));
    const tiles = [[near, { roads: filler, terrain: [] }],
        [next, { roads: [line('trunk', 19), line('highway', 32), line('ferry', 9)], terrain: [] }],
        [border, { roads: [line('arterial', 21)], terrain: [] }]];
    const keys = [near, next, border];
    assert.equal(pack(tiles, keys).find(row => row[0] === next)[1].length, 0);
    const packet = pack(tiles, keys, [near, next], 12.35);
    const sent = packet.find(row => row[0] === next)[1];
    assert.deepEqual(sent.map(row => [row[0], (row.length - 1) / 2]), [['trunk', 19], ['highway', 32], ['ferry', 9]]);
    assert.equal(packet.find(row => row[0] === border)[1][0][0], 'arterial');
    assert.equal(packet.find(row => row[0] === near)[3], true, 'the remaining streets are a partial tile');
    const points = packet.reduce((n, [, roads]) => n + roads.reduce((sum, road) => sum + (road.length - 1) / 2, 0), 0);
    assert.ok(points <= 40000);
    const collectorRoads = filler.map(road => ({ ...road, kind: 'collector' })).concat(line('collector', 149));
    const collectors = [[near, { roads: collectorRoads, terrain: [] }], ...tiles.slice(1)];
    const coast = pack(collectors, keys, [near, next], 12.35);
    assert.ok(coast.find(row => row[0] === next)[1].some(road => road[0] === 'ferry'),
        'visible ferry links fit before dense secondary roads');
    const small = tiles.slice(1);
    assert.deepEqual(pack(small, keys, [near, next], 12.35), pack(small, keys));
});

test('visible main-map terrain and its ancestor take precedence over prefetched tiles', () => {
    const target = tileId(13, 160, 1400), ancestor = tileId(11, 40, 350);
    const far = tileId(11, 40, 351), border = tileId(11, 41, 350);
    const mesh = (kind, count) => ({ kind, points: Array(count).fill(malta) });
    const tiles = [[far, { roads: [], terrain: [mesh('land', 8000)] }],
        [ancestor, { roads: [], terrain: [mesh('land', 15000)] }],
        [target, { roads: [], terrain: [mesh('land', 15000), mesh('protected', 3000)] }],
        [border, { roads: [], terrain: [mesh('land', 2000)] }]];
    const requested = [target, far, border];
    const layers = records => records.map(([id, , terrain]) => [id, terrain.map(p => p[0])]);
    const before = layers(pack(tiles, requested));
    assert.deepEqual(before.find(([id]) => id === target)[1], []);
    assert.deepEqual(layers(pack(tiles, requested, [target])), [
        [far, []], [ancestor, ['land']], [border, ['land']], [target, ['land', 'protected']]
    ]);
    assert.deepEqual(layers(pack(tiles, requested, [ancestor])), before, 'a key outside the request cannot change priority');
    const dense = [
        [ancestor, { roads: [], terrain: [mesh('land', 9000), mesh('woodland', 18000)] }],
        [target, { roads: [], terrain: [mesh('land', 12000), mesh('water', 1000), mesh('protected', 1000)] }]
    ];
    assert.deepEqual(layers(pack(dense, [target], [target])), [
        [ancestor, ['land']], [target, ['land', 'water', 'protected']]
    ], 'a large woodland class cannot exclude the complete coastline or smaller visible classes');
});

test('a packet identifies deferred woodland over two full land masks without reallocating terrain', () => {
    const target = containing(malta, 13), [ancestor] = tileParents(target).slice(1);
    const parent = tileOrigin(ancestor), other = tileId(11, parent.x + 1, parent.y);
    const lands = id => ({ kind: 'land', points: tileCorners(id) });
    const mesh = (kind, count) => ({ kind, points: Array(count).fill(malta) });
    const cell = (...terrain) => ({ roads: [], terrain });
    const tiles = [[other, cell(lands(other), mesh('urban', 30000))],
        [ancestor, cell(lands(ancestor), mesh('woodland', 2500))],
        [target, cell(lands(target), mesh('woodland', 4000))]];
    const keys = [other, target], output = (priority = keys, data = tiles) => pack(data, keys, priority, 14);
    const row = packet => packet.find(item => item[0] === target);
    const packet = output();
    assert.deepEqual(row(packet)[2].map(shape => shape[0]), ['land']);
    assert.deepEqual(row(packet)[6], [ancestor, 'woodland']);
    assert.deepEqual(packet.find(item => item[0] === other)[2].map(shape => shape[0]), ['land', 'urban']);
    assert.equal(row(output(undefined, [tiles[0], tiles[1], [target, cell(mesh('land', 3), mesh('woodland', 4000))]]))[6], undefined,
        'partial land cannot carry a parent cover through a coastline');
    assert.equal(row(output(undefined, [tiles[0], tiles[1], [target, cell(lands(target), mesh('woodland', 36001))]]))[6], undefined,
        'a class that cannot fit a packet is not recoverable through the deferred read');
    assert.equal(row(output([other]))[6], undefined, 'prefetched tiles do not carry a visible fallback');
    const known = { entries: [[ancestor, ['land', 'woodland']], [target, ['land']]], spareVertices: 36000 };
    const refresh = pack([[other, cell(lands(other), mesh('urban', 33000))], tiles[1], tiles[2]], keys, keys, 14, known);
    assert.deepEqual(row(refresh)[2], []);
    assert.deepEqual(row(refresh)[6], [ancestor, 'woodland'], 'a confirmed cached mask carries the same fallback');
});

test('verified ground frees transmission space for whole terrain classes when there is cache room', () => {
    const ancestor = tileId(11, 40, 350), target = tileId(13, 160, 1400);
    const mesh = (kind, count) => ({ kind, points: Array(count).fill(malta) });
    const tiles = [[ancestor, { roads: [], terrain: [mesh('land', 9000), mesh('woodland', 18000)] }],
        [target, { roads: [], terrain: [mesh('land', 12000), mesh('water', 1000), mesh('protected', 1000)] }]];
    const known = { entries: [[ancestor, ['land']], [target, ['land', 'water', 'protected']]] };
    const names = records => records.map(([, , terrain]) => terrain.map(p => p[0]));
    assert.deepEqual(names(pack(tiles, [target], [target], 14, known)), [[], []], 'a full cache uses the original selection budget');
    const fresh = pack(tiles, [target], [target], 14, { ...known, spareVertices: 36000 });
    assert.deepEqual(names(fresh), [['woodland'], []]);
    assert.deepEqual(fresh.map(row => row[5]), [['land'], ['land', 'water', 'protected']]);
    assert.equal((fresh[0][2][0].length - 1) / 2, 18000);
});

test('only an omitted visible terrain class that can fit another packet asks for a follow-up', () => {
    const visible = tileId(11, 40, 350), border = tileId(11, 41, 351);
    const mesh = (kind, count) => ({ kind, points: Array(count).fill(malta) });
    function progress(woodland, priority = [visible]) {
        const result = {}, tiles = [[visible, { roads: [], terrain: [mesh('land', 28000), mesh('woodland', woodland)] }],
            [border, { roads: [], terrain: [mesh('land', 12000)] }]];
        pack(tiles, [visible, border], priority, 14, undefined, result);
        return result.terrainPending;
    }
    assert.equal(progress(12000), true);
    assert.equal(progress(37000), undefined, 'an indivisible class larger than the packet cannot be recovered this way');
    assert.equal(progress(7000), undefined, 'a distant tile alone should not trigger another read');
});

test('a visible map completes its terrain after drawing without repeating or filling a hidden map', async t => {
    const child = new EventEmitter(), requests = [], releases = [];
    child.send = request => request.releaseTerrain ? releases.push(request.releaseTerrain) : requests.push(request);
    child.kill = () => {};
    const loader = createMapLoader({ start: () => child });
    t.after(() => loader.close());
    const key = tileId(11, 40, 350), ids = [key];
    const mesh = kind => [kind, 35900000, 14460000, 35901000, 14461000, 35902000, 14462000];
    const update = (now, zoom, progressiveTerrain = true) => loader.update(ids, now,
        { viewRoads: true, names: true, progressiveTerrain, roadNameCentre: [35000000, zoom] });
    const reply = (kind, extra) => child.emit('message', { tiles: [[key, [], [mesh(kind)]]],
        seq: requests.at(-1).seq, version: 'v1', terrainPending: true, ...extra });

    update(0, 1000);
    reply('land');
    update(600, 1000);
    assert.equal(requests.length, 1, 'the first packet is drawn before the follow-up');
    loader.terrainDrawn();
    await new Promise(setImmediate);
    assert.equal(requests.length, 2);
    assert.deepEqual(releases, [], 'the follow-up takes ownership of the cached meshes');
    assert.equal(requests[1].terrainOnly, requests[0].seq);
    assert.deepEqual(requests[1].knownTerrain.entries, [[key, ['land']]]);
    child.emit('message', { seq: requests[0].seq, version: 'v1', mapNames: [{ name: 'Lugar de ensayo' }] });
    assert.equal(loader.mapNames()[0].name, 'Lugar de ensayo', 'the original names request keeps its owner');
    reply('woodland', { terrainOnly: true });
    loader.terrainDrawn();
    update(1800, 1000);
    assert.equal(requests.length, 2, 'the same request cannot keep asking for extra terrain');
    assert.deepEqual(loader.terrain(ids)[0].terrain.map(p => p.kind), ['land', 'woodland']);

    update(2700, 2000);
    loader.hideView();
    reply('water');
    update(3600, 2000, false);
    update(4500, 2000);
    assert.equal(requests.length, 3, 'a reply arriving after hiding cannot arm a follow-up');
    assert.deepEqual(releases, [requests[2].seq], 'an in-flight reply releases its meshes when hidden');

    update(5400, 3000);
    reply('woodland');
    loader.terrainDrawn();
    loader.hideView();
    await new Promise(setImmediate);
    assert.equal(requests.length, 4, 'hiding before the next turn cancels the follow-up');
    assert.deepEqual(releases, [requests[2].seq, requests[3].seq]);
});

test('the main map advertises only verified terrain and retries an omission it cannot satisfy', t => {
    const child = new EventEmitter(), requests = [];
    child.send = request => requests.push(request);
    child.kill = () => {};
    const loader = createMapLoader({ start: () => child });
    t.after(() => loader.close());
    const key = tileId(13, 160, 1400), ids = [key];
    const land = ['land', 35900000, 14460000, 35901000, 14461000, 35902000, 14462000];
    const update = (now, names) => loader.update(ids, now, { viewRoads: true, names });
    const reply = (tile, incomplete) => child.emit('message', { tiles: [tile], seq: requests.at(-1).seq, version: 'v1', incomplete });
    update(0, false);
    reply([key, [], [land]], true);
    update(5000, true);
    assert.equal(requests[1].knownTerrain, undefined, 'an incomplete read must not suppress a complete class');
    reply([key, [], [land]]);
    const previous = loader.terrain(ids)[0].terrain;
    update(66000, true);
    assert.deepEqual(requests[2].knownTerrain.entries, [[key, ['land']]]);
    reply([key, [], [], false, null, ['land', 'water']]);
    assert.equal(loader.terrain(ids)[0].terrain, previous);
    update(70999, true);
    assert.equal(requests.length, 3);
    update(71000, true);
    assert.equal(requests.length, 4);
    assert.deepEqual(requests[3].knownTerrain.entries, [[key, ['land']]]);
});

test('main terrain recovers classes omitted by the worker budget and keeps them through later wide views', t => {
    const child = new EventEmitter(), requests = [];
    child.send = request => requests.push(request);
    child.kill = () => {};
    const loader = createMapLoader({ start: () => child });
    t.after(() => loader.close());
    const nearby = tileId(11, 164, 408), target = tileId(11, 165, 408);
    const point = [malta, { latitude: 35.892, longitude: 14.464 }, { latitude: 35.9, longitude: 14.46 }];
    const land = count => ({ kind: 'land', points: Array.from({ length: count }, (_, i) => point[i % 3]) });
    const protectedArea = { kind: 'protected', points: land(1200).points };
    const wide = [
        [nearby, { roads: [], terrain: [land(20000)] }],
        [target, { roads: [], terrain: [land(15500), protectedArea] }]
    ];
    function receive(keys, data, now, version = 'one', incomplete = false) {
        loader.update(keys, now, { viewRoads: true });
        const tiles = pack(data, keys);
        child.emit('message', { tiles, seq: requests.at(-1).seq, version, incomplete });
        return tiles;
    }
    const first = receive([nearby, target], wide, 1000);
    assert.deepEqual(first[1][2].map(mesh => mesh[0]), ['land']);
    const initial = loader.terrain([target])[0].terrain;
    receive([target], wide.slice(1), 2000);
    const recovered = loader.terrain([target])[0].terrain;
    assert.deepEqual(recovered.map(mesh => mesh.kind), ['land', 'protected']);
    assert.equal(recovered[0], initial[0], 'the verified land keeps its identity');
    receive([nearby, target], wide, 3000);
    assert.equal(loader.terrain([target])[0].terrain, recovered);
    receive([target], [[target, { roads: [], terrain: [{ kind: 'protected', points: point.slice() }] }]], 4000, 'two', true);
    const partial = loader.terrain([target])[0].terrain;
    assert.deepEqual(partial.map(mesh => mesh.kind), ['protected'], 'the new map product has its own coverage');
    receive([target], wide.slice(1), 9010, 'two');
    const complete = loader.terrain([target])[0].terrain;
    assert.equal(complete.filter(mesh => mesh.kind === 'protected').length, 1);
    assert.equal(complete.find(mesh => mesh.kind === 'protected').points.length, protectedArea.points.length);
});

test('the main map loads late regions from the compact index and keeps the separate cockpit reader', async t => {
    const { mkdtemp, mkdir, writeFile, rm } = require('node:fs/promises');
    const { tmpdir } = require('node:os');
    const { join, basename } = require('node:path');
    const root = await mkdtemp(join(tmpdir(), 'bmw-map-index-'));
    t.after(() => rm(root, { force: true, recursive: true }));
    const product = join(root, 'AMD_TEST'), dir = join(product, 'ME__');
    await mkdir(dir, { recursive: true });
    await writeFile(join(product, 'ROOT.NDS'), '');
    await writeFile(join(dir, '0ME__TEST.NDS'), '');
    const rows = [];
    for (let x = 0; x < 8200; x++) rows.push(`15\t${tileId(15, x, 6600)}\t1\t1`);
    const early = rows.join('\n'), local = tileId(13, -169, 1839), nearby = tileId(13, -168, 1839);
    const index = Buffer.from(`@file:ME__/E11/NHE11EI9.NDS\n${early}\n` +
        `@file:E17/NHE17EI9.NDS\n13\t${local}\t2\t1\n` +
        `@file:EZ_/OMEZ_EI9.NDS\n13\t${local}\t1\t1\n`);
    const commands = [];
    const read = createSource({ root, exec: (_, args, options, done) => {
        commands.push([args[0], basename(args[1]), args.slice(2)]);
        if (args[0] === 'map-index') return done(null, index);
        if (args[0] === 'index') return done(null, Buffer.from(`13\t${local}\t1\t1\tE11/NHE11EI9.NDS\n`));
        if (args[0] === 'map-tiles' || args[0] === 'tiles') return done(null, Buffer.alloc(0));
        assert.fail('unexpected NDS operation ' + args[0]);
    } });
    await read([local], { viewRoads: true });
    await read([nearby], { viewRoads: true });
    await read([local]);
    assert.deepEqual(commands, [
        ['map-index', '0ME__TEST.NDS', []], ['map-tiles', 'NHE17EI9.NDS', [String(local)]],
        ['map-tiles', 'NHE17EI9.NDS', [String(nearby)]], ['index', '0ME__TEST.NDS', []],
        ['tiles', 'NHE11EI9.NDS', [String(local)]]
    ]);
});

test('grouped catalog rows preserve signed detail tiles, coverage across the date line and member ownership', async t => {
    const { mkdtemp, mkdir, writeFile, rm } = require('node:fs/promises');
    const { tmpdir } = require('node:os');
    const { join, basename } = require('node:path');
    const root = await mkdtemp(join(tmpdir(), 'bmw-grouped-index-'));
    t.after(() => rm(root, { force: true, recursive: true }));
    const product = join(root, 'AMD_TEST'), dir = join(product, 'ME__');
    await mkdir(dir, { recursive: true });
    await writeFile(join(product, 'ROOT.NDS'), '');
    await writeFile(join(dir, '0ME__TEST.NDS'), '');
    const east = tileId(15, 32767, 6600), west = tileId(15, -32768, 6600), absent = tileId(15, -32768, 6601);
    assert(east < 0 && west < 0);
    const index = Buffer.from([
        '@file:ME__/E35/NHE35EI9.NDS', `15\t${east}\t2\t1`, `13\t${absent}\t1\t1`,
        '@file:../E33/NHE33EI9.NDS', `15\t${absent}\t1\t1`, `15\t${absent}\t1`,
        `15\t${absent}\t1\t1\thttps://example.invalid/map.NDS`,
        `15\t${west}\t1\t1\tEAA/NHEAAEI9.NDS`
    ].join('\r\n'));
    const requests = [];
    const read = createSource({ root, exec: (_, args, options, done) => {
        if (args[0] === 'map-index') return done(null, index);
        assert.equal(args[0], 'map-tiles');
        requests.push([basename(args[1]), args.slice(2)]);
        return done(null, Buffer.alloc(0));
    } });
    const result = await read([west, absent], { viewRoads: true });
    assert.deepEqual(requests, [['NHE35EI9.NDS', [String(west)]], ['NHEAAEI9.NDS', [String(west)]]]);
    assert.equal(result.incomplete, false);
});

test('cold map draws an early regional packet and still merges additional geometry as the details open', t => {
    const child = new EventEmitter(), requests = [];
    child.send = request => requests.push(request);
    child.kill = () => {};
    const loader = createMapLoader({ start: () => child });
    t.after(() => loader.close());
    const tile = tileId(13, 0, 0);
    const road = ['local', 1000, 1000, 2000, 2000], addedRoad = ['collector', 5000, 4000, 6000, 6000];
    const land = ['land', 0, 0, 3000, 0, 3000, 3000], addedLand = ['land', 4000, 4000, 7000, 4000, 7000, 7000];
    const visible = { viewRoads: true, viewPriority: [tile], progressiveTerrain: true, viewZoom: 16 };
    const packet = (request, data) => child.emit('message', { seq: request.seq, version: 'v1',
        incomplete: true, incompleteTiles: [tile], incompleteLineTiles: [tile], ...data });
    loader.update([tile], 1000, visible);
    const initial = requests[0];
    assert.equal(initial.previewBase, true);
    packet(initial, { basePreview: true, tiles: [[tile, [road], [land]]] });
    assert.equal(loader.status(), 'ready');
    assert.equal(loader.loading(), true, 'the regional request still owns its final reply');
    const earlyRoads = loader.roads([tile]);
    assert.equal(earlyRoads.length, 1);
    packet(initial, { basePreview: true, tiles: [[tile, [addedRoad], [addedLand]]] });
    assert.equal(loader.roads([tile]), earlyRoads, 'a duplicate provisional packet cannot move existing roads');
    loader.update([tile], 1300, { ...visible, names: true });
    assert.equal(requests.length, 1);
    packet(initial, { tiles: [[tile, [road, addedRoad], [land, addedLand]]] });
    assert.equal(requests.length, 2, 'the detail window can start as soon as the regional read ends');
    assert.equal(requests[1].names, true);
    assert.equal(requests[1].previewBase, undefined);
    assert.deepEqual(loader.roads([tile]).map(line => line.kind), ['local', 'collector']);
    assert.equal(loader.terrain([tile])[0].terrain.filter(mesh => mesh.kind === 'land').length, 2);
});

test('cold map discards provisional data after a change of window or visibility', t => {
    const child = new EventEmitter(), requests = [];
    child.send = request => requests.push(request);
    child.kill = () => {};
    const loader = createMapLoader({ start: () => child });
    t.after(() => loader.close());
    const west = tileId(13, 0, 0), east = tileId(13, 1, 0);
    const options = tile => ({ viewRoads: true, viewPriority: [tile], progressiveTerrain: true, viewZoom: 16 });
    const preview = (request, tile) => child.emit('message', { seq: request.seq, version: 'v1',
        incomplete: true, basePreview: true, tiles: [[tile, [['local', 1000, 1000, 2000, 2000]], []]] });
    loader.update([west], 1000, options(west));
    const outside = requests[0];
    loader.update([east], 1200, options(east));
    preview(outside, west);
    assert.equal(loader.loading(), true);
    assert.equal(loader.roads([west]).length, 0);
    child.emit('message', { seq: outside.seq, version: 'v1', tiles: [] });
    assert.equal(requests.length, 2);
    loader.hideView();
    preview(requests[1], east);
    assert.equal(loader.loading(), true);
    assert.equal(loader.roads([east]).length, 0);
});

test('the main map keeps complete tiles from a stopped reader and retries only the unfinished one', async t => {
    const { mkdtemp, mkdir, writeFile, rm } = require('node:fs/promises');
    const { tmpdir } = require('node:os');
    const { join } = require('node:path');
    const root = await mkdtemp(join(tmpdir(), 'bmw-bmd-interrupted-'));
    t.after(() => rm(root, { force: true, recursive: true }));
    const product = join(root, 'AMD_TEST'), dir = join(product, 'ME__');
    await mkdir(dir, { recursive: true });
    await writeFile(join(product, 'ROOT.NDS'), '');
    await writeFile(join(dir, '0ME__TEST.NDS'), '');
    const keys = [tileId(11, 0, 441), tileId(11, 1, 441)];
    const index = Buffer.from(`11\t${keys[0]}\t2\t1\tE19/NHE19EI9.NDS\n`);
    const mesh = Buffer.from([0x40, 0, 0, 0, 5, 0, 0]);
    const requests = [];
    function frame(id) {
        const header = Buffer.alloc(8);
        header.writeInt32LE(id);
        header.writeUInt32LE(mesh.length, 4);
        return Buffer.concat([header, mesh]);
    }
    const read = createSource({ root, exec: (_, args, options, done) => {
        if (args[0] === 'map-index') return done(null, index);
        assert.equal(args[0], 'map-tiles');
        const tiles = args.slice(2).map(Number);
        requests.push(tiles);
        if (requests.length === 1) {
            const error = Object.assign(Error('interrupted'), { killed: true });
            return done(error, Buffer.concat([frame(tiles[0]), frame(tiles[1]).subarray(0, -2)]));
        }
        done(null, Buffer.concat(tiles.map(frame)));
    } });
    const details = { viewRoads: true };
    const first = await read(keys, details);
    assert.deepEqual(first.incompleteLineTiles, [keys[1]]);
    assert.deepEqual(first.incompleteTerrainTiles, [keys[1]]);
    const retained = first.tiles.find(([id]) => id === keys[0])[1];
    assert.equal(first.tiles.some(([id]) => id === keys[1]), false);
    const second = await read(keys, details);
    assert.equal(second.incomplete, false);
    assert.equal(second.tiles.find(([id]) => id === keys[0])[1], retained);
    assert.deepEqual(requests, [keys, [keys[1]]]);
});

test('an unreadable BMD line group is retried instead of being cached as empty', async t => {
    const { mkdtemp, mkdir, writeFile, rm } = require('node:fs/promises');
    const { tmpdir } = require('node:os');
    const { join } = require('node:path');
    const root = await mkdtemp(join(tmpdir(), 'bmw-bmd-lines-'));
    t.after(() => rm(root, { force: true, recursive: true }));
    const product = join(root, 'AMD_TEST'), dir = join(product, 'ME__');
    await mkdir(dir, { recursive: true });
    await writeFile(join(product, 'ROOT.NDS'), '');
    await writeFile(join(dir, '0ME__TEST.NDS'), '');
    const id = tileId(11, 0, 441);
    const index = Buffer.from(`11\t${id}\t1\t1\tE19/NHE19EI9.NDS\n`);
    const valid = Buffer.from([0x40, 0, 0, 0, 5, 0, 0]);
    let calls = 0;
    const read = createSource({ root, exec: (_, args, options, done) => {
        if (args[0] === 'map-index') return done(null, index);
        assert.equal(args[0], 'map-tiles');
        calls++;
        const body = calls === 1 ? valid.subarray(0, -1) : valid;
        const header = Buffer.alloc(8);
        header.writeInt32LE(id);
        header.writeUInt32LE(body.length, 4);
        done(null, Buffer.concat([header, body]));
    } });
    const layers = { viewRoads: true };
    const first = await read([id], layers);
    assert.equal(first.incomplete, true);
    assert.deepEqual(first.incompleteLineTiles, [id]);
    const second = await read([id], layers);
    assert.equal(second.incomplete, false);
    assert.deepEqual(second.tiles.find(([key]) => key === id)[1].roads, []);
    await read([id], layers);
    assert.equal(calls, 2, 'only a verified empty tile is cached');
});

test('a malformed BMD terrain member remains retryable alongside usable terrain in the other member', async t => {
    const { mkdtemp, mkdir, writeFile, rm } = require('node:fs/promises');
    const { tmpdir } = require('node:os');
    const { join, basename } = require('node:path');
    const root = await mkdtemp(join(tmpdir(), 'bmw-bmd-terrain-'));
    t.after(() => rm(root, { force: true, recursive: true }));
    const product = join(root, 'AMD_TEST'), dir = join(product, 'ME__');
    await mkdir(dir, { recursive: true });
    await writeFile(join(product, 'ROOT.NDS'), '');
    await writeFile(join(dir, '0ME__TEST.NDS'), '');
    const id = tileId(13, 658, 1633);
    const index = Buffer.from([19, 20].map(n => `13\t${id}\t1\t1\tE${n}/NHE${n}EI9.NDS\n`).join(''));
    const bits = [[1, 8], [0x9f, 8], [1, 16], [0, 1], [3, 4], [100, 13], [50, 13], [3, 4], [0, 2],
        [5, 4], [0, 4], [0, 2], [0, 4], [5, 4], [1, 2]]
        .map(([value, n]) => value.toString(2).padStart(n, '0')).join('');
    const body = Buffer.concat([Buffer.from([0x80, 0, 0, 0, 5]),
        Buffer.from(bits.padEnd(Math.ceil(bits.length / 8) * 8, '0').match(/.{8}/g).map(value => parseInt(value, 2)))]);
    function frame(mesh) {
        const header = Buffer.alloc(8);
        header.writeInt32LE(id);
        header.writeUInt32LE(mesh.length, 4);
        return Buffer.concat([header, mesh]);
    }
    let recover = false;
    const calls = [];
    const read = createSource({ root, exec: (_, args, options, done) => {
        if (args[0] === 'map-index' || args[0] === 'index') return done(null, index);
        if (args[0] === 'tiles') return done(null, Buffer.alloc(0));
        assert.equal(args[0], 'map-tiles');
        calls.push(basename(args[1]));
        const second = basename(args[1]) === 'NHE20EI9.NDS';
        done(null, frame(second && !recover ? body.subarray(0, -1) : body));
    } });
    const layers = { viewRoads: true, landCover: true };
    const partial = await read([id], layers);
    assert.equal(partial.incomplete, true);
    assert.deepEqual(partial.incompleteTiles, [id]);
    assert.deepEqual(partial.incompleteTerrainTiles, [id]);
    assert.equal(partial.incompleteLineTiles.length, 0);
    assert.equal(partial.tiles.find(([key]) => key === id)[1].terrain.length, 1);
    recover = true;
    const complete = await read([id], layers);
    assert.equal(complete.incomplete, false);
    assert.equal(complete.incompleteTiles, undefined);
    assert.equal(complete.tiles.find(([key]) => key === id)[1].terrain.length, 2);
    await read([id], layers);
    assert.deepEqual(calls, ['NHE19EI9.NDS', 'NHE20EI9.NDS', 'NHE20EI9.NDS']);
    const cockpit = await read([id], { landCover: true });
    assert.deepEqual(cockpit.tiles.find(([key]) => key === id)[1].terrain, [],
        'the cockpit keeps the direct reader and does not inherit the main map terrain cache');
});

test('building footprints received later augment retained base terrain', t => {
    const child = new EventEmitter();
    let request;
    child.send = value => { request = value; };
    child.kill = () => {};
    const loader = createMapLoader({ start: () => child });
    t.after(() => loader.close());
    const detail = tileId(15, 2632, 6532);
    const points = [malta, { latitude: 35.892, longitude: 14.464 }, { latitude: 35.9, longitude: 14.46 }];
    const response = terrain => child.emit('message', { seq: request.seq, version: 'v', tiles: pack([
        [detail, { roads: [], terrain: terrain.map(kind => ({ kind, points })) }]
    ], [detail]) });
    loader.update([detail], 1000, { viewRoads: true });
    response(['land']);
    const retained = loader.terrain([detail])[0].terrain[0];
    loader.update([detail], 62000, { viewRoads: true });
    response(['buildingFootprint', 'buildingFootprint']);
    const ordinary = loader.terrain([detail])[0].terrain[1];
    loader.update([detail], 128000, { viewRoads: true });
    response(['commercialFootprint', 'buildingFootprint']);
    const visible = loader.terrain([detail])[0].terrain;
    assert.equal(visible[0], retained);
    assert.equal(visible[1], ordinary);
    assert.equal(visible[1].points[0], visible[2].points[0], 'coincident vertices reuse one Mercator object');
    assert.notEqual(visible[1].points[0], visible[2].points[1]);
    assert.deepEqual(visible.map(mesh => mesh.kind), ['land', 'buildingFootprint', 'buildingFootprint', 'commercialFootprint']);
});

test('only the main map retains a missing region without doubling a region that already has detail', t => {
    const coarse = [tileId(9, 41, 102), tileId(9, 42, 102)];
    const detail = [tileId(11, 164, 408), tileId(11, 168, 408)];
    const road = (longitude, number) => ['highway', 35900000, longitude, 35901000, longitude + 1000, ['', number]];
    const values = ['coarse-west', 'coarse-east', 'detailed-east'];
    function replay(viewRoads) {
        const peer = new EventEmitter(), requests = [];
        peer.send = request => requests.push(request);
        peer.kill = () => {};
        const loader = createMapLoader({ start: () => peer });
        t.after(() => loader.close());
        const preferences = { viewRoads };
        loader.update(coarse, 1000, preferences);
        peer.emit('message', { seq: requests.at(-1).seq, version: 'test',
            tiles: [[coarse[0], [road(14500000, values[0])], []],
                [coarse[1], [road(14800000, values[1])], []]] });
        loader.update(detail, 1500, preferences);
        peer.emit('message', { seq: requests.at(-1).seq, version: 'test', incomplete: true,
            tiles: [[detail[1], [road(14800100, values[2])], []]] });
        return loader.roads(detail).map(road => road.numberKey).sort();
    }
    assert.deepEqual(replay(true), [values[0], values[2]]);
    assert.deepEqual(replay(false), [values[2]]);
});

test('an auxiliary line keeps its own regional fallback until the detailed line arrives', t => {
    const peer = new EventEmitter(), requests = [];
    peer.send = request => requests.push(request);
    peer.kill = () => {};
    const loader = createMapLoader({ start: () => peer });
    t.after(() => loader.close());
    const coarse = tileId(9, 41, 102), detail = tileId(11, 164, 408);
    const preferences = { viewRoads: true };
    const feature = (kind, suffix) => [kind, 35900000, 14500000, 35901000, 14501000, [kind + suffix]];
    const send = (tile, lines, incomplete = false) => peer.emit('message', {
        seq: requests.at(-1).seq, version: 'test', tiles: [[tile, lines, []]], incomplete
    });

    loader.update([coarse], 1000, preferences);
    send(coarse, ['ferry', 'watercourse', 'rail'].map(kind => feature(kind, '-regional')));
    assert.equal(loader.ferries([coarse])[0].nameKey, 'ferry-regional');
    const window = [detail];
    loader.update(window, 1300, preferences);
    send(detail, [feature('highway', '-detail'), feature('rail', '-detail')], true);
    assert.deepEqual(loader.ferries(window).map(line => line.nameKey), ['ferry-regional']);
    assert.deepEqual(loader.watercourses(window).map(line => line.nameKey), ['watercourse-regional']);
    assert.deepEqual(loader.railways(window).map(line => line.nameKey), ['rail-detail']);
    assert.ok(loader.roads(window).some(line => line.nameKey === 'highway-detail'));

    loader.update(window, 6600, preferences);
    send(detail, ['highway', 'rail', 'ferry', 'watercourse'].map(kind => feature(kind, '-detail')));
    assert.deepEqual(loader.ferries(window).map(line => line.nameKey), ['ferry-detail']);
    assert.deepEqual(loader.watercourses(window).map(line => line.nameKey), ['watercourse-detail']);
    assert.deepEqual(loader.railways(window).map(line => line.nameKey), ['rail-detail']);
});

test('an unfinished line read never creates a gap in the regional ferry', t => {
    const peer = new EventEmitter(), requests = [];
    peer.send = request => requests.push(request);
    peer.kill = () => {};
    const loader = createMapLoader({ start: () => peer });
    t.after(() => loader.close());
    const coarse = tileId(9, 0, 110), port = tileId(11, 0, 441), offshore = tileId(11, 1, 441);
    const window = [offshore, port], layers = { viewRoads: true };
    const completeFerry = ['ferry', 38800000, 30000, 38800000, 165000, ['regional']];
    const offshoreFerry = ['ferry', 38800000, 87890, 38800000, 165000, ['offshore']];
    const portFerry = ['ferry', 38800000, 30000, 38800000, 87890, ['port']];
    const water = ['watercourse', 38835000, 100000, 38840000, 140000, ['east']];
    const send = (tiles, incompleteLineTiles) => peer.emit('message', {
        seq: requests.at(-1).seq, version: 'test', tiles,
        incomplete: !!incompleteLineTiles, incompleteTiles: incompleteLineTiles, incompleteLineTiles
    });
    loader.update([coarse], 1000, layers);
    send([[coarse, [completeFerry, water], []]]);
    loader.update(window, 1300, layers);
    send([[offshore, [offshoreFerry, water], []]], [port]);
    assert.deepEqual(loader.ferries(window).map(line => line.nameKey), ['regional']);
    assert.equal(loader.watercourses(window)[0].nameKey, 'east');
    assert.equal(loader.watercourses(window)[0].points[0], loader.watercourses([offshore])[0].points[0],
        'a line outside the incomplete cell can use the detailed geometry');

    loader.update(window, 6600, layers);
    send([[offshore, [offshoreFerry, water], []], [port, [portFerry], []]]);
    const ferry = () => loader.ferries(window).map(line => line.nameKey);
    assert.deepEqual(ferry(), ['offshore', 'port']);
    loader.update(window, 67000, layers);
    send([[offshore, [offshoreFerry, water], []]], [port]);
    assert.deepEqual(ferry(), ['offshore', 'port'], 'an already complete cached port tile still closes the gap');
});

test('the main map keeps a complete local network until an intersecting detailed read finishes', t => {
    const peer = new EventEmitter(), requests = [];
    peer.send = request => requests.push(request);
    peer.kill = () => {};
    const loader = createMapLoader({ start: () => peer });
    t.after(() => loader.close());
    const parent = tileId(11, 0, 441), neighbor = tileId(11, 1, 441);
    const west = tileId(13, 2, 1765), east = tileId(13, 3, 1765), outside = tileId(13, 4, 1765);
    const unrelated = tileId(13, 7, 1767);
    const window = [west, east, outside, unrelated];
    const main = { viewRoads: true };
    const street = (from, to, key, latitude = 38791000) => ['local', latitude, from, latitude, to, [key]];
    const local = [parent, [street(50000, 85800, 'continuous')], []];
    const otherParent = [neighbor, [street(90000, 104000, 'neighbor-parent')], []];
    const westRoad = [west, [street(50000, 65918, 'west-detail')], []];
    const eastPartial = [east, [street(71000, 79900, 'east-partial', 38792000)], []];
    const eastRoad = [east, [street(65918, 85800, 'east-detail')], []];
    const outsideRoad = [outside, [street(90000, 104000, 'outside-detail')], []];
    // This cell is incomplete but the cached parent never reaches it.
    const unrelatedRoad = [unrelated, [street(155000, 170000, 'unrelated-detail', 38839000)], []];
    function receive(keys, now, rows, incompleteLineTiles) {
        loader.update(keys, now, main);
        peer.emit('message', { seq: requests.at(-1).seq, version: 'test', tiles: rows,
            incomplete: !!incompleteLineTiles, incompleteTiles: incompleteLineTiles, incompleteLineTiles });
    }
    const names = () => loader.roads(window).map(road => road.nameKey).sort();
    receive([parent, neighbor], 1000, [local, otherParent]);
    receive(window, 1300, [westRoad, eastPartial, outsideRoad, unrelatedRoad], [east, unrelated]);
    assert.deepEqual(names(), ['continuous', 'outside-detail', 'unrelated-detail']);
    receive(window, 6600, [westRoad, eastRoad, outsideRoad, unrelatedRoad], [unrelated]);
    assert.deepEqual(names(), ['east-detail', 'outside-detail', 'unrelated-detail', 'west-detail']);
});

test('verified detail can replace a partial regional road network without mixing scales', t => {
    const worker = new EventEmitter(), requests = [];
    worker.send = request => requests.push(request);
    worker.kill = () => {};
    const loader = createMapLoader({ start: () => worker });
    t.after(() => loader.close());
    const region = tileId(9, -1, 112);
    const children = Array.from({ length: 16 }, (_, index) => tileId(11, -4 + index % 4, 448 + Math.floor(index / 4)));
    const ids = [region].concat(children);
    const coarse = [region, [['trunk', 39400000, -300000, 39400000, -170000, ['regional']]], []];
    const detail = children.map((id, index) => [id, [['trunk', 39400000, -300000, 39400000, -170000, ['detail-' + index]]], []]);
    function deliver(at, records, incomplete) {
        loader.update(ids, at, { viewRoads: true });
        const reply = { seq: requests.at(-1).seq, tiles: [coarse].concat(records), version: 'test' };
        if (incomplete.length) Object.assign(reply, { incomplete: true,
            incompleteTiles: incomplete, incompleteLineTiles: incomplete });
        worker.emit('message', reply);
        return loader.roads(ids, true).map(road => road.nameKey);
    }
    assert.deepEqual(deliver(1000, detail.slice(0, -1), [region, children.at(-1)]), ['regional']);
    assert.deepEqual(deliver(7000, detail, [region]), detail.map((_, index) => 'detail-' + index));
    assert.deepEqual(deliver(13000, detail, []), ['regional']);
    assert.deepEqual(deliver(74000, detail, [region]), ['regional'], 'a complete cached region outranks its fallback');
});

test('the ferry dash pattern can cross a verified seam without joining nearby routes', t => {
    const peer = new EventEmitter(), requests = [];
    peer.send = request => requests.push(request);
    peer.kill = () => {};
    const loader = createMapLoader({ start: () => peer });
    t.after(() => loader.close());
    const west = tileId(11, 0, 441), east = tileId(11, 1, 441), ids = [west, east];
    const branch = (from, to, key) => ['ferry', 38800000, from, 38800000, to, [key]];
    loader.update(ids, 1000, { viewRoads: true });
    peer.emit('message', { seq: requests.at(-1).seq, version: 'test', tiles: [
        [west, [branch(30000, 87890, 'through'), branch(60000, 87890, 'other')], []],
        [east, [branch(87890, 110000, 'through'), branch(140000, 150000, 'through'),
            branch(87890, 90000, '')], []]
    ] });
    const tracks = loader.ferries(ids), through = tracks.filter(road => road.nameKey === 'through');
    assert.deepEqual(through.map(road => road.points.length).sort(), [2, 3]);
    const path = through.find(road => road.points.length === 3);
    const seam = world({ latitude: 38.8, longitude: .08789 }, 0);
    assert.deepEqual(path.points[1].mercator, seam);
    assert.equal(tracks.filter(road => road.nameKey !== 'through').length, 2);
    assert.equal(loader.ferries(ids), tracks, 'coordinates are assembled once per cache revision');
});

test('detailed terrain can coexist with roads from a coarser tile', t => {
    const worker = new EventEmitter();
    let request;
    worker.send = value => { request = value; };
    worker.kill = () => {};
    const loader = createMapLoader({ start: () => worker });
    t.after(() => loader.close());
    const detail = tileId(13, 658, 1633), ancestor = tileId(11, 164, 408), coarse = tileId(9, 41, 102);
    const points = [malta, { latitude: 35.892, longitude: 14.464 }, { latitude: 35.9, longitude: 14.46 }];
    loader.update([detail], 1000);
    worker.emit('message', { seq: request.seq, tiles: pack([
        [detail, { roads: [], terrain: [{ kind: 'land', points }] }],
        [coarse, { roads: [], terrain: [{ kind: 'land', points }] }],
        [ancestor, { roads: [{ kind: 'linked', points: points.slice(0, 2) }], terrain: [] }]
    ]) });
    assert.equal(loader.roads([detail])[0].kind, 'linked');
    const terrains = loader.terrain([detail]);
    assert.deepEqual(terrains.map(area => area.level), [9, 13]);
    const [, area] = terrains;
    assert.equal(area.terrain[0].kind, 'land');
    assert.equal(area.corners.length, 4);
});

test('a stopped cockpit draws parent roads when detailed roads miss the visible map', t => {
    const worker = new EventEmitter();
    let request;
    worker.send = value => { request = value; };
    worker.kill = () => {};
    const loader = createMapLoader({ start: () => worker });
    const map = createMapPreview(400, 320, 300, 320, loader);
    t.after(() => map.close());
    const zoom = 16.5, [x, y] = world(malta, zoom);
    const street = (left, right) => ({ roads: [{ kind: 'linked',
        points: [geo(x + left, y - 40, zoom), geo(x + right, y - 40, zoom)] }], terrain: [] });
    const margin = street(230, 240), visible = street(-100, 100);
    map.update(0, 1000, malta);
    assert.equal(tileOrigin(request.keys[0]).level, 15);
    const parent = tileParents(request.keys[0])[1];
    worker.emit('message', { seq: request.seq, tiles: pack(
        request.keys.map(key => [key, margin]).concat([[parent, visible]])) });
    const canvas = map.render(map.update(0, 2000, malta));
    const pixel = (120 * canvas.w + 110) * 4;
    assert(canvas.d[pixel] > 120, 'a visible BMW road was drawn from the parent tile');
    assert.equal(map.status(), 'ready');
});

test('terrain fills water and urban land without triangle seams or painting uncovered tiles', () => {
    const width = 64, height = 48, surface = new Canvas(width, height);
    surface.clear('#102839');
    const area = { x: 0, y: 0, w: width, h: height }, position = { latitude: 0, longitude: 0 };
    const zoom = 13, origin = world(position, zoom);
    const rectangle = (x1, y1, x2, y2) => [[x1, y1], [x2, y1], [x1, y2], [x2, y2]].map(
        ([x, y]) => geo(origin[0] + x - width / 2, origin[1] + y - height / 2, zoom));
    drawTerrain(surface, area, position, zoom, mapOrientation(width, height), [{
        corners: rectangle(4, 4, 58, 44),
        terrain: [{ kind: 'land', points: rectangle(4, 20, 58, 44) },
            { kind: 'urban', points: rectangle(10, 25, 30, 41) },
            { kind: 'water', points: rectangle(38, 27, 53, 38) }]
    }]);
    const pixel = (x, y) => Array.from(surface.d.slice((y * width + x) * 4, (y * width + x) * 4 + 4));
    for (let x = 4; x < 58; x++) for (let y = 4; y < 20; y++) assert.deepEqual(pixel(x, y), [23, 107, 151, 255]);
    assert.deepEqual(pixel(42, 34), [23, 107, 151, 255], 'inland water is blue');
    assert.deepEqual(pixel(20, 31), [21, 48, 68, 255], 'urban land stays muted');
    assert.deepEqual(pixel(31, 31), [16, 40, 57, 255], 'natural land stays dark');
    assert.deepEqual(pixel(63, 47), [16, 40, 57, 255], 'uncovered tiles stay neutral');
});

test('BMW map waits for GPS, requests the current location and expires a prolonged GPS gap', () => {
    const windows = [], source = { update: ids => windows.push(ids), roads: () => [], revision: () => 0 };
    const map = createMapPreview(400, 320, 300, 320, source);
    assert.equal(map.update(35, 1000), 'no-position');
    assert.equal(windows.length, 0);
    const visible = map.update(35, 2000, malta);
    const active = map.render(visible), centre = (160 * active.w + 200) * 4;
    assert(active.d[centre] > active.d[centre + 2] + 60, 'the orange marker covers the GPS anchor');
    assert(windows[0].includes(containing(malta, tileOrigin(windows[0][0]).level)));
    assert.equal(map.update(35, 3000), visible);
    assert.equal(map.update(35, 15000, malta, false, undefined, undefined, 2000), 'no-position');
    assert.equal(map.update(35, 16000, malta, false, undefined, undefined, 2000), 'no-position', 'the old fix cannot bring back the map');
    const unknown = map.render('no-position');
    assert.deepEqual(Array.from(unknown.d.subarray(centre, centre + 4)), [16, 40, 57, 255]);
});

test('a stopped car keeps its last valid position through a bounded GPS interruption', () => {
    const source = { update() {}, roads: () => [], revision: () => 0, status: () => 'ready' };
    const map = createMapPreview(400, 320, 300, 320, source);
    const original = Buffer.from(map.render(map.update(0, 1000, malta)).d);
    const key = map.update(undefined, 18000);
    assert.notEqual(key, 'no-position');
    assert(original.equals(map.render(key).d));
    assert.equal(map.status(), 'unavailable', 'a retained fix does not imply road coverage');
    assert.equal(map.update(8, 19000), 'no-position', 'moving ends the extended hold immediately');
    map.update(0, 20000, malta);
    assert.equal(map.update(undefined, 140001), 'no-position', 'the stationary hold also expires');
});

test('roads remain visible while slowing across a map detail boundary with missing tiles', () => {
    const road = { kind: 'linked', points: [
        { latitude: malta.latitude + .001, longitude: malta.longitude - .02 },
        { latitude: malta.latitude + .001, longitude: malta.longitude + .02 }
    ] };
    let firstKeys, evicted = false;
    const source = { update(ids) { if (!firstKeys) firstKeys = ids; },
        roads: ids => !evicted && ids.every(id => tileOrigin(id).level === 11) ? [road] : [],
        revision: () => Number(evicted), status: () => 'ready' };
    const map = createMapPreview(400, 320, 300, 320, source);
    map.render(map.update(130, 1000, malta));
    assert.equal(tileOrigin(firstKeys[0]).level, 11);
    let at = 2000, key;
    for (; at <= 14000; at += 1000) key = map.update(0, at, malta);
    assert(Number(key.split(':')[0]) > 15.1);
    const frame = map.render(key);
    assert.equal(map.status(), 'ready');
    assert(frame.d.some((value, i) => i % 4 === 0 && value === 166), 'the visible road is drawn from cached keys');
    const before = Buffer.from(frame.d);
    evicted = true;
    assert(before.equals(map.render(map.update(0, at, malta)).d), 'a cache eviction does not blank visible roads');
    map.render(map.update(0, at + 1000, { latitude: 42, longitude: 10 }));
    assert.equal(map.status(), 'unavailable', 'retained roads are clipped to the current position');
});
