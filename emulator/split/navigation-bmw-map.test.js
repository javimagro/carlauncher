'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createBmwMap, streetZoom } = require('../../native/javi-carlab/navigation-bmw-map');
const { createNavigationUI } = require('../../native/javi-carlab/navigation-ui');
const { drawNavigation } = require('../../native/javi-carlab/navigation-view');
const { cameraProjection, clipSegment, geo, world, fit } = require('../../native/javi-carlab/navigation-map');
const { tileId, tileOrigin, tileParents, tileCorners } = require('../../native/javi-carlab/cockpit-nds-tiles');
const { degrees } = require('../../native/javi-carlab/navigation-nds-mesh');
const { layout } = require('../../native/javi-carlab/aa-view');
const createSession = require('../../native/javi-carlab/drivehub-session');
const { map } = require('../../native/javi-carlab/drivehub-state');
const { Recorder, OP, pack, play, layerById } = require('../../native/javi-carlab/vendor/kit_record');
const { drawMapWait } = require('../../native/javi-carlab/panel-wait');
const { validate, createNavigation } = require('../../native/javi-carlab/navigation-model');
const styles = require('../../native/javi-carlab/map-style');

const location = { latitude: 40.41, longitude: -3.70 };
const nav = { state: 'inactive', theme: 'day', points: [], destinations: [], segments: [] };

function worker() {
    const child = new EventEmitter();
    child.requests = [];
    child.send = request => child.requests.push(request);
    child.kill = () => { child.killed = true; };
    return child;
}

function deliver(child) {
    const request = child.requests.at(-1), key = request.keys[0];
    child.emit('message', { seq: request.seq, version: 'test',
        tiles: [[key, [['linked', 40410000, -3703000, 40410000, -3697000]],
            [['urban', 40409000, -3702000, 40409000, -3698000, 40411000, -3702000],
                ['industrialCommercial', 40409900, -3700780, 40409900, -3700580, 40410100, -3700780],
                ['commercialArea', 40409900, -3700760, 40409900, -3700560, 40410100, -3700760],
                ['education', 40409900, -3700755, 40409900, -3700540, 40410100, -3700755],
                ['healthcare', 40409900, -3700750, 40409900, -3700520, 40410100, -3700750],
                ['square', 40409900, -3700748, 40409900, -3700518, 40410100, -3700748],
                ['gardenSquare', 40409900, -3700746, 40409900, -3700516, 40410100, -3700746],
                ['cemetery', 40409900, -3700740, 40409900, -3700510, 40410100, -3700740],
                ['animalPark', 40409900, -3700730, 40409900, -3700500, 40410100, -3700730],
                ['amusementPark', 40409900, -3700725, 40409900, -3700495, 40410100, -3700725],
                ['airfield', 40409900, -3700724, 40409900, -3700494, 40410100, -3700724],
                ['parkingArea', 40409900, -3700723, 40409900, -3700493, 40410100, -3700723],
                ['runway', 40409900, -3700722, 40409900, -3700492, 40410100, -3700722],
                ['beach', 40409900, -3700720, 40409900, -3700490, 40410100, -3700720],
                ['woodland', 40409900, -3700800, 40409900, -3700500, 40410100, -3700800],
                ['park', 40410050, -3700400, 40410050, -3700200, 40410200, -3700400],
                ['water', 40410000, -3700000, 40410000, -3699000, 40410500, -3700000],
                ['riverSurface', 40410005, -3700000, 40410005, -3699000, 40410070, -3700000],
                ['canal', 40410010, -3700000, 40410010, -3699000, 40410050, -3700000],
                ['protected', 40409900, -3700800, 40409900, -3700500, 40410100, -3700800]]]] });
}

test('the main map requests the whole regional view before its detailed fallback', t => {
    const child = worker(), engine = createBmwMap(() => {}, () => child);
    t.after(() => engine.close());
    const pose = { latitude: 39.327, longitude: -.48, zoom: 10.1, viewport: map };
    engine.update(pose, true, 1000);
    const wide = child.requests.at(-1), levels = wide.keys.map(key => tileOrigin(key).level);
    const count = levels.filter(level => level === 9).length;
    assert.ok(count > 1 && count < levels.length);
    assert.ok(wide.keys.length <= 64);
    assert.deepEqual(levels.slice(0, count), Array(count).fill(9));
    deliver(child);
    engine.update({ ...pose, zoom: 12.2 }, true, 1400);
    assert.ok(child.requests.at(-1).keys.every(key => tileOrigin(key).level === 11));
});

test('a map jump outside the current view asks for BMW tiles immediately and keeps nearby pans batched', t => {
    const child = worker(), engine = createBmwMap(() => {}, () => child);
    t.after(() => engine.close());
    const from = { ...location, zoom: 16, viewport: map }, next = { ...from, latitude: 38.84, longitude: .1057 };
    const cv = new Recorder(1960, 520);
    engine.update(from, true, 1000);
    deliver(child);
    engine.draw(cv, false, 1001);
    assert.equal(engine.status().ready, true);

    engine.update({ ...from, longitude: from.longitude + .00001 }, true, 1020);
    assert.equal(child.requests.length, 1, 'nearby camera updates still share a read window');

    engine.update(next, true, 1040);
    engine.draw(cv.reset(), false, 1040);
    assert.equal(child.requests.length, 2, 'a distant view must not wait for the local pan throttle');
    assert.equal(engine.status().loading, true);
    assert.equal(engine.status().ready, false);
    const request = child.requests.at(-1), key = request.keys[0];
    const [nw, ne, sw] = tileCorners(key);
    const raw = points => points.flatMap(point => [Math.round(point.latitude * 1e6), Math.round(point.longitude * 1e6)]);
    child.emit('message', { seq: request.seq, version: 'test',
        tiles: [[key, [], [['land', ...raw([nw, ne, sw])]]]] });
    engine.draw(cv.reset(), false, 1050);
    assert.equal(engine.status().ready, true);

    engine.update(from, true, 1080);
    engine.draw(cv.reset(), false, 1080);
    assert.equal(engine.status().ready, true, 'returning to cached coverage needs no waiting frame');
});

test('a long route overview uses level-seven BMW coverage and falls back without drawing duplicate roads', t => {
    const child = worker(), engine = createBmwMap(() => {}, () => child);
    t.after(() => engine.close());
    const endpoints = [{ latitude: 40.4168, longitude: -3.7038 }, { latitude: 38.8408, longitude: .1057 }];
    const viewport = require('../../native/javi-carlab/navigation-layout').viewport({ panel: 'route' });
    const pose = fit(endpoints, viewport);
    assert.equal(pose.zoom, 7);
    engine.update(pose, true, 1000);
    const request = child.requests.at(-1);
    assert.ok(request, 'the route overview requests BMW cartography below the manual zoom limit');
    const coarse = request.keys.filter(key => tileOrigin(key).level === 7);
    const detail = request.keys.filter(key => tileOrigin(key).level === 9);
    assert.ok(coarse.length && detail.length);
    assert.ok(request.keys.length <= 64);
    assert.deepEqual(request.keys.slice(0, coarse.length), coarse);
    const parent = key => tileParents(key, 7).at(-1);
    const first = detail[0], second = detail.find(key => parent(key) !== parent(first));
    assert.ok(second, 'the overview spans more than one coarse map cell');
    const makeTile = key => {
        const [nw, , sw, se] = tileCorners(key);
        const point = [Math.round((nw.latitude + sw.latitude) / 2 * 1e6)];
        const left = Math.round(sw.longitude * 1e6), right = Math.round(se.longitude * 1e6);
        const line = ['highway', ...point, left, ...point, right];
        const land = ['land', Math.round(nw.latitude * 1e6), left, Math.round(sw.latitude * 1e6), left,
            Math.round(se.latitude * 1e6), right];
        return [key, [line], [land]];
    };
    child.emit('message', { seq: request.seq, version: 'test', tiles: [parent(first), first, second].map(makeTile) });
    const cv = new Recorder(1960, 520), fill = pack(styles.roadStyles(pose.zoom, styles.day).highway.ink);
    engine.draw(cv, false);
    assert.equal(engine.status().ready, true);
    const words = Array.from(cv.words());
    assert.equal(words.filter(word => word === fill).length, 2,
        'the complete coarse road replaces the duplicate, and the uncovered region uses its detailed road');
    assert.ok(words.includes(pack(styles.day.overviewBackground)));
    assert.ok(words.includes(pack(styles.day.terrain.land)));
    assert.ok(!words.includes(pack(styles.day.terrain.sea)), 'a partial land mask does not fill the rest of the overview with sea');
});

test('zooming in retains the regional carriageway until BMW delivers the full-detail pair', t => {
    const child = worker(), engine = createBmwMap(() => {}, () => child);
    t.after(() => engine.close());
    const pose = { ...location, zoom: 10.8, viewport: map }, close = { ...pose, zoom: 12.2 };
    const cell = level => {
        const scale = 180 / (2 ** level);
        return tileId(level, Math.floor(location.longitude / scale), Math.floor(location.latitude / scale));
    };
    const highway = offset => ['highway', 40410000 + offset, -3728000, 40410000 + offset, -3672000];
    const send = (tile, lines) => child.emit('message', { seq: child.requests.at(-1).seq,
        version: 'test', tiles: [[tile, lines, []]] });
    const fillCount = zoom => {
        const cv = new Recorder(1960, 520), fill = pack(styles.roadStyles(zoom, styles.day).highway.ink);
        engine.draw(cv, false);
        return Array.from(cv.words()).filter(word => word === fill).length;
    };

    engine.update(pose, true, 1000);
    assert.ok(child.requests.at(-1).keys.includes(cell(9)));
    send(cell(9), [highway(0)]);
    assert.equal(fillCount(pose.zoom), 1);
    engine.update(close, true, 1300);
    assert.ok(child.requests.at(-1).keys.includes(cell(11)));
    assert.equal(fillCount(close.zoom), 1, 'show the cached regional line while the detailed reader is pending');
    child.emit('message', { seq: child.requests.at(-1).seq, unavailable: true });
    assert.equal(fillCount(close.zoom), 1, 'a temporary read failure keeps the same regional road');
    engine.update(close, true, 6700);
    send(cell(11), [highway(-135), highway(135)]);
    assert.equal(fillCount(close.zoom), 2, 'switch to the real pair without also painting the regional line');
});

test('switching from the full route to following reprojects the BMW overview until detail arrives', t => {
    const child = worker(), engine = createBmwMap(() => {}, () => child);
    t.after(() => engine.close());
    const position = { latitude: 40.37, longitude: -3.69 };
    const endpoints = [position, { latitude: 38.8408, longitude: .1057 }];
    const viewport = require('../../native/javi-carlab/navigation-layout').viewport({ panel: 'route' });
    const overview = fit(endpoints, viewport);
    const following = { ...position, zoom: 13.2, viewport: map, bearing: 25, pitch: 45, perspective: true };
    const cell = level => {
        const scale = 180 / (2 ** level);
        return tileId(level, Math.floor(position.longitude / scale), Math.floor(position.latitude / scale));
    };
    const highway = offset => ['highway', 40370000 + offset, -3713000, 40370000 + offset, -3668000];
    const land = ['land', 40382000, -3713000, 40355000, -3713000, 40355000, -3668000, 40382000, -3668000];
    const send = (tile, roads, terrain, version = 'test') => child.emit('message', {
        seq: child.requests.at(-1).seq, version, tiles: [[tile, roads, terrain]]
    });
    const frame = zoom => {
        const cv = new Recorder(1960, 520);
        engine.draw(cv, false);
        const roads = pack(styles.roadStyles(zoom, styles.day).highway.ink);
        const words = Array.from(cv.words());
        return { count: words.filter(word => word === roads).length, words };
    };

    engine.update(overview, true, 1000);
    assert.ok(child.requests.at(-1).keys.includes(cell(7)));
    send(cell(7), [highway(0)], [land]);
    assert.equal(frame(overview.zoom).count, 1);

    engine.update(following, true, 1300);
    const request = child.requests.at(-1);
    const detail = request.keys.find(key => key === cell(tileOrigin(key).level));
    assert.ok(detail && tileOrigin(detail).level > 9);
    const pending = frame(following.zoom);
    assert.equal(engine.status().ready, true, 'the overview provides terrain and a road in the new camera');
    assert.equal(pending.count, 1);
    assert.ok(pending.words.includes(pack(styles.day.terrain.land)));
    assert.ok(!pending.words.includes(pack(styles.day.terrain.sea)), 'a coarse land mask cannot classify missing coast');
    child.emit('message', { seq: request.seq, unavailable: true });
    assert.deepEqual(frame(following.zoom), pending, 'a failed read leaves the same map on screen');

    engine.update(following, true, 6700);
    send(detail, [highway(-1000), highway(1000)], [land]);
    assert.equal(frame(following.zoom).count, 2, 'the detailed carriageways replace the coarse road');

    engine.update(following, true, 67000);
    send(detail, [], [], 'new-product');
    assert.equal(frame(following.zoom).count, 0, 'a different map product cannot reuse the old coarse tile');
    assert.equal(engine.status().ready, false);
});

test('the main map redraws when a new set of tiles is selected after the camera stops moving', t => {
    const child = worker(), engine = createBmwMap(() => {}, () => child);
    t.after(() => engine.close());
    const wide = { ...location, zoom: 10.8, viewport: map }, close = { ...wide, zoom: 12.2 };
    engine.update(wide, true, 1000);
    const first = child.requests.at(-1);
    const spacing = 180 / (2 ** 11);
    const detail = tileId(11, Math.floor(location.longitude / spacing), Math.floor(location.latitude / spacing));
    const region = tileParents(detail).at(-1);
    const line = offset => ['highway', 40410000 + offset, -3728000, 40410000 + offset, -3672000];
    child.emit('message', { seq: first.seq, version: 'test',
        tiles: [[region, [line(0)], []], [detail, [line(-135), line(135)], []]] });
    const paint = () => {
        const cv = new Recorder(1960, 520);
        engine.draw(cv, false);
        return cv.words().length;
    };
    paint();
    engine.update(close, true, 1150);
    const early = paint();
    engine.update(close, true, 1300);
    assert.notEqual(paint(), early, 'the cached detail can redraw without another reply or another change of camera');
});

test('the main map fits a coastal locality around the visible BMW ferry stroke', t => {
    const child = worker(), vehicle = { location };
    const ui = createNavigationUI({ createNavigationMap: invalidate => createBmwMap(invalidate, () => child) }, () => {});
    t.after(() => ui.close());
    ui.update(nav, vehicle, true, 1000);
    const pose = { ...location, zoom: 12, viewport: map }, projection = cameraProjection(pose);
    ui.state.camera = pose;
    const lineY = map.y + 180;
    const point = x => geo(...projection.toWorld([map.x + x, lineY - (x - 760) * .027]), pose.zoom);
    const encoded = x => {
        const { latitude, longitude } = point(x);
        return [Math.round(latitude * 1e6), Math.round(longitude * 1e6)];
    };
    const request = child.requests[0];
    const label = { ...point(760), id: 8, region: 'map', kind: 'municipality', placeLevel: 7, name: 'Puerto' };
    const visible = ['ferry', ...encoded(640), ...encoded(map.w + 130)];
    const offscreen = ['ferry', ...encoded(map.w + 150), ...encoded(map.w + 250)];
    child.emit('message', { seq: request.seq, version: 'test',
        tiles: [[request.keys[0], [visible, offscreen], []]] });
    ui.tiles.update(pose, true, 1200);
    ui.tiles.names = () => [label];
    ui.tiles.streetNames = () => [{ id: 'map:ferry', kind: 'ferry', text: 'Travesía a la isla',
        points: [point(640), point(map.w + 130)] }];
    const cv = new Recorder(1960, 560), labels = [], crossings = [];
    cv.text = (text, x, baseline, size, color) => {
        if (text === label.name && color === styles.day.label.ink) labels.push([x, baseline - size * .29]);
        if (text === 'Travesía a la isla' && color === styles.day.label.muted) crossings.push(x);
    };
    const frame = now => {
        labels.length = crossings.length = 0;
        drawNavigation(cv.reset(), nav, vehicle, 1, now, ui);
        assert.equal(labels.length, 1);
        assert.equal(crossings.length, 1, 'keep the name of the ferry alongside its own line');
        return labels[0];
    };
    const labelCenter = frame(1300);
    assert.ok(Math.abs(labelCenter[1] - lineY) >= 20, 'use an alternative beside the ferry instead of crossing it');
    assert.deepEqual(frame(1350), labelCenter, 'do not move a legible label on a stationary frame');
    const pixels = ui.tiles.ferryPixels();
    assert.equal(pixels.segments.length, 1, 'keep only the segment with visible ink');
    assert.ok(pixels.segments[0][1][0] <= map.x + map.w, 'the collision geometry uses the rendering clip');
    assert.equal(ui.tiles.ferryPixels(), pixels, 'a stationary frame reuses the visible footprint');
});

test('the terrain request prioritises cells intersecting the tilted viewport across the date line', t => {
    const child = worker(), engine = createBmwMap(() => {}, () => child);
    t.after(() => engine.close());
    const pose = { latitude: 38, longitude: 179.99, zoom: 12.35, viewport: map, bearing: 25, pitch: 58, perspective: true };
    engine.update(pose, true, 1000);
    const request = child.requests[0], priority = request.viewPriority;
    assert.equal(request.viewZoom, pose.zoom);
    assert.ok(priority.length > 0 && priority.length < request.keys.length);
    assert.ok(priority.every(key => request.keys.includes(key)));
    const nearDateLine = priority.map(tileOrigin).map(tile => tile.x);
    assert.ok(nearDateLine.some(x => x > 0) && nearDateLine.some(x => x < 0));
    deliver(child);
    engine.update(pose, true, 1400);
    deliver(child);
    const count = child.requests.length;
    engine.update({ ...pose, longitude: pose.longitude + .000001 }, true, 1700);
    assert.equal(child.requests.length, count, 'a movement within the same tile window does not reload the terrain');
});

