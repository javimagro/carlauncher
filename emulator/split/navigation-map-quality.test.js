'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { decodeNames, createMapNameSource, roadText, roadNumberText } = require('../../native/javi-carlab/navigation-nds-names');
const { createMapLabels, currentRoadParts, lineCandidates, streetSections, rectangle, crosses } = require('../../native/javi-carlab/navigation-map-labels');
const { roadStyles, railwayStyle, ferryStyle, watercourseStyle, day, night } = require('../../native/javi-carlab/map-style');
const { drawMapRoads, drawMapDashedLines, drawMapWatercourses } = require('../../native/javi-carlab/navigation-map-roads');
const { cameraProjection, clipSegment, geo, world } = require('../../native/javi-carlab/navigation-map');
const { maximumZoom } = require('../../native/javi-carlab/navigation-bmw-map');
const { Recorder, imageById } = require('../../native/javi-carlab/vendor/kit_record');
const { roadReferences } = require('../../native/javi-carlab/navigation-nds-road-references');
const { pack, packRouting, nearbyRoadNames, regionalFallback } = require('../../native/javi-carlab/cockpit-nds-worker');
const { tileId, tileParents, decodeRoads, decodeTerrain } = require('../../native/javi-carlab/cockpit-nds-tiles');
const { memberRequests } = require('../../native/javi-carlab/cockpit-nds-source');
const { createMapLoader } = require('../../native/javi-carlab/cockpit-map-loader');
const { EventEmitter } = require('node:events');

function namedPoint(latitude, longitude, name, { type = 14, id = 42, parent = 0, alternative } = {}) {
    const field = (value, bits) => BigInt.asUintN(bits, BigInt(value)).toString(2).padStart(bits, '0');
    const coordinate = value => field(Math.round(value * 2 ** 32 / 360), 32);
    const bits = field(type, 16) + field(60, 6) + coordinate(longitude) + coordinate(latitude) + field(0, 26);
    const entry = Buffer.from(name);
    let framing = Buffer.from([0, 48, 0, 22, entry.length]);
    const tail = [Buffer.from([0])];
    if (type === 21 && alternative) {
        const alias = Buffer.from(alternative);
        framing = Buffer.from([0, 0x50, 0x30, 22, entry.length]);
        tail.unshift(Buffer.from([0xc1, 0, 0, 33, alias.length]), alias);
    } else if (type !== 14 && type !== 21) {
        const ref = Buffer.alloc(4);
        ref.writeUInt32BE(parent * 4);
        const collection = alternative ? [5, 3, 0, 22, entry.length] : [3, 0, 22, entry.length];
        framing = Buffer.concat([Buffer.from([0x24]), ref, Buffer.from(collection)]);
        if (alternative) {
            const alias = Buffer.from(alternative);
            tail.unshift(Buffer.from([0xc1, 0, 0, 1, alias.length]), alias);
        }
    }
    const value = Buffer.concat([Buffer.from(bits.match(/.{8}/g).map(b => parseInt(b, 2))), framing, entry, ...tail]);
    const record = Buffer.alloc(8);
    record.writeUInt32LE(id);
    record.writeUInt32LE(value.length, 4);
    return Buffer.concat([record, value]);
}

test('the verified NDS name layout keeps longitude and latitude and skips unsupported collections', () => {
    const bytes = namedPoint(37.68, -.94, 'Lugar de prueba');
    const [point] = [].concat(...decodeNames(bytes).values());
    assert.equal(point.name, 'Lugar de prueba');
    assert.ok(Math.abs(point.latitude - 37.68) < 1e-6);
    assert.ok(Math.abs(point.longitude + .94) < 1e-6);
    assert.throws(() => decodeNames(bytes.subarray(0, bytes.length - 1)), /length/);
    bytes[8 + 14] = 15;
    assert.equal(decodeNames(bytes).size, 0);
});

test('BMW municipalities and their local places use the proper anchors at each map scale', () => {
    const bytes = Buffer.concat([
        namedPoint(38, -.93, 'Población', { type: 9, id: 64, parent: 11, alternative: 'Town' }),
        namedPoint(38, -.94, 'Población', { type: 10, id: 65, parent: 64 }),
        namedPoint(38, -.95, 'Parque'),
        namedPoint(38, -.96, 'Inválido', { type: 10, id: 66, parent: 66 })
    ]);
    const places = [].concat(...decodeNames(bytes).values());
    assert.deepEqual(places.map(p => [p.name, p.kind, p.parent]), [
        ['Población', 'municipality', 11], ['Población', 'settlement', 64], ['Parque', undefined, undefined]
    ]);
    const engine = createMapLabels(), cv = new Recorder(600, 400), entries = [];
    cv.text = (text, x, y, size, color) => { if (color === day.label.ink) entries.push({ text, x, size }); };
    cv.textWidth = text => text.length * 7;
    const features = places.map((p, i) => ({ ...p, region: 'fixture', screen: [140 + i * 120, 110] }));
    const box = { x: 0, y: 0, w: 600, h: 400 };
    const projection = { screen: f => f.screen };
    const drawn = zoom => {
        entries.length = 0;
        engine.draw(cv, features, [], box, projection, zoom, false, []);
        return entries.slice();
    };
    assert.deepEqual(drawn(13), [{ text: 'Población', x: 140, size: 21 }]);
    assert.deepEqual(drawn(15), [{ text: 'Población', x: 140, size: 21 }, { text: 'Parque', x: 380, size: 15 }]);
    assert.equal(drawn(15.55)[0].x, 140, 'small zoom changes keep the previous anchor');
    assert.deepEqual(drawn(16), [{ text: 'Población', x: 260, size: 17 }, { text: 'Parque', x: 380, size: 15 }]);
    assert.equal(drawn(15.45)[0].x, 260);
    engine.clear();
});

test('BMW neighbourhood names use local BMD levels and leave room for streets at close zoom', async t => {
    const coarse = namedPoint(39.49, -.36, 'Barrio central', { type: 21, id: 64 });
    const fine = namedPoint(39.50, -.36, 'Barrio del este', { type: 21, id: 65, alternative: 'Barri de l’est' });
    const unranked = namedPoint(39.51, -.36, 'Barrio contiguo', { type: 21, id: 66 });
    const damaged = Buffer.from(fine);
    damaged.writeUInt32LE(67, 0);
    damaged[damaged.length - 2 - Buffer.byteLength('Barri de l’est')] += 1;
    assert.equal(decodeNames(damaged).size, 0);
    const bytes = Buffer.concat([coarse, fine, unranked]);
    const source = createMapNameSource(async ([method]) =>
        method === 'map-names-with-neighbourhoods' ? bytes : Buffer.alloc(0));
    const key = tileId(9, -2, 112), members = ['first.NDS'];
    const ranks = new Map([['first.NDS:64', 11], ['first.NDS:65', 13], ['other.NDS:66', 11]]);
    const places = await source([key], members, 'version', () => true, false, ranks);
    assert.deepEqual(places.map(f => [f.name, f.kind, f.placeLevel]), [
        ['Barrio central', 'neighbourhood', 11], ['Barrio del este', 'neighbourhood', 13], ['Barrio contiguo', 'neighbourhood', undefined]
    ]);
    assert.ok(Math.abs(places[1].latitude - 39.50) < 1e-6 && Math.abs(places[1].longitude + .36) < 1e-6);
    assert.deepEqual(await source([key], members, 'version', () => true, true, ranks), []);

    const engine = createMapLabels(), cv = new Recorder(850, 420), labels = [];
    t.after(() => engine.clear());
    cv.text = (text, x, y, size, color) => { if (color === day.label.ink) labels.push([text, size]); };
    cv.textWidth = text => text.length * 7;
    const view = { screen: f => [180 + places.indexOf(f) * 240, 150] };
    const draw = zoom => {
        labels.length = 0;
        engine.draw(cv, places, [], { x: 0, y: 0, w: 850, h: 420 }, view, zoom, false, []);
        return labels.slice().sort();
    };
    assert.deepEqual(draw(14.1), []);
    assert.deepEqual(draw(14.8), [['Barrio central', 16]]);
    assert.deepEqual(draw(15.42), [['Barrio central', 16], ['Barrio del este', 15]]);
    assert.deepEqual(draw(16.0), [['Barrio central', 16], ['Barrio contiguo', 15], ['Barrio del este', 15]]);
    assert.deepEqual(draw(18.2), []);
});

test('a BMW town uses the other anchor when its preferred label is covered and keeps its zoom preference', () => {
    const engine = createMapLabels(), cv = new Recorder(800, 360), seen = [];
    const municipality = { name: 'Población', kind: 'municipality', region: 'fixture', id: 64, screen: [190, 160] };
    const settlement = { name: municipality.name, kind: 'settlement', region: municipality.region, parent: municipality.id,
        id: 65, screen: [410, 160] };
    const homonym = { ...municipality, id: 90, screen: [680, 160] };
    const box = { x: 0, y: 0, w: 800, h: 360 }, projection = { screen: point => point.screen };
    const leftPanel = { x: 100, y: 85, w: 180, h: 150 }, rightPanel = { x: 320, y: 85, w: 180, h: 150 };
    cv.text = (text, x, y, size, color) => { if (text === municipality.name && color === day.label.ink) seen.push(x); };
    cv.textWidth = () => 85;
    function drawn(zoom, obstacles = [], features = [municipality, settlement, homonym]) {
        seen.length = 0;
        engine.draw(cv, features, [], box, projection, zoom, false, obstacles);
        return seen.slice().sort((a, b) => a - b);
    }
    assert.deepEqual(drawn(15.7), [410, 680]);
    assert.deepEqual(drawn(15.56, [rightPanel]), [190, 680]);
    assert.deepEqual(drawn(15.56), [410, 680]);
    assert.deepEqual(drawn(15.45, [], [municipality, homonym]), [190, 680]);
    assert.deepEqual(drawn(15.45), [410, 680], 'a delayed settlement keeps its preferred anchor within the zoom band');
    assert.deepEqual(drawn(15.2, [leftPanel]), [410, 680]);
    assert.deepEqual(drawn(15.55), [190, 680]);
    assert.deepEqual(drawn(15.8, [], [homonym]), [680]);
    assert.deepEqual(drawn(15.45), [410, 680], 'the zoom crossed the upper edge while both anchors were absent');
    assert.deepEqual(drawn(15.55, [leftPanel, rightPanel]), [680]);
    engine.clear();
});

test('reciprocal BMW aliases share a label across place anchors and preserve distinct settlements', () => {
    const municipality = namedPoint(38.79, .16, 'Jávea', { type: 9, id: 64, parent: 11, alternative: 'Xàbia' });
    const settlement = namedPoint(38.79, .17, 'Xàbia', { type: 10, id: 65, parent: 64, alternative: 'Jávea' });
    const neighborhood = namedPoint(38.79, .18, 'Bahía de Jávea', { type: 10, id: 66, parent: 64 });
    // The alternate in the municipality uses the short language flag observed on the map record.
    const short = Buffer.concat([municipality.subarray(0, -12), Buffer.from([1, 0x80]), municipality.subarray(-9)]);
    short.writeUInt32LE(short.length - 8, 4);
    const places = Buffer.concat([short, settlement, neighborhood]);
    const features = [].concat(...decodeNames(places).values()).map((p, i) => ({
        ...p, region: 'fixture', screen: [150 + i * 230, 160]
    }));
    assert.deepEqual(features.map(p => p.alternateName), ['Xàbia', 'Jávea', undefined]);
    const damaged = Buffer.from(settlement);
    damaged[damaged.length - 8] += 1;
    assert.equal([].concat(...decodeNames(damaged).values())[0].alternateName, undefined);
    const engine = createMapLabels(), cv = new Recorder(800, 360), seen = [];
    const box = { x: 0, y: 0, w: 800, h: 360 }, projection = { screen: point => point.screen };
    cv.text = (text, x, y, size, color) => { if (color === day.label.ink) seen.push(text); };
    cv.textWidth = text => text.length * 7;
    const covered = { x: 290, y: 85, w: 180, h: 150 };
    function drawn(zoom, obstacles = [], list = features) {
        seen.length = 0;
        engine.draw(cv, list, [], box, projection, zoom, false, obstacles);
        return seen.slice().sort();
    }
    assert.deepEqual(drawn(16.05), ['Bahía de Jávea', 'Xàbia']);
    assert.deepEqual(drawn(16.05, [covered]), ['Bahía de Jávea', 'Jávea']);
    assert.deepEqual(drawn(16.05), ['Bahía de Jávea', 'Xàbia']);
    assert.deepEqual(drawn(16.05, [], [features[0], { ...features[1], alternateName: undefined }, features[2]]),
        ['Bahía de Jávea', 'Jávea', 'Xàbia']);
    const nearby = { name: 'Jávea', nameKey: 'fixture:100', screen: [190, 160],
        latitude: features[1].latitude - .0002, longitude: features[1].longitude };
    assert.deepEqual(drawn(17.4, [], [...features, nearby]), ['Bahía de Jávea', 'Xàbia']);
    assert.deepEqual(drawn(17.4, [covered], [...features, nearby]), ['Bahía de Jávea', 'Jávea']);
    assert.deepEqual(drawn(17.4, [], [...features, { ...nearby, latitude: nearby.latitude - .003 }]),
        ['Bahía de Jávea', 'Jávea', 'Xàbia']);
    assert.deepEqual(drawn(17.4, [], [...features, { ...nearby, nameKey: 'other:100' }]),
        ['Bahía de Jávea', 'Jávea', 'Xàbia']);
    engine.clear();
});

test('regional municipalities use the coarsest BMW reference and its optional population class', async () => {
    function tile(key, name, target = 9, point = 0, population) {
        const prefix = Buffer.from('06000000090000000f000100000000', 'hex');
        const nameBlock = Buffer.alloc(8);
        nameBlock[1] = 0x40;
        nameBlock.writeUInt16BE(point, 2);
        nameBlock.writeUInt32BE(name, 4);
        const blocks = [[0x96, target, nameBlock]];
        if (population) blocks.push([0xac, 9, Buffer.from(population)]);
        let offset = prefix.length + Math.ceil((8 + blocks.length * 60) / 8);
        const bits = (value, width) => value.toString(2).padStart(width, '0');
        const directory = bits(blocks.length, 8) + blocks.map(([type, entity, body]) => {
            const entry = bits(1, 8) + bits(type, 16) + bits(entity, 4) + bits(offset, 32);
            offset += body.length;
            return entry;
        }).join('');
        const bytes = directory.padEnd(Math.ceil(directory.length / 8) * 8, '0').match(/.{8}/g);
        const blob = Buffer.concat([prefix, Buffer.from(bytes.map(value => parseInt(value, 2))), ...blocks.map(block => block[2])]);
        const header = Buffer.alloc(8);
        header.writeInt32LE(key);
        header.writeUInt32LE(blob.length, 4);
        return Buffer.concat([header, blob]);
    }
    const key = tileId(9, 0, 0), city = tileId(3, 0, 0), town = tileId(7, 0, 0), county = tileId(5, 0, 0);
    const names = (cityName, id) => namedPoint(.08, .08, cityName, { type: 9, id, parent: 10 });
    const calls = [];
    let active = true, replace = false, damaged = false, overview = false;
    const source = createMapNameSource(async ([method, file, ...ids]) => {
        calls.push([method, file]);
        if (replace) active = false;
        if (method === 'map-names-with-neighbourhoods') return file === 'other.NDS' ? names('Otra ciudad', 64) :
            Buffer.concat([names('Ciudad', 64), names('Villa', 65), names('Sin nivel', 66),
                namedPoint(.82, .88, 'Cabecera de comarca', { type: 9, id: 67, parent: 10 })]);
        assert.ok(ids.includes(String(city)));
        assert.ok(ids.includes(String(town)));
        if (file === 'other.NDS') return tile(city, 64, 8);
        if (overview) {
            assert.deepEqual(new Set(ids), new Set([city, county, town].map(String)));
            return Buffer.concat([tile(city, 64), tile(town, 65), tile(county, 67)]);
        }
        return Buffer.concat([tile(city, 64, 9, 0, [0x80, 0x60, 0x40]), tile(town, 65, 9, 0, [0x80, 0x60, damaged ? 1 : 0]),
            tile(key, 66, 9, 1)]);
    });
    const files = ['first.NDS', 'other.NDS'];
    const features = await source([key], files, 'one');
    assert.deepEqual(features.map(p => [p.name, p.placeLevel, p.populationClass]), [
        ['Ciudad', 3, 4], ['Villa', 7, 0], ['Sin nivel', undefined, undefined], ['Otra ciudad', undefined, undefined]
    ]);
    assert.deepEqual(await source([key], files, 'one'), features);
    assert.deepEqual(await source([key], files, 'one', undefined, true), features.slice(0, 2));
    assert.equal(calls.length, 4, 'stationary selections reuse the regional references');
    damaged = true;
    const refreshed = await source([key], files, 'two');
    assert.equal(refreshed[1].placeLevel, 7);
    assert.equal(refreshed[1].populationClass, undefined);
    assert.equal(calls.length, 8, 'a different map product cannot reuse name ranks');
    replace = true;
    assert.deepEqual(await source([key], files, 'three', () => active), []);
    assert.deepEqual(calls.slice(8), [['map-names-with-neighbourhoods', 'first.NDS']], 'a newer viewport prevents further reads');

    const drawn = [], cv = new Recorder(600, 400), engine = createMapLabels();
    cv.text = (text, x, y, size, color) => { if (color === day.label.ink) drawn.push([text, size]); };
    cv.textWidth = text => text.length * 7;
    const screen = { screen: f => [90 + features.indexOf(f) * 130, 110] };
    const box = { x: 0, y: 0, w: 600, h: 400 };
    engine.draw(cv, features, [], box, screen, 10.1, false, []);
    assert.deepEqual(drawn, [['Ciudad', 23]]);
    drawn.length = 0;
    engine.draw(cv, features, [], box, screen, 11.15, false, []);
    assert.deepEqual(drawn, [['Ciudad', 23], ['Villa', 17]]);
    drawn.length = 0;
    const neighbours = [features[1], { ...features[0], placeLevel: 7 }];
    const slot = { x: 255, y: 157, w: 90, h: 46 };
    createMapLabels().draw(cv, neighbours, [], slot, { screen: () => [300, 180] }, 11.15, false, []);
    assert.deepEqual(drawn, [['Ciudad', 23]], 'the larger municipality has priority when both share one label slot');

    replace = false;
    active = overview = true;
    const regional = await source([town, key], ['first.NDS'], 'overview', () => active, true);
    assert.deepEqual(regional.map(f => [f.name, f.placeLevel]), [['Ciudad', 3], ['Villa', 7], ['Cabecera de comarca', 5]]);
    const overviewScreen = { screen: f => [90 + regional.indexOf(f) * 170, 110] };
    const panorama = createMapLabels();
    drawn.length = 0;
    panorama.draw(cv, regional, [], box, overviewScreen, 7, false, []);
    assert.deepEqual(drawn, [['Ciudad', 25]]);
    drawn.length = 0;
    panorama.draw(cv, regional, [], box, overviewScreen, 8.5, false, []);
    assert.deepEqual(drawn, [['Ciudad', 25], ['Cabecera de comarca', 23]]);
    const populousCounty = { ...regional[2], populationClass: 4 };
    drawn.length = 0;
    createMapLabels().draw(cv, [regional[0], populousCounty], [], box,
        { screen: f => f === populousCounty ? [430, 110] : [90, 110] }, 7, false, []);
    assert.deepEqual(drawn, [['Ciudad', 25], ['Cabecera de comarca', 23]]);
});

test('a water line resolves its BMW landmark by member and ID even outside the name viewport', async () => {
    const key = tileId(9, 0, 0), calls = [];
    const source = createMapNameSource(async ([method, file]) => {
        calls.push(method);
        if (file === 'other.NDS' && method === 'map-names-with-neighbourhoods')
            throw Object.assign(new Error('unsupported command'), { code: 1 });
        return namedPoint(1, 1, file === 'first.NDS' ? 'Río de prueba' : 'Canal de prueba', { id: 64 });
    });
    assert.deepEqual(await source([key], ['first.NDS', 'other.NDS'], 'one'), []);
    assert.deepEqual(source.landmarks(['other.NDS:64', 'first.NDS:64', 'third.NDS:64'], 'one'),
        [['other.NDS:64', 'Canal de prueba'], ['first.NDS:64', 'Río de prueba']]);
    assert.deepEqual(source.landmarks(['first.NDS:64'], 'two'), []);
    assert.deepEqual(calls, ['map-names-with-neighbourhoods', 'map-names-with-neighbourhoods', 'map-names']);
});

test('casings in a mixed-class crossing are all painted before the fills', () => {
    const roads = [
        { kind: 'local', points: [[50, 0], [50, 100]] },
        { kind: 'highway', points: [[0, 50], [100, 50]] }
    ];
    const area = { x: 0, y: 0, w: 100, h: 100 }, calls = [];
    const cv = { line: (...args) => calls.push(args) };
    const copy = ([x, y], target) => { target[0] = x; target[1] = y; return target; };
    const projection = { groundInto: copy, displayInto: copy, near: Infinity, strokeScale: () => 1, overlaps: () => true };
    const styles = roadStyles(17.5, day);
    assert.equal(drawMapRoads(cv, area, projection, roads, styles), true);
    assert.deepEqual(calls.map(call => call[5]),
        [styles.local.casing, styles.highway.casing, styles.local.ink, styles.highway.ink]);
    assert.ok(Math.abs(calls[0][4] - calls[2][4] - 2 * styles.local.edge) < 1e-7);
    assert.equal(maximumZoom, 19.2);
    assert.equal(roadStyles(12.5, night).local, undefined);
    const below = roadStyles(15.999, day).highway.width, above = roadStyles(16.001, day).highway.width;
    assert.ok(above > below && above - below < .01);
});

test('main map keeps the visible part of a carriageway whose axis is outside the viewport', () => {
    const { Canvas } = require('../../native/javi-carlab/vendor/kit_canvas');
    const area = { x: 24, y: 18, w: 60, h: 60 };
    const styles = roadStyles(18, day);
    for (const perspective of [false, true]) {
        const projection = cameraProjection({ latitude: 38.83, longitude: 0.01,
            bearing: 0, pitch: 50, zoom: 18, perspective, streetView: perspective, viewport: area });
        const position = pixel => ({ mercator: projection.toWorld(pixel).map(n => n / projection.scale) });
        const road = (kind, a, b) => {
            const points = [position(a), position(b)];
            const [[x, y], [u, v]] = points.map(point => point.mercator);
            return { kind, points, bounds: [Math.min(x, u), Math.min(y, v), Math.max(x, u), Math.max(y, v)] };
        };
        const left = area.x - 3;
        const roads = [road('highway', [left, area.y + 3], [left, area.y + area.h - 3]),
            road('highway', [area.x + 19, area.y + 3], [area.x + 19, area.y + area.h - 3])];
        const { Recorder: SoftwareRecorder, play } = require('./software-renderer');
        const canvas = new Canvas(104, 100), commands = new SoftwareRecorder(canvas.w, canvas.h);
        commands.clip(area.x, area.y, area.w, area.h);
        drawMapRoads(commands, area, { ...projection, overlaps: bounds => bounds === roads[1].bounds }, roads, styles);
        commands.noclip();
        play(commands.words(), canvas);
        const pixel = (x, y) => Array.from(canvas.d.subarray(4 * (y * canvas.w + x), 4 * (y * canvas.w + x) + 4));
        const y = area.y + Math.floor(area.h / 2);
        assert.equal(pixel(area.x, y)[3], 255, 'the width remains visible after the axis leaves the map');
        assert.equal(pixel(area.x - 1, y)[3], 0, 'the map clip excludes adjacent UI');
        assert.equal(pixel(area.x + 19, y)[3], 255, 'the other carriageway remains visible');
    }
});

