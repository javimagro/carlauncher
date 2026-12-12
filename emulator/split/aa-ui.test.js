'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { createAAUI } = require('../../native/javi-carlab/aa-ui');
const { drawAA, drawSettings, drawMenu, layout, menuActions, connectionAnimationActive } = require('../../native/javi-carlab/aa-view');
const { map, home, viewport, preconditioningButton, energyBar } = require('../../native/javi-carlab/drivehub-state');
const formerDiagnosticsButton = { x: map.x + map.w - 186, y: map.y + 10 };
const { geometry, resolveGeometry, fitGeometry } = require('../../native/javi-carlab/aa-frame');
const { mapFramePoint } = require('../../native/javi-carlab/aa-input');
const { Recorder } = require('../../native/javi-carlab/vendor/kit_record');
function fixture() {
    const calls = [], state = { state: 'playing', inputReady: true }; let change;
    let frame = { id: 7, geometry };
    const adapter = {
        status: () => state, frame: () => frame, changed(cb) { change = cb; return () => calls.push(['unwatch']); },
        ready(info) { calls.push(['ready', info]); }, setVisible(on) { calls.push(['visible', on]); },
        setInputFocus(on) { calls.push(['focus', on]); }, touch(phase, point) { calls.push(['touch', phase, point]); },
        controller(event) { calls.push(['controller', event]); }, close() { calls.push(['close']); }
    };
    const ui = createAAUI(adapter, () => {}, action => calls.push(['action', action]),
        undefined, open => calls.push(['list', open]));
    return { adapter, ui, state, calls, refresh: () => change(), frame: value => { frame = value; } };
}
const tap = (ui, box) => { ui.touch('down', box.x + box.w / 2, box.y + box.h / 2); ui.touch('up', box.x + box.w / 2, box.y + box.h / 2); };
const choose = (ui, action) => { if (!ui.state.menu) tap(ui, layout.settings); tap(ui, layout[action]); };
test('unavailable AA remains a selectable waiting screen', () => {
    const chosen = [];
    const ui = createAAUI(null, null, source => chosen.push(source), 'bmw');
    ui.update(true, false);
    choose(ui, 'aa');
    assert.deepEqual(chosen, ['aa']);
    assert.equal(ui.state.source, 'aa');
    assert.equal(ui.status().state, 'unavailable');
    assert.equal(ui.connectionElapsed(1000), 0);
    assert.equal(ui.connectionElapsed(1500), 500);
    ui.close();
});

test('both settings panels fade out a running toast before opening and cancel the request on Back', async t => {
    for (const [heading, target] of [
        ['Ajustes de pantalla', [layout.settings.x + 19, layout.settings.y + 20]],
        ['Ajustes', [map.x + 42, map.y + 38]]
    ]) await t.test(heading, t => {
        t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: 1000 });
        const drawText = Recorder.prototype.text, setAlpha = Recorder.prototype.alpha;
        const createSession = require('../../native/javi-carlab/drivehub-session');
        let drawing = [], frame = [], alpha = 1;
        t.mock.method(Recorder.prototype, 'alpha', function (value) {
            alpha = value; return setAlpha.call(this, value);
        });
        t.mock.method(Recorder.prototype, 'text', function (label, ...args) {
            drawing.push({ label, alpha }); return drawText.call(this, label, ...args);
        });
        const gpu = new EventEmitter();
        Object.assign(gpu, { place() {}, claim() {}, show() {}, grab() {}, close() {}, frame() {
            frame = drawing; drawing = []; alpha = 1;
        } });
        const session = createSession(gpu, { fixture: {}, area: () => ({ scale: 1 }) });
        t.after(() => session.close());
        gpu.emit('ready', {}, { controller: true, touch: true, video: true });
        session.show(true);
        gpu.emit('state', { onScreen: true });
        const press = (x, y) => { gpu.emit('touch', 'down', x, y); gpu.emit('touch', 'up', x, y); };
        const notice = () => frame.find(entry => entry.label.includes('Esperando el estado'));
        const settings = () => frame.some(entry => entry.label === heading);

        press(preconditioningButton.x + 16, preconditioningButton.y + 20);
        t.mock.timers.tick(66);
        assert.equal(notice().alpha, 1);
        press(...target);
        t.mock.timers.tick(66);
        assert.ok(notice().alpha > 0 && notice().alpha < 1);
        assert.equal(settings(), false);
        gpu.emit('ccu', { back: true });
        t.mock.timers.tick(231);
        assert.equal(notice(), undefined);
        assert.equal(settings(), false);

        press(preconditioningButton.x + 16, preconditioningButton.y + 20);
        t.mock.timers.tick(33);
        press(...target);
        for (let frame = 0; frame < 10; frame++) t.mock.timers.tick(33);
        assert.equal(notice(), undefined);
        assert.equal(settings(), true);
    });
});

