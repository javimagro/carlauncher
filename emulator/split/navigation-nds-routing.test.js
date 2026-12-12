'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { decodeRoutingRoads, uncoveredRoads, createRoutingNameSource } = require('../../native/javi-carlab/navigation-nds-routing');

function bytes(...values) {
    let bits = '';
    for (const [value, size] of values)
        bits += ((value + 2 ** size) % 2 ** size).toString(2).padStart(size, '0');
    return Buffer.from(bits.padEnd(Math.ceil(bits.length / 8) * 8, '0').match(/.{8}/g).map(bit => parseInt(bit, 2)));
}

function sections(header, size, groups) {
    const table = Buffer.alloc(header.length + groups.length * 4 + size.length);
    header.copy(table);
    size.copy(table, table.length - size.length);
    let offset = table.length;
    groups.forEach((value, index) => {
        table.writeUInt32BE(offset, header.length + index * 4);
        offset += value.length;
    });
    return Buffer.concat([table, ...groups]);
}

const bridge = (4 << 13) | 16;
const reference = (key, direction) => [key | (direction << 15), 16];
const node = (east, north, ...links) => [[east, 13], [north, 13], [links.length, 8],
    ...links.flatMap(link => [[0, 1], link])];
const link = () => [[1, 8], [0, 1], [0, 8], [12, 8], [0, 12]];
const topologyGroups = [
    bytes([1, 8], [bridge, 17], [0, 7]),
    bytes([3, 16], ...node(0, 0, reference(2, 1)), ...node(10, 0, reference(2, 0), reference(9, 1)),
        ...node(20, 0, reference(9, 0))),
    bytes([2, 16], ...link(), ...link()),
    bytes([2, 16], [2, 16], [2, 16], [9, 16], [9, 16])
];
const topology = sections(Buffer.from([0xe2, 0]), Buffer.alloc(0), topologyGroups);
const geometry = sections(Buffer.from([0x40]), Buffer.from([0, 2]), [
    Buffer.alloc(2),
    bytes([1, 2], [2, 4], [3, 4], [2, 4], [4, 4], [6, 4], [-1, 4], [0, 1], [0, 2], [0, 1]),
    Buffer.alloc(2)
]);

function attributes(blocks) {
    let offset = Math.ceil((9 + blocks.reduce((sum, [types]) => sum + 44 + 16 * types.length, 0)) / 8);
    const header = [[0, 1], [blocks.length, 8]];
    for (const [types, target, payload] of blocks) {
        header.push([types.length, 8], ...types.map(type => [type, 16]), [target, 4], [offset, 32]);
        offset += payload.length;
    }
    return Buffer.concat([bytes(...header), ...blocks.map(block => block[2])]);
}

test('joins stable link IDs to shape ordinals and reconstructs signed deltas', () => {
    const result = decodeRoutingRoads(629101684, topology, geometry);
    assert.deepEqual(result.map(road => [road.kind, road.structure, road.points.length]), [
        ['collector', 'bridge', 4], ['collector', 'bridge', 2]
    ]);
    const scale = 180 / (8192 * 4096);
    const points = result[0].points;
    const east = points.map(p => Math.round((p.longitude - points[0].longitude) / scale));
    const north = points.map(p => Math.round((p.latitude - points[0].latitude) / scale));
    assert.deepEqual(east, [0, 2, 8, 10]);
    assert.deepEqual(north, [0, 4, 3, 0]);
});

test('rejects a mismatched shape count or an incomplete geometry frame', () => {
    const mismatch = Buffer.from(geometry);
    mismatch[14] = 3;
    assert.throws(() => decodeRoutingRoads(629101684, topology, mismatch));
    assert.throws(() => decodeRoutingRoads(629101684, topology, geometry.subarray(0, 17)));
});