test('tilted road culling preserves crossing strokes and wrapped geometry before screen clipping', () => {
    const area = { x: 82, y: 68, w: 940, h: 352 };
    const styles = roadStyles(17.5, day);
    for (const longitude of [0.12, 179.9999]) {
        const projection = cameraProjection({ latitude: 38.8, longitude, zoom: 17.5,
            pitch: 62, bearing: 49, perspective: true, streetView: true, viewport: area });
        const extent = projection.groundBounds(area), { scale } = projection;
        const make = (pixels, structure) => {
            const points = pixels.map(p => {
                const [x, y] = projection.toWorld(p).map(n => n / scale);
                return { mercator: [(x + 256) % 256, y] };
            });
            const xs = points.map(p => p.mercator[0]), ys = points.map(p => p.mercator[1]);
            return { kind: 'local', points, structure,
                bounds: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
        };
        const visible = make([[area.x - 3, 240], [area.x + area.w + 3, 290]], 'bridge');
        if (longitude > 179) assert.ok(visible.bounds[2] - visible.bounds[0] >= 128);
        // Both vertices stay inside the world AABB but beyond a slanted edge.
        const outside = make([[area.x - 55, 250], [area.x - 35, 255]], 'tunnel');
        const sameWorld = x => extent.centre + ((x - extent.centre + 384) % 256 - 128);
        assert.ok(outside.points.every(({ mercator: [x, y] }) => sameWorld(x) >= extent.west &&
            sameWorld(x) <= extent.east && y >= extent.north && y <= extent.south));
        const draw = cull => {
            let calls = 0;
            const recording = new Recorder(1042, 468);
            const bounded = Object.assign({}, projection, { overlaps: () => true,
                groundBounds: cull ? projection.groundBounds : undefined,
                groundWorld(...args) { calls++; return projection.groundWorld(...args); } });
            assert.equal(drawMapRoads(recording, area, bounded, [visible, outside], styles), true);
            return { calls, words: recording.words() };
        };
        const before = draw(false), after = draw(true);
        assert.ok(before.words.length > 0);
        assert.deepEqual(after.words, before.words);
        assert.ok(after.calls < before.calls, 'the tunnel outside the perspective edge skips projection');
    }
});

test('road batches keep the painting order and a crossing at the antimeridian', () => {
    const area = { x: 82, y: 68, w: 940, h: 352 };
    const projection = cameraProjection({ latitude: 0, longitude: 179.9999, zoom: 17.5,
        pitch: 62, bearing: 49, perspective: true, streetView: true, viewport: area });
    const road = (from, to) => {
        const points = [from, to].map(pixels => {
            const [x, y] = projection.toWorld(pixels).map(value => value / projection.scale);
            return { mercator: [(x + 256) % 256, y] };
        });
        const [[x, y], [u, v]] = points.map(point => point.mercator);
        return { kind: 'local', points, bounds: [Math.min(x, u), Math.min(y, v), Math.max(x, u), Math.max(y, v)] };
    };
    const crossing = road([150, 260], [920, 260]);
    const withoutBounds = road([540, 180], [570, 360]);
    delete withoutBounds.bounds;
    assert.ok(crossing.bounds[2] - crossing.bounds[0] >= 128);
    const distant = Array.from({ length: 64 }, (_, index) => road([-400, 200 + index], [-300, 210 + index]));
    const draw = roads => {
        const recording = new Recorder(1042, 468);
        assert.ok(drawMapRoads(recording, area, projection, roads, roadStyles(17.5, day)));
        return recording.words();
    };
    const visible = draw([crossing, withoutBounds]);
    assert.notDeepEqual(visible, draw([withoutBounds, crossing]));
    assert.deepEqual(draw([...distant.slice(0, 40), crossing, ...distant.slice(40), withoutBounds]), visible);
});

test('BMW lowest-ranked access lines fade in locally without changing the cockpit road class', () => {
    const fields = [[0, 8], [1, 8], [1, 8], [2, 16]];
    for (const attr of [0xc180, 0xf000]) fields.push([0, 1], [1, 1], [attr, 17],
        [2, 4], [0, 13], [0, 13], [4, 4], [11, 5], [0, 5]);
    const bits = fields.map(([value, n]) => value.toString(2).padStart(n, '0')).join('');
    const raw = Buffer.concat([Buffer.from([0x40, 0, 0, 0, 5]),
        Buffer.from(bits.padEnd(Math.ceil(bits.length / 8) * 8, '0').match(/.{8}/g).map(b => parseInt(b, 2)))]);
    const key = tileId(13, 0, 0);
    assert.deepEqual(decodeRoads(raw, key, undefined, true).map(road => road.kind), ['service', 'minorAccess']);
    assert.deepEqual(decodeRoads(raw, key).map(road => road.kind), ['service', 'service']);
    for (const profile of [day, night]) {
        assert.equal(roadStyles(16.2, profile).minorAccess, undefined);
        const entering = roadStyles(17.25, profile).minorAccess, near = roadStyles(18.5, profile);
        assert.ok(entering.ink[3] > 0 && entering.ink[3] < 255);
        assert.ok(near.minorAccess.width < near.service.width);
        assert.equal(near.minorAccess.casing, undefined);
    }
});

test('local streets gain contrast in both themes before the casing becomes visible', () => {
    const { Canvas, rgba } = require('../../native/javi-carlab/vendor/kit_canvas');
    const area = { x: 0, y: 0, w: 120, h: 90 };
    const roads = [{ kind: 'local', points: [{ mercator: [10, 40] }, { mercator: [110, 40] }] }];
    function project(point, target) {
        target[0] = point[0]; target[1] = point[1];
        return target;
    }
    function render(style, ground, scale) {
        const cv = new Canvas(area.w, area.h);
        cv.clear(ground);
        drawMapRoads(cv, area, { overlaps: () => true, strokeScale: () => scale, near: Infinity,
            groundInto: (point, target) => project(point.mercator, target), displayInto: project }, roads, { local: style });
        return cv.d;
    }
    const at = (40 * area.w + 60) * 4;
    const luma = ([r, g, b]) => .2126 * r + .7152 * g + .0722 * b;
    const linearAlpha = Math.round(255 * (14.5 - 14.3) / .68);
    for (const profile of [day, night]) {
        const partial = roadStyles(14.5, profile).local;
        assert.equal(partial.tunnel.ink[3], linearAlpha, 'the tunnel retains the ordinary fade');
        const original = { ...partial, ink: [...rgba(profile.road.local[0]).slice(0, 3), linearAlpha] };
        for (const scale of [1, .55]) for (const ground of [profile.terrain.land, profile.terrain.protected]) {
            const terrain = luma(rgba(ground));
            const before = luma(render(original, ground, scale).subarray(at, at + 4));
            const after = luma(render(partial, ground, scale).subarray(at, at + 4));
            assert.ok(after - terrain > before - terrain, 'the narrow stroke is more distinct from the terrain');
        }
        assert.equal(roadStyles(14.3, profile).local, undefined);
        assert.equal(roadStyles(15.15, profile).local.ink, profile.road.local[0]);
        const fades = [14.31, 14.5, 14.7, 14.9, 15.15].map(zoom => rgba(roadStyles(zoom, profile).local.ink)[3]);
        assert.deepEqual(fades, fades.slice().sort((a, b) => a - b));
    }
});

test('perspective reduces distant street weight and keeps the motorway legible', () => {
    const area = { x: 0, y: 0, w: 1050, h: 500 }, zoom = 16.2;
    const projection = Object.assign({ overlaps: () => true }, cameraProjection({
        latitude: 38.83, longitude: .027, zoom, pitch: 71, perspective: true, streetView: true, viewport: area
    }));
    const styles = roadStyles(zoom, night);
    const widths = y => {
        const roads = ['local', 'highway'].map(kind => ({ kind, points: [[320, y], [620, y]].map(screen =>
            ({ mercator: projection.toWorld(screen).map(value => value / projection.scale) })) }));
        const calls = [];
        drawMapRoads({ line: (...args) => calls.push(args) }, area, projection, roads, styles);
        return ['local', 'highway'].map(kind => calls.find(call => call[5] === styles[kind].ink)[4]);
    };
    const [farLocal, farHighway] = widths(12), [nearLocal, nearHighway] = widths(440);
    assert.ok(farLocal < styles.local.width * .5);
    assert.ok(Math.abs(farHighway - styles.highway.width * .55) < 1e-8);
    assert.ok(Math.abs(nearLocal / nearHighway - styles.local.width / styles.highway.width) < 1e-8);
});

test('a road outline grows continuously once its edge reaches the renderer threshold', () => {
    const { Canvas } = require('../../native/javi-carlab/vendor/kit_canvas');
    const copy = ([x, y], target) => { target[0] = x; target[1] = y; return target; };
    const area = { x: 0, y: 0, w: 100, h: 100 };
    const styles = roadStyles(17.5, day), road = { kind: 'local', points: [[15, 50], [85, 50]] };
    const projection = edge => ({ groundInto: copy, displayInto: copy, near: Infinity,
        strokeScale: () => edge / styles.local.edge, overlaps: () => true });
    const paintedWidth = edge => {
        const calls = [];
        drawMapRoads({ line: (...args) => calls.push(args) }, area, projection(edge), [road], styles);
        return calls[0][4] - calls[calls.length - 1][4];
    };
    assert.equal(paintedWidth(.349), 0);
    assert.ok(paintedWidth(.351) > 0 && paintedWidth(.351) < .01);
    assert.ok(Math.abs(paintedWidth(.9) - 1.8) < 1e-8);
    const raster = style => {
        const canvas = new Canvas(100, 100);
        canvas.clear(day.terrain.urban);
        drawMapRoads(canvas, area, projection(.351), [road], { local: style });
        return canvas.d;
    };
    assert.deepEqual(raster(styles.local), raster({ ...styles.local, casing: undefined }),
        'antialiasing the outer stroke must not reveal a border on the threshold');
});

test('the main map keeps BMW trunk roads distinct from arterials and motorways at the same scale', t => {
    const attributes = [0x0080, 0x4080, 0x6080];
    const fields = [[0, 8], [1, 8], [1, 8], [attributes.length, 16]];
    for (const word of attributes)
        fields.push([0, 1], [1, 1], [word, 17], [2, 4], [0, 13], [0, 13], [4, 4], [11, 5], [0, 5]);
    const bits = fields.map(([value, n]) => value.toString(2).padStart(n, '0')).join('');
    const raw = Buffer.concat([Buffer.from([0x40, 0, 0, 0, 5]),
        Buffer.from(bits.padEnd(Math.ceil(bits.length / 8) * 8, '0').match(/.{8}/g).map(b => parseInt(b, 2)))]);
    const key = tileId(11, 0, 0);
    const input = decodeRoads(raw, key, undefined, true);
    assert.deepEqual(input.map(road => road.kind), ['highway', 'trunk', 'arterial']);
    assert.deepEqual(decodeRoads(raw, key).map(road => road.kind), ['highway', 'arterial', 'arterial']);

    const requests = [], child = new EventEmitter();
    child.send = request => requests.push(request);
    child.kill = () => {};
    const loader = createMapLoader({ start: () => child });
    t.after(() => loader.close());
    const ids = [key];
    loader.update(ids, 0, { viewRoads: true });
    child.emit('message', { seq: requests[0].seq, tiles: pack([[key, { roads: input, terrain: [] }]], ids), version: 'v' });
    const roads = loader.roads(ids), order = ['arterial', 'trunk', 'highway'];
    const area = { x: 0, y: 0, w: 1050, h: 500 }, zoom = 16;
    const projection = Object.assign({ overlaps: () => true }, cameraProjection({ ...input[0].points[0], zoom, viewport: area }));
    for (const profile of [day, night]) {
        const styles = roadStyles(zoom, profile), calls = [];
        assert.equal(drawMapRoads({ line: (...args) => calls.push(args) }, area, projection, roads, styles), true);
        assert.deepEqual(calls.map(call => call[5]), order.map(kind => styles[kind].casing).concat(order.map(kind => styles[kind].ink)));
        for (const level of [10, 12.7, 16, 18.5, 19.2]) {
            const { arterial, trunk, highway } = roadStyles(level, profile);
            assert.ok(arterial.width < trunk.width && trunk.width < highway.width);
        }
    }
});

test('BMW bridge and tunnel records preserve relative paint order through the central tile transport', t => {
    const fields = [[1, 8], [0x00a0, 17], [1, 8], [1, 8], [4, 16]];
    for (const attr of [null, 0x6180, 0x0090, 0x00b0]) {
        fields.push([0, 1], [attr === null ? 0 : 1, 1], [attr || 0, attr === null ? 8 : 17],
            [2, 4], [0, 13], [0, 13], [4, 4], [11, 5], [0, 5]);
    }
    const bits = fields.map(([value, n]) => value.toString(2).padStart(n, '0')).join('');
    const raw = Buffer.concat([Buffer.from([0x40, 0, 0, 0, 5]),
        Buffer.from(bits.padEnd(Math.ceil(bits.length / 8) * 8, '0').match(/.{8}/g).map(b => parseInt(b, 2)))]);
    const key = tileId(13, 0, 0);
    const input = decodeRoads(raw, key, undefined, true);
    assert.deepEqual(input.map(road => road.structure), ['tunnel', undefined, 'bridge', undefined]);
    assert.ok(decodeRoads(raw, key).every(road => road.structure === undefined));

    const requests = [], child = new EventEmitter();
    child.send = request => requests.push(request);
    child.kill = () => {};
    const loader = createMapLoader({ start: () => child });
    t.after(() => loader.close());
    loader.update([key], 0, { viewRoads: true });
    child.emit('message', { seq: requests[0].seq, tiles: pack([[key, { roads: input, terrain: [] }]], [key]), version: 'v' });
    const roads = loader.roads([key]);
    assert.deepEqual(roads.map(road => road.structure), ['tunnel', undefined, 'bridge', undefined]);
    assert.ok(!roads[0].nameKey && !roads[0].numberKey);

    const camera = { ...input[0].points[0], zoom: 14.8, bearing: 25 };
    const area = { x: 0, y: 0, w: 1050, h: 500 }, styles = roadStyles(camera.zoom, day);
    const projection = Object.assign({ overlaps: () => true }, cameraProjection({ ...camera, viewport: area }));
    const calls = [], cv = { line: (...args) => calls.push(args) };
    assert.equal(drawMapRoads(cv, area, projection, roads.slice(0, 3), styles), true);
    const highway = styles.highway, arterial = styles.arterial;
    assert.deepEqual(calls.map(call => call[5]), [
        highway.tunnel.casing, highway.tunnel.ink, arterial.casing, arterial.ink, highway.casing, highway.ink
    ]);
    assert.ok(calls[4][4] > calls[0][4]);
});

test('BMW tunnel joins keep a uniform fill across bends and adjacent fragments', () => {
    const { Canvas, rgba } = require('../../native/javi-carlab/vendor/kit_canvas');
    const copy = ([x, y], target) => { target[0] = x; target[1] = y; return target; };
    const area = { x: 0, y: 0, w: 140, h: 120 };
    const projection = { groundInto: (point, target) => copy(point.mercator, target),
        displayInto: copy, near: Infinity, strokeScale: () => 1, overlaps: () => true };
    const road = (points, structure) => ({ kind: 'highway', structure, points: points.map(mercator => ({ mercator })) });
    const roads = [road([[15, 55], [43, 55], [68, 61]], 'tunnel'), road([[68, 61], [120, 61]], 'tunnel'),
        road([[95, 14], [95, 100]])];
    for (const profile of [day, night]) {
        const styles = roadStyles(17.5, profile), canvas = new Canvas(area.w, area.h);
        canvas.clear(profile.terrain.land);
        drawMapRoads(canvas, area, projection, roads, styles);
        const pixel = (x, y) => Array.from(canvas.d.subarray((y * canvas.w + x) * 4, (y * canvas.w + x) * 4 + 4));
        const fill = pixel(30, 55);
        assert.deepEqual(pixel(43, 55), fill, 'a vertex cannot add opacity');
        assert.deepEqual(pixel(68, 61), fill, 'joining two fragments cannot add opacity');
        assert.deepEqual(pixel(95, 61), rgba(styles.highway.ink), 'the road above remains in front');
        assert.notDeepEqual(fill, rgba(styles.highway.ink), 'the tunnel remains distinct from the road above it');
    }
});

test('only BMW one-way streets draw a correctly oriented arrow at close map scales', t => {
    const { roadDirectionStyle } = require('../../native/javi-carlab/map-style');
    const words = [0xa000, 0xa080, 0xa100, 0xa180];
    const fields = [[1, 8], [words[1], 17], [1, 8], [1, 8], [words.length, 16]];
    words.forEach((value, i) => fields.push([0, 1], [i === 1 ? 0 : 1, 1], i === 1 ? [0, 8] : [value, 17],
        [2, 4], [0, 13], [32 * i, 13], [5, 4], [30, 6], [0, 6]));
    const bits = fields.map(([value, n]) => value.toString(2).padStart(n, '0')).join('');
    const raw = Buffer.concat([Buffer.from([0x40, 0, 0, 0, 5]),
        Buffer.from(bits.padEnd(Math.ceil(bits.length / 8) * 8, '0').match(/.{8}/g).map(b => parseInt(b, 2)))]);
    const key = tileId(13, 0, 0);
    const input = decodeRoads(raw, key, undefined, true);
    assert.deepEqual(input.map(road => road.oneWay), [undefined, -1, 1, undefined]);
    assert.ok(decodeRoads(raw, key).every(road => road.oneWay === undefined));

    const child = new EventEmitter(), requests = [], arrows = [];
    child.kill = () => {};
    child.send = request => requests.push(request);
    const loader = createMapLoader({ start: () => child });
    t.after(() => loader.close());
    loader.update([key], 0, { viewRoads: true });
    child.emit('message', { seq: requests[0].seq, tiles: pack([[key, { roads: input, terrain: [] }]], [key]), version: 'v' });
    const roads = loader.roads([key]);
    const viewport = { x: 0, y: 0, w: 1050, h: 500 }, center = input[2].points[0];
    const cv = { line() {}, polyline: points => arrows.push(points) };
    const paint = (zoom, bearing, palette) => {
        arrows.length = 0;
        const view = Object.assign({ overlaps: () => true }, cameraProjection({ ...center, zoom, bearing, viewport }));
        drawMapRoads(cv, viewport, view, roads, roadStyles(zoom, palette), undefined, roadDirectionStyle(zoom, palette));
        return arrows.map(([a, tip]) => Math.sign(tip[0] - a[0])).sort();
    };
    assert.deepEqual(paint(17.9, 0, day), []);
    assert.deepEqual(paint(19, 0, day), [-1, 1]);
    assert.deepEqual(paint(19, 180, night), [-1, 1]);
    assert.ok(arrows[0][1][0] > arrows[0][0][0], 'the first arrow rotates with its street');
});

test('bridge casing is filled at a unique connected endpoint and remains intact at separate crossings', () => {
    const make = (kind, points, extra) => Object.assign({ kind, points: points.map(mercator => ({ mercator })) }, extra);
    const bridge = make('highway', [[48, 62], [104, 62]], { structure: 'bridge', numberKey: 'member:9' });
    const surface = make('highway', [[16, 61], [48, 62]], { numberKey: 'member:9' });
    const crossing = make('local', [[76, 22], [76, 100]]);
    const ambiguous = make('highway', [[22, 57], [48, 62]], { numberKey: 'member:9' });
    const area = { x: 0, y: 0, w: 140, h: 120 }, styles = roadStyles(17.5, day);
    const copy = ([x, y], target) => { target[0] = x; target[1] = y; return target; };
    const projection = { groundInto: (point, target) => copy(point.mercator, target), displayInto: copy,
        screen: point => point.mercator, near: Infinity, strokeScale: () => 1, overlaps: () => true };
    const draw = roads => {
        const calls = [];
        drawMapRoads({ line: (...args) => calls.push(args) }, area, projection, roads, styles);
        return calls;
    };
    const base = draw([crossing, bridge]), joined = draw([crossing, bridge, surface]);
    assert.equal(base.length, 4, 'the crossing keeps both outlines and fills on individual passes');
    assert.equal(joined.length, 7);
    assert.deepEqual(joined.slice(-3, -1), base.slice(-2), 'the bridge stroke over the crossing is untouched');
    const [x, y, next, nextY, width, color] = joined[6];
    assert.equal(x, 48); assert.equal(y, 62);
    assert.ok(next > 45 && next < 47 && nextY < 62);
    assert.equal(width, styles.highway.width);
    assert.equal(color, styles.highway.ink);
    assert.equal(draw([crossing, bridge, { ...surface, numberKey: 'member:7' }]).length, 6);
    assert.equal(draw([crossing, bridge, surface, ambiguous]).length, 8);
    assert.equal(draw([crossing, bridge, make('highway', [[48, 28], [48, 62]])]).length, 6);
    const classChange = draw([crossing, { ...bridge, kind: 'trunk' }, { ...surface, kind: 'arterial' }]);
    assert.equal(classChange.length, 7);
    assert.deepEqual(classChange[6].slice(4), [styles.trunk.width, styles.trunk.ink]);

    const collector = { ...surface, kind: 'collector' };
    const narrower = draw([crossing, bridge, collector]);
    assert.equal(narrower.length, 7, 'the same BMW reference links the bridge to a different road class');
    assert.deepEqual(narrower[6].slice(4), [styles.collector.width, styles.highway.ink]);
    assert.equal(draw([crossing, bridge, { ...collector, numberKey: undefined }]).length, 6);
    assert.equal(draw([crossing, bridge, collector, ambiguous]).length, 8, 'two continuations remain ambiguous');
});

test('marks only verified tunnel mouths and keeps their side walls below the surface', () => {
    const make = (kind, points, extra) => Object.assign({ kind, points: points.map(mercator => ({ mercator })) }, extra);
    const tunnel = make('highway', [[48, 62], [104, 62]], { structure: 'tunnel', numberKey: 'member:9' });
    const surface = make('highway', [[16, 62], [48, 62]], { numberKey: 'member:9' });
    const crossing = make('local', [[76, 22], [76, 100]]);
    const seam = make('arterial', [[25, 61], [48, 62]], { structure: 'tunnel' });
    const area = { x: 0, y: 0, w: 140, h: 120 }, styles = roadStyles(17.5, day);
    const copy = ([x, y], target) => { target[0] = x; target[1] = y; return target; };
    const projection = { groundInto: (point, target) => copy(point.mercator, target), displayInto: copy,
        screen: point => point.mercator, near: Infinity, strokeScale: () => 1, overlaps: () => true };
    const draw = (roads, paint = styles) => {
        const calls = [];
        drawMapRoads({ line: (...args) => calls.push(args), quad: (points, color) => calls.push({ points, color }) },
            area, projection, roads, paint);
        return calls;
    };
    const roadOnly = draw([tunnel, crossing, { ...surface, numberKey: 'member:7' }]);
    const withMouth = draw([tunnel, crossing, surface]);
    assert.deepEqual(withMouth.slice(0, 2), roadOnly.slice(0, 2));
    const [upper, lower] = withMouth.slice(2, 4);
    assert.ok(upper[1] < 62 && upper[3] < 62 && lower[1] > 62 && lower[3] > 62);
    assert.ok(upper[0] >= 48 && upper[2] > upper[0] && upper[2] < 60);
    const rectangles = withMouth.filter(call => call.points);
    assert.equal(rectangles.length, 2, 'the silhouette is flat at the marked edge for casing and fill');
    assert.ok(rectangles.every(call => Math.max(...call.points.map(point => point[0])) === 48));
    assert.ok(withMouth.some(call => Array.isArray(call) && call[0] === 76 && call[2] === 76));
    assert.equal(draw([tunnel, surface, seam]).length, 6, 'a classified continuation underneath is a seam, not a mouth');
    assert.equal(draw([tunnel, { ...tunnel, points: tunnel.points.slice() }, surface]).length, 10,
        'duplicate tunnel geometry produces only one pair of marks');
    const narrow = roadStyles(11, day);
    assert.ok(!draw([tunnel, surface], narrow).some(call => Array.isArray(call) && call[4] <= 1.7));

    const recorder = new Recorder(area.w, area.h), expected = new Recorder(area.w, area.h);
    for (const style of [styles, narrow, styles]) {
        expected.reset();
        for (const call of draw([tunnel, surface], style)) {
            if (Array.isArray(call)) expected.line(...call);
            else expected.quad(call.points, call.color);
        }
        drawMapRoads(recorder.reset(), area, projection, [tunnel, surface], style);
        assert.deepEqual(recorder.words(), expected.words(), 'flat caps and strokes keep their order when the buffer is reused');
    }

    const { Canvas, rgba } = require('../../native/javi-carlab/vendor/kit_canvas');
    const colorBeyondMouth = road => {
        const canvas = new Canvas(area.w, area.h);
        canvas.clear(day.terrain.land);
        drawMapRoads(canvas, area, projection, [tunnel, road], styles);
        const start = (62 * canvas.w + 51) * 4;
        return Array.from(canvas.d.subarray(start, start + 4));
    };
    assert.deepEqual(colorBeyondMouth({ ...surface, numberKey: 'member:7' }), rgba(styles.highway.ink),
        'the round surface cap spills into the tunnel');
    assert.deepEqual(colorBeyondMouth(surface), rgba(styles.highway.tunnel.ink),
        'the verified mouth leaves the tunnel tone unchanged past the endpoint');
});

test('road projection reuses shared vertices and preserves both perspective and viewport clipping', () => {
    const area = { x: 0, y: 0, w: 1050, h: 500 };
    const projection = cameraProjection({ latitude: 0, longitude: 0, zoom: 16, perspective: true, viewport: area });
    const points = [[-20, 200], [-10, 260], [40, 260], [100, 240], [700, 300]].map(point => ({
        mercator: projection.toWorld(point).map(value => value / projection.scale)
    }));
    points.push({ mercator: [128, 128 + (projection.near + 4) / projection.scale] },
        { mercator: [128, 128 + (projection.near + 8) / projection.scale] });
    const grounds = points.map(projection.ground), calls = [], expected = [], style = { width: 3, edge: 0, ink: day.rail };
    assert.ok(grounds[5][1] > projection.near && grounds[4][1] <= projection.near);
    for (let i = 1; i < grounds.length; i++) {
        const segment = projection.segment(grounds[i - 1], grounds[i]);
        const clipped = segment && clipSegment(segment[0], segment[1], area);
        if (!clipped) continue;
        const [a, b] = clipped;
        expected.push([a[0], a[1], b[0], b[1], style.width * projection.strokeScale((a[1] + b[1]) / 2), style.ink]);
    }
    let projected = 0;
    const copy = Object.assign({ overlaps: () => true }, projection, { groundWorld(x, y, ground, target) {
        projected++;
        return projection.groundWorld(x, y, ground, target);
    } });
    assert.equal(drawMapRoads({ line: (...args) => calls.push(args) }, area, copy,
        [{ kind: 'local', points }], { local: style }), true);
    assert.equal(projected, points.length);
    assert.equal(calls.length, 4);
    for (let i = 0; i < calls.length; i++) {
        const [ax, ay, bx, by, width, ink] = calls[i];
        const [a, b] = clipSegment([ax, ay], [bx, by], area);
        const actual = [a[0], a[1], b[0], b[1], width];
        for (let j = 0; j < actual.length; j++) assert.ok(Math.abs(actual[j] - expected[i][j]) < 1e-8);
        assert.equal(ink, expected[i][5]);
    }
    assert.ok(calls[0][0] < area.x && calls[3][3] > area.h, 'the renderer clips the full edge of the road');
});

test('road recordings reuse fill storage without carrying strokes across frames or layers', () => {
    const area = { x: 0, y: 0, w: 1050, h: 500 };
    const camera = { latitude: 0, longitude: 0, zoom: 17.5, perspective: true, viewport: area };
    const projection = Object.assign({ overlaps: () => true }, cameraProjection(camera));
    const screenPoint = (x, y) => ({ mercator: projection.toWorld([x, y]).map(value => value / projection.scale) });
    const street = (kind, structure, length) => ({ kind, structure, points: Array.from({ length }, (_, i) =>
        screenPoint(80 + i * 2, 80 + i * .8)) });
    const roads = [street('highway', 'tunnel', 300), street('local', undefined, 310), street('arterial', 'bridge', 2)];
    const recorder = new Recorder(1050, 500);
    for (const [features, colors] of [[roads, day], [roads.slice(2), night], [roads.slice(0, 1), day]]) {
        const styles = roadStyles(camera.zoom, colors), expected = new Recorder(1050, 500);
        const direct = { line: (...args) => expected.line(...args), quad: (...args) => expected.quad(...args) };
        assert.ok(drawMapRoads(direct, area, projection, features, styles));
        assert.ok(drawMapRoads(recorder.reset(), area, projection, features, styles));
        assert.deepEqual(recorder.words(), expected.words());
    }
});

test('the fused ground projection preserves wrapping and leaves points behind the camera unpainted', () => {
    const camera = { latitude: 4, longitude: 179.99, zoom: 13.41, perspective: true, bearing: 0 };
    const view = cameraProjection(camera);
    const [cx, cy] = world(camera, camera.zoom), size = 256 * view.scale, y = cy / view.scale;
    const buffer = [0, 0], screen = [0, 0];
    for (const x of [-512, 0, .05, 127.8, 255.99, 256, 512, 768]) {
        const before = (x * view.scale - cx + size * 1.5) % size - size / 2;
        assert.deepEqual(view.groundWorld(x, y, buffer, screen), [before, y * view.scale - cy]);
        assert.deepEqual(screen, view.display(buffer));
    }
    const last = screen.slice();
    view.groundWorld(255.99, y + (view.near + 1) / view.scale, buffer, screen);
    assert.ok(buffer[1] > view.near);
    assert.deepEqual(screen, last);
});

test('Railway geometry and minor access lines leave the ancestor street network visible', t => {
    const bits = [[0, 8], [1, 8], [5, 8], [1, 16], [0, 1], [2, 4], [0, 13], [0, 13],
        [3, 4], [5, 4], [0, 4]].map(([value, n]) => value.toString(2).padStart(n, '0')).join('');
    const payload = Buffer.from(bits.padEnd(Math.ceil(bits.length / 8) * 8, '0').match(/.{8}/g).map(b => parseInt(b, 2)));
    const raw = Buffer.concat([Buffer.from([0x40, 0, 0, 0, 5]), payload]);
    const parent = tileId(11, 0, 0), fine = tileId(13, 0, 0);
    const tracks = decodeRoads(raw, fine, undefined, true);
    assert.deepEqual(tracks.map(track => track.kind), ['rail']);
    assert.deepEqual(decodeRoads(raw, fine).map(track => track.kind), ['road']);

    const request = [], child = new EventEmitter();
    child.send = value => request.push(value);
    child.kill = () => {};
    const loader = createMapLoader({ start: () => child });
    t.after(() => loader.close());
    loader.update([fine], 0, { viewRoads: true });
    const roads = [{ kind: 'local', points: tracks[0].points }];
    const detail = tracks.concat({ kind: 'minorAccess', points: tracks[0].points });
    const response = pack([[fine, { roads: detail, terrain: [] }], [parent, { roads, terrain: [] }]], [fine]);
    child.emit('message', { seq: request[0].seq, tiles: response, version: 'v' });
    assert.deepEqual(loader.railways([fine]).map(line => line.kind), ['rail']);
    assert.deepEqual(loader.roads([fine]).map(line => line.kind), ['rail', 'minorAccess', 'local']);

    const calls = [], cv = { line: (...args) => calls.push(args) };
    const area = { x: 4, y: 0, w: 40, h: 20 }, projection = { screen: point => point, overlaps: () => true };
    const style = railwayStyle(17, day);
    assert.equal(railwayStyle(12, night), undefined);
    drawMapDashedLines(cv, area, projection, [{ points: [[0, 10], [13, 10], [33, 10]] }], style);
    assert.deepEqual(calls.map(call => [call[0], call[2], call[5]]),
        [[4, 8, day.rail], [12, 13, day.rail], [13, 20, day.rail], [24, 32, day.rail]]);
    assert.equal(drawMapRoads(cv, area, projection, [{ kind: 'rail', points: [[0, 10], [33, 10]] }], roadStyles(17, day)), false);
    assert.equal(calls.length, 4);
});

test('dashed map lines project shared vertices once and preserve phase across clipping and the antimeridian', () => {
    const area = { x: 0, y: 0, w: 420, h: 270 };
    const camera = { latitude: 0, longitude: 179.999, zoom: 14.5, perspective: true, pitch: 63, viewport: area };
    const projection = cameraProjection(camera), center = world(camera, camera.zoom);
    const point = ([dx, dy]) => {
        const geoPoint = geo(center[0] + dx, center[1] + dy, camera.zoom);
        if (geoPoint.longitude > 180) geoPoint.longitude -= 360;
        return geoPoint;
    };
    const track = { points: [[-920, -440], [-610, -370], [-155, -410], [20, -365],
        [50, projection.near + 200], [90, projection.near + 140], [120, -450], [320, -405]].map(point) };
    assert.ok(track.points.some(p => p.longitude < 0));
    let vertices = 0, nearClips = 0;
    const fast = { ...projection, overlaps: () => true,
        groundInto(point, ground, screen) { vertices++; return projection.groundInto(point, ground, screen); },
        segment(a, b) { nearClips++; return projection.segment(a, b); } };
    const reference = { ground: projection.ground, segment: projection.segment, overlaps: () => true,
        strokeScale: projection.strokeScale };
    const first = new Recorder(420, 270), second = new Recorder(420, 270), style = ferryStyle(14.5, day);
    assert.equal(drawMapDashedLines(first, area, fast, [track], style), true);
    assert.equal(drawMapDashedLines(second, area, reference, [track], style), true);
    assert.equal(vertices, track.points.length);
    assert.equal(nearClips, 3);
    assert.deepEqual(first.words(), second.words());
});

test('BMW ferries retain their geometry and names independently of the terrestrial road network', t => {
    const fields = [[1, 8], [0x41c0, 17], [1, 8], [1, 8], [3, 16]];
    for (const attr of [null, 0x61c0, 0x6180]) {
        fields.push([0, 1], [attr === null ? 0 : 1, 1], [attr || 0, attr === null ? 8 : 17],
            [2, 4], [0, 13], [0, 13], [4, 4], [11, 5], [0, 5]);
    }
    const bits = fields.map(([value, n]) => value.toString(2).padStart(n, '0')).join('');
    const raw = Buffer.concat([Buffer.from([0x40, 0, 0, 0, 5]),
        Buffer.from(bits.padEnd(Math.ceil(bits.length / 8) * 8, '0').match(/.{8}/g).map(b => parseInt(b, 2)))]);
    const parent = tileId(11, 0, 0), fine = tileId(13, 0, 0);
    const [palette, inline, street] = decodeRoads(raw, fine, undefined, true);
    assert.deepEqual([palette.kind, inline.kind], ['ferry', 'ferry']);
    assert.notEqual(street.kind, 'ferry');
    assert.ok(decodeRoads(raw, fine).every(line => line.kind !== 'ferry'));
    assert.deepEqual(packRouting([], new Map([[fine, [inline]]]), [fine]).records, []);

    const requests = [], child = new EventEmitter();
    child.send = value => requests.push(value);
    child.kill = () => {};
    const loader = createMapLoader({ start: () => child });
    t.after(() => loader.close());
    const crossing = { ...inline, nameKey: 'member.NDS:74' };
    const detailStreet = { ...street, points: inline.points };
    const ids = [fine];
    const tiles = pack([
        [fine, { roads: [detailStreet], terrain: [] }], [parent, { roads: [crossing, street], terrain: [] }]
    ], ids);
    assert.deepEqual(nearbyRoadNames(tiles, [0, 0], true), [crossing.nameKey]);
    loader.update(ids, 0, { viewRoads: true, names: true, roadNameCentre: [0, 0], roadNumbersOnly: true });
    child.emit('message', { seq: requests[0].seq, tiles, version: 'v' });
    child.emit('message', { seq: requests[0].seq, mapNames: [], roadNames: [[crossing.nameKey, 'Dénia-Eivissa']], version: 'v' });
    assert.equal(loader.ferries(ids).length, 1);
    assert.ok(loader.roads(ids).every(road => road.kind !== 'ferry'));
    assert.deepEqual(loader.namedRoads(ids).map(({ kind, text, shield }) => [kind, text, shield]),
        [['ferry', 'Dénia-Eivissa', undefined]]);

    const calls = [], cv = { line: (...args) => calls.push(args) };
    const area = { x: 4, y: 0, w: 40, h: 20 }, projection = { screen: point => point, overlaps: () => true };
    const points = [[0, 10], [10, 10], [32, 10]];
    const style = ferryStyle(11, day);
    assert.equal(drawMapRoads(cv, area, projection, [{ kind: 'ferry', points }], roadStyles(17, day)), false);
    assert.equal(drawMapDashedLines(cv, area, projection, [{ points }], style), true);
    assert.deepEqual(calls.map(call => [call[0], call[2]]), [[4, 6], [14, 20], [28, 32]]);
});

test('A complete BMW ferry-only tile supplies a sea background without filling absent or mixed tiles', () => {
    function tile(attributes) {
        const fields = [[0, 8], [1, 8], [1, 8], [attributes.length, 16]];
        for (const word of attributes)
            fields.push([0, 1], [1, 1], [word, 17], [2, 4], [0, 13], [0, 13], [4, 4], [11, 5], [0, 5]);
        const bits = fields.map(([value, n]) => value.toString(2).padStart(n, '0')).join('');
        const lines = Buffer.from(bits.padEnd(Math.ceil(bits.length / 8) * 8, '0').match(/.{8}/g).map(b => parseInt(b, 2)));
        const tail = 13 + lines.length;
        return Buffer.concat([Buffer.from([0x4a, 0, 0, 0, 13, 0, 0, 0, tail, 0, 0, 0, tail]), lines]);
    }
    for (const level of [9, 11]) {
        const id = tileId(level, 1, 1), sea = tile([0x61c0]), mixed = tile([0x61c0, 0x6180]);
        const read = blob => decodeTerrain(blob, id, true, true, decodeRoads(blob, id, undefined, true));
        assert.deepEqual(read(sea).map(mesh => [mesh.kind, mesh.points.length]), [['sea', 4]]);
        assert.deepEqual(read(mixed), []);
        assert.deepEqual(read(Buffer.alloc(0)), []);
        assert.deepEqual(decodeTerrain(sea, id, true), []);
    }
});

test('BMW watercourses inherit independently of the street network and draw only in their own layer', t => {
    const fields = [[0, 8], [1, 8], [16, 8], [1, 16], [0, 1], [2, 4], [0, 13], [0, 13],
        [3, 4], [5, 4], [3, 4]];
    const bits = fields.map(([value, n]) => value.toString(2).padStart(n, '0')).join('');
    const payload = Buffer.from(bits.padEnd(Math.ceil(bits.length / 8) * 8, '0').match(/.{8}/g).map(b => parseInt(b, 2)));
    const raw = Buffer.concat([Buffer.from([0x40, 0, 0, 0, 5]), payload]);
    const parent = tileId(11, 0, 0), fine = tileId(13, 0, 0);
    const streams = decodeRoads(raw, fine, undefined, true);
    assert.deepEqual(streams.map(line => line.kind), ['watercourse']);
    assert.deepEqual(decodeRoads(raw, fine).map(line => line.kind), ['road']);

    const requests = [], child = new EventEmitter();
    child.send = value => requests.push(value);
    child.kill = () => {};
    const loader = createMapLoader({ start: () => child });
    t.after(() => loader.close());
    loader.update([fine], 0, { viewRoads: true });
    const streets = [{ kind: 'local', points: streams[0].points }];
    child.emit('message', { seq: requests[0].seq, tiles: pack([
        [fine, { roads: streams, terrain: [] }], [parent, { roads: streets, terrain: [] }]
    ], [fine]), version: 'v' });
    assert.deepEqual(loader.watercourses([fine]).map(line => line.kind), ['watercourse']);
    assert.deepEqual(loader.roads([fine]).map(line => line.kind), ['watercourse', 'local']);
    assert.equal(watercourseStyle(11.6, day), undefined);
    assert.ok(watercourseStyle(16, day).width > watercourseStyle(13, day).width);
    const calls = [], cv = { line: (...args) => calls.push(args) };
    const area = { x: 0, y: 0, w: 1050, h: 500 };
    const camera = { ...streams[0].points[0], zoom: 16, perspective: false, viewport: area };
    const projection = Object.assign({ overlaps: () => true }, cameraProjection(camera));
    const style = watercourseStyle(16, night), lines = loader.watercourses([fine]);
    assert.equal(drawMapRoads(cv, area, projection, lines, roadStyles(16, night)), false);
    assert.equal(drawMapWatercourses(cv, area, projection, lines, style), true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0][5], night.terrain.water);
});

test('BMW water references follow the original line and reserve one label for coincident aliases', t => {
    function packedBits(fields) {
        const bits = fields.map(([value, n]) => value.toString(2).padStart(n, '0')).join('');
        return Buffer.from(bits.padEnd(Math.ceil(bits.length / 8) * 8, '0').match(/.{8}/g).map(b => parseInt(b, 2)));
    }
    const shape = [[0, 1], [2, 4], [0, 13], [0, 13], [3, 4], [5, 4], [0, 4]];
    const trace = packedBits([[0, 8], [2, 8], [2, 8], [1, 16], ...shape, [16, 8], [1, 16], ...shape]);
    const ranges = Buffer.from([0, 1, 0, 9, 0, 10]);
    const offset = 13 + trace.length + ranges.length;
    const header = Buffer.alloc(13);
    header[0] = 0x4a;
    header.writeUInt32BE(13, 1);
    header.writeUInt32BE(13 + trace.length, 5);
    header.writeUInt32BE(offset, 9);
    const attributes = packedBits([[1, 8], [1, 8], [0x96, 16], [8, 4], [offset + 9, 32]]);
    const blob = Buffer.concat([header, trace, ranges, attributes, Buffer.from([0, 64, 0, 10, 0, 0, 0, 64])]);
    const tile = tileId(13, 0, 0);
    const lines = decodeRoads(blob, tile, undefined, true);
    assert.deepEqual(lines.map(line => line.kind), ['watercourse'], 'unclassified geometry must not become a street');
    const [decoded] = lines;
    assert.equal(decoded.nameId, 64);
    const legacy = decodeRoads(blob, tile);
    assert.deepEqual(legacy.map(line => line.kind), ['road', 'road']);
    assert.equal(legacy[1].nameId, undefined);

    const child = new EventEmitter();
    child.kill = () => {};
    let request;
    child.send = value => { request = value; };
    const loader = createMapLoader({ start: () => child });
    t.after(() => loader.close());
    const points = [{ latitude: 0, longitude: -.003 }, { latitude: 0, longitude: .003 }];
    const river = { ...decoded, points, nameKey: 'member:64' };
    const alias = { ...river, points: points.slice().reverse(), nameKey: 'member:65' };
    loader.update([tile], 0, { viewRoads: true, names: true });
    child.emit('message', { seq: request.seq, tiles: pack([[tile, { roads: [alias, river], terrain: [] }]], [tile]), version: 'v' });
    child.emit('message', { seq: request.seq, mapNames: [], waterNames: [['member:64', 'Río de prueba'], ['member:65', 'Riu de prova']], version: 'v' });
    const names = loader.namedRoads([tile]);
    assert.deepEqual(names.map(feature => [feature.kind, feature.id, feature.text]), [['watercourse', 'member:64', 'Río de prueba']]);
    assert.deepEqual(names[0].points, loader.watercourses([tile])[1].points);
    const area = { x: 0, y: 0, w: 1050, h: 500 };
    const projection = cameraProjection({ latitude: 0, longitude: 0, zoom: 16, perspective: false, viewport: area });
    const cv = new Recorder(1050, 500), drawn = [], engine = createMapLabels();
    t.after(() => engine.clear());
    cv.text = (text, x, y, size, color) => { if (color === night.label.water) drawn.push({ text, y }); };
    engine.draw(cv, [], [], area, projection, 12.2, true, [], [], names);
    assert.deepEqual(drawn, []);
    engine.draw(cv, [], [], area, projection, 16, true, [], [], names);
    const [, midY] = projection.screen({ latitude: 0, longitude: 0 });
    assert.deepEqual(drawn.map(label => label.text), ['Río de prueba']);
    assert.ok(drawn[0].y < midY);
    drawn.length = 0;
    engine.clear();
    engine.draw(cv, [], [], area, projection, 16, true, [{ x: 0, y: midY - 45, w: area.w, h: 36 }], [], names);
    assert.deepEqual(drawn.map(label => label.text), ['Río de prueba']);
    assert.ok(drawn[0].y > midY);

    const original = { nameKey: 'member:65', name: 'Riu de prova', latitude: .0018, longitude: 0 };
    const unrelated = { nameKey: 'other:65', name: 'Otro río', latitude: -.0018, longitude: 0 };
    const previousWindow = request;
    loader.update([tile], 1000, { viewRoads: true, names: true, roadNameCentre: [1800, 0] });
    assert.notEqual(request.seq, previousWindow.seq);
    child.emit('message', { seq: request.seq, tiles: [[tile, [], []]], version: 'v', incomplete: true });
    child.emit('message', { seq: request.seq, mapNames: [original, unrelated], waterNames: [],
        roadNames: Array.from({ length: 768 }, (_, i) => [`roads:${i}`, `Calle ${i}`]), version: 'v' });
    child.emit('message', { seq: previousWindow.seq, mapNames: [], waterNames: [['member:64', 'Nombre antiguo']], version: 'v' });
    assert.deepEqual(loader.mapNames(), [original, unrelated]);
    const retainedNames = loader.namedRoads([tile]);
    assert.deepEqual(retainedNames.map(line => line.text), ['Río de prueba']);
    cv.text = (text, x, y, size, color) => {
        if (color === night.label.water || color === night.label.ink) drawn.push({ text, y });
    };
    drawn.length = 0;
    engine.clear();
    engine.draw(cv, loader.mapNames(), [], area, projection, 16, true, [], [], retainedNames);
    assert.deepEqual(drawn.map(label => label.text).sort(), ['Otro río', 'Río de prueba']);
    drawn.length = 0;
    engine.draw(cv, loader.mapNames(), [], area, projection, 16, true,
        [{ x: 0, y: midY - 38, w: area.w, h: 76 }], [], retainedNames);
    assert.deepEqual(drawn.map(label => label.text).sort(), ['Otro río', 'Riu de prova']);
});

