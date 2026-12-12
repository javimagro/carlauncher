'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fsCallbacks = require('node:fs');
const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path');
const { createNavigationUI } = require('../../native/javi-carlab/navigation-ui');
const { controls, paintControls } = require('../../native/javi-carlab/navigation-panels');
const layout = require('../../native/javi-carlab/navigation-layout');
const { poiCategories, poiGroups, poiGroupState } = require('../../native/javi-carlab/map-style');
const scene = require('../../native/javi-carlab/navigation-scene');
const { drawNavigation } = require('../../native/javi-carlab/navigation-view');
const { project, fit } = require('../../native/javi-carlab/navigation-map');
const { remember, suggest, loadHistory } = require('../../native/javi-carlab/navigation-suggestions');
const { map, home, contains } = require('../../native/javi-carlab/drivehub-state');
const { Recorder } = require('../../native/javi-carlab/vendor/kit_record');
const origin = { latitude: 40.4, longitude: -3.7 };
const bookmark = (name, latitude) => ({ name, address: { optionPOILocation: { latitude, longitude: -3.7, coordinatesValid: true } } });
const results = Array.from({ length: 9 }, (_, i) => ({ id: '11:' + i, name: 'Cargador ' + i, metres: 1000 * i,
    type: 'charger', latitude: 40.41 + .01 * i, longitude: -3.71 + .01 * i }));
function rig(options = {}) {
    const sent = [], ui = createNavigationUI({ ...options, navigationCommand(c) { sent.push(c); return true; } }, () => {});
    const nav = { state: 'inactive', points: [], destinations: [], segments: [], theme: 'day' };
    function receive(extra) {
        nav.controls = Object.assign({ request: sent.length ? sent[sent.length - 1].request : 0, busy: false, status: 'results',
            query: '', error: '', results, selected: null, stops: [], plan: null }, extra);
        ui.update(nav, { location: origin }, true);
    }
    function draw() { controls(new Recorder(1960, 520), ui, nav); }
    function tap(id) {
        draw(); const b = ui.state.buttons.find((a) => a.id === id && !a.disabled); assert(b, 'No enabled ' + id);
        ui.touch('down', b.x + b.w / 2, b.y + b.h / 2); ui.touch('up', b.x + b.w / 2, b.y + b.h / 2);
    }
    ui.update(nav, { location: origin }, true);
    return { ui, sent, nav, receive, draw, tap };
}
function insideFrame(s, points) {
    const b = layout.viewport(s);
    for (const p of points) {
        const xy = project(p, s.camera);
        assert(xy[0] >= b.x + 22 && xy[0] <= b.x + b.w - 22, 'horizontal padding');
        assert(xy[1] >= b.y + 22 && xy[1] <= b.y + b.h - 22, 'vertical padding');
    }
}

test('the compass keeps its base fixed and both tips aligned as the map crosses north', (t) => {
    const r = rig({ createNavigationMap: () => ({ update() {}, close() {}, draw() {}, status: () => ({ ready: true }) }) });
    t.after(() => r.ui.close());
    const cv = new Recorder(1960, 520), tips = [], bases = [], north = [], south = [];
    const triangle = cv.triangle.bind(cv), card = cv.card.bind(cv);
    cv.triangle = (points, color, ...rest) => {
        if (color === '#FFAAA0') north.push(points);
        if (color === '#F8FDFF') south.push(points);
        return triangle(points, color, ...rest);
    };
    cv.card = (x, y, w, h, radius, stops) => {
        if (w === 48 && h === 48) bases.push([x, y, radius]);
        return card(x, y, w, h, radius, stops);
    };
    const position = { location: origin }, x = map.x + map.w - 37, y = map.y + 35;
    for (const bearing of [0, 90, 180, 270, 359, 0]) {
        r.ui.state.camera.bearing = bearing;
        drawNavigation(cv, r.nav, position, 1, 2000, r.ui);
        tips.push(north.at(-1)[0]);
    }
    assert.deepEqual(tips.slice(0, 4).map(point => point.map(Math.round)),
        [[x, y - 18], [x - 18, y], [x, y + 18], [x + 18, y]]);
    assert(tips[4][0] > x && Math.hypot(tips[4][0] - tips[5][0], tips[4][1] - tips[5][1]) < 0.4);
    assert.deepEqual(bases, tips.map(() => [x - 24, y - 24, 24]));
    assert.deepEqual(north[0].slice(1), [[x - 4.25, y - 1], [x + 4.25, y - 1]]);
    assert.deepEqual(south[0], [[x, y + 18], [x - 4.25, y + 1], [x + 4.25, y + 1]]);
    for (let i = 0; i < tips.length; i++) {
        assert(Math.abs(north[i][0][0] + south[i][0][0] - 2 * x) < .001);
        assert(Math.abs(north[i][0][1] + south[i][0][1] - 2 * y) < .001);
    }

    const zoom = r.ui.state.camera.zoom;
    r.ui.touch('down', x, y);
    r.ui.touch('cancel', x, y);
    assert.equal(r.ui.state.orientation, 'perspective');
    r.ui.touch('down', x, y); r.ui.touch('up', x, y);
    assert.equal(r.ui.state.orientation, 'heading');
    r.ui.touch('down', x, y); r.ui.touch('up', x, y);
    assert.equal(r.ui.state.orientation, 'north');
    assert.equal(r.ui.state.camera.zoom, zoom);
    r.tap('orientation');
    assert.equal(r.ui.state.orientation, 'perspective');

    const now = Date.now();
    for (let step = 0; step < 15; step++) r.ui.update(r.nav, { ...position, heading: 359 }, true, now + step * 100);
    assert.equal(r.ui.state.camera.bearing, 359);
    for (let step = 15; step < 30; step++) {
        r.ui.update(r.nav, { ...position, heading: 0 }, true, now + step * 100);
        const bearing = r.ui.state.camera.bearing;
        assert(bearing >= 359 || bearing === 0, 'camera turns across north through the short arc');
    }
    assert.equal(r.ui.state.camera.bearing, 0);
});

