'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createBmwMap, streetZoom } = require('../../native/javi-carlab/navigation-bmw-map');
const { createNavigationUI } = require('../../native/javi-carlab/navigation-ui');
const { drawNavigation } = require('../../native/javi-carlab/navigation-view');
const { cameraProjection, clipSegment, geo, world } = require('../../native/javi-carlab/navigation-map');
const { degrees } = require('../../native/javi-carlab/navigation-nds-mesh');
const { layout } = require('../../native/javi-carlab/aa-view');
const createSession = require('../../native/javi-carlab/drivehub-session');
const { map } = require('../../native/javi-carlab/drivehub-state');
const { Recorder, pack, play, layerById } = require('../../native/javi-carlab/vendor/kit_record');
const { drawMapWait } = require('../../native/javi-carlab/panel-wait');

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
                ['woodland', 40409900, -3700800, 40409900, -3700500, 40410100, -3700800],
                ['park', 40410050, -3700400, 40410050, -3700200, 40410200, -3700400],
                ['water', 40410000, -3700000, 40410000, -3699000, 40410500, -3700000]]]] });
}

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
    assert.ok(Math.abs(projection.screen(across100m)[0] - x - 125) < 6);
    const frame = mode => {
        const cv = new Recorder(1960, 520);
        drawNavigation(cv, { ...nav, theme: mode }, vehicle, 1, 2000, ui);
        assert.equal(ui.tiles.status().ready, true);
        assert.ok([...cv.layersUsed].some(id => layerById.get(id).words.includes(pack('#FC681D'))), 'the frame draws the orange arrow by default');
        return cv.words();
    };
    const day = frame('day');
    assert.ok(day.includes(pack('#F0F2F4')));
    assert.ok(day.includes(pack('#748795')));
    assert.ok(day.includes(pack([233, 239, 244, 58])));
    const night = frame('night');
    assert.ok(night.includes(pack('#BAC8D1')));
    for (const [words, surfaces] of [[day, ['#BBCFB9', '#E4E7EA', '#86BD80', '#9AD28B', '#479DC9']],
        [night, ['#233B31', '#3B4756', '#326646', '#3D8056', '#216792']]]) {
        assert.ok(surfaces.every(color => words.includes(pack(color))));
    }
    assert.equal(child.requests.length, 1);
    const centre = [map.x + map.w / 2, map.y + map.h / 2];
    ui.touch('down', ...centre);
    ui.touch('move', centre[0] + 70, centre[1]);
    ui.touch('up', centre[0] + 70, centre[1]);
    assert.ok(ui.state.camera.longitude < location.longitude);
    ui.activate('center');
    ui.update(nav, vehicle, true, 2100);
    assert.equal(ui.state.camera.longitude, location.longitude);
    ui.activate('zoom-in');
    ui.update(nav, vehicle, true, 2150);
    assert.equal(ui.state.camera.zoom, streetZoom);
    ui.update(nav, vehicle, true, 2370);
    assert.equal(ui.state.camera.zoom, (streetZoom + 18) / 2);
    assert.equal(ui.animating(), true);
    ui.update(nav, vehicle, true, 2590);
    assert.equal(ui.state.camera.zoom, 18);
    assert.equal(ui.animating(), false);
    ui.activate('zoom-out');
    ui.update(nav, vehicle, false, 2600);
    assert.equal(ui.animating(), false);
});

test('BMW map requests nearby points once, draws a selectable POI and cancels when hidden', t => {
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
    assert.deepEqual(sent, [{ action: 'map-pois', origin: location }]);
    const scene = require('../../native/javi-carlab/navigation-scene');
    const hit = scene.hits(ui.state).find(item => item.id === 'map-poi:1:17');
    assert(hit);
    render();
    ui.touch('down', hit.x + 22, hit.y + 21); ui.touch('up', hit.x + 22, hit.y + 21);
    assert.equal(sent.at(-1).action, 'select-map-poi');
    assert.equal(sent.at(-1).id, '1:17');
    ui.update(frame, cameraVehicle, false, 1200);
    assert.equal(sent.at(-1).action, 'stop-map-pois');
    assert.equal(scene.hits(ui.state).length, 0);
});

