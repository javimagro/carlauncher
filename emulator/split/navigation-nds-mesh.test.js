'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { decodeBody, decodeSpatialTree, degrees } = require('../../native/javi-carlab/navigation-nds-mesh');
const { prepareMesh, prepareRelief, drawMapMeshes, drawMapRelief } = require('../../native/javi-carlab/navigation-map-mesh');
const { decodeRelief, reliefKeys } = require('../../native/javi-carlab/navigation-nds-relief');
const { tileId } = require('../../native/javi-carlab/cockpit-nds-tiles');
const { cameraProjection, streetPitch, world } = require('../../native/javi-carlab/navigation-map');
const { map } = require('../../native/javi-carlab/drivehub-state');
const { Recorder, OP } = require('../../native/javi-carlab/vendor/kit_record');

const origin = [-46000000, 481000000, 0];

function packed(build) {
    let bits = '';
    build((value, width) => {
        const n = (value + 2 ** width) % (2 ** width);
        bits += n.toString(2).padStart(width, '0');
    });
    bits = bits.padEnd(Math.ceil(bits.length / 8) * 8, '0');
    return Buffer.from(bits.match(/.{8}/g).map(byte => parseInt(byte, 2)));
}

function object(at = origin) {
    return packed(write => {
        write(15, 5); write(15, 5); write(0, 16);
        for (const coordinate of at) write(coordinate, 32);
        write(1, 32); // group count
        write(0, 15); write(1, 8); // indexed triangles
        write(0, 5); write(4, 16); // no vertex attributes
        for (const point of [[0, 0, 0], [2000, 0, 0], [0, 0, 1200], [0, 2400, 1200]]) {
            for (const value of point) write(value, 16);
        }
        write(1, 16); write(0, 1); write(2, 8); // one index list, two faces
        for (const index of [0, 1, 2, 1, 2, 3]) write(index, 2);
    });
}

test('NDS body geometry preserves XY and height and rejects a truncated bitstream', () => {
    const body = object();
    const [mesh] = decodeBody(body);
    assert.deepEqual(mesh.points[3], [origin[0], origin[1] + 2400, 1200]);
    assert.deepEqual(mesh.indices, [0, 1, 2, 1, 2, 3]);
    assert.throws(() => decodeBody(body.subarray(0, -1)), /NDS geometry/);
    assert.throws(() => decodeBody(Buffer.concat([body, Buffer.alloc(1)])), /NDS geometry padding/);
});

test('NDS leaf links the oriented bounds to the exact body and group', () => {
    const blob = packed(write => {
        write(1, 16);
        for (const value of [origin[0] + 1000, origin[1] + 1200, -1]) write(value, 32);
        write(12, 5);
        for (const value of [1001, 0, 0, 1201, 1201, 0]) write(value, 13);
        write(-1, 4); write(0, 2); write(0, 1);
        write(8, 4); write(7, 32); write(2, 32); write(1, 16);
        write(195, 8);
    });
    const [leaf] = decodeSpatialTree(blob);
    assert.deepEqual(leaf.bounds, [origin[0] - 1, origin[1] - 1, origin[0] + 2001, origin[1] + 2401]);
    assert.equal(leaf.lowest, -1);
    assert.equal(leaf.highest, 1200);
    assert.deepEqual(leaf.references, [{ body: 7, first: 2, count: 1 }]);
});