test('vehicle diagnostics scroll to the final readouts without a map button', async t => {
    const createSession = require('../../native/javi-carlab/drivehub-session');
    const gpu = new EventEmitter(), frames = [];
    Object.assign(gpu, { place() {}, claim() {}, show() {}, grab() {}, frame(cv) {
        frames.push(cv.words().slice());
    }, close() {} });
    const session = createSession(gpu, { diagnostics: true, fixture: {}, area: () => ({ scale: 1 }) });
    t.after(() => session.close());
    gpu.emit('ready', {}, { touch: true, video: true });
    session.show(true);
    gpu.emit('state', { onScreen: true });
    session.telemetry([], null);
    await delay(70);
    const first = frames.at(-1);
    for (let i = 0; i < 2; i++) {
        gpu.emit('touch', 'down', map.x + 450, map.y + 410);
        gpu.emit('touch', 'move', map.x + 450, map.y + 97);
        gpu.emit('touch', 'up', map.x + 450, map.y + 97);
    }
    await delay(70);
    assert.notDeepEqual(frames.at(-1), first);
    let title, last, mapButton;
    const cv = new Recorder(1960, 520), draw = cv.text.bind(cv);
    cv.text = (text, x, y, size, ...other) => {
        if (text === 'LECTURAS DEL COCHE') title = size;
        if (text === 'TDT · fotogramas / cola / pausas') last = size;
        if (text === 'Mapa') mapButton = true;
        return draw(text, x, y, size, ...other);
    };
    const { drawHome, clampDiagnosticOffset } = require('../../native/javi-carlab/drivehub-view');
    drawHome(cv, { selected: 0 }, 0, { diagnostics: true, diagnosticOffset: clampDiagnosticOffset(100), energy: [] }, () => null, 0);
    assert.equal(title, 22);
    assert.equal(last, 17);
    assert.equal(mapButton, undefined);
});
test('source selection ignores rotation and button releases from outside the controller lease', () => {
    const f = fixture();
    f.ui.update(true, false);
    choose(f.ui, 'bmw'); tap(f.ui, layout.settings);
    const initial = f.ui.state.menuIndex;
    const sample = (knob, press) => ({ knob, press, tilt: 0 });
    f.ui.controller(sample(20, 0));
    f.ui.controller(sample(20, 1));
    // After a socket reconnect the first physical sample only synchronizes the menu.
    f.ui.trackInput(sample(32, 0));
    f.ui.controller(sample(32, 0));
    assert.equal(f.ui.state.menu, true); assert.equal(f.ui.state.menuIndex, initial);
    f.ui.trackInput(sample(33, 1));
    f.ui.controller(sample(33, 1)); f.ui.controller(sample(33, 0));
    assert.equal(f.ui.state.menu, true); assert.equal(f.ui.state.menuIndex, initial);
    f.ui.controller(sample(34, 0)); f.ui.controller(sample(34, 1)); f.ui.controller(sample(34, 0));
    assert.equal(f.ui.state.menu, false); assert.equal(f.ui.state.source, 'diagnostics');
    f.ui.close();
});
test('AA leaves an actionable restoration failure visible when native cleanup is uncertain', () => {
    const f = fixture(); f.frame(undefined);
    const labels = [], cv = { roundRect() {}, text(label) { labels.push(label); } };
    f.state.state = 'error'; f.state.detail = 'capture-stop-unconfirmed'; f.state.failure = 'capture-prepare';
    drawAA(cv, f.ui, true);
    assert.deepEqual(labels, ['iDrive aún no ha liberado Android Auto']);
    f.ui.close();
});