test('the regional view draws a coarse BMW road once and falls back where coverage is absent', t => {
    const child = new EventEmitter(), requests = [], calls = [];
    child.kill = () => {};
    child.send = request => requests.push(request);
    const loader = createMapLoader({ start: () => child });
    t.after(() => loader.close());
    const west = tileId(9, -1, 0), east = tileId(9, 0, 0);
    const westDetail = tileId(11, -1, 0), eastDetail = tileId(11, 0, 0);
    const keys = [west, east, westDetail, eastDetail], options = { viewRoads: true };
    const roads = [
        [west, [['trunk', 3000, -18000, 3000, -2000]], []],
        [westDetail, [['arterial', 3000, -18000, 3000, -2000]], []],
        [eastDetail, [['highway', 4000, 2000, 4000, 18000]], []]
    ];
    loader.update(keys, 0, options);
    child.emit('message', { seq: requests[0].seq, tiles: roads, version: 'v' });
    const line = { kind: 'trunk', points: [{ latitude: .003, longitude: -.018 }, { latitude: .003, longitude: -.002 }] };
    const source = [[west, { roads: [line, { ...line, kind: 'canalLine' }], terrain: [] }]];
    assert.deepEqual(pack(source, [westDetail])[0][1].map(road => road[0]), ['canalLine']);
    assert.equal(pack(source, [westDetail])[0][3], true, 'the detailed viewport sends only part of its regional parent');
    assert.deepEqual(pack(source, keys)[0][1].map(road => road[0]), ['trunk', 'canalLine']);
    assert.deepEqual(regionalFallback(keys, { tiles: source }), [westDetail, eastDetail], 'undetermined land needs detail');
    const regionalLand = { tiles: [[west, { roads: [line], terrain: [{ kind: 'land' }] }]] };
    assert.deepEqual(regionalFallback(keys, regionalLand), [eastDetail]);
    assert.deepEqual(regionalFallback(keys, { ...regionalLand, incomplete: true }), [westDetail, eastDetail]);
    // Both regions have drawable fragments, but only the western member was read in full.
    const partial = { tiles: regionalLand.tiles.concat([[east, { roads: [], terrain: [{ kind: 'sea' }] }]]),
        incomplete: true, incompleteTiles: [east] };
    for (const floor of [7, 9]) {
        const regionalKeys = floor === 9 ? keys : [west, east].map(id => tileParents(id, floor).pop()).concat(west, east);
        const snapshot = { ...partial, tiles: partial.tiles.map(([id, tile]) => [tileParents(id, floor).pop(), tile]),
            incompleteTiles: [tileParents(east, floor).pop()] };
        assert.deepEqual(regionalFallback(regionalKeys, snapshot, floor), regionalKeys.slice(-1),
            'a missing member only triggers the fallback in its own region');
    }
    assert.deepEqual(packRouting(source, new Map([[westDetail, [{ ...line, kind: 'local' }]]]), [westDetail]).records.map(road => road[0]), ['local']);
    const kind = ids => loader.roads(ids).map(road => road.kind).sort();
    assert.deepEqual(kind(keys), ['highway', 'trunk']);
    assert.deepEqual(kind([westDetail, eastDetail]), ['arterial', 'highway']);
    const area = { x: 0, y: 0, w: 1050, h: 500 }, zoom = 11.15;
    const projection = Object.assign({ overlaps: () => true },
        cameraProjection({ latitude: 0, longitude: 0, zoom, viewport: area }));
    const styles = roadStyles(zoom, day);
    drawMapRoads({ line: (...args) => calls.push(args) }, area, projection, loader.roads(keys), styles);
    assert.ok(calls.some(args => args[5] === styles.trunk.ink));
    assert.ok(calls.every(args => args[5] !== styles.arterial.ink));
});

test('a complete detailed BMW loop replaces its matching base ring and preserves the approach', t => {
    const parent = tileId(11, 0, 0), fine = tileId(13, 0, 0);
    const line = (vertices, other) => ({ kind: 'local', ...other,
        points: vertices.map(([x, y]) => ({ longitude: (3000 + x) / 1e6, latitude: (3000 + y) / 1e6 })) });
    const west = [-140, 0], north = [0, 140], east = [140, 0], south = [0, -140];
    const base = [
        line([west, north, east]), line([west, south, east]), line([east, [800, 0]])
    ];
    const route = (vertices, oneWay = 1) => line(vertices, { loopCandidate: true, oneWay });
    const detailed = [
        route([west, [-83, 85], north]), route([north, [82, 83], east]),
        route([south, [82, -83], east], -1), route([south, [-83, -85], west])
    ];
    const tiles = [[parent, { roads: base, terrain: [] }]];
    const packDetail = roads => packRouting(tiles, new Map([[fine, roads]]), [fine]);
    const expectedBase = pack(tiles, [fine])[0][1];
    const { records, replaced } = packDetail(detailed.concat(base[2]));
    assert.equal(records.length, detailed.length);
    assert.deepEqual(replaced, expectedBase.slice(0, 2));
    assert.deepEqual(packDetail(detailed.slice(1)).replaced, [], 'an open chain does not remove a base arc');
    assert.deepEqual(packDetail(detailed.concat(route([north, [0, 620]]))).replaced, [], 'a fork makes the direction ambiguous');
    assert.deepEqual(packDetail(detailed.map(road => ({ ...road, structure: 'bridge' }))).replaced, [],
        'elevated links do not replace the street below');

    const child = new EventEmitter(), requests = [], ids = [fine];
    child.kill = () => {};
    child.send = request => requests.push(request);
    const loader = createMapLoader({ start: () => child });
    t.after(() => loader.close());
    const refresh = (now, settings) => {
        loader.update(ids, now, { viewRoads: true, ...settings });
        child.emit('message', { seq: requests.at(-1).seq, tiles: [[parent, expectedBase, []]], version: 'v' });
    };
    const send = message => child.emit('message', { seq: requests.at(-1).seq, version: 'v', ...message });
    refresh(0, {});
    assert.equal(loader.roads(ids).length, 3);
    send({ routingRoads: records, routingReplaced: replaced, routingRevision: 1 });
    const complete = loader.roads(ids);
    assert.equal(complete.length, 5);
    assert.equal(complete[0].points.length, 2, 'the approach remains, including its endpoint at the ring');
    refresh(1000, { names: true });
    send({ routingRoads: records.slice(1), routingIncomplete: true, routingRevision: 2 });
    assert.equal(loader.roads(ids).length, complete.length, 'retain the confirmed ring during an incomplete refresh');
    refresh(6500, { names: true });
    send({ routingRoads: [], routingRevision: 3 });
    assert.equal(loader.roads(ids).length, 3, 'restore both base arcs when replacement is removed');
});

test('BMW regional canals keep their own geometry and never cover nearby roads', t => {
    const { canalStyle } = require('../../native/javi-carlab/map-style');
    const trace = [[0, 1], [2, 4], [0, 13], [0, 13], [4, 4], [11, 5], [0, 5]];
    const fields = [[0, 8], [2, 8], [1, 8], [1, 16], [0, 1], [1, 1], [0xa180, 17], ...trace.slice(1),
        [18, 8], [1, 16], ...trace];
    const bits = fields.map(([value, n]) => value.toString(2).padStart(n, '0')).join('');
    const raw = Buffer.concat([Buffer.from([0x40, 0, 0, 0, 5]),
        Buffer.from(bits.padEnd(Math.ceil(bits.length / 8) * 8, '0').match(/.{8}/g).map(b => parseInt(b, 2)))]);
    const regional = tileId(9, 0, 0), parent = tileId(11, 0, 0), fine = tileId(13, 0, 0);
    const overview = decodeRoads(raw, regional, undefined, true);
    assert.deepEqual(overview.map(road => road.kind), ['local', 'canalLine']);
    const [street, canal] = decodeRoads(raw, parent, undefined, true);
    assert.equal(street.kind, 'local');
    assert.equal(canal.kind, 'canalLine');
    assert.deepEqual(decodeRoads(raw, parent).map(road => road.kind), ['local', 'road']);
    assert.deepEqual(packRouting([[parent, { roads: [canal] }]], new Map([[parent, [street]]]), [parent]).records.map(line => line[0]), ['local']);

    const child = new EventEmitter(), requests = [], calls = [];
    child.kill = () => {};
    child.send = request => requests.push(request);
    const loader = createMapLoader({ start: () => child });
    t.after(() => loader.close());
    loader.update([fine], 0, { viewRoads: true });
    const river = { ...canal, kind: 'watercourse' };
    child.emit('message', { seq: requests[0].seq, tiles: pack([
        [fine, { roads: [river], terrain: [] }], [parent, { roads: [street], terrain: [] }],
        [regional, { roads: overview, terrain: [] }]
    ], [fine]), version: 'v' });
    assert.equal(loader.watercourses([fine]).length, 1);
    const canals = loader.canals([fine]);
    assert.equal(canals.length, 1);
    assert.ok(loader.roads([fine]).some(road => road.kind === 'local'));
    const area = { x: 0, y: 0, w: 1050, h: 500 }, zoom = 13;
    const projection = Object.assign({ overlaps: () => true }, cameraProjection({ ...overview[1].points[0], zoom, viewport: area }));
    const cv = { line: (...args) => calls.push(args) };
    assert.equal(drawMapRoads(cv, area, projection, canals, roadStyles(zoom, day)), false);
    assert.equal(drawMapWatercourses(cv, area, projection, canals, canalStyle(zoom, day), 'canalLine'), true);
    assert.equal(calls[0][5], canalStyle(zoom, day).ink);
});

test('street labels fade through a small zoom retreat and require the entry scale again after hiding', () => {
    const box = { x: 0, y: 0, w: 600, h: 400 };
    const projection = { ground: p => p, segment: (a, b) => [a, b] };
    const cv = new Recorder(600, 400), engine = createMapLabels();
    let opacity, drawn;
    cv.alpha = value => { opacity = value; return cv; };
    cv.text = (text,x,y,size,color) => { if (color === day.label.muted) drawn = opacity; };
    cv.textWidth = () => 96;
    const streets = [{ id: 'm:arterial', text: 'Avenida del ensayo', kind: 'arterial', points: [[90, 150], [400, 150]] }];
    const frame = zoom => {
        drawn = undefined;
        opacity = 1;
        engine.draw(cv, [], [], box, projection, zoom, false, [], [], streets);
        assert.equal(opacity, 1, 'subsequent panel drawing is opaque');
        return drawn;
    };
    assert.equal(frame(14.85), undefined);
    const entered = frame(14.92);
    const retained = frame(14.84);
    assert.ok(entered >= .5 && entered < 1);
    assert.ok(retained > 0 && retained < entered);
    assert.equal(frame(14.65), undefined);
    assert.equal(frame(14.85), undefined);
    assert.equal(frame(15.1), 1);
    engine.clear();
});

test('named surfaces use their BMW mesh and place the full label inside available space', () => {
    const { matchSurfaceNames, surfacePositions } = require('../../native/javi-carlab/navigation-surface-labels');
    const box = { x: 0, y: 0, w: 360, h: 250 };
    const camera = { latitude: 39.49, longitude: -.36, zoom: 16.3, viewport: box };
    const projection = cameraProjection(camera);
    const ground = point => projection.toWorld(point).map(value => value / projection.scale);
    const vertex = point => ({ mercator: ground(point) });
    const park = { kind: 'park', points: [[40, 35], [103, 35], [40, 103], [103, 103], [40, 225], [103, 225]].map(vertex) };
    const nextTile = { kind: 'park', points: [[103, 35], [270, 35], [103, 103], [270, 103]].map(vertex) };
    const named = (name, p) => ({ name, ...geo(...ground(p), 0) });
    const features = [named('Parque del ensayo', [78, 159]), named('Jardín al otro lado', [196, 159]),
        named('Parque Industrial de prueba', [78, 159])];
    const prepared = matchSurfaceNames(features, [{ level: 13, terrain: [park, nextTile] }]);
    assert.ok(prepared[0].surface);
    assert.equal(prepared[1], features[1], 'a name outside the green area remains a point label');
    assert.equal(prepared[2], features[2], 'an industrial name cannot be inferred to name a garden');
    const positions = [...surfacePositions(prepared[0].surface, projection.screen(features[0]), projection, box, 104, 22)];
    assert.ok(positions.length > 1);
    assert.ok(positions.every(([x,y]) => x >= 92 && x <= 218 && y >= 46 && y <= 92));
    const engine = createMapLabels(), cv = new Recorder(360, 250), drawn = [];
    cv.text = (text,x,y,size,color) => { if (text === features[0].name && color !== day.label.halo) drawn.push([x, y]); };
    cv.textWidth = () => 90;
    engine.draw(cv, prepared.slice(0, 1), [], box, projection, camera.zoom, false, [{ x: 40, y: 36, w: 74, h: 66 }]);
    assert.equal(drawn.length, 1, 'a covered interior position has an alternative');
    assert.ok(drawn[0][0] >= 166, 'the text box stays clear of the obstacle');
    engine.clear();
    drawn.length = 0;
    engine.draw(cv, prepared.slice(0, 1), [], box, projection, camera.zoom, false, [], [], [],
        { segments: [[[85, 25], [85, 125]]], padding: 5 });
    assert.equal(drawn.length, 1);
    assert.ok(drawn[0][0] > 142, 'the label avoids the visible route stroke');
    const water = { kind: 'coastalWater', points: [[40, 35], [270, 35], [40, 610], [270, 610]].map(vertex) };
    const [lagoon] = matchSurfaceNames([named('Mar del ensayo', [120, 500])], [{ level: 13, terrain: [water] }]);
    assert.ok(projection.screen(lagoon)[1] > box.h);
    assert.ok([...surfacePositions(lagoon.surface, projection.screen(lagoon), projection, box, 104, 22)]
        .some(([x, y]) => x >= 92 && x <= 218 && y >= 46 && y < box.h));
    engine.clear();
});

test('regional water and protected names use their BMW surfaces and a reservoir has one label', () => {
    const { matchSurfaceNames } = require('../../native/javi-carlab/navigation-surface-labels');
    const box = { x: 0, y: 0, w: 800, h: 250 };
    const camera = { latitude: 40.1, longitude: -.16, zoom: 13.2, viewport: box };
    const projection = cameraProjection(camera);
    const ground = point => projection.toWorld(point).map(value => value / projection.scale);
    const area = (kind, left, right) => ({ kind, points: [[left, 22], [right, 22], [left, 222], [right, 222]]
        .map(point => ({ mercator: ground(point) })) });
    const tiles = [{ level: 11, terrain: [
        area('water', 10, 290), area('protected', 310, 550), area('woodland', 565, 780)
    ] }];
    const named = (id, name, x) => ({ id, nameKey: 'NHE19:' + id, name, ...geo(...ground([x, 110]), 0) });
    const reservoir = named(101, 'Embalse de Maria Cristina', 100);
    const alias = named(102, 'embassament de Maria Cristina', 100);
    const otherReservoir = named(103, reservoir.name, 220);
    const wetland = named(104, 's’Albufera', 68);
    const dryName = named(105, "pantà d'Elx", 605);
    const range = named(106, 'Sierra de Irta', 428);
    const forest = named(107, 'Sierra de prueba', 652);
    const place = { ...named(108, range.name, 420), kind: 'settlement' };
    for (const pair of [[reservoir, alias], [alias, reservoir]]) {
        const prepared = matchSurfaceNames(pair.concat(otherReservoir, wetland, dryName, range, forest, place), tiles);
        assert.deepEqual(prepared.map(feature => feature.id), [101, 103, 104, 105, 106, 107, 108]);
        assert.equal(prepared[0].surface.kind, 'water');
        assert.equal(prepared[1].surface.kind, 'water', 'same title at a different anchor remains eligible');
        assert.equal(prepared[2].surface.kind, 'water');
        assert.equal(prepared[3], dryName);
        assert.equal(prepared[4].surface.kind, 'protected');
        assert.equal(prepared[5], forest, 'woodland cannot confer protected status on a generic name');
        assert.equal(prepared[6], place);
        const engine = createMapLabels(), cv = new Recorder(800, 250), drawn = new Map();
        cv.text = (text,x,y,size,color) => { if (color !== day.label.halo) drawn.set(text, x); };
        engine.draw(cv, [prepared[0], prepared[4]], [], box, projection, camera.zoom, false, []);
        assert.ok(drawn.get(reservoir.name) > 10 && drawn.get(reservoir.name) < 290);
        assert.ok(drawn.get(range.name) > 310 && drawn.get(range.name) < 550);
        engine.clear();
    }
});

test('BMW bays label verified coastal water without drifting to other parts of the sea', () => {
    const { matchSurfaceNames, surfacePositions } = require('../../native/javi-carlab/navigation-surface-labels');
    const box = { x: 0, y: 0, w: 800, h: 300 };
    const camera = { latitude: 39.9, longitude: 3.1, zoom: 12.85, viewport: box };
    const projection = cameraProjection(camera);
    const ground = point => projection.toWorld(point).map(value => value / projection.scale);
    const area = (kind, left, right) => ({ kind, points: [[left, 22], [right, 22], [left, 265], [right, 265]]
        .map(point => ({ mercator: ground(point) })) });
    const terrain = [area('coastalWater', 55, 390), area('sea', 400, 525), area('water', 600, 800)];
    const named = (name, x) => ({ name, ...geo(...ground([x, 165]), 0) });
    const bay = named('Badia de prova', 205);
    const gulf = named('Golfo de prueba', 275);
    const town = { ...named('Badia Gran', 234), kind: 'settlement' };
    const openSea = named('Bahía de prueba', 470);
    const lake = named('Golfo interior de prueba', 690);
    const club = named('Golf de prueba', 200);
    const features = [bay, gulf, town, openSea, lake, club];
    const prepared = matchSurfaceNames(features, [{ level: 13, terrain }]);
    assert.ok(prepared[0].surface && prepared[0].surface.coastal);
    assert.ok(prepared[1].surface && prepared[1].surface.coastal);
    assert.deepEqual(prepared.slice(2), features.slice(2));
    const anchor = projection.screen(bay);
    const positions = [...surfacePositions(prepared[0].surface, anchor, projection, box, 130, 25)];
    assert.ok(positions.length > 1);
    assert.ok(positions.every(([x, y]) => Math.hypot(x - anchor[0], y - anchor[1]) <= 70));
    assert.deepEqual([...surfacePositions(prepared[0].surface, undefined, projection, box, 130, 25)], []);
    const engine = createMapLabels(), cv = new Recorder(800, 300), drawn = new Map();
    cv.text = (text,x,y,size,color) => drawn.set(text, color);
    engine.draw(cv, prepared, [], box, projection, camera.zoom, false, []);
    assert.equal(drawn.get(bay.name), day.label.water);
    assert.equal(drawn.has(openSea.name), false);
    engine.clear();
});

test('industrial names enter at district scale only with their BMW industrial mesh', () => {
    const { matchSurfaceNames } = require('../../native/javi-carlab/navigation-surface-labels');
    const box = { x: 0, y: 0, w: 680, h: 240 };
    const camera = { latitude: 39.5, longitude: -.4, zoom: 14.1, viewport: box };
    const projection = cameraProjection(camera);
    const ground = point => projection.toWorld(point).map(value => value / projection.scale);
    const mesh = (kind, left, right) => ({ kind, points: [[left, 24], [right, 24], [left, 200], [right, 200]]
        .map(point => ({ mercator: ground(point) })) });
    const named = (name, x) => ({ name, ...geo(...ground([x, 108]), 0) });
    const zones = [named('P. I. Fase Norte', 100), named('Polígon Industrial de prova', 440),
        named('Parque Empresarial sin recinto', 595), named('Parque de prueba', 615)];
    const features = matchSurfaceNames(zones, [{ level: 11, terrain: [
        mesh('industrialCommercial', 20, 240), mesh('industrialCommercial', 325, 557), mesh('park', 568, 667)
    ] }]);
    assert.deepEqual(features.map(point => point.surface && point.surface.kind), ['industrial', 'industrial', undefined, 'green']);
    const cv = new Recorder(680, 240), engine = createMapLabels(), labels = new Map();
    cv.text = (text, x, y, size, color) => { if (color !== day.label.halo) labels.set(text, x); };
    engine.draw(cv, features, [], box, projection, camera.zoom, false, []);
    assert(labels.get(zones[0].name) > 20 && labels.get(zones[0].name) < 240);
    assert(labels.get(zones[1].name) > 325 && labels.get(zones[1].name) < 557);
    assert(!labels.has(zones[2].name));
    labels.clear();
    engine.draw(cv, features, [], box, projection, camera.zoom, false, [{ x: 65, y: 80, w: 70, h: 60 }]);
    assert(!labels.has(zones[0].name), 'the native industrial anchor does not move onto an adjacent parcel');
    assert(labels.has(zones[1].name));
    engine.clear();
});

test('a sports pin shares its label only with the same BMW recreational component', () => {
    const { matchSurfaceNames } = require('../../native/javi-carlab/navigation-surface-labels');
    const { distance } = require('../../native/javi-carlab/navigation-model');
    const box = { x: 0, y: 0, w: 800, h: 420 };
    const camera = { latitude: 39.49, longitude: -.36, zoom: 18.4, viewport: box };
    const projection = cameraProjection(camera);
    const ground = point => projection.toWorld(point).map(value => value / projection.scale);
    const coordinates = (x, y) => geo(...ground([x, y]), 0);
    const strip = (left, right, kind = 'recreation') => ({ kind, points: [[left, 90], [right, 90], [left, 315], [right, 315]]
        .map(point => ({ mercator: ground(point) })) });
    const title = 'Estadi de prova';
    const name = { name: title, ...coordinates(300, 180) };
    const tile = { level: 13, terrain: [strip(100, 400), strip(400, 535), strip(546, 716)] };
    const [feature] = matchSurfaceNames([name], [tile]);
    assert.equal(feature.sportGround.length, 2);
    assert.equal(matchSurfaceNames([name], [{ level: 13, terrain: [strip(100, 535, 'park')] }])[0].sportGround, undefined);
    const cv = new Recorder(800, 420), labels = createMapLabels(), drawn = [];
    cv.text = (text, x, y, size, color) => { if (text === title && color !== day.label.halo) drawn.push([x, y, color]); };
    cv.textWidth = text => text.length * 7;
    const pin = (x, selectedPlace) => ({ x, y: 246, marker: { name: title, ...coordinates(x, 246),
        id: 'm:' + x, glyph: 'sport', kind: 'poi', ambient: true, category: 20050, priority: 55, selectedPlace } });
    const render = markers => {
        drawn.length = 0;
        labels.draw(cv, [feature], [], box, projection, camera.zoom, false, [], markers);
        return drawn.slice();
    };
    assert.equal(render([pin(505)]).length, 1, 'linked strips share their named marker');
    assert.equal(render([pin(505, true)])[0][2], day.label.ink, 'selection takes precedence over the surface label');
    const other = pin(574);
    assert.ok(distance(name, other.marker) < 120, 'distance alone would merge the separate ground');
    assert.equal(render([other]).length, 2);
    labels.clear();
});

test('a narrow BMW reservoir keeps its name close to a verified visible anchor', () => {
    const { matchSurfaceNames, surfacePositions } = require('../../native/javi-carlab/navigation-surface-labels');
    const box = { x: 0, y: 0, w: 360, h: 250 };
    const camera = { latitude: 40.1, longitude: -.16, zoom: 13.2, viewport: box };
    const projection = cameraProjection(camera);
    const ground = point => projection.toWorld(point).map(value => value / projection.scale);
    const points = [[165, 25], [194, 25], [165, 215], [194, 215]].map(point => ({ mercator: ground(point) }));
    const feature = { name: 'Embassament del Sitjar', ...geo(...ground([180, 110]), 0) };
    const [label] = matchSurfaceNames([feature], [{ level: 11, terrain: [{ kind: 'water', points }] }]);
    const anchor = projection.screen(feature);
    assert.ok(surfacePositions(label.surface, anchor, projection, box, 150, 25).next().done);
    const cv = new Recorder(360, 250), drawn = [], engine = createMapLabels();
    cv.text = (text,x,y,size,color) => { if (text === feature.name && color === day.label.water) drawn.push([x, y]); };
    engine.draw(cv, [label], [], box, projection, camera.zoom, false, []);
    assert.equal(drawn.length, 1);
    assert.ok(Math.hypot(drawn[0][0] - anchor[0], drawn[0][1] - anchor[1]) < 25);
    drawn.length = 0;
    engine.draw(cv, [label], [], box, projection, camera.zoom, false, [{ x: 100, y: 70, w: 160, h: 85 }]);
    assert.equal(drawn.length, 0, 'a label cannot leave the shoreline neighbourhood to get around an overlay');
    engine.clear();
});

test('a surface name uses the BMW ground that remains visible when its anchor and vertices cross the near plane', () => {
    const { matchSurfaceNames, surfacePositions } = require('../../native/javi-carlab/navigation-surface-labels');
    const { world } = require('../../native/javi-carlab/navigation-map');
    const box = { x: 0, y: 0, w: 360, h: 250 };
    const camera = { latitude: 39.49, longitude: -.36, zoom: 15.1, pitch: 66, perspective: true, viewport: box };
    const projection = cameraProjection(camera), centre = world(camera, camera.zoom);
    const vertex = (dx, dy) => ({ mercator: [(centre[0] + dx) / projection.scale, (centre[1] + dy) / projection.scale] });
    const tile = { level: 11, terrain: [{ kind: 'coastalWater', points: [vertex(-800, -500), vertex(800, -500),
        vertex(-950, projection.near + 200), vertex(950, projection.near + 200)] }] };
    const feature = { name: 'Mar del ensayo', ...geo(...vertex(0, projection.near + 60).mercator, 0) };
    const [estuary] = matchSurfaceNames([feature], [tile]);
    assert.ok(estuary.surface);
    assert.equal(projection.screen(estuary), null);
    assert.ok(tile.terrain[0].points.some(point => projection.screen(point) === null));
    assert.ok([...surfacePositions(estuary.surface, null, projection, box, 104, 22)].length > 0);
    const engine = createMapLabels(), cv = new Recorder(360, 250), drawn = [];
    cv.text = (text,x,y,size,color) => { if (text === feature.name && color !== day.label.halo) drawn.push([x, y]); };
    cv.textWidth = () => 90;
    engine.draw(cv, [estuary], [], box, projection, camera.zoom, false, []);
    assert.ok(drawn.length === 1 && drawn[0][0] >= 52 && drawn[0][0] <= 308 && drawn[0][1] > 15);
    engine.clear();
});

test('a partly visible park uses a verified interior instead of losing its label beyond the viewport', () => {
    const { matchSurfaceNames, surfacePositions } = require('../../native/javi-carlab/navigation-surface-labels');
    const box = { x: 0, y: 0, w: 400, h: 280 };
    const camera = { latitude: 39.49, longitude: -.36, zoom: 16.3, viewport: box };
    const projection = cameraProjection(camera), ground = p => projection.toWorld(p).map(value => value / projection.scale);
    const park = { kind: 'park', points: [[170, 45], [480, 45], [170, 560], [480, 560]].map(p => ({ mercator: ground(p) })) };
    const [feature] = matchSurfaceNames([{ name: 'Parc de prova', ...geo(...ground([330, 490]), 0) }],
        [{ level: 13, terrain: [park] }]);
    assert.ok(feature.surface && projection.screen(feature)[1] > 400);
    const positions = [...surfacePositions(feature.surface, projection.screen(feature), projection, box, 120, 26)];
    assert.ok(positions.length > 0);
    assert.ok(positions.every(([x, y]) => x >= 230 && x < 340 && y >= 58 && y < 267));
});

test('surface rows preserve flat boundaries and leave a gap between disconnected strips', () => {
    const { surfacePositions } = require('../../native/javi-carlab/navigation-surface-labels');
    const points = [[20, 80], [180, 80], [20, 120], [180, 120], null,
        [260, 120], [420, 120], [260, 80], [420, 80], null,
        [20, 100], [240, 100], [420, 100]].map(p => p && { mercator: p });
    const projection = { screen: point => point.mercator };
    const box = { x: 0, y: 0, w: 440, h: 220 };
    const positions = [...surfacePositions({ kind: 'water', points }, [220, 100], projection, box, 100, 40)];
    const left = ([x]) => x >= 70 && x <= 130, right = ([x]) => x >= 310 && x <= 370;
    assert.ok(positions.some(left));
    assert.ok(positions.some(right));
    assert.ok(positions.every(position => position[1] === 100 && (left(position) || right(position))));
});

test('a surface label clears a hole entirely between its candidate scan lines', () => {
    const { surfacePositions } = require('../../native/javi-carlab/navigation-surface-labels');
    const strip = (left, top, right, bottom) => [[left, top], [right, top], [left, bottom], [right, bottom]];
    const points = [strip(30, 60, 130, 160), strip(320, 60, 420, 160), strip(130, 60, 320, 83),
        strip(130, 93, 320, 160), strip(130, 93, 320, 160)]
        .reduce((all, strip) => all.concat([null], strip), []).map(p => p && { mercator: p });
    const projection = { screen: point => point.mercator };
    const box = { x: 0, y: 0, w: 440, h: 220 };
    const surface = { kind: 'water', points };
    const positions = [...surfacePositions(surface, [220, 100], projection, box, 150, 40)];
    assert.ok(positions.some(([, y]) => y >= 113));
    assert.ok(positions.every(([x, y]) => x + 75 <= 130 || x - 75 >= 320 || y + 20 <= 83 || y - 20 >= 93));

    const engine = createMapLabels(), cv = new Recorder(440, 220), drawn = [];
    const feature = { name: 'Lago de ensayo', latitude: 38, longitude: 0, mercator: [220, 100], surface };
    cv.textWidth = () => 136;
    cv.text = (text, x, y, size, color) => { if (text === feature.name && color !== day.label.halo) drawn.push(y); };
    engine.draw(cv, [feature], [], box, projection, 17, false, []);
    assert.ok(drawn.length === 1 && drawn[0] > 113);
    engine.clear();
});

test('labels avoid protected UI, keep alternate placements and use the short upright angle', () => {
    const renderer = new Recorder(600, 400), engine = createMapLabels();
    const seen = [];
    renderer.text = (text, x, y, size, color) => seen.push({ text, x, y, color });
    renderer.textWidth = text => text.length * 7;
    const projection = { screen: f => f.screen };
    const features = [
        { name: 'Lugar validado', latitude: 38, longitude: 0, screen: [200, 125] },
        { name: 'Lugar validado', latitude: 38, longitude: .02, screen: [286, 125] }
    ];
    const box = { x: 0, y: 0, w: 600, h: 400 };
    const obstacles = [{ x: 151, y: 113, w: 97, h: 21 }];
    engine.draw(renderer, features, [], box, projection, 17, false, obstacles);
    const ink = () => seen.filter(item => item.color === day.label.ink);
    assert.equal(ink().length, 1);
    const chosen = ink()[0];
    assert.ok(Math.abs(chosen.y - (125 + 15 * .29)) >= 20 || chosen.x > 265);
    seen.length = 0;
    engine.draw(renderer, features, [], box, projection, 17, false, []);
    assert.deepEqual(ink()[0], chosen, 'retain a valid alternate position');
    assert.ok(lineCandidates([400, 200], [50, 60], 90)
        .every(p => Math.abs(p[2]) < Math.PI / 2));
    assert.deepEqual(lineCandidates([10, 10], [40, 35], 90), []);
    assert.equal(crosses(rectangle(140, 80, 90, 10, .7), rectangle(140, 80, 90, 10, .8)), true);
    assert.equal(crosses(rectangle(140, 80, 90, 10, .7), rectangle(128, 99, 90, 10, .7)), false);
    engine.clear();
});