test('a failed Routing member refresh retains its last geometry and completes the other member', async t => {
    const { mkdtemp, mkdir, writeFile, rm } = require('node:fs/promises');
    const { tmpdir } = require('node:os');
    const { join, basename } = require('node:path');
    const { createSource } = require('../../native/javi-carlab/cockpit-nds-source');
    const root = await mkdtemp(join(tmpdir(), 'bmw-routing-members-'));
    t.after(() => rm(root, { force: true, recursive: true }));
    const db = join(root, 'AMD_TEST');
    const directory = join(db, 'ME__');
    await mkdir(directory, { recursive: true });
    await writeFile(join(db, 'ROOT.NDS'), '');
    await writeFile(join(directory, '0ME__TEST.NDS'), '');

    const key = 629101684;
    const index = Buffer.from('13\t' + key + '\t1\t1\tE19/NHE19EI9.NDS\n13\t' + key + '\t1\t1\tE20/NHE20EI9.NDS\n');
    const frame = aux => {
        const header = Buffer.alloc(20);
        header.writeUInt32LE(key, 0);
        header.writeUInt32LE(12 + topology.length + aux.length, 4);
        header.writeUInt32LE(topology.length, 8);
        header.writeUInt32LE(aux.length, 12);
        return Buffer.concat([header, topology, aux]);
    };
    const broken = Buffer.from(geometry);
    broken[14] = 3;
    let at = 0, attempts = 0;
    const read = createSource({ root, now: () => at, exec: (_, args, options, done) => {
        if (args[0] === 'map-index') return done(null, index);
        if (args[0] === 'map-tiles') return done(null, Buffer.alloc(0));
        assert.equal(args[0], 'routing-with-levels');
        attempts++;
        const first = basename(args[1]) === 'NHE19EI9.NDS';
        if (!first && at === 0) return done(new Error('read timed out'));
        if (!first && at === 5000) return done(null, frame(broken));
        if (at >= 136001) return done(null, Buffer.alloc(0));
        done(null, frame(geometry));
    } });
    const readTiles = () => read([key], { viewRoads: true });
    const { version } = await readTiles();
    const available = () => read.routing([key], version);
    const early = await read.routing([key], version, undefined, join(directory, 'E19', 'NHE19EI9.NDS'));
    assert.equal(early.geometry.get(key).length, 2);
    assert.equal(early.incomplete, true);
    assert.equal(attempts, 1, 'a provisional read uses only the available member');
    const initial = await available();
    assert.equal(attempts, 2, 'the normal read tries the omitted member without rereading verified roads');
    assert.equal(initial.geometry.get(key), early.geometry.get(key));
    const first = initial.geometry.get(key);
    assert.equal(first.length, 2);
    assert.equal(initial.incomplete, true);

    at = 5000;
    const damaged = await available();
    assert.strictEqual(damaged.geometry.get(key), first, 'a decoding failure retains the validated geometry');
    assert.equal(damaged.incomplete, true);
    assert.equal(attempts, 3, 'a successful member is independent of retries for the other member');

    at = 10000;
    const recovered = await available();
    const combined = recovered.geometry.get(key);
    assert.equal(combined.length, 4);
    assert.deepEqual(combined.slice(0, 2), first);
    assert.equal(recovered.incomplete, false);

    at = 76000;
    const lastAttempts = attempts;
    assert.equal((await readTiles()).version, version);
    assert.strictEqual((await available()).geometry.get(key), combined);
    assert.equal(attempts, lastAttempts, 'complete tiles are reused while the product is the same');

    at = 136001;
    await writeFile(join(directory, '0ME__TEST.NDS'), 'new product');
    const changed = await readTiles();
    assert.notEqual(changed.version, version);
    assert.equal(await available(), undefined);
    const empty = await read.routing([key], changed.version);
    assert.equal(empty.geometry.size, 0, 'a complete read can confirm that no member has geometry');
    assert.equal(empty.incomplete, false);
});

test('a pan keeps visible Routing cells already read without adding disk queries or keeping hidden cells', async t => {
    const { mkdtemp, mkdir, writeFile, rm } = require('node:fs/promises');
    const { tmpdir } = require('node:os');
    const { join } = require('node:path');
    const { createSource } = require('../../native/javi-carlab/cockpit-nds-source');
    const { tileId } = require('../../native/javi-carlab/cockpit-nds-tiles');
    const root = await mkdtemp(join(tmpdir(), 'bmw-routing-visible-panes-'));
    t.after(() => rm(root, { force: true, recursive: true }));
    const db = join(root, 'AMD_TEST'), directory = join(db, 'ME__');
    await mkdir(directory, { recursive: true });
    await writeFile(join(db, 'ROOT.NDS'), '');
    await writeFile(join(directory, '0ME__TEST.NDS'), '');

    const [a, b, c, d, e, f, g, different] = Array.from({ length: 8 }, (_, i) => tileId(13, -20 + i, 1796));
    const index = Buffer.from('13\t' + a + '\t8\t1\tE19/NHE19EI9.NDS\n');
    const frame = key => {
        const header = Buffer.alloc(20);
        header.writeUInt32LE(key, 0);
        header.writeUInt32LE(12 + topology.length + geometry.length, 4);
        header.writeUInt32LE(topology.length, 8);
        header.writeUInt32LE(geometry.length, 12);
        return Buffer.concat([header, topology, geometry]);
    };
    const queries = [];
    const read = createSource({ root, exec: (_, args, options, done) => {
        if (args[0] === 'map-index') return done(null, index);
        if (args[0] === 'map-tiles') return done(null, Buffer.alloc(0));
        assert.equal(args[0], 'routing-with-levels');
        const requested = args.slice(2).map(Number);
        queries.push(requested);
        done(null, Buffer.concat(requested.map(frame)));
    } });
    const first = [e, f, g, a], next = [a, b, c, d, e, f, g];
    const { version } = await read(first, { viewRoads: true });
    const previous = await read.routing(first, version, first);
    assert.deepEqual([...previous.geometry.keys()], first);
    const retained = await read.routing(next, version, [b, f, e, g, different]);
    assert.deepEqual([...retained.geometry.keys()], [a, b, c, d, f, e]);
    assert.strictEqual(retained.geometry.get(f), previous.geometry.get(f));
    assert.deepEqual(queries, [first, [b, c, d]]);

    const moved = await read.routing(next, version, [a, g, different]);
    assert.deepEqual([...moved.geometry.keys()], [a, b, c, d, g]);
    const noPreference = await read.routing(next, version);
    assert.deepEqual([...noPreference.geometry.keys()], [a, b, c, d]);
    assert.equal(queries.length, 2);
});