test('compact ETA keeps fixed toolbar geometry, real readings and touchable actions', (t) => {
    const r = rig(); t.after(() => r.ui.close());
    const toolbarIds = ['settings', 'audio', 'chargers', 'recent', 'orientation', 'assistant'];
    const toolbarButtons = () => r.ui.state.buttons.filter(b => toolbarIds.includes(b.id))
        .map(({ id, x, y, w, h }) => ({ id, x, y, w, h }));
    r.draw();
    const inactiveToolbar = toolbarButtons();
    assert.equal(inactiveToolbar.length, 6);
    Object.assign(r.nav, { state: 'active', at: new Date(2026, 0, 1, 23, 36).getTime(),
        destinations: [{ final: true, metres: 92000, seconds: 3960 }], energy: { source: 'bmw', destinationSoc: 0 } });
    r.receive({});
    const cv = new Recorder(1960, 520), labels = new Map();
    const text = cv.text.bind(cv);
    cv.text = (label, ...args) => { labels.set(label, args); return text(label, ...args); };
    controls(cv, r.ui, r.nav);
    const eta = layout.eta();
    const actions = r.ui.state.buttons.filter((b) => b.x >= eta.x && b.x < eta.x + eta.w &&
        b.y >= eta.y && b.y < eta.y + eta.h);
    assert.deepEqual([eta.w, eta.h], [510, 62]);
    assert.deepEqual(actions.map(button => button.id), ['stop', 'add-stop-search', 'route-panel']);
    assert(actions.every(b => b.w >= 44 && b.h >= 44 && b.x + b.w <= eta.x + eta.w && b.y + b.h <= eta.y + eta.h));
    assert.deepEqual(toolbarButtons(), inactiveToolbar);
    const assistant = r.ui.state.buttons.find(b => b.id === 'assistant');
    assert(eta.y - assistant.y - assistant.h >= 8);
    const headings = ['Tiempo', 'Llegada', 'Distancia', 'Batería'];
    function checkColumns(values) {
        assert(headings.every(label => !labels.has(label)));
        const positions = values.map(value => labels.get(value));
        for (const [i, value] of values.entries()) {
            const [x, y, size, , options] = positions[i];
            const right = i < 2 ? positions[i + 1][0] - 27 : actions[0].x - 7;
            assert(y > eta.y && y < eta.y + eta.h);
            assert(x + cv.textWidth(value, size, options) <= right);
        }
        const remaining = labels.get('1 h y 6 min');
        assert.equal(remaining[0], positions[0][0]);
        assert(remaining[1] > positions[0][1] && remaining[1] < eta.y + eta.h);
    }
    checkColumns(['00:42', '92 km', '0 %']);
    r.nav.destinations[0].metres = 50000000;
    r.nav.energy.destinationSoc = 100;
    for (const scale of [1, 2880 / 1960]) {
        cv.textScale = scale;
        labels.clear();
        controls(cv.reset(), r.ui, r.nav);
        checkColumns(['00:42', '50000 km', '100 %']);
    }
    r.nav.energy = { source: 'demo', destinationSoc: 50 };
    r.nav.destinations[0].metres = null;
    labels.clear();
    controls(cv.reset(), r.ui, r.nav);
    checkColumns(['00:42', '— km', '—']);
    assert(!labels.has('50 %'));
    r.nav.destinations = [];
    labels.clear();
    controls(cv.reset(), r.ui, r.nav);
    assert(labels.has('— min') && labels.has('—:—') && labels.has('— km') && labels.has('—'));
    r.tap('stop');
    assert.equal(r.ui.state.panel, 'stop');
    assert.equal(r.sent.length, 0);
    r.tap('close');
    r.tap('add-stop-search');
    assert.equal(r.ui.state.addingStop, 'active');
    r.ui.activate('add-stop');
    assert.equal(r.sent[0].activeRoute, true);
    r.receive({});
    r.ui.activate('close');
    r.tap('route-panel');
    assert.equal(r.ui.state.panel, 'route');
    assert.equal(r.sent[1].action, 'itinerary');
});

test('Traffic bubble sits above ETA and leaves the readings and actions clear', (t) => {
    const r = rig(); t.after(() => r.ui.close());
    const eta = layout.eta(), badge = layout.etaTraffic(), cv = new Recorder(1960, 520), labels = new Map();
    const text = cv.text.bind(cv), triangle = cv.triangle.bind(cv), amber = [];
    cv.text = (label, ...args) => { labels.set(label, args); return text(label, ...args); };
    cv.triangle = (points, color, ...args) => {
        if (color === '#FFCF76') amber.push(points);
        return triangle(points, color, ...args);
    };
    Object.assign(r.nav, { state: 'active', destinations: [{ final: true, metres: 92000, seconds: 3960 }],
        energy: { source: 'bmw', destinationSoc: 17 } });
    r.receive({});
    for (const theme of ['day', 'night']) {
        r.nav.theme = theme;
        delete r.nav.traffic;
        controls(cv.reset(), r.ui, r.nav);
        const time = labels.get('1 h y 6 min'), battery = labels.get('17 %');
        for (const [seconds, delay] of [[420, '+7 min'], [8100, '+2 h y 15 min']]) {
            labels.clear(); amber.length = 0;
            r.nav.traffic = { status: 'heavy', detail: 'queue', delaySeconds: seconds };
            controls(cv.reset(), r.ui, r.nav);
            assert.deepEqual(labels.get('1 h y 6 min'), time);
            assert.deepEqual(labels.get('17 %'), battery);
            const [labelX, labelY, , labelColor] = labels.get('Retención');
            const [secondX, secondY] = labels.get('en ruta');
            const [delayX, delayY, size, delayColor, font] = labels.get(delay);
            assert.equal(labelX, secondX);
            if (seconds === 420) assert.equal(labelX, delayX);
            assert.equal(labelColor, '#F5F8FF'); assert.equal(delayColor, '#FFCF76'); assert.equal(font.font, 'bold');
            assert(secondY - labelY >= 15 && delayY - secondY >= 23);
            assert(delayX >= badge.x + 17);
            assert(delayX + cv.textWidth(delay, size, font) <= badge.x + badge.w - 16);
            assert(amber.length === 1 && amber[0].every(([x]) => x <= labelX - 10));
            assert(badge.x > layout.toolbar().x + layout.toolbar().size);
            assert(badge.x + badge.w < eta.x + eta.w);
            const badgeBounds = layout.etaTrafficBounds();
            assert(eta.y - badgeBounds.y - badgeBounds.h >= 4);
        }
    }
});

test('reopening the active route shows remaining distance, arrival battery and completed stops', t => {
    const r = rig();
    t.after(() => r.ui.close());
    Object.assign(r.nav, { state: 'active', destinations: [{ final: true, metres: 38000, seconds: 1800 }],
        segments: [{ name: 'Área de recarga', charging: true, completed: true }, { name: 'Destino BMW', charging: false }],
        energy: { source: 'bmw', destinationSoc: 42 } });
    r.receive({});
    r.tap('route-panel');
    const labels = [];
    const cv = new Recorder(1960, 520);
    const text = cv.text.bind(cv);
    cv.text = (label, ...args) => { labels.push(label); return text(label, ...args); };
    controls(cv, r.ui, r.nav);
    assert(labels.includes('30 min · 38,0 km'));
    assert(labels.includes('Batería al llegar: 42 %'));
    r.tap('route-page:stops');
    labels.length = 0;
    controls(cv, r.ui, r.nav);
    for (const label of ['Área de recarga', 'Parada completada', 'Destino BMW', 'Llegada 42 %']) assert(labels.includes(label), label);
});