test('the baseline of a long road name follows the projected line through shallow bends', () => {
    const start = [40, 100];
    const end = degrees => {
        const angle = degrees * Math.PI / 180;
        return [start[0] + 450 * Math.cos(angle), start[1] + 450 * Math.sin(angle)];
    };
    for (const degrees of [6.8, -23.2, 65.2]) {
        const direction = degrees * Math.PI / 180;
        for (const width of [45, 122, 224]) {
            for (const [a, b] of [[start, end(degrees)], [end(degrees), start]]) {
                const [x, y, angle] = lineCandidates(a, b, width)[0];
                assert.ok(Math.abs(width / 2 * Math.sin(angle - direction)) <= 3,
                    'the end of the label stays within three pixels of its intended baseline');
                const offset = (x - start[0]) * Math.sin(direction) - (y - start[1]) * Math.cos(direction);
                assert.ok(Math.abs(offset - 13) < .001, 'the centre uses the road normal even when the asset angle is reused');
            }
        }
    }

    const width = 224;
    const angle = lineCandidates(start, end(4.49), width)[0][2];
    const retained = lineCandidates(start, end(4.51), width, undefined, undefined, undefined, angle)[0][2];
    assert.equal(retained, angle, 'a slight movement retains an asset whose angle is still legible');
    const changed = lineCandidates(start, end(7.5), width, undefined, undefined, undefined, angle)[0][2];
    assert.notEqual(changed, angle, 'a bigger turn draws the name at the new angle');
});

test('street labels keep their orientation and side while crossing the vertical', () => {
    const start = [140, 180], side = [1, 0], width = 122;
    for (const turn of [-1, 1]) {
        const [,, angle] = lineCandidates(start, [140 + turn, 405], width, undefined, side)[0];
        const [x,, retained] = lineCandidates(start, [140 - turn, 405], width, undefined, side, undefined, angle)[0];
        assert.equal(retained, angle, 'a movement across vertical does not flip the label');
        assert.ok(x > 140, 'the label stays on the same side of the street');

        const [,, changed] = lineCandidates(start, [140 - turn * 40, 405], width,
            undefined, side, undefined, angle)[0];
        assert.notEqual(changed, angle, 'the label rotates once its ends would drift too far from the street');
    }
});

test('current-road labels are confined to the BMW route before the next maneuver and release rotated images', () => {
    const at = { latitude: 37, longitude: -1 };
    const route = [at, { latitude: 37.0008, longitude: -.998 },
        { latitude: 37.002, longitude: -.996 }];
    const parts = currentRoadParts(route, at, 120, 'Calle del ensayo');
    assert.equal(parts.length, 1);
    assert.ok(parts[0].to.longitude > at.longitude && parts[0].to.longitude < route[1].longitude);
    assert.deepEqual(currentRoadParts(route, { latitude: 37.005, longitude: -1 }, 120, 'Calle del ensayo'), []);
    const engine = createMapLabels(), cv = new Recorder(600, 400);
    const start = imageById.size;
    engine.draw(cv, [], parts, { x: 0, y: 0, w: 600, h: 400 }, {
        ground: p => p, segment: () => [[80, 300], [425, 120]]
    }, 17, true, []);
    assert.equal(imageById.size, start + 1);
    assert.equal(cv.images.size, 1);
    const image = imageById.get([...cv.images][0]);
    const width = cv.textWidth(parts[0].text, 15);
    const [x, y, rotation] = lineCandidates([80, 300], [425, 120], width)[0];
    const untrimmed = rectangle(0, 0, Math.ceil((width + 6) * 2), 44, rotation);
    const priorBytes = (Math.ceil(untrimmed.ex * 2) + 2) * (Math.ceil(untrimmed.ey * 2) + 2) * 4;
    assert.ok(image.data.length < priorBytes, 'the renderer receives a smaller RGBA rectangle');
    const [offset] = cv.imageAt;
    assert.ok(Math.abs(cv.f[offset + 1] + image.anchorX - x) < .001);
    assert.ok(Math.abs(cv.f[offset + 2] + image.anchorY - y) < .001);
    engine.clear();
    assert.equal(imageById.size, start);
});

test('guidance labels distinguish dense detail from two different visits to the same position', () => {
    const at = { latitude: 37, longitude: -1 };
    const nearby = Array.from({ length: 60 }, (_, i) =>
        ({ ...at, longitude: at.longitude + i * .000011 }));
    const dense = nearby.concat({ ...at, longitude: -.998 });
    const text = 'Calle del ensayo', matched = currentRoadParts(dense, at, 90, text);
    assert.equal(matched.length, 1, 'nearby sections of the same leg are not competing matches');
    assert.ok(matched[0].points.length > 30, 'small surveyed edges retain the whole leg');
    assert.ok(matched[0].to.longitude > nearby[40].longitude);

    const outward = { ...at, latitude: at.latitude - .000016 };
    const back = { ...at, latitude: at.latitude + .000016 };
    const loop = [{ ...outward, longitude: -1.001 }, { ...outward, longitude: -.999 },
        { ...back, longitude: -.999 }, { ...back, longitude: -1.001 }];
    assert.deepEqual(currentRoadParts(loop, at, 90, text), [], 'two near passes separated by route distance are ambiguous');
    assert.ok(currentRoadParts(loop, outward, 90, text).length === 0, 'a similar nearby return still prevents a guess');
});

test('guidance names clear the painted route and retain the other side when a panel is removed', () => {
    const engine = createMapLabels(), cv = new Recorder(600, 400), box = { x: 0, y: 0, w: 600, h: 400 };
    const projection = { ground: p => p, segment: (a, b) => [a, b] };
    const points = [[80, 180], [520, 180]], text = 'Calle del ensayo';
    const roads = [{ id: 'guidance:' + text, text, points }];
    const route = { segments: Array.from({ length: 44 }, (_, i) => [[80 + i * 10, 180], [90 + i * 10, 180]]),
        padding: 8 };
    let label;
    cv.textWidth = () => 96;
    cv.text = (value, x, y, size, color) => {
        if (value === text && color === day.label.route) label = { x, y: y - size * .29 };
        return cv;
    };
    const draw = (obstacles, routePixels) => {
        label = undefined;
        engine.draw(cv.reset(), [], roads, box, projection, 18, false, obstacles, [], [], routePixels);
        return label;
    };
    const first = draw([], route);
    assert.ok(first.y < 160, 'the halo clears the route outline');
    const otherSide = draw([{ x: 0, y: 65, w: 600, h: 114 }], route);
    assert.ok(otherSide.y > 200, 'a label covered on one side tries the opposite side');
    assert.deepEqual(draw([], route), otherSide, 'a feasible placement stays in use');
    engine.clear();
    const split = { segments: [[[80, 180], [110, 180]], [[490, 180], [520, 180]]], padding: 8 };
    assert.equal(draw([], split).y, 167, 'collinear segments do not reserve the gap between them');
    engine.clear();
    assert.equal(draw([], undefined).y, 167, 'a missing route has no stroke to avoid');
    engine.clear();
});

test('a distant map label can keep its position beside a tapered route without crossing a wider section', () => {
    const cv = new Recorder(600, 400), engine = createMapLabels();
    const drawn = new Map(), box = { x: 0, y: 0, w: 600, h: 400 };
    const features = [
        { name: 'Enlace lejano', longitude: 0, latitude: 0, centre: [160, 163] },
        { name: 'Enlace cercano', longitude: .01, latitude: 0, centre: [440, 163] }
    ];
    cv.textWidth = () => 55;
    cv.text = (text, x, y, size, ink) => {
        if (ink === day.label.ink) drawn.set(text, [x, Math.round(y - size * .29)]);
    };
    engine.draw(cv, features, [], box, { screen: f => f.centre }, 17, false, [], [], [],
        { segments: [[[100, 180], [220, 180]], [[380, 180], [500, 180]]],
            padding: 6, segmentPadding: [3, 6] });
    assert.deepEqual(drawn.get('Enlace lejano'), [160, 163]);
    assert.deepEqual(drawn.get('Enlace cercano'), [440, 142]);
    engine.clear();
});

test('guidance labels stay off the chord of a densely sampled tight curve', () => {
    const engine = createMapLabels(), cv = new Recorder(600, 400), box = { x: 0, y: 0, w: 600, h: 400 };
    cv.textWidth = () => 44;
    const project = { ground: p => p, segment: (a, b) => [a, b] };
    const points = Array.from({ length: 60 }, (_, i) => {
        const angle = i * Math.PI / (2 * 59);
        return [220 + 45 * Math.cos(angle), 140 + 45 * Math.sin(angle)];
    });
    engine.draw(cv, [], [{ id: 'curve', text: 'Calle del giro', points }], box, project, 18, false, []);
    assert.equal(cv.words().length, 0, 'a label cannot bridge the inside of a turn');
    engine.clear();
});

test('next-maneuver labels use the named BMW street that matches the route after the turn', () => {
    const { instruction } = require('../../apps/javi_carlauncher/navegacion-indicaciones');
    const { distance } = require('../../native/javi-carlab/navigation-model');
    const { world } = require('../../native/javi-carlab/navigation-map');
    const at = { latitude: 37, longitude: -1 }, turn = { latitude: 37.001, longitude: -1 };
    const after = { latitude: turn.latitude, longitude: -.997 };
    const route = [at, turn, after];
    const nav = { currentRoad: 'Calle del ensayo', instruction: instruction({ maneuver: { intersection: {
        direction: 'RIGHT', formattedDistance: { rawDistance: distance(at, turn) },
        description: { elements: [{ text: 'Avenida del Árbol' }] }
    } } }) };
    const road = (start, end, text = ' avenida  del árbol ') => ({
        text, points: [start, end].map(point => ({ mercator: world(point, 0) }))
    });
    const good = road(turn, after);
    const crossing = road({ latitude: 37.0005, longitude: -.9997 }, { latitude: 37.0015, longitude: -.9997 });
    const parallel = road({ ...turn, latitude: 37.0013 }, { ...after, latitude: 37.0013 });
    const elsewhere = road({ ...turn, longitude: -.993 }, { ...after, longitude: -.99 });
    const engine = createMapLabels();
    const next = parts => parts.filter(part => part.next);
    assert.deepEqual(next(engine.guidance(route, at, nav, [crossing, parallel, elsewhere])), []);
    const parts = engine.guidance(route, at, nav, [crossing, good]);
    assert.equal(parts[0].text, nav.currentRoad);
    assert.equal(next(parts).length, 1);
    const [label] = next(parts);
    assert.equal(label.text, nav.instruction.road);
    assert.equal(label.from.latitude, turn.latitude);
    assert.ok(label.from.longitude > turn.longitude && label.to.longitude <= after.longitude);
    const detailed = [at, turn, ...Array.from({ length: 10 }, (_, i) =>
        ({ ...turn, longitude: turn.longitude + (i + 1) * .0002 })), after];
    const [connected] = next(engine.guidance(detailed, at, nav, [good]));
    assert.ok(connected.points.length > 3, 'short segments stay connected across the verified street');
    const cv = new Recorder(600, 400), recorded = [], text = cv.text.bind(cv);
    cv.text = (label, x, y, size, ink, options) => {
        recorded.push({ label, x, y, ink });
        return text(label, x, y, size, ink, options);
    };
    const screen = p => [80 + (p.longitude - at.longitude) * 145000, 330 - (p.latitude - at.latitude) * 135000];
    engine.draw(cv, [], [connected], { x: 0, y: 0, w: 600, h: 400 },
        { ground: p => p, segment: (a, b) => [screen(a), screen(b)] }, 18, false, []);
    assert.ok(recorded.some(item => item.label === nav.instruction.road && item.ink === day.label.route &&
        item.x > screen(turn)[0] && item.x < screen(connected.to)[0]));
    assert.deepEqual(next(engine.guidance(route, at, { ...nav, instruction: {
        ...nav.instruction, kind: 'destinationManeuver'
    } }, [good])), []);
    assert.deepEqual(engine.guidance(route, { ...at, latitude: 37.005 }, nav, [good]), []);
    engine.clear();
});

test('a sparse route still names the next BMW street across confirmed classification changes', () => {
    const { distance } = require('../../native/javi-carlab/navigation-model');
    const { world } = require('../../native/javi-carlab/navigation-map');
    const at = { latitude: 39.47, longitude: -.374 }, turn = { ...at, latitude: 39.471 };
    const after = { ...turn, longitude: -.372 }, seam = { ...turn, longitude: -.37325 };
    const road = (from, to, kind, id = 'member:123') => {
        const [a, b] = [from, to].map(p => world(p, 0));
        return { id, kind, points: [a, b].map(mercator => ({ mercator })), text: 'Calle del ensayo',
            bounds: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])] };
    };
    const first = road(turn, seam, 'service'), second = road(after, seam, 'local');
    const nav = { instruction: { road: first.text, metres: distance(at, turn), turnPoint: turn } };
    const engine = createMapLabels();
    const labels = (streets, points = [at, turn, after]) => engine.guidance(points, at, nav, streets);
    const [dense] = labels([first, second], [at, turn, seam, after]);
    const [sparse] = labels([first, second]);
    assert.ok(sparse && sparse.next && sparse.length >= 120);
    assert.deepEqual([sparse.from, sparse.to], [dense.from, dense.to]);
    assert.deepEqual([...sparse.nameIds], [first.id]);
    const spur = road(seam, { ...seam, latitude: 39.472 }, 'local');
    assert.deepEqual(labels([first, spur, second]), [sparse], 'a fork keeps the continuity on the route');
    assert.deepEqual(labels([first, { ...second, id: 'member:321' }]), [], 'same text alone does not join roads');
    assert.deepEqual(labels([first, { ...second, structure: 'bridge' }]), [], 'a bridge fragment does not join a surface fragment');
    assert.deepEqual(labels([first, road({ ...seam, longitude: -.37302 }, after, 'local')]), [],
        'the match does not span a gap between disconnected fragments');
    const distant = { ...seam, longitude: -.37302 }, loop = road(seam, distant, 'local');
    loop.points.splice(1, 0, ...[seam, distant].map(p => ({ mercator: world({ ...p, latitude: 39.472 }, 0) })));
    assert.deepEqual(labels([first, loop, road(distant, after, 'local')]), [], 'a detour is not a connection along the route');
    engine.clear();
});

test('a BMW junction anchors the next street label when two turns are close together', () => {
    const { instruction } = require('../../apps/javi_carlauncher/navegacion-indicaciones');
    const { distance } = require('../../native/javi-carlab/navigation-model');
    const { world } = require('../../native/javi-carlab/navigation-map');
    const at = { latitude: 37, longitude: -1 }, turn = { ...at, latitude: 37.001 };
    const after = { ...turn, longitude: -.99955 }, end = { ...after, latitude: 37.002 };
    const route = [at, turn, after, end], streets = [{
        text: 'Calle del ensayo', points: [turn, after].map(point => ({ mercator: world(point, 0) }))
    }];
    const engine = createMapLabels();
    const steer = (point, reported = distance(at, turn) + 32) => ({
        currentRoad: 'Avenida del cruce',
        instruction: instruction({ maneuver: { intersection: {
            direction: 'RIGHT', formattedDistance: { rawDistance: reported },
            description: { elements: [{ text: streets[0].text }] },
            roadlinks: point && { value: { turningPoint: { ...point, coordinatesValid: true } } }
        } } })
    });
    const labels = nav => engine.guidance(route, at, nav, streets);
    assert.ok(!labels(steer()).some(label => label.next), 'the distance window starts past the short street');
    const valid = steer(turn), anchored = labels(valid);
    const next = anchored.find(label => label.next);
    assert.ok(next, 'the junction restores the name of the short street');
    assert.ok(next.length >= 24 && next.from.latitude === turn.latitude && next.to.longitude <= after.longitude);
    assert.ok(anchored[0].to.latitude < turn.latitude, 'the current name stops before the verified junction');
    const compatible = distance(at, turn);
    assert.ok(labels(steer(undefined, compatible)).some(label => label.next), 'legacy reports still place the name');
    assert.ok(!labels(steer({ ...turn, longitude: -1.02 }, compatible)).some(label => label.next),
        'a point off the route cannot authorize a highlighted name');
    assert.ok(!labels(steer(end, compatible)).some(label => label.next), 'a later junction is rejected');
    assert.ok(!labels(steer(at, compatible)).some(label => label.next), 'an earlier junction is rejected');
    engine.clear();
});

test('BMW roundabout exit endpoints anchor the name beyond the far side of the ring', () => {
    const { instruction } = require('../../apps/javi_carlauncher/navegacion-indicaciones');
    const { world } = require('../../native/javi-carlab/navigation-map');
    const position = (x, y) => ({ longitude: x / 111320, latitude: y / 111320, coordinatesValid: true });
    const at = position(-70, -68), entry = position(-70, 0), exit = position(0, 70), finish = position(0, 172);
    const circle = Array.from({ length: 17 }, (_, i) => {
        const angle = Math.PI + 1.5 * Math.PI * i / 16;
        return position(70 * Math.cos(angle), 70 * Math.sin(angle));
    });
    const route = [at, entry, ...circle.slice(1, -1), exit, finish];
    const street = { text: 'Avenida del cruce', points: [exit, finish].map(point => ({ mercator: world(point, 0) })) };
    const turn = link => instruction({ maneuver: { roundabout: {
        exitNumber: 3, formattedDistance: { rawDistance: 68 }, description: { elements: [{ text: street.text }] },
        roadlinks: link && { value: { exitLink: link } }
    } } });
    const engine = createMapLabels();
    const guidance = link => engine.guidance(route, at, { currentRoad: 'Calle de llegada', instruction: turn(link) }, [street]);
    assert.ok(!guidance().some(part => part.next), 'the distance to the ring only reaches part of the circle');
    const link = { startPointCoordinate: finish, endPointCoordinate: exit };
    const [current, next] = guidance(link);
    assert.ok(next && next.next, 'the exit label uses the named street past the circle');
    assert.ok(current.to.latitude < entry.latitude && next.from.latitude > exit.latitude);
    assert.ok(guidance({ ...link, startPointCoordinate: position(50, 172) }).every(part => !part.next));
    assert.ok(guidance({ startPointCoordinate: at, endPointCoordinate: entry }).every(part => !part.next));
    engine.clear();
});

test('the motorway exit arrow follows the confirmed outgoing link on the current route', () => {
    const { instruction } = require('../../apps/javi_carlauncher/navegacion-indicaciones');
    const { createRouteLayer } = require('../../native/javi-carlab/navigation-route-layer');
    const point = (x, y) => ({ longitude: x / 111320, latitude: y / 111320, coordinatesValid: true });
    const at = point(0, 0), fork = point(0, 155), bend = point(46, 187), exit = point(112, 207);
    const route = [at, fork, bend, exit], straight = [at, fork, point(0, 330)];
    const linkDescriptor = { tileDescriptor: { tileId: 539535401 }, linkId: 188 };
    const link = { startPointCoordinate: exit, endPointCoordinate: fork, linkDescriptor };
    const branch = { branchType: 'HIGHWAY_OUT_RIGHT', formattedDistance: { rawDistance: 155 } };
    const turn = links => instruction({ maneuver: { branch: { ...branch, roadlinks: { value: links } } } });
    const actual = turn({ exitLink: link, turningPoint: fork });
    const view = { screen: p => [p.longitude * 111320, -p.latitude * 111320] };
    const layer = createRouteLayer();
    const draw = (points, maneuver, dark = false, zoom = 17) => {
        const lines = [];
        layer.drawExit({ line: (...args) => lines.push(args) }, points, at, maneuver, { zoom }, view, dark);
        return lines;
    };
    const lines = draw(route, actual);
    assert.equal(lines.length, 4);
    const [left, right] = lines.slice(2);
    assert.deepEqual(left.slice(2, 4), right.slice(2, 4));
    assert.ok(left[2] > Math.max(left[0], right[0]), 'the arrow points down the outgoing ramp');
    assert.ok(left[2] > 46 && left[2] < 112, 'the arrow stays past the fork');
    assert.ok(Math.abs((left[3] + 187) + (left[2] - 46) * 20 / 66) < .01, 'the arrow stays on the exported curve');
    assert.equal(left[5], '#ffffff');
    assert.equal(draw(route, actual, true)[2][5], '#10396b');
    const dense = [at];
    for (let i = 1; i < route.length; i++) {
        const from = route[i - 1], to = route[i];
        for (let sample = 1; sample <= 36; sample++) {
            const fraction = sample / 36;
            dense.push({ latitude: from.latitude + fraction * (to.latitude - from.latitude),
                longitude: from.longitude + fraction * (to.longitude - from.longitude) });
        }
    }
    const denseLines = draw(dense, actual);
    assert.equal(denseLines.length, 4, 'sampling the same exit in short pieces still shows the arrow');
    denseLines.forEach((line, i) => line.slice(0, 4).forEach((value, j) => {
        assert.ok(Math.abs(value - lines[i][j]) < .02, 'resampling does not move or rotate the exit arrow');
    }));
    assert.deepEqual(draw(straight, actual), [], 'replacing the route discards the previous match');
    assert.deepEqual(draw(route, turn({ entryLink: link })), [], 'an entry descriptor cannot mark an exit');
    assert.deepEqual(draw(route, turn({ exitLink: link, turningPoint: point(0, 210) })), [], 'a distant junction is rejected');
    assert.deepEqual(draw(route, { ...actual, metres: 60 }), [], 'a stale distance is rejected');
    assert.deepEqual(draw(route, actual, false, 12), [], 'the overview stays uncluttered');
    assert.deepEqual(draw(route, actual), lines, 'restoring the confirmed route restores its arrow');
});

test('a guided exit name replaces nearby copies of its BMW street while leaving other streets eligible', () => {
    const box = { x: 0, y: 0, w: 600, h: 500 }, engine = createMapLabels();
    const cv = new Recorder(600, 500), ink = [];
    cv.textWidth = text => text.length * 7;
    cv.text = (text, x, y, size, color) => {
        if (color === day.label.route || color === day.label.muted) ink.push([color, y]);
    };
    const text = 'Calle del ensayo', projection = { ground: p => p, segment: (a, b) => [a, b] };
    const guide = { id: 'exit', text, next: true, nameIds: new Set(['BMW:5']), points: [[107, 120], [307, 120]] };
    const roads = [
        { id: 'BMW:5', text, kind: 'local', points: [[145, 300], [360, 300]] },
        { id: 'BMW:6', text, kind: 'local', points: [[110, 420], [330, 420]] }
    ];
    engine.draw(cv, [], [guide], box, projection, 18, false, [], [], roads);
    assert.equal(ink.length, 2);
    assert.equal(ink[0][0], day.label.route);
    assert.ok(ink[1][1] > 390);
    engine.clear();
});

test('central map probes only the indexed ancestor member for an unlisted detailed tile', () => {
    const city = tileId(11, 1, 441), neighbor = tileId(11, 2, 441);
    const fine = tileId(13, 4, 1767), outside = tileId(11, 4, 441);
    const rows = [
        { tile: { level: 9, x: 0, y: 110 }, width: 1, height: 1, file: 'regional.NDS' },
        { tile: { level: 11, x: 2, y: 441 }, width: 1, height: 1, file: 'explicit.NDS' }
    ];
    const keys = [city, fine, neighbor, outside];
    const request = memberRequests(keys, rows, true);
    assert.deepEqual([...request.files].map(([file, keys]) => [file, [...keys]]),
        [['regional.NDS', [city, fine]], ['explicit.NDS', [neighbor]]]);
    assert.equal(request.associated.has(outside), false);
    assert.deepEqual([...memberRequests(keys, rows).associated.keys()], [neighbor]);
});

test('a dense BMD parent sends complete nearby street lines and replaces the previous window slice', t => {
    const level = 13, first = tileId(level, 0, 0), second = tileId(level, 1, 0);
    const parent = tileId(11, 0, 0);
    const line = (start, end) => ({ kind: 'local', points: ['a', 'b', 'c'].map((_, i) => ({
        longitude: start + (end - start) * i / 2, latitude: .005 + i * .0002
    })) });
    const roadA = line(.004, .011), roadB = line(.026, .035);
    const elsewhere = Array.from({ length: 13340 }, () => line(.076, .081));
    const tiles = [[parent, { terrain: [], roads: elsewhere.concat(roadA, roadB) }]];
    assert.equal(pack(tiles)[0][1].length, 0, 'unchanged contract for the cockpit');
    const a = pack(tiles, [first]), b = pack(tiles, [second]);
    assert.equal(a[0][3], true); assert.equal(b[0][3], true);
    assert.deepEqual(a[0][1], [['local', 5000, 4000, 5200, 7500, 5400, 11000]]);
    assert.deepEqual(b[0][1], [['local', 5000, 26000, 5200, 30500, 5400, 35000]]);
    const child = new EventEmitter(), requests = [];
    child.send = value => requests.push(value);
    child.kill = () => {};
    const loader = createMapLoader({ start: () => child });
    t.after(() => loader.close());
    loader.update([first], 0, { viewRoads: true });
    assert.equal(requests[0].viewRoads, true);
    child.emit('message', { seq: requests[0].seq, tiles: a, version: 'v' });
    const [before] = loader.roads([first]);
    loader.update([second], 1000, { viewRoads: true });
    child.emit('message', { seq: requests[1].seq, tiles: b, version: 'v' });
    assert.equal(loader.roads([second]).length, 1);
    assert.notDeepEqual(loader.roads([second])[0], before);
});

test('BMD street name references bind through sparse line IDs and drop conflicting attributes', () => {
    const header = (mode, count) => Buffer.from([(mode << 6) | (count >> 2), (count & 3) << 6]);
    const entry = (keys, id, grouped) => {
        const bytes = Buffer.alloc(keys.length * 2 + 4);
        keys.forEach((key, index) => bytes.writeUInt16BE(key, index * 2));
        bytes.writeUInt32BE(id, keys.length * 2);
        return grouped ? Buffer.concat([Buffer.from([keys.length]), bytes]) : bytes;
    };
    const modeZero = Buffer.concat([header(0, 3), entry([19], 300), entry([21], 302), entry([160], 400)]);
    const modeOne = Buffer.concat([header(1, 1), entry([19, 20, 160, 180], 400, true)]);
    const number = Buffer.concat([header(0, 1), entry([19], 701)]);
    const blob = Buffer.concat([Buffer.alloc(32), modeZero, modeOne, number]);
    const reader = (values, extra = {}) => ({ read: () => values.shift(), ...extra });
    const ranges = reader([2, 19, 21, 160, 160], { end() {} });
    const attributes = reader([1, 0x96, 8, 32, 1, 0x96, 8, 32 + modeZero.length,
        1, 0x90, 8, 32 + modeZero.length + modeOne.length],
        { var15: () => 3, bytePosition: () => 32, limit: blob.length });
    const { names, numbers } = roadReferences(blob, ranges, attributes, 4);
    assert.deepEqual([...names], [[0, 0], [2, 302], [3, 400], [1, 400]]);
    assert.deepEqual([...numbers], [[0, 701]]);

    const named = Buffer.alloc(20); named.writeUInt16BE(11);
    const first = Buffer.from('Carrer Major'), second = Buffer.from('Calle Mayor');
    const record = Buffer.concat([named, Buffer.from([0x50, 0x30, 22, first.length]), first,
        Buffer.from([1, 0x80, 11, second.length]), second, Buffer.from([0])]);
    assert.equal(roadText(record), 'Carrer Major');
    assert.equal(roadText(record.subarray(0, -2)), undefined);
    const longHeader = Buffer.alloc(71);
    longHeader.writeUInt16BE(11);
    const longRecord = Buffer.concat([longHeader, Buffer.from([3, 0, 22, 5]), Buffer.from('EL-20'), Buffer.from([0])]);
    assert.equal(roadText(longRecord), 'EL-20');
});

function numberedRoad(prefix, body, suffix = '') {
    const header = Buffer.alloc(20); header.writeUInt16BE(11);
    const field = text => Buffer.concat([Buffer.from([text.length]), Buffer.from(text)]);
    const decoded = Buffer.concat([Buffer.from([0x01, 0x8c, 0x00, suffix ? 0xb6 : 0xb4, 0, 91]),
        field(prefix), field(body), suffix ? field(suffix) : Buffer.alloc(0), Buffer.alloc(2)]);
    const shifted = Buffer.alloc(decoded.length);
    for (let i = 0; i < decoded.length; i++) shifted[i] = (decoded[i] >>> 3) | ((decoded[i - 1] & 7) << 5);
    return Buffer.concat([header, shifted]);
}

test('the verified NDS road-number format preserves its prefix and optional suffix', () => {
    assert.equal(roadNumberText(numberedRoad('AP-', '7')), 'AP-7');
    assert.equal(roadNumberText(numberedRoad('N-', '340', 'a')), 'N-340a');
    assert.equal(roadNumberText(numberedRoad('RM-', '11')), 'RM-11');
    assert.equal(roadNumberText(numberedRoad('RM-D', '17')), 'RM-D17');
    assert.equal(roadNumberText(numberedRoad('CS-V-', '6021')), 'CS-V-6021');
    assert.equal(roadNumberText(numberedRoad('TE-V-', '6134')), 'TE-V-6134');
    assert.equal(roadNumberText(numberedRoad('RM--D', '17')), undefined);
    assert.equal(roadNumberText(numberedRoad('RM.D', '17')), undefined);
    assert.equal(roadNumberText(numberedRoad('RM-', '11', '?')), undefined);
    const record = numberedRoad('CV-', '725');
    record[record.length - 1] = 128;
    assert.equal(roadNumberText(record), undefined);
});

test('street name replies belong to the requested map window and never replace line geometry', t => {
    const key = tileId(13, 0, 0), ids = [key], child = new EventEmitter(), requests = [];
    child.send = value => requests.push(value);
    child.kill = () => {};
    const loader = createMapLoader({ start: () => child });
    t.after(() => loader.close());
    const detail = centre => ({ viewRoads: true, names: true, roadNameCentre: [0, centre] });
    const road = { kind: 'local', nameKey: 'member.NDS:312', numberKey: 'member.NDS:45',
        points: [{ latitude: .005, longitude: 0 }, { latitude: .01, longitude: .02 }] };
    const distant = { ...road, nameKey: 'member.NDS:999', numberKey: undefined,
        points: road.points.map(point => ({ ...point, longitude: point.longitude + .05 })) };
    const packed = pack([[key, { roads: [distant, road], terrain: [] }]], ids);
    assert.deepEqual(nearbyRoadNames(packed, [0, 0]), [road.numberKey, road.nameKey, distant.nameKey]);
    assert.deepEqual(nearbyRoadNames(packed, [0, 0], true), [road.numberKey]);
    loader.update(ids, 0, detail(0));
    child.emit('message', { seq: requests[0].seq, tiles: packed, version: 'v' });
    const original = loader.roads(ids)[1];
    loader.update(ids, 350, detail(2000));
    child.emit('message', { seq: requests[0].seq, mapNames: [], roadNames: [[road.nameKey, 'Anterior']], version: 'v' });
    assert.deepEqual(loader.namedRoads(ids), []);
    child.emit('message', { seq: requests[1].seq, tiles: packed, version: 'v' });
    child.emit('message', { seq: requests[1].seq, mapNames: [], roadNames: [[road.nameKey, 'Calle nueva'], [road.numberKey, 'CV-725']], version: 'v' });
    assert.equal(loader.namedRoads(ids)[0].text, 'Calle nueva');
    assert.equal(loader.namedRoads(ids)[0].numberKey, road.numberKey);
    assert.strictEqual(loader.namedRoads(ids)[0].points, original.points);
    assert.deepEqual(loader.namedRoads(ids).map(({ text, shield }) => [text, !!shield]), [['Calle nueva', false], ['CV-725', true]]);
    assert.strictEqual(loader.roads(ids)[1], original);
    loader.update(ids, 700, detail(4000));
    child.emit('message', { seq: requests[2].seq, tiles: packed, version: 'v' });
    child.emit('message', { seq: requests[2].seq, mapNames: [], roadNames: [[distant.nameKey, 'Otra calle']], version: 'v' });
    assert.deepEqual(loader.namedRoads(ids).map(road => road.text).sort(), ['CV-725', 'Calle nueva', 'Otra calle']);
    assert.strictEqual(loader.namedRoads(ids).find(road => road.text === 'CV-725').points, original.points);
    for (let batch = 0; batch < 6; batch++) {
        const start = 10000 + batch * 144;
        const roadNames = Array.from({ length: 144 }, (_, i) => ['member.NDS:' + (start + i), 'Otra ventana']);
        loader.update(ids, 1050 + batch * 350, detail(6000 + batch * 2000));
        child.emit('message', { seq: requests.at(-1).seq, tiles: packed, version: 'v' });
        child.emit('message', { seq: requests.at(-1).seq, mapNames: [], roadNames, version: 'v' });
    }
    assert.deepEqual(loader.namedRoads(ids), [], 'old names expire as the cache fills');
    loader.update(ids, 3150, detail(18000));
    child.emit('message', { seq: requests.at(-1).seq, tiles: packed, version: 'v' });
    child.emit('message', { seq: requests.at(-1).seq, mapNames: [], roadNames: [[road.nameKey, 'Calle nueva']], version: 'v' });
    assert.equal(loader.namedRoads(ids)[0].text, 'Calle nueva');
    loader.update(ids, 3500, detail(20000));
    child.emit('message', { seq: requests.at(-1).seq, tiles: packed, version: 'new' });
    assert.deepEqual(loader.namedRoads(ids), []);
});