test('visible BMW model bodies take priority over prefetched models when the query reaches its limit', async t => {
    const fs = require('node:fs/promises'), path = require('node:path'), os = require('node:os');
    const { createModelSource } = require('../../native/javi-carlab/navigation-nds-model-source');
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bmw-models-'));
    t.after(() => fs.rm(dir, { recursive: true, force: true }));
    await fs.writeFile(path.join(dir, 'LME19EI9.NDS'), '');
    const records = pairs => Buffer.concat(pairs.flatMap(([id, blob]) => {
        const header = Buffer.alloc(8);
        header.writeUInt32LE(id);
        header.writeUInt32LE(blob.length, 4);
        return [header, blob];
    }));
    const locations = Array.from({ length: 9 }, (_, i) =>
        [origin[0] + (i === 8 ? 0 : 48000 + i * 3000), origin[1], 0]);
    const tree = packed(write => {
        write(locations.length, 16);
        locations.forEach(([x, y], i) => {
            for (const axis of [x + 1000, y + 1200, -1]) write(axis, 32);
            write(12, 5);
            for (const value of [1001, 0, 0, 1201, 1201, 0]) write(value, 13);
            write(-1, 4); write(0, 2); write(0, 1);
            write(8, 4); write(i + 1, 32); write(0, 32); write(1, 16); write(195, 8);
        });
    });
    let requested;
    const run = ([mode, , ...ids]) => {
        if (mode === 'trees') return records([[1, tree]]);
        requested = ids.map(Number);
        return records(requested.map(id => [id, object(locations[id - 1])]));
    };
    const x = Math.floor(origin[0] / (2 ** 18)), y = Math.floor(origin[1] / (2 ** 18));
    const camera = { longitude: origin[0] * degrees, latitude: origin[1] * degrees, zoom: 19, pitch: 65,
        perspective: true, streetView: true, viewport: map, bearing: 0 };
    const read = createModelSource(run);
    const { models, modelsLimited } = await read([tileId(13, x, y)], [path.join(dir, 'NHE19EI9.NDS')], 'test', camera);
    assert.equal(requested.length, 8);
    assert.equal(modelsLimited, true);
    assert.equal(requested[0], 9);
    assert.ok(models.some(model => model.points[0][0] === origin[0]), 'the visible model is included without enlarging the budget');

    let notified, resume, current = true, bodyReads = 0;
    const began = new Promise(resolve => { notified = resolve; });
    const retained = new Promise(resolve => { resume = resolve; });
    const guarded = createModelSource(async args => {
        if (args[0] === 'bodies' && ++bodyReads === 1) {
            notified();
            await retained;
        }
        return run(args);
    });
    const request = () => guarded([tileId(13, x, y)], [path.join(dir, 'NHE19EI9.NDS')], 'test', camera, () => current);
    const stale = request();
    await began;
    current = false;
    resume();
    assert.equal(await stale, undefined, 'a stale viewport discards the body packet before reading it');
    current = true;
    assert.deepEqual((await request()).models, models);
    assert.equal(bodyReads, 2, 'the fresh viewport reads its body rather than using a discarded packet');
});

test('map draws shaded elevated faces at their geographic position', () => {
    const [geometry] = decodeBody(object());
    const prepared = prepareMesh(geometry.points, geometry.indices);
    const camera = { longitude: origin[0] * degrees, latitude: origin[1] * degrees, zoom: 16.4, perspective: true };
    const view = cameraProjection(camera);
    const [groundX, groundY] = view.screen(camera);
    const [roofX, roofY] = view.elevated(camera, 12);
    assert.equal(roofX, groundX);
    assert.ok(roofY < groundY);
    const cv = new Recorder(1960, 520);
    const palette = { roof: [220, 223, 228], wall: [160, 174, 186], contrast: 24 };
    assert.equal(drawMapMeshes(cv, map, view, [prepared], 0, palette), 2);
    const words = cv.words();
    assert.deepEqual(Array.from(words.slice(0, 2)), [OP.TRIS, 2]);
    assert.equal(words.length, 20, 'the two ordered faces share one command');
    assert.notEqual(words[4], words[13], 'the two surfaces keep their individual shade');
    const distant = cameraProjection({ ...camera, longitude: camera.longitude + 1 });
    assert.equal(drawMapMeshes(cv, map, distant, [prepared], 0, palette), 0);
});

test('the map in plan view only projects the vertices used by roofs', () => {
    const camera = { longitude: -.16, latitude: 38.53, zoom: 19.2, viewport: map };
    const projection = cameraProjection(camera);
    const points = [[210, 230], [270, 230], [210, 280], [270, 280], [212, 232], [272, 232]].map(([x, y], i) => ({
        mercator: projection.toWorld([x, y]).map(value => value / projection.scale), elevation: i < 4 ? 12 : 0
    }));
    const faces = [
        { a: 0, b: 1, c: 2, roof: true, light: .7 },
        { a: 1, b: 2, c: 3, roof: true, light: .7 },
        { a: 0, b: 4, c: 5, roof: false, light: .3 }
    ];
    const projected = [];
    const view = { ...projection, elevated(point, ...args) {
        projected.push(points.indexOf(point));
        return projection.elevated(point, ...args);
    } };
    const { day } = require('../../native/javi-carlab/map-style');
    const cv = new Recorder(1960, 520), reference = new Recorder(1960, 520);
    const meshes = [{ points, faces }];
    assert.equal(drawMapMeshes(cv, map, view, meshes, 0, day.buildings, true), 2);
    assert.deepEqual(projected.sort(), [0, 1, 2, 3]);
    drawMapMeshes(reference, map, projection, [{ points: points.slice(0, 4), faces: faces.slice(0, 2) }], 0, day.buildings, true);
    assert.deepEqual(cv.words(), reference.words());

    projected.length = 0;
    drawMapMeshes(cv.reset(), map, view, meshes, 0, day.buildings);
    assert.deepEqual(projected.sort(), [0, 1, 2, 3, 4, 5]);
});