test('route settings save during loading even if the first replacement is temporarily blocked', async (t) => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'bmw-nav-prefs-'));
    const navigationFile = path.join(root, 'navigation.json');
    await fs.writeFile(navigationFile, JSON.stringify({ preferences: { arrival: 25, motorways: false, operator: 'Antiguo',
        'poi-poi': false, 'poi-parking': false, 'poi-hospital': true }, theme: 'day' }));
    const rename = fsCallbacks.rename;
    let replacements = 0;
    t.mock.method(fsCallbacks, 'rename', (file, dest, callback) => {
        if (dest === navigationFile && replacements++ === 0) {
            setImmediate(() => callback(Object.assign(new Error('test blocked replacement'), { code: 'EPERM' })));
        } else rename(file, dest, callback);
    });
    const ui = createNavigationUI({ navigationFile }, () => {});
    let restored;
    t.after(async () => { ui.close(); if (restored) restored.close(); await fs.rm(root, { recursive: true, force: true }); });
    ui.activate('settings'); ui.activate('pref:tolls'); ui.activate('minimum-power:0');
    let saved;
    const saveDeadline = Date.now() + 4000;
    do {
        saved = JSON.parse(await fs.readFile(navigationFile, 'utf8'));
        if (saved.preferences.tolls === false) break;
        await new Promise((resolve) => setTimeout(resolve, 25));
    } while (Date.now() < saveDeadline);
    const migratedFilters = Object.fromEntries(poiCategories.map(type =>
        ['poi-' + type, ['charger', 'fuel', 'hospital'].includes(type)]));
    assert.deepEqual(saved.preferences, { tolls: false, arrival: 25, minPower: 0, motorways: false, ...migratedFilters });
    assert(replacements >= 2);
    restored = createNavigationUI({ navigationFile }, () => {});
    const loadDeadline = Date.now() + 4000;
    while (restored.state.preferences.arrival !== 25 && Date.now() < loadDeadline) {
        await new Promise((resolve) => setTimeout(resolve, 25));
    }
    assert.deepEqual(restored.state.preferences, { charging: true, tolls: false, arrival: 25, minPower: 0, motorways: false, ...migratedFilters });
});
test('charger list frames only its visible numbered rows beside the panel, including after scrolling', () => {
    const r = rig(); r.ui.activate('chargers'); r.receive(); r.draw();
    assert.equal(scene.markers(r.ui.state).length, 2);
    assert.deepEqual(scene.markers(r.ui.state).map((m) => m.label), ['1', '2']);
    insideFrame(r.ui.state, results.slice(0, 2));
    assert(layout.viewport(r.ui.state).x > layout.panel(r.ui.state).x + layout.panel(r.ui.state).w);
    const before = r.ui.state.camera;
    r.tap('page-down'); r.draw();
    assert.equal(r.ui.state.offset, 2); assert.notEqual(before, r.ui.state.camera);
    assert.deepEqual(scene.markers(r.ui.state).map((m) => m.label), ['3', '4']);
    insideFrame(r.ui.state, results.slice(2, 4));
    for (let n = 0; n < 15; n++) r.ui.activate('page-down');
    assert.equal(r.ui.state.offset, results.length - 2); r.ui.close();
});
test('a marker and its list row select the same BMW result; Back restores scroll and row focus', () => {
    const r = rig(); r.ui.activate('chargers'); r.receive(); r.ui.activate('page-down'); r.draw();
    // Availability is overridden only by this test. The installed provider stays unavailable.
    r.ui.tiles.status = () => ({ ready: true });
    const marker = scene.hits(r.ui.state)[1]; assert(marker);
    r.ui.touch('down', marker.x + 22, marker.y + 22); r.ui.touch('up', marker.x + 22, marker.y + 22);
    assert.equal(r.sent[1].action, 'select'); assert.equal(r.sent[1].id, results[3].id);
    r.receive({ status: 'detail', selected: Object.assign({ phone: '', details: [] }, results[3]) });
    assert.equal(r.ui.state.panel, 'detail'); r.tap('back');
    assert.equal(r.ui.state.panel, 'search'); assert.equal(r.ui.state.offset, 2);
    assert.equal(r.ui.state.searchKind, 'chargers'); assert.equal(r.ui.state.focus, 'result:11:3');
    insideFrame(r.ui.state, results.slice(2, 4)); r.ui.close();
});
test('closing during a destination lookup keeps late detail and repeated snapshots closed', () => {
    const r = rig(); r.ui.activate('chargers'); r.receive(); r.tap('result:11:0'); r.tap('close');
    r.receive({ status: 'detail', selected: Object.assign({ phone: '' }, results[0]) });
    assert.equal(r.ui.state.panel, 'none');
    r.ui.update(r.nav, { location: origin }, true); assert.equal(r.ui.state.panel, 'none');
    r.ui.close();
});
test('wheel traverses offscreen results, scrolls into view and never starts guidance by browsing', () => {
    const r = rig(); r.ui.activate('chargers'); r.receive(); r.draw();
    r.ui.controller({ knob: 0, press: 0, tilt: 0 });
    for (let i = 1; i <= 7; i++) { r.ui.controller({ knob: i, press: 0, tilt: 0 }); r.draw(); }
    assert.equal(r.ui.state.focus, 'result:11:6'); assert.equal(r.ui.state.offset, 5);
    assert.equal(r.sent.length, 1);
    r.ui.controller({ knob: 7, press: 1, tilt: 0 }); r.ui.controller({ knob: 7, press: 0, tilt: 0 });
    assert.equal(r.sent[1].action, 'select'); assert.equal(r.sent[1].id, '11:6'); r.ui.close();
});
test('vertical controller steps advance the navigation results one item at a time', () => {
    const r = rig(); r.ui.activate('chargers'); r.receive(); r.draw();
    const input = (tilt) => r.ui.controller({ knob: 0, press: 0, tilt });
    input(0); input(7); input(8);
    assert.equal(r.ui.state.focus, 'result:11:0');
    input(0); input(7); input(0); input(7);
    assert.equal(r.ui.state.focus, 'result:11:2');
    assert.equal(r.ui.state.offset, 1);
    input(0); input(1);
    assert.equal(r.ui.state.focus, 'result:11:1');
    assert.equal(r.sent.length, 1); r.ui.close();
});
test('CarLauncher suggestions combine habits and distance, exclude the current site and cap the list at three', () => {
    const now = new Date(2026, 10, 15, 9).getTime(), day = 86400000;
    let history = [];
    const habitual = bookmark('Habitual', 40.9);
    for (let i = 8; i >= 1; i--) history = remember(history, habitual, now - i * day, true, origin);
    const recent = bookmark('Otra zona', 40.85), nearby = bookmark('Cerca', 40.42);
    history = remember(history, recent, now - 1000, false, { latitude: 41, longitude: -3.7 });
    history = remember(history, nearby, now - 2000, false, origin);
    history = remember(history, bookmark('Aquí', origin.latitude), now - 3000, true, origin);
    assert.equal(remember(history, nearby, now, false, origin), history, 'a repeated selection is deduplicated');
    const data = loadHistory(JSON.parse(JSON.stringify(history)), []);
    const ranked = suggest(data, [habitual, bookmark('Otro favorito', 40.5)], origin, now);
    assert.equal(ranked[0].name, 'Habitual');
    assert.equal(ranked.length, 3);
    assert(!ranked.some((row) => row.name === 'Aquí'));
    assert(suggest(data, [], null, now).every((row) => row.metres === null));
});

