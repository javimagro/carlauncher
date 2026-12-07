'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createCockpit } = require('../../native/javi-carlab/cockpit.js');
const { composition, mapArea, mapViewportWidth, telemetry, bands, drawCockpitBackground, drawCockpit } = require('../../native/javi-carlab/cockpit-view.js');
const { Canvas } = require('../../native/javi-carlab/vendor/kit_canvas');
const { Recorder, play } = require('../../native/javi-carlab/vendor/kit_record');
const { loadArtwork } = require('../../native/javi-carlab/drivehub-data');
const { w: width, h: height } = telemetry;
test('the cockpit consumes the shared forecast without a second network request', () => {
    const { EventEmitter } = require('node:events');
    let requests = 0, frames = 0;
    class SharedRenderer extends EventEmitter {
        constructor() { super(); this.ready = true; this.backend = 'id8'; this.targets = 'widget:2240x896'; }
        connect() { this.emit('ready'); }
        image() { return 1; }
        pixels() { frames++; }
        close() {}
    }
    const cockpit = createCockpit(SharedRenderer, () => { requests++; });
    const readings = { location: { latitude: 40, longitude: -3 }, trip: {} };
    cockpit.update(readings, 1000, { cockpitIcon: 'clear_day', temp: 21, probability: 0 });
    cockpit.update(readings, 2000, undefined);
    assert.equal(requests, 0); assert.equal(frames, 2); cockpit.close();
});

test('zoom schedules frames only while the real map is visible', async t => {
    let client, uploads = 0, afterAnimation;
    class Renderer extends EventEmitter {
        connect() {
            client = this;
            this.ready = true;
            this.backend = 'id8';
            this.targets = 'widget:2240x896';
            this.emit('ready');
        }
        image(options) { assert.equal(options.fps, 6); return 1; }
        pixels() { uploads++; if (afterAnimation) afterAnimation(); }
        close() {}
    }
    const bmwMap = { update() {}, roads: () => [], revision: () => 0, suspend() {}, close() {} };
    const cockpit = createCockpit(Renderer, undefined, console, { bmwMap });
    t.after(() => cockpit.close());
    const readings = { speed: 20, location: { latitude: 40, longitude: -3 }, trip: {} };
    cockpit.update(readings, 1000, undefined);
    client.emit('layer', 1, 'shown');
    const painted = new Promise(resolve => { afterAnimation = resolve; });
    cockpit.update({ ...readings, speed: 64 }, 2000, undefined);
    assert.equal(uploads, 1, 'the speed sample itself does not jump to the target');
    await painted;
    assert.equal(uploads, 2);
    client.emit('target', 'widget', 'parked');
    await new Promise(resolve => setTimeout(resolve, 210));
    assert.equal(uploads, 2, 'parking cancels the rest of the animation');
});
const { vehicleReadings } = require('../../native/javi-carlab/vehicle-readings.js');

test('reconnect sends a complete cockpit image before incremental telemetry', () => {
    let client;
    const uploads = [];
    class Renderer extends EventEmitter {
        connect() { client = this; this.ready = true; this.backend = 'id8'; this.targets = 'widget:2240x896'; this.emit('ready'); }
        image() { return 7; }
        pixels(ref, rectangles, data) { uploads.push({ ref, rectangles, bytes: data.length }); }
        close() {}
    }
    const cockpit = createCockpit(Renderer, undefined, console, { mapPreview: true });
    const readings = { speed: 0, power: 12, trip: {} };
    cockpit.update(readings, 1000, undefined);
    client.ready = false; client.emit('disconnected');
    client.ready = true; client.emit('ready');
    client.emit('target', 'widget', 'parked');
    cockpit.update(readings, 2000, undefined);
    assert.deepEqual(uploads[1], { ref: 7, rectangles: null, bytes: composition.w * composition.h * 4 });
    client.emit('layer', 7, 'shown');
    cockpit.update({ ...readings, power: 13 }, 3000, undefined);
    assert.equal(uploads[2].rectangles.length, 1);
    cockpit.close();
});