test('small gardens fade with projected area and adjacent tiles use the same opacity', t => {
    const child = worker(), engine = createBmwMap(() => {}, () => child);
    t.after(() => engine.close());
    const level = 13, spacing = 180 / (2 ** level);
    const x = Math.floor(location.longitude / spacing), y = Math.floor(location.latitude / spacing);
    const border = Math.round(x * spacing * 1e6), longitude = border / 1e6;
    const cv = new Recorder(1960, 520), pose = { ...location, longitude, viewport: map, zoom: 13.95 };
    const parkColor = pack(styles.day.terrain.park), forestColor = pack(styles.day.terrain.woodland);
    const alpha = (frame, color) => [...new Set(frame.filter(word => word >>> 8 === color >>> 8)
        .map(word => word & 255))];
    engine.update(pose, true, 1000);
    const request = child.requests.at(-1), west = tileId(level, x - 1, y), east = tileId(level, x, y);
    assert.ok(request.keys.includes(west) && request.keys.includes(east));
    const garden = [
        ['park', 40409930, border - 70, 40410070, border - 70, 40409930, border, 40410070, border],
        ['park', 40409930, border, 40410070, border, 40409930, border + 70, 40410070, border + 70]
    ];
    const forest = ['woodland', 40409000, border - 4000, 40413000, border - 4000, 40409000, border - 1000];
    child.emit('message', { seq: request.seq, version: 'test',
        tiles: [[west, [], [garden[0], forest]], [east, [], [garden[1]]]] });
    const frame = (zoom, perspective = false, latitude = location.latitude) => {
        engine.update({ ...pose, zoom, perspective, pitch: 60, latitude }, true, 1001);
        engine.draw(cv.reset(), false);
        return cv.words().slice();
    };
    const overview = frame(13.95);
    assert.deepEqual(alpha(overview, parkColor), []);
    assert.deepEqual(alpha(overview, forestColor), [255]);
    const middle = frame(15.85), intermediate = alpha(middle, parkColor);
    assert.equal(intermediate.length, 1);
    assert.ok(intermediate[0] > 0 && intermediate[0] < 255, 'the garden uses a single intermediate fill');
    assert.equal(middle.filter(word => word === ((parkColor & ~255) | intermediate[0]) >>> 0).length, 12,
        'both halves of the garden receive the same fill');
    const near = alpha(frame(16.2), parkColor);
    assert.equal(near.length, 1);
    assert.ok(near[0] > intermediate[0] && near[0] < 255);
    assert.deepEqual(alpha(frame(17), parkColor), [255]);
    const distant = alpha(frame(16.2, true, location.latitude - .004), parkColor);
    assert.ok(distant.length === 0 || distant[0] < near[0], 'perspective reduces the projected area');
});

test('supplemental BMW geometry is optional and a delayed reply cannot replace the next window', () => {
    const { createMapLoader } = require('../../native/javi-carlab/cockpit-map-loader');
    const first = 629101684, next = 629101685;
    const child = worker(), loader = createMapLoader({ start: () => child });
    const baseline = [['arterial', 39474000, -379600, 39475000, -379200]];
    const extra = [
        ['local', 39474300, -379400, 39474600, -379330, ['region:135', '']],
        ['local', 39474900, -379260, 39474600, -379330, ['', '', '', 'region:629101684:2']]
    ];
    try {
        loader.update([first], 1000, { viewRoads: true });
        const request = child.requests.at(-1);
        child.emit('message', { seq: request.seq, version: 'v1', tiles: [[first, baseline, []]] });
        assert.deepEqual(loader.roads([first]).map(r => r.kind), ['arterial']);
        child.emit('message', { seq: request.seq, version: 'v1', routingRoads: extra });
        assert.deepEqual(loader.roads([first]).map(r => r.kind), ['arterial', 'local', 'local']);
        child.emit('message', { seq: request.seq, version: 'v1', routingNames: [['region:135', 'Calle del ensayo']],
            nameOwners: [['region:629101684:2', ['region:135', '']]] });
        const named = loader.namedRoads([first]);
        assert.deepEqual(named.map(r => [r.text, r.points.length]), [['Calle del ensayo', 3]]);
        assert.deepEqual(named[0].points.map(point => point.mercator),
            [39474300, 39474600, 39474900].map((latitude, index) => world({ latitude: latitude / 1e6,
                longitude: (-379400 + 70 * index) / 1e6 }, 0)));
        loader.update([next], 2000, { viewRoads: true });
        const adjacent = child.requests.at(-1);
        child.emit('message', { seq: adjacent.seq, version: 'v1', tiles: [[next, baseline, []]] });
        child.emit('message', { seq: adjacent.seq, version: 'v1', routingRoads: extra });
        child.emit('message', { seq: adjacent.seq, version: 'v1', routingNames: [], nameOwners: [] });
        assert.deepEqual(loader.namedRoads([next]).map(r => [r.text, r.points.length]), [['Calle del ensayo', 3]]);
        loader.update([first, next], 3000, { viewRoads: true });
        const future = child.requests.at(-1);
        child.emit('message', { seq: future.seq, version: 'v2', tiles: [[next, baseline, []]] });
        child.emit('message', { seq: request.seq, version: 'v1', routingRoads: extra });
        child.emit('message', { seq: request.seq, version: 'v1', routingNames: [['region:135', 'Calle antigua']] });
        assert.deepEqual(loader.roads([next]).map(r => r.kind), ['arterial']);
        assert.deepEqual(loader.namedRoads([next]), []);
    } finally { loader.close(); }
});

test('Routing names retain their own junctions when the base names arrive later', t => {
    const { createMapLoader } = require('../../native/javi-carlab/cockpit-map-loader');
    const { labelJunctions } = require('../../native/javi-carlab/navigation-road-crossings');
    const { world } = require('../../native/javi-carlab/navigation-map');
    const child = worker(), loader = createMapLoader({ start: () => child });
    t.after(() => loader.close());
    const key = 629101684, ids = [key], flags = { viewRoads: true, names: true };
    const main = ['local', 39474000, -380000, 39474000, -379600, 39474000, -379350, 39474000, -379000, ['m:1']];
    const adjacent = ['local', 39474000, -379600, 39474500, -379600];
    const branch = ['local', 39474000, -379350, 39474500, -379350, ['', '', '', 'm:owner']];
    const base = [[key, [main, adjacent], []]];
    const mapNames = { mapNames: [], roadNames: [['m:1', 'Calle Norte']], labelJunctions: [[39474000, -379600]] };
    const routingNames = { routingNames: [['m:2', 'Calle Este']], nameOwners: [['m:owner', ['m:2', '']]],
        routingLabelJunctions: [[39474000, -379350]] };
    const send = (payload, version = 'v1', seq = child.requests.at(-1).seq) =>
        child.emit('message', { seq, version, ...payload });

    loader.update(ids, 0, flags);
    const first = child.requests.at(-1).seq;
    send({ tiles: base });
    send({ routingRoads: [branch] });
    send(routingNames);
    send(mapNames);
    const positions = (text) => loader.namedRoads(ids, true).find(road => road.text === text).junctions
        .map(point => point.mercator);
    const point = longitude => world({ latitude: 39.474, longitude }, 0);
    assert.deepEqual(positions('Calle Norte'), [point(-.3796), point(-.37935)]);
    assert.deepEqual(positions('Calle Este'), [point(-.37935)]);
    assert.deepEqual(labelJunctions(base.concat([[0, [branch]]]), ['m:2'], [39474000, -379350],
        new Map([['m:owner', 'm:2']])), routingNames.routingLabelJunctions,
        'the junction follows the name resolved from the neighbouring tile');

    loader.update(ids, 62000, flags);
    send({ tiles: base }, 'v2');
    send(mapNames, 'v2');
    send({ routingRoads: [] }, 'v2');
    send(routingNames, 'v1', first);
    assert.deepEqual(positions('Calle Norte'), [point(-.3796)]);
    assert.equal(loader.namedRoads(ids, true).some(road => road.text === 'Calle Este'), false);
});

test('the same map window retries incomplete Routing and accepts confirmed empty coverage', t => {
    const { createMapLoader } = require('../../native/javi-carlab/cockpit-map-loader');
    const child = worker(), loader = createMapLoader({ start: () => child });
    t.after(() => loader.close());
    const key = 629101684, ids = [key];
    const tiles = [[key, [['arterial', 39474000, -379600, 39475000, -379200]], []]];
    const roads = [['local', 39474300, -379400, 39474600, -379330]];
    const update = (now, names) => loader.update(ids, now, { viewRoads: true, names });
    const reply = (data) => child.emit('message', { seq: child.requests.at(-1).seq, version: 'v1', ...data });

    update(0, false);
    reply({ tiles });
    reply({ routingRoads: roads });
    update(1000, true);
    reply({ tiles });
    reply({ routingIncomplete: true });
    assert.deepEqual(loader.roads(ids).map(road => road.kind), ['arterial', 'local']);

    update(5999, true);
    assert.equal(child.requests.length, 2);
    update(6000, true);
    assert.equal(child.requests.length, 3);
    reply({ tiles });
    reply({ routingRoads: [] });
    assert.deepEqual(loader.roads(ids).map(road => road.kind), ['arterial']);
});

test('a partial Routing packet cannot erase a complete network for the same ordered window', t => {
    const { createMapLoader } = require('../../native/javi-carlab/cockpit-map-loader');
    const child = worker(), loader = createMapLoader({ start: () => child });
    t.after(() => loader.close());
    const ids = [629101684, 629101685];
    const tiles = [[ids[0], [['arterial', 39474000, -379600, 39475000, -379200]], []]];
    const roads = [
        ['local', 39474300, -379400, 39474600, -379330, ['member:135']],
        ['local', 39474600, -379330, 39474900, -379260, ['member:136']]
    ];
    const crossing = [{ point: [39474600, -379330], levels: [0, 1] }];
    const send = (data, version = 'v1') => child.emit('message', { seq: child.requests.at(-1).seq, version, ...data });
    const load = (now, settings, keys = ids, version = 'v1') => {
        loader.update(keys, now, { viewRoads: true, ...settings });
        send({ tiles }, version);
    };

    load(0, {});
    send({ routingRoads: roads.slice(0, 1), routingIncomplete: true, routingRevision: 1 });
    assert.equal(loader.roads(ids).length, 2, 'an initial partial packet contributes its verified streets');
    load(5000, {});
    send({ routingRoads: roads, crossings: crossing, routingRevision: 2, routingIncomplete: true });
    load(10000, {});
    send({ routingUnchanged: true, routingRevision: 2 });
    const confirmed = loader.roads(ids);
    assert.equal(confirmed.length, 3);

    load(11000, { names: true });
    send({ routingRoads: roads.slice(0, 1), routingIncomplete: true, routingRevision: 4 });
    assert.strictEqual(loader.roads(ids), confirmed);
    assert.strictEqual(loader.crossings(), crossing);
    loader.update(ids, 15999, { viewRoads: true, names: true });
    assert.equal(child.requests.length, 4);
    load(16000, { names: true });
    assert.equal(child.requests.at(-1).knownRouting, 2);
    send({ routingRoads: roads, crossings: crossing, routingRevision: 5 });

    const moved = [ids[1], 629101686];
    load(18000, { names: true }, moved);
    send({ routingRoads: [], routingIncomplete: true, routingRevision: 6 });
    assert.deepEqual(loader.roads(moved), [], 'a different selection receives its own provisional coverage');

    load(22000, { names: true }, ids, 'v2');
    send({ routingRoads: [], routingIncomplete: true, routingRevision: 7 }, 'v2');
    assert.equal(loader.roads(ids).length, 1, 'a new product cannot keep old supplementary streets');
});

test('the main map reuses the road selection across equivalent windows and terrain updates', t => {
    const { createMapLoader } = require('../../native/javi-carlab/cockpit-map-loader');
    const child = worker(), loader = createMapLoader({ start: () => child });
    t.after(() => loader.close());
    const key = tileId(13, 0, 0), other = tileId(13, 1, 0), keys = [key, other];
    const bmd = [['trunk', 1000, 2000, 1000, 7000]], sibling = [['trunk', 1000, 25000, 1000, 29000]];
    const land = [['urban', 800, 2000, 800, 7000, 1400, 2000]];
    const routing = [['local', 1400, 2000, 1400, 7000]];
    const options = { viewRoads: true, names: true };
    const send = (data, version = 'v1') => child.emit('message', { seq: child.requests.at(-1).seq, version, ...data });
    loader.update(keys, 0, options);
    send({ tiles: [[key, bmd, []], [other, sibling, []]] });
    const first = loader.roads(keys), reversed = [other, key];
    assert.deepEqual(first.map(road => road.kind), ['trunk', 'trunk']);
    assert.strictEqual(loader.roads(keys.slice()), first);
    assert.deepEqual(loader.roads(reversed), [first[1], first[0]], 'the selection follows the requested paint order');
    const selected = loader.roads(keys.slice());

    loader.update(keys, 200, { ...options, roadNameCentre: [0, 2000] });
    send({ tiles: [[key, [], land], [other, [], []]] });
    assert.ok(loader.terrain(keys).some(tile => tile.terrain.length));
    assert.strictEqual(loader.roads(keys), selected, 'a terrain update must keep the prepared roads');

    send({ routingRoads: routing, routingRevision: 1 });
    const supplemented = loader.roads(keys);
    assert.deepEqual(supplemented.map(road => road.kind), ['trunk', 'trunk', 'local']);
    assert.strictEqual(loader.roads(keys.slice()), supplemented);
    loader.update(keys, 500, { ...options, roadNameCentre: [0, 4000] });
    send({ tiles: [[key, bmd, land]] }, 'v2');
    assert.deepEqual(loader.roads(keys).map(road => road.kind), ['trunk']);
    assert.notStrictEqual(loader.roads(keys)[0], first[0]);
});

test('a same-product Routing update redraws roads and reuses the recorded ground', t => {
    const child = worker(), bmw = createBmwMap(() => {}, () => child);
    t.after(() => bmw.close());
    const camera = { ...location, zoom: 17.4, viewport: map }, cv = new Recorder(1100, 536);
    const line = t.mock.method(Recorder.prototype, 'line');
    const strip = t.mock.method(Recorder.prototype, 'triangleStrip');
    const routing = [['local', 40410000, -3702000, 40410000, -3700800, ['member:135', '']]];
    const send = (request, data, version = 'test') => child.emit('message', { seq: request.seq, version, ...data });
    const baseRoads = [['linked', 40410000, -3703000, 40410000, -3697000]];
    const land = [['urban', 40409000, -3702000, 40409000, -3698000, 40411000, -3702000]];
    const sendTiles = (request, roads) => send(request, { tiles: [[request.keys[0], roads, land, true, 'road-content'],
        [request.keys[1], [], land]] });
    bmw.update(camera, true, 0);
    const first = child.requests.at(-1);
    sendTiles(first, baseRoads);
    bmw.draw(cv.reset(), false);
    const withoutRouting = cv.words().slice(), drawnGround = strip.mock.calls.length;
    assert.ok(drawnGround > 0);
    send(first, { routingRoads: routing, routingRevision: first.seq });
    bmw.draw(cv.reset(), false);
    const baseline = cv.words().slice(), drawn = line.mock.calls.length;
    assert.ok(drawn > 0);
    assert.notDeepEqual(baseline, withoutRouting);
    assert.equal(strip.mock.calls.length, drawnGround, 'late Routing data does not project the same terrain again');

    bmw.update(camera, true, 1000);
    const update = child.requests.at(-1);
    assert.notEqual(update.seq, first.seq);
    assert.equal(update.knownRouting, first.seq);
    assert.equal(update.knownRoads.version, 'test');
    assert.ok(update.knownRoads.entries.some(([key, signature]) => key === first.keys[0] && signature === 'road-content'));
    sendTiles(update, []);
    send(update, { routingUnchanged: true, routingRevision: first.seq });
    send(update, { routingNames: [['member:135', 'Calle del ensayo']] });
    bmw.draw(cv.reset(), false);
    assert.deepEqual(cv.words(), baseline);
    assert.equal(line.mock.calls.length, drawn, 'a label refresh does not record the same roads again');
    assert.ok(bmw.streetNames().some(street => street.text === 'Calle del ensayo'));

    bmw.update(camera, true, 62000);
    const renewal = child.requests.at(-1);
    sendTiles(renewal, []);
    send(renewal, { routingRoads: [], routingRevision: renewal.seq });
    bmw.draw(cv.reset(), false);
    assert.ok(line.mock.calls.length > drawn, 'removing previously confirmed geometry records a new map');
    assert.deepEqual(cv.words(), withoutRouting);
    assert.equal(strip.mock.calls.length, drawnGround);

    bmw.draw(cv.reset(), true);
    assert.ok(strip.mock.calls.length > drawnGround, 'a theme change still redraws the terrain');
});

test('panning to an uncached map keeps the same request while its initial terrain is still loading', t => {
    const child = worker(), bmw = createBmwMap(() => {}, () => child), cv = new Recorder(1100, 536);
    t.after(() => bmw.close());
    const start = { ...location, zoom: 14.5, viewport: map }, next = { ...start, longitude: 2.73, latitude: 39.538 };
    bmw.update(start, true, 0);
    deliver(child);
    bmw.draw(cv.reset(), false);
    assert.ok(bmw.status().ready);
    bmw.update(next, true, 1000);
    const opening = child.requests.at(-1);
    assert.equal(opening.names, true);
    bmw.draw(cv.reset(), false);
    assert.equal(bmw.status().ready, false);
    bmw.update(next, true, 1300);
    const land = [['land', 39537800, 2729800, 39538200, 2729800, 39537800, 2730200]];
    child.emit('message', { seq: opening.seq, version: 'test', tiles: [[opening.keys[0], [], land]] });
    assert.equal(child.requests.length, 2);
    bmw.draw(cv.reset(), false);
    assert.ok(bmw.status().ready);
});

test('a map refresh with unknown road acknowledgements retries without changing the displayed coverage', t => {
    const { createMapLoader } = require('../../native/javi-carlab/cockpit-map-loader');
    const child = worker(), loader = createMapLoader({ start: () => child });
    t.after(() => loader.close());
    const key = 629101684, ids = [key];
    const base = [['arterial', 39474000, -379600, 39475000, -379200]];
    const routing = [['local', 39474300, -379400, 39474600, -379330]];
    const update = (now, names) => loader.update(ids, now, { viewRoads: true, names });
    const reply = data => child.emit('message', { seq: child.requests.at(-1).seq, version: 'v1', ...data });
    update(0, false);
    reply({ tiles: [[key, base, [], true, 'first']] });
    reply({ routingRoads: routing, routingRevision: 1 });
    const before = loader.roads(ids);

    update(1000, true);
    reply({ tiles: [[key, [], [], true, 'unknown']] });
    reply({ routingUnchanged: true, routingRevision: 98 });
    assert.equal(loader.roads(ids), before);
    update(5999, true);
    assert.equal(child.requests.length, 2);
    update(6000, true);
    assert.equal(child.requests.length, 3);
    assert.deepEqual(child.requests[2].knownRoads.entries, [[key, 'first']]);
    assert.equal(child.requests[2].knownRouting, undefined);
    reply({ tiles: [[key, base.map(line => ['trunk', ...line.slice(1)]), [], true, 'second']] });
    reply({ routingRoads: [], routingRevision: 3 });
    assert.deepEqual(loader.roads(ids).map(road => road.kind), ['trunk']);
});