test('street labels join aligned short pieces, respect road class and never cross a sharp bend', () => {
    const box = { x: 0, y: 0, w: 600, h: 400 };
    const projection = { ground: p => p, segment: (a, b) => [a, b] };
    const points = [[-20, 120], [60, 120], [130, 120], [230, 120], [230, 162]];
    assert.deepEqual(streetSections(points, projection, box, 90).map(part => part.run), [[[0, 120], [230, 120]]]);
    const cv = new Recorder(600, 400), engine = createMapLabels(), labels = [];
    cv.text = (text, x, y, size, color) => { if (color === day.label.muted) labels.push({ x, y, text }); };
    cv.textWidth = text => text.length * 7;
    const streets = [{ id: 'file:1', kind: 'local', text: 'Ronda del ensayo', points }];
    engine.draw(cv, [], [], box, projection, 16, false, [], [], streets);
    assert.deepEqual(labels, []);
    engine.draw(cv, [], [], box, projection, 17, false, [], [], streets);
    assert.deepEqual(labels.map(label => label.text), ['Ronda del ensayo']);
    assert.ok(labels[0].x < 230 && labels[0].y < 120);
    labels.length = 0;
    engine.draw(cv, [], [], box, projection, 17, false, [{ x: 0, y: 80, w: 230, h: 36 }], [], streets);
    assert.deepEqual(labels.map(label => label.text), ['Ronda del ensayo']);
    assert.ok(labels[0].y > 120, 'keep the name on the same road even when the first side is covered');
    engine.clear();
});


test('a street name fits a gentle bend and stays off a sharp turn', () => {
    const box = { x: 0, y: 0, w: 600, h: 400 };
    const projection = { ground: p => p, segment: (a, b) => [a, b] };
    const cv = new Recorder(600, 400), engine = createMapLabels(), labels = [];
    cv.text = (text, x, y, size, color) => { if (color === day.label.muted) labels.push({ x, y, text }); };
    cv.textWidth = text => text.length * 7;
    const street = { id: 'm:curve', kind: 'local', text: 'Avenida del Mirador' };
    const gentle = [[79, 160], [125, 156], [171, 154], [217, 156], [263, 160]];
    const sharp = [[79, 160], [125, 160], [171, 160], [171, 115], [171, 68]];
    const draw = points => engine.draw(cv, [], [], box, projection, 17.5, false, [], [], [{ ...street, points }]);
    draw(gentle);
    assert.deepEqual(labels.map(label => label.text), [street.text]);
    assert.ok(labels[0].x > 145 && labels[0].x < 200);
    labels.length = 0;
    draw(sharp);
    assert.deepEqual(labels, []);
    engine.clear();
});

test('a blocked straight street label can use a readable curve without taking a shortcut across a tight turn', () => {
    const box = { x: 0, y: 0, w: 600, h: 440 };
    const projection = { ground: p => p, segment: (a, b) => [a, b], toWorld: p => p, scale: 1, screen: p => p.mercator };
    const street = { id: 'm:bend-fallback', kind: 'local', text: 'Avenida del Mirador' };
    const gentle = [[79, 160], [125, 156], [171, 154], [217, 156], [263, 160], [263, 440]];
    const engine = createMapLabels(), cv = new Recorder(600, 440), centres = [];
    cv.textWidth = text => text.length * 7;
    cv.text = (text, x, y, size, color) => { if (color === day.label.muted) centres.push([x, y]); };
    cv.image = (image, x, y, w, h) => centres.push([x + w / 2, y + h / 2]);
    const draw = (points, obstacles = []) => {
        centres.length = 0;
        engine.draw(cv, [], [], box, projection, 17.5, false, obstacles, [], [{ ...street, points }]);
        return centres.slice();
    };
    const [straight] = draw(gentle);
    assert.ok(straight && straight[1] > 230);
    const [fallback] = draw(gentle, [{ x: 230, y: 175, w: 80, h: 265 }]);
    assert.ok(fallback && fallback[0] > 145 && fallback[0] < 200 && fallback[1] < 161);
    assert.deepEqual(draw(gentle), [fallback]);
    engine.clear();

    const dense = Array.from({ length: 270 }, (_, i) => [280 + 110 * Math.cos(i * .007), 230 + 110 * Math.sin(i * .007)]);
    assert.equal(draw(dense).length, 0, 'many tiny edges cannot justify a label across the inside of a tight turn');
    engine.clear();
});

test('a street name fades into a distant alternative while its placement cache stays valid', () => {
    const box = { x: 0, y: 0, w: 600, h: 440 };
    const camera = { latitude: 40, longitude: -3, zoom: 17.5, viewport: box };
    const projection = cameraProjection(camera);
    const points = [[-20, 100], [262, 100], [262, 328], [564, 328]].map(point => geo(...projection.toWorld(point), camera.zoom));
    const engine = createMapLabels(), cv = new Recorder(600, 440), drawn = [];
    cv.textWidth = text => text.length * 7;
    let alpha = 1;
    cv.alpha = value => { alpha = value; };
    cv.text = (text, x, y, size, color) => { if (color === day.label.muted) drawn.push({ x, y, alpha }); };
    const scene = { features: [], roads: [], box, projection, camera, markers: [], dark: false,
        streets: [{ id: 'm:relocation', kind: 'local', text: 'Ronda del ensayo', points }] };
    engine.drawFrame(cv, { ...scene, obstacles: [], now: 1000 });
    assert.ok(drawn.length === 1 && drawn[0].y > 270 && drawn[0].alpha === 1);
    const obstacles = [{ x: 225, y: 134, w: 375, h: 306 }];
    drawn.length = 0;
    engine.drawFrame(cv, { ...scene, obstacles, now: 1033 });
    assert.deepEqual(drawn, []);
    assert.ok(engine.moving(1033));
    assert.equal(engine.moving(2000), false);
    engine.drawFrame(cv, { ...scene, obstacles, now: 1113 });
    assert.ok(drawn.length === 1 && drawn[0].y < 145 && drawn[0].alpha > 0 && drawn[0].alpha < 1, JSON.stringify(drawn));
    engine.drawFrame(cv, { ...scene, obstacles, now: 1233 });
    assert.equal(drawn[1].alpha, 1);
    assert.equal(engine.moving(1233), false);
    engine.clear();
});

test('street labels and shields arriving later fade without delaying guidance or restarting on a map refresh', () => {
    const box = { x: 0, y: 0, w: 600, h: 440 };
    const camera = { latitude: 40, longitude: -3, zoom: 17.5, viewport: box };
    const projection = cameraProjection(camera);
    const line = y => [[110, y], [490, y]].map(point => geo(...projection.toWorld(point), camera.zoom));
    const stable = { id: 'm:stable', kind: 'local', text: 'Calle conocida', points: line(60) };
    const arriving = { id: 'm:new', kind: 'local', text: 'Calle nueva', points: line(170) };
    const shield = { id: 'm:shield', kind: 'arterial', text: 'N-332', shield: true, points: line(265) };
    const next = { id: 'turn', text: 'Calle del giro', points: line(385), next: true };
    const engine = createMapLabels(), cv = new Recorder(600, 440);
    let alpha = 1, seen;
    cv.textWidth = text => text.length * 7;
    cv.alpha = value => { alpha = value; };
    cv.text = (text, x, y, size, color) => {
        if ([day.label.muted, day.label.shieldInk, day.label.route].includes(color)) seen.set(text, alpha);
    };
    function frame(now, streets, roads = [], pose = camera) {
        seen = new Map();
        engine.drawFrame(cv, { features: [], roads, box, projection: cameraProjection(pose), camera: pose,
            markers: [], obstacles: [], dark: false, streets, now });
        return seen;
    }
    assert.equal(frame(1000, [stable]).get(stable.text), 1);
    const streets = [stable, arriving, shield], guidance = [next];
    const entry = frame(1040, streets, guidance);
    assert.equal(entry.get(stable.text), 1);
    assert.equal(entry.get(next.text), 1);
    assert.equal(entry.has(arriving.text) || entry.has(shield.text), false);
    assert.equal(engine.moving(1040), true);
    const midpoint = frame(1120, streets, guidance, { ...camera, longitude: -2.99999 });
    assert.equal(midpoint.get(arriving.text), .5);
    assert.equal(midpoint.get(shield.text), .5);
    const settled = frame(1201, streets, guidance);
    assert.equal(settled.get(arriving.text), 1);
    assert.equal(settled.get(shield.text), 1);
    assert.equal(engine.moving(1201), false);
    engine.clear();
});

test('label runs reuse the projection of shared vertices and preserve clipping in 2D and 3D', () => {
    const box = { x: 10, y: 120, w: 600, h: 330 };
    for (const perspective of [false, true]) {
        const pose = { latitude: 0, longitude: 179.9999, zoom: 16.8, perspective,
            pitch: perspective ? 55 : 0, viewport: box };
        const view = cameraProjection(pose);
        const point = screen => ({ mercator: view.toWorld(screen).map(n => n / view.scale) });
        const points = [[-160, 210], [-40, 212], [50, 201], [160, 203], [290, 205], [450, 207],
            [530, 206], [560, 220], [700, 230], [750, 300], [720, 345], [510, 355], [310, 357], [160, 355]].map(point);
        if (perspective) {
            const [x, y] = world(pose, 0);
            points.push({ mercator: [x, y + (view.near + 5) / view.scale] },
                { mercator: [x, y + (view.near + 12) / view.scale] });
        }
        const options = { maxDeviation: 5, maxRunDeviation: 5, keepCurves: true, anchor: [270, 210], margin: 40 };
        let projected = 0, clipped = 0;
        const simple = { ground: view.ground, segment: view.segment };
        const fast = { ...view, groundInto(...args) { projected++; return view.groundInto(...args); },
            segment(...args) { clipped++; return view.segment(...args); } };
        const comparable = data => JSON.stringify(data, (_, value) =>
            Number.isFinite(value) ? Math.round(value * 1e7) / 1e7 : value);
        const expected = streetSections(points, simple, box, 80, options);
        assert.ok(expected.length > 1);
        assert.equal(comparable(streetSections(points, fast, box, 80, options)), comparable(expected));
        assert.equal(projected, points.length);
        assert.equal(clipped, perspective ? 1 : 0, 'only a span crossing the near plane needs a fresh projection');
    }
});

test('secondary names fade out along the map after a detail change and yield immediately to an overlay', () => {
    const box = { x: 0, y: 0, w: 600, h: 400 };
    const camera = { latitude: 39.48, longitude: -.37, zoom: 15.59, viewport: box };
    const projection = cameraProjection(camera);
    const points = [[90, 225], [510, 225]].map(point => geo(...projection.toWorld(point), camera.zoom));
    const street = { id: 'm:collector', kind: 'collector', text: 'Avenida del Mirador', points };
    const streets = [street], engine = createMapLabels(), cv = new Recorder(600, 400);
    let alpha = 1, seen;
    cv.alpha = value => { alpha = value; };
    cv.textWidth = text => text.length * 7;
    cv.text = (text, x, y, size, color) => {
        if (color === day.label.muted) seen = { x, y, alpha };
    };
    function frame(now, detailReduction, pose = camera, obstacles = [], source = streets) {
        seen = undefined;
        engine.drawFrame(cv, { features: [], roads: [], box, projection: cameraProjection(pose), camera: pose,
            markers: [], obstacles, dark: false, streets: source, detailReduction, now });
        return seen;
    }
    const original = frame(1000, 0);
    assert.equal(original.alpha, 1);
    assert.equal(frame(1040, 1).alpha, 1);
    assert.ok(engine.moving(1040));
    const moved = { ...camera, longitude: camera.longitude + .00008 };
    const halfway = frame(1120, 1, moved);
    assert.equal(halfway.alpha, .5);
    assert.ok(halfway.x < original.x - 1, 'the departing name stays on its geographic anchor');
    assert.equal(frame(1201, 1, moved), undefined);
    assert.equal(engine.moving(1201), false);

    engine.clear();
    frame(2000, 0);
    frame(2040, 1);
    assert.equal(frame(2060, 1, camera, [{ x: 100, y: 160, w: 400, h: 130 }]), undefined);
    assert.equal(frame(2080, 1), undefined, 'an obscured name cannot resume its exit later');

    engine.clear();
    frame(3000, 0);
    assert.equal(frame(3040, 1, camera, [], []), undefined, 'removed source geometry must disappear immediately');

    engine.clear();
    frame(4000, 0);
    frame(4040, 1);
    assert.equal(frame(4120, 1).alpha, .5);
    assert.equal(frame(4120, 0).alpha, .5, 'a returning street resumes at the visible opacity');
    assert.equal(frame(4200, 0).alpha, .75);
    assert.equal(frame(4281, 0).alpha, 1);
});

test('a street keeps fading when new terrain and unrelated names arrive from BMW', t => {
    const box = { x: 0, y: 0, w: 600, h: 400 };
    const camera = { latitude: 0, longitude: 0, zoom: 15.59, viewport: box };
    const projection = cameraProjection(camera), key = tileId(13, 0, 0), keys = [key];
    const street = (id, y, x1 = 105, x2 = 495) => ['collector', ...[[x1, y], [x2, y]].flatMap(point => {
        const { latitude, longitude } = geo(...projection.toWorld(point), camera.zoom);
        return [Math.round(latitude * 1e6), Math.round(longitude * 1e6)];
    }), [id, '']];
    const child = new EventEmitter(), requests = [], options = { viewRoads: true, names: true };
    child.send = request => requests.push(request);
    child.kill = () => {};
    const loader = createMapLoader({ start: () => child });
    const engine = createMapLabels(), cv = new Recorder(600, 400);
    t.after(() => { loader.close(); engine.clear(); });
    const send = (payload, version = 'v1') => child.emit('message', { seq: requests.at(-1).seq, version, ...payload });
    const streets = [street('member:1', 140, 105, 300), street('member:1', 140, 300, 495), street('member:2', 260)];
    const name = 'Ronda del ensayo', land = [['urban', 1000, -18000, 1000, -10000, 6000, -18000]];
    loader.update(keys, 0, options);
    send({ tiles: [[key, streets, []]] });
    send({ mapNames: [], roadNames: [['member:1', name]], labelJunctions: [streets[0].slice(1, 3)] });
    let alpha = 1, seen;
    cv.alpha = value => { alpha = value; };
    cv.textWidth = text => text.length * 7;
    cv.text = (text, x, y, size, color) => { if (text === name && color === day.label.muted) seen = alpha; };
    function frame(now, detailReduction) {
        seen = undefined;
        engine.drawFrame(cv, { features: [], roads: [], box, projection, camera, markers: [], obstacles: [], dark: false,
            streets: loader.namedRoads(keys, true), detailReduction, now });
        return seen;
    }
    const original = loader.namedRoads(keys, true);
    assert.equal(frame(1000, 0), 1);
    assert.equal(frame(1040, 1), 1);
    loader.update(keys, 400, { ...options, roadNameCentre: [0, 2000] });
    send({ tiles: [[key, [], land]] });
    assert.equal(frame(1120, 1), .5);
    assert.strictEqual(loader.namedRoads(keys.slice(), true), original);
    send({ mapNames: [], roadNames: [['member:2', 'Otra ronda']], labelJunctions: [streets[0].slice(1, 3), streets[2].slice(1, 3)] });
    assert.ok(loader.namedRoads(keys, true).some(road => road.text === 'Otra ronda'));
    assert.equal(frame(1120, 1), .5);

    loader.update(keys, 800, { ...options, roadNameCentre: [0, 4000] });
    send({ tiles: [[key, streets.slice(-1), land]] }, 'v2');
    send({ mapNames: [], roadNames: [['member:2', 'Otra ronda']] }, 'v2');
    assert.equal(frame(1150, 1), undefined, 'a label from an expired product cannot finish its fade');
});

test('a returning street resumes its fade only near the position it was leaving', () => {
    const box = { x: 0, y: 0, w: 600, h: 440 };
    const camera = { latitude: 40, longitude: -3, zoom: 15.59, viewport: box };
    const projection = cameraProjection(camera);
    const points = [[-20, 100], [262, 100], [262, 328], [564, 328]].map(point => geo(...projection.toWorld(point), camera.zoom));
    const street = { id: 'm:returning', kind: 'collector', text: 'Ronda del ensayo', points };
    const engine = createMapLabels(), cv = new Recorder(600, 440);
    let alpha = 1, seen;
    cv.textWidth = text => text.length * 7;
    cv.alpha = value => { alpha = value; };
    cv.text = (text, x, y, size, color) => {
        if (color === day.label.muted) seen = { x, y, alpha };
    };
    function frame(now, detailReduction, obstacles = [], pose = camera) {
        seen = undefined;
        engine.drawFrame(cv, { features: [], roads: [], box, projection: cameraProjection(pose), camera: pose,
            markers: [], obstacles, dark: false, streets: [street], detailReduction, now });
        return seen;
    }
    const original = frame(1000, 0);
    assert.ok(original.y > 270 && original.alpha === 1);
    frame(1040, 1);
    assert.equal(frame(1120, 1).alpha, .5);
    const shifted = { ...camera, longitude: camera.longitude + .00008 };
    const obstacle = [{ x: 225, y: 134, w: 375, h: 306 }];
    assert.equal(frame(1120, 0, obstacle, shifted), undefined, 'a distant replacement starts transparent');
    const incoming = frame(1200, 0, obstacle, shifted);
    assert.ok(incoming.y < 145);
    assert.equal(incoming.alpha, .5);
    assert.equal(frame(1281, 0, obstacle, shifted).alpha, 1);
    engine.clear();
});

test('a retiring street with an unrelated namesake still fades out along its own geometry', () => {
    const box = { x: 0, y: 0, w: 600, h: 400 };
    const camera = { latitude: 39.48, longitude: -.37, zoom: 16.9, viewport: box };
    const projection = cameraProjection(camera);
    const line = y => [[95, y], [505, y]].map(point => geo(...projection.toWorld(point), camera.zoom));
    const text = 'Calle Mayor';
    const detail = { id: 'm:detail', kind: 'local', text, points: line(285) };
    const principal = { id: 'm:principal', kind: 'collector', text, points: line(120) };
    const engine = createMapLabels(), cv = new Recorder(600, 400);
    let alpha = 1, seen;
    cv.alpha = value => { alpha = value; };
    cv.textWidth = value => value.length * 7;
    cv.text = (value, x, y, size, color) => {
        if (value === text && color === day.label.muted) seen.set(y < 200 ? 'principal' : 'detail', alpha);
    };
    function frame(now, detailReduction) {
        seen = new Map();
        engine.drawFrame(cv, { features: [], roads: [], box, projection, camera, markers: [], obstacles: [], dark: false,
            streets: [detail, principal], detailReduction, now });
        return seen;
    }
    assert.equal(frame(1000, 0).size, 2);
    assert.equal(frame(1040, 1).get('detail'), 1);
    const halfway = frame(1120, 1);
    assert.equal(halfway.get('detail'), .5);
    assert.equal(halfway.get('principal'), 1);
    assert.deepEqual(frame(1201, 1), new Map([['principal', 1]]));

    engine.clear();
    detail.numberKey = principal.numberKey = 'm:shared-reference';
    assert.equal(frame(2000, 0).size, 2);
    assert.deepEqual(frame(2040, 1), new Map([['principal', 1]]), 'a name already placed on the same road is not faded twice');
});

test('place names from a later map response fade in while guidance stays readable', () => {
    const box = { x: 0, y: 0, w: 600, h: 400 };
    const camera = { latitude: 39.48, longitude: -.37, zoom: 15.3, viewport: box };
    const projection = cameraProjection(camera);
    const at = point => geo(...projection.toWorld(point), camera.zoom);
    const known = { ...at([200, 80]), kind: 'settlement', region: 'm', id: 1, name: 'Barrio conocido' };
    const received = { ...at([410, 200]), kind: 'settlement', region: 'm', id: 2, name: 'Barrio nuevo' };
    const next = { id: 'turn', text: 'Calle del giro', points: [at([90, 325]), at([510, 325])], next: true };
    const engine = createMapLabels(), cv = new Recorder(600, 400);
    let alpha = 1, seen;
    cv.alpha = value => { alpha = value; };
    cv.textWidth = text => text.length * 7;
    cv.text = (text, x, y, size, color) => {
        if ([day.label.ink, day.label.route].includes(color)) seen.set(text, alpha);
    };
    function frame(now, features) {
        seen = new Map();
        engine.drawFrame(cv, { features, roads: [next], box, projection, camera, markers: [], obstacles: [],
            dark: false, streets: [], now });
        return seen;
    }
    assert.equal(frame(1000, [known]).get(known.name), 1);
    const entered = frame(1040, [known, received]);
    assert.equal(entered.has(received.name), false);
    assert.equal(entered.get(next.text), 1);
    assert.equal(frame(1120, [known, received]).get(received.name), .5);
    assert.equal(frame(1201, [known, received]).get(received.name), 1);
});

test('the selected map point keeps its label and pin at full opacity at the detail zoom', t => {
    const { markers } = require('../../native/javi-carlab/navigation-scene');
    const box = { x: 0, y: 0, w: 600, h: 400 };
    const camera = { latitude: 39.48, longitude: -.37, zoom: 16, viewport: box };
    const projection = cameraProjection(camera);
    const engine = createMapLabels(), cv = new Recorder(600, 400);
    t.after(() => engine.clear());
    const point = { id: 'm:place', name: 'Monumento de ensayo', latitude: 39.48, longitude: -.37,
        category: 21060, kind: 'poi', glyph: 'landmark', ambient: true, priority: 58, opacity: .4 };
    const state = { panel: 'map-place', pointCard: { point } };
    const selection = markers(state)[0];
    assert.equal(selection.opacity, 1);
    assert.equal(selection.id, point.id);
    assert.equal(point.opacity, .4, 'the original copy keeps its background fade when leaving the card');
    let alpha = 1, seen;
    cv.alpha = value => { alpha = value; };
    cv.textWidth = text => text.length * 7;
    cv.text = (text, x, y, size, ink) => { if (text === point.name && ink !== day.label.halo) seen = { alpha, ink }; };
    function frame(now, marker) {
        seen = undefined;
        engine.drawFrame(cv, { features: [], roads: [], box, projection, camera, markers: [{ marker, x: 400, y: 175 }],
            obstacles: [], dark: false, streets: [], now });
        return seen;
    }
    const ambient = { ...point, opacity: 1 };
    const background = frame(1000, ambient);
    assert.ok(Math.abs(background.alpha - .5) < 1e-8);
    assert.equal(background.ink, day.label.poi);
    assert.deepEqual(frame(1200, selection), { alpha: 1, ink: day.label.ink },
        'a state change alone recompiles the label even if the camera and marker opacity match');
    assert.ok(Math.abs(frame(1400, ambient).alpha - .5) < 1e-8);
    engine.clear();
    camera.zoom = 15.6;
    assert.equal(frame(1600, ambient), undefined, 'an unselected point keeps its ordinary zoom threshold');
    engine.clear();
    assert.deepEqual(frame(1700, selection), { alpha: 1, ink: day.label.ink });
});

test('street names remain readable near the edge and fade out before clipping', () => {
    const box = { x: 0, y: 0, w: 600, h: 400 };
    const projection = { ground: point => point, segment: (a, b) => [a, b] };
    const cv = new Recorder(600, 400), engine = createMapLabels();
    const line = y => [[110, y], [490, y]];
    let alpha = 1, seen;
    cv.textWidth = text => text.length * 7;
    cv.alpha = value => { alpha = value; };
    cv.text = (text, x, y, size, color) => {
        if ([day.label.muted, day.label.shieldInk, day.label.route].includes(color)) seen.push(alpha);
    };
    function frame(y, shield, guided = false) {
        const road = { id: 'm:edge', kind: shield ? 'arterial' : 'local', text: shield ? 'N-332' : 'Calle del ensayo',
            shield, points: line(y) };
        seen = [];
        engine.draw(cv, [], guided ? [road] : [], box, projection, 17.5, false, [], [], guided ? [] : [road]);
        return seen;
    }
    assert.deepEqual(frame(340, false), [1]);
    const [near, closer, edge] = [386, 394, 400].map(y => frame(y, false)[0]);
    assert.ok(near > .85 && near < 1, 'collision padding does not dim a readable name');
    assert.ok(closer > .2 && closer < near, 'a label entering the visible edge fades continuously');
    assert.ok(edge > 0 && edge < .01, 'a name about to leave has almost no visible ink');
    assert.deepEqual(frame(401, false), []);
    assert.deepEqual(frame(373, true), [.5]);
    assert.deepEqual(frame(383, true), []);
    assert.deepEqual(frame(386, false, true), [1], 'a maneuver label still retains full opacity');
    engine.clear();
});

test('a street label can move slightly outwards when the other side of a junction is clipped', () => {
    const box = { x: 0, y: 0, w: 600, h: 400 };
    const projection = { ground: point => point, screen: point => point, segment: (a, b) => [a, b] };
    const cv = new Recorder(600, 400), engine = createMapLabels();
    const road = { id: 'm:street', text: 'Calle del ensayo', kind: 'local',
        points: [[220, 380], [380, 380]], junctions: [[300, 380]] };
    const positions = [];
    cv.textWidth = () => 140;
    cv.text = (text, x, y, size, color) => {
        if (color === day.label.muted) positions.push([x, Math.round(y - size * .29)]);
    };

    engine.draw(cv, [], [], box, projection, 17.5, false, [], [], [road]);
    assert.deepEqual(positions, [[300, 361]]);
    positions.length = 0;
    engine.draw(cv, [], [], box, projection, 17.5, false, [], [], [{ ...road, junctions: [] }]);
    assert.deepEqual(positions, [[300, 367]], 'keep the ordinary side clearance when there is no junction');
    engine.clear();
});

test('BMW street labels prefer a clear position beside a shared junction and retain a short street name', t => {
    const child = new EventEmitter();
    let request;
    child.kill = () => {};
    child.send = value => { request = value; };
    const loader = createMapLoader({ start: () => child });
    t.after(() => loader.close());
    const tile = tileId(13, 0, 0), ids = [tile];
    const point = (latitude, longitude) => ({ latitude, longitude });
    const main = { kind: 'local', nameKey: 'member:centro', points: [point(0, -.002), point(0, -.001), point(0, 0),
        point(0, .001), point(0, .002)] };
    const branch = { kind: 'local', points: [point(0, 0), point(.001, 0)] };
    const bridge = { kind: 'collector', structure: 'bridge', points: [point(0, .001), point(.001, .001)] };
    const parallel = { kind: 'local', points: [point(0, -.001), point(.000008, -.0019)] };
    loader.update(ids, 0, { viewRoads: true, names: true });
    const tiles = pack([[tile, { roads: [main, branch, bridge, parallel], terrain: [] }]], ids);
    const { labelJunctions } = require('../../native/javi-carlab/navigation-road-crossings');
    const hints = labelJunctions(tiles, ['member:centro'], [0, 0]);
    assert.deepEqual(hints, [[0, 0]]);
    child.emit('message', { seq: request.seq, tiles, version: 'v' });
    assert.equal(loader.status(), 'ready');
    assert.deepEqual(loader.namedRoads(ids, true), []);
    child.emit('message', { seq: request.seq - 1, mapNames: [], labelJunctions: [[1000, 1000]], version: 'v' });
    child.emit('message', { seq: request.seq, mapNames: [], labelJunctions: hints,
        roadNames: [['member:centro', 'Calle del ensayo']], version: 'v' });
    const [street] = loader.namedRoads(ids, true);
    assert.deepEqual(street.junctions, [street.points[2]]);
    assert.strictEqual(loader.namedRoads(ids, true)[0], street);
    const box = { x: 0, y: 0, w: 600, h: 440 };
    const camera = { latitude: 0, longitude: 0, zoom: 17.5, viewport: box };
    const projection = cameraProjection(camera);
    const engine = createMapLabels(), cv = new Recorder(600, 440), centres = [];
    cv.textWidth = text => text.length * 7;
    cv.text = (text, x, y, size, color) => { if (color === day.label.muted) centres.push(x); };
    engine.draw(cv, [], [], box, projection, camera.zoom, false, [], [], [street]);
    assert.ok(centres.length === 1 && Math.abs(centres[0] - 300) > 61);
    engine.clear();
    centres.length = 0;
    const narrowed = { ...street, points: [street.points[1], street.points[2], street.points[3]] };
    const obstacles = [{ x: 0, y: 120, w: 210, h: 200 }, { x: 390, y: 120, w: 210, h: 200 }];
    engine.draw(cv, [], [], box, projection, camera.zoom, false, obstacles, [], [narrowed]);
    assert.ok(centres.length === 1 && Math.abs(centres[0] - 300) < 70);
    child.emit('message', { seq: request.seq, routingRoads: [], version: 'v',
        crossings: [{ upper: { points: [point(-.001, 0), point(0, 0), point(.001, 0)] },
            lower: { points: [point(0, -.001), point(0, 0), point(0, .001)] } }] });
    assert.equal(loader.namedRoads(ids, true)[0].junctions, undefined);
    engine.clear();
});

test('a street label stays on the same straight run as the viewport moves', () => {
    const box = { x: 0, y: 0, w: 600, h: 400 };
    const camera = { latitude: 40, longitude: -3, zoom: 17, viewport: box };
    const first = cameraProjection(camera);
    const points = [[-20, 110], [282, 110], [282, 285], [579, 285]].map(point => geo(...first.toWorld(point), camera.zoom));
    const street = { id: 'm:street', text: 'Ronda del ensayo', kind: 'local', points };
    const cv = new Recorder(600, 400), engine = createMapLabels(), labels = [];
    cv.text = (text, x, y, size, color) => { if (color === day.label.muted) labels.push({ x, y }); };
    cv.textWidth = text => text.length * 7;

    engine.draw(cv, [], [], box, first, camera.zoom, false, [], [], [street]);
    assert.ok(labels[0].y > 250, 'the bottom section starts out longer');
    const before = labels.pop();
    const moved = geo(...first.toWorld([276, 200]), camera.zoom);
    const second = cameraProjection({ ...camera, ...moved });
    engine.draw(cv, [], [], box, second, camera.zoom, false, [], [], [street]);
    assert.ok(Math.abs((labels[0].x - before.x) - 24) < .1 && Math.abs(labels[0].y - before.y) < .1,
        'an eligible label follows the road through the pan');
    labels.length = 0;
    engine.draw(cv, [], [], box, second, camera.zoom, false, [{ x: 270, y: 236, w: 330, h: 164 }], [], [street]);
    assert.ok(labels[0].y < 150, 'a label relocates if the retained run is obscured');
    engine.clear();
});

test('a street label stays on the same side as its reading angle crosses vertical', () => {
    const box = { x: 0, y: 0, w: 600, h: 400 };
    const camera = { latitude: 40, longitude: -3, zoom: 17.4, viewport: box };
    const north = cameraProjection(camera);
    const points = [[300, 95], [300, 305]].map(p => geo(...north.toWorld(p), camera.zoom));
    const street = { id: 'm:vertical', kind: 'local', text: 'Calle del ensayo', points };
    const engine = createMapLabels(), cv = new Recorder(600, 400), centers = [];
    cv.textWidth = text => text.length * 7;
    cv.image = (image, x, y, w, h) => centers.push([x + w / 2, y + h / 2]);
    for (const bearing of [-1, 1]) {
        engine.draw(cv, [], [], box, cameraProjection({ ...camera, bearing }), camera.zoom, false, [], [], [street]);
    }
    assert.equal(centers.length, 2);
    assert.ok(Math.hypot(centers[0][0] - centers[1][0], centers[0][1] - centers[1][1]) < 3,
        'the label follows the same side of the road across the vertical');
    engine.clear();
});

test('a readable curved name stays put when a straight segment comes into view', () => {
    const box = { x: 0, y: 0, w: 600, h: 260 };
    const projection = { ground: p => p, segment: (a, b) => [a, b], toWorld: p => p, scale: 1, screen: p => p.mercator };
    const street = { id: 'm:bend', kind: 'local', text: 'Avenida del Mirador',
        points: [[79, 160], [125, 156], [171, 154], [217, 156], [263, 160], [263, 460]] };
    const engine = createMapLabels(), cv = new Recorder(600, 440), centers = [];
    cv.textWidth = text => text.length * 7;
    cv.text = (text, x, y, size, color) => { if (color === day.label.muted) centers.push([x, y]); };
    cv.image = (image, x, y, w, h) => centers.push([x + w / 2, y + h / 2]);
    for (const h of [260, 440]) {
        engine.draw(cv, [], [], { ...box, h }, projection, 17.5, false, [], [], [street]);
    }
    assert.equal(centers.length, 2);
    assert.deepEqual(centers[0], centers[1]);
    engine.clear();
});

test('a street label can slide along the same road near the clipped edge', () => {
    const box = { x: 0, y: 0, w: 600, h: 400 };
    const camera = { latitude: 40, longitude: -3, zoom: 17.4, viewport: box };
    const first = cameraProjection(camera);
    const points = [[-30, 200], [270, 200]].map(p => geo(...first.toWorld(p), camera.zoom));
    const street = { id: 'm:edge', kind: 'local', text: 'Ronda del ensayo', points };
    const engine = createMapLabels(), cv = new Recorder(600, 400), centers = [];
    cv.textWidth = text => text.length * 7;
    cv.text = (text, x, y, size, color) => { if (color === day.label.muted) centers.push(x); };
    const centre = geo(...first.toWorld([380, 200]), camera.zoom);
    for (const projection of [first, cameraProjection({ ...camera, ...centre })]) {
        engine.draw(cv, [], [], box, projection, camera.zoom, false, [], [], [street]);
    }
    assert.equal(centers.length, 2);
    const inkHalfWidth = (cv.textWidth(street.text, 14) + 6) / 2;
    assert.ok(centers[1] > box.x + inkHalfWidth && centers[1] < centers[0] - 60,
        'stay close to the last anchor and keep the text and halo inside the clip');
    engine.clear();
});