test('cockpit focus requires a compatible renderer and its parked widget', () => {
    const focus = [];
    let client;
    class Renderer extends EventEmitter {
        connect() {
            client = this;
            this.ready = true;
            this.backend = 'id8';
            this.targets = 'widget:2240x896';
            this.emit('ready');
        }
        image() { return 7; }
        pixels() {}
        focusWidget(ref) { focus.push(['focus', ref]); return true; }
        renewWidgetFocus(ref) { focus.push(['renew', ref]); return true; }
        cancelWidgetFocus(ref) { focus.push(['cancel', ref]); }
        close() {}
    }
    const cockpit = createCockpit(Renderer, undefined, { warn() {} });
    assert.equal(cockpit.requestFocus(), 'waiting');
    cockpit.update({ trip: {} }, 1000, undefined);
    assert.equal(cockpit.requestFocus(), 'skipped', 'older renderer');
    client.widgetFocusLease = true;
    client.emit('target', 'widget', 'unavailable');
    assert.equal(cockpit.requestFocus(), 'waiting');
    client.emit('target', 'widget', 'parked');
    assert.equal(cockpit.requestFocus(), 'sent');
    assert.equal(cockpit.renewFocus(), true);
    client.emit('refused', 'renew_widget_focus', 7, 'ended');
    assert.equal(cockpit.renewFocus(), false);
    assert.equal(cockpit.status(1000), 'Selecciona Cluster renderer en el cuadro');
    assert.equal(cockpit.requestFocus(), 'sent');
    cockpit.cancelFocus();
    client.emit('target', 'widget', 'shown');
    assert.equal(cockpit.requestFocus(), 'skipped');
    cockpit.cancelFocus();
    assert.deepEqual(focus, [['focus', 7], ['renew', 7], ['focus', 7], ['cancel', 7]]);
    cockpit.close();
});