test('BMW relief survives a label refresh or an incomplete read and expires with the map product', t => {
    const { createMapLoader } = require('../../native/javi-carlab/cockpit-map-loader');
    const child = worker(), loader = createMapLoader({ start: () => child });
    t.after(() => loader.close());
    const { packReliefMeshes } = require('../../native/javi-carlab/navigation-relief-packet');
    const ids = [tileId(15, -674, 7356)], cell = tileId(11, -43, 459);
    const relief = packReliefMeshes([{ points: [[-44000000, 480000000, 10000],
        [-43980000, 480000000, 18000], [-44000000, 480020000, 15000]], indices: [0, 1, 2] }]);
    const layers = { viewRoads: true, relief: [cell] };
    const update = (now, extra) => {
        loader.update(ids, now, { ...layers, ...extra });
        return child.requests.at(-1);
    };
    const reply = (request, data, version = 'v1') => child.emit('message', {
        seq: request.seq, tiles: [[ids[0], [['arterial', 40410000, -3703000, 40410000, -3697000]], []]],
        version, ...data
    });

    const initial = update(0);
    reply(initial, { relief, reliefSignature: String(cell) });
    const retained = loader.relief();
    assert.equal(retained[0].faces.length, 1);
    const labels = update(1000, { names: true });
    assert.deepEqual(labels.knownRelief, { version: 'v1', signature: String(cell) });
    reply(labels, { reliefSignature: String(cell) });
    assert.equal(loader.relief(), retained);
    const partial = update(2000, { names: true, roadNameCentre: [40410000, -3700000] });
    reply(partial, { relief: [], reliefIncomplete: true });
    assert.equal(loader.relief(), retained);
    assert.equal(update(6900, { names: true, roadNameCentre: [40410000, -3700000] }), partial);
    const retry = update(7000, { names: true, roadNameCentre: [40410000, -3700000] });
    assert.notEqual(retry, partial);
    reply(retry, { relief: ['truncated'], reliefSignature: 'changed' });
    assert.equal(loader.relief(), retained);
    const replacement = update(8000);
    assert.deepEqual(replacement.knownRelief, { version: 'v1', signature: String(cell) });
    reply(replacement, { relief: [], reliefSignature: '' }, 'v2');
    assert.deepEqual(loader.relief(), []);
    assert.deepEqual(update(9000, { names: true }).knownRelief, { version: 'v2', signature: '' });
});

test('the first detailed roads stay visible while the deferred buildings are read and retried', t => {
    const { createMapLoader } = require('../../native/javi-carlab/cockpit-map-loader');
    const child = worker(), loader = createMapLoader({ start: () => child });
    t.after(() => loader.close());
    const keys = [629101684], elsewhere = [629101700];
    const road = ['arterial', 40410000, -3703000, 40410000, -3697000];
    const update = (modelView, now, ids = keys) => loader.update(ids, now, {
        viewRoads: true, models: true, modelCamera: { ...location, bearing: modelView * 25, pitch: 65, zoom: 17 }, modelView
    });
    const geometry = (request, payload) => child.emit('message', {
        seq: request.seq, version: 'v1', tiles: [[request.keys[0], [road], []]], ...payload
    });
    const model = (request, payload) => child.emit('message', { seq: request.seq, version: 'v1', modelRefresh: true, ...payload });

    update(1, 1000);
    const original = child.requests.at(-1);
    assert.equal(original.deferModels, true);
    geometry(original, { modelsDeferred: true });
    assert.equal(loader.roads(keys).length, 1);
    assert.deepEqual(loader.models(), []);
    update(1, 1300);
    const initial = child.requests.at(-1);
    assert.equal(initial.modelsOnly, true);
    assert.equal(initial.modelCamera.bearing, 25);
    update(2, 1700);
    assert.equal(child.requests.at(-1), initial, 'the source keeps at most one building read in flight');
    model(initial, { models: [{ id: 'obsolete' }], modelSignature: 'obsolete' });
    assert.deepEqual(loader.models(), []);
    update(2, 2300);
    const active = child.requests.at(-1);
    assert.equal(active.modelCamera.bearing, 50);
    model(active, {});
    update(2, 7299);
    assert.equal(child.requests.at(-1), active, 'a failed request does not retry each frame');
    update(2, 7300);
    const retry = child.requests.at(-1), revision = loader.revision();
    assert.equal(retry.modelsOnly, true, 'retrying buildings does not reload the roads');
    assert.equal(loader.roads(keys).length, 1);
    const models = [{ id: 'building' }];
    model(retry, { models, modelSignature: 'buildings', modelsIncomplete: true, modelsLimited: false });
    assert.equal(loader.models(), models);
    assert.equal(loader.revision(), revision);
    update(2, 12300);
    const confirm = child.requests.at(-1);
    assert.notEqual(confirm, retry);
    assert.equal(confirm.modelSignature, 'buildings');
    model(confirm, { modelsUnchanged: true, modelSignature: 'buildings', modelsLimited: false });
    update(2, 17500);
    assert.equal(child.requests.at(-1), confirm, 'a completed read can confirm the same selection without retrying again');
    update(3, 18000, elsewhere);
    assert.equal(child.requests.at(-1).deferModels, undefined, 'the loaded branch can reuse its initial model state');
});

test('a change of model view refreshes only the limited 3D selection and rejects an obsolete reply', t => {
    const { createMapLoader } = require('../../native/javi-carlab/cockpit-map-loader');
    const child = worker(), loader = createMapLoader({ start: () => child });
    t.after(() => loader.close());
    const keys = [629101684], elsewhere = [629101700];
    const camera = bearing => ({ ...location, bearing, pitch: 65, perspective: true, zoom: 17 });
    const terrain = [['arterial', 40410000, -3703000, 40410000, -3697000]];
    const update = (modelView, now, ids = keys) =>
        loader.update(ids, now, { viewRoads: true, models: true, modelCamera: camera(modelView * 25), modelView });

    update(1, 1000);
    const original = child.requests.at(-1), models = [{ id: 'initial' }];
    child.emit('message', { seq: original.seq, version: 'v1', tiles: [[keys[0], terrain, []]],
        models, modelsLimited: true, modelSignature: 'initial' });
    const revision = loader.revision(), roads = loader.roads(keys);
    update(1, 1300);
    assert.equal(child.requests.length, 1);

    update(2, 1900);
    const refresh = child.requests.at(-1);
    assert.equal(refresh.modelsOnly, true);
    assert.equal(refresh.modelCamera.bearing, 50);
    assert.equal(loader.models(), models, 'the previous selection remains visible during the read');
    update(3, 2200);
    child.emit('message', { seq: refresh.seq, version: 'v1', modelRefresh: true, models: [{ id: 'obsolete' }],
        modelsLimited: true, modelSignature: 'obsolete' });
    assert.equal(loader.models(), models);
    update(3, 3000);
    const next = child.requests.at(-1), replacement = [{ id: 'new' }];
    assert.notEqual(next, refresh);
    child.emit('message', { seq: next.seq, version: 'v1', modelRefresh: true, models: replacement,
        modelsLimited: true, modelSignature: 'new' });
    assert.equal(loader.models(), replacement);
    assert.equal(loader.revision(), revision, 'model refresh does not invalidate geographic data');
    assert.equal(loader.roads(keys), roads);

    const modelRevision = loader.modelRevision();
    update(4, 4000);
    const repeated = child.requests.at(-1);
    assert.equal(repeated.modelSignature, 'new');
    child.emit('message', { seq: repeated.seq, version: 'v1', modelRefresh: true, modelsUnchanged: true,
        modelsLimited: true, modelSignature: 'new' });
    assert.equal(loader.modelRevision(), modelRevision);
    assert.equal(loader.models(), replacement, 'the same selection reuses the already prepared meshes');
    update(5, 5000);
    const incomplete = child.requests.at(-1);
    child.emit('message', { seq: incomplete.seq, version: 'v1', modelRefresh: true, models: [],
        modelsLimited: true, modelsIncomplete: true, modelSignature: '' });
    assert.equal(loader.models(), replacement, 'a partial model read keeps the last valid selection');

    update(6, 6000);
    const failed = child.requests.at(-1);
    child.emit('message', { seq: failed.seq, version: 'v1', modelRefresh: true });
    update(6, 7000);
    assert.equal(child.requests.at(-1), failed, 'a failed model read does not loop for a stationary view');

    update(7, 8000);
    const onTurn = child.requests.at(-1);
    update(8, 8300, elsewhere);
    const onMove = child.requests.at(-1);
    assert.notEqual(onTurn, onMove, 'a pending model read does not block the base map');
    assert.deepEqual(onMove.keys, elsewhere);
    assert.equal(onMove.modelsOnly, undefined);
    child.emit('message', { seq: onMove.seq, version: 'v1', tiles: [[elsewhere[0], terrain, []]],
        models: [{ id: 'elsewhere' }], modelsLimited: false, modelSignature: 'elsewhere' });
    child.emit('message', { seq: onTurn.seq, version: 'v1', modelRefresh: true, models,
        modelsLimited: true, modelSignature: 'initial' });
    assert.equal(loader.models()[0].id, 'elsewhere');
    update(9, 9200, elsewhere);
    assert.equal(child.requests.at(-1), onMove, 'a complete selection needs no read on a camera change');
});

test('BMW panel loads local roads by GPS, keeps day/night geometry and returns to the car after a pan', (t) => {
    const child = worker();
    const ui = createNavigationUI({ createNavigationMap: invalidate => createBmwMap(invalidate, () => child) }, () => {});
    t.after(() => ui.close());
    const vehicle = { location };
    ui.update(nav, {}, true, 0);
    assert.equal(ui.tiles.status().issue, 'Esperando posición GPS del coche');
    ui.update(nav, vehicle, true, 1000);
    assert.equal(ui.tiles.status().loading, true);
    assert.equal(child.requests.length, 1);
    assert.ok(child.requests[0].keys.length <= 64);
    assert.equal(child.requests[0].landCover, true);
    deliver(child);
    assert.equal(ui.state.camera.zoom, streetZoom);
    assert.equal(ui.state.camera.perspective, true);
    const projection = cameraProjection(ui.state.camera);
    const [x, y] = projection.screen(location);
    assert.equal(x, map.x + map.w / 2);
    assert.ok(Math.abs((y - map.y) / map.h - .765) < .001);
    const across100m = { ...location, longitude: location.longitude + 100 / (111319.49 * Math.cos(location.latitude * Math.PI / 180)) };
    assert.ok(Math.abs(projection.screen(across100m)[0] - x - 250) < 12);
    const frame = mode => {
        const cv = new Recorder(1960, 520);
        drawNavigation(cv, { ...nav, theme: mode }, vehicle, 1, 2000, ui);
        assert.equal(ui.tiles.status().ready, true);
        assert.ok([...cv.layersUsed].some(id => layerById.get(id).words.includes(pack('#FC681D'))), 'the frame draws the orange arrow by default');
        assert.ok([...cv.layersUsed].some(id => layerById.get(id).words.includes(pack('#FF8438'))), 'the perspective button draws the bevelled arrow');
        const vertical = ui.state.buttons.filter(button => button.x === map.x + 12);
        assert.equal(vertical.length, 6);
        vertical.forEach((button, index) => {
            assert.equal(button.w, 60); assert.equal(button.h, 60);
            assert.ok(button.y + button.h <= (index + 1 < vertical.length ? vertical[index + 1].y : map.y + map.h));
        });
        return cv.words();
    };
    const day = frame('day');
    assert.ok(day.includes(pack('#D6E1E9')));
    assert.ok(day.includes(pack('#A5B6C1')));
    assert.ok(day.includes(pack([238, 245, 248, 28])));
    const night = frame('night');
    assert.ok(night.includes(pack('#536A80')));
    for (const [words, { terrain }] of [[day, styles.day], [night, styles.night]]) {
        const layers = ['land', 'protected', 'urban', 'industrialCommercial', 'commercialArea',
            'education', 'healthcare', 'square', 'woodland', 'park', 'gardenSquare', 'cemetery', 'animalPark', 'amusementPark',
            'airfield', 'parkingArea', 'runway', 'beach', 'water', 'riverSurface', 'canal'];
        const order = layers.map(kind => words.indexOf(pack(terrain[kind])));
        assert.ok(order.every((index, i) => index >= 0 && (!i || index > order[i - 1])));
    }
    assert.equal(child.requests.length, 1);
    const centre = [map.x + map.w / 2, map.y + map.h / 2];
    ui.touch('down', ...centre);
    ui.touch('move', centre[0] + 70, centre[1]);
    ui.touch('up', centre[0] + 70, centre[1]);
    assert.ok(ui.state.camera.longitude < location.longitude);
    ui.activate('center');
    ui.update(nav, vehicle, true, 2100);
    assert.ok(ui.state.camera.longitude < location.longitude);
    ui.update(nav, vehicle, true, 2750);
    assert.equal(ui.state.camera.longitude, location.longitude);
    ui.activate('zoom-in');
    ui.update(nav, vehicle, true, 2800);
    assert.equal(ui.state.camera.zoom, streetZoom);
    ui.update(nav, vehicle, true, 3020);
    assert.equal(ui.state.camera.zoom, streetZoom + .5);
    assert.equal(ui.animating(), true);
    ui.update(nav, vehicle, true, 3240);
    assert.equal(ui.state.camera.zoom, streetZoom + 1);
    assert.equal(ui.animating(), false);
    ui.activate('zoom-out');
    ui.update(nav, vehicle, false, 3250);
    assert.equal(ui.animating(), false);
});

test('terrain culling keeps strips crossing the rotated viewport and omits distant meshes', t => {
    const child = worker(), tiles = createBmwMap(() => {}, () => child);
    t.after(() => tiles.close());
    const camera = { ...location, zoom: 16.4, bearing: 49, perspective: true, pitch: 60, viewport: map };
    tiles.update(camera, true, 1000);
    const { seq, keys } = child.requests[0];
    const projection = cameraProjection(camera);
    const mesh = (kind, corners) => [kind].concat(...corners.map(screen => {
        const { longitude, latitude } = geo(...projection.toWorld(screen), camera.zoom);
        return [Math.round(latitude * 1e6), Math.round(longitude * 1e6)];
    }));
    const x = map.x, y = map.y;
    const crossing = mesh('urban', [[x - 120, y + 100], [x + map.w + 120, y + 55], [x + map.w * .6, y + map.h + 46]]);
    const distant = mesh('park', [[x - 460, y + 20], [x - 430, y + 20], [x - 400, y + 140]]);
    child.emit('message', { seq, version: 'test', tiles: [[keys[0], [], [crossing, distant]]] });
    const cv = new Recorder(1960, 520);
    tiles.draw(cv, false);
    assert.ok(tiles.status().ready);
    assert.ok(cv.words().includes(pack(styles.day.terrain.urban)));
    assert.ok(!cv.words().includes(pack(styles.day.terrain.park)));
});

test('an incomplete child terrain mask preserves the parent before the coastline is known', t => {
    const { Canvas } = require('../../native/javi-carlab/vendor/kit_canvas');
    const child = worker(), engine = createBmwMap(() => {}, () => child);
    t.after(() => engine.close());
    const level = 15, step = 180 / (2 ** level);
    const x = Math.floor(location.longitude / step), y = Math.floor(location.latitude / step);
    const east = (x + .5) * step, north = (y + .5) * step;
    const camera = { longitude: east, latitude: north, zoom: 17.8, viewport: map };
    const key = tileId(level, x, y), parent = tileParents(key)[1], projection = cameraProjection(camera);
    const rectangle = (kind, left, right) => [kind].concat(...[
        [left, (y + 1) * step], [right, (y + 1) * step], [left, y * step], [right, y * step]
    ].map(([lon, lat]) => [Math.round(lat * 1e6), Math.round(lon * 1e6)]));
    const ground = rectangle('land', x * step, east);
    const openWater = rectangle('sea', x * step, (x + 1) * step);
    const urban = rectangle('urban', x * step, (x + 1) * step);
    const cv = new Recorder(1960, 520), pixels = new Canvas(cv.w, cv.h);
    const [px, py] = projection.screen({ latitude: north, longitude: east + step / 7 }).map(Math.round);
    assert.ok(px > map.x && px < map.x + map.w && py > map.y && py < map.y + map.h);
    const colorAt = () => {
        engine.draw(cv.reset(), false);
        play(cv.words(), pixels);
        const start = (py * cv.w + px) * 4;
        return Buffer.from(pixels.d.slice(start, start + 3)).toString('hex');
    };

    engine.update(camera, true, 1000);
    assert.ok(child.requests[0].keys.includes(key));
    child.emit('message', { seq: child.requests[0].seq, version: 'test',
        tiles: [[parent, [], [urban]], [key, [], [ground, openWater]]], incomplete: true, incompleteTiles: [key] });
    assert.equal(colorAt(), styles.day.terrain.urban.slice(1).toLowerCase());
    engine.update(camera, true, 6200);
    child.emit('message', { seq: child.requests.at(-1).seq, version: 'test',
        tiles: [[key, [], [ground]]], incomplete: true, incompleteTiles: [tileId(level, x + 1, y)] });
    assert.equal(colorAt(), styles.day.terrain.sea.slice(1).toLowerCase());
});