function recordAA(ui, now, box = map) {
    const draws = [], cv = new Recorder(1960, 572);
    for (const op of ['roundRect', 'arc', 'circle', 'text', 'alpha', 'image', 'video', 'card'])
        cv[op] = (...args) => draws.push([op, ...args]);
    drawAA(cv, ui, true, now, box);
    return { draws, cv };
}
test('Android Auto fills its panel while a previous BMW radar is discarded', () => {
    const { drawHome } = require('../../native/javi-carlab/drivehub-view');
    const { createAlertMotion } = require('../../native/javi-carlab/road-alert-view');
    const f = fixture();
    f.ui.update(true, false);
    const frame = { id: 8, geometry: resolveGeometry({
        display: 'MAIN', confirmed: true, x: 440, y: (1080 - map.h) / 2, w: map.w, h: map.h
    }) };
    f.frame(frame);
    const roadAlert = { kind: 'fixed_speed_camera', limit: 90, speed: 96, metres: 320, speeding: true };
    const radarMotion = createAlertMotion(), cv = new Recorder(1960, 572);
    radarMotion.update(roadAlert, 0);
    radarMotion.update(roadAlert, 240);
    const videos = [], labels = [], drawText = cv.text.bind(cv);
    cv.video = (...args) => videos.push(args);
    cv.text = (label, ...args) => { labels.push(label); drawText(label, ...args); };
    drawHome(cv, { selected: 0 }, 0, { aaUi: f.ui, roadAlert, radarMotion, energy: [] }, () => null, 250);
    assert.deepEqual(videos, [[8, map.x, map.y, map.w, map.h]]);
    assert(!labels.includes('Radar fijo'));
    assert.equal(radarMotion.moving(), false);
    tap(f.ui, map);
    assert.deepEqual(f.calls.find(call => call[1] === 'down'), ['touch', 'down', { x: map.w / 2, y: 248 + map.h / 2 }]);
    f.ui.close();
});
test('playing AA keeps the video rectangle through startup and repeated input loss in both profiles', () => {
    const f = fixture();
    f.ui.update(true, false);
    f.state.inputReady = false;
    f.refresh();
    f.frame({ id: 8, geometry: resolveGeometry({ display: 'MAIN', confirmed: true, x: 376, y: 250, w: 1168, h: 580 }) });
    for (const box of [map, { ...map, h: 568 }]) {
        const initial = recordAA(f.ui, 1000, box).draws;
        const video = initial.find(op => op[0] === 'video');
        assert(video);
        assert(!initial.some(op => op[0] === 'text'));
        for (const [i, ready] of [true, false, true, false].entries()) {
            f.state.inputReady = ready; f.refresh();
            const draws = recordAA(f.ui, 1100 + i * 100, box).draws;
            assert.deepEqual(draws.find(op => op[0] === 'video'), video);
            assert(!draws.some(op => op[0] === 'text'));
        }
    }
    f.ui.close();
});
const waitTitle = 'Esperando conexión con el teléfono';
test('AA uses its introductory animation only until a projection has been shown', () => {
    const f = fixture();
    f.ui.update(true, false);
    f.frame(undefined);
    const expectWait = (now) => {
        const { draws } = recordAA(f.ui, now);
        assert.deepEqual(draws.filter(d => d[0] === 'text').map(d => d[1]), [waitTitle]);
        assert(!draws.some(d => d[0] === 'video' || d[0] === 'card'));
    };
    for (const [i, state] of ['unavailable', 'waiting', 'starting', 'armed', 'waiting-connection'].entries()) {
        f.state.state = state; f.refresh(); expectWait(i * 300);
    }
    f.state.state = 'playing'; f.refresh();
    expectWait(1300);
    f.frame({ id: 8, geometry }); f.refresh();
    const playing = recordAA(f.ui, 1400).draws;
    assert(playing.some(d => d[0] === 'video' && d[1] === 8));
    assert(!playing.some(d => d[0] === 'image' || d[0] === 'text'));
    assert.equal(f.ui.connectionElapsed(1500), undefined);
    f.state.state = 'retrying'; f.state.detail = 'video-lost'; f.state.reconnecting = true;
    f.frame(undefined); f.refresh();
    const recovering = recordAA(f.ui, 1600).draws;
    assert(!recovering.some(d => d[0] === 'text' || d[0] === 'image' || d[0] === 'video'));
    assert.equal(recovering.filter(d => d[0] === 'arc').length, 2);
    assert.equal(f.ui.connectionElapsed(1620), undefined);
    assert(f.ui.recoveryAnimationActive());
    delete f.state.reconnecting;
    f.state.state = 'playing'; f.frame({ id: 9, geometry }); f.refresh();
    assert(recordAA(f.ui, 2000).draws.some(d => d[0] === 'video' && d[1] === 9));
    f.ui.close();
});
test('a retained AA picture and spinning ring stay visible without a label or touch during reconnection', () => {
    const f = fixture();
    f.adapter.setVisible = (on, keepPicture) => f.calls.push(['visible', on, keepPicture]);
    f.ui.update(true, false);
    f.ui.update(false, false);
    assert.deepEqual(f.calls.filter(call => call[0] === 'visible').at(-1), ['visible', false, true]);
    f.ui.update(true, false);
    for (const [i, state] of ['starting', 'retrying', 'waiting-connection', 'armed'].entries()) {
        f.state.state = state; f.state.preview = true; f.refresh();
        const { draws } = recordAA(f.ui, 1200 + i * 70);
        assert.deepEqual(draws.filter(d => d[0] === 'video').map(d => d[1]), [7]);
        assert(!draws.some(d => d[0] === 'text' || d[0] === 'image'));
        const arcs = draws.filter(d => d[0] === 'arc');
        assert.equal(arcs.length, 2);
        assert.notEqual(arcs[1][5], recordAA(f.ui, 1233 + i * 70).draws.filter(d => d[0] === 'arc')[1][5]);
    }
    tap(f.ui, layout.content);
    assert(!f.calls.some(call => call[0] === 'touch'));
    choose(f.ui, 'bmw');
    assert.deepEqual(f.calls.filter(call => call[0] === 'visible').at(-1), ['visible', false, undefined]);
    assert.equal(f.ui.recoveryAnimationActive(), false);
    f.ui.close();
});