test('The routing layer does not classify verified ferry links as terrestrial roads', () => {
    const maritime = sections(Buffer.from([0xe2, 0]), Buffer.alloc(0), [
        bytes([1, 8], [0x61c0, 17], [0, 7]), ...topologyGroups.slice(1)
    ]);
    assert.deepEqual(decodeRoutingRoads(629101684, maritime, geometry).map(link => link.kind), ['ferry', 'ferry']);
});

test('supplemental BMW streets retain the travel direction of each local shape', () => {
    const forward = (5 << 13) | (2 << 7), back = (5 << 13) | (1 << 7);
    const rows = bytes([2, 16], ...link(), [1, 8], [1, 1], [back, 17], [0, 7], [12, 8], [0, 12]);
    const local = sections(Buffer.from([0xe2, 0]), Buffer.alloc(0), [
        bytes([1, 8], [forward, 17], [0, 7]), topologyGroups[1], rows, topologyGroups[3]
    ]);
    assert.deepEqual(decodeRoutingRoads(629101684, local, geometry).map(road => road.oneWay), [1, -1]);
});

test('draws each recorded border fragment where BMW split a road between tiles', () => {
    function atBorder(east, neighbour) {
        const row = [[1, 16], [0, 8], [0, 1], [0, 8], [2, 4], [east, 13], [50, 13],
            [2, 4], [east < 0 ? 3 : -3, 3], [3, 3], [neighbour ? 1 : 0, 1]];
        if (neighbour) row.push([0, 8]);
        row.push([2, 15], [neighbour ? 1 : 0, 8], [0, 1]);
        return sections(Buffer.from([0x40]), Buffer.from([0, 2]), [Buffer.alloc(2),
            bytes([2, 2], [0, 2], [0, 1]), bytes(...row)]);
    }
    const west = decodeRoutingRoads(629101684, topology, atBorder(2048, false));
    const eastTopology = sections(Buffer.from([0xe2, 0x40]), Buffer.alloc(0),
        topologyGroups.concat(bytes([1, 8], [629101684, 32])));
    const east = decodeRoutingRoads(629101685, eastTopology, atBorder(-2048, true));
    assert.deepEqual(west.map(road => [road.kind, road.structure, road.points.length]),
        [['collector', 'bridge', 2], ['collector', 'bridge', 2]]);
    assert.deepEqual(west[1].points[0], east[1].points[0]);
    assert.ok(west[1].points[1].longitude < east[1].points[1].longitude);
    assert.deepEqual(east[1].nameOwner, [629101684, 2]);
});

test('joins routing names to stable IDs and reads packed 15-bit link sets', () => {
    const group = Buffer.concat([bytes([1, 2], [1, 8]), bytes([2, 8], [2, 15], [9, 15]),
        bytes([345678, 32])]);
    const shield = Buffer.concat([bytes([0, 2], [1, 8]), bytes([9, 15]), bytes([456789, 32])]);
    const notBaseLink = Buffer.concat([bytes([0, 2], [1, 8]), bytes([2, 15]), bytes([987654, 32])]);
    const names = attributes([
        [[0x96, 0x99], 2, group], [[0x90], 2, shield], [[0x96], 4, notBaseLink]
    ]);
    assert.deepEqual(decodeRoutingRoads(629101684, topology, geometry, names)
        .map(road => [road.nameId, road.numberId]), [[345678, undefined], [345678, 456789]]);
    assert.deepEqual(decodeRoutingRoads(629101684, topology, geometry, names.subarray(0, 7)),
        decodeRoutingRoads(629101684, topology, geometry));
});