test('the main search shows three saved places and prepares the selected route without starting guidance', () => {
    const r = rig();
    const favorite = bookmark('Destino conocido', 40.45);
    r.ui.state.favorites = [favorite, bookmark('Otro', 40.5), bookmark('Tercero', 40.6), bookmark('Cuarto', 40.7)];
    r.receive();
    assert.equal(r.ui.state.panel, 'none');
    assert.deepEqual(r.ui.state.quickDestinations.map((s) => s.name), ['Destino conocido', 'Otro', 'Tercero']);
    assert.equal(r.ui.state.keyboard, false);
    const cv = new Recorder(1960, 520), backgrounds = [], dots = [];
    for (const op of ['roundRect', 'strokeRoundRect', 'card']) {
        const draw = cv[op].bind(cv);
        cv[op] = (x, y, w, h, ...rest) => {
            backgrounds.push({ x, y, w, h });
            draw(x, y, w, h, ...rest);
        };
    }
    const circle = cv.circle.bind(cv);
    cv.circle = (x, y, radius, ...rest) => {
        if (radius === 3.5) dots.push([x, y]);
        circle(x, y, radius, ...rest);
    };
    r.ui.state.focus = 'suggestion:0';
    controls(cv, r.ui, r.nav);
    const byId = id => r.ui.state.buttons.find(button => button.id === id);
    for (const id of ['suggestion:0', 'suggestion:1', 'suggestion:2']) {
        const row = byId(id);
        assert(!backgrounds.some(box => box.x >= row.x && box.y >= row.y &&
            box.y < row.y + row.h && box.w === row.w && box.h === row.h));
    }
    const first = byId('suggestion:0');
    assert(dots.some(([x, y]) => x === first.x + 5 && y === first.y + first.h / 2));
    assert.equal(byId('search').x + byId('search').w, byId('search-voice').x);
    const overlay = layout.upperStack(r.ui.state, r.nav);
    assert.equal(overlay.w, 378);
    assert.equal(byId('search').w + byId('search-voice').w, overlay.w);
    assert.equal(first.x + first.w + 5, byId('search').x + overlay.w);
    assert.equal(layout.upperStack(r.ui.state, { state: 'active', instruction: {} }).w, 420);
    assert(byId('suggestion:0').y > byId('search').y + byId('search').h);
    assert(byId('orientation').x < byId('search').x);
    assert(byId('assistant').x < byId('search').x);
    assert.equal(byId('assistant:open-text'), undefined);
    assert.equal(byId('zoom-in'), undefined);
    assert.equal(byId('zoom-out'), undefined);
    assert.equal(byId('parking'), undefined);
    r.tap('suggestion:0');
    assert.equal(r.sent[0].action, 'restore');
    assert.deepEqual(r.sent[0].bookmark, favorite);
    r.receive({ busy: true, status: 'detail', selected: { ...favorite, latitude: 40.45, longitude: -3.7 } });
    assert.equal(r.sent.length, 1);
    r.receive({ status: 'detail', selected: { ...favorite, latitude: 40.45, longitude: -3.7 } });
    assert.equal(r.sent[1].action, 'route');
    assert.equal(r.ui.state.panel, 'route');
    assert(!r.sent.some((command) => command.action === 'start'));
    r.receive({ status: 'preview', plan: { key: '80:3', arrival: 15, charging: false } });
    r.ui.activate('close'); r.tap('search');
    assert.equal(r.ui.state.keyboard, true); r.ui.activate('back'); assert.equal(r.ui.state.panel, 'none');
    r.ui.close();
});

test('closing a recent destination before the response never opens or calculates a route', () => {
    const r = rig(), saved = bookmark('Destino', 40.45);
    r.ui.state.favorites = [saved]; r.receive(); r.tap('suggestion:0'); r.ui.activate('close');
    r.receive({ status: 'detail', selected: saved });
    assert.equal(r.ui.state.panel, 'none');
    assert.deepEqual(r.sent.map((command) => command.action), ['restore']); r.ui.close();
});

test('confirmed navigation persists a visit with its departure position and suggests it after reopening', async (t) => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'bmw-nav-history-'));
    const navigationFile = path.join(root, 'navigation.json'), r = rig({ navigationFile });
    let restored;
    t.after(async () => {
        r.ui.close();
        if (restored) restored.ui.close();
        await fs.rm(root, { recursive: true, force: true });
    });
    r.ui.assistantSearch('Estación', false); r.receive();
    r.ui.activate('result:11:0');
    const selected = bookmark('Estación', 40.45);
    r.receive({ status: 'detail', selected });
    r.ui.activate('route');
    r.receive({ status: 'preview', selected, plan: { key: '80:3', arrival: 15, charging: false } });
    r.ui.activate('start');
    r.receive({ status: 'guiding', selected });
    let history;
    const deadline = Date.now() + 3000;
    while (!history && Date.now() < deadline) {
        try {
            const record = JSON.parse(await fs.readFile(navigationFile, 'utf8')).destinationHistory[0];
            if (record && record.uses.some((use) => use.navigated)) history = record;
        } catch (_) {}
        if (!history) await new Promise((resolve) => setTimeout(resolve, 25));
    }
    assert(history);
    assert.deepEqual(history.uses.map((use) => [use.navigated, use.origin]), [[false, origin], [true, origin]]);
    r.ui.close();
    restored = rig({ navigationFile });
    const reloadDeadline = Date.now() + 3000;
    while (!restored.ui.state.recent.length && Date.now() < reloadDeadline) await new Promise((resolve) => setTimeout(resolve, 25));
    restored.receive();
    assert.equal(restored.ui.state.quickDestinations[0].name, 'Estación');
});