test('AA centres the original emblem and label with three waves, sparks and a pause at both widths', () => {
    for (const box of [map, { ...map, w: 1952, h: 516 }]) {
        const f = fixture();
        f.state.state = 'waiting-connection';
        f.ui.update(true, false);
        const first = recordAA(f.ui, 0, box).draws;
        assert.deepEqual(first[0], ['roundRect', box.x, box.y, box.w, box.h, 10, '#000000']);
        assert(connectionAnimationActive(f.ui.connectionElapsed(33)));
        const { draws, cv } = recordAA(f.ui, 1050, box);
        const label = draws.find(d => d[0] === 'text');
        const glow = draws.find(d => d[0] === 'image');
        const emblem = draws.filter(d => d[0] === 'image').at(-1);
        assert.deepEqual([emblem[1].w, emblem[1].h], [256, 262]);
        assert(emblem[5] > first.filter(d => d[0] === 'image').at(-1)[5], 'the emblem grows on entry');
        assert.equal(label[1], waitTitle);
        assert.equal(label[2], box.x + box.w / 2);
        assert(cv.textWidth(label[1], label[4], label[6]) < box.w - 32);
        assert.equal(Math.round(label[3] - label[4] * 0.82 - (glow[3] + glow[5])), 28);
        const radii = draws.filter(d => d[0] === 'arc').filter((_, i) => i % 2 === 0).map(d => d[3]);
        assert.equal(radii.length, 3);
        assert(radii[0] - radii[1] > 12 && radii[1] - radii[2] > 12, 'separate wavefronts');
        assert.equal(draws.filter(d => d[0] === 'circle').length, 6, 'two glints per wavefront');
        assert(!draws.some(d => d[0] === 'video' || d[0] === 'card'));
        const still = recordAA(f.ui, 2600, box).draws;
        assert(!still.some(d => d[0] === 'arc' || d[0] === 'circle'));
        assert(!connectionAnimationActive(f.ui.connectionElapsed(2600)));
        assert(connectionAnimationActive(f.ui.connectionElapsed(4050)));
        const repeated = recordAA(f.ui, 5050, box).draws;
        assert.equal(repeated.filter(d => d[0] === 'arc').length, 6);
        assert.deepEqual(still.filter(d => d[0] === 'image').at(-1), repeated.filter(d => d[0] === 'image').at(-1),
            'after entry only the signal moves');
        f.ui.update(false, false, true);
        assert.equal(f.ui.connectionElapsed(5200), undefined);
        assert(!connectionAnimationActive(f.ui.connectionElapsed(5300)));
        f.ui.update(true, false);
        assert.equal(f.ui.connectionElapsed(6000), 0);
        tap(f.ui, layout.settings);
        assert.equal(f.ui.connectionElapsed(6100), undefined);
        f.ui.close();
    }
});