test('the cockpit publishes a selectable ID8 widget and updates telemetry and local weather by band', async () => {
    const calls = [];
    const frames = [];
    let client;
    class Renderer extends EventEmitter {
        connect() {
            client = this;
            this.ready = true;
            this.backend = 'id8';
            this.targets = 'map:874x749,widget:2240x896,popup:2240x896';
            this.emit('ready');
        }
        image(options) { calls.push(options); return 1; }
        pixels(ref, rects, data) {
            assert.equal(ref, 1);
            calls.push({ rects, size: data.length });
            frames.push(Buffer.from(data));
            return true;
        }
        close() { calls.push('closed'); }
    }
    const requests = [];
    const hour = '2026-11-12T13:00';
    const forecast = {
        current: { time: hour, temperature_2m: 24, weather_code: 1, is_day: 1 },
        hourly: { time: [hour], precipitation: [0], precipitation_probability: [10] },
        daily: { time: [], temperature_2m_max: [24], temperature_2m_min: [18], sunrise: [], sunset: [] }
    };
    const cockpit = createCockpit(Renderer, (url) => {
        if (new URL(url).hostname === 'www.ign.es') return Buffer.from('{"features":[]}');
        requests.push(new URL(url).searchParams);
        return Buffer.from(JSON.stringify(forecast));
    });
    const readings = { batteryTemperature: 33, power: 20, trip: { average: 18.6, averageUnit: 'kWh/100 km' } };
    cockpit.update(readings, 1000);
    cockpit.update(readings, 2000);
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[0], { target: 'widget', klass: 'overlay', contend: false,
        ...telemetry, iw: width, ih: height, fps: 2, sampling: 'bilinear' });
    assert.deepEqual(calls[1], { rects: null, size: width * height * 4 });
    assert.deepEqual([telemetry.x, telemetry.x + width], [1199, 1720], 'readings extend 20 px to the left without moving the right edge');
    assert.equal(mapArea.h, composition.h - 10, 'the map reaches the bottom fade inside the existing widget');
    assert.deepEqual([telemetry.y, telemetry.y + height], [185, 805]);
    assert.equal(mapArea.x + mapArea.w - telemetry.x, 26, 'the weather artwork can extend into the map');
    for (let y = 0; y < height; y++) assert.equal(frames[0][y * width * 4 + 3], 0, 'there is no solid card over the map');
    assert(frames[0].some((value, i) => i % 4 === 3 && value > 0), 'the widget draws telemetry');
    assert.equal(cockpit.status(2000), 'Widget en espera');
    client.emit('target', 'widget', 'parked');
    assert.equal(cockpit.status(2000), 'Selecciona Cluster renderer en el cuadro');
    assert.equal(cockpit.visible(), false);
    cockpit.update({ ...readings, power: 10 }, 2500);
    assert.equal(calls.length, 2, 'the advertised image stays parked without periodic pixel writes');
    client.emit('layer', 99, 'shown');
    assert.equal(cockpit.status(2000), 'Selecciona Cluster renderer en el cuadro');
    client.emit('layer', 1, 'shown');
    assert.equal(cockpit.status(2000), 'Widget visible');
    assert.equal(cockpit.visible(), true);
    cockpit.update({ ...readings, power: -5 }, 3000);
    function band(index) {
        const [y, h] = bands[index];
        return { rects: [{ x: 0, y, w: width, h }], size: width * h * 4 };
    }
    assert.deepEqual(calls[2], band(2));
    assert.equal(requests.length, 0);
    const moving = { ...readings, power: -5, location: { latitude: 40.4168, longitude: -3.7038 } };
    cockpit.update(moving, 4000);
    await new Promise(setImmediate);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].get('latitude'), '40.417');
    assert.equal(requests[0].get('longitude'), '-3.704');
    cockpit.update(moving, 5000);
    const weatherBand = band(0);
    assert.deepEqual(calls[3], weatherBand);
    cockpit.update({ ...moving, location: undefined }, 6000);
    assert.deepEqual(calls[4], weatherBand, 'GPS loss marks the retained forecast as previous');
    cockpit.update({ ...moving, location: undefined }, 6500);
    assert.equal(calls.length, 5, 'an unchanged previous forecast does not upload more pixels');
    await new Promise(setImmediate);
    assert.equal(requests.length, 1);
    const preconditioning = new Map([['statusPredictiveThermalManagement', {
        status: 'sample', fields: { preconditioningActive: true }, sampledAt: 7000, freshForMs: 30000
    }]]);
    const batteryBand = band(1);
    const [batteryY, batteryHeight] = bands[1];
    const batteryWithoutIcon = frames[0].subarray(batteryY * width * 4, (batteryY + batteryHeight) * width * 4);
    cockpit.update({ ...moving, location: undefined, preconditioning: vehicleReadings(preconditioning, 7000).preconditioning }, 7000);
    assert.deepEqual(calls[5], batteryBand);
    assert(!frames[4].equals(batteryWithoutIcon), 'a fresh active sample draws the icon');
    cockpit.update({ ...moving, location: undefined, preconditioning: vehicleReadings(preconditioning, 37000).preconditioning }, 37000);
    assert.deepEqual(calls[6], batteryBand);
    assert(frames[5].equals(batteryWithoutIcon), 'the icon disappears when the sample expires');
    cockpit.close();
    assert.equal(calls[7], 'closed');
    assert.equal(cockpit.visible(), false);
});