test('a building face stays visible when it straddles the camera near plane', () => {
    const camera = { longitude: -.16, latitude: 38.53, zoom: 19.2, bearing: 0, pitch: streetPitch,
        perspective: true, streetView: true, viewport: map };
    const view = cameraProjection(camera), [x, y] = world(camera, 0), scale = 2 ** camera.zoom;
    const angle = camera.pitch * Math.PI / 180, sin = Math.sin(angle), cos = Math.cos(angle);
    const focal = map.h * 3.8, metresToPixels = 256 * scale / (40075017 * Math.cos(camera.latitude * Math.PI / 180));
    const point = (screenX, screenY, depth) => {
        const height = screenY * (1 - depth), distance = depth * focal;
        return { mercator: [x + screenX * (1 - depth) / scale, y + (height * cos + distance * sin) / scale],
            elevation: (distance * cos - height * sin) / metresToPixels };
    };
    const face = { a: 0, b: 1, c: 2, roof: false, light: .3 };
    const nearLeft = point(-150, -30, .88), nearRight = point(140, -40, .88), beyond = point(0, -160, .94);
    const farLeft = point(-150, -30, .94), farRight = point(140, -40, .94);
    assert.equal(view.elevated(beyond, beyond.elevation), null);
    assert.ok(view.elevated(nearLeft, nearLeft.elevation));
    const { day } = require('../../native/javi-carlab/map-style');
    const cv = new Recorder(1960, 520);
    const draw = points => drawMapMeshes(cv.reset(), map, view, [{ points, faces: [face] }], 0, day.buildings);
    assert.equal(draw([nearLeft, nearRight, beyond]), 2, 'one clipped corner leaves a quadrilateral');
    assert.deepEqual(Array.from(cv.words().slice(0, 2)), [OP.TRIS, 2]);
    assert.equal(draw([farLeft, nearRight, beyond]), 1, 'two clipped corners leave a triangle');
    assert.equal(draw([farLeft, farRight, beyond]), 0, 'a completely hidden face contributes no geometry');
});

test('prepared BMW model packets reuse vertices and preserve the original face coordinates and colours', () => {
    const { packModelMeshes, unpackModelMeshes } = require('../../native/javi-carlab/navigation-model-packet');
    const { day, night } = require('../../native/javi-carlab/map-style');
    const [geometry] = decodeBody(object());
    const points = geometry.points.concat([geometry.points[0].slice()]);
    const indices = [4, 1, 2, 1, 2, 3];
    const packed = packModelMeshes([{ points, indices }]);
    const [unpacked] = unpackModelMeshes(packed);
    assert.equal(unpacked.points.length, 4, 'coincident vertices use the same projected position');
    assert.equal(unpacked.faces[0].a, 0, 'remapping keeps the face order');
    const [reference] = unpackModelMeshes([{ points, indices }]);
    const camera = { longitude: origin[0] * degrees, latitude: origin[1] * degrees, zoom: 16.4, perspective: true };
    const view = cameraProjection(camera);
    for (const style of [day, night]) for (const roofOnly of [false, true]) {
        const a = new Recorder(1960, 520), b = new Recorder(1960, 520);
        drawMapMeshes(a, map, view, [reference], 0, style.buildings, roofOnly);
        drawMapMeshes(b, map, view, [unpacked], 0, style.buildings, roofOnly);
        assert.deepEqual(b.words(), a.words());
    }
    const invalid = Buffer.from(packed[0], 'base64');
    invalid.writeUInt16LE(4401, 6);
    assert.equal(unpackModelMeshes([invalid.toString('base64')]), null, 'the face limit applies to the received data');
    assert.equal(unpackModelMeshes([packed[0].slice(0, -8)]), null);
    const changed = packModelMeshes([{ points: points.map(([x, y, z]) => [x, y, z + 200]), indices }])[0];
    const next = unpackModelMeshes([changed, packed[0]], packed, [unpacked]);
    assert.strictEqual(next[1], unpacked, 'an unchanged packet reuses its prepared mesh after a reorder');
    assert.deepEqual(next[0], unpackModelMeshes([changed])[0]);
    assert.equal(unpackModelMeshes([packed[0], invalid.toString('base64')], packed, [unpacked]), null);
    assert.equal(unpackModelMeshes(Array(1801).fill(packed[0]), packed, [unpacked]), null,
        'retained packets still count toward the full selection budget');
});