test('coastal polygons and the marine background join without a color seam in both themes', t => {
    const { Canvas } = require('../../native/javi-carlab/vendor/kit_canvas');
    const child = worker(), engine = createBmwMap(() => {}, () => child);
    t.after(() => engine.close());
    const level = 15, step = 180 / (2 ** level);
    const x = Math.floor(location.longitude / step), y = Math.floor(location.latitude / step);
    const at = (u, v) => ({ longitude: (x + u) * step, latitude: (y + v) * step });
    const camera = { ...at(.5, .5), zoom: 17.3, viewport: map };
    const projection = cameraProjection(camera);
    const rectangle = (kind, left, top, right, bottom) => [kind,
        ...[at(left, top), at(right, top), at(left, bottom), at(right, bottom)]
            .flatMap(({ latitude, longitude }) => [Math.round(latitude * 1e6), Math.round(longitude * 1e6)])];
    const id = tileId(level, x, y);
    const terrain = [rectangle('land', 0, 1, .4, 0), rectangle('water', .1, .7, .3, .35),
        rectangle('coastalWater', .4, 1, .7, 0)];
    engine.update(camera, true, 1000);
    const request = child.requests[0];
    assert.ok(request.keys.includes(id));
    child.emit('message', { seq: request.seq, version: 'test', tiles: [[id, [], terrain]] });

    const cv = new Recorder(1960, 520), canvas = new Canvas(cv.w, cv.h);
    const pixel = (u, v) => {
        const [px, py] = projection.screen(at(u, v)).map(Math.round);
        const start = (py * cv.w + px) * 4;
        return Buffer.from(canvas.d.subarray(start, start + 3)).toString('hex');
    };
    for (const [dark, theme] of [[false, styles.day], [true, styles.night]]) {
        engine.draw(cv.reset(), dark);
        play(cv.words(), canvas);
        assert.equal(pixel(.20, .5), theme.terrain.water.slice(1).toLowerCase());
        assert.equal(pixel(.34, .5), theme.terrain.land.slice(1).toLowerCase());
        assert.equal(pixel(.55, .5), pixel(.82, .5), 'the junction is surrounded by the same marine surface');
        assert.equal(pixel(.82, .5), theme.terrain.sea.slice(1).toLowerCase());
        assert.notEqual(pixel(.20, .5), pixel(.82, .5), 'inland water retains its own ink');
    }
});

test('the main map keeps deferred inland woodland visible until the fine terrain arrives', async t => {
    const child = worker(), engine = createBmwMap(() => {}, () => child);
    t.after(() => engine.close());
    const strokes = t.mock.method(Recorder.prototype, 'line');
    const pose = { ...location, zoom: 17.4, bearing: 0, viewport: map, perspective: false };
    const step = 180 / (2 ** 15), detail = tileId(15, Math.floor(location.longitude / step), Math.floor(location.latitude / step));
    const [, parent] = tileParents(detail);
    const terrain = (kind, corners) => [kind, ...corners.flatMap(point => [Math.round(point.latitude * 1e6), Math.round(point.longitude * 1e6)])];
    const land = id => terrain('land', tileCorners(id));
    const leaf = [detail, [['arterial', 40410100, -3700200, 40410100, -3699800]], [land(detail)]];
    leaf[6] = [parent, 'woodland'];
    engine.update(pose, true, 1000);
    const first = child.requests.at(-1);
    assert(first.keys.includes(detail));
    child.emit('message', { seq: first.seq, tiles: [[parent, [], [land(parent), terrain('woodland', tileCorners(parent))]], leaf],
        version: 'v1', terrainPending: true });
    const cv = new Recorder(1960, 520), { Canvas } = require('../../native/javi-carlab/vendor/kit_canvas');
    const pixel = () => {
        engine.draw(cv.reset(), false);
        const canvas = new Canvas(cv.w, cv.h);
        play(cv.words(), canvas);
        const [x, y] = cameraProjection(pose).screen(location).map(Math.round);
        const at = (y * cv.w + x) * 4;
        return Array.from(canvas.d.subarray(at, at + 3));
    };
    const rgb = color => color.slice(1).match(/../g).map(value => parseInt(value, 16));
    assert.deepEqual(pixel(), rgb(styles.day.terrain.woodland));
    const roadStrokes = strokes.mock.calls.length;
    assert.ok(roadStrokes > 0);
    await new Promise(setImmediate);
    const fill = child.requests.at(-1);
    assert.equal(fill.terrainOnly, first.seq);
    const [upperLeft, upperRight] = tileCorners(detail);
    const fine = [upperLeft, upperRight, { ...upperLeft, latitude: upperLeft.latitude - step / 20 }];
    child.emit('message', { seq: fill.seq, version: 'v1', terrainOnly: true, tiles: [[detail, [], [terrain('woodland', fine)]]] });
    assert.deepEqual(pixel(), rgb(styles.day.terrain.land));
    assert.equal(strokes.mock.calls.length, roadStrokes, 'the detailed terrain reuses the already recorded roads');
});

test('reused terrain buffers preserve short strips and triangles crossing the near plane', t => {
    const child = worker(), tiles = createBmwMap(() => {}, () => child);
    t.after(() => tiles.close());
    const camera = { ...location, zoom: 16.4, bearing: 49, perspective: true, pitch: 60, viewport: map };
    tiles.update(camera, true, 1000);
    const { seq, keys } = child.requests[0], projection = cameraProjection(camera);
    const area = { x: map.x + 2, y: map.y + 2, w: map.w - 4, h: map.h - 4 };
    const [cx, cy] = world(camera, camera.zoom), radians = camera.bearing * Math.PI / 180;
    const behind = (x, y) => [cx + x * Math.cos(radians) - y * Math.sin(radians),
        cy + x * Math.sin(radians) + y * Math.cos(radians)];
    const x = map.x + 240, y = map.y + 145;
    const longer = [[x, y], [x, y + 100], [x + 60, y], [x + 60, y + 100], [x + 110, y]]
        .map(projection.toWorld);
    const shorter = [[x + 120, y], [x + 120, y + 100], [x + 150, y]].map(projection.toWorld);
    const crossing = [[x + 185, y], [x + 185, y + 110], [x + 215, y], [x + 245, y + 110], [x + 257, y]].map(projection.toWorld)
        .concat([behind(100, projection.near * 1.2), behind(-40, projection.near * 1.4), behind(33, projection.near * 1.5)],
            [[x + 352, y + 90], [x + 385, y], [x + 420, y + 95], [x + 450, y], [x + 465, y + 95]].map(projection.toWorld));
    const hidden = [[20, 1.2], [40, 1.4], [100, 1.3]].map(([x, depth]) => behind(x, projection.near * depth));
    const meshes = [['urban', longer], ['water', shorter], ['riverSurface', hidden], ['coastalWater', crossing]]
        .map(([kind, vertices]) => {
            const coordinates = vertices.map(point => {
                const { latitude, longitude } = geo(...point, camera.zoom);
                return [Math.round(latitude * 1e6), Math.round(longitude * 1e6)];
            });
            return { kind, coordinates, record: [kind].concat(...coordinates) };
        });
    child.emit('message', { seq, version: 'test', tiles: [[keys[0], [], meshes.map(mesh => mesh.record)]] });
    const actual = new Recorder(1960, 520), expected = new Recorder(1960, 520);
    tiles.draw(actual, false);
    for (const mesh of meshes.slice(1)) {
        const color = styles.day.terrain[mesh.kind];
        const ground = mesh.coordinates.map(([lat, lon]) => projection.ground({ latitude: lat / 1e6, longitude: lon / 1e6 }));
        expected.reset();
        if (ground.every(p => p[1] <= projection.near)) expected.triangleStrip(ground.map(projection.display), color, area);
        else for (let i = 2; i < ground.length; i++) expected.triangleStrip(projection.clipTriangle(ground.slice(i - 2, i + 1)), color, area);
        const vertices = cv => Array.from(cv.words()).flatMap((word, i) =>
            word === pack(color) ? [[cv.f[i - 2], cv.f[i - 1]]] : []);
        assert.deepEqual(vertices(actual), vertices(expected), mesh.kind);
        assert.equal(vertices(expected).length > 0, mesh.kind !== 'riverSurface');
    }
    const ink = pack(styles.day.terrain.coastalWater);
    const batches = Array.from(actual.words()).flatMap((op, i, words) =>
        op === OP.TRIS && words[i + 4] === ink && words[i + 1] > 2 ? [words[i + 1]] : []);
    assert.deepEqual(batches, [3, 3], 'the visible runs are batched on each side of the horizon');
});

test('close BMW views draw native building footprints under the roads in both themes', t => {
    const child = worker(), tiles = createBmwMap(() => {}, () => child);
    t.after(() => tiles.close());
    const camera = { ...location, zoom: 17.4, bearing: 18, perspective: true, pitch: 60, viewport: map };
    tiles.update(camera, true, 1000);
    const { seq, keys } = child.requests[0];
    const project = cameraProjection(camera);
    const points = [[map.x + 390, map.y + 300], [map.x + 435, map.y + 310], [map.x + 388, map.y + 346]];
    const footprint = ['buildingFootprint'];
    for (const point of points) {
        const { longitude, latitude } = geo(...project.toWorld(point), camera.zoom);
        footprint.push(Math.round(latitude * 1e6), Math.round(longitude * 1e6));
    }
    const road = ['local', 40410000, -3703000, 40410000, -3697000];
    const coverage = ['urban', 40408000, -3702500, 40408000, -3697500, 40412000, -3702500];
    const commercial = ['commercialFootprint', ...footprint.slice(1)];
    const healthcare = ['healthcareFootprint', ...footprint.slice(1)];
    const terminal = ['terminalFootprint', ...footprint.slice(1)];
    const landmark = ['landmarkFootprint', ...footprint.slice(1)];
    child.emit('message', { seq, version: 'test', tiles: [[keys[0], [road], [coverage, footprint, terminal, landmark, commercial, healthcare]]] });
    const cv = new Recorder(1960, 520);
    for (const [dark, theme] of [[false, styles.day], [true, styles.night]]) {
        tiles.draw(cv.reset(), dark);
        const words = cv.words();
        const building = words.indexOf(pack(theme.terrain.buildingFootprint));
        assert.ok(theme.terrain.commercialFootprint);
        const shop = words.indexOf(pack(theme.terrain.commercialFootprint));
        const clinic = words.indexOf(pack(theme.terrain.healthcareFootprint));
        const street = words.indexOf(pack(theme.road.local[0]));
        assert.ok(building >= 0);
        const station = words.indexOf(pack(theme.terrain.terminalFootprint));
        const monument = words.indexOf(pack(theme.terrain.landmarkFootprint));
        assert.ok(shop > building && clinic > shop && station > clinic && monument > station && street > monument,
            'detailed footprints remain under the roads');
        const footprintInk = kind => words.filter(word => word === pack(theme.terrain[kind])).length;
        assert.equal(footprintInk('commercialFootprint'), footprintInk('buildingFootprint'));
        assert.equal(footprintInk('landmarkFootprint'), footprintInk('buildingFootprint'));
    }
    const turned = { ...camera, bearing: 31 };
    tiles.update(turned, true, 1050);
    tiles.draw(cv.reset(), false);
    const colorIndex = cv.words().indexOf(pack(styles.day.terrain.buildingFootprint));
    const corner = cameraProjection(turned).screen({ latitude: footprint[1] / 1e6, longitude: footprint[2] / 1e6 });
    assert.deepEqual(Array.from(cv.f.slice(colorIndex - 2, colorIndex)), corner.map(Math.fround));
    tiles.update({ ...camera, zoom: 15.9 }, true, 1100);
    tiles.draw(cv.reset(), false);
    assert.ok(!cv.words().includes(pack(styles.day.terrain.buildingFootprint)), 'building detail is hidden at distant scales');
    assert.ok(!cv.words().includes(pack(styles.day.terrain.commercialFootprint)));
    assert.ok(!cv.words().includes(pack(styles.day.terrain.healthcareFootprint)));
    assert.ok(!cv.words().includes(pack(styles.day.terrain.terminalFootprint)));
    assert.ok(!cv.words().includes(pack(styles.day.terrain.landmarkFootprint)));
});

test('tiny BMW footprints fade by projected area in perspective while larger buildings stay opaque', t => {
    const child = worker(), tiles = createBmwMap(() => {}, () => child);
    t.after(() => tiles.close());
    const camera = { ...location, zoom: 17.4, bearing: 0, perspective: true, pitch: 60, viewport: map };
    tiles.update(camera, true, 1000);
    const { seq, keys } = child.requests[0];
    const project = cameraProjection(camera);
    function footprint(kind, x, size) {
        const points = [[x, 355], [x + size, 355], [x, 355 + size]];
        return [kind, ...points.flatMap(point => {
            const { latitude, longitude } = geo(...project.toWorld(point), camera.zoom);
            return [Math.round(latitude * 1e6), Math.round(longitude * 1e6)];
        })];
    }
    const ground = ['urban', 40408000, -3702500, 40408000, -3697500, 40412000, -3702500];
    const meshes = [ground, footprint('buildingFootprint', 540, 2),
        footprint('commercialFootprint', 580, 6), footprint('landmarkFootprint', 620, 10)];
    child.emit('message', { seq, version: 'test', tiles: [[keys[0], [], meshes]] });
    const cv = new Recorder(1960, 520), colors = styles.day.terrain;
    const painted = kind => Array.from(cv.words()).filter(word => word >>> 8 === pack(colors[kind]) >>> 8);
    tiles.draw(cv, false);
    assert.deepEqual(painted('buildingFootprint'), []);
    const shop = painted('commercialFootprint');
    assert.ok(shop.length && shop.every(ink => (ink & 255) > 0 && (ink & 255) < 255));
    assert.deepEqual(painted('landmarkFootprint'), Array(3).fill(pack(colors.landmarkFootprint)));

    for (const detailCamera of [{ ...camera, zoom: 18.4 }, { ...camera, perspective: false, pitch: 0 }]) {
        tiles.update(detailCamera, true, 1100);
        tiles.draw(cv.reset(), false);
        for (const kind of ['buildingFootprint', 'commercialFootprint', 'landmarkFootprint'])
            assert.deepEqual(painted(kind), Array(3).fill(pack(colors[kind])));
    }
});

test('active route traffic reaches the ETA card only for the matching route and a valid delay', t => {
    const ui = createNavigationUI({}, () => {}), model = createNavigation(), cv = new Recorder(1960, 520), labels = [];
    t.after(() => ui.close());
    const vehicle = { location };
    const report = { ...nav, version: 1, at: 1000, state: 'active', routeKey: '2:4', route: null,
        electricRouting: null, destinationsKnown: true, destinations: [{ position: location, charging: false, final: true,
            seconds: 1200, metres: 18300 }] };
    const traffic = { key: '2:4', status: 'slow', delaySeconds: 420 };
    assert.equal(validate({ ...report, traffic: { ...traffic, key: '2:3' } }), false);
    assert.equal(validate({ ...report, traffic: { status: 'delay', key: '2:4' } }), false);
    assert.equal(validate({ ...report, traffic: { ...traffic, delaySeconds: -1 } }), false);
    assert.equal(validate({ ...report, traffic: { ...traffic, detail: 'jam' } }), false);
    assert.equal(validate({ ...report, traffic: { ...traffic, status: 'heavy', detail: 'unknown' } }), false);
    assert.equal(validate({ ...report, traffic }), true);
    assert.equal(validate({ ...report, traffic: { ...traffic, status: 'free' } }), false);
    let freeMark;
    const polyline = cv.polyline.bind(cv);
    cv.text = value => labels.push(value);
    cv.polyline = (points, width, color) => {
        if (color === '#A6DFC0') freeMark = true;
        return polyline(points, width, color);
    };
    const includes = (...values) => values.every(value => labels.includes(value));
    const show = data => {
        model.receive(data, data.at);
        const current = model.snapshot(data.at);
        labels.length = 0;
        freeMark = false;
        ui.update(current, vehicle, true, data.at);
        drawNavigation(cv, current, vehicle, 1, data.at, ui);
    };
    show({ ...report, traffic });
    assert.ok(includes('Tráfico', 'lento', '+7 min', '20 min'));
    show({ ...report, at: 1500, traffic: { ...traffic, status: 'heavy', detail: 'jam' } });
    assert.ok(includes('Atasco', 'en ruta', '+7 min', '20 min'));
    show({ ...report, at: 1600, destinations: [{ ...report.destinations[0], seconds: 3960 }],
        traffic: { ...traffic, status: 'heavy', detail: 'queue' } });
    assert.ok(includes('Retención', 'en ruta', '1 h y 6 min'));
    show({ ...report, at: 1700, traffic: { key: '2:4', status: 'free' } });
    assert.ok(includes('Tráfico', 'fluido', '20 min') && !labels.includes('+7 min'));
    assert.equal(freeMark, true);
    show({ ...report, at: 2000, routeKey: '2:5' });
    assert.ok(['Tráfico', 'lento', 'Atasco', 'en ruta', '+7 min'].every(value => !labels.includes(value)));
    assert.ok(labels.includes('20 min'));
});

test('BMW navigation prepares the local map before opening and reuses it across a return to iDrive', t => {
    const child = worker(), options = { createNavigationMap: invalidate => createBmwMap(invalidate, () => child) };
    const ui = createNavigationUI(options, () => {});
    t.after(() => ui.close());
    const vehicle = { location, speed: 0 };
    ui.warmMap(vehicle, 1000);
    assert.equal(child.requests.length, 1);
    deliver(child);
    assert.equal(ui.tiles.status().ready, false, 'the warmed map owns no foreground frame');
    ui.update(nav, vehicle, true, 1100);
    drawNavigation(new Recorder(1960, 520), nav, vehicle, 1, 1100, ui);
    assert.equal(ui.tiles.status().ready, true);
    ui.reset(true);
    ui.warmMap(vehicle, 1200);
    ui.update(nav, vehicle, true, 1220);
    drawNavigation(new Recorder(1960, 520), nav, vehicle, 1, 1220, ui);
    assert.equal(ui.tiles.status().ready, true);
    assert.equal(child.requests.length, 1, 'reopening uses the existing tile window');
});

test('a zoom retreat within the label band keeps the full BMW name request', t => {
    const child = worker(), bmw = createBmwMap(() => {}, () => child), cv = new Recorder(1960, 520);
    t.after(() => bmw.close());
    const draw = (zoom, now) => {
        bmw.update({ ...location, zoom }, true, now);
        bmw.draw(cv.reset(), false);
    };
    const deliverCover = () => {
        const { seq, keys } = child.requests.at(-1);
        const line = ['highway', 40410000, -3703000, 40410000, -3697000];
        child.emit('message', { seq, version: 'test', tiles: keys.map(key => [key, [line], []]) });
    };
    draw(14.7, 1000);
    deliverCover();
    bmw.draw(cv.reset(), false);
    assert.equal(bmw.status().ready, true, 'the detailed lookup starts after the first usable map frame');
    draw(14.7, 1300);
    const full = child.requests.at(-1);
    assert.equal(full.names, true);
    assert.equal(full.roadNumbersOnly, undefined);
    deliverCover();
    draw(14.55, 1600);
    const retained = child.requests.at(-1);
    assert.equal(retained.names, true);
    assert.equal(retained.roadNumbersOnly, undefined);
    if (retained !== full) deliverCover();
    draw(14.25, 1900);
    assert.equal(child.requests.at(-1).roadNumbersOnly, true);
});

