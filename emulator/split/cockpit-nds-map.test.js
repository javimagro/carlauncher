'use strict';

const { EventEmitter } = require('node:events');
const test = require('node:test');
const assert = require('node:assert/strict');
const { tileId, tileOrigin, tileWindow, decodeRoads } = require('../../native/javi-carlab/cockpit-nds-tiles');
const { readIndex, memberRequests } = require('../../native/javi-carlab/cockpit-nds-source');
const { createMapLoader } = require('../../native/javi-carlab/cockpit-map-loader');
const { createMapPreview } = require('../../native/javi-carlab/cockpit-map-preview');
const { geo, world } = require('../../native/javi-carlab/navigation-map');
const { mapOrientation } = require('../../native/javi-carlab/cockpit-free-map');
const { pack } = require('../../native/javi-carlab/cockpit-nds-worker');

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

test('the latest GPS window reuses overlapping data and ignores replies after hiding', t => {
    const requests = [];
    const worker = new EventEmitter();
    worker.send = value => requests.push(value);
    worker.kill = () => worker.emit('exit');
    const loader = createMapLoader({ start: () => worker });
    t.after(() => loader.close());
    const a = tileId(11, 164, 408), b = tileId(11, 165, 408), c = tileId(11, 166, 408);
    const [, [line]] = pack([[a, [{ kind: 'linked', points: [malta, { latitude: 35.892, longitude: 14.464 }] }]]])[0];
    loader.update([a, b], 1000);
    loader.update([b, c], 2000);
    assert.equal(requests.length, 1);
    worker.emit('message', { seq: requests[0].seq, tiles: [[a, [line]], [b, [line]]] });
    assert.equal(loader.roads([b, c]).length, 1);
    assert.equal(loader.roads([b, c])[0].kind, 'linked');
    loader.update([b, c], 3000);
    assert.equal(requests.length, 2);
    worker.emit('message', { seq: requests[1].seq, tiles: [[b, [line]], [c, [line]]] });
    assert.equal(loader.roads([b, c]).length, 2);
    assert.equal(loader.roads([a]).length, 0);
    loader.suspend();
    const revision = loader.revision();
    worker.emit('message', { seq: requests[1].seq, tiles: [[a, [line]]] });
    assert.equal(loader.revision(), revision);
});

test('BMW map waits for GPS, requests the current location and expires a prolonged GPS gap', () => {
    const windows = [], source = { update: ids => windows.push(ids), roads: () => [], revision: () => 0 };
    const map = createMapPreview(400, 320, 300, 320, source);
    assert.equal(map.update(35, 1000), 'no-position');
    assert.equal(windows.length, 0);
    const visible = map.update(35, 2000, malta);
    const active = map.render(visible), centre = (160 * active.w + 200) * 4;
    assert.deepEqual(Array.from(active.d.subarray(centre, centre + 4)), [255, 156, 50, 255]);
    assert(windows[0].includes(containing(malta, tileOrigin(windows[0][0]).level)));
    assert.equal(map.update(35, 3000), visible);
    assert.equal(map.update(35, 15000), 'no-position');
    const unknown = map.render('no-position');
    assert.deepEqual(Array.from(unknown.d.subarray(centre, centre + 4)), [16, 40, 57, 255]);
});