test('BMW relief uses the two surface strips and shades the actual altitude change', () => {
    const tile = tileId(11, -22, 234), half = 524288;
    const blob = packed(write => {
        write(6, 5); write(0, 3); write(0, 2); write(0, 6);
        write(4, 8);
        for (const [x, y, z] of [[-half, -half, 0], [half, -half, 0], [-half, half, 30], [half, half, 50]]) {
            write(x, 21); write(y, 21); write(z, 7);
        }
        write(0, 32); write(0, 32); // packed vertex normals
        let pos = 24 + 4 * (21 * 2 + 7) + 64;
        const put = (value, n) => { write(value, n); pos += n; };
        for (let section = 0; section < 6; section++) {
            put(section < 2 ? 27 : 19, 8);
            put(0, 16); // no textured strips
            put(1, 5); // two-bit indices
            put(0, (8 - pos % 8) % 8);
            put(section < 2 ? 3 : 0, 8);
            if (section < 2) for (const vertex of section === 0 ? [0, 1, 2] : [1, 3, 2]) put(vertex, 2);
        }
    });
    const terrain = decodeRelief(blob, tile, 550);
    assert.deepEqual(terrain.points.map(point => point[2] / 100), [550, 550, 580, 600]);
    assert.deepEqual(terrain.indices, [0, 1, 2, 1, 3, 2]);
    assert.deepEqual(reliefKeys([tileId(15, -352, 3744), tileId(15, -351, 3745)], 16.4), [tile]);
    assert.throws(() => decodeRelief(blob.subarray(0, -2), tile, 550), /NDS geometry/);
    const centre = { longitude: -21.5 * 180 / 2048, latitude: 234.5 * 180 / 2048, zoom: 13, perspective: true };
    const terrainView = cameraProjection(centre);
    const palette = { light: [255, 254, 240], shade: [50, 64, 77] };
    const drawn = [];
    const cv = { triangle: (_vertices, ...colors) => drawn.push(colors) };
    const steeper = terrain.points.map(([x, y, z], i) => [x, y, z + [0, 0, 60000, 185000][i]]);
    let projections = 0;
    const observed = { ...terrainView, display(point) { projections++; return terrainView.display(point); } };
    drawMapRelief(cv, map, observed, prepareRelief([{ points: steeper, indices: terrain.indices }]), palette);
    assert.equal(drawn.length, 2);
    assert.equal(projections, 4, 'the two faces share their projected and shaded vertices');
    assert.ok(new Set(drawn.flat().map(color => color.join(','))).size > 1);
});

test('packed BMW relief keeps vertex shading identical across a seam and a tilted horizon', () => {
    const { packReliefMeshes, unpackReliefMeshes } = require('../../native/javi-carlab/navigation-relief-packet');
    const [x, y] = origin, a = [x, y, 30000], b = [x, y + 30000, 38000];
    const records = [
        { points: [[x - 19000, y, 26000], a, b], indices: [0, 1, 2] },
        { points: [a, [x + 37000, y, 22000], b], indices: [0, 1, 2] }
    ];
    const direct = prepareRelief(records), packets = packReliefMeshes(records);
    const recovered = unpackReliefMeshes(JSON.parse(JSON.stringify(packets)));
    assert.equal(recovered[0].points[1].contrast, recovered[1].points[0].contrast);
    assert.equal(recovered[0].points[2].contrast, recovered[1].points[2].contrast);
    const palette = { light: [255, 254, 240], shade: [50, 64, 77] };
    const camera = { longitude: x * degrees, latitude: y * degrees, zoom: 16, perspective: true, pitch: 62 };
    const draw = meshes => {
        const cv = new Recorder(1960, 520);
        drawMapRelief(cv, map, cameraProjection(camera), meshes, palette);
        return cv.words();
    };
    const original = draw(direct);
    assert.ok(original.length > 0);
    assert.deepEqual(draw(recovered), original);
    assert.equal(unpackReliefMeshes([packets[0].slice(0, -8)]), null);
});