test('the BMW map keeps geographic names while moving within the same tile selection', t => {
    const child = worker(), bmw = createBmwMap(() => {}, () => child), cv = new Recorder(1960, 520);
    t.after(() => bmw.close());
    const boundary = Math.floor(location.longitude / (180 / 2 ** 15)) * (180 / 2 ** 15);
    const pose = { ...location, longitude: boundary - .00002, zoom: 15.9 };
    const road = ['local', 40410000, -3703000, 40410000, -3697000, ['street', '']];
    const draw = (camera, now) => {
        bmw.update(camera, true, now);
        bmw.draw(cv.reset(), false);
    };
    const deliverCover = request => child.emit('message', { seq: request.seq, version: 'test',
        tiles: [[request.keys[0], [road], []]] });
    draw(pose, 1000);
    deliverCover(child.requests.at(-1));
    bmw.draw(cv.reset(), false);
    draw(pose, 1300);
    const request = child.requests.at(-1);
    assert.equal(request.names, true);
    deliverCover(request);
    const place = { ...location, name: 'Parque del ensayo' };
    child.emit('message', { seq: request.seq, version: 'test', mapNames: [place], roadNames: [['street', 'Calle del ensayo']] });
    const firstNames = bmw.names(), [firstStreet] = bmw.streetNames();
    assert.deepEqual(firstNames, [place]);
    assert.equal(firstStreet.text, 'Calle del ensayo');
    draw({ ...pose, longitude: pose.longitude + .000005 }, 1600);
    assert.equal(child.requests.at(-1), request, 'the same coverage needs no new read');
    assert.equal(bmw.names(), firstNames, 'surface matching reuses the same geographic inputs');
    assert.equal(bmw.streetNames()[0], firstStreet, 'connected street geometry is reused across camera frames');

    draw({ ...pose, longitude: boundary + .00002 }, 62000);
    const reordered = child.requests.at(-1);
    assert.notDeepEqual(reordered.keys, request.keys, 'the read keeps the new tile priorities');
    assert.deepEqual(reordered.keys.slice().sort(), request.keys.slice().sort(), 'the same tiles are available for labels');
    assert.equal(bmw.names(), firstNames, 'changing priorities does not match the same surfaces again');
    assert.equal(bmw.streetNames()[0], firstStreet, 'changing priorities keeps the connected street');
    deliverCover(reordered);

    draw({ ...pose, longitude: location.longitude + .1 }, 62300);
    const next = child.requests.at(-1);
    assert.notEqual(next, reordered, 'a movement into different tiles requests the new coverage');
    assert.equal(bmw.streetNames().length, 0, 'old street geometry is outside the new view');
    child.emit('message', { seq: next.seq, version: 'test', tiles: [[next.keys[0],
        [['local', 40410000, -3603000, 40410000, -3597000, ['new', '']]], []]] });
    child.emit('message', { seq: next.seq, version: 'test', mapNames: [{ ...place, name: 'Nuevo parque' }],
        roadNames: [['new', 'Nueva calle']] });
    bmw.draw(cv.reset(), false);
    assert.equal(bmw.names()[0].name, 'Nuevo parque');
    assert.equal(bmw.streetNames()[0].text, 'Nueva calle');
});

test('the BMW view reuses label positions until the pose, obstacles or name data change', t => {
    const child = worker(), options = { createNavigationMap: invalidate => createBmwMap(invalidate, () => child) };
    const ui = createNavigationUI(options, () => {});
    t.after(() => ui.close());
    const vehicle = { location };
    const cv = new Recorder(1960, 520);
    ui.update(nav, vehicle, true, 1000);
    deliver(child);
    const { camera } = ui.state;
    const point = geo(...cameraProjection(camera).toWorld([map.x + 820, map.y + 266]), camera.zoom);
    let projections = 0;
    const feature = name => ({ name, id: name, kind: 'settlement', region: 'fixture', longitude: point.longitude,
        get latitude() { projections++; return point.latitude; } });
    let names = [feature('Primera localidad')];
    ui.tiles.names = () => names;
    const frame = data => {
        drawNavigation(cv.reset(), data, vehicle, 1, 2000, ui);
        return cv.words().slice();
    };
    const initial = frame(nav);
    assert.ok(projections > 0);
    const afterFirst = projections;
    assert.deepEqual(frame(nav), initial, 'the same view preserves all Renderer commands');
    assert.equal(projections, afterFirst, 'redrawing identical input does not run label projection again');
    assert.notDeepEqual(frame({ ...nav, theme: 'night' }), initial);
    assert.equal(projections, afterFirst, 'theme changes ink without placing the labels again');
    let projected = projections;
    ui.state.camera = { ...camera, longitude: camera.longitude + .00008 };
    frame(nav);
    assert.ok(projections > projected, 'new camera position projects the label again');
    projected = projections;
    ui.state.keyboard = true;
    frame(nav);
    assert.ok(projections > projected, 'keyboard becomes a label obstacle');
    projected = projections;
    names = [feature('Segunda localidad')];
    frame(nav);
    assert.ok(projections > projected, 'replacement BMW names invalidate the recording');
    projected = projections;
    ui.mapLabels.clear();
    frame(nav);
    assert.ok(projections > projected, 'clearing artwork also clears the recording');
});

test('BMW map requests nearby points once, retains their fade when zooming out, and cancels when hidden', t => {
    const child = worker(), sent = [];
    const ui = createNavigationUI({ createNavigationMap: invalidate => createBmwMap(invalidate, () => child),
        navigationCommand(command) { sent.push(command); return true; } }, () => {});
    t.after(() => ui.close());
    const cameraVehicle = { location, speed: 0 };
    const controls = { request: 0, status: 'idle', results: [] };
    ui.update({ ...nav, controls }, cameraVehicle, true, 1000);
    deliver(child);
    const render = () => drawNavigation(new Recorder(1960, 520), nav, cameraVehicle, 1, 2000, ui);
    render();
    const parking = { id: '1:17', poiId: { sourceId: 1, id: '17' }, name: 'Aparcamiento', type: 'parking', latitude: 40.411, longitude: -3.699 };
    const frame = { ...nav, controls: { ...controls, mapPois: { origin: location, at: 1100, items: [parking] } } };
    ui.update(frame, cameraVehicle, true, 1100);
    ui.update(frame, cameraVehicle, true, 1150);
    assert.deepEqual(sent, [{ action: 'map-pois', origin: location, types: ['charger', 'parking', 'fuel', 'poi'] }]);
    const scene = require('../../native/javi-carlab/navigation-scene');
    const hit = scene.hits(ui.state).find(item => item.id === 'map-poi:1:17');
    assert(hit);
    render();
    ui.touch('down', hit.x + 22, hit.y + 21); ui.touch('up', hit.x + 22, hit.y + 21);
    assert.equal(sent.at(-1).id, '1:17');
    ui.state.follow = false;
    ui.state.camera.zoom = 15.3;
    ui.update(frame, cameraVehicle, true, 1200);
    const fading = scene.markers(ui.state).find(point => point.id === parking.id);
    assert.ok(fading && fading.opacity > 0 && fading.opacity < 1);
    assert.deepEqual(sent.map(command => command.action), ['map-pois', 'select-map-poi']);
    ui.update(frame, cameraVehicle, false, 1250);
    assert.deepEqual(sent.map(command => command.action),
        ['map-pois', 'select-map-poi', 'stop-map-pois']);
    assert.equal(scene.hits(ui.state).length, 0);
});

test('the map reads NDS points before the first full-opacity zoom', t => {
    const child = worker(), panel = createBmwMap(() => {}, () => child);
    t.after(() => panel.close());
    const camera = { ...location, bearing: 0, zoom: 14.2, perspective: false, viewport: map };
    panel.update(camera, true, 1000);
    deliver(child);
    panel.draw(new Recorder(1960, 520), false);
    panel.update(camera, true, 1500);
    const { seq, poiKeys } = child.requests.at(-1);
    assert.ok(poiKeys && poiKeys.length && poiKeys.length <= 12, 'the airport icon is already fading in at zoom 14.2');
    deliver(child);
    const airport = { ...location, id: 'm:airport', name: 'Aeropuerto', category: 14010 };
    child.emit('message', { seq, version: 'test', mapNames: [], roadNames: [], localPois: [airport] });
    assert.deepEqual(panel.localPois(), [airport]);
    panel.update({ ...camera, zoom: 14 }, true, 1540);
    assert.deepEqual(panel.localPois(), [], 'the retained source cannot expose an icon below the fade band');
});

test('local BMW POIs appear without OAP, open a local card and restore the map', t => {
    const child = worker(), sent = [];
    const ui = createNavigationUI({
        createNavigationMap: invalidate => createBmwMap(invalidate, () => child),
        navigationCommand(command) { sent.push(command.action); return true; }
    }, () => {});
    t.after(() => ui.close());
    const vehicle = { location, speed: 0 };
    const scene = require('../../native/javi-carlab/navigation-scene');
    ui.update(nav, vehicle, true, 1000);
    deliver(child);
    drawNavigation(new Recorder(1960, 520), nav, vehicle, 1, 1000, ui);
    ui.update(nav, vehicle, true, 1500);
    const request = child.requests.at(-1), camera = ui.state.camera;
    assert.ok(request.poiKeys.length && request.poiKeys.length <= 12);
    deliver(child);
    const screen = [map.x + 820, map.y + 224];
    const candidate = { ...geo(...cameraProjection(camera).toWorld(screen), camera.zoom),
        id: 'member.NDS:72', category: 16020, name: 'Hospital local de prueba' };
    child.emit('message', { seq: request.seq, version: 'test', mapNames: [], roadNames: [], localPois: [candidate] });
    const [hit] = scene.hits(ui.state, ui.tiles.localPois());
    assert.equal(hit.id, 'local-poi:member.NDS:72');
    ui.touch('down', screen[0], screen[1]);
    ui.touch('up', screen[0], screen[1]);
    assert.equal(ui.state.panel, 'none', 'a point received between frames is not selectable yet');
    drawNavigation(new Recorder(1960, 520), nav, vehicle, 1, 1500, ui);
    ui.touch('down', screen[0], screen[1]);
    ui.touch('up', screen[0], screen[1]);
    assert.equal(ui.state.panel, 'map-place');
    assert.equal(ui.state.pointCard.point.name, candidate.name);
    assert.deepEqual(sent, []);
    ui.update(nav, vehicle, true, 1700);
    assert.equal(ui.state.pointCard.point.categoryLabel, 'Centro sanitario');
    ui.activate('point-back');
    assert.equal(ui.state.panel, 'none');
    assert.deepEqual(ui.state.camera, camera);

    ui.activate('pref:poi-hospital');
    assert.deepEqual(scene.markers(ui.state, ui.tiles.localPois()), []);
    assert.deepEqual(scene.hits(ui.state, ui.tiles.localPois()), []);
    assert.equal(ui.state.preferences['poi-poi'], true);
    ui.activate('pref:poi-hospital');
    ui.activate(hit.id);
    assert.equal(ui.state.panel, 'map-place');
    ui.update(nav, vehicle, false, 1800);
    assert.equal(ui.state.panel, 'none');
    assert.equal(ui.state.pointCard, undefined);
});

test('a map tap opens the point that was drawn when another point takes its slot', t => {
    let points = [];
    const ui = createNavigationUI({ createNavigationMap: () => ({ update() {}, draw() {}, close() {},
        status: () => ({ ready: true }), localPois: () => points }) }, () => {});
    t.after(() => ui.close());
    const vehicle = { location, speed: 0 };
    const render = now => drawNavigation(new Recorder(1960, 520), nav, vehicle, 1, now, ui);
    ui.update(nav, vehicle, true, 1000);
    const camera = ui.state.camera, screen = [map.x + 820, map.y + 224];
    const position = geo(...cameraProjection(camera).toWorld(screen), camera.zoom);
    const previous = { ...position, id: 'm:clinic', category: 16020, name: 'Clínica visible' };
    const replacement = { ...position, id: 'm:hospital', category: 16020, name: 'Hospital entrante' };
    const tap = () => { ui.touch('down', ...screen); ui.touch('up', ...screen); };
    points = [previous];
    render(1020);
    points = [replacement, previous];
    tap();
    assert.equal(ui.state.pointCard.point.id, previous.id);
    ui.activate('point-back');
    render(1040);
    tap();
    assert.equal(ui.state.pointCard.point.id, replacement.id);

    ui.activate('point-back');
    render(1060);
    ui.touch('down', ...screen);
    points = [{ ...replacement, longitude: replacement.longitude + .0002 }];
    ui.touch('up', ...screen);
    assert.equal(ui.state.panel, 'none', 'a reused ID cannot select a different point at release');
});

test('a live BMW POI keeps its local symbol and selects the live detail', t => {
    const child = worker(), sent = [];
    const ui = createNavigationUI({
        createNavigationMap: invalidate => createBmwMap(invalidate, () => child),
        navigationCommand(command) { sent.push(command); return true; }
    }, () => {});
    t.after(() => ui.close());
    const vehicle = { location, speed: 0 };
    const scene = require('../../native/javi-carlab/navigation-scene');
    ui.update(nav, vehicle, true, 1000);
    deliver(child);
    drawNavigation(new Recorder(1960, 520), nav, vehicle, 1, 1000, ui);
    ui.update(nav, vehicle, true, 1500);
    const request = child.requests.at(-1), camera = ui.state.camera;
    deliver(child);
    const screen = [map.x + 820, map.y + 224];
    const candidate = { ...geo(...cameraProjection(camera).toWorld(screen), camera.zoom),
        id: 'member.NDS:72', category: 16020, name: 'Clínica del Mar' };
    child.emit('message', { seq: request.seq, version: 'test', mapNames: [], roadNames: [], localPois: [candidate] });
    const local = ui.tiles.localPois();
    const placed = () => scene.placedMarkers(ui.state, cameraProjection(camera).screen, local);
    const [before] = placed();
    assert.equal(before.marker.glyph, 'hospital');
    const live = { ...candidate, id: '1:17', poiId: { sourceId: 1, id: '17' }, type: 'poi', name: 'Clinica del Mar',
        longitude: candidate.longitude + .00008 };
    delete live.category;
    const frame = { ...nav, controls: { request: 0, status: 'idle', results: [],
        mapPois: { origin: location, at: 1550, items: [live] } } };
    drawNavigation(new Recorder(1960, 520), nav, vehicle, 1, 1500, ui);
    ui.touch('down', ...screen);
    ui.update(frame, vehicle, true, 1550);
    const [after] = placed();
    assert.equal(placed().length, 1);
    assert.deepEqual([after.x, after.y, after.marker.id, after.marker.glyph, after.marker.name],
        [before.x, before.y, before.marker.id, before.marker.glyph, before.marker.name]);
    ui.touch('up', ...screen);
    assert.equal(sent.at(-1).action, 'select-map-poi');
    assert.equal(sent.at(-1).id, live.id);
});

test('visibly wide BMW roads retain their verified crossing order below the old zoom cutoff', t => {
    const [south, north] = [40.4091, 40.4109], [west, east] = [-3.7009, -3.6991];
    const upper = [west, location.longitude, east].map(longitude => ({ latitude: location.latitude, longitude }));
    const lower = [south, location.latitude, north].map(latitude => ({ latitude, longitude: location.longitude }));
    const packed = [['collector', upper], ['arterial', lower]].map(([kind, points]) =>
        [kind, ...points.flatMap(({ latitude, longitude }) => [Math.round(latitude * 1e6), Math.round(longitude * 1e6)])]);
    const hint = { upper: { kind: 'collector', points: upper }, lower: { kind: 'arterial', points: lower } };

    function scene(crossings) {
        const child = worker(), panel = createBmwMap(() => {}, () => child);
        t.after(() => panel.close());
        const camera = { ...location, bearing: 0, zoom: 15.35, perspective: false, viewport: map };
        panel.update(camera, true, 1000);
        const { seq, keys } = child.requests.at(-1);
        child.emit('message', { seq, version: 'v1', tiles: [[keys[0], packed, []]] });
        child.emit('message', { seq, version: 'v1', routingRoads: [], crossings });
        const cv = new Recorder(1960, 520);
        panel.draw(cv, false);
        assert.ok(panel.status().ready);
        return cv.words().length;
    }

    assert.ok(scene([hint]) > scene([]), 'the visible upper road is redrawn over its lower crossing');
});

test('BMW panel distinguishes road widths at the same camera depth in both themes', (t) => {
    const child = worker(), panel = createBmwMap(() => {}, () => child);
    t.after(() => panel.close());
    panel.update({ ...location, bearing: 0, zoom: streetZoom, perspective: true, viewport: map }, true, 1000);
    const request = child.requests[0];
    const kinds = ['service', 'local', 'collector', 'arterial', 'highway'];
    const lines = kinds.map(kind => [kind, 40410000, -3701000, 40410000, -3699000]);
    child.emit('message', { seq: request.seq, tiles: [[request.keys[0], lines, []]], version: 'test' });
    for (const [night, profile] of [[false, styles.day], [true, styles.night]]) {
        const widths = new Map(), cv = new Recorder(1960, 520);
        panel.draw(cv, night);
        const output = new Recorder(1960, 520);
        output.line = (x1, y1, x2, y2, width, color) => widths.set(pack(color), width);
        play(cv.words(), output);
        const fills = kinds.map(kind => widths.get(pack(profile.road[kind][0])));
        assert.ok(fills.every((width, i) => Number.isFinite(width) && (!i || width > fills[i - 1])));
        assert.ok(fills.at(-1) > 4 * fills[0]);
    }
});