test('the 1:1 cockpit blends the map under the readings and preserves it when one band updates', () => {
    function record(options) {
        const operations = [];
        class FixtureRenderer extends EventEmitter {
            connect() {
                this.ready = true;
                this.backend = 'id8';
                this.targets = 'widget:2240x896';
                this.emit('ready');
            }
            image(bounds) { operations.push(bounds); return 1; }
            pixels(id, rectangles, data) {
                operations.push({ id, rectangles, data: Buffer.from(data) });
                return true;
            }
            close() {}
        }
        return { operations, widget: createCockpit(FixtureRenderer, undefined, console, options) };
    }
    const original = record(), trial = record({ mapPreview: true });
    const trace = { speed: 35, batteryTemperature: 28, preconditioning: true, power: 12, trip: { average: 16 },
        location: { latitude: 40, longitude: -3 } };
    const forecast = { cockpitIcon: 'clear_day', name: 'Madrid', temp: 21, probability: 7 };
    for (const { widget } of [original, trial]) widget.update(trace, 1000, forecast);

    const offset = telemetry.x - composition.x;
    const top = telemetry.y - composition.y;
    const [bounds, initial] = trial.operations;
    assert.deepEqual([bounds.x, bounds.y, bounds.w, bounds.h], [400, 143, 1320, 712]);
    assert(bounds.h <= 720 && bounds.y + bounds.h <= 896, 'the extended image fits the renderer and widget');
    assert.deepEqual([bounds.iw, bounds.ih], [bounds.w, bounds.h]);
    const map = { x: 0, y: 0, w: mapViewportWidth, h: bounds.h };
    assert.equal(initial.rectangles, null, 'the first upload initializes every pixel');
    assert.equal(initial.data.length, bounds.w * bounds.h * 4);
    const readingY = 360;
    const y = top + readingY;
    function pixel(frame, x, at) {
        let offset = 0;
        for (const rect of frame.rectangles || [{ x: 0, y: 0, w: bounds.w, h: bounds.h }]) {
            if (x >= rect.x && x < rect.x + rect.w && at >= rect.y && at < rect.y + rect.h) {
                const start = offset + ((at - rect.y) * rect.w + x - rect.x) * 4;
                return frame.data.subarray(start, start + 4);
            }
            offset += rect.w * rect.h * 4;
        }
    }
    const alpha = x => pixel(initial, x, y)[3];
    assert.equal(alpha(600), 255);
    assert.equal(pixel(initial, 540, 675)[3], 255, 'the map extends below the former cut');
    assert.equal(pixel(initial, 540, 701)[3], 0, 'the extended map still fades at the bottom');
    assert.equal(alpha(offset - 1), alpha(offset), 'the map must not become translucent just before the readings');
    assert.equal(alpha(975), 255, 'the common ground fills the fading map');
    let underlaidRoad = false;
    for (let column = offset + 10; column < offset + 68 && !underlaidRoad; column++) {
        for (let row = top + 195; row < top + 420; row++) {
            const withoutMap = original.operations[1].data[((row - top) * width + column - offset) * 4];
            if (withoutMap <= 32 && pixel(initial, column, row)[0] > 45) { underlaidRoad = true; break; }
        }
    }
    assert(underlaidRoad, 'streets remain visible behind the left edge of the readings');
    const rightX = 1050;
    assert.deepEqual(Array.from(pixel(initial, rightX, y)), [16, 40, 57, 255], 'the tone continues beyond the map');
    const powerY = top + 476;
    const powerLeft = pixel(initial, map.w - 1, powerY);
    const powerRight = pixel(initial, map.w, powerY);
    assert.deepEqual(powerLeft, powerRight, 'the power panel keeps its fill across the map edge');
    assert(powerRight[2] > 57, 'the power fill is visible to the right of the map');

    trial.widget.update(trace, 1500, forecast);
    assert.equal(trial.operations.length, 2, 'identical pictures are not sent twice');
    trial.widget.update({ ...trace, speed: 130 }, 2000, forecast);
    const zoom = trial.operations[2];
    assert.deepEqual(zoom.rectangles, [map], 'zoom updates the map including only the overlapping part of the readings');
    let changedMap = false;
    for (let row = 0; row < map.h && !changedMap; row++) {
        const a = row * map.w * 4, b = row * bounds.w * 4;
        changedMap = !zoom.data.subarray(a, a + map.w * 4).equals(initial.data.subarray(b, b + map.w * 4));
    }
    assert(changedMap, 'the new map shows a different scale');
    trial.widget.update({ ...trace, batteryTemperature: 29 }, 2500, forecast);
    assert.deepEqual(trial.operations[3].rectangles, [{ x: offset, y: top + bands[1][0], w: width, h: bands[1][1] }]);
    const newBattery = trial.operations[3].data;
    const overlap = ((readingY - bands[1][0]) * width + 975 - offset) * 4;
    assert(newBattery.subarray(overlap, overlap + 4).equals(pixel(zoom, 975, y)), 'telemetry keeps the map underneath');
    trial.widget.update({ ...trace, location: undefined, batteryTemperature: 29 }, 3000, forecast);
    assert.equal(trial.operations.length, 4, 'the shared forecast remains visible during a GPS gap');
    trial.widget.update({ ...trace, batteryTemperature: 29 }, 3500, { ...forecast, name: 'Alcobendas' });
    assert.deepEqual(trial.operations[4].rectangles, [{ x: offset, y: top, w: width, h: bands[0][1] }]);
    assert(!trial.operations[4].data.equals(initial.data.subarray(0, width * bands[0][1] * 4)));
    const sea = record({ bmwMap: {
        update() {}, revision: () => 1, close() {},
        roads: () => [],
        terrain: () => [{ corners: [{ latitude: 42, longitude: -5 }, { latitude: 42, longitude: -1 },
            { latitude: 38, longitude: -5 }, { latitude: 38, longitude: -1 }], terrain: [] }]
    } });
    sea.widget.update(trace, 1000, forecast);
    const coastal = sea.operations[1];
    assert.deepEqual(Array.from(pixel(coastal, offset - 1, y)), [23, 107, 151, 255]);
    assert.deepEqual(pixel(coastal, offset, y), pixel(coastal, offset - 1, y), 'sea stays continuous at the joint');
    for (const { widget } of [original, trial, sea]) widget.close();
});