test('AA uses the whole left panel and the same settings dialog opens from all three modes', () => {
    const f = fixture(); f.ui.update(true, false, true);
    assert.equal(f.ui.state.source, 'aa');
    assert.deepEqual(layout.content, map);
    for (const button of [home, preconditioningButton, layout.settings]) {
        assert(button.x >= energyBar.x && button.x + button.w <= energyBar.x + energyBar.w);
        assert(button.y >= map.y + map.h && button.y + button.h <= energyBar.y + energyBar.h);
        assert(button.x + button.w <= viewport.x);
    }
    const boxes = menuActions.map(id => layout[id]);
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach(b => assert(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y)));
    boxes.forEach(box => assert(box.x >= map.x && box.x + box.w <= map.x + map.w && box.y >= map.y && box.y + box.h <= map.y + map.h));
    const draws = [], cv = new Recorder(1960, 572);
    for (const op of ['text', 'video']) cv[op] = (...args) => draws.push([op, ...args]);
    drawAA(cv, f.ui, true);
    const video = draws.find(x => x[0] === 'video'); assert.equal(video[1], 7);
    assert(Math.abs(video[4] / video[5] - 1920 / 560) < 1e-8);
    assert(video[2] >= map.x && video[2] + video[4] <= map.x + map.w);
    assert(video[3] >= layout.content.y && video[3] + video[5] <= map.y + map.h);
    assert(!draws.some(x => x[0] === 'text'), 'playing AA has no BMW header or Datos overlay');
    tap(f.ui, layout.settings); drawSettings(cv, f.ui); drawMenu(cv, f.ui, true);
    assert.deepEqual(draws.filter(x => x[0] === 'text').map(x => x[1]),
        ['Ajustes de pantalla', 'Android Auto', 'BMW', 'Datos del coche', 'Radio IP']);
    tap(f.ui, layout.bmw); assert.equal(f.ui.state.source, 'bmw'); assert.deepEqual(f.calls.filter(x => x[0] === 'visible'), [['visible', true], ['visible', false]]);
    f.ui.update(true, false); choose(f.ui, 'diagnostics'); assert.equal(f.ui.state.source, 'diagnostics');
    f.ui.update(true, true); choose(f.ui, 'aa'); assert.equal(f.ui.state.source, 'aa');
    f.ui.close();
    assert.equal(createAAUI().state.source, 'bmw');
});
test('AA sends bounded content coordinates, owns a gesture, and releases it before hiding', () => {
    const f = fixture(); f.ui.update(true, false, true);
    const b = layout.content, x = b.x + b.w / 2, y = b.y + b.h / 2;
    f.ui.touch('down', x, b.y + 1); f.ui.touch('up', x, b.y + 1);
    assert.equal(f.calls.filter(x => x[0] === 'touch').length, 0, 'letterbox is not touch input');
    assert(f.ui.touch('down', x, y));
    assert.deepEqual(f.calls.find(x => x[0] === 'touch')[2], { x: 960, y: 540 });
    assert(f.ui.touch('move', viewport.x + 100, 900));
    const last = f.calls.filter(x => x[0] === 'touch').at(-1)[2]; assert.equal(last.x, 1919); assert.equal(last.y, 819);
    f.ui.update(false, false, false);
    const cancellation = f.calls.findIndex(x => x[0] === 'touch' && x[1] === 'cancel');
    assert(cancellation >= 0 && cancellation < f.calls.findIndex(x => x[0] === 'visible' && !x[1]));
    assert.equal(f.ui.controller({ knob: 100 }), false); f.ui.close();
});

test('AA maps negotiated video corners and centre into the relay from the box it draws', () => {
    for (const [w, h, x, y] of [[1038, 464, 440, 308], [1038, 516, 440, 282], [1312, 712, 304, 184]]) {
        const f = fixture(), selected = resolveGeometry({ display: 'MAIN', confirmed: true, x, y, w, h });
        f.frame({ id: 7, geometry: selected }); f.ui.update(true, false, true);
        const draws = [], cv = { roundRect() {}, text() {}, video(...args) { draws.push(args); } };
        drawAA(cv, f.ui, true);
        const box = fitGeometry(layout.content, selected);
        assert.deepEqual(draws, [[7, box.x, box.y, box.w, box.h]]);
        f.ui.touch('down', box.x + box.scale / 4, box.y + box.scale / 4);
        f.ui.touch('move', box.x + box.w / 2 + box.scale / 4, box.y + box.h / 2 + box.scale / 4);
        f.ui.touch('up', box.x + box.w + 20, box.y + box.h + 20);
        const input = f.calls.filter(call => call[0] === 'touch');
        assert.deepEqual(input.map(call => call[1]), ['down', 'move', 'up']);
        assert.deepEqual(input.map(call => mapFramePoint(call[2])), [
            { x: 120, y: 0 },
            { x: Math.round(120 + w / 2 * 1.4375), y: Math.round(Math.min(h, 584) / 2 * 1.4375) },
            { x: Math.round(120 + (w - 1) * 1.4375), y: Math.round((Math.min(h, 584) - 1) * 1.4375) }
        ]);
        f.ui.close();
    }
});

test('an older confirmed format draws the full picture and maps touches in both former side bands', () => {
    const f = fixture(), content = layout.content;
    const profile = content.h === 464 ? { x: 290, y: 210, w: 1340, h: 660 } : { x: 304, y: 184, w: 1312, h: 712 };
    const selected = resolveGeometry({ display: 'MAIN', confirmed: true, fitPanel: true,
        width: content.w, height: content.h, ...profile });
    f.frame({ id: 8, geometry: selected }); f.ui.update(true, false, true);
    const draws = [];
    drawAA({ roundRect() {}, video(id, x, y, w, h) {
        const scale = Math.min(w / selected.width, h / selected.height);
        const pictureWidth = selected.width * scale, pictureHeight = selected.height * scale;
        draws.push([id, x + (w - pictureWidth) / 2, y + (h - pictureHeight) / 2, pictureWidth, pictureHeight]);
    } }, f.ui, false);
    assert.deepEqual(draws, [[8, content.x, content.y, content.w, content.h]]);
    f.ui.touch('down', content.x, content.y);
    f.ui.touch('move', content.x + content.w / 2 + 0.1, content.y + content.h / 2 + 0.1);
    f.ui.touch('up', content.x + content.w - 0.1, content.y + content.h - 0.1);
    const input = f.calls.filter(call => call[0] === 'touch');
    assert.deepEqual(input.map(call => call[1]), ['down', 'move', 'up']);
    assert.deepEqual(input.map(call => call[2]), [
        { x: 0, y: 248 }, { x: profile.w / 2, y: 540 }, { x: profile.w - 1, y: 831 }
    ]);
    f.ui.close();
});