test('a change in driving detail softens minor roads without drawing the terrain again', t => {
    const child = worker(), panel = createBmwMap(() => {}, () => child);
    t.after(() => panel.close());
    const zoom = 17.65;
    panel.update({ ...location, bearing: 0, zoom, perspective: false, viewport: map }, true, 1000);
    const { seq, keys } = child.requests[0];
    const lines = ['highway', 'local', 'service', 'minorAccess'].map((kind, i) =>
        [kind, 40410000 + 100 * i, -3701000, 40410000 + 100 * i, -3699000]);
    const terrain = [['urban', 40409800, -3701000, 40409800, -3699000, 40410500, -3701000]];
    child.emit('message', { seq, version: 'test', tiles: [[keys[0], lines, terrain]] });
    const triangle = t.mock.method(Recorder.prototype, 'triangleStrip');
    const cv = new Recorder(1960, 520);
    const draw = reduction => { panel.draw(cv.reset(), false, 1100, reduction); return Array.from(cv.words()); };
    const stationary = draw(0), drawingCalls = triangle.mock.calls.length;
    assert.ok(drawingCalls > 0);
    const highway = pack(styles.roadStyles(zoom, styles.day).highway.ink);
    for (const reduction of [.55, 1.15]) {
        const driving = draw(reduction);
        const paints = styles.roadStyles(zoom, styles.day, reduction);
        assert.ok(driving.includes(highway));
        for (const kind of ['local', 'service', 'minorAccess']) {
            const faded = pack(paints[kind].ink);
            assert.ok(driving.includes(faded) && (faded & 255) < 255);
        }
        assert.equal(triangle.mock.calls.length, drawingCalls);
        assert.equal(panel.status().ready, true);
    }
    assert.deepEqual(draw(0), stationary);
    assert.equal(triangle.mock.calls.length, drawingCalls);
    assert.equal(child.requests.length, 1);
});

test('BMW panel spins with a fading trail while loading, and stops when ready or hidden', (t) => {
    const child = worker(), ui = createNavigationUI({ createNavigationMap: invalidate => createBmwMap(invalidate, () => child) }, () => {});
    t.after(() => ui.close());
    const messages = [];
    function frame(vehicle, now) {
        const cv = new Recorder(1960, 520), drawText = cv.text.bind(cv);
        messages.length = 0;
        cv.text = (label, ...args) => {
            messages.push(label);
            if (/Cargando mapa BMW|Esperando posición GPS/.test(label) && !ui.tiles.status().ready)
                assert.equal(args[0], map.x + map.w / 2);
            drawText(label, ...args);
        };
        drawNavigation(cv, nav, vehicle, 1, now, ui);
        return cv.words();
    }
    ui.update(nav, {}, true, 1000);
    ui.state.quickDestinations = [{ name: 'Destino de prueba', metres: 3000 }];
    const initial = frame({}, 1000);
    assert(initial.includes(pack('#9DD9FF')), 'the moving head of the BMW spinner is drawn');
    const triangles = [];
    let cap;
    drawMapWait({ arc() {}, triangle(vertices) { triangles.push(vertices); },
        circle(x, y, radius) { cap = radius; }, textWidth: () => 180, text() {} }, map, 1000, 'Cargando mapa BMW…');
    const widths = triangles.filter((_, i) => i % 2 === 0)
        .map(([inner, outer]) => Math.hypot(outer[0] - inner[0], outer[1] - inner[1]));
    assert(widths.length > 10);
    assert(widths.every((width, i) => i === 0 || (width > widths[i - 1] && width - widths[i - 1] < 0.5)));
    assert(2 * cap - widths.at(-1) < 0.05, 'the rounded cap continues the final width');
    assert(messages.includes('Esperando posición GPS del coche'));
    assert.notDeepEqual(frame({}, 1800), initial);
    assert(frame({}, 3600).includes(pack('#9DD9FF')), 'the spinner has no pause');
    const vehicle = { location };
    ui.update(nav, vehicle, true, 5000);
    assert(frame(vehicle, 5850).includes(pack('#9DD9FF')));
    assert(messages.includes('Cargando mapa BMW…'));
    ui.update(nav, vehicle, false, 5900);
    assert.equal(ui.mapWaitElapsed(6000), undefined);
    ui.update(nav, vehicle, true, 6200);
    assert.equal(ui.mapWaitElapsed(6200), 0);
    deliver(child);
    assert(!frame(vehicle, 6250).includes(pack('#9DD9FF')));
    assert.equal(ui.mapWaitElapsed(6250), undefined);
    assert(!messages.includes('Cargando mapa BMW…'));
});

test('route recorder reuses the projection and invalidates on camera, route, viewport and theme', () => {
    const layer = require('../../native/javi-carlab/navigation-route-layer').createRouteLayer();
    const cv = new Recorder(1960, 520), box = { x: 0, y: 0, w: 100, h: 100 };
    const camera = { ...location, zoom: 16, viewport: box };
    const points = [{latitude: 10, longitude: 10}, {latitude: 20, longitude: 20}];
    let calls = 0;
    const projection = { groundWorld(x, y, target = [0, 0]) {
        calls++; target[0] = x - 100; target[1] = y - 100; return target;
    }, segment(a, b) { return [a, b]; } };
    const frame = (route, day) => { cv.reset(); layer.draw(cv, route, camera, projection, box, !day); return Array.from(cv.words()); };
    const first = frame(points, true); assert.deepEqual(frame(points, true), first); assert.equal(calls, 2);
    camera.bearing = 60; frame(points, true); assert.equal(calls, 4);
    camera.viewport = { ...box, w: 99 }; frame(points, true); assert.equal(calls, 6);
    camera.streetView = true; frame(points, true); assert.equal(calls, 8);
    assert.notDeepEqual(frame(points, false), first); assert.equal(calls, 10);
    frame(points.slice(), false); assert.equal(calls, 12);
    layer.clear(); frame(points, false); assert.equal(calls, 14);
});

test('moving route keeps its constant-width strokes in 2D in both themes', () => {
    const { createRouteLayer } = require('../../native/javi-carlab/navigation-route-layer');
    const layer = createRouteLayer();
    const route = [
        { latitude: 40.41, longitude: -3.76 }, location,
        { latitude: 40.415, longitude: -3.695 }, { latitude: 40.4, longitude: -3.66 }
    ];
    for (const night of [false, true]) {
        const camera = { ...location, bearing: night ? 110 : 20, zoom: 15, perspective: false, viewport: map };
        const projection = cameraProjection(camera);
        const expected = new Recorder(1960, 520), actual = new Recorder(1960, 520);
        const stroke = styles.routeStyle(camera.zoom, night), apron = stroke.outer / 2 + 1;
        const clip = { x: map.x - apron, y: map.y - apron, w: map.w + 2 * apron, h: map.h + 2 * apron };
        const segments = route.slice(1).map((point, i) => {
            const line = projection.segment(projection.ground(route[i]), projection.ground(point));
            return line && clipSegment(line[0], line[1], clip);
        }).filter(Boolean);
        assert.ok(Math.abs(stroke.width - 5.6) < 1e-8);
        for (const [a, b] of segments) expected.line(...a, ...b, stroke.outer, night ? '#143A5C' : '#F5F8FC');
        for (const [a, b] of segments) expected.line(...a, ...b, stroke.width, night ? '#74C0FF' : '#2375CD');
        assert.ok(expected.words().length > 0);
        layer.draw(actual, route, camera, projection, map, night);
        assert.deepEqual(actual.words(), expected.words());
    }
});

test('a long 3D route segment tapers continuously without widening near the vehicle', () => {
    const { createRouteLayer } = require('../../native/javi-carlab/navigation-route-layer');
    const camera = { ...location, zoom: 17, perspective: true, pitch: 65, streetView: true, viewport: map };
    const projection = cameraProjection(camera);
    const x = map.x + map.w / 2, far = map.y + 20, near = map.y + map.h - 20;
    const route = [far, near].map(y => ({ mercator: projection.toWorld([x, y]).map(point => point / projection.scale) }));
    const actual = new Recorder(1960, 520), expected = new Recorder(1960, 520);
    const stroke = styles.routeStyle(camera.zoom, false);
    const taper = projection.strokeScale(far);
    assert.ok(taper < .8);
    assert.ok(projection.strokeScale(near) > 1);
    function paint(width, color) {
        const a = width * taper / 2, b = width / 2;
        expected.quad([[x - a, far], [x + a, far], [x + b, near], [x - b, near]], color);
        expected.circle(x, far, a, color);
        expected.circle(x, near, b, color);
    }
    paint(stroke.outer, stroke.edge);
    paint(stroke.width, stroke.ink);
    const pixels = createRouteLayer().draw(actual, route, camera, projection, map, false);
    assert.deepEqual(actual.words(), expected.words());
    assert.equal(pixels.padding, stroke.outer / 2);
    assert.equal(pixels.segmentPadding.length, 1);
    assert.ok(pixels.segmentPadding[0] >= pixels.padding);
});

test('long route draws only visible ranges and preserves crossing segments at the horizon and dateline', () => {
    const { createRouteLayer } = require('../../native/javi-carlab/navigation-route-layer');
    const box = { ...map, x: map.x + 82, w: map.w - 200 };
    const path = Array.from({ length: 1025 }, (_, i) => ({
        latitude: location.latitude + .06 * Math.sin(i / 17), longitude: location.longitude + (i - 512) * .007
    }));
    // Both endpoints of this piece can be outside the viewport.
    path[512].longitude -= .06;
    path[513].longitude += .06;
    path[512].latitude = path[513].latitude = location.latitude;
    const wrapped = path.map(p => ({ latitude: p.latitude, longitude: ((p.longitude + 183.69 + 540) % 360) - 180 }));
    const scenarios = [
        { route: path, camera: { ...location, bearing: 47, zoom: 16, perspective: true, pitch: 65, streetView: true }, cull: true },
        { route: wrapped, camera: { latitude: location.latitude, longitude: 179.99, bearing: 92, zoom: 14 }, cull: true },
        { route: path, camera: { ...location, bearing: 90, zoom: 15, perspective: true, pitch: 85 }, cull: false }
    ];
    for (const { route, camera, cull } of scenarios) {
        camera.viewport = box;
        const raw = cameraProjection(camera), segments = [];
        const stroke = styles.routeStyle(camera.zoom, false), apron = stroke.outer / 2 + 1;
        const clip = { x: box.x - apron, y: box.y - apron, w: box.w + 2 * apron, h: box.h + 2 * apron };
        for (let i = 1; i < route.length; i++) {
            const line = raw.segment(raw.ground(route[i - 1]), raw.ground(route[i]));
            const clipped = line && clipSegment(line[0], line[1], clip);
            if (clipped) segments.push(clipped);
        }
        assert.ok(segments.length);
        const actual = new Recorder(1960, 520);
        let projected = 0;
        const projection = Object.assign({}, raw, { groundWorld(...points) { projected++; return raw.groundWorld(...points); } });
        const pixels = createRouteLayer().draw(actual, route, camera, projection, box, false);
        assert.deepEqual(pixels.segments, segments);
        assert.ok(actual.words().includes(pack(stroke.ink)));
        assert.ok(actual.words().includes(pack(stroke.edge)));
        if (cull) assert.ok(projected < route.length / 2);
        else { assert.equal(raw.groundBounds(box), null); assert.ok(projected >= route.length); }
    }
});

test('a BMW route still paints its visible width when its centreline is just outside the map', () => {
    const { Canvas } = require('../../native/javi-carlab/vendor/kit_canvas');
    const { createRouteLayer } = require('../../native/javi-carlab/navigation-route-layer');
    const kit = require.resolve('../../native/javi-carlab/vendor/kit_record');
    const originalKit = require.cache[kit];
    const { play: renderClipped } = require('./software-renderer');
    require.cache[kit] = originalKit; // Keep the existing artwork registry shared by the runtime tests below.
    const box = { x: 40, y: 30, w: 420, h: 270 }, background = '#D900A0';
    const backgroundPixel = [217, 0, 160, 255];
    for (const perspective of [false, true]) {
        const camera = { ...location, bearing: 41, zoom: 17, perspective, pitch: 65, streetView: perspective, viewport: box };
        const projection = cameraProjection(camera);
        const layer = createRouteLayer();
        const frame = offset => {
            const route = Array.from({ length: 130 }, (_, i) => {
                const y = box.y + 35 + i;
                return { mercator: projection.toWorld([box.x - offset, y]).map(point => point / projection.scale) };
            });
            const cv = new Recorder(520, 350), canvas = new Canvas(520, 350);
            canvas.clear(background);
            cv.clip(box.x, box.y, box.w, box.h);
            const routePixels = layer.draw(cv, route, camera, projection, box, false);
            cv.noclip();
            renderClipped(cv.words(), canvas);
            assert.equal(routePixels.hasCentreline, false);
            return (x, y) => Array.from(canvas.d.subarray((y * canvas.w + x) * 4, (y * canvas.w + x) * 4 + 4));
        };
        const nearEdge = frame(2), away = frame(12), y = box.y + 100;
        assert.notDeepEqual(nearEdge(box.x, y), backgroundPixel, 'the inside of the stroke remains visible');
        assert.deepEqual(nearEdge(box.x - 1, y), backgroundPixel, 'nothing is drawn outside the map clip');
        assert.deepEqual(away(box.x, y), backgroundPixel, 'a route outside the stroke margin stays out');
    }
});

test('overview retains BMW route without road tiles and a lost GPS fix is labelled in follow mode', t => {
    let ready = false;
    const ui = createNavigationUI({ createNavigationMap: () => ({ update() {}, close() {}, draw() {},
        status: () => ({ ready, issue: 'Acerca el mapa para ver la cartografía BMW' }) }) }, () => {});
    t.after(() => ui.close());
    const route = { ...nav, state: 'active', points: [location, { latitude: 37.39, longitude: -5.99 }] };
    ui.state.panel = 'route'; ui.update(route, { location }, true, 0);
    const cv = new Recorder(1960, 520), messages = [];
    const text = cv.text.bind(cv); cv.text = (value, ...args) => { messages.push(value); return text(value, ...args); };
    drawNavigation(cv, route, { location }, 1, 0, ui);
    assert.ok(ui.state.camera.zoom < 10); assert.ok(cv.words().includes(pack('#2375CD')));
    assert.ok(messages.includes('Acerca el mapa para ver la cartografía BMW'));
    ui.state.panel = 'none'; ui.state.follow = true; ready = true;
    ui.update(nav, {}, true, 45000); drawNavigation(cv.reset(), nav, {}, 1, 45000, ui);
    assert.ok(messages.includes('Última posición · esperando GPS'));
});

test('street view plots only verified BMW charging and parking positions above the ground', t => {
    const ui = createNavigationUI({ createNavigationMap: () => ({ update() {}, close() {}, draw() {},
        status: () => ({ ready: true }) }) }, () => {});
    t.after(() => ui.close());
    const charger = { id: 'charger', type: 'charger', positionState: 'ready',
        latitude: location.latitude + .001, longitude: location.longitude - .001 };
    const unresolved = { ...charger, id: 'unresolved', positionState: 'pending', longitude: location.longitude + .001 };
    const parking = { id: 'parking', type: 'parking', positionState: 'ready',
        latitude: location.latitude + .0002, longitude: location.longitude + .0013 };
    const snapshot = { ...nav, controls: { results: [charger, unresolved, parking] } };
    const vehicle = { location };
    ui.update(snapshot, vehicle, true, 1000);
    const cv = new Recorder(1960, 520);
    const glyphs = [], draw = cv.circle.bind(cv);
    cv.circle = (x, y, r, color) => { if (r === 18) glyphs.push([x, y]); return draw(x, y, r, color); };
    drawNavigation(cv, snapshot, vehicle, 1, 1000, ui);
    const [x, y] = cameraProjection(ui.state.camera).screen(charger);
    assert.ok(glyphs.some(([px, py]) => px === x && py === y - 30));
    const [unresolvedX] = cameraProjection(ui.state.camera).screen(unresolved);
    assert.ok(!glyphs.some(([px]) => px === unresolvedX));
    const [parkingX, parkingY] = cameraProjection(ui.state.camera).screen(parking);
    assert.ok(glyphs.some(([px, py]) => px === parkingX && py === parkingY - 30));
});

test('an active BMW line is drawn during map loading and extends beyond the camera framing inset', t => {
    const ui = createNavigationUI({ createNavigationMap: () => ({ update() {}, close() {}, draw() {},
        status: () => ({ ready: false, loading: true, issue: 'Cargando mapa BMW…' }) }) }, () => {});
    t.after(() => ui.close());
    const active = { ...nav, state: 'active', theme: 'day', points: [
        { latitude: location.latitude - .004, longitude: location.longitude },
        { latitude: location.latitude + .004, longitude: location.longitude }
    ] };
    ui.update(active, { location }, true, 1000);
    ui.state.camera = { latitude: location.latitude, longitude: location.longitude, zoom: 17,
        x: 620, y: 240, bearing: 0, perspective: false };
    ui.mapWaitElapsed = () => 800;
    const cv = new Recorder(1960, 520), clip = cv.clip.bind(cv), clips = [];
    cv.clip = (...args) => { clips.push(args); return clip(...args); };
    drawNavigation(cv, active, { location }, 1, 1800, ui);
    assert(clips.some(([x, y, w, h]) => x === map.x && y === map.y && w === map.w && h === map.h));
    assert(cv.words().includes(pack('#2375CD')));
});

test('the current street pill sits below the vehicle and fits the street name', t => {
    const ui = createNavigationUI({ createNavigationMap: () => ({ update() {}, close() {}, draw() {},
        status: () => ({ ready: true }) }) }, () => {});
    t.after(() => ui.close());
    const active = { ...nav, state: 'active', currentRoad: 'Calle del Prado' };
    ui.update(active, { location }, true, 1000);
    const [carX, carY] = cameraProjection(ui.state.camera).screen(ui.state.visualLocation);
    const cv = new Recorder(1960, 520), text = cv.text.bind(cv), rr = cv.roundRect.bind(cv), cards = [];
    let street;
    cv.text = (label, ...args) => { if (label === active.currentRoad) street = args; return text(label, ...args); };
    cv.roundRect = (...args) => { cards.push(args); return rr(...args); };
    drawNavigation(cv, active, { location }, 1, 1000, ui);
    assert.equal(street[0], carX);
    assert(street[1] > carY);
    const expectedWidth = Math.ceil(cv.textWidth(active.currentRoad, street[2], street[4])) + 26;
    assert(cards.some(([x, y, w, h]) => x + w / 2 === carX && y > carY && w === expectedWidth && h === 33));
});