test('touch scroll cannot activate the crossed row and a map drag cannot scroll the list', () => {
    const r = rig(); r.ui.activate('chargers'); r.receive(); r.draw(); const b = layout.listBounds(r.ui.state);
    r.ui.touch('down', b.x + 20, b.y + 220); r.ui.touch('move', b.x + 20, b.y + 70); r.ui.touch('up', b.x + 20, b.y + 70);
    assert.equal(r.ui.state.offset, 2); assert.equal(r.sent.length, 1);
    const v = layout.viewport(r.ui.state);
    r.ui.touch('down', v.x + 60, v.y + 150); r.ui.touch('up', v.x + 60, v.y + 50);
    assert.equal(r.ui.state.offset, 2); r.ui.close();
});
test('route overview fits its bends, origin, stops and destination without borrowing a different active route', () => {
    const r = rig(); const stops = [results[3], results[6]];
    r.ui.activate('route-panel'); r.receive({ status: 'preview', stops, plan: { key: '80:3', arrival: 15, charging: true } });
    r.nav.route = { key: '12:8' }; r.nav.points = [{ latitude: 20, longitude: 30 }, { latitude: 30, longitude: 40 }];
    r.ui.update(r.nav, { location: origin }, true); assert.deepEqual(scene.routePoints(r.ui.state), []);
    insideFrame(r.ui.state, [origin].concat(stops));
    const bend = { latitude: 40.7, longitude: -4.2 };
    r.nav.route = { key: '80:3' }; r.nav.points = [origin, bend, stops[0], stops[1]];
    r.ui.update(r.nav, { location: origin }, true); insideFrame(r.ui.state, r.nav.points);
    assert.deepEqual(scene.markers(r.ui.state).map((m) => m.kind), ['origin', 'number', 'destination']);
    assert.equal(r.ui.state.preferences.arrival, 15);
    assert(!r.sent.some((c) => c.action === 'start')); r.ui.close();
});
test('route subpages and adding a stop preserve the existing destination intent and need explicit Start', () => {
    const r = rig(); r.ui.activate('route-panel');
    const plan = { key: '80:3', arrival: 15, charging: true }, stops = [results[6]];
    r.receive({ status: 'preview', stops, plan });
    r.tap('route-page:battery'); assert.equal(r.ui.state.routePage, 'battery');
    r.tap('arrival-up'); assert.equal(r.ui.state.preferences.arrival, 20);
    r.tap('back'); assert.equal(r.ui.state.routePage, 'summary');
    r.tap('add-stop-search'); assert.equal(r.ui.state.addingStop, true);
    r.ui.state.query = 'Área de recarga'; r.tap('keyboard-done'); r.receive({ stops, plan });
    r.tap('result:11:0'); r.receive({ status: 'detail', stops, plan, selected: Object.assign({ address: { test: true }, phone: '' }, results[0]) });
    r.tap('add-stop'); assert.equal(r.sent[r.sent.length - 1].action, 'add-stop');
    assert(!r.sent.some((c) => c.action === 'start')); r.ui.close();
});
test('all panels keep touch controls in the map, outside home, including both keyboard pages and themes', () => {
    const r = rig(); r.receive({ stops: results.slice(0, 7), plan: { key: '80:3', arrival: 15, charging: true } });
    for (const theme of ['day', 'night']) for (const panel of ['none', 'search', 'detail', 'route', 'settings', 'recent', 'stop']) {
        for (const page of ['summary', 'stops', 'battery']) {
            Object.assign(r.ui.state, { theme, panel, routePage: page, keyboard: panel === 'search' && page !== 'summary', keyboardNumbers: page === 'battery', searchKind: 'chargers' });
            r.draw();
            for (const b of r.ui.state.buttons) {
                assert(b.x >= map.x && b.y >= map.y && b.x + b.w <= map.x + map.w && b.y + b.h <= map.y + map.h, panel + ':' + b.id);
                assert(!contains(home, b.x + b.w / 2, b.y + b.h / 2));
            }
        }
    }
    r.ui.close();
});
test('partial coordinates never create a marker; fitting the antimeridian uses the free panel viewport', () => {
    const r = rig(); r.ui.activate('chargers');
    r.receive({ results: [{ id: '11:0', name: 'Sin posición', type: 'charger', metres: null }, results[1]] });
    assert.equal(scene.markers(r.ui.state).length, 1); insideFrame(r.ui.state, [results[1]]);
    const points = [{ latitude: 10, longitude: 179.9 }, { latitude: 10.1, longitude: -179.9 }];
    r.ui.state.camera = fit(points, layout.viewport(r.ui.state)); insideFrame(r.ui.state, points);
    assert(r.ui.state.camera.zoom > 8); r.ui.close();
});

test('reference keyboard edits at the cursor, clears text and submits only on the primary action', () => {
    const r = rig(); r.tap('search'); r.draw();
    const field = r.ui.state.buttons.find(b => b.id === 'query'), keys = layout.keyboardBounds();
    assert.equal(field.y, layout.panel(r.ui.state).y);
    assert(field.y + field.h + 80 < keys.y);
    const keyButtons = r.ui.state.buttons.filter(b => b.id.startsWith('key:'));
    assert(keyButtons.every(b => b.x >= keys.x && b.x + b.w <= keys.x + keys.w && b.y >= keys.y));
    assert(Math.max(...keyButtons.map(b => b.x + b.w)) >= map.x + map.w - 24);
    for (const letter of 'MADRID') r.ui.activate('key:' + letter);
    r.tap('cursor-left'); r.tap('erase'); r.ui.activate('key:Í');
    assert.equal(r.ui.state.query, 'MADRÍD'); assert.equal(r.sent.length, 0);
    r.tap('cursor-right'); r.tap('key: '); r.ui.activate('key:2');
    assert.equal(r.ui.state.query, 'MADRÍD 2');
    r.tap('clear'); assert.equal(r.ui.state.query, ''); assert.equal(r.ui.state.cursor, 0);
    r.ui.activate('key:A'); r.tap('keyboard-done'); assert.equal(r.sent[0].query, 'A'); r.ui.close();
});

test('busy actions keep their search kind and the map recentres after a pan', () => {
    const r = rig(); r.ui.activate('search'); r.ui.state.query = 'Madrid'; r.ui.activate('keyboard-done');
    r.ui.activate('chargers'); assert.equal(r.ui.state.searchKind, 'text'); assert.equal(r.sent.length, 1);
    r.receive(); r.ui.tiles.status = () => ({ ready: true }); r.tap('close');
    assert.equal(r.ui.state.panel, 'none');
    r.draw();
    const view = layout.viewport(r.ui.state);
    r.ui.touch('down', view.x + 550, view.y + 200);
    r.ui.touch('move', view.x + 620, view.y + 200);
    r.ui.touch('up', view.x + 620, view.y + 200);
    assert.equal(r.ui.state.follow, false);
    const start = r.ui.state.camera.longitude;
    r.tap('center');
    assert.equal(r.ui.state.follow, true);
    const update = at => r.ui.update(r.nav, { location: origin }, true, at);
    update(1000);
    assert.ok(Math.abs(r.ui.state.camera.longitude - start) < 1e-8);
    update(1325);
    assert.ok(Math.abs(r.ui.state.camera.longitude - (start + origin.longitude) / 2) < 1e-8);
    update(1650);
    assert.equal(r.ui.state.camera.longitude, origin.longitude);
    assert.equal(r.ui.animating(), false);
    r.draw(); assert(!r.ui.state.buttons.some(b => b.id === 'center'));
    r.ui.close();
});