test('AA cancels with the old point when its displayed frame changes mid-gesture', () => {
    const f = fixture(); f.ui.update(true, false, true);
    const b = layout.content; f.ui.touch('down', b.x + b.w / 2, b.y + b.h / 2);
    f.frame({ id: 7, geometry: resolveGeometry({ display: 'MAIN', confirmed: true, x: 376, y: 250, w: 1168, h: 580 }) });
    f.ui.touch('move', b.x + 20, b.y + 20); f.ui.touch('up', b.x + 20, b.y + 20);
    const input = f.calls.filter(x => x[0] === 'touch');
    assert.deepEqual(input.map(x => x[1]), ['down', 'cancel']); assert.deepEqual(input[1][2], input[0][2]);
    f.frame({ id: 7 }); tap(f.ui, b);
    assert.equal(f.calls.filter(x => x[0] === 'touch').length, 2, 'a frame with no geometry never assumes the default crop');
    f.ui.close();
});
test('selecting Android Auto and tapping its picture or settings leaves the rotary input with DriveHub', () => {
    const f = fixture(); f.ui.update(true, false, true);
    assert.equal(f.ui.controller({ knob: 1 }), false);
    choose(f.ui, 'aa'); tap(f.ui, layout.content);
    assert.deepEqual(f.calls.filter(c => c[0] === 'touch').map(c => c[1]), ['down', 'up']);
    assert.equal(f.ui.controller({ knob: 2, press: 1 }), false);
    tap(f.ui, layout.settings);
    assert.equal(f.ui.controller({ knob: 3, press: 0 }), false);
    assert.equal(f.ui.state.menu, true);
    choose(f.ui, 'aa');
    f.state.inputReady = false; f.refresh();
    assert.equal(f.ui.controller({ knob: 4 }), false);
    assert.equal(f.calls.filter(x => x[0] === 'controller').length, 0);
    f.ui.close(); f.refresh(); assert.equal(f.calls.filter(x => x[0] === 'close').length, 1);
});
test('AA cancels ongoing input on lost readiness and diagnostics suspend capture without changing source', () => {
    const f = fixture(); f.ui.update(true, false, true);
    f.ui.touch('down', layout.content.x + layout.content.w / 2, layout.content.y + layout.content.h / 2);
    f.state.state = 'recovery-needed'; f.refresh();
    assert(f.calls.some(x => x[0] === 'touch' && x[1] === 'cancel'));
    f.ui.update(true, true); assert.equal(f.ui.state.source, 'aa');
    assert.equal(f.ui.frame(), false);
    f.state.state = 'playing'; f.ui.update(true, false, true); assert(f.ui.frame()); f.ui.close();
});

test('only a confirmed visible Android Auto list requests the selective rotary lease', () => {
    const f = fixture();
    const requests = () => f.calls.filter(call => call[0] === 'list').map(call => call[1]);
    f.ui.update(true, false); tap(f.ui, layout.content);
    assert.deepEqual(requests(), []);
    f.state.listOpen = true; f.refresh();
    tap(f.ui, layout.content); f.refresh();
    assert.deepEqual(requests(), [true]);
    f.state.listOpen = false; f.refresh();
    assert.deepEqual(requests(), [true, false]);
    f.state.listOpen = true; f.refresh();
    tap(f.ui, layout.settings);
    assert.deepEqual(requests(), [true, false, true, false]);
    f.ui.dismiss();
    f.state.inputReady = false; f.refresh();
    assert.deepEqual(requests(), [true, false, true, false, true, false]);
    f.state.inputReady = true; f.refresh();
    f.ui.update(false, false);
    assert.deepEqual(requests().slice(-2), [true, false]);
    f.ui.close();
});

test('AA restores touch permission after a delayed worker ACK without repeated writes', () => {
    const f = fixture(); f.ui.update(true, false, true);
    f.state.inputReady = false; f.refresh();
    f.state.inputReady = true;
    for (let n = 0; n < 20; n++) f.ui.update(true, false, true);
    assert.deepEqual(f.calls.filter(c => c[0] === 'focus'), [['focus', true], ['focus', false], ['focus', true]]);
    f.state.inputReady = false; f.ui.update(true, false, true);
    assert.deepEqual(f.calls.filter(c => c[0] === 'focus').at(-1), ['focus', false]);
    f.ui.close();
});