test('a long street name stays visible under the car beside the floating traffic bubble in 2D', t => {
    const ui = createNavigationUI({ createNavigationMap: () => ({ update() {}, close() {}, draw() {},
        status: () => ({ ready: true }) }) }, () => {});
    t.after(() => ui.close());
    ui.state.orientation = 'heading';
    const active = { ...nav, state: 'active', currentRoad: 'Avenida de la Constitución de Andalucía',
        traffic: { status: 'heavy', detail: 'queue', delaySeconds: 420 } };
    ui.update(active, { location }, true, 1000);
    Object.assign(ui.state.camera, { perspective: false, streetView: false, pitch: 0 });
    const [carX, carY] = cameraProjection(ui.state.camera).screen(ui.state.visualLocation);
    const cv = new Recorder(1960, 572), text = cv.text.bind(cv);
    let street;
    cv.text = (label, ...args) => {
        if (label.startsWith('Avenida de la')) street = [label, ...args];
        return text(label, ...args);
    };
    drawNavigation(cv, active, { location }, 1, 1000, ui);
    assert.ok(street, 'a long street may be shortened to stay legible near the car');
    const [label, x, baseline, size, , font] = street;
    const half = (Math.ceil(cv.textWidth(label, size, font)) + 26) / 2;
    const badge = require('../../native/javi-carlab/navigation-layout').etaTrafficBounds();
    assert.equal(x, carX);
    assert.ok(baseline - 23 > carY);
    assert.ok(baseline - 23 >= badge.y + badge.h || x - half >= badge.x + badge.w);
});

test('the current street pill avoids ETA and radar after fitting it under the vehicle', t => {
    const navLayout = require('../../native/javi-carlab/navigation-layout');
    const { bmwBox, bmwRadarBounds } = require('../../native/javi-carlab/road-alert-view');
    const { navigationMarkerScale } = require('../../native/javi-carlab/navigation-vehicle-marker');
    const ui = createNavigationUI({ createNavigationMap: () => ({ update() {}, close() {}, draw() {},
        status: () => ({ ready: true }) }) }, () => {});
    t.after(() => ui.close());
    ui.state.orientation = 'heading';
    const name = 'Avenida de la Constitución de Andalucía y de los Descubrimientos';
    const active = { ...nav, state: 'active', currentRoad: name, instruction: { kind: 'turn', metres: 250 } };
    const vehicle = { location, speed: 0 };
    const offset = 21 * navigationMarkerScale('heading') + 4;
    function frame(nav, x, y, radar) {
        ui.update(nav, vehicle, true, 1000);
        const camera = { ...ui.state.camera, perspective: false, streetView: false, pitch: 0, viewport: { ...map } };
        const position = geo(...cameraProjection(camera).toWorld([x, y]), camera.zoom);
        Object.assign(ui.state, { camera, visualLocation: position, mapLocation: position, follow: true });
        const cv = new Recorder(1960, 572), text = cv.text.bind(cv);
        let write;
        cv.text = (label, ...args) => {
            if (label.startsWith('Avenida de')) write = [label, ...args];
            return text(label, ...args);
        };
        drawNavigation(cv, nav, vehicle, 1, 1000, ui, radar);
        assert.ok(write, 'there is room to show a readable part of the street');
        const [label, centre, baseline, size, , font] = write;
        assert.ok(Math.abs(centre - x) < .001, 'the street remains centred under the vehicle');
        const half = (Math.ceil(cv.textWidth(label, size, font)) + 26) / 2;
        return { left: centre - half, right: centre + half, top: baseline - 23, bottom: baseline + 10 };
    }
    const eta = navLayout.eta();
    const traffic = { ...active, traffic: { status: 'heavy', detail: 'queue', delaySeconds: 420 } };
    const underTraffic = frame(traffic, eta.x + eta.w + 130, eta.y - 38 - offset);
    const badge = navLayout.etaTrafficBounds();
    assert.ok(underTraffic.top >= badge.y + badge.h || underTraffic.left >= badge.x + badge.w);
    assert.ok(underTraffic.bottom <= eta.y || underTraffic.left >= eta.x + eta.w,
        'moving the street past the traffic badge must recalculate the gap next to ETA');

    const radar = bmwRadarBounds(bmwBox(ui, active));
    const underRadar = frame(active, radar.x + radar.w + 105, radar.y + 26 - offset, radar);
    assert.ok(underRadar.top >= radar.y + radar.h || underRadar.left >= radar.x + radar.w,
        'the radar panel must not paint over the current street');
    assert.ok(underRadar.top <= radar.y + 27, 'a readable label beside the radar stays close to the vehicle');
});

test('BMW traffic stays on ETA while the radar reserves its own space for drawing and touch', t => {
    const navLayout = require('../../native/javi-carlab/navigation-layout');
    const { bmwBox, bmwRadarBounds } = require('../../native/javi-carlab/road-alert-view');
    const places = [];
    const ui = createNavigationUI({ createNavigationMap: () => ({ update() {}, close() {}, draw() {},
        status: () => ({ ready: true }), localPois: () => places }) }, () => {});
    t.after(() => ui.close());
    ui.state.orientation = 'heading';
    const vehicle = { location, speed: 0 };
    const active = { ...nav, state: 'active', instruction: { kind: 'turn', metres: 250 },
        traffic: { status: 'heavy', detail: 'queue', delaySeconds: 420 } };
    ui.update(active, vehicle, true, 1000);
    const alertBox = bmwBox(ui, active), radarBounds = bmwRadarBounds(alertBox);
    const projection = cameraProjection(ui.state.camera);
    const badge = navLayout.etaTraffic();
    const radar = [alertBox.x + 169, alertBox.y + 64];
    const traffic = [badge.x + 135, badge.y + 49];
    const free = [map.x + 908, map.y + 200];
    for (const [id, point] of [['radar', radar], ['traffic', traffic], ['free', free]]) {
        places.push({ ...geo(...projection.toWorld(point), ui.state.camera.zoom),
            name: 'Cargador ' + id, category: 13000, id });
    }
    let drawn;
    ui.mapLabels.drawFrame = (_, args) => { drawn = args.markers.map(point => point.marker.id); };
    const frame = (bounds) => {
        const cv = new Recorder(1960, 572), write = cv.text.bind(cv);
        let label;
        cv.text = (value, ...args) => {
            if (value === 'Retención') label = args.slice(0, 2);
            return write(value, ...args);
        };
        drawNavigation(cv, active, vehicle, 1, 1000, ui, bounds);
        return label;
    };
    const click = ([x, y]) => { ui.touch('down', x, y); ui.touch('up', x, y); };
    const trafficPosition = frame(radarBounds);
    assert.ok(trafficPosition[0] > badge.x && trafficPosition[0] < badge.x + badge.w);
    assert.deepEqual(drawn, ['free']);
    click(radar);
    click(traffic);
    assert.equal(ui.state.panel, 'none');
    click(free);
    assert.equal(ui.state.pointCard.point.id, 'free');
    ui.activate('point-back');
    assert.deepEqual(frame(), trafficPosition);
    assert.deepEqual(drawn, ['radar', 'free']);
    click(radar);
    assert.equal(ui.state.pointCard.point.id, 'radar');
});

test('free-map labels can use the visible bottom edge without covering the ETA card', t => {
    const { viewport } = require('../../native/javi-carlab/navigation-layout');
    let streets;
    const ui = createNavigationUI({ createNavigationMap: () => ({ update() {}, close() {}, draw() {},
        status: () => ({ ready: true }), streetNames: () => streets }) }, () => {});
    t.after(() => ui.close());
    const vehicle = { location, speed: 0 };
    const screen = viewport({ panel: 'none' });
    const camera = { ...location, bearing: 0, pitch: 0, perspective: false, zoom: 17.35, viewport: screen };
    const projection = cameraProjection(camera);
    const y = map.y + map.h - 32;
    const road = (name, left, right) => ({
        id: name, text: name, kind: 'local', points: [left, right].map(x =>
            geo(...projection.toWorld([x, y]), camera.zoom))
    });
    streets = [road('Calle del Olmo', 106, 325), road('Camino del Pinar', 610, 900)];

    function labels(nav, panel, now) {
        ui.update(nav, vehicle, true, now);
        Object.assign(ui.state, { camera, panel });
        const cv = new Recorder(1960, 572), write = cv.text.bind(cv);
        const painted = new Set();
        cv.text = (value, x, baseline, size, ...args) => {
            if (streets.some(street => street.text === value)) {
                assert.ok(baseline > screen.y + screen.h, 'the label uses space beyond the camera inset');
                assert.ok(baseline < map.y + map.h, 'the label stays above the bottom bar');
                painted.add(value);
            }
            return write(value, x, baseline, size, ...args);
        };
        drawNavigation(cv, nav, vehicle, 1, now, ui);
        drawNavigation(cv.reset(), nav, vehicle, 1, now + 250, ui);
        return Array.from(painted).sort();
    }

    assert.deepEqual(labels(nav, 'none', 1000), ['Calle del Olmo', 'Camino del Pinar']);
    assert.deepEqual(labels({ ...nav, state: 'active' }, 'none', 1400), ['Camino del Pinar']);
    assert.deepEqual(labels(nav, 'settings', 1800), []);
});

test('the main map uses BMW heading at rest, tracks without GNSS in gray and blends into the returning fix', t => {
    const ui = createNavigationUI({ createNavigationMap: () => ({ update() {}, close() {}, draw() {},
        status: () => ({ ready: true }) }) }, () => {});
    t.after(() => ui.close());
    ui.state.orientation = 'north';
    const moving = at => ({ speed: 72, heading: 90, headingSampledAt: at, speedSampledAt: at });
    const gps = { ...moving(1000), speed: 0, location, positionSampledAt: 1000 };
    ui.update(nav, gps, true, 1000);
    assert.equal(ui.state.bearing, 90);
    ui.update(nav, moving(2000), true, 2000);
    assert(ui.state.positionEstimated && ui.state.visualLocation.longitude > location.longitude);
    assert.equal(ui.state.location, undefined);
    assert(ui.animating(2000));
    const cv = new Recorder(1960, 520), triangle = cv.triangle.bind(cv), text = cv.text.bind(cv);
    const colors = [], labels = [];
    cv.triangle = (points, ...inks) => { colors.push(...inks.filter(Boolean)); return triangle(points, ...inks); };
    cv.text = (label, ...args) => { labels.push(label); return text(label, ...args); };
    drawNavigation(cv, nav, moving(2000), 1, 2000, ui);
    assert(colors.some(c => Array.isArray(c) && c.slice(0, 3).every(v => v === c[0]) && c[0] > 80));
    assert(!colors.includes('#FFC069'));
    assert(!labels.some(label => String(label).includes('GPS')));
    const estimate = ui.state.visualLocation;
    const recovered = { latitude: estimate.latitude, longitude: estimate.longitude + .0002 };
    const real = { ...moving(3000), location: recovered, positionSampledAt: 3000 };
    ui.update(nav, real, true, 3000);
    assert.equal(ui.state.positionEstimated, false);
    assert(Math.abs(ui.state.visualLocation.longitude - estimate.longitude) < 1e-9);
    colors.length = 0;
    drawNavigation(cv.reset(), nav, real, 1, 3000, ui);
    assert(colors.includes('#FFC069'));
    ui.update(nav, real, true, 3650);
    assert.equal(ui.state.visualLocation.longitude, recovered.longitude);
});

test('active route labels follow the bounded BMW position through GNSS loss and recovery', t => {
    const east = metres => ({ ...location, longitude: location.longitude + metres / (111195 * Math.cos(location.latitude * Math.PI / 180)) });
    const turn = east(160), end = { ...turn, latitude: turn.latitude + 180 / 111195 };
    const currentRoad = 'Calle del túnel', road = 'Avenida de la salida';
    const streets = [{ id: 'exit', text: road, kind: 'local', points: [turn, end].map(p => ({ mercator: world(p, 0) })) }];
    const ui = createNavigationUI({ createNavigationMap: () => ({ update() {}, close() {}, draw() {},
        streetNames: () => streets, status: () => ({ ready: true }) }) }, () => {});
    t.after(() => ui.close());
    ui.state.orientation = 'north';
    const points = [location, turn, end];
    const moving = (at, heading = 90) => ({ speed: 72, heading, headingSampledAt: at, speedSampledAt: at });
    const cv = new Recorder(1960, 520), drawLabels = ui.mapLabels.drawFrame;
    let drawn;
    ui.mapLabels.drawFrame = (target, frame) => { drawn = frame.roads; return drawLabels(target, frame); };
    const draw = (at, metres, vehicle) => {
        const active = { ...nav, state: 'active', points, currentRoad, instruction: { road, metres, turnPoint: turn } };
        ui.update(active, vehicle, true, at);
        drawNavigation(cv.reset(), active, vehicle, 1, at, ui);
        return drawn;
    };
    const gps = draw(1000, 160, { ...moving(1000), location, positionSampledAt: 1000 });
    assert.deepEqual(gps.map(part => part.text), [currentRoad, road]);
    const estimated = draw(2000, 140, moving(2000));
    assert(ui.state.positionEstimated);
    assert.deepEqual(estimated.map(part => part.text), [currentRoad, road]);
    assert(estimated[0].from.longitude > gps[0].from.longitude);
    assert.deepEqual(estimated[1].to, gps[1].to, 'both anchors still match the same verified turn');

    const offRoute = { ...east(40), latitude: location.latitude + 65 / 111195 };
    assert.deepEqual(draw(3000, 120, { ...moving(3000), location: offRoute, positionSampledAt: 3000 }), []);
    assert(!ui.state.positionEstimated);
    assert(Math.abs(ui.state.visualLocation.latitude - location.latitude) < .0001,
        'the labels use the confirmed fix even while the cursor is still easing into it');
    assert.deepEqual(draw(4000, 100, moving(4000)), [], 'an estimate off the route does not authorize either name');
    assert(ui.state.positionEstimated);
    assert.deepEqual(draw(5000, 100, { ...moving(5000), location: east(60), positionSampledAt: 5000 }).map(part => part.text),
        [currentRoad, road]);
    assert.deepEqual(draw(8100, 100, moving(8100)), [], 'the lost estimate drops the extra route labels');
    assert.equal(ui.state.mapLocation, undefined);
});

test('following speed changes only secondary detail at a fixed scale and manual exploration restores it', t => {
    const { markers, hits } = require('../../native/javi-carlab/navigation-scene');
    const { viewport } = require('../../native/javi-carlab/navigation-layout');
    const streets = [], places = [];
    let reduction;
    const ui = createNavigationUI({ createNavigationMap: () => ({ update() {}, close() {},
        draw(cv, night, now, value) { reduction = value; },
        streetNames: () => streets, localPois: () => places, status: () => ({ ready: true }) }) }, () => {});
    t.after(() => ui.close());
    ui.state.orientation = 'heading';
    const vehicle = { location, speed: 0 };
    ui.update(nav, vehicle, true, 1000);
    ui.activate('zoom-in');
    for (let now = 1100; now <= 3500; now += 100) ui.update(nav, vehicle, true, now);
    ui.state.camera.zoom = 16.72;
    const box = viewport(ui.state), projection = cameraProjection(ui.state.camera);
    const point = (x, y) => geo(...projection.toWorld([box.x + x, box.y + y]), ui.state.camera.zoom);
    for (const [id, kind, y, shield] of [['Calle cercana', 'local', 151, false], ['AP-7', 'highway', Math.round(box.h * .91), true]])
        streets.push({ id, text: id, kind, shield, points: [point(570, y), point(870, y)] });
    places.push({ id: 'parking', name: 'Aparcamiento', category: 11040, ...point(595, 225) },
        { id: 'charge', name: 'Cargador', category: 13000, ...point(760, 225) },
        { id: 'exit', name: 'Salida 62 · AP-7', category: 219, exitNumber: '62', ...point(895, 265) });
    const labels = [], cv = new Recorder(1960, 560);
    const text = cv.text.bind(cv);
    cv.text = (value, ...args) => { labels.push(value); return text(value, ...args); };
    const draw = now => {
        labels.length = 0;
        drawNavigation(cv.reset(), nav, vehicle, 1, now, ui);
        return new Set(labels);
    };
    assert.ok(draw(3500).has('Calle cercana'));
    assert.equal(reduction, 0);
    assert.ok(hits(ui.state, places).some(hit => hit.id === 'local-poi:parking'));
    vehicle.speed = 115;
    for (let now = 3600; now <= 3900; now += 100) ui.update(nav, vehicle, true, now);
    const reduced = markers(ui.state, places).find(marker => marker.id === 'parking');
    assert.ok(reduced && reduced.opacity < 1 && reduced.opacity > 0);
    for (let now = 4000; now <= 5700; now += 100) ui.update(nav, vehicle, true, now);
    const transition = draw(5700);
    assert.ok(reduction > 1);
    assert.equal(ui.state.camera.zoom, 16.72);
    assert.ok(transition.has('AP-7') && transition.has('Calle cercana'));
    assert.ok(ui.mapLabels.moving(5700));
    const cruise = draw(5880);
    assert.ok(cruise.has('AP-7') && !cruise.has('Calle cercana'));
    assert.ok(!ui.mapLabels.moving(5880));
    assert.deepEqual(markers(ui.state, places).map(marker => marker.id), ['charge', 'exit']);
    assert.ok(!hits(ui.state, places).some(hit => hit.id === 'local-poi:parking'));
    for (let now = 5900; now <= 6300; now += 100) ui.update(nav, { location }, true, now);
    assert.deepEqual(markers(ui.state, places).map(marker => marker.id), ['charge', 'exit']);
    ui.touch('down', box.x + 820, box.y + 170);
    ui.touch('move', box.x + 839, box.y + 171);
    ui.touch('up', box.x + 839, box.y + 171);
    assert.equal(ui.state.follow, false);
    draw(6300);
    assert.equal(reduction, 0);
    assert.deepEqual(markers(ui.state, places).map(marker => marker.id), ['parking', 'charge', 'exit']);
    ui.activate('center');
    ui.update(nav, { location, speed: 115 }, true, 6400);
    for (let now = 6500; now <= 8300; now += 100) ui.update(nav, { location, speed: 8 }, true, now);
    assert.deepEqual(markers(ui.state, places).map(marker => marker.id), ['parking', 'charge', 'exit']);
});