test('closing a preview restores the active BMW route, not the private preview stops', () => {
    const r = rig(); r.ui.activate('route-panel');
    r.receive({ status: 'preview', stops: [results[8]], plan: { key: '80:3', arrival: 15, charging: true } });
    r.nav.route = { key: '10:2' }; r.nav.points = [origin, results[1]];
    r.nav.destinations = [{ final: true, position: results[1] }];
    r.ui.update(r.nav, { location: origin }, true);
    assert.deepEqual(scene.routePoints(r.ui.state), []);
    r.ui.activate('close'); assert.deepEqual(scene.routePoints(r.ui.state), r.nav.points);
    assert.equal(scene.stops(r.ui.state)[0].latitude, results[1].latitude); r.ui.close();
});

test('preview shows the itinerary immediately and focusing a charger fits its position', t => {
    const r = rig(); t.after(() => r.ui.close());
    r.ui.state.panel = 'route';
    const charger = { latitude: 40.55, longitude: -3.09, name: 'Área del mismo sentido', charging: true, arrivalSoc: 23, powerKw: 150 };
    const destination = { latitude: 40.78, longitude: -2.52, name: 'Destino final' };
    r.receive({ status: 'preview', stops: [charger, destination],
        plan: { key: '2:1', charging: true, arrival: 12, origin, chargeStatus: 'ready' } });
    insideFrame(r.ui.state, [origin, charger, destination]);
    r.tap('itinerary:0');
    assert.equal(r.ui.state.camera.zoom, 16);
    r.ui.state.camera.zoom = 14;
    r.tap('itinerary:0');
    assert.equal(r.ui.state.camera.zoom, 16);
    assert.deepEqual(scene.targets(r.ui.state).map(p => [p.latitude, p.longitude]), [[charger.latitude, charger.longitude]]);
    assert.equal(r.sent.length, 0);
    r.tap('fit');
    insideFrame(r.ui.state, [origin, charger, destination]);
});
test('itinerary rows only frame each point and route markers open independent BMW cards', async t => {
    const pictures = [];
    const r = rig({ get() {}, photo(url, get, w, h, contain, current) {
        pictures.push({ url, current }); return Promise.reject(new Error('offline test photo'));
    } });
    t.after(() => r.ui.close());
    r.ui.state.panel = 'route';
    const charger = { latitude: 40.55, longitude: -3.09, name: 'Cargador', charging: true, poiId: { id: '36', sourceId: 7 } };
    const destination = { latitude: 40.78, longitude: -2.52, name: 'Restaurante', charging: false, poiId: { id: '37', sourceId: 7 } };
    const plan = { key: '2:1', charging: true, arrival: 12, origin };
    const update = (pointDetail) => r.receive({ request: 0, status: 'preview', stops: [charger, destination], plan, pointDetail });
    function tapMarker(id) {
        r.draw();
        const mark = scene.hits(r.ui.state).find(h => h.id === 'marker:' + id);
        assert(mark, 'No map hit for ' + id);
        r.ui.touch('down', mark.x + 22, mark.y + 22); r.ui.touch('up', mark.x + 22, mark.y + 22);
    }
    update();
    for (const [id, point] of [['itinerary:origin', origin], ['itinerary:0', charger], ['itinerary:1', destination]]) {
        r.tap(id);
        assert.equal(r.ui.state.camera.zoom, 16);
        assert.equal(scene.targets(r.ui.state)[0].latitude, point.latitude);
        assert.equal(r.ui.state.pointCard, undefined);
        assert.equal(r.sent.length, 0);
        tapMarker(id);
        assert.equal(r.ui.state.pointCard.point.action, id);
        assert(r.ui.state.panel === 'route');
        if (point.poiId) {
            assert.equal(r.sent[0].action, 'point-detail');
            assert.deepEqual(r.sent[0].poiId, point.poiId);
            const detail = { request: r.sent[0].request, status: 'ready', phone: '', pictures: ['https://example.org/sample.jpg'],
                details: point === charger ? ['Potencia · 150 kW', 'Disponibilidad · 3 libres', 'Precio · 0,42 €/kWh'] :
                    ['Horario · 13:00 a 23:00', 'Valoración · 4,6'] };
            update(detail);
            assert.deepEqual(r.ui.state.pointCard.detail, detail);
            assert.equal(pictures[pictures.length - 1].current(), true);
            r.tap('point-back');
            assert.equal(r.sent[1].action, 'release-point-detail');
            assert.equal(pictures[pictures.length - 1].current(), false);
            update(detail);
            assert.equal(r.ui.state.pointCard, undefined);
            r.sent.length = 0;
        } else {
            assert.equal(r.sent.length, 0);
            r.ui.activate('back');
        }
        assert.equal(r.ui.state.routeFocus, id);
        r.tap('fit');
    }
    await Promise.resolve();
});

test('a map marker replaces the left itinerary and Back restores its overview through opposite transitions', t => {
    const r = rig(); t.after(() => r.ui.close());
    r.ui.state.panel = 'route';
    const charger = { latitude: 40.55, longitude: -3.09, name: 'Estación seleccionada', charging: true };
    const plan = { key: '2:1', charging: true, arrival: 12, origin };
    r.receive({ status: 'preview', stops: [charger], plan });
    function draw(now) {
        const cv = new Recorder(1960, 520), labels = new Map(), drawText = cv.text.bind(cv);
        cv.text = (label, x, y, size, ...rest) => {
            if (label !== charger.name || size === 26) labels.set(label, x);
            return drawText(label, x, y, size, ...rest);
        };
        paintControls(cv, r.ui, r.nav, now);
        return labels;
    }
    const original = Object.assign({}, r.ui.state.camera);
    const before = draw(1000);
    const marker = scene.hits(r.ui.state).find(h => h.id === 'marker:itinerary:0');
    assert(marker);
    r.ui.touch('down', marker.x + 22, marker.y + 22);
    r.ui.touch('up', marker.x + 22, marker.y + 22);
    draw(1010);
    const moving = draw(1150);
    assert.equal(moving.get('Itinerario'), before.get('Itinerario'));
    assert(moving.get(charger.name) < layout.panel(r.ui.state).x + 52);
    assert(r.ui.animating());
    const steady = draw(1290);
    assert(!steady.has('Itinerario'));
    assert.equal(steady.get(charger.name), layout.panel(r.ui.state).x + 52);
    r.tap('point-back');
    draw(1300);
    const returning = draw(1440);
    assert(returning.has('Itinerario'));
    assert(returning.get(charger.name) < steady.get(charger.name));
    assert.equal(draw(1580).has(charger.name), false);
    assert.deepEqual(r.ui.state.camera, original);
    assert.equal(r.ui.animating(), false);
});