test('the first AA tap after readiness returns refreshes touch permission immediately', () => {
    const f = fixture(); f.ui.update(true, false, true); choose(f.ui, 'aa');
    f.state.inputReady = false; f.refresh(); f.state.inputReady = true;
    const before = f.calls.length;
    tap(f.ui, layout.content);
    const resumed = f.calls.slice(before);
    assert.deepEqual(resumed[0], ['focus', true]);
    assert.equal(resumed[1][0], 'touch'); assert.equal(resumed[1][1], 'down');
    f.ui.close();
});
test('the settings selector uses touch in AA, and keeps rotary navigation in BMW', () => {
    const f = fixture(); f.ui.update(true, false, true); tap(f.ui, layout.content);
    tap(f.ui, layout.settings);
    assert.deepEqual(f.calls.filter(x => x[0] === 'focus').at(-1), ['focus', false]);
    assert(f.ui.frame()); assert.equal(f.calls.filter(x => x[0] === 'visible').length, 1);
    assert.equal(f.ui.controller({ knob: 10, press: 0 }), false);
    assert.equal(menuActions[f.ui.state.menuIndex], 'aa');
    tap(f.ui, layout.bmw);
    tap(f.ui, layout.settings);
    f.ui.controller({ knob: 10, press: 0 }); f.ui.controller({ knob: 11, press: 0 });
    assert.equal(menuActions[f.ui.state.menuIndex], 'diagnostics');
    f.ui.controller({ knob: 11, press: 1 }); f.ui.controller({ knob: 11, press: 0 });
    assert.deepEqual(f.calls.filter(x => x[0] === 'action'), [['action', 'bmw'], ['action', 'diagnostics']]);
    assert.equal(f.calls.filter(x => x[0] === 'controller').length, 0);
    assert.equal(f.ui.state.menu, false);
    choose(f.ui, 'aa');
    tap(f.ui, layout.settings); const before = f.calls.filter(x => x[0] === 'touch').length;
    tap(f.ui, viewport); assert.equal(f.ui.state.menu, false);
    assert.equal(f.calls.filter(x => x[0] === 'touch').length, before, 'closing outside must not tap the phone');
    f.ui.close();
});

test('session routes AA settings to Datos/home without hidden BMW hotspots and releases covered AA', async t => {
    const createSession = require('../../native/javi-carlab/drivehub-session');
    const f = fixture(), gpu = new EventEmitter(); let exits = 0;
    Object.assign(gpu, { place() {}, claim() {}, show() {}, grab() {}, frame() {}, close() {} });
    const session = createSession(gpu, { aa: f.adapter, fixture: { news: [] }, area: () => ({ scale: 1 }), onExit() { exits++; } });
    t.after(() => { session.close(); f.ui.close(); });
    gpu.emit('ready', {}, { controller: true, touch: true, video: true }); session.show(true); gpu.emit('state', { onScreen: true });
    // Telemetry marks the first confirmed frame dirty without waiting for the normal idle redraw.
    session.telemetry([], null); await delay(70);
    assert(f.calls.some(x => x[0] === 'visible' && x[1]));
    const touch = box => { gpu.emit('touch', 'down', box.x + 5, box.y + 5); gpu.emit('touch', 'up', box.x + 5, box.y + 5); };
    touch(formerDiagnosticsButton);
    assert.equal(exits, 0, 'old BMW controls must have no invisible hotspots over AA');
    touch(layout.settings); touch(layout.diagnostics); await delay(60); assert.deepEqual(f.calls.filter(x => x[0] === 'visible').at(-1), ['visible', false]);
    touch(layout.settings); touch(layout.aa); await delay(60); assert.deepEqual(f.calls.filter(x => x[0] === 'visible').at(-1), ['visible', true]);
    touch(layout.settings); touch(home);
    assert.equal(exits, 0);
    assert.deepEqual(f.calls.filter(x => x[0] === 'visible').at(-1), ['visible', false]);
    touch(layout.settings); touch(layout.diagnostics); touch(home);
    assert.equal(exits, 0, 'home leaves Datos and restores the map');
    touch(home); assert.equal(exits, 0, 'a tap on the main map keeps the launcher open');
    gpu.emit('touch', 'down', home.x + 5, home.y + 5);
    await delay(675);
    gpu.emit('touch', 'up', home.x + 5, home.y + 5);
    assert.equal(exits, 1, 'holding home retains the native exit from the main map');
    gpu.emit('state', { onScreen: false }); assert.deepEqual(f.calls.filter(x => x[0] === 'visible').at(-1), ['visible', false]);
});