test('street names use free map space beyond a fixed count and reserve gaps in dense areas', () => {
    const box = { x: 0, y: 0, w: 1038, h: 512 };
    const projection = { ground: p => p, segment: (a, b) => [a, b] };
    const engine = createMapLabels(), cv = new Recorder(1038, 512), drawn = new Map();
    cv.textWidth = text => text.length * 7;
    cv.text = (text, x, y, size, color) => { if (color === day.label.muted) drawn.set(text, { x, y }); };
    const street = (text, x, y, kind = 'local') => ({ id: text, text, kind, points: [[x - 90, y], [x + 90, y]] });
    const spread = [125, 380, 636, 892].flatMap((x, col) =>
        [84, 204, 324, 444].map((y, row) => street('Calle ' + col + ' ' + row, x, y)));
    const paint = (streets, obstacles = []) => engine.draw(cv, [], [], box, projection, 17.8, false, obstacles, [], streets);
    paint(spread);
    assert.deepEqual([...drawn.keys()].sort(), spread.map(road => road.text).sort(), 'free space accommodates all sixteen names');
    engine.clear();
    drawn.clear();
    const dense = [street('Avenida Mayor', 180, 122, 'arterial'), street('Calle Norte', 180, 90),
        street('Calle Sur', 180, 154), street('Calle Lejana', 862, 405)];
    paint(dense);
    assert.ok(drawn.has('Avenida Mayor') && drawn.has('Calle Lejana'));
    assert.equal(drawn.size, 3, 'thin only the dense group while preserving a distant street');
    engine.clear();
});

test('a long street can place its name in free space near the end of the visible line', () => {
    const box = { x: 0, y: 0, w: 1038, h: 512 };
    const projection = { ground: p => p, segment: (a, b) => [a, b] };
    const engine = createMapLabels(), cv = new Recorder(1038, 512), drawn = [];
    cv.textWidth = text => text.length * 7;
    cv.text = (text, x, y, size, color) => { if (color === day.label.muted) drawn.push(x); };
    const street = { id: 'm:long', text: 'Avenida del ensayo', kind: 'arterial', points: [[95, 220], [925, 220]] };
    engine.draw(cv, [], [], box, projection, 17.8, false, [{ x: 252, y: 183, w: 528, h: 90 }], [], [street]);
    assert.equal(drawn.length, 1);
    assert.ok(drawn[0] < 180 || drawn[0] > 840);
    engine.clear();
});

test('road shields appear at regional zoom and share the obstacle and duplicate rules', () => {
    const box = { x: 0, y: 0, w: 600, h: 400 };
    const projection = { ground: p => p, segment: (a, b) => [a, b] };
    const cv = new Recorder(600, 400), engine = createMapLabels(), labels = [];
    cv.text = (text, x, y, size, color) => { if (color === day.label.shieldInk) labels.push(text); };
    cv.textWidth = text => text.length * 7;
    const points = [[240, 160], [257, 165]];
    const roads = [
        { id: 'm:1', kind: 'highway', text: 'AP-7', points, shield: true },
        { id: 'm:2', kind: 'highway', text: 'AP-7', points, shield: true },
        { id: 'm:3', kind: 'local', text: 'CV-725', points, shield: true }
    ];
    engine.draw(cv, [], [], box, projection, 12, false, [], [], roads);
    assert.deepEqual(labels, ['AP-7']);
    labels.length = 0;
    engine.draw(cv, [], [], box, projection, 12, false, [{ x: 100, y: 110, w: 340, h: 100 }], [], roads);
    assert.deepEqual(labels, []);
    engine.clear();
});


test('homonymous streets stay distinct unless geometry or the native road reference joins them', () => {
    const box = { x: 0, y: 0, w: 600, h: 400 };
    const camera = { latitude: 40, longitude: -3, zoom: 17.4, viewport: box };
    const projection = cameraProjection(camera);
    const street = (id, x, y, numberKey) => ({ id, text: 'Calle Nueva', kind: 'local', numberKey,
        points: [[x, y], [x + 105, y]].map(point => ({
            mercator: projection.toWorld(point).map(value => value / projection.scale)
        })) });
    const cv = new Recorder(600, 400), engine = createMapLabels(), labels = [];
    cv.text = (text, x, y, size, color) => { if (color === day.label.muted) labels.push(text); };
    cv.textWidth = text => text.length * 7;
    const draw = roads => {
        labels.length = 0;
        engine.clear();
        engine.draw(cv, [], [], box, projection, camera.zoom, false, [], [], roads);
        return labels.slice();
    };
    assert.deepEqual(draw([street('west:1', 100, 150), street('east:2', 222, 188)]), ['Calle Nueva', 'Calle Nueva']);
    assert.deepEqual(draw([street('west:1', 100, 150), street('east:2', 205, 150)]), ['Calle Nueva']);
    assert.deepEqual(draw([street('west:1', 100, 150, 'west:14'), street('east:2', 222, 188, 'west:14')]), ['Calle Nueva']);
    engine.clear();
});

test('one long motorway reference can repeat across the view with space between shields', () => {
    const box = { x: 0, y: 0, w: 1038, h: 512 };
    const projection = { ground: p => p, segment: (a, b) => [a, b] };
    const cv = new Recorder(1038, 512), engine = createMapLabels(), labels = [];
    cv.text = (text, x, y, size, color) => { if (color === day.label.shieldInk) labels.push({ text, x }); };
    cv.textWidth = text => text.length * 7;
    const road = (start, end) => ({ id: 'm:43', text: 'A-7', kind: 'highway', shield: true,
        points: [[start, 210], [end, 210]] });
    engine.draw(cv, [], [], box, projection, 12.7, false, [], [], [road(106, 238), road(640, 750), road(270, 350)]);
    assert.deepEqual(labels.map(label => label.text), ['A-7', 'A-7']);
    assert.ok(Math.abs(labels[0].x - labels[1].x) >= 320);
    const counts = [14.99, 15.01, 16].map(zoom => {
        labels.length = 0;
        engine.clear();
        engine.draw(cv, [], [], box, projection, zoom, false, [], [], [road(106, 126), road(384, 404)]);
        return labels.length;
    });
    assert.deepEqual(counts, [1, 1, 2]);
    engine.clear();
});

test('copies of a road shield fade independently when added and when detail drops', () => {
    const box = { x: 0, y: 0, w: 1038, h: 512 };
    const camera = { latitude: 40, longitude: -3, zoom: 15.15, viewport: box };
    const projection = cameraProjection(camera);
    const cv = new Recorder(1038, 512), engine = createMapLabels();
    const road = (kind, x) => ({ id: 'm:43', text: 'N-43', kind, shield: true,
        points: [[x - 70, 210], [x + 70, 210]].map(point => geo(...projection.toWorld(point), camera.zoom)) });
    const main = road('trunk', 175), detail = road('collector', 860);
    let alpha = 1, seen;
    cv.alpha = value => { alpha = value; };
    cv.text = (text, x, y, size, color) => {
        if (color === day.label.shieldInk) seen.set(x < 519 ? 'main' : 'detail', alpha);
    };
    cv.textWidth = text => text.length * 7;
    function frame(now, streets, pose = camera) {
        seen = new Map();
        engine.drawFrame(cv, { features: [], roads: [], box, projection: cameraProjection(pose), camera: pose,
            dark: false, markers: [], obstacles: [], streets, now });
        return seen;
    }
    const both = [main, detail], wide = { ...camera, zoom: 14.55 };
    const mainOnly = new Map([['main', 1]]);
    assert.deepEqual(frame(1000, [main]), mainOnly);
    assert.deepEqual(frame(1040, both), mainOnly);
    assert.deepEqual(frame(1120, both), new Map([['main', 1], ['detail', .5]]));
    assert.deepEqual(frame(1200, both), new Map([['main', 1], ['detail', 1]]));
    assert.deepEqual(frame(1240, both, wide), new Map([['main', 1], ['detail', 1]]));
    assert.deepEqual(frame(1320, both, wide), new Map([['main', 1], ['detail', .5]]));
    assert.deepEqual(frame(1401, both, wide), mainOnly);

    assert.deepEqual(frame(1440, both), mainOnly);
    assert.deepEqual(frame(1520, both), new Map([['main', 1], ['detail', .5]]));
    assert.deepEqual(frame(1520, both, wide), new Map([['main', 1], ['detail', .5]]));
    assert.deepEqual(frame(1600, both, wide), new Map([['main', 1], ['detail', .25]]));
    assert.deepEqual(frame(1600, both), new Map([['main', 1], ['detail', .25]]));
    assert.deepEqual(frame(1680, both), new Map([['main', 1], ['detail', .625]]));
    assert.deepEqual(frame(1681, [main]), mainOnly);
    engine.clear();
});

test('motorway shields use the available space while close duplicates share a slot', () => {
    const box = { x: 0, y: 0, w: 1038, h: 512 };
    const projection = { ground: p => p, segment: (a, b) => [a, b] };
    const cv = new Recorder(1038, 512), engine = createMapLabels(), labels = [];
    cv.text = (text, x, y, size, color) => { if (color === day.label.shieldInk) labels.push(text); };
    cv.textWidth = text => text.length * 7;
    const refs = [125, 380, 636, 892].flatMap((x, col) => [155, 363].map((y, row) => {
        const text = 'A-' + (col * 2 + row + 1);
        return { id: text, kind: 'highway', text, shield: true, points: [[x - 30, y], [x + 30, y]] };
    }));
    const main = refs[0], duplicate = { ...main, id: 'm:parallel', points: [[102, 158], [162, 158]] };
    engine.draw(cv, [], [], box, projection, 12, false, [], [], refs.concat(duplicate));
    assert.deepEqual(labels.sort(), refs.map(ref => ref.text).sort());
    engine.clear();
});

test('moving the camera reuses street text measurements and invalidates them on text scale or data changes', () => {
    const box = { x: 0, y: 0, w: 600, h: 400 };
    const camera = { latitude: 40, longitude: -3, zoom: 17.4, viewport: box };
    const view = cameraProjection(camera);
    const points = [[140, 180], [475, 185]].map(point => geo(...view.toWorld(point), camera.zoom));
    const street = { id: 'm:candidate', text: 'Calle del ensayo', kind: 'local', points };
    const engine = createMapLabels(), cv = new Recorder(600, 400);
    const measure = cv.textWidth.bind(cv);
    let measures = 0;
    cv.textWidth = (...args) => { measures++; return measure(...args); };
    const frame = (longitude, streets) => {
        const pose = { ...camera, longitude };
        engine.drawFrame(cv.reset(), { features: [], roads: [], box, projection: cameraProjection(pose), camera: pose,
            dark: false, markers: [], obstacles: [], streets });
        assert.ok(cv.words().length > 0);
    };
    try {
        frame(-3, [street]);
        assert.equal(measures, 1);
        frame(-2.99995, [street]);
        assert.equal(measures, 1);
        cv.textScale = 1.25;
        frame(-2.99995, [street]);
        assert.equal(measures, 2);
        frame(-2.99995, [{ ...street, text: 'Calle actualizada' }]);
        assert.equal(measures, 3);
    } finally { engine.clear(); }
});

test('a dense rotated label recording retains every bitmap through reuse and releases them on clear', () => {
    const box = { x: 0, y: 0, w: 1038, h: 530 }, camera = { latitude: 40, longitude: -3, zoom: 17.4, viewport: box };
    const projection = { ground: point => point, segment: (a, b) => [a, b] };
    const engine = createMapLabels(), cv = new Recorder(box.w, box.h);
    const streets = Array.from({ length: 36 }, (_, i) => {
        const x = 95 + (i % 6) * 167, y = 55 + Math.floor(i / 6) * 83;
        return { id: 'm:' + i, text: 'Vía ' + (i + 1), kind: 'local', points: [[x - 48, y - 25], [x + 48, y + 25]] };
    });
    const scene = { features: [], roads: [], box, projection, camera, dark: false, obstacles: [], markers: [], streets };
    try {
        engine.drawFrame(cv, scene);
        const ids = [...cv.images], words = cv.words().slice();
        assert.ok(ids.length > 32, 'the displayed bitmaps exceed the idle budget');
        assert.ok(ids.every(id => imageById.has(id)), 'all referenced bitmaps remain registered');
        engine.drawFrame(cv.reset(), scene);
        assert.deepEqual(cv.words(), words);
        assert.ok(ids.every(id => imageById.has(id)));
        engine.drawFrame(cv.reset(), { ...scene, streets: [] });
        assert.ok(ids.filter(id => imageById.has(id)).length <= 32, 'unused bitmaps fit again in the idle budget');
        engine.clear();
        assert.ok(ids.every(id => !imageById.has(id)));
    } finally { engine.clear(); }
});

test('terrain skips triangles beyond the clip while preserving the visible pixels', () => {
    const { Canvas } = require('../../native/javi-carlab/vendor/kit_canvas');
    const { play } = require('./software-renderer');
    const full = new Recorder(128, 88), clipped = new Recorder(128, 88);
    const box = { x: 16, y: 12, w: 96, h: 64 };
    const rgba = [85, 180, 95, 160];
    const strips = [
        [[-100, 26], [-90, 48], [-26, 22], [-19, 62], [49, 39], [99, 91], [132, 83], [142, 113]],
        [[35, -37], [52, -30], [49, -10], [66, -8], [60, 25], [87, 47]],
        [[122, 18], [155, 32], [121, 37], [130, 59], [90, 66], [143, 71]],
        [[-20, 45], [148, 45], [53, -15]]
    ];
    for (const cv of [full, clipped]) cv.clip(box.x, box.y, box.w, box.h);
    for (const strip of strips) {
        full.triangleStrip(strip, rgba);
        clipped.triangleStrip(strip, rgba, box);
    }
    for (const cv of [full, clipped]) cv.noclip();
    const before = new Canvas(128, 88), after = new Canvas(128, 88);
    play(full.words(), before);
    play(clipped.words(), after);
    assert.deepEqual(after.d, before.d);
    assert.ok(clipped.n < full.n, 'exclude geometry provably beyond one edge');
});

test('the software preview assigns shared terrain triangle pixels exactly once', () => {
    const { Canvas } = require('../../native/javi-carlab/vendor/kit_canvas');
    const { play } = require('./software-renderer');
    const cv = new Recorder(24, 24), canvas = new Canvas(24, 24);
    const points = [[3.5, 3.5], [19.5, 3.5], [3.5, 19.5], [19.5, 19.5]];
    const rgba = [85, 180, 95, 160];
    cv.clear('#102839');
    cv.triangleStrip(points, rgba);
    play(cv.words(), canvas);
    const index = (x, y) => (y * canvas.w + x) * 4;
    const pixel = (x, y) => [...canvas.d.subarray(index(x, y), index(x, y) + 4)];
    const interior = pixel(7, 7);
    assert.notDeepEqual(interior, pixel(2, 2));
    for (let y = 5; y < 19; y++) for (let x = 5; x < 19; x++) assert.deepEqual(pixel(x, y), interior);
});


test('map captures keep consecutive scissor regions and flush the last active one at frame end', () => {
    const { Canvas } = require('../../native/javi-carlab/vendor/kit_canvas');
    const { play } = require('./software-renderer');
    const cv = new Recorder(12, 8), canvas = new Canvas(12, 8);
    cv.clear('#101010');
    cv.clip(1.25, 1.25, 2.1, 2.1);
    cv.fillRect(0, 0, 12, 8, '#B82020');
    cv.clip(4.2, .2, 1.4, 2.2);
    cv.xf(1, 0, 0);
    cv.fillRect(0, 0, 12, 8, '#FFFFFF');
    cv.xf();
    cv.fillRect(0, 0, 12, 8, '#2088CC');
    play(cv.words(), canvas);
    const pixel = (x, y) => Array.from(canvas.d.subarray((y * canvas.w + x) * 4, (y * canvas.w + x + 1) * 4));
    assert.deepEqual(pixel(1, 1), [184, 32, 32, 255]);
    assert.deepEqual(pixel(3, 3), [184, 32, 32, 255]);
    assert.deepEqual(pixel(5, 2), [32, 136, 204, 255]);
    assert.deepEqual(pixel(6, 2), [16, 16, 16, 255]);
    assert.deepEqual(pixel(4, 3), [16, 16, 16, 255]);
});

test('NDS POI records retain exact signed coordinates and stay within the requested cells', () => {
    const { decodePois } = require('../../native/javi-carlab/navigation-nds-pois');
    const longitude = -1.697, latitude = 37.672;
    const scale = 2 ** 32 / 360, east = Math.round(longitude * scale), north = Math.round(latitude * scale);
    const tile = tileId(13, Math.floor(east / 2 ** 18), Math.floor(north / 2 ** 18));
    const name = Buffer.from('Estación del ensayo'), record = Buffer.alloc(20 + name.length);
    record.writeUInt32LE(42, 0); record.writeUInt32LE(12 + name.length, 4);
    record.writeUInt32LE(14080, 8); record.writeInt32LE(east, 12); record.writeInt32LE(north, 16);
    name.copy(record, 20);
    const [poi] = decodePois(record, [tile], 'sample.NDS').get(tile);
    assert.deepEqual([poi.id, poi.category, poi.name], ['sample.NDS:42:poi', 14080, 'Estación del ensayo']);
    assert.ok(Math.abs(longitude - poi.longitude) < 1e-6 && Math.abs(latitude - poi.latitude) < 1e-6);
    assert.throws(() => decodePois(record.subarray(0, -1), [tile], 'sample.NDS'), /record/);
    assert.throws(() => decodePois(record, [], 'sample.NDS'), /coordinates/);
});

test('commercial places merge nearby aliases without removing a separate place with the same name', async () => {
    const { createLocalPoiSource } = require('../../native/javi-carlab/navigation-nds-pois');
    const { markers } = require('../../native/javi-carlab/navigation-scene');
    const latitude = 39.4684, longitude = -0.3685, scale = 2 ** 32 / 360;
    const north = Math.round(latitude * scale), east = Math.round(longitude * scale);
    const key = tileId(13, Math.floor(east / 2 ** 18), Math.floor(north / 2 ** 18));
    const record = (id, name, offset, category = 17020) => {
        const bytes = Buffer.from(name), part = Buffer.alloc(20 + bytes.length);
        part.writeUInt32LE(id, 0); part.writeUInt32LE(12 + bytes.length, 4);
        part.writeUInt32LE(category, 8); part.writeInt32LE(east, 12);
        part.writeInt32LE(Math.round((latitude + offset) * scale), 16);
        bytes.copy(part, 20);
        return part;
    };
    const payload = Buffer.concat([
        record(47, 'C. C. La Galeria Jorge Juan', .00026), record(32, 'La Galería Jorge Juan', 0),
        record(81, 'Centre Comercial La Galería Jorge Juan', .004), record(90, 'Aparcamiento', .00003, 11030)
    ]);
    const read = createLocalPoiSource(async () => payload);
    const { points } = await read(new Map([['sample.NDS', [key]]]), 'v1');
    assert.deepEqual(points.filter(point => point.category === 17020).map(point => point.id),
        ['sample.NDS:32:poi', 'sample.NDS:81:poi']);
    const scene = { panel: 'none', camera: { zoom: 16.8 } };
    assert.equal(markers(scene, points).filter(point => point.glyph === 'shopping').length, 2);
    assert.equal(markers(scene, points).filter(point => point.kind === 'parking').length, 1);
    assert.ok(!markers({ ...scene, preferences: { 'poi-poi': false } }, points).some(point => point.glyph === 'shopping'));
    assert.ok(!markers({ ...scene, camera: { zoom: 14.8 } }, points).some(point => point.glyph === 'shopping'));
});

test('panning within the loaded map reranks POIs independently of roads and rejects obsolete rows', t => {
    const { EventEmitter } = require('node:events');
    const { nearestPois } = require('../../native/javi-carlab/navigation-nds-pois');
    const { createMapLoader } = require('../../native/javi-carlab/cockpit-map-loader');
    const { tileId } = require('../../native/javi-carlab/cockpit-nds-tiles');
    const key = tileId(13, 0, 0), east = tileId(13, 1, 0);
    const child = new EventEmitter(), requests = [];
    child.send = request => requests.push(request);
    child.kill = () => {};
    const loader = createMapLoader({ start: () => child });
    t.after(() => loader.close());
    const place = (id, longitude) => ({ id, name: id, category: 21060, latitude: .01, longitude });
    const target = place('East monument', .0106);
    const crowded = Array.from({ length: 13 }, (_, i) => place('West ' + i, .0096 + i * .00001)).concat(target);
    const layers = centre => ({ viewRoads: true, names: true, roadNameCentre: [10000, 10000],
        poiKeys: [key], poiCentre: centre });
    const respond = (request, payload, version = 'v1') => child.emit('message', { seq: request.seq, version, ...payload });

    loader.update([key], 0, layers([10000, 10600]));
    const original = requests[0];
    respond(original, { tiles: [[key, [], []]] });
    respond(original, { mapNames: [], localPois: nearestPois(crowded, original.poiCentre || original.roadNameCentre) });
    assert.equal(loader.localPois()[0], target, 'coarse road ranking must not hide the visible monument');
    assert.ok(!nearestPois(crowded, original.roadNameCentre).includes(target));
    const baseRevision = loader.baseRevision();

    loader.update([key], 400, layers([10000, 10700]));
    assert.equal(requests.length, 1, 'small motion does not requery the names or POIs');
    loader.update([key], 800, layers([10000, 9700]));
    const refresh = requests[1];
    assert.deepEqual(refresh, { seq: original.seq + 1, keys: [], poisOnly: true, baseSeq: original.seq, version: 'v1',
        poiCentre: [10000, 9700] });
    loader.update([key], 1700, layers([10000, 9500]));
    assert.equal(requests.length, 2, 'at most one lightweight request is in flight');
    respond(refresh, { poiRefresh: true, baseSeq: original.seq, localPois: nearestPois(crowded, refresh.poiCentre) });
    assert.ok(!loader.localPois().includes(target));
    assert.equal(loader.baseRevision(), baseRevision);

    loader.update([key], 1850, layers([10000, 10600]));
    const stale = requests[2];
    assert.equal(stale.poisOnly, true);
    loader.update([east], 2100, { ...layers([10000, 10600]), poiKeys: [east] });
    const next = requests[3];
    assert.equal(next.poisOnly, undefined);
    const held = loader.localPois();
    respond(stale, { poiRefresh: true, baseSeq: original.seq, localPois: [] });
    assert.strictEqual(loader.localPois(), held, 'keeps the previous points until the new window is confirmed');
    respond(next, { tiles: [[east, [], []]] }, 'v2');
    respond(next, { mapNames: [], localPois: [target] }, 'v2');
    respond(stale, { poiRefresh: true, baseSeq: original.seq, localPois: [] });
    assert.deepEqual(loader.localPois(), [target], 'a late result cannot clear a new product');

    const westView = { ...layers([10000, 9700]), poiKeys: [east] };
    loader.update([east], 3150, westView);
    const stalled = requests[4];
    assert.equal(stalled.poisOnly, true);
    loader.update([east], 5500, westView);
    loader.update([east], 8000, westView);
    assert.equal(requests.length, 5, 'a stalled worker cannot accumulate POI refresh messages');
    respond(stalled, { poiRefresh: true, baseSeq: next.seq, localPois: [] }, 'v2');
    assert.deepEqual(loader.localPois(), [target]);
});

test('local POIs from a reused cell survive a full cache while the next cells are loaded', async () => {
    const { createLocalPoiSource } = require('../../native/javi-carlab/navigation-nds-pois');
    const requests = [];
    let failed = false;
    const read = createLocalPoiSource(async ([, , ...coordinates]) => {
        requests.push(coordinates);
        if (failed) throw Error('NDS read failed');
        return Buffer.concat(coordinates.map(coordinate => {
            const x = Number(coordinate.split(':')[0]), name = Buffer.from('Biblioteca ' + x);
            const record = Buffer.alloc(20 + name.length);
            record.writeUInt32LE(x + 1, 0);
            record.writeUInt32LE(12 + name.length, 4);
            record.writeUInt32LE(15060, 8);
            record.writeInt32LE((x << 18) + 32, 12);
            record.writeInt32LE(32, 16);
            name.copy(record, 20);
            return record;
        }));
    });
    const readCells = xs => read(new Map([['sample.NDS', xs.map(x => tileId(13, x, 0))]]), 'v1');
    for (let block = 0; block < 4; block++)
        await readCells(Array.from({ length: 12 }, (_, i) => block * 12 + i));
    const visible = await readCells([0, 48, 49]);
    assert.deepEqual(requests.at(-1), ['48:0', '49:0']);
    assert.deepEqual(visible.points.map(point => point.name), ['Biblioteca 0', 'Biblioteca 48', 'Biblioteca 49']);
    await readCells([0, 49]);
    assert.equal(requests.length, 5);

    failed = true;
    const partial = await readCells([0, 50]);
    assert.deepEqual(partial.points.map(point => point.name), ['Biblioteca 0']);
    assert.deepEqual(partial.incomplete, [tileId(13, 50, 0)]);
    failed = false;
    const retry = await readCells([0, 50]);
    assert.deepEqual(requests.at(-1), ['50:0']);
    assert.deepEqual(retry.points.map(point => point.name), ['Biblioteca 0', 'Biblioteca 50']);
    assert.deepEqual(retry.incomplete, []);
});

test('map pins can use the clear upper part of the panel when their drawing fits', () => {
    const { placedMarkers, markerHits } = require('../../native/javi-carlab/navigation-scene');
    const { viewport } = require('../../native/javi-carlab/navigation-layout');
    const state = { panel: 'none', camera: { zoom: 18.9 } };
    const box = viewport(state);
    const monument = { id: 'm:heritage', name: 'Lugar de ensayo', category: 21060, latitude: 39.475, longitude: -.374 };
    const exit = { id: 'm:exit', name: 'Salida 8', category: 219, exitNumber: '8', latitude: 39.47, longitude: -.38 };
    const x = box.x + box.w * .7;
    const at = (offset, point = monument, overlays = []) =>
        placedMarkers(state, () => [x, box.y + offset], [point], overlays);
    assert.deepEqual(at(21), []);
    const flat = at(34);
    assert.equal(flat[0] && flat[0].marker.id, monument.id, 'a visible flat pin above the old cutoff is selectable');
    assert.equal(markerHits(state, flat)[0].y, box.y + 12);
    const panel = { x: x - 30, y: box.y - 20, w: 60, h: 48 };
    assert.deepEqual(at(34, monument, [panel]), [], 'a pin intersecting the overlay stays hidden');

    state.camera.perspective = true;
    assert.deepEqual(at(34), [], 'a raised pin would be clipped in the same position');
    const lifted = at(52);
    assert.equal(lifted[0] && lifted[0].lifted, true);
    assert.equal(markerHits(state, lifted)[0].y, box.y);
    assert.deepEqual(at(31, exit), []);
    const sign = at(32, exit);
    assert.equal(sign[0] && sign[0].marker.id, exit.id, 'the exit only needs the height of its plate');
    assert.equal(markerHits(state, sign)[0].y, box.y);
});

test('close street views use an unused pin slot for a monument after other categories', () => {
    const { placedMarkers, markerHits } = require('../../native/javi-carlab/navigation-scene');
    const state = { panel: 'none', follow: true, camera: { zoom: 17.9 } };
    const point = (id, category, x, y = 185) => ({ id, name: id, category, latitude: .01, longitude: 0, x, y });
    const main = [point('m:1', 21060, 170), point('m:2', 21060, 290), point('m:3', 21060, 410)];
    const extra = point('m:4', 21060, 530), spare = point('m:5', 21060, 650);
    const airport = point('m:airport', 14010, 850);
    const group = main.concat(extra, spare, airport);
    const place = (points = group) => placedMarkers(state, p => [p.x, p.y], points, []);
    const ids = result => result.map(pin => pin.marker.id);
    const ordinary = main.concat(airport).map(p => p.id);
    assert.deepEqual(ids(place()), ordinary);
    state.camera.zoom = 18.32;
    const fading = place();
    assert.deepEqual(ids(fading), ordinary.concat(extra.id));
    assert.ok(fading.at(-1).marker.opacity < .35);
    assert.ok(!markerHits(state, fading).some(hit => hit.marker.id === extra.id));

    state.camera.zoom = 18.9;
    assert.deepEqual(ids(place()), ordinary.concat(extra.id), 'the additional pin never precedes a different type');
    const covered = { x: 510, y: 145, w: 40, h: 95 };
    const valid = placedMarkers(state, p => [p.x, p.y], group, [covered]);
    assert.deepEqual(ids(valid), ordinary.concat(spare.id), 'an obstructed candidate cannot use the slot');

    const busy = group.concat([13000, 11030, 14030, 15030, 15060, 16020, 20020, 20050].map((category, i) =>
        point('m:s' + i, category, 170 + i * 105, 320)));
    const full = place(busy);
    assert.equal(full.length, 12);
    assert.ok(!ids(full).includes(extra.id));
    state.drivingDetailReduction = 1;
    assert.deepEqual(ids(place()), ordinary, 'driving detail reduction still applies at close zoom');
});

test('named sites keep their ground position when their icon must clear a charger', () => {
    const { placedMarkers } = require('../../native/javi-carlab/navigation-scene');
    const state = { panel: 'none', camera: { zoom: 16.4 } };
    const charger = { id: 'm:1', category: 13000, latitude: 39.47, longitude: -.48 };
    const screen = point => point.category === 13000 ? [754, 176] : [724, 181];
    for (const category of [17020, 20060]) {
        const site = { id: 'm:2', category, latitude: 39.471, longitude: -.483 };
        const [charge, located] = placedMarkers(state, screen, [charger, site]);
        assert.deepEqual([charge.x, charge.y], [754, 176]);
        assert.equal(located.anchorX, 724);
        assert.equal(located.y, 181);
        assert.equal(located.marker.longitude, site.longitude);
        assert.ok(located.x < 711);
        const [unblocked] = placedMarkers(state, screen, [site]);
        assert.deepEqual([unblocked.x, unblocked.anchorX], [724, undefined]);
    }
});

test('a displaced map pin slides home and keeps clear of a control that covers its path', () => {
    const { createMarkerPlacement } = require('../../native/javi-carlab/navigation-scene');
    const state = { panel: 'none', camera: { zoom: 16.9 } };
    const charger = { id: 'm:charge', category: 13000, latitude: 39.47, longitude: -.48 };
    const site = { id: 'm:shop', category: 17020, latitude: 39.471, longitude: -.483 };
    const placement = createMarkerPlacement();
    let chargerX = 724;
    const screen = point => point.category === 13000 ? [chargerX, 176] : [724, 181];
    const pin = (now, overlays = []) => placement.place(state, screen, [charger, site], overlays, now)
        .find(item => item.marker.id === site.id);
    assert.equal(pin(1000).x, 672);
    chargerX = 780;
    const crossing = { x: 697, y: 145, w: 2, h: 60 };
    assert.equal(pin(1032, [crossing]).x, 672, 'the two clear endpoints do not make a clear path');
    assert.equal(placement.moving(), false);

    const halfway = pin(1932);
    assert.ok(halfway.x > 672 && halfway.x < 684, 'an idle screen keeps the previous offset until it can slide');
    assert.equal(halfway.anchorX, 724);
    assert.ok(placement.moving());

    const control = { x: 699, y: 145, w: 40, h: 60 };
    assert.ok(pin(1964, [control]).x <= control.x - 22);
    assert.equal(placement.moving(), false);

    let previous = pin(1996).x;
    for (let now = 2028; now <= 2316; now += 32) {
        const x = pin(now).x;
        assert.ok(x >= previous && x - previous < 12);
        previous = x;
    }
    assert.equal(previous, 724);
    assert.equal(placement.moving(), false);
    placement.clear();
    assert.equal(pin(2500).x, 724);
});

test('a commercial label can use a clear side of its pin', t => {
    const labels = createMapLabels();
    t.after(() => labels.clear());
    const cv = new Recorder(650, 400), drawn = [];
    cv.text = (text, x, y, size, color) => { if (color === day.label.poi) drawn.push([text, x]); };
    cv.textWidth = text => text.length * 7;
    const box = { x: 0, y: 0, w: 650, h: 400 };
    const pin = { marker: { id: 'm:2', category: 17020, kind: 'poi', glyph: 'shopping', name: 'Parque comercial',
        priority: 64, ambient: true }, x: 300, y: 180, lifted: false };
    labels.draw(cv, [], [], box, {}, 16.7, false, [{ x: 270, y: 138, w: 60, h: 150 }], [pin]);
    assert.equal(drawn.length, 1);
    assert.ok(drawn[0][1] < 205);
});