test('returning from Ajustes or Cargadores restores follow and centres the map', t => {
    const r = rig(); t.after(() => r.ui.close());
    for (const [panel, action] of [['settings', 'back'], ['chargers', 'close']]) {
        r.ui.state.camera = { ...r.ui.state.camera, longitude: -3.72 };
        r.ui.state.follow = false;
        r.ui.activate(panel);
        if (panel === 'chargers') r.receive();
        assert.notEqual(r.ui.state.panel, 'none');
        r.ui.activate(action);
        assert.equal(r.ui.state.panel, 'none');
        assert.equal(r.ui.state.follow, true);
        r.ui.update(r.nav, { location: origin }, true, 1000);
        r.ui.update(r.nav, { location: origin }, true, 1650);
        assert.equal(r.ui.state.camera.longitude, origin.longitude);
        assert.equal(r.ui.state.camera.latitude, origin.latitude);
    }
});

test('settings slide horizontally and the navigation pane fades at its resting coordinate', t => {
    const r = rig(); t.after(() => r.ui.close());
    r.receive({});
    r.ui.state.quickDestinations = [{ name: 'Destino reciente' }];
    function draw(now) {
        const cv = new Recorder(1960, 520), labels = new Map(), paint = cv.text.bind(cv);
        cv.text = (label, x, ...rest) => { labels.set(label, x); return paint(label, x, ...rest); };
        paintControls(cv, r.ui, r.nav, now); return labels;
    }
    draw(1000);
    r.ui.activate('settings');
    draw(1010);
    const fading = draw(1080);
    assert(fading.has('Buscar destino o lugar') && fading.has('Destino reciente'));
    assert(!fading.has('Ajustes'));
    assert(!r.ui.state.buttons.some(b => b.id === 'search' || b.id === 'route-settings'));
    const moving = draw(1150), still = draw(1290);
    assert(!moving.has('Buscar destino o lugar') && !moving.has('Destino reciente'));
    assert(moving.get('Ajustes') < still.get('Ajustes'));
    r.ui.activate('close');
    draw(1300);
    const closing = draw(1440);
    assert(closing.get('Ajustes') < still.get('Ajustes'));
    assert(!closing.has('Buscar destino o lugar'));
    assert(draw(1580).has('Buscar destino o lugar'));
    r.ui.activate('route-panel');
    draw(1600);
    assert.equal(draw(1740).get('Itinerario'), draw(1880).get('Itinerario'));
});

test('settings sections scroll together and switches accept a tap or a horizontal drag', t => {
    const r = rig(); t.after(() => r.ui.close());
    r.tap('settings');
    r.draw();
    assert.equal(r.ui.state.panel, 'settings');
    const get = id => r.ui.state.buttons.find(b => b.id === id);
    assert.ok(get('theme').y < get('arrival-up').y);
    const tolls = get('pref:tolls');
    assert(tolls.toggle && tolls.x > get('back').x);
    assert.ok(get('pref:motorways').y - (tolls.y + tolls.h) >= 8);
    assert(!get('route-settings') && !get('charger-settings') && !get('poi-settings'));
    const y = tolls.y + tolls.h / 2, right = tolls.x + tolls.w - 8, left = tolls.x + 8;
    r.ui.touch('down', right, y); r.ui.touch('move', left, y); r.ui.touch('up', left, y);
    assert.equal(r.ui.state.preferences.tolls, false);
    const body = layout.settingsBounds(r.ui.state);
    function scrollTo(title) {
        const target = layout.settingsItems.find(item => item.title === title).top;
        const start = body.y + body.h - 16;
        const end = start - target + r.ui.state.settingsOffset;
        r.ui.touch('down', body.x + 35, start);
        r.ui.touch('move', body.x + 35, end);
        r.ui.touch('up', body.x + 35, end);
        r.draw();
    }
    scrollTo('Filtros de cargadores');
    assert.ok(r.ui.state.settingsOffset > 0);
    const powers = r.ui.state.buttons.filter(b => b.id.startsWith('minimum-power:'));
    assert.deepEqual(powers.map(b => b.id), [0, 11, 22, 50, 100, 150, 200].map(kw => 'minimum-power:' + kw));
    const cv = new Recorder(1960, 520), labels = [], outlines = [];
    const drawText = cv.text.bind(cv);
    cv.text = (label, ...args) => { labels.push(label); return drawText(label, ...args); };
    const drawOutline = cv.strokeRoundRect.bind(cv);
    cv.strokeRoundRect = (...args) => { if (args[3] === 36 && args[5] === 2) outlines.push(args); return drawOutline(...args); };
    controls(cv, r.ui, r.nav);
    const selectedPower = powers.find(b => b.id === 'minimum-power:50');
    assert.deepEqual(outlines.map(stroke => stroke.slice(0, 3)), [[selectedPower.x + 2, selectedPower.y + 2, selectedPower.w - 4]]);
    assert(!labels.includes('Potencia mínima'));
    for (const kw of [11, 22, 50, 100, 150, 200]) assert(labels.includes('> ' + kw + ' kW'), String(kw));
    assert(labels.includes('Todos'));
    assert(!get('operator-filter'));
    for (const kw of [200, 11, 0]) {
        r.tap('minimum-power:' + kw);
        assert.equal(r.ui.state.preferences.minPower, kw);
    }
    assert.equal(r.ui.state.panel, 'settings');
    scrollTo('Puntos de interés');
    const road = poiGroups.find(group => group.id === 'road'), roadId = layout.poiGroupAction + road.id;
    const fuelId = layout.poiGroupAction + 'fuel', chargerId = layout.poiGroupAction + 'charger';
    r.ui.state.preferences['poi-parking-covered'] = false;
    assert.equal(poiGroupState(road, r.ui.state.preferences), 'mixed');
    r.tap(roadId);
    assert.equal(poiGroupState(road, r.ui.state.preferences), 'on');
    const roadButton = get(roadId), trackY = roadButton.y + roadButton.h / 2;
    r.ui.touch('down', roadButton.x + roadButton.w - 24, trackY);
    r.ui.touch('move', roadButton.x + roadButton.w - 59, trackY);
    r.ui.touch('up', roadButton.x + roadButton.w - 59, trackY);
    assert.equal(poiGroupState(road, r.ui.state.preferences), 'off');
    r.ui.state.focus = 'arrival-up';
    r.ui.controller({ knob: 0, press: 0, tilt: 0 });
    for (let knob = 1; knob <= 7; knob++) r.ui.controller({ knob, press: 0, tilt: 0 });
    r.draw();
    assert.equal(r.ui.state.focus, 'minimum-power:200');
    assert(get('minimum-power:200'));
    r.ui.controller({ knob: 7, press: 1, tilt: 0 });
    r.ui.controller({ knob: 7, press: 0, tilt: 0 });
    assert.equal(r.ui.state.preferences.minPower, 200);
    const filters = poiGroups.map(group => layout.poiGroupAction + group.id);
    assert.deepEqual(layout.settingsItems.filter(item => item.group).map(item => item.ids[0]), filters);
    for (let i = 0; i < filters.length; i++) {
        r.ui.controller({ knob: 8 + i, press: 0, tilt: 0 });
        assert.equal(r.ui.state.focus, filters[i]);
    }
    r.draw();
    const lastFilter = get(filters.at(-1));
    assert(lastFilter && lastFilter.y + lastFilter.h <= body.y + body.h);
    Object.assign(r.ui.state, { panel: 'none', mapPois: [
        { ...origin, id: 'one', type: 'parking' }, { ...origin, id: 'two', type: 'charger' },
        { ...origin, id: 'three', type: 'poi' }, { ...origin, id: 'four', type: 'fuel' }
    ] });
    const markerIds = () => scene.markers(r.ui.state).map(m => m.id);
    assert.deepEqual(markerIds(), ['two', 'three', 'four']);
    r.ui.activate(fuelId);
    assert.deepEqual(markerIds(), ['two', 'three']);
    r.ui.activate(chargerId);
    assert.deepEqual(scene.markers(r.ui.state).map(m => m.id), ['three']);
    r.ui.activate(roadId);
    assert.deepEqual(markerIds(), ['one', 'three']);
    r.ui.activate(fuelId);
    assert.deepEqual(markerIds(), ['one', 'three', 'four']);
    r.ui.activate(chargerId);
    assert.deepEqual(markerIds(), ['one', 'two', 'three', 'four']);
});