test('OAP rotary browses DriveHub and Android Auto still accepts a tap afterwards', async t => {
    const createSession = require('../../native/javi-carlab/drivehub-session');
    const { Recorder } = require('../../native/javi-carlab/vendor/kit_record');
    const f = fixture(), gpu = new EventEmitter(), labels = new Set();
    t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: 1000 });
    const text = Recorder.prototype.text;
    t.mock.method(Recorder.prototype, 'text', function (label, ...args) {
        labels.add(label);
        return text.call(this, label, ...args);
    });
    Object.assign(gpu, { place() {}, claim() {}, show() {}, frame() {}, close() {} });
    const session = createSession(gpu, { aa: f.adapter, fixture: { news: [] }, area: () => ({ scale: 1 }), useOap: true });
    t.after(async () => { await session.close(); await f.ui.close(); });
    gpu.emit('ready', {}, { touch: true, video: true, controller: true });
    session.show(true);
    gpu.emit('state', { onScreen: true });
    t.mock.timers.tick(100);
    session.controller({ knob: 100, press: 0, tilt: 0 });
    session.controller({ knob: 103, press: 0, tilt: 0 });
    t.mock.timers.tick(260);
    assert(labels.has('NOTICIAS'), 'the rotary event reached the carousel');
    const x = layout.content.x + layout.content.w / 2, y = layout.content.y + layout.content.h / 2;
    gpu.emit('touch', 'down', x, y);
    gpu.emit('touch', 'up', x, y);
    assert.deepEqual(f.calls.filter(call => call[0] === 'touch').map(call => call[1]), ['down', 'up']);
    assert(!f.calls.some(call => call[0] === 'controller'));
});

test('session saves the last selected view and restores Datos without arming Android Auto', async t => {
    const createSession = require('../../native/javi-carlab/drivehub-session');
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'bmw-screen-view-'));
    const file = path.join(directory, 'screen-view');
    const sessions = [], fsSync = require('node:fs');
    let readScreen;
    t.after(async () => {
        await Promise.all(sessions.map(session => session.close()));
        await fs.unlink(file);
        await fs.rmdir(directory);
    });
    await fs.writeFile(file, 'bmw\n');
    const readFile = fsSync.readFile;
    t.mock.method(fsSync, 'readFile', function (target, ...args) {
        if (target !== file) return readFile.call(this, target, ...args);
        const complete = args.pop(), ready = readScreen;
        return readFile.call(this, target, ...args, (error, value) => {
            complete(error, value);
            ready();
        });
    });
    function open(f) {
        const ready = new Promise(resolve => { readScreen = resolve; });
        const gpu = new EventEmitter();
        Object.assign(gpu, { place() {}, claim() {}, show() {}, grab() {}, frame() {}, close() {} });
        const session = createSession(gpu, { aa: f.adapter, screenFile: file, fixture: { news: [] }, area: () => ({ scale: 1 }) });
        sessions.push(session);
        gpu.emit('ready', {}, { touch: true, video: true }); session.show(true); gpu.emit('state', { onScreen: true });
        const press = box => {
            gpu.emit('touch', 'down', box.x + box.w / 2, box.y + box.h / 2);
            gpu.emit('touch', 'up', box.x + box.w / 2, box.y + box.h / 2);
        };
        return { session, press, ready };
    }
    const f = fixture(), first = open(f);
    await first.ready;
    assert(!f.calls.some(x => x[0] === 'visible' && x[1]));
    first.press(layout.settings); first.press(layout.aa);
    assert(f.calls.some(x => x[0] === 'visible' && x[1]));
    first.press(layout.settings); first.press(layout.diagnostics);
    await first.session.close();
    assert.equal((await fs.readFile(file, 'utf8')).trim(), 'diagnostics');
    const reopened = fixture(), second = open(reopened);
    await second.ready;
    assert(!reopened.calls.some(x => x[0] === 'visible' && x[1]));
    second.press(layout.settings); second.press(layout.aa);
    await second.session.close();
    assert.equal((await fs.readFile(file, 'utf8')).trim(), 'aa');
});

test('session close waits for AA restoration once and preserves a restoration failure', async () => {
    const createSession = require('../../native/javi-carlab/drivehub-session');
    for (const fails of [false, true]) {
        const f = fixture(), gpu = new EventEmitter();
        let finish, reject, stopped = 0, gpuClosed = 0, settled = false;
        const restored = new Promise((yes, no) => { finish = yes; reject = no; });
        f.adapter.close = () => { stopped++; return restored; };
        Object.assign(gpu, { place() {}, claim() {}, show() {}, grab() {}, frame() {}, close() { gpuClosed++; } });
        const session = createSession(gpu, { aa: f.adapter, fixture: { news: [] } });
        const closing = session.close();
        closing.then(() => { settled = true; }, () => { settled = true; });
        assert.equal(session.close(), closing);
        session.show(true);
        assert.equal(f.calls.some(call => call[0] === 'visible' && call[1]), false);
        await Promise.resolve();
        assert.equal(settled, false); assert.equal(stopped, 1); assert.equal(gpuClosed, 1);
        if (fails) { reject(Error('restore-unconfirmed')); await assert.rejects(closing, /restore-unconfirmed/); }
        else { finish(); await closing; }
        assert.equal(settled, true);
    }
});