test('BMW scenic POIs distinguish names of beaches, coves and viewpoints within the mixed category', () => {
    const { decodePois } = require('../../native/javi-carlab/navigation-nds-pois');
    const { markers } = require('../../native/javi-carlab/navigation-scene');
    const entries = [
        ['Platja de les Bovetes', 21090], ['Es Caló Blanc', 21090], ['Mirador de Santa Cruz', 21090],
        ['Aquarium Cap Blanc', 21090], ['Calescoves', 21090], ['Club Playa de San Juan', 21090],
        ['Cala de la Fustera', 21060]
    ];
    const payload = Buffer.concat(entries.map(([name, category], index) => {
        const bytes = Buffer.from(name), record = Buffer.alloc(20 + bytes.length);
        record.writeUInt32LE(index + 1, 0); record.writeUInt32LE(12 + bytes.length, 4);
        record.writeUInt32LE(category, 8);
        bytes.copy(record, 20);
        return record;
    }));
    const key = tileId(13, 0, 0), places = decodePois(payload, [key], 'scenic.NDS').get(key);
    const scene = { panel: 'none', camera: { zoom: 17.4 } };
    assert.deepEqual(markers(scene, places).map(point => [point.glyph, point.categoryLabel]), [
        ['beach', 'Playa'], ['beach', 'Cala'], ['viewpoint', 'Mirador'],
        ['info', 'Lugar de interés'], ['info', 'Lugar de interés'], ['info', 'Lugar de interés'], ['landmark', 'Lugar de interés']
    ]);
    assert.deepEqual(markers({ ...scene, camera: { zoom: 15.8 } }, places).map(point => point.name),
        entries.slice(0, 3).map(([name]) => name));
    assert.deepEqual(markers({ ...scene, preferences: { 'poi-poi': false } }, places), []);
});
test('BMW culture, library, museum and town hall points use the existing categories and filters', () => {
    const { decodePois } = require('../../native/javi-carlab/navigation-nds-pois');
    const { markers, placedMarkers } = require('../../native/javi-carlab/navigation-scene');
    const entries = [['Biblioteca Municipal', 15060], ["Auditori d'Ondara", 21080], ['Centre del Carme', 21010],
        ["Ajuntament d'Ondara", 15100], ['Juzgado', 15050]];
    const payload = Buffer.concat(entries.map(([name, category], index) => {
        const bytes = Buffer.from(name), record = Buffer.alloc(20 + bytes.length);
        record.writeUInt32LE(index + 1, 0);
        record.writeUInt32LE(12 + bytes.length, 4);
        record.writeUInt32LE(category, 8);
        bytes.copy(record, 20);
        return record;
    }));
    const key = tileId(13, 0, 0), places = decodePois(payload, [key], 'civic.NDS').get(key);
    const scene = { panel: 'none', camera: { zoom: 17 } };
    assert.deepEqual(markers(scene, places).map(point => [point.glyph, point.categoryLabel]), [
        ['library', 'Biblioteca'], ['culture', 'Centro cultural'], ['landmark', 'Museo o sala de exposiciones'],
        ['town-hall', 'Ayuntamiento']
    ]);
    assert.deepEqual(markers({ ...scene, camera: { zoom: 16.14 } }, places).map(point => point.category), [21080, 21010, 15100]);
    const approaching = markers({ ...scene, camera: { zoom: 16.3 } }, places);
    assert.equal(approaching.length, 4);
    assert.ok(approaching[0].opacity > 0 && approaching[0].opacity < approaching[1].opacity);
    assert.equal(approaching[3].opacity, 1);
    assert.deepEqual(markers({ ...scene, camera: { zoom: 15.6 } }, places), []);
    assert.deepEqual(markers({ ...scene, preferences: { 'poi-poi': false } }, places), []);
    assert.deepEqual(markers({ ...scene, preferences: { 'poi-museum': false } }, places).map(point => point.category), [15060, 21080, 15100]);
    assert.deepEqual(markers({ ...scene, preferences: { 'poi-landmark': false } }, places).map(point => point.category), [15060, 21080, 21010]);
    const charger = { id: 'charge', name: 'Cargador', category: 13000, latitude: .0001, longitude: .0001 };
    const screen = point => ({ 13000: [383, 312], 15060: [422, 268], 21080: [750, 240], 21010: [930, 285], 15100: [930, 350] })[point.category];
    const visible = placedMarkers(scene, screen, [charger].concat(places));
    assert.deepEqual(visible.map(point => point.marker.category), [13000, 15060, 21080, 21010, 15100]);
    assert.equal(visible[0].x, 383);
    assert.equal(visible[1].anchorX, 422);
    assert.ok(visible[1].x - visible[0].x >= 43);
});

test('BMW exhibition sites replace only unambiguous nearby catalogue records with the same title', () => {
    const { nearestPois } = require('../../native/javi-carlab/navigation-nds-pois');
    const place = (id, name, category, longitude) => ({ id, name, category, latitude: 39, longitude });
    const museum = place('museum', 'Palacio del Marqués de Dos Aguas', 21010, -.37);
    const records = [
        place('landmark', 'Palacio del Marqués de Dos Aguas', 21060, -.37025),
        place('heritage', 'Palacio del Marques de Dos Aguas', 21090, -.37035),
        place('distant', museum.name, 21070, -.371),
        place('neighbor', 'Colección de cerámica', 21070, -.37007)
    ];
    const centre = [39000000, -370000];
    assert.deepEqual(nearestPois(records.concat(museum), centre).map(point => point.id).sort(), ['distant', 'museum', 'neighbor']);
    const second = place('second', museum.name, 21010, -.3706);
    assert.ok(nearestPois(records.concat(museum, second), centre).some(point => point.id === 'landmark'));
});

test('BMW castles get a distinct marker and a named duplicate yields to the nearby monument', () => {
    const { decodePois, nearestPois } = require('../../native/javi-carlab/navigation-nds-pois');
    const { markers } = require('../../native/javi-carlab/navigation-scene');
    const castle = 'Castillo del Papa Luna';
    const entries = [[castle, 21060, .01], [castle, 21090, .01038], [castle, 21090, .0117],
        ['Castell de la Plana Ayuntamiento', 21060, .012], [castle, 19030, .01], ['Castell de Forna', 21090, .013]];
    const payload = Buffer.concat(entries.map(([name, category, latitude], index) => {
        const bytes = Buffer.from(name), record = Buffer.alloc(20 + bytes.length);
        record.writeUInt32LE(index + 1, 0);
        record.writeUInt32LE(12 + bytes.length, 4);
        record.writeUInt32LE(category, 8);
        record.writeInt32LE(Math.round(.01 / 360 * 2 ** 32), 12);
        record.writeInt32LE(Math.round(latitude / 360 * 2 ** 32), 16);
        bytes.copy(record, 20);
        return record;
    }));
    const key = tileId(13, 0, 0), places = decodePois(payload, [key], 'heritage.NDS').get(key);
    assert.deepEqual(places.map(point => !!point.fortification), [true, true, true, false, true]);
    const [main, alias, homonym, townHall, forna] = places;
    const centre = [10000, 10000], visible = nearestPois(places, centre);
    assert.deepEqual(new Set(visible), new Set([main, homonym, townHall, forna]));
    assert.deepEqual(nearestPois([alias], centre), [alias], 'keep the BMW secondary point if the monument is outside the returned cells');
    const ambiguous = { ...main, id: 'another-monument', latitude: .0106 };
    assert.ok(nearestPois([main, ambiguous, alias], centre).includes(alias));

    const state = { panel: 'none', camera: { zoom: 15.65 } };
    assert.deepEqual(markers(state, visible).map(point => [point.glyph, point.categoryLabel]),
        [['castle', 'Castillo'], ['castle', 'Castillo'], ['castle', 'Castillo']]);
    assert.deepEqual(markers({ ...state, camera: { zoom: 15.29 } }, visible), []);
    assert.deepEqual(markers({ ...state, preferences: { 'poi-landmark': false } }, visible), []);
});

test('a generic BMW tourist pin yields only to a unique matching landmark nearby', () => {
    const { nearestPois } = require('../../native/javi-carlab/navigation-nds-pois');
    const anchor = { id: 'm:landmark', name: 'Palácio del Ensayo', category: 21060, latitude: .01, longitude: 0 };
    const alias = { ...anchor, id: 'm:information', name: 'Palacio del Ensayo', category: 21090, latitude: .01037 };
    const centre = [10000, 0];
    const visible = (...points) => new Set(nearestPois(points, centre));
    assert.deepEqual(visible(alias, anchor), new Set([anchor]));
    assert.deepEqual(visible(alias), new Set([alias]), 'retains the available anchor when detail is missing');
    const remote = { ...alias, id: 'm:remote', latitude: .01048 };
    assert.deepEqual(visible(anchor, alias, remote), new Set([anchor, remote]));
    const distinct = { ...alias, id: 'm:unrelated', name: 'Palacio vecino' };
    const viewpoint = { ...alias, id: 'm:viewpoint', scenic: 'viewpoint' };
    const library = { ...alias, id: 'm:library', category: 15060 };
    assert.deepEqual(visible(anchor, alias, distinct, viewpoint, library), new Set([anchor, distinct, viewpoint, library]));

    const anotherLandmark = { ...anchor, id: 'm:other-landmark', latitude: .01055 };
    assert.deepEqual(visible(anchor, alias, anotherLandmark), new Set([anchor, alias, anotherLandmark]));
    const anotherInformation = { ...alias, id: 'm:other-information', latitude: .0098 };
    assert.deepEqual(visible(anchor, alias, anotherInformation), new Set([anchor, alias, anotherInformation]));
});

test('bilingual cultural pins merge only when BMW confirms one common access link', async () => {
    const { createLocalPoiSource } = require('../../native/javi-carlab/navigation-nds-pois');
    const member = 'fixture.NDS', cell = tileId(13, 0, 0);
    const files = new Map([[member, [cell]]]);
    const records = [
        [1, 15060, "Baños del Mirador", 1500], [2, 21060, "Banys del Mirador", 1520],
        [3, 15060, "Biblioteca Municipal Casa del Mirador", 1510],
        [4, 15060, "Casa de les Roques", 2500], [5, 21060, "Casa de Las Rocas", 2530],
        [6, 15060, "Baños del Raval", 3200], [7, 21060, "Banys del Raval", 3205],
        [8, 21060, "Banys del Raval", 3210],
        [9, 15060, "Casa de la Seda", 4000], [10, 21060, "Casa de la Seda", 4015],
        [11, 15060, "Baños de la Plaza", 5000], [13, 15060, "Baños del Raval", 3202]
    ];
    const payload = Buffer.concat(records.map(([id, category, name, x]) => {
        const bytes = Buffer.from(name), record = Buffer.alloc(20 + bytes.length);
        record.writeUInt32LE(id, 0);
        record.writeUInt32LE(12 + bytes.length, 4);
        record.writeUInt32LE(category, 8);
        record.writeInt32LE(x, 12);
        record.writeInt32LE(1, 16);
        bytes.copy(record, 20);
        return record;
    }));
    const sameAccess = (alias, monument, name, x) => {
        const bytes = Buffer.from(name), record = Buffer.alloc(20 + bytes.length);
        record.writeUInt32LE(alias, 0);
        record.writeUInt32LE(12 + bytes.length, 4);
        record.writeUInt32LE(monument, 8);
        record.writeInt32LE(x, 12);
        record.writeInt32LE(1, 16);
        bytes.copy(record, 20);
        return record;
    };
    const requests = [];
    let supported = true, malformed = false;
    const source = createLocalPoiSource(async ([command, file, ...args]) => {
        if (command === 'map-pois-with-sports-sites') return payload;
        assert.equal(command, 'poi-cultural-sites');
        assert.equal(file, member);
        requests.push(args.map(Number).sort((a, b) => a - b));
        if (!supported) throw Object.assign(new Error('unsupported command'), { code: 1 });
        return Buffer.concat([
            sameAccess(malformed ? 99 : 1, 2, 'Banys del Mirador', 1520),
            sameAccess(6, 7, 'Banys del Raval', 3205), sameAccess(6, 8, 'Banys del Raval', 3210),
            sameAccess(9, 10, 'Casa de la Seda', 4015),
            sameAccess(11, 12, 'Banys de la Plaza', 5030), sameAccess(13, 7, 'Banys del Raval', 3205)
        ]);
    });
    const check = result => new Set(result.points.map(p => Number(p.id.split(':')[1])));
    const expected = new Set(records.filter(([id]) => id !== 1 && id !== 11).map(row => row[0]).concat(12));
    assert.deepEqual(check(await source(files, 'first')), expected);
    assert.deepEqual(check(await source(files, 'first')), expected);
    assert.deepEqual(requests, [[1, 4, 6, 9, 11, 13]], 'a city window reuses already verified links');
    supported = false;
    assert.ok(check(await source(files, 'second')).has(1), 'older readers keep both source entries');
    assert.equal(requests.length, 2, 'a new product cannot use the access link cache of the previous one');
    supported = malformed = true;
    assert.ok(check(await source(files, 'second')).has(1), 'a foreign ID invalidates a link packet');
    malformed = false;
    assert.deepEqual(check(await source(files, 'second')), expected, 'a failed read does not cache unverified links');
});

test('BMW facilities group linked accesses in overview and preserve independent entrances at street zoom', () => {
    const { decodePois, nearestPois } = require('../../native/javi-carlab/navigation-nds-pois');
    const { placedMarkers } = require('../../native/javi-carlab/navigation-scene');
    const packet = (id, parent, category = 11040, title =
        parent && category === 17020 ? 'Recinto de ensayo-Puerta Norte' : parent ? 'Acceso de ensayo' : 'Recinto de ensayo') => {
        const name = Buffer.from(title), offset = parent ? 24 : 20;
        const record = Buffer.alloc(offset + name.length);
        record.writeUInt32LE(id, 0);
        record.writeUInt32LE(record.length - 8, 4);
        record.writeUInt32LE(parent ? 0x20000000 | category : category, 8);
        record.writeInt32LE(id * 5000, 12);
        if (parent) record.writeUInt32LE(parent, 20);
        name.copy(record, offset);
        return record;
    };
    const key = tileId(13, 0, 0), read = (...records) => decodePois(Buffer.concat(records), [key], 'parking.NDS').get(key);
    const points = read(packet(1, 3), packet(2, 3), packet(3), packet(4));
    const [west, south, main, unrelated] = points;
    assert.equal(west.facilityParent, main.id);
    assert.equal(unrelated.facilityParent, undefined);
    assert.throws(() => read(packet(1, 1)), /facility parent/);
    assert.throws(() => read(packet(1, 3, 21060)), /POI record/);
    const positions = [undefined, [300, 235], [445, 330], [650, 235], [780, 330]];
    const screen = marker => positions[Number(marker.id.split(':')[1])];
    const place = (zoom, overlays = [], visible = points) => placedMarkers({ panel: 'none', camera: { zoom } }, screen, visible, overlays)
        .map(row => row.marker);
    const overview = place(16.7);
    assert.deepEqual(overview.map(marker => marker.id), [main.id, unrelated.id]);
    assert.deepEqual(place(16.7, [], [west, south, unrelated]).map(marker => marker.id), [unrelated.id, west.id]);
    const covered = { x: 590, y: 170, w: 115, h: 110 };
    assert.deepEqual(place(16.7, [covered]).map(marker => marker.id), [unrelated.id, west.id]);
    const street = place(18.2);
    assert.deepEqual(street.map(marker => marker.id), [main.id, unrelated.id, west.id, south.id]);
    assert.equal(street[2].secondaryAccess, true);
    assert.equal(street[2].categoryLabel, 'Acceso al aparcamiento');
    assert.ok(place(17.6).find(marker => marker.id === west.id).opacity < street[2].opacity);
    for (const [category, label] of [[14010, 'Acceso al aeropuerto'], [16020, 'Acceso al centro sanitario']]) {
        const facilities = read(packet(1, 3, category), packet(2, 3, category), packet(3, 0, category), packet(4, 0, category));
        const [access, second, parent, other] = facilities;
        assert.equal(access.facilityParent, parent.id);
        assert.deepEqual(place(16.7, [], facilities).map(marker => marker.id), [parent.id, other.id]);
        assert.deepEqual(place(16.7, [covered], facilities).map(marker => marker.id), [other.id, access.id]);
        assert.deepEqual(place(16.7, [], [access, second]).map(marker => marker.id), [access.id]);
        const close = place(17.5, [], facilities);
        assert.deepEqual(close.map(marker => marker.id), [parent.id, other.id, access.id, second.id]);
        assert.equal(close[2].action, 'local-poi:' + access.id);
        assert.equal(close[2].secondaryAccess, true);
        assert.equal(close[2].categoryLabel, label);
        assert.ok(place(17.3, [], facilities).find(marker => marker.id === access.id).opacity < close[2].opacity);
        const crowded = read(...Array.from({ length: 14 }, (_, i) => packet(i + 1, 16, category)), packet(16, 0, category));
        const ranked = nearestPois(crowded, [0, 0]);
        assert.equal(ranked.length, 13);
        assert.ok(ranked.includes(crowded[14]), 'a large facility keeps its place beside its nearest accesses');
    }
    const commercial = read(packet(1, 3, 17020), packet(2, 3, 17020), packet(3, 0, 17020));
    const [entrance, secondEntrance, mall] = commercial;
    assert.deepEqual(place(16.7, [], commercial).map(marker => marker.id), [mall.id]);
    assert.deepEqual(place(16.7, [], [entrance]), []);
    assert.deepEqual(place(17.8, [], [entrance, secondEntrance]).map(marker => marker.id), [entrance.id, secondEntrance.id]);
    const close = place(17.8, [], commercial);
    assert.deepEqual(close.map(marker => marker.id), [mall.id, entrance.id, secondEntrance.id]);
    assert.equal(close[1].categoryLabel, 'Acceso al recinto comercial');
    assert.equal(close[1].action, 'local-poi:' + entrance.id);
    assert.equal(close[1].name, 'Recinto de ensayo-Puerta Norte');
    assert.equal(close[1].mapLabel, 'Puerta Norte');
    assert.deepEqual(placedMarkers({ panel: 'none', camera: { zoom: 18 }, preferences: { 'poi-shopping': false } },
        screen, commercial), []);
    const sportTitle = 'Estadio de ensayo';
    const sports = read(packet(1, 3, 20040, sportTitle), packet(2, 3, 20040, sportTitle),
        packet(3, 0, 20050, sportTitle), packet(4, 0, 20040, sportTitle));
    const [sportsAlternative, , stadium, homonym] = sports;
    assert.equal(sportsAlternative.facilityParent, stadium.id);
    assert.equal(homonym.facilityParent, undefined);
    assert.deepEqual(place(19.2, [], sports).map(marker => marker.id), [stadium.id, homonym.id]);
    const visibleSports = place(19.2, [covered], sports);
    assert.deepEqual(visibleSports.map(marker => marker.id), [homonym.id, sportsAlternative.id]);
    assert.equal(visibleSports[1].categoryLabel, 'Instalación deportiva');
    assert.equal(visibleSports[1].action, 'local-poi:' + sportsAlternative.id);
    assert.deepEqual(place(19.2, [], sports.slice(0, 2)).map(marker => marker.id), [sportsAlternative.id]);
});

test('obsolete POI reads leave no pending probes or cached results for the current view', async () => {
    const { createLocalPoiSource } = require('../../native/javi-carlab/navigation-nds-pois');
    for (const fail of [true, false]) {
        let current = true, release, failRead;
        const waiting = new Promise((resolve, reject) => { release = resolve; failRead = reject; });
        const calls = [];
        const read = createLocalPoiSource(async ([selector, file]) => {
            calls.push([selector, file]);
            return calls.length === 1 ? waiting : Buffer.alloc(0);
        });
        const cell = tileId(13, 0, 0), files = new Map([['first.NDS', [cell]], ['second.NDS', [cell]]]);
        const old = read(files, 'product', () => current);
        current = false;
        if (fail) failRead(Object.assign(new Error('unsupported command'), { code: 1 }));
        else release(Buffer.alloc(0));
        assert.deepEqual(await old, { points: [], incomplete: [] });
        assert.deepEqual(calls, [['map-pois-with-sports-sites', 'first.NDS']]);
        await read(files, 'product');
        assert.deepEqual(calls.slice(1), [['map-pois-with-sports-sites', 'first.NDS'], ['map-pois-with-sports-sites', 'second.NDS']]);
    }
});

test('main map reads site relations without breaking readers from previous releases', async () => {
    const { createLocalPoiSource } = require('../../native/javi-carlab/navigation-nds-pois');
    const keys = new Map([['member.NDS', [tileId(13, 0, 0)]]]);
    const calls = [];
    const read = createLocalPoiSource(async ([command, file, cell]) => {
        calls.push([command, file, cell]);
        if (command !== 'map-pois') throw Object.assign(new Error('unsupported command'), { code: 1 });
        return Buffer.alloc(0);
    });
    assert.deepEqual(await read(keys, 'product'), { points: [], incomplete: [] });
    assert.deepEqual(await read(keys, 'product'), { points: [], incomplete: [] });
    assert.deepEqual(calls, [['map-pois-with-sports-sites', 'member.NDS', '0:0'],
        ['map-pois-with-protected-sites', 'member.NDS', '0:0'], ['map-pois-with-site-relations', 'member.NDS', '0:0'],
        ['map-pois-with-commercial-accesses', 'member.NDS', '0:0'],
        ['map-pois-with-facilities', 'member.NDS', '0:0'], ['map-pois', 'member.NDS', '0:0']]);
    const withFacilities = createLocalPoiSource(async ([command]) => {
        assert.notEqual(command, 'map-pois');
        if (command !== 'map-pois-with-facilities') throw Object.assign(new Error('unsupported command'), { code: 1 });
        return Buffer.alloc(0);
    });
    assert.deepEqual(await withFacilities(keys, 'product'), { points: [], incomplete: [] });
    const timedOut = createLocalPoiSource(async ([command]) => {
        assert.equal(command, 'map-pois-with-sports-sites');
        throw new Error('timeout');
    });
    assert.deepEqual(await timedOut(keys, 'product'), { points: [], incomplete: [tileId(13, 0, 0)] });
});

test('facility labels keep useful entrance names at street zoom and can move beside the parent pin', t => {
    const labels = createMapLabels();
    t.after(() => labels.clear());
    const drawn = new Map(), cv = new Recorder(800, 430);
    cv.text = (text, x, y, size, color) => { if (color === day.label.poi) drawn.set(text, { x, y }); };
    cv.textWidth = text => text.length * 7;
    const site = { category: 16020, kind: 'poi', glyph: 'hospital', priority: 89, ambient: true };
    const parent = { marker: { ...site, id: 'm:1', name: 'Hospital de Dénia' }, x: 290, y: 180 };
    const entrance = { marker: { ...site, id: 'm:2', name: 'Hospital de Dénia-Urgències', secondaryAccess: true }, x: 602, y: 286 };
    labels.draw(cv, [], [], { x: 0, y: 0, w: 800, h: 430 }, {}, 18.4, false,
        [{ x: 230, y: 180, w: 120, h: 130 }], [parent, entrance]);
    assert.ok(drawn.has(parent.marker.name));
    const position = drawn.get(parent.marker.name);
    assert.ok(position.y < 180 || position.x < 230 || position.x > 350);
    assert.ok(drawn.has(entrance.marker.name));
});

test('BMW activity areas have their own markers and share the title with the corresponding surface', () => {
    const { decodePois } = require('../../native/javi-carlab/navigation-nds-pois');
    const { markers, placedMarkers } = require('../../native/javi-carlab/navigation-scene');
    const entries = ['P. I. Fuente del Jarro', 'Parc Empresarial Tàctica', 'Depuradora Beta', 'Fábrica de Ejemplo'];
    const payload = Buffer.concat(entries.map((name, index) => {
        const bytes = Buffer.from(name), record = Buffer.alloc(20 + bytes.length);
        record.writeUInt32LE(index + 1, 0); record.writeUInt32LE(12 + bytes.length, 4);
        record.writeUInt32LE(15020, 8);
        record.writeInt32LE((index + 1) * 1024, 12);
        bytes.copy(record, 20);
        return record;
    }));
    const key = tileId(13, 0, 0), places = decodePois(payload, [key], 'activity.NDS').get(key);
    const state = { panel: 'none', camera: { zoom: 17 } };
    const visible = markers(state, places);
    assert.deepEqual(visible.map(point => [point.name, point.glyph, point.categoryLabel]), [
        [entries[0], 'industry', 'Polígono industrial'], [entries[1], 'industry', 'Parque empresarial']
    ]);
    assert.deepEqual(markers({ ...state, camera: { zoom: 15.7 } }, places), []);
    assert.deepEqual(markers({ ...state, preferences: { 'poi-poi': false } }, places), []);
    const fuel = { id: 'fuel', name: 'Gasolinera', category: 12000, latitude: 0, longitude: 0 };
    const nearby = placedMarkers(state, point => point.category === 12000 ? [435, 238] : [466, 248],
        [fuel, places[0]], []);
    assert.deepEqual(nearby.map(point => [point.marker.glyph, point.x, point.anchorX]),
        [['fuel', 435, undefined], ['industry', 498, 466]]);

    const cv = new Recorder(800, 360), seen = new Set(), labels = createMapLabels();
    cv.text = name => seen.add(name);
    cv.textWidth = text => text.length * 7;
    const [factory] = visible;
    const area = { name: 'Polígono Industrial Fuente del Jarro', longitude: factory.longitude, latitude: factory.latitude,
        surface: { kind: 'industrial' }, screen: [610, 190] };
    const positions = { screen: point => point.screen };
    const box = { x: 0, y: 0, w: 800, h: 360 };
    const pins = [{ marker: factory, x: 160, y: 150 }];
    labels.draw(cv, [area], [], box, positions, 17, false, [], pins);
    assert.deepEqual([...seen], [area.name]);
    seen.clear();
    const farArea = { ...area, longitude: area.longitude + .004 };
    labels.draw(cv, [farArea], [], box, positions, 17, false, [], pins);
    assert.deepEqual([...seen].sort(), [entries[0], area.name].sort(), 'keep the names of separated areas');
    labels.clear();
});

test('BMW motorway areas use the confirmed services per carriageway and share the roadside filter', () => {
    const { decodePois } = require('../../native/javi-carlab/navigation-nds-pois');
    const { markers, placedMarkers } = require('../../native/javi-carlab/navigation-scene');
    const flag = 0x40000000;
    const entries = [[flag, 'La Plana'], [0, 'La Plana'], [flag, '\u00c1rea de descanso'], [0, '\u00c1rea de Servicios Elche']];
    const records = entries.map(([service, name], index) => {
        const bytes = Buffer.from(name), record = Buffer.alloc(20 + bytes.length);
        record.writeUInt32LE(index + 1, 0);
        record.writeUInt32LE(12 + bytes.length, 4);
        record.writeUInt32LE(11020 | service, 8);
        record.writeInt32LE((index + 1) * 1024, 12);
        bytes.copy(record, 20);
        return record;
    });
    const key = tileId(13, 0, 0), places = decodePois(Buffer.concat(records), [key], 'areas.NDS').get(key);
    const state = { panel: 'none', camera: { zoom: 15.2 }, follow: true, drivingDetailReduction: 1.15 };
    assert.deepEqual(markers(state, places).map(point => [point.name, point.glyph, point.categoryLabel]), [
        ['La Plana', 'service-area', '\u00c1rea de servicio'],
        ['La Plana', 'info', '\u00c1rea de carretera'],
        ['\u00c1rea de descanso', 'rest-area', '\u00c1rea de descanso'],
        ['\u00c1rea de Servicios Elche', 'service-area', '\u00c1rea de servicio']
    ]);
    const visible = placedMarkers(state, point => [410 + places.findIndex(place => place.id === point.id) * 74, 220],
        places, []);
    assert.deepEqual(visible.map(point => point.marker.id), places.map(point => point.id));
    const fuel = { id: 'fuel', name: 'Gasolinera', category: 12000, latitude: 0, longitude: 0 };
    const nearby = placedMarkers(state, point => point.category === 12000 ? [480, 250] : [468, 248],
        [fuel, places[2]], []);
    assert.deepEqual(nearby.map(point => point.marker.glyph), ['fuel', 'rest-area']);
    assert.equal(nearby[1].anchorX, 468);
    assert.ok(Math.abs(nearby[1].x - nearby[0].x) >= 43);
    assert.deepEqual(markers({ ...state, preferences: { 'poi-rest-area': false } }, places), []);
    const invalid = Buffer.from(records[0]);
    invalid.writeUInt32LE(flag | 14050, 8);
    assert.throws(() => decodePois(invalid, [key], 'areas.NDS'), /NDS POI record/);
});

test('nearby BMW places require a unique same-name match before sharing an icon and detail', () => {
    const { markers } = require('../../native/javi-carlab/navigation-scene');
    const local = { id: 'library', category: 15060, name: 'Biblioteca Municipal', latitude: 38, longitude: 0 };
    const neighbor = { type: 'poi', id: '1:25', name: 'Ayuntamiento', latitude: 38, longitude: .00007 };
    const distant = { ...neighbor, id: '1:26', name: local.name, longitude: .001 };
    const state = { panel: 'none', camera: { zoom: 17 }, mapPois: [neighbor, distant] };
    assert.deepEqual(markers(state, [local]).map(point => point.action), [
        'map-poi:1:25', 'map-poi:1:26', 'local-poi:library'
    ]);
    const alias = { ...neighbor, name: local.name };
    const ambiguous = { ...local, id: 'library-2', longitude: .00012 };
    assert.deepEqual(markers({ ...state, mapPois: [alias] }, [local, ambiguous]).map(point => point.action), [
        'map-poi:1:25', 'local-poi:library', 'local-poi:library-2'
    ]);
    const secondAlias = { ...alias, id: '1:27', longitude: -.00007 };
    assert.deepEqual(markers({ ...state, mapPois: [alias, secondAlias] }, [local]).map(point => point.action), [
        'map-poi:1:25', 'map-poi:1:27', 'local-poi:library'
    ]);
    const result = { ...alias, positionState: 'ready' };
    assert.deepEqual(markers({ ...state, mapPois: [alias], controls: { results: [result] } }, [local])
        .map(point => point.action), ['result:1:25']);
});

test('BMW points retain their icon and detail during the two-way zoom fade', () => {
    const { markers, hits } = require('../../native/javi-carlab/navigation-scene');
    const { cameraProjection, geo } = require('../../native/javi-carlab/navigation-map');
    const { viewport } = require('../../native/javi-carlab/navigation-layout');
    const state = { panel: 'none' };
    const camera = { latitude: 38, longitude: 0, zoom: 16.3, perspective: false, viewport: viewport(state) };
    const point = geo(...cameraProjection(camera).toWorld([745, 285]), camera.zoom);
    const local = { ...point, id: 'library', category: 15060, name: 'Biblioteca Municipal' };
    const alias = { ...point, id: '1:25', type: 'poi', name: local.name };
    const scene = zoom => ({ ...state, camera: { ...camera, zoom }, mapPois: [alias] });
    for (const zoom of [16.2, 16.36, 16.5, 16.36, 16.2]) {
        const [marker] = markers(scene(zoom), [local]);
        assert.deepEqual([marker.id, marker.mapPoiId, marker.glyph], [local.id, alias.id, 'library']);
        assert.ok(Math.abs(marker.opacity - (1 + (zoom - 16.5) / .35)) < 1e-8);
        assert.equal(hits(scene(zoom), [local]).some(hit => hit.id === 'local-poi:library'), zoom >= 16.36);
    }
    assert.deepEqual(markers(scene(16.1), [local]), [], 'a generic alias cannot bypass the library scale');
});

test('BMW maritime names separate ports and nautical clubs from ferries and aquatic facilities', () => {
    const { decodePois } = require('../../native/javi-carlab/navigation-nds-pois');
    const { markers, placedMarkers, markerHits } = require('../../native/javi-carlab/navigation-scene');
    const entries = [
        ['Dénia', 14060], ['Port Esportiu Marina Botafoch', 20070], ['Puerto Deportivo Cartagena', 20070],
        ['Club Nàutic de Dénia', 20070], ['Piscina Coberta Campanar', 20070],
        ['Cala Moli Beach Club', 20070], ['Puerto de Valencia', 21060]
    ];
    const packet = Buffer.concat(entries.map(([name, category], index) => {
        const bytes = Buffer.from(name), record = Buffer.alloc(20 + bytes.length);
        record.writeUInt32LE(index + 1, 0); record.writeUInt32LE(12 + bytes.length, 4);
        record.writeUInt32LE(category, 8);
        bytes.copy(record, 20);
        return record;
    }));
    const key = tileId(13, 0, 0), places = decodePois(packet, [key], 'ports.NDS').get(key);
    const scene = { panel: 'none', camera: { zoom: 17.5 } };
    assert.deepEqual(markers(scene, places).map(point => [point.glyph, point.categoryLabel]), [
        ['ferry', 'Terminal de ferris'], ['harbor', 'Puerto o marina'], ['harbor', 'Puerto o marina'],
        ['harbor', 'Club náutico'], ['water-sport', 'Instalación acuática'], ['water-sport', 'Instalación acuática'],
        ['landmark', 'Lugar de interés']
    ]);
    assert.deepEqual(markers({ ...scene, camera: { zoom: 15.8 } }, places).map(point => point.name),
        entries.slice(0, 3).map(([name]) => name));
    assert.deepEqual(markers({ ...scene, preferences: { 'poi-poi': false } }, places), []);

    const coast = { ...scene, camera: { zoom: 14.1 } };
    const [terminal, ...other] = markers(coast, places);
    assert.deepEqual(other, []);
    assert.equal(terminal.glyph, 'ferry', 'the known ferry terminal appears with the coastal network');
    assert.ok(terminal.opacity > .5 && terminal.opacity < 1, 'it fades in at the regional scale');
    const accessible = markerHits(coast, placedMarkers(coast, () => [735, 280], places));
    assert.deepEqual(accessible.map(hit => hit.id), [terminal.action], 'the visible terminal can open its real point card');
    assert.deepEqual(markers({ ...coast, preferences: { 'poi-ferry': false } }, places), []);

    const parking = { id: 'm:parking', category: 11030, name: 'Club Nautico Denia', latitude: 0, longitude: 0 };
    const placed = placedMarkers(scene, () => [735, 280], [parking, places[3]]);
    assert.deepEqual(placed.map(p => p.marker.glyph), ['parking', 'harbor']);
    assert.equal(placed[1].anchorX, 735);
    assert.ok(Math.abs(placed[1].x - placed[1].anchorX) >= 43);
});