test('reads exact road levels from the sparse base-link layer with the geometry frame', () => {
    const { readRoutingReply } = require('../../native/javi-carlab/navigation-nds-routing');
    const tile = 629101684;
    const block = Buffer.concat([bytes([2, 2], [10, 8], [0, 2], [3, 2], [4, 8]),
        bytes([248, 8], [1, 4], [1, 4], [8, 8], [2, 4], [2, 4], [8, 8], [2, 4], [3, 4],
            [8, 8], [3, 4], [4, 4], [0, 6], [2, 2]), bytes([0, 8], [0, 8])]);
    const levels = attributes([[[0x85, 0], 2, block]]);
    function frame(payload) {
        const header = Buffer.alloc(20);
        header.writeUInt32LE(tile);
        header.writeUInt32LE(12 + topology.length + geometry.length + payload.length, 4);
        header.writeUInt32LE(topology.length, 8);
        header.writeUInt32LE(geometry.length, 12);
        return Buffer.concat([header, topology, geometry, payload]);
    }
    const list = readRoutingReply(frame(levels), new Set([tile]), true).get(tile);
    assert.deepEqual(list.map(road => road.levelPoints), [[[1, -8], [2, 8]], undefined]);
    assert.deepEqual(list.map(road => road.levelRanges), [[[2, 3, 8]], undefined]);
    const truncated = readRoutingReply(frame(levels.subarray(0, -1)), new Set([tile]), true).get(tile);
    assert.deepEqual(truncated, decodeRoutingRoads(tile, topology, geometry));
});

test('reads the owner tile once and retains the regional identity of names and shields', async () => {
    const tile = 629101684, region = 'NHE19EI9.NDS', owner = `${region}:${tile}:2`, requests = [];
    const values = id => Buffer.concat([bytes([0, 2], [1, 8]), bytes([2, 15]), bytes([id, 32])]);
    const payload = attributes([[[0x96], 2, values(345678)], [[0x90], 2, values(456789)]]);
    const header = Buffer.alloc(8);
    header.writeUInt32LE(tile); header.writeUInt32LE(payload.length, 4);
    const names = createRoutingNameSource(async args => {
        requests.push(args);
        return Buffer.concat([header, payload]);
    });
    const members = new Map([[region, '/e19/NHE19EI9.NDS']]);
    const expected = [[owner, [`${region}:345678`, `${region}:456789`]]];
    assert.deepEqual(await names([owner, `${region}:${tile}:5`], members, 'v1'), expected);
    assert.deepEqual(await names([owner], members, 'v1'), expected);
    assert.deepEqual(requests, [['routing-name-refs', members.get(region), String(tile)]]);
    assert.deepEqual(await names([owner], members, 'v2'), expected);
    assert.equal(requests.length, 2);
});

test('supplements streets absent from BMD and preserves parallel roads and different heights', () => {
    const midpoint = 40;
    const route = (x1, y1, x2, y2, structure) => ({ kind: 'local', structure, points: [
        { latitude: midpoint + y1 / 111320, longitude: x1 / (111320 * Math.cos(midpoint * Math.PI / 180)) },
        { latitude: midpoint + y2 / 111320, longitude: x2 / (111320 * Math.cos(midpoint * Math.PI / 180)) }
    ] });
    const existing = [route(0, 0, 40, 0), route(40, 0, 80, 0)];
    const same = route(70, 0.3, 10, 0.3);
    const parallel = route(10, 4, 70, 4);
    const cross = route(30, -10, 30, 10);
    const bridge = route(10, 0, 30, 0, 'bridge');
    assert.deepEqual(uncoveredRoads(existing, [same, parallel, cross, bridge], midpoint),
        [parallel, cross, bridge]);

    // Points on either side of an index edge are still compared by their actual distance.
    const vertical = route(-32.8, -80, -32.8, 80);
    const acrossCell = route(-31.1, 55, -31.1, -65);
    const outsideTolerance = route(-30.5, 55, -30.5, -65);
    assert.deepEqual(uncoveredRoads([vertical], [acrossCell, outsideTolerance], midpoint), [outsideTolerance]);

    const diagonal = route(-80, -80, 80, 80);
    const acrossCorner = route(70, 72.8, -70, -67.2);
    const outsideCorner = route(70, 73.3, -70, -66.7);
    assert.deepEqual(uncoveredRoads([diagonal], [acrossCorner, outsideCorner], midpoint), [outsideCorner]);
});
