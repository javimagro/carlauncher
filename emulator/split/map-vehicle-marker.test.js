'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { createNavigationUI } = require('../../native/javi-carlab/navigation-ui');
const { drawNavigation } = require('../../native/javi-carlab/navigation-view');
const { createMapPreview } = require('../../native/javi-carlab/cockpit-map-preview');
const { styles, drawVehicleMarker } = require('../../native/javi-carlab/map-vehicle-marker');
const { Recorder, play } = require('../../native/javi-carlab/vendor/kit_record');
const { Canvas } = require('../../native/javi-carlab/vendor/kit_canvas');
const nav = { state: 'inactive', theme: 'day', points: [], destinations: [], segments: [] };
const vehicle = { location: { latitude: 0, longitude: 0 }, speed: 0 };
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

test('each style and theme has a distinct, centred vehicle and preserves the exact camera-relative course', () => {
    const upright = new Set();
    for (const { id } of styles) for (const night of [false, true]) {
        const canvas = new Canvas(80, 80), commands = new Recorder(80, 80);
        drawVehicleMarker(commands, id, 40, 40, 0, night);
        assert.equal(commands.layersUsed.size, 1);
        const layer = [...commands.layersUsed][0];
        play(commands.words(), canvas);
        const image = digest(canvas.d);
        assert(!upright.has(image)); upright.add(image);
        assert.equal(canvas.d[(40 * 80 + 40) * 4 + 3], 255);
        drawVehicleMarker(commands.reset(), id, 40, 40, 360, night);
        assert.deepEqual([...commands.layersUsed], [layer]);
        drawVehicleMarker(commands.reset(), id, 40, 40, 90, night);
        canvas.clear(); play(commands.words(), canvas);
        assert.notEqual(digest(canvas.d), image);
        assert.equal(canvas.d[(40 * 80 + 40) * 4 + 3], 255);
    }
});

test('the perspective map draws a low orange arrow without an enclosing ring', () => {
    const canvas = new Canvas(80, 80), commands = new Recorder(80, 80);
    drawVehicleMarker(commands, 'arrow', 40, 40, 0, false, true);
    play(commands.words(), canvas);
    const opaque = [];
    for (let y = 0; y < 80; y++) for (let x = 0; x < 80; x++) {
        if (canvas.d[(y * 80 + x) * 4 + 3] === 255) opaque.push([x, y]);
    }
    const width = Math.max(...opaque.map(point => point[0])) - Math.min(...opaque.map(point => point[0])) + 1;
    const height = Math.max(...opaque.map(point => point[1])) - Math.min(...opaque.map(point => point[1])) + 1;
    assert.ok(width >= 30 && width <= 36 && height >= 14 && height <= 19);
    assert.equal(canvas.d[(40 * 80 + 17) * 4 + 3], 0);
    assert.equal(canvas.d[(40 * 80 + 63) * 4 + 3], 0);
});

test('cockpit repaints a selected marker at rest without moving the map', () => {
    const source = { update() {}, roads: () => [], terrain: () => [], revision: () => 1 };
    const preview = createMapPreview(240, 180, 200, 180, source);
    const images = new Set();
    let at = 1000;
    for (const { id } of styles) for (const night of [false, true]) {
        const key = preview.update(0, at++, vehicle.location, false, id, night);
        const frame = preview.render(key);
        images.add(digest(frame.d));
        assert.equal(preview.update(0, at++, vehicle.location, false, id, night), key);
    }
    assert.equal(images.size, 6);
});

test('navigation saves the chosen marker and preserves legacy settings when changed during initial load', async t => {
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'bmw-marker-'));
    const file = path.join(folder, 'navigation.json');
    t.after(() => fs.rm(folder, { recursive: true, force: true }));
    await fs.writeFile(file, JSON.stringify({ theme: 'night', recent: ['Ejemplo'], markerStyle: 'unknown' }));
    async function waitFor(check) {
        const end = Date.now() + 15000;
        while (!await check()) {
            if (Date.now() > end) throw Error('El ajuste no se guardó');
            await new Promise(resolve => setTimeout(resolve, 40));
        }
    }
    const sent = [];
    const ui = createNavigationUI({ navigationFile: file, navigationCommand: command => sent.push(command) }, () => {});
    t.after(() => ui.close());
    ui.update(nav, vehicle, true, 0);
    ui.activate('settings'); ui.activate('route-settings');
    drawNavigation(new Recorder(1960, 520), nav, vehicle, 1, 0, ui);
    const button = ui.state.buttons.find(b => b.id === 'marker-style');
    assert(button && !button.disabled);
    ui.touch('down', button.x + 4, button.y + 4); ui.touch('up', button.x + 4, button.y + 4);
    assert.equal(ui.state.markerStyle, 'i4');
    assert.equal(ui.state.focus, 'marker-style');
    const closing = ui.close();
    assert.equal(ui.close(), closing);
    assert.equal(await closing, true);
    assert.equal(JSON.parse(await fs.readFile(file, 'utf8')).markerStyle, 'i4');
    ui.activate('marker-style');
    assert.equal(ui.state.markerStyle, 'i4');
    assert.equal(ui.state.theme, 'night');
    assert.deepEqual(ui.state.recent, ['Ejemplo']); assert.deepEqual(sent, []);
    const restored = createNavigationUI({ navigationFile: file }, () => {});
    t.after(() => restored.close());
    await waitFor(() => restored.state.markerStyle === 'i4');
    restored.activate('marker-style'); restored.activate('marker-style');
    assert.equal(restored.state.markerStyle, 'arrow');
    assert.equal(await restored.close(), true);
    assert.equal(JSON.parse(await fs.readFile(file, 'utf8')).markerStyle, 'arrow');
});

test('closing also completes a failed navigation write and ignores subsequent input', async t => {
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'bmw-marker-'));
    t.after(() => fs.rm(folder, { recursive: true, force: true }));
    const file = path.join(folder, 'missing', 'navigation.json');
    const ui = createNavigationUI({ navigationFile: file }, () => {});
    ui.activate('marker-style');
    assert.equal(await ui.close(), false);
    ui.setTheme('night');
    assert.equal(ui.state.theme, 'auto');
});