test('BMW panel distinguishes road widths at the same camera depth in both themes', (t) => {
    const child = worker(), panel = createBmwMap(() => {}, () => child);
    t.after(() => panel.close());
    panel.update({ ...location, bearing: 0, zoom: streetZoom, perspective: true, viewport: map }, true, 1000);
    const request = child.requests[0];
    const kinds = ['service', 'local', 'collector', 'arterial', 'highway'];
    const lines = kinds.map(kind => [kind, 40410000, -3701000, 40410000, -3699000]);
    child.emit('message', { seq: request.seq, tiles: [[request.keys[0], lines, []]], version: 'test' });
    for (const [night, colors] of [[false, ['#A1ADB4', '#FCFDFD', '#FAFBFB', '#FAE9C0', '#F4D597']],
        [true, ['#798995', '#B3C0CA', '#C3CFD8', '#DECDAA', '#EBC989']]]) {
        const widths = new Map(), cv = new Recorder(1960, 520);
        panel.draw(cv, night);
        const output = new Recorder(1960, 520);
        output.line = (x1, y1, x2, y2, width, color) => widths.set(pack(color), width);
        play(cv.words(), output);
        const fills = colors.map(color => widths.get(pack(color)));
        assert.ok(fills.every((width, i) => width > (i === 0 ? 0 : fills[i - 1])));
    }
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

test('moving route emits the same clipped lines as geographic projection in both themes', () => {
    const { createRouteLayer } = require('../../native/javi-carlab/navigation-route-layer');
    const layer = createRouteLayer();
    const route = [
        { latitude: 40.41, longitude: -3.76 }, location,
        { latitude: 40.415, longitude: -3.695 }, { latitude: 40.4, longitude: -3.66 }
    ];
    for (const night of [false, true]) {
        const camera = { ...location, bearing: night ? 110 : 20, zoom: 15, perspective: true, viewport: map };
        const projection = cameraProjection(camera);
        const expected = new Recorder(1960, 520), actual = new Recorder(1960, 520);
        const segments = route.slice(1).map((point, i) => {
            const line = projection.segment(projection.ground(route[i]), projection.ground(point));
            return line && clipSegment(line[0], line[1], map);
        }).filter(Boolean);
        for (const [a, b] of segments) expected.line(...a, ...b, 11, night ? '#143A5C' : '#FFFFFF');
        for (const [a, b] of segments) expected.line(...a, ...b, 6, night ? '#74C0FF' : '#2375CD');
        assert.ok(expected.words().length > 0);
        layer.draw(actual, route, camera, projection, map, night);
        assert.deepEqual(actual.words(), expected.words());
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
        latitude: location.latitude - .0005, longitude: location.longitude + .0013 };
    const snapshot = { ...nav, controls: { results: [charger, unresolved, parking] } };
    const vehicle = { location };
    ui.update(snapshot, vehicle, true, 1000);
    const cv = new Recorder(1960, 520);
    drawNavigation(cv, snapshot, vehicle, 1, 1000, ui, true);
    const [x, y] = cameraProjection(ui.state.camera).screen(charger);
    assert.ok(ui.state.roadAlertObstacles.some(box => box.x === x - 20 && box.y === y - 50 && box.h === 54));
    const [unresolvedX] = cameraProjection(ui.state.camera).screen(unresolved);
    assert.ok(!ui.state.roadAlertObstacles.some(box => box.x === unresolvedX - 20 && box.h === 54));
    const [parkingX, parkingY] = cameraProjection(ui.state.camera).screen(parking);
    assert.ok(ui.state.roadAlertObstacles.some(box => box.x === parkingX - 20 && box.y === parkingY - 50 && box.h === 54));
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

test('BMW map stops a pending read when left and discards the obsolete reply', (t) => {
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
    assert.equal(children[0].killed, true);
    deliver(children[0]);
    map.draw(recorder, false);
    assert.equal(recorder.words().length, 0);
    map.update(camera, true, 1500);
    assert.equal(children.length, 2);
    map.draw(recorder, false);
    assert.equal(map.status().ready, false);
    deliver(children[1]);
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

test('BMW map draws first without models and only adds them in the perspective view', (t) => {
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
    const east = Math.round(location.longitude / degrees), north = Math.round(location.latitude / degrees);
    child.emit('message', { seq: detail.seq, version: 'test', tiles: [], models: [{
        points: [[east, north, 1700], [east + 3000, north, 1700], [east, north + 3000, 1700]],
        indices: [0, 1, 2]
    }] });
    bmw.draw(cv.reset(), false);
    const roof = pack([241, 246, 251, 255]);
    assert.ok(cv.words().length > ground, 'adds the elevated roof to the frame');
    assert.ok(cv.words().includes(roof));
    bmw.update({ ...camera, perspective: false }, true, 600);
    bmw.draw(cv.reset(), false);
    assert.ok(!cv.words().includes(roof));
    assert.equal(child.requests.at(-1).models, undefined);
});

test('screen settings and renderer visibility start and stop the BMW map separately from AA', async (t) => {
    t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: 1000 });
    const gpu = Object.assign(new EventEmitter(), { place() {}, claim() {}, show() {}, grab() {}, frame() {}, close() {} });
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
    assert.equal(children.length, 0);
    select('bmw');
    assert.equal(children.length, 1);
    select('aa');
    assert.equal(children[0].killed, true);
    select('bmw');
    assert.equal(children.length, 2);
    gpu.emit('state', { covered: true, onScreen: false });
    assert.equal(children[1].killed, true);
});