test('BMW motorway exits retain their original numbers and show one badge per road and exit', () => {
    const { decodePois } = require('../../native/javi-carlab/navigation-nds-pois');
    const { markers, placedMarkers } = require('../../native/javi-carlab/navigation-scene');
    const entries = [['AP-7,62', 219], ['AP-7,62', 219], ['RM-12,1 Norte', 219], ['HIGHWAY EXIT CV-10', 219],
        ['AP-7,no disponible', 219], ['AP-7,63', 21090]];
    const buffer = Buffer.concat(entries.map(([name, category], index) => {
        const bytes = Buffer.from(name), record = Buffer.alloc(20 + bytes.length);
        record.writeUInt32LE(index + 1, 0); record.writeUInt32LE(12 + bytes.length, 4);
        record.writeUInt32LE(category, 8);
        bytes.copy(record, 20);
        return record;
    }));
    const key = tileId(13, 0, 0), places = decodePois(buffer, [key], 'exits.NDS').get(key);
    const scene = { panel: 'none', camera: { zoom: 16.5, perspective: true } };
    const exits = list => list.filter(point => point.glyph === 'motorway-exit');
    assert.deepEqual(exits(markers(scene, places)).map(point => [point.name, point.exitNumber]), [
        ['Salida 62 · AP-7', '62'], ['Salida 62 · AP-7', '62'], ['Salida 1 Norte · RM-12', '1 Norte'],
        ['Salida · CV-10', '']
    ]);
    assert.deepEqual(exits(markers({ ...scene, camera: { zoom: 15 } }, places)).map(point => point.exitNumber), ['62', '62', '1 Norte']);
    const points = [[526, 210], [650, 210], [765, 220], [900, 220], [944, 220]];
    const located = placedMarkers(scene, item => points[Number(item.id.split(':')[1]) - 1], places)
        .filter(p => p.marker.glyph === 'motorway-exit');
    assert.deepEqual(located.map(p => [p.marker.exitNumber, p.x, p.lifted]), [['62', 526, false], ['1 Norte', 765, false], ['', 900, false]]);
});
test('BMW next exit prefers the matching link over a duplicate number or recycled link ID', () => {
    const { decodePois } = require('../../native/javi-carlab/navigation-nds-pois');
    const { placedMarkers } = require('../../native/javi-carlab/navigation-scene');
    const tile = tileId(13, 0, 0), coord = value => Math.round(value / 360 * 0x100000000);
    const entries = [[1, .001, 41], [2, .002, 42], [3, .01, 42], [4, .003, null]];
    const payload = Buffer.concat(entries.map(([id, longitude, link]) => {
        const name = Buffer.from('AP-7,62'), extra = link === null ? 0 : 8;
        const record = Buffer.alloc(20 + name.length + extra);
        record.writeUInt32LE(id, 0); record.writeUInt32LE(12 + name.length + extra, 4);
        record.writeUInt32LE(219 + (extra ? 0x80000000 : 0), 8);
        record.writeInt32LE(coord(longitude), 12); record.writeInt32LE(coord(.002), 16);
        if (extra) { record.writeUInt32LE(tile, 20); record.writeUInt32LE(link, 24); }
        name.copy(record, 20 + extra);
        return record;
    }));
    const places = decodePois(payload, [tile], 'exits.NDS').get(tile);
    const turn = { kind: 'branch', highwayExit: true, metres: 340, exitLinks: [{ tile, id: 42,
        from: { latitude: .002, longitude: .002 }, to: { latitude: .002, longitude: .0025 } }] };
    const state = { panel: 'none', camera: { zoom: 16.8 }, follow: true, nav: { state: 'active', instruction: turn } };
    const screen = marker => [575 + 160 * (Number(marker.id.split(':')[1]) - 1), 210];
    const draw = s => placedMarkers(s, screen, places).map(({ marker }) => [marker.id.split(':')[1], !!marker.guidedExit]);
    assert.equal(places.length, 4);
    assert.deepEqual(draw(state), [['2', true]]);
    assert.deepEqual(draw({ ...state, follow: false }), [['1', false]]);
    assert.deepEqual(draw({ ...state, nav: { ...state.nav, instruction: { ...turn, metres: 2000 } } }), [['1', false]]);
    assert.deepEqual(draw({ ...state, nav: { ...state.nav, instruction: { ...turn, exitLinks: [{ ...turn.exitLinks[0], id: 40 }] } } }), [['1', false]]);
    const node = { latitude: .002, longitude: .00202 };
    const continuation = { ...turn, exitPoint: node, exitLinks: [{ ...turn.exitLinks[0], id: 40 }] };
    assert.deepEqual(draw({ ...state, nav: { ...state.nav, instruction: continuation } }), [['2', true]]);
    assert.deepEqual(draw({ ...state, nav: { ...state.nav, instruction: { ...continuation, exitPoint: { ...node, longitude: .0022 } } } }), [['1', false]]);
    const destination = { position: { latitude: .002, longitude: .002 }, charging: false, final: true };
    const grouped = { ...state, nav: { ...state.nav, destinations: [destination] } };
    const nearDestination = placedMarkers(grouped, marker => marker.id ? screen(marker) : [735, 210], places);
    const active = nearDestination.find(p => p.marker.guidedExit);
    assert.ok(active);
    assert.equal(active.anchorX, 735);
    assert.ok(Math.abs(active.x - active.anchorX) >= 43);
});
test('BMW only labels a leisure POI as an amusement park inside its own BMD surface', () => {
    const { decodePois, amusementParkSurfaces, confirmAmusementParks } = require('../../native/javi-carlab/navigation-nds-pois');
    const { markers } = require('../../native/javi-carlab/navigation-scene');
    const entries = [
        ['Hidropark', 20060, .002, .002], ['Hidro Park', 20060, .0021, .0021],
        ['Kiosco El Parque', 20060, .0071, .0071], ['Punto en otro sector', 20060, .008, .008],
        ['Gasolinera', 12000, .007, .007]
    ];
    const coordinate = value => Math.round(value / 360 * 0x100000000);
    const payload = Buffer.concat(entries.map(([name, category, latitude, longitude], index) => {
        const bytes = Buffer.from(name), record = Buffer.alloc(20 + bytes.length);
        record.writeUInt32LE(index + 1, 0); record.writeUInt32LE(12 + bytes.length, 4);
        record.writeUInt32LE(category, 8);
        record.writeInt32LE(coordinate(longitude), 12); record.writeInt32LE(coordinate(latitude), 16);
        bytes.copy(record, 20);
        return record;
    }));
    const cell = tileId(13, 0, 0);
    const places = decodePois(payload, [cell], 'leisure.NDS').get(cell);
    const shape = (kind, a, b) => ({
        kind, points: [[a, a], [b, a], [a, b], [b, b]].map(([latitude, longitude]) => ({ latitude, longitude }))
    });
    const tiles = [[cell, { terrain: [shape('amusementPark', .001, .003), shape('park', .007, .0075),
        shape('amusementPark', .008, .008)] }],
    [tileId(11, 0, 0), { terrain: [shape('amusementPark', .006, .01)] }]];
    const confirmed = confirmAmusementParks(places, amusementParkSurfaces(tiles, [cell]));
    const scene = { panel: 'none', camera: { zoom: 16.8 } };
    assert.deepEqual(markers(scene, confirmed).map(point => [point.name, point.glyph, point.categoryLabel]), [
        ['Hidropark', 'amusement-park', 'Parque de atracciones'], ['Gasolinera', 'fuel', 'Gasolinera']
    ]);
    assert.deepEqual(markers({ ...scene, preferences: { 'poi-poi': false } }, confirmed)
        .map(point => point.name), ['Gasolinera']);
});

test('a visible park shares one title with its nearby BMW landmark and parking aliases', t => {
    const labels = createMapLabels();
    t.after(() => labels.clear());
    const cv = new Recorder(850, 430), drawn = [];
    cv.text = (text, x, y, size, color) => {
        if (color === day.label.ink || color === day.label.poi) drawn.push([text, x]);
    };
    cv.textWidth = text => text.length * 7;
    const park = { id: 'm:1', glyph: 'amusement-park', category: 20060, kind: 'poi', priority: 63,
        ambient: true, latitude: 38.54, longitude: -.094, name: 'Aqualandia' };
    const parking = { ...park, id: 'm:2', glyph: 'parking', category: 11030, kind: 'parking', priority: 72,
        longitude: -.0939 };
    const localName = { name: park.name, latitude: park.latitude, x: 470, longitude: -.09425 };
    const anotherName = { ...localName, x: 700, longitude: -.088 };
    const pins = [{ marker: parking, x: 450, y: 120, lifted: false },
        { marker: park, x: 225, y: 120, lifted: false }];
    const draw = obstacles => labels.draw(cv, [localName, anotherName], [], { x: 0, y: 0, w: 850, h: 430 },
        { screen: point => [point.x, 215] }, 17, false, obstacles, pins);
    draw([]);
    assert.deepEqual(drawn, [['Aqualandia', 225], ['Aqualandia', 700]]);
    labels.clear();
    drawn.length = 0;
    draw([{ x: 0, y: 0, w: 385, h: 260 }]);
    assert.deepEqual(drawn, [['Aqualandia', 470], ['Aqualandia', 700]]);
});

test('a nautical club and its parking share one title while distant names remain eligible', t => {
    const labels = createMapLabels();
    t.after(() => labels.clear());
    const cv = new Recorder(850, 430), drawn = [];
    cv.text = (text, x, y, size, color) => {
        if (color === day.label.poi) drawn.push(text);
    };
    cv.textWidth = text => text.length * 7;
    const club = { id: 'm:1', glyph: 'harbor', category: 20070, maritime: 'nautical-club', kind: 'poi', priority: 59,
        ambient: true, latitude: 38.83811, longitude: .11563, name: 'Club Nàutic de Dénia' };
    const parking = { ...club, id: 'm:2', glyph: 'parking', category: 11030, kind: 'parking', priority: 72,
        maritime: undefined, longitude: .1159, name: 'Club Nautico Denia' };
    const other = { ...parking, id: 'm:3', longitude: .118 };
    const pins = [{ marker: parking, x: 470, y: 120, lifted: false },
        { marker: club, x: 195, y: 120, lifted: false }, { marker: other, x: 735, y: 260, lifted: false }];
    const draw = obstacles => labels.draw(cv, [], [], { x: 0, y: 0, w: 850, h: 430 },
        {}, 17, false, obstacles, pins);
    draw([]);
    assert.deepEqual(drawn, ['Club Nàutic de Dénia', 'Club Nautico Denia']);
    labels.clear();
    drawn.length = 0;
    draw([{ x: 0, y: 0, w: 385, h: 340 }]);
    assert.deepEqual(drawn, ['Club Nautico Denia', 'Club Nautico Denia']);
});

test('BMW orders an exact grade-separated crossing without reordering adjacent junctions', () => {
    const { levelCrossings } = require('../../native/javi-carlab/navigation-road-crossings');
    const { drawMapRoads } = require('../../native/javi-carlab/navigation-map-roads');
    const { world, cameraProjection } = require('../../native/javi-carlab/navigation-map');
    const { roadStyles, day } = require('../../native/javi-carlab/map-style');
    const box = { x: 0, y: 0, w: 420, h: 300 }, middle = { longitude: -0.408, latitude: 39.5 };
    const at = (x, y) => ({ longitude: middle.longitude + x / 86100, latitude: middle.latitude + y / 111320 });
    const road = (kind, points, level) => ({ kind, points, levelPoints: [[1, level]] });
    const upper = road('collector', [at(-46, 0), at(0, 0), at(46, 0)], 8);
    const lower = road('arterial', [at(0, -46), at(0, 0), at(0, 46)], 0);
    const adjacent = road('local', [at(26, 34), at(26, 0)], 0);
    const parsed = item => {
        const points = item.points.map(p => ({ mercator: world(p, 0) }));
        const xs = points.map(p => p.mercator[0]), ys = points.map(p => p.mercator[1]);
        return { kind: item.kind, points, bounds: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
    };
    const left = parsed({ kind: upper.kind, points: upper.points.slice(0, 2) });
    const right = parsed({ kind: upper.kind, points: upper.points.slice(1) });
    const roads = [left, right, parsed(lower), parsed(adjacent)];
    const hints = levelCrossings(new Map([[629101683, [lower, upper]]]));
    assert.equal(hints.length, 1);
    assert.deepEqual(levelCrossings(new Map([[629101683, [lower, upper, adjacent]]])), hints,
        'a road without that interior vertex is not part of the grade crossing');
    const projected = cameraProjection({ ...middle, zoom: 18.4, viewport: box });
    const projection = { ...projected, overlaps: () => true };
    const styles = roadStyles(18.4, day);
    function paint(streets, crossings) {
        const lines = [];
        drawMapRoads({ line: (...args) => lines.push(args) }, box, projection, streets, styles, crossings);
        return lines;
    }
    const original = paint(roads);
    const ordered = paint(roads, hints);
    assert.deepEqual(ordered.slice(0, original.length), original);
    const overlay = ordered.slice(original.length);
    assert.ok(overlay.length >= 2, 'the upper path is found even across two BMD fragments');
    assert.equal(overlay.at(-1)[5], styles.collector.ink);
    assert.ok(overlay.every(([x, y, x2, y2]) => Math.max(Math.abs(x - x2), Math.abs(y - y2)) < 30));
    const { Canvas } = require('../../native/javi-carlab/vendor/kit_canvas');
    const ink = styles.collector.ink.slice(1).match(/../g).map(value => parseInt(value, 16)).concat(255);
    const nearby = parsed({ kind: upper.kind, points: [at(-46, 2), at(46, 2)] });
    for (const [streets, coordinate] of [[roads, middle], [roads.concat(nearby), at(0, 2)]]) {
        const canvas = new Canvas(box.w, box.h);
        drawMapRoads(canvas, box, projection, streets, styles, hints);
        const [centreX, centreY] = projected.screen(coordinate).map(Math.round);
        for (let x = centreX - 28; x <= centreX + 28; x++) {
            const index = (centreY * canvas.w + x) * 4;
            assert.deepEqual(Array.from(canvas.d.subarray(index, index + 4)), ink,
                'the casing leaves the interior of overlapping upper strokes uninterrupted');
        }
    }
    const missing = roads.filter(item => item.kind !== lower.kind);
    assert.deepEqual(paint(missing, hints), paint(missing), 'both visible roads must be present');
    const sameClass = levelCrossings(new Map([[629101683, [upper, { ...lower, kind: upper.kind }]]]));
    const joined = [parsed({ kind: upper.kind, points: upper.points.concat(lower.points) })];
    assert.deepEqual(paint(joined, sameClass), paint(joined), 'two directions of one displayed road cannot become a grade crossing');
    assert.deepEqual(levelCrossings(new Map([[629101683, [lower, { ...upper, levelPoints: [[1, 0]] }]]])), []);
});
test('BMW orders visible flyovers when either road has a vertex behind the perspective cut', () => {
    const { levelCrossings } = require('../../native/javi-carlab/navigation-road-crossings');
    const { drawMapRoads } = require('../../native/javi-carlab/navigation-map-roads');
    const { world, cameraProjection, streetPitch } = require('../../native/javi-carlab/navigation-map');
    const { roadStyles, day } = require('../../native/javi-carlab/map-style');
    const box = { x: 0, y: 0, w: 960, h: 496 };
    const middle = { longitude: -.408, latitude: 39.5 };
    const east = x => ({ ...middle, longitude: middle.longitude + x / 86100 });
    const north = y => ({ ...middle, latitude: middle.latitude + y / 111320 });
    const upper = { kind: 'collector', points: [east(-520), middle, east(520)], levelPoints: [[1, 8]] };
    const lower = { kind: 'arterial', points: [north(-520), middle, north(520)], levelPoints: [[1, 0]] };
    const hints = levelCrossings(new Map([[629101683, [lower, upper]]]));
    assert.equal(hints.length, 1);
    const roads = [upper, lower].map(road => ({ kind: road.kind,
        points: [road.points[0], road.points[2]].map(p => ({ mercator: world(p, 0) })) }));
    for (const road of roads) {
        const [a, b] = road.points.map(point => point.mercator);
        road.bounds = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
    }
    const { Canvas } = require('../../native/javi-carlab/vendor/kit_canvas');
    for (const [bearing, clippedRoad] of [[0, 1], [90, 0]]) {
        const projection = { ...cameraProjection({ ...middle, zoom: 19.2, perspective: true, pitch: streetPitch,
            streetView: true, viewport: box, bearing }), overlaps: () => true };
        assert.ok(roads[clippedRoad].points.some(point => !projection.screen(point)), 'the far endpoint is actually clipped');
        const styles = roadStyles(19.2, day);
        const draw = marks => {
            const lines = [];
            drawMapRoads({ line: (...args) => lines.push(args) }, box, projection, roads, styles, marks);
            return lines;
        };
        const base = draw();
        const ordered = draw(hints);
        assert.deepEqual(ordered.slice(0, base.length), base);
        assert.ok(ordered.length > base.length, 'the visible crossing retains its upper casing at heading ' + bearing);
        assert.equal(ordered.at(-1)[5], styles.collector.ink);
        const canvas = new Canvas(box.w, box.h);
        drawMapRoads(canvas, box, projection, roads, styles, hints);
        const [x, y] = projection.screen(middle).map(Math.round);
        const offset = (y * canvas.w + x) * 4;
        const upperInk = styles.collector.ink.slice(1).match(/../g).map(value => parseInt(value, 16)).concat(255);
        assert.deepEqual(Array.from(canvas.d.subarray(offset, offset + 4)), upperInk);
    }
});

test('a verified grade crossing stays visible when perspective flattens the angle', () => {
    const { levelCrossings } = require('../../native/javi-carlab/navigation-road-crossings');
    const { drawMapRoads } = require('../../native/javi-carlab/navigation-map-roads');
    const { world, cameraProjection } = require('../../native/javi-carlab/navigation-map');
    const { roadStyles, day } = require('../../native/javi-carlab/map-style');
    const { Canvas } = require('../../native/javi-carlab/vendor/kit_canvas');
    const box = { x: 0, y: 0, w: 1038, h: 464 }, site = { longitude: -.4, latitude: 39.5 };
    const at = (x, y) => ({ longitude: site.longitude + x / 86100, latitude: site.latitude + y / 111320 });
    const across = (kind, x, y, level) => ({ kind, points: [at(-x, -y), site, at(x, y)], levelPoints: [[1, level]] });
    const upper = across('collector', 110, 0, 8), lower = across('arterial', 75, 55, 0);
    const hints = levelCrossings(new Map([[629101683, [lower, upper]]]));
    assert.equal(hints.length, 1, 'BMW confirms different levels at an interior vertex');
    const roads = [upper, lower].map(road => {
        const points = [road.points[0], road.points[2]].map(p => ({ mercator: world(p, 0) }));
        const [a, b] = points.map(point => point.mercator);
        return { kind: road.kind, points, bounds: [Math.min(a[0], b[0]), Math.min(a[1], b[1]),
            Math.max(a[0], b[0]), Math.max(a[1], b[1])] };
    });
    const zoom = 19.2;
    const projection = { ...cameraProjection({ ...at(0, -260), zoom, perspective: true, pitch: 68,
        streetView: true, viewport: box, bearing: 0 }), overlaps: () => true };
    const [[a, b], [c, d]] = roads.map(road => road.points.map(projection.screen));
    const dx = d[0] - c[0], dy = d[1] - c[1];
    const sine = Math.abs((b[0] - a[0]) * dy - (b[1] - a[1]) * dx) /
        (Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.hypot(dx, dy));
    assert.ok(sine > 0 && sine < .26, 'the projected angle is below the old cutoff');
    const styles = roadStyles(zoom, day);
    const draw = marks => {
        const canvas = new Canvas(box.w, box.h);
        drawMapRoads(canvas, box, projection, roads, styles, marks);
        const [x, y] = projection.screen(site).map(Math.round);
        const at = (y * canvas.w + x) * 4;
        return Array.from(canvas.d.subarray(at, at + 4));
    };
    const upperInk = styles.collector.ink.slice(1).match(/../g).map(value => parseInt(value, 16)).concat(255);
    assert.deepEqual(draw(hints), upperInk);
    assert.notDeepEqual(draw([]), upperInk);
});

test('BMW orders crossings inside recorded intervals and rejects an unverified or conflicting level', () => {
    const { levelCrossings } = require('../../native/javi-carlab/navigation-road-crossings');
    const p = (longitude, latitude) => ({ longitude, latitude });
    const first = { kind: 'service', points: [p(-.005, 40), p(-.001, 40), p(.001, 40), p(.005, 40)],
        levelRanges: [[1, 2, 8]] };
    const second = { kind: 'local', points: [p(0, 39.998), p(0, 40), p(0, 40.002)], levelPoints: [[1, 0]] };
    const from = (a, b) => levelCrossings(new Map([[629101683, [a, b]]]));
    const result = from(first, second);
    assert.equal(result.length, 1, 'both segments of the point-marked road describe the same crossing');
    assert.equal(result[0].upper.kind, 'service');
    assert.deepEqual(result[0].upper.points, [first.points[1], p(0, 40), first.points[2]]);
    assert.deepEqual(from(first, { ...second, levelPoints: undefined }), []);
    assert.deepEqual(from({ ...first, levelRanges: [[1, 2, 8], [1, 2, -8]] }, second), []);
    assert.deepEqual(from({ ...first, levelRanges: [[0, 1, 8]] }, second), []);
    const vertex = { ...first, points: [p(-.005, 40), p(0, 40), p(.005, 40)],
        levelPoints: [[1, 8]], levelRanges: [[0, 2, -8]] };
    assert.deepEqual(from(vertex, second), [], 'an interval can invalidate a conflicting exact mark');

    const through = { ...second, levelPoints: undefined, points: [p(0, 39.998), p(0, 40.002)],
        levelRanges: [[0, 1, -8]] };
    assert.equal(from(first, through).length, 1, 'both spans can cross between existing vertices');
    assert.deepEqual(from(first, { ...through, points: [p(0, 40), p(0, 40.002)] }), [],
        'a road ending in this position is not a two-level crossing');
});

test('BMW local rail names distinguish metro and commuter stations under the existing filter', () => {
    const { markers } = require('../../native/javi-carlab/navigation-scene');
    const { localPoiStyle, localPoiColor } = require('../../native/javi-carlab/map-style');
    const names = ['Metro-Ciutat Arts i Ciències-Justícia', 'RENFE CERCANÍAS-Algemesí',
        'FEVE-Los Nietos Viejos', 'Elche', 'Metropolitano Sur'];
    const points = names.map((name, i) => ({ id: 'rail-' + i, category: 14050, name, latitude: 39.47, longitude: -.36 + i * .0003 }));
    const state = { panel: 'none', camera: { zoom: 17 } };
    const result = markers(state, points);
    assert.deepEqual(result.map(point => [point.glyph, point.categoryLabel, point.name]), [
        ['metro', 'Parada de metro o tranvía', names[0]],
        ['rail-station', 'Estación de Cercanías', names[1]],
        ['rail-station', 'Estación de ferrocarril', names[2]],
        ['rail-station', 'Estación de cercanías o metro', names[3]],
        ['rail-station', 'Estación de cercanías o metro', names[4]]
    ]);
    assert.equal(localPoiStyle({ category: 14080, name: names[0] }).glyph, 'rail-station', 'the native category still gates the name');
    assert.equal(localPoiColor('metro', false), localPoiColor('rail-station', false));
    assert.deepEqual(markers({ ...state, preferences: { 'poi-metro': false } }, points), []);
});

test('BMW outdoor records show named parks and reserves without treating beaches or shops as gardens', () => {
    const { decodePois } = require('../../native/javi-carlab/navigation-nds-pois');
    const { markers } = require('../../native/javi-carlab/navigation-scene');
    const { tileId } = require('../../native/javi-carlab/cockpit-nds-tiles');
    const names = ['Parque de Orriols', 'Parc Natural de la Serra Calderona', 'Jardines de Monforte',
        'Jardínes y Piscinas Juan Ballester', 'Platja Pobret', 'Parque Industrial', 'Parc Temàtic el Tossal',
        'Parque Nac. de Cabrera', 'P. Reg. Calblanque Mnt. Cenizas', 'Antiguos Jardines del Real Valencia'];
    const category = 20030, cell = tileId(13, 0, 0);
    const payload = Buffer.concat(names.map((name, i) => {
        const title = Buffer.from(name), record = Buffer.alloc(20 + title.length);
        record.writeUInt32LE(i + 1, 0);
        record.writeUInt32LE(12 + title.length, 4);
        record.writeUInt32LE(category, 8);
        title.copy(record, 20);
        return record;
    }));
    const outdoors = decodePois(payload, [cell], 'local.NDS').get(cell);
    assert.deepEqual(outdoors.map(point => [point.name, point.outdoor]), [
        [names[0], 'park'], [names[1], 'reserve'], [names[2], 'garden'], [names[7], 'reserve'],
        [names[8], 'reserve'], [names[9], 'garden']
    ]);
    const nearby = { panel: 'none', camera: { zoom: 17 } };
    assert.deepEqual(markers(nearby, outdoors).map(point => [point.glyph, point.categoryLabel]), [
        ['park', 'Parque'], ['park', 'Espacio natural protegido'], ['park', 'Jardín'], ['park', 'Espacio natural protegido'],
        ['park', 'Espacio natural protegido'], ['park', 'Jardín']
    ]);
    const farther = { ...nearby, camera: { zoom: 15.4 } };
    assert.deepEqual(markers(farther, outdoors).map(point => point.name), [names[1], names[7], names[8]]);
    assert.deepEqual(markers({ ...nearby, preferences: { 'poi-park': false } }, outdoors), []);
});

test('BMW outdoor links show a single selectable anchor even when the primary point is obscured', () => {
    const { decodePois } = require('../../native/javi-carlab/navigation-nds-pois');
    const { placedMarkers } = require('../../native/javi-carlab/navigation-scene');
    const packet = (id, parent) => {
        const title = Buffer.from('Parque de ensayo');
        const offset = parent ? 24 : 20;
        const record = Buffer.alloc(offset + title.length);
        record.writeUInt32LE(id, 0);
        record.writeUInt32LE(record.length - 8, 4);
        record.writeUInt32LE(20030 | (parent ? 0x20000000 : 0), 8);
        if (parent) record.writeUInt32LE(parent, 20);
        title.copy(record, offset);
        return record;
    };
    const cell = tileId(13, 0, 0);
    const points = decodePois(Buffer.concat([packet(2, 1), packet(3, 1), packet(1), packet(4)]), [cell], 'local.NDS').get(cell);
    const [closer, farther, primary, homonym] = points;
    assert.equal(closer.outdoorSite, primary.id);
    assert.equal(closer.facilityParent, undefined);
    assert.equal(homonym.outdoorSite, undefined);
    const screen = marker => ({ [primary.id]: [320, 160], [closer.id]: [530, 240],
        [farther.id]: [780, 210], [homonym.id]: [680, 350] })[marker.id];
    const state = { panel: 'none', camera: { zoom: 18.5 } };
    const place = (visible, overlays) => placedMarkers(state, screen, visible, overlays).map(point => point.marker);
    assert.deepEqual(place(points, []).map(marker => marker.id), [primary.id, homonym.id]);
    assert.deepEqual(place([closer, farther, homonym], []).map(marker => marker.id), [homonym.id, closer.id]);
    const covered = place(points, [{ x: 265, y: 120, w: 105, h: 90 }]);
    assert.deepEqual(covered.map(marker => marker.id), [homonym.id, closer.id]);
    assert.equal(covered[1].action, 'local-poi:' + closer.id);
    assert.equal(covered[1].secondaryAccess, undefined);
});

test('a linked BMW outdoor name needs land protection at its actual point before it can become a reserve pin', () => {
    const { decodePois, confirmProtectedSites } = require('../../native/javi-carlab/navigation-nds-pois');
    const { markers } = require('../../native/javi-carlab/navigation-scene');
    const token = (id, name, coord, relation) => {
        const title = Buffer.from(name), offset = relation ? 24 : 20;
        const entry = Buffer.alloc(offset + title.length);
        entry.writeUInt32LE(id, 0);
        entry.writeUInt32LE(entry.length - 8, 4);
        entry.writeUInt32LE(20030 | (relation ? 0x20000000 : 0), 8);
        entry.writeInt32LE(coord, 12);
        entry.writeInt32LE(coord, 16);
        if (relation) entry.writeUInt32LE(relation, 20);
        title.copy(entry, offset);
        return entry;
    };
    const cell = tileId(13, 0, 0), parent = tileId(11, 0, 0), name = 'Marjal de ensayo';
    const payload = Buffer.concat([token(1, name, 40000, 1), token(2, name, 160000, 1),
        token(3, 'Playa de ensayo', 40000, 3), token(4, 'Parque Industrial de ensayo', 40000, 4),
        token(5, 'Lugar no relacionado', 40000), token(6, 'Parque conocido', 40000)]);
    const points = decodePois(payload, [cell], 'local.NDS').get(cell);
    const [main, alternate, park] = points;
    assert.equal(points.length, 3);
    assert.ok(main.protectedCandidate && alternate.protectedCandidate);
    assert.equal(main.outdoorSite, undefined);
    assert.equal(alternate.outdoorSite, main.id);
    const surface = (kind, end) => ({ kind, points: [[0, 0], [end, 0], [0, end], [end, end]]
        .map(([latitude, longitude]) => ({ latitude, longitude })) });
    const fine = { terrain: [surface('land', .022), surface('protected', .008)] };
    const coarse = { terrain: [surface('protected', .022)] };
    assert.deepEqual(confirmProtectedSites(points, []), { points: [park], pending: [] });
    const terrain = [[cell, fine], [parent, coarse]];
    const confirmed = confirmProtectedSites(points, terrain);
    assert.deepEqual(confirmed.points.map(({ id, outdoor }) => [id, outdoor]), [[main.id, 'reserve'], [park.id, 'park']]);
    assert.deepEqual(confirmed.pending, []);
    assert.equal(main.outdoor, undefined, 'the cached point is classified again against the next terrain window');
    assert.deepEqual(confirmProtectedSites(points, [[cell, { terrain: [surface('land', .022)] }], [parent, coarse]]),
        { points: [park], pending: [] });
    const partial = confirmProtectedSites(points, [[cell, { terrain: [surface('land', .022)] }], [parent, coarse]], [cell]);
    assert.deepEqual(partial, { points: [park], pending: [main.id, alternate.id] },
        'a readable member is not enough to prove the whole tile at that detail');
    assert.deepEqual(confirmProtectedSites(points, [[parent, coarse]], [cell]), partial,
        'an interrupted tile without any bytes is also pending');
    const fallback = confirmProtectedSites(points, [[parent, coarse]]).points;
    assert.deepEqual(fallback.map(({ id, outdoor }) => [id, outdoor]),
        [[main.id, 'reserve'], [alternate.id, 'reserve'], [park.id, 'park']]);
    const state = { panel: 'none', camera: { zoom: 15.4 } };
    assert.equal(markers(state, fallback)[0].categoryLabel, 'Espacio natural protegido');
    assert.deepEqual(markers({ ...state, preferences: { 'poi-park': false } }, fallback), []);
});

test('each mapped BMW POI group has its own switch and hidden POIs cannot return as duplicate generic pins', () => {
    const { poiCategories, localPoiStyle, localPoiFilter } = require('../../native/javi-carlab/map-style');
    const { markers } = require('../../native/javi-carlab/navigation-scene');
    const codes = [11020, 11030, 11040, 12000, 13000, 14010, 14030, 14050, 14060, 14080,
        15030, 15060, 16020, 17020, 20020, 20040, 20050, 20060, 20070, 21010, 21060, 21070, 21080, 21090,
        { category: 219, exitNumber: '12' },
        { category: 20030, outdoor: 'park' },
        ...['beach', 'cove', 'viewpoint'].map(scenic => ({ category: 21090, scenic })),
        ...['harbor', 'nautical-club'].map(maritime => ({ category: 20070, maritime }))];
    const candidates = codes.map((code, index) => ({
        id: 'local-' + index, name: 'Lugar BMW ' + index, latitude: 40.4, longitude: -3.7 + index * .0004,
        ...(typeof code === 'number' ? { category: code } : code)
    }));
    const keys = candidates.map(point => localPoiFilter(localPoiStyle(point)));
    assert.deepEqual([...new Set(keys)].sort(), poiCategories.filter(key => key !== 'poi').sort());
    const defaults = Object.fromEntries(poiCategories.map(key => ['poi-' + key, true]));
    const state = { panel: 'none', camera: { zoom: 19 }, nav: { state: 'inactive' }, preferences: defaults };
    for (const key of new Set(keys)) {
        const filtered = markers({ ...state, preferences: { ...defaults, ['poi-' + key]: false } }, candidates);
        assert.deepEqual(filtered.map(point => point.id), candidates.filter((point, index) => keys[index] !== key).map(point => point.id));
    }
    const hospital = { ...candidates.find(point => point.category === 16020), name: 'Clínica del Mar' };
    const university = candidates.find(point => point.category === 15030);
    const overlay = ({ latitude, longitude, name }, id) => ({ id, latitude, longitude, name, type: 'poi' });
    const overlays = [overlay({ ...hospital, name: 'Clinica del Mar' }, 'bmw-hospital'),
        overlay(university, 'bmw-university'), overlay({ ...hospital, name: 'Biblioteca vecina' }, 'bmw-library')];
    const filtered = markers({ ...state, preferences: { 'poi-hospital': false, 'poi-poi': true }, mapPois: overlays },
        [hospital, university]);
    assert.deepEqual(filtered.map(point => [point.id, point.mapPoiId]),
        [['bmw-library', undefined], [university.id, 'bmw-university']]);
});