test('the wide cockpit centres readings over the full-width scales and keeps the right fade', () => {
    const artwork = loadArtwork('cockpit-weather.rgba.gz');
    const { w, h } = telemetry;
    const backdrop = new Canvas(w, h);
    drawCockpitBackground(backdrop);
    const backgroundAlpha = y => backdrop.d[(y * w + 230) * 4 + 3];
    assert(backgroundAlpha(90) < backgroundAlpha(260), 'the weather has a lighter background than the battery');
    assert(backgroundAlpha(260) < backgroundAlpha(430), 'both backgrounds are more transparent than the power band');
    for (const y of [500, 550, 594]) assert.equal(backgroundAlpha(y), 179, 'power has a 70% scrim');
    assert.deepEqual(Array.from(backdrop.d.subarray((500 * w + 230) * 4, (500 * w + 230) * 4 + 3)),
        [35, 67, 89], 'the power block has a distinct blue fill');
    for (let y = 169; y <= 390; y++) assert(Math.abs(backgroundAlpha(y) - backgroundAlpha(y - 1)) <= 1, 'no abrupt join');
    for (const [temp, batteryTemperature, power, average, preconditioning] of [
        [16, 31, 12, 16.4, false], [-12, -12, -48, 16.4, true],
        [52, 204, 300, 123.6, true], [-50, -50, -300, -103.8, true],
        [undefined, undefined, undefined, undefined, false]
    ]) {
        const cv = new Recorder(w, h), canvas = new Canvas(w, h);
        const labels = [], outlines = [], lines = [], images = [];
        const drawText = cv.text.bind(cv), drawOutline = cv.strokeRoundRect.bind(cv), drawLine = cv.line.bind(cv);
        cv.text = (...args) => { labels.push(args); return drawText(...args); };
        cv.strokeRoundRect = (...args) => { outlines.push(args); return drawOutline(...args); };
        cv.line = (...args) => { lines.push(args); return drawLine(...args); };
        const drawImage = cv.image.bind(cv);
        cv.image = (...args) => { images.push(args); return drawImage(...args); };
        const weather = temp === undefined ? undefined : { name: 'San Sebastián de los Reyes', temp,
            probability: 100, icon: 'partly_cloudy_day' };
        drawCockpit(cv, { power, batteryTemperature, preconditioning, trip: { average } }, weather, artwork);
        const scaleCenter = (6 + 355 - 10) / 2 + 26;
        for (const baseline of [528, 594].concat(weather ? [37] : [])) {
            const label = labels.find(args => args[2] === baseline);
            assert.equal(label[1], scaleCenter);
            assert.equal(label[5].align, 'center');
        }
        if (weather) {
            assert(labels.some(args => args[2] === 137 && args[0].endsWith('°') && args[3] <= 80));
            assert(labels.some(args => args[2] === 203 && args[0] === '100%'));
            assert(images[0][3] > 190 && images[0][4] > 170, 'the weather artwork gains visible area');
            assert(images[0][1] > 0 && images[0][1] < 20, 'the artwork extends left while staying inside the layer');
            const rainLines = lines.filter(args => args[5] === '#79c9ec' && args[1] < 250);
            assert(rainLines.length && rainLines.every(([x0, , x1]) => Math.min(x0, x1) > images[0][1] + images[0][3] + 8),
                'the rain glyph stays clear of the weather artwork');
        }
        const battery = outlines.find(args => args[2] === 54);
        assert(battery, 'the battery icon is visible');
        assert(lines.some(args => args[0] === 32 && args[1] === 388 && args[4] === 6), 'the battery track starts thicker');
        const tempLabel = labels.find(args => args[0].endsWith(' °C') && args[2] > 280);
        const groupLeft = battery[0] - (preconditioning ? 48 : 0);
        const groupRight = tempLabel[1] + cv.textWidth(tempLabel[0], tempLabel[3], tempLabel[5]) / 2;
        assert(Math.abs((groupLeft + groupRight) / 2 - scaleCenter) < 0.001);
        canvas.d.set(backdrop.d);
        play(cv.words(), canvas);
        const batteryRows = [];
        for (let y = 250; y < 460; y++) {
            const start = y * w * 4;
            if (canvas.d.subarray(start, start + w * 4).some((value, i) => value !== backdrop.d[start + i])) {
                batteryRows.push(y);
            }
        }
        const firstBatteryRow = batteryRows[0], lastBatteryRow = batteryRows[batteryRows.length - 1];
        const [batteryY, batteryHeight] = bands[1];
        assert(firstBatteryRow >= batteryY && lastBatteryRow < batteryY + batteryHeight,
            'partial battery updates include the full temperature block');
        if (batteryTemperature === 31) {
            assert.equal(firstBatteryRow - 250, 459 - lastBatteryRow, 'the block is centred between weather and power');
        }
        const alpha = (x, y) => canvas.d[(y * w + x) * 4 + 3];
        for (let x = 0; x < w; x++) assert.equal(alpha(x, 0) + alpha(x, h - 1), 0);
        const readingEdge = 1580 - telemetry.x;
        for (let y = 0; y < h; y++) {
            assert.equal(alpha(0, y) + alpha(w - 1, y), 0);
            for (let x = readingEdge; x < w; x++) {
                assert.equal(alpha(x, y), backdrop.d[(y * w + x) * 4 + 3], 'only background extends past the readings');
            }
        }
        assert(alpha(251, 232) > alpha(326, 232));
        assert(alpha(326, 232) > alpha(readingEdge, 232));
        assert(alpha(readingEdge, 232) > alpha(w - 12, 232));
        const divider = [];
        for (let x = 0; x < w; x++) {
            const i = (550 * w + x) * 4;
            if (canvas.d[i] === 75 && canvas.d[i + 1] === 157 && canvas.d[i + 2] === 224 && canvas.d[i + 3] === 255) {
                divider.push(telemetry.x + x);
            }
        }
        assert.equal(divider.length, 343);
        assert.equal(divider[0], 1229);
        assert.equal(divider[divider.length - 1], 1571);
    }
});