test('a sustained low estimate offers a replan and never starts guidance', t => {
    const r = rig(); t.after(() => r.ui.close());
    const location = origin, stop = { latitude: 40.75, longitude: -3.6, charging: true };
    const car = { location, trip: { averageUnit: 'kWh/100 km', average: 20 }, batteryEnergy: { availableWh: 15000, capacityWh: 80000 } };
    Object.assign(r.nav, { state: 'active', routeKey: '2:3', destinations: [{ position: stop, metres: 45000 }],
        controls: { ...r.nav.controls, managed: { key: '2:3', charging: true, reserve: 10, stop } } });
    r.ui.update(r.nav, car, true, 1000);
    r.ui.update(r.nav, car, true, 20000);
    assert.equal(r.sent.length, 0);
    r.ui.update(r.nav, car, true, 37000);
    assert.deepEqual(r.sent.map(c => [c.action, c.reason, c.routeKey]), [['charge-replan', 'low', '2:3']]);
});

test('charger results and markers only show OSM-confirmed power above the selected limit', async t => {
    let calls = 0, queried;
    const places = [
        { ...results[0], positionState: 'ready' }, { ...results[1], positionState: 'ready' },
        { ...results[2], positionState: 'ready' }, { ...results[3], positionState: 'unavailable', latitude: undefined }
    ];
    const r = rig({ poiRequest: async (url, limit, timeout, owner, form) => {
        assert.match(url, /overpass/);
        calls++;
        const query = new URLSearchParams(form).get('data');
        queried = (query.match(/nwr\(/g) || []).length;
        return Buffer.from(JSON.stringify({elements: places.slice(0, 3).map((value, i) => ({
            type: 'node', id: i + 1, lat: value.latitude, lon: value.longitude,
            tags: { amenity: 'charging_station', name: value.name, 'socket:type2_combo:output': ['250 kW', '100 kW', ''][i],
                'charging_station:output': '600 kW' }
        }))}));
    } });
    t.after(() => r.ui.close());
    assert.equal(calls, 0);
    r.ui.state.preferences.minPower = 100;
    r.tap('chargers');
    r.receive({ results: places, searchPhase: 'finished' });
    assert.equal(layout.searchResults(r.ui.state).length, 0);
    await new Promise(resolve => setTimeout(resolve, 20));
    r.receive({ results: places, searchPhase: 'finished' });
    assert.equal(calls, 1);
    assert.equal(queried, 3);
    assert.deepEqual(layout.searchResults(r.ui.state).map(a => a.id), [places[0].id]);
    assert.deepEqual(scene.markers(r.ui.state).map(a => a.id), [places[0].id]);
    assert.match(layout.searchResults(r.ui.state)[0].details[0], /250 kW/);
    r.tap('result:' + places[0].id);
    assert.equal(r.sent.at(-1).id, places[0].id);
});
test('a map POI opens immediately, then exposes Google reviews and keeps the BMW destination', async t => {
    const point = { id: '1:8', name: 'Restaurante de prueba', latitude: 40.41, longitude: -3.71, type: 'poi' };
    const node = [];
    node[9] = [null, null, point.latitude, point.longitude]; node[10] = '0x1:0x8';
    node[11] = point.name; node[39] = 'Calle de prueba'; node[78] = 'place-id';
    const root = []; root[64] = [[null, node]];
    const review = [];
    review[1] = [null, null, null, null, [null, null, null, null, null, ['Cliente']]];
    review[2] = [[5]]; review[2][15] = [['Comida excelente.']];
    let resolveSearch, queries = 0;
    const r = rig({ poiRequest: url => {
        if (url.includes('/search?')) { queries++; return new Promise(resolve => { resolveSearch = resolve; }); }
        const id = new URL(url).searchParams.get('rpcids');
        const result = id === 'qv9Egd' ? [null, null, [[review]]] : [];
        return Promise.resolve(Buffer.from(JSON.stringify([['wrb.fr', id, JSON.stringify(result)]])));
    } });
    t.after(() => r.ui.close());
    r.ui.activate('map-poi:' + point.id);
    assert.equal(r.sent.at(-1).action, 'select-map-poi');
    const address = bookmark(point.name, point.latitude).address;
    const selected = { ...point, address, phone: '960 111 222' };
    r.receive({ status: 'detail', selected });
    assert.equal(r.ui.state.panel, 'detail');
    assert.equal(r.ui.state.placeDetail.phone, '960 111 222');
    assert.equal(r.ui.state.placeDetail.reviews.length, 0);
    await new Promise(resolve => setImmediate(resolve));
    resolveSearch(Buffer.from(JSON.stringify(root)));
    await new Promise(resolve => setImmediate(resolve));
    r.receive({ status: 'detail', selected });
    r.draw();
    const viewport = layout.placeBody(r.ui.state), before = r.ui.state.placeOffset;
    const px = viewport.x + viewport.w / 2, py = viewport.y + viewport.h - 18;
    r.ui.touch('down', px, py); r.ui.touch('move', px, viewport.y + 22); r.ui.touch('up', px, viewport.y + 22);
    assert(r.ui.state.placeOffset > before);
    const labels = [], cv = new Recorder(1960, 520), draw = cv.text.bind(cv);
    cv.text = (value, ...args) => { labels.push(value); return draw(value, ...args); };
    controls(cv, r.ui, r.nav);
    assert(labels.includes('Restaurante de prueba'));
    assert(labels.includes('Reseñas'));
    assert(labels.includes('Comida excelente.'));
    assert.equal(r.ui.state.placeDetail.reviews[0].body, 'Comida excelente.');
    assert.equal(r.ui.state.placeDetail.address, address);
    assert.equal(queries, 1);
    assert(!r.sent.some(command => command.action === 'start'));
});