test('camera moves smoothly between orientations and keeps manual zoom until recentered', t => {
    const ui = createNavigationUI({ createNavigationMap: () => ({ update() {}, close() {}, draw() {},
        status: () => ({ ready: true }) }) }, () => {});
    t.after(() => ui.close());
    const first = { location, speed: 58 };
    const moving = { location: { ...location, longitude: location.longitude + .0002 }, speed: 58 };
    ui.update(nav, first, true, 1000);
    ui.update(nav, moving, true, 2000);
    assert(ui.state.camera.bearing > 0 && ui.state.camera.bearing < 90);
    assert(ui.state.camera.zoom < streetZoom && ui.state.camera.zoom > 15.8);
    ui.activate('orientation');
    ui.update(nav, moving, true, 2100);
    assert(ui.state.camera.pitch < 71 && ui.state.camera.pitch > 0);
    for (let at = 2200; at <= 4100; at += 100) ui.update(nav, moving, true, at);
    assert.equal(ui.state.camera.pitch, 0);
    assert.equal(ui.state.camera.bearing, 90);
    ui.activate('orientation');
    ui.update(nav, moving, true, 4200);
    assert(ui.state.camera.pitch > 0 && ui.state.camera.pitch < 71);
    for (let at = 4300; at <= 5900; at += 100) ui.update(nav, moving, true, at);
    assert.equal(ui.state.camera.bearing, 0);
    assert.equal(ui.state.camera.pitch, 71);
    assert.equal(ui.state.orientation, 'north');
    ui.activate('zoom-in');
    for (let at = 6000; at <= 6500; at += 100) ui.update(nav, moving, true, at);
    const manual = ui.state.camera.zoom;
    ui.update(nav, { ...moving, speed: 100 }, true, 6600);
    assert.equal(ui.state.camera.zoom, manual);
    ui.activate('center');
    ui.update(nav, { ...moving, speed: 100 }, true, 6700);
    assert(ui.state.camera.zoom < manual);

    const x = map.x + map.w / 2, y = map.y + map.h / 2;
    ui.touch('down', x, y);
    ui.touch('move', x + 44, y);
    ui.touch('up', x + 44, y);
    const explored = ui.state.camera.longitude;
    assert.equal(ui.state.follow, false);
    ui.activate('orientation');
    for (let at = 6800; at <= 8500; at += 100) ui.update(nav, moving, true, at);
    assert.equal(ui.state.camera.bearing, 90);
    assert.equal(ui.state.camera.pitch, 71);
    assert.equal(ui.state.camera.longitude, explored);
});

test('closing independent artwork owners releases the registered pixel buffers', () => {
    const { loadArtwork } = require('../../native/javi-carlab/drivehub-data');
    const { imageById } = require('../../native/javi-carlab/vendor/kit_record');
    const old = imageById.size, first = loadArtwork(), second = loadArtwork();
    const a = first('range'), b = second('range');
    assert.ok(imageById.has(a.imageId) && imageById.has(b.imageId));
    first.close(); assert.equal(imageById.has(a.imageId), false); assert.equal(second('range'), b);
    first.close(); second.close(); assert.equal(imageById.size, old);
});

test('BMW map accepts a pending read while hidden but draws only inside the launcher', (t) => {
    const children = [];
    const map = createBmwMap(() => {}, () => {
        const child = worker();
        children.push(child);
        return child;
    });
    t.after(() => map.close());
    const camera = { ...location, zoom: streetZoom };
    const recorder = new Recorder(1960, 520);
    map.update(camera, false, 0);
    assert.equal(children.length, 0);
    map.update(camera, true, 1000);
    map.update(camera, false, 1250);
    assert.equal(children[0].killed, undefined);
    deliver(children[0]);
    map.draw(recorder, false);
    assert.equal(recorder.words().length, 0);
    map.update(camera, true, 1500);
    assert.equal(children.length, 1);
    map.draw(recorder, false);
    assert.equal(map.status().ready, true);
    map.update({ ...camera, longitude: 25 }, true, 2000);
    map.draw(recorder.reset(), false);
    assert.equal(map.status().ready, false, 'a distant view does not reuse geometry outside its coverage');
    assert.equal(map.status().loading, true);
});

test('perspective foreshortens distant streets and inverts touch with a rotated camera', () => {
    const camera = { ...location, zoom: streetZoom, perspective: true, bearing: 90 };
    const view = cameraProjection(camera);
    const first = view.display([-100, -200]), last = view.display([100, -200]);
    const nearLeft = view.display([-100, 200]), nearRight = view.display([100, 200]);
    assert.ok(last[0] - first[0] < nearRight[0] - nearLeft[0]);
    assert.ok(view.strokeScale(first[1]) < view.strokeScale(nearLeft[1]));
    assert.equal(view.strokeScale(view.screen(location)[1]), 1);
    const flat = cameraProjection({ ...camera, perspective: false });
    assert.equal(flat.strokeScale(first[1]), flat.strokeScale(nearLeft[1]));
    const target = { latitude: 40.4102, longitude: -3.698 };
    const screen = view.screen(target);
    assert.ok(screen[1] < view.screen(location)[1], 'east is ahead when following an eastbound course');
    const resolved = geo(...view.toWorld(screen), camera.zoom);
    assert.deepEqual(world(resolved, 0).map(Math.round), world(target, 0).map(Math.round));
    assert.ok(Math.abs(resolved.latitude - target.latitude) < 1e-8);
    assert.ok(Math.abs(resolved.longitude - target.longitude) < 1e-8);
    assert.equal(view.segment([0, view.near + 1], [1, view.near + 2]), null);
    assert.ok(view.clipTriangle([[0, 0], [1, 0], [0, view.near + 10]]).flat().every(Number.isFinite));
});

test('a provisional land mask keeps the loading view until visible roads or the final packet arrive', t => {
    const camera = { ...location, bearing: 0, pitch: 0, zoom: 16.8, perspective: false };
    const ground = ['land', 40409000, -3702000, 40409000, -3698000, 40411000, -3702000];
    const road = ['local', 40410000, -3701000, 40410000, -3699000];
    for (const variant of ['land', 'BMD', 'Routing']) {
        const child = worker(), local = createBmwMap(() => {}, () => child);
        t.after(() => local.close());
        local.update(camera, true, 1000);
        const request = child.requests[0], tile = request.viewPriority[0];
        const packet = { seq: request.seq, version: 'test', tiles: [[tile, variant === 'BMD' ? [road] : [], [ground]]] };
        assert.equal(request.previewBase, true);
        child.emit('message', { ...packet, basePreview: true, incomplete: true,
            incompleteTiles: [tile], incompleteLineTiles: [tile], previewRoads: variant === 'Routing' ? [road] : undefined });
        local.draw(new Recorder(1920, 720), false, 1300);
        assert.equal(local.status().ready, variant !== 'land');
        assert.equal(local.status().loading, variant === 'land');
        child.emit('message', packet);
        local.draw(new Recorder(1920, 720), false, 2400);
        assert.equal(local.status().ready, true);
    }
});

test('BMW map draws first and fades the verified roofs on arrival and across zoom in both camera modes', (t) => {
    const child = worker(), bmw = createBmwMap(() => {}, () => child);
    t.after(() => bmw.close());
    const cv = new Recorder(1960, 520);
    const camera = { ...location, zoom: streetZoom, perspective: true };
    bmw.update(camera, true, 0);
    assert.equal(child.requests[0].models, undefined);
    deliver(child);
    bmw.draw(cv, false);
    const ground = cv.words().length;
    bmw.update(camera, true, 300);
    const detail = child.requests[1];
    assert.equal(detail.models, true);
    assert.deepEqual(detail.modelCamera, camera, 'the model query uses the camera that draws the map');
    assert.equal(detail.modelPackets, true);
    const { packModelMeshes } = require('../../native/javi-carlab/navigation-model-packet');
    const east = Math.round(location.longitude / degrees), north = Math.round(location.latitude / degrees);
    const models = [{ points: [[east, north, 1700], [east + 3000, north, 1700], [east, north + 3000, 1700]],
        indices: [0, 1, 2] }];
    child.emit('message', { seq: detail.seq, version: 'test', tiles: [], models: packModelMeshes(models) });
    bmw.draw(cv.reset(), false, 320);
    const roof = pack([232, 237, 239, 255]);
    const start = cv.words().slice();
    assert.equal(bmw.animating(320), true);
    bmw.draw(cv.reset(), false, 440);
    const halfway = cv.words();
    const alphaIndex = halfway.findIndex((word, i) => word !== start[i]);
    assert.ok(alphaIndex > 0);
    assert.equal(start[alphaIndex - 1], OP.ALPHA);
    assert.equal(start[alphaIndex], 0, 'the first model reply does not flash opaque');
    assert.equal(halfway[alphaIndex], 0x3f000000, 'stationary fade changes the opacity to .5');
    assert.deepEqual(halfway.slice(alphaIndex + 1), start.slice(alphaIndex + 1));
    assert.equal(child.requests.length, 2);
    bmw.draw(cv.reset(), false, 560);
    assert.ok(cv.words().length > ground, 'adds the elevated roof to the frame');
    assert.ok(cv.words().includes(roof));
    assert.equal(bmw.animating(560), false);
    bmw.update({ ...camera, perspective: false }, true, 600);
    const planar = child.requests.at(-1);
    assert.equal(planar.models, true);
    child.emit('message', { seq: planar.seq, version: 'test', models,
        tiles: [[planar.keys[0], [['linked', 40410000, -3703000, 40410000, -3697000]], []]] });
    bmw.draw(cv.reset(), false, 620);
    assert.ok(cv.words().includes(roof), 'the overhead view uses the real roof outline at ground level');
    assert.equal(child.requests.at(-1).models, true);

    bmw.update({ ...camera, perspective: false }, true, 62000);
    const renewal = child.requests.at(-1);
    assert.notEqual(renewal, planar);
    child.emit('message', { seq: renewal.seq, version: 'test', tiles: [], models: ['bad packet'] });
    bmw.draw(cv.reset(), false, 62000);
    assert.ok(cv.words().includes(roof), 'a malformed packet leaves the last valid roof in the frame');
    for (const [i, perspective] of [false, true].entries()) {
        const now = 63000 + i * 1000;
        bmw.update({ ...camera, zoom: 16.525, perspective }, true, now);
        deliver(child);
        bmw.draw(cv.reset(), false, now);
        assert.equal(bmw.status().ready, true);
        assert.ok(cv.words().includes(roof));
        assert.ok(cv.words().some((word, index, words) => word === OP.ALPHA && words[index + 1] === 0x3f000000),
            'half zoom produces half opacity in either camera');
        bmw.update({ ...camera, zoom: 16.25, perspective }, true, now + 300);
        bmw.draw(cv.reset(), false, now + 300);
        assert.ok(!cv.words().includes(roof), 'there is no abrupt appearance at the minimum model zoom');
        assert.equal(bmw.animating(now + 300), false);
    }
});

test('BMW perspective composes overhead road and railway strokes above models and tunnels below them', t => {
    const child = worker(), engine = createBmwMap(() => {}, () => child);
    t.after(() => engine.close());
    const camera = { ...location, zoom: streetZoom, perspective: true };
    const cv = new Recorder(1960, 520);
    const { packModelMeshes } = require('../../native/javi-carlab/navigation-model-packet');
    const east = Math.round(location.longitude / degrees), north = Math.round(location.latitude / degrees);
    const models = packModelMeshes([{ points: [[east, north, 1700], [east + 3000, north, 1700], [east, north + 3000, 1700]],
        indices: [0, 1, 2] }]);
    const lines = [
        ['collector', 40410000, -3700300, 40410000, -3699700, ['', '', 'tunnel']],
        ['rail', 40410035, -3700300, 40410035, -3699700],
        ['local', 40410070, -3700300, 40410070, -3699700],
        ['highway', 40410100, -3700300, 40410100, -3699700, ['', '', 'bridge']]
    ];
    engine.update(camera, true, 0);
    const first = child.requests[0];
    child.emit('message', { seq: first.seq, version: 'test', tiles: [[first.keys[0], lines, []]] });
    engine.draw(cv, false, 1);
    engine.update(camera, true, 300);
    const detail = child.requests.at(-1);
    child.emit('message', { seq: detail.seq, version: 'test', tiles: [], models });
    engine.draw(cv.reset(), false, 310);
    engine.draw(cv.reset(), false, 550);

    const style = styles.roadStyles(camera.zoom, styles.day);
    const layerColors = [style.collector.tunnel.ink, [232, 237, 239, 255], styles.railwayStyle(camera.zoom, styles.day).ink,
        style.local.ink, style.highway.ink];
    function checkLayerOrder() {
        const order = layerColors.map(color => cv.words().indexOf(pack(color)));
        assert.ok(order.every(offset => offset >= 0), 'all five layers contribute commands');
        assert.deepEqual(order, order.slice().sort((a, b) => a - b));
    }
    checkLayerOrder();
    const triangles = t.mock.method(Recorder.prototype, 'solidTriangles');
    child.emit('message', { seq: detail.seq, version: 'test', routingRoads: [['trunk', 40410135, -3700300, 40410135, -3699700]],
        routingRevision: 1 });
    engine.draw(cv.reset(), false, 560);
    checkLayerOrder();
    assert.ok(cv.words().includes(pack(style.trunk.ink)), 'the supplemental road reaches the renderer');
    assert.equal(triangles.mock.callCount(), 0, 'Routing updates reuse the recording of visible buildings');
});

test('BMW model refresh retains identical geometry and fades only the replacement', (t) => {
    const child = worker(), bmw = createBmwMap(() => {}, () => child);
    t.after(() => bmw.close());
    const cv = new Recorder(1960, 520), camera = { ...location, zoom: streetZoom, perspective: false, bearing: 0 };
    const { packModelMeshes } = require('../../native/javi-carlab/navigation-model-packet');
    const east = Math.round(location.longitude / degrees), north = Math.round(location.latitude / degrees);
    const body = offset => ({ points: [[east + offset, north, 1700], [east + offset + 3000, north, 1700],
        [east + offset, north + 3000, 1700]], indices: [0, 1, 2] });
    const models = packModelMeshes([body(0), body(5000)]);
    bmw.update(camera, true, 0);
    deliver(child);
    bmw.draw(cv, false, 0);
    bmw.update(camera, true, 300);
    child.emit('message', { seq: child.requests.at(-1).seq, version: 'test', tiles: [], models,
        modelsLimited: true, modelSignature: 'initial' });
    bmw.draw(cv.reset(), false, 320);
    bmw.update({ ...camera, bearing: 180 }, true, 1300);
    const refresh = child.requests.at(-1);
    assert.equal(refresh.modelsOnly, true);
    bmw.draw(cv.reset(), false, 1300);
    const previous = cv.words().slice();
    assert.ok(previous.includes(pack([232, 237, 239, 255])));
    const triangles = t.mock.method(Recorder.prototype, 'solidTriangles');
    child.emit('message', { seq: refresh.seq, version: 'test', modelRefresh: true, models: models.slice(),
        modelsLimited: true, modelSignature: 'fresh-signature' });
    bmw.draw(cv.reset(), false, 1310);
    assert.deepEqual(cv.words(), previous);
    assert.equal(triangles.mock.callCount(), 0, 'an unchanged selection does not project the same triangles again');

    bmw.update(camera, true, 2200);
    const replacement = child.requests.at(-1);
    assert.equal(replacement.modelsOnly, true);
    bmw.draw(cv.reset(), false, 2200);
    child.emit('message', { seq: replacement.seq, version: 'test', modelRefresh: true,
        models: packModelMeshes([body(0), body(-5000)]), modelsLimited: true, modelSignature: 'changed-building' });
    const roofRgb = pack([232, 237, 239, 0]) >>> 8;
    function roofOpacities(at) {
        bmw.draw(cv.reset(), false, at);
        const colors = Array.from(cv.words()).filter(word => word >>> 8 === roofRgb);
        assert.equal(colors.length, 6, 'each frame draws the shared roof and exactly one of the changing roofs');
        return [colors[0] & 255, colors[3] & 255].sort((a, b) => a - b);
    }
    assert.deepEqual(roofOpacities(2210), [255, 255]);
    const recorded = triangles.mock.callCount();
    assert.deepEqual(roofOpacities(2270), [128, 255]);
    assert.equal(triangles.mock.callCount(), recorded, 'fading out updates colors without reprojecting');
    assert.deepEqual(roofOpacities(2330), [0, 255]);
    assert.equal(triangles.mock.callCount(), recorded + 1, 'projects the incoming selection at the swap');
    assert.deepEqual(roofOpacities(2390), [128, 255]);
    assert.deepEqual(roofOpacities(2450), [255, 255]);
    assert.equal(triangles.mock.callCount(), recorded + 1, 'the completed fade reuses the incoming recording');
    assert.equal(bmw.animating(), false);
});

test('BMW map prepares while AA is visible and draws on the first frame after switching', async (t) => {
    t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: 1000 });
    let frame;
    const gpu = Object.assign(new EventEmitter(), { place() {}, claim() {}, show() {}, grab() {},
        frame(cv) { frame = cv.words().slice(); }, close() {} });
    const children = [];
    const aa = { ready() {}, frame() {}, status: () => ({ state: 'waiting' }), setVisible() {}, close() {} };
    const session = createSession(gpu, { fixture: {}, aa,
        area: () => ({ x: 0, y: 0, w: 1960, h: 520, scale: 1 }),
        createNavigationMap: invalidate => createBmwMap(invalidate, () => {
            const child = worker();
            children.push(child);
            return child;
        })
    });
    t.after(() => session.close());
    session.telemetry([{ signal: 'rawPositionData', status: 'sample', sampledAt: 1000, freshForMs: 5000,
        fields: { 'position.coordinatesValid': true, 'position.latitude': location.latitude, 'position.longitude': location.longitude } }]);
    session.show(true);
    gpu.emit('ready', {}, { touch: true });
    gpu.emit('state', { onScreen: true });
    const select = id => {
        for (const { x, y } of [layout.settings, layout[id]]) {
            gpu.emit('touch', 'down', x + 8, y + 8);
            gpu.emit('touch', 'up', x + 8, y + 8);
        }
        t.mock.timers.tick(33);
    };
    t.mock.timers.tick(1000);
    assert.equal(children.length, 1, 'warm local tiles before selecting BMW');
    deliver(children[0]);
    select('bmw');
    assert.ok(frame.includes(pack(styles.day.terrain.urban)) || frame.includes(pack(styles.night.terrain.urban)),
        'draw cached cartography in the first BMW frame');
    select('aa');
    assert.equal(children[0].killed, undefined);
    select('bmw');
    assert.equal(children.length, 1);
    gpu.emit('state', { covered: true, onScreen: false });
    assert.equal(children[0].killed, undefined);
});
