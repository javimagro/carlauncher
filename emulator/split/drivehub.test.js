'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const test = require('node:test');
const { forecast, locality } = require('./weather-fixture');
const { createDriveHub, width, height, cards, map, home, preconditioningButton, energyBar, viewport, dailyChart,
    weatherForecast, forecastPosition } = require('../../native/javi-carlab/drivehub-state');
const { previewChannels, visibleChannels } = require('../../native/javi-carlab/tdtworld-data');
const { createTdt } = require('../../native/javi-carlab/tdtworld');
const { fitArea } = require('../../native/javi-carlab/layout');
const { loadArtwork, loadNews, parseFeed, parseWeather, networkDetail } = require('../../native/javi-carlab/drivehub-data');
const { appUid, authorizeApp } = require('../../native/javi-carlab/drivehub-uplink');
const { consume } = require('../../native/javi-carlab/controller-input');
const { observe, sample, steeringInput, backInput } = require('../../apps/javi_carlauncher/controller');
const { createLease } = require('../../native/javi-carlab/controller-lease');
const { parseContext, isLauncher, openContext } = require('../../native/javi-carlab/home-context');
const createSession = require('../../native/javi-carlab/drivehub-session');
const fonts = require('../../native/javi-carlab/vendor/kit_fonts');
const { Recorder, play } = require('../../native/javi-carlab/vendor/kit_record');
const { Canvas } = require('../../native/javi-carlab/vendor/kit_canvas');
const { drawHome } = require('../../native/javi-carlab/drivehub-view');

function panel() {
    let now = 0;
    const television = createTdt({ fixture: {}, now: () => now }, () => {});
    const drive = createDriveHub(() => {}, () => now, television);
    return {
        drive, television,
        settle() { now += 250; return drive.position(); },
        swipe(x, y, endX, endY) {
            drive.touch('down', x, y);
            drive.touch('move', (x + endX) / 2, (y + endY) / 2);
            drive.touch('up', endX, endY);
        },
        wheel(knob, press = 0, tilt = 0) { drive.controller({ knob, press, tilt }); }
    };
}

test('horizontal swipe tracks the finger and snaps to the paired and full-width pages', () => {
    const { drive, settle, swipe } = panel();
    const bottom = viewport.y + viewport.h - 12;
    drive.touch('down', 1450, bottom);
    drive.touch('move', 1220, bottom);
    assert.equal(drive.position(), 230);
    drive.touch('up', 1030, bottom);
    assert.equal(settle(), cards[1].x);
    assert.equal(drive.state.selected, 1);
    swipe(1450, 220, 1000, 220);
    assert.equal(settle(), cards[3].x);
    assert.equal(drive.state.selected, 3);
    swipe(viewport.x + 50, 220, viewport.x + 570, 220);
    assert.equal(settle(), cards[1].x);
    assert.equal(drive.state.selected, 2);
    swipe(energyBar.x + 350, energyBar.y + 12, energyBar.x + 250, energyBar.y + 12);
    assert.equal(settle(), cards[1].x);
});

test('the full-width TDTWorld page uses rotation for channel focus and horizontal swipe for cards', () => {
    const { drive, television, settle, swipe, wheel } = panel();
    const channels = previewChannels('es');
    const news = cards.findIndex((card) => card.id === 'news');
    const tdt = cards.findIndex((card) => card.id === 'tdtworld');
    assert.equal(cards[tdt].w, cards[news].w);
    wheel(0);
    wheel(3);
    assert.equal(settle(), cards[news].x);
    swipe(1720, 300, 1160, 300);
    assert.equal(settle(), cards[tdt].x);
    wheel(4);
    assert.equal(television.state.channel, 1);
    wheel(3);
    assert.equal(television.state.channel, 0);
    wheel(35);
    assert.equal(television.state.channel, channels.length - 1);
    assert.equal(television.state.firstChannel, channels.length - visibleChannels);
    wheel(34);
    assert.equal(television.state.channel, channels.length - 2);
    assert.equal(television.state.firstChannel, channels.length - visibleChannels);
    assert.equal(drive.state.selected, tdt);
    assert.equal(drive.position(), cards[tdt].x);
    swipe(1160, 300, 1720, 300);
    assert.equal(settle(), cards[news].x);
    wheel(35);
    assert.equal(settle(), cards[tdt].x);
    assert.equal(television.state.channel, channels.length - 2);
});

test('FrontCCU wraps its counter and treats long press and repeated tilt as one action', () => {
    const { drive, settle, wheel } = panel();
    wheel(65534);
    wheel(65535);
    wheel(0);
    assert.equal(drive.state.selected, 1);
    wheel(1);
    assert.equal(settle(), cards[1].x);
    wheel(1, 1);
    assert.equal(drive.state.weatherPage, 'rain');
    wheel(1, 2);
    assert.equal(drive.state.weatherPage, 'rain');
    wheel(1, 0, 7);
    wheel(1, 0, 8);
    assert.equal(drive.state.weatherPage, 'summary');
    wheel(1, 0, 10);
    wheel(1, 0, 11);
    assert.equal(settle(), 0);
    assert.equal(drive.state.selected, 1);
    wheel(1, 0, 4);
    assert.equal(drive.state.selected, 2);
    wheel(2);
    assert.equal(settle(), cards[3].x);
    wheel(1);
    assert.equal(settle(), cards[1].x);
});

test('the rain chart selects a day and article navigation stops at either end', () => {
    const { drive, settle, swipe, wheel } = panel();
    swipe(1480, 220, 1050, 220);
    settle();
    const weatherX = viewport.x + cards[2].x - cards[1].x;
    swipe(weatherX + 120, 350, weatherX + 120, 190);
    assert.equal(drive.state.selected, 2);
    assert.equal(drive.state.weatherPage, 'rain');
    const x = weatherX + dailyChart.x + dailyChart.w / 2;
    const y = viewport.y + dailyChart.y + dailyChart.h - 20;
    drive.touch('down', x, y);
    drive.touch('up', x, y);
    assert.equal(drive.state.weatherDay, 3);
    swipe(1480, 220, 1050, 220);
    settle();
    drive.setArticleCount(2);
    wheel(0, 0, 1);
    assert.equal(drive.state.article, 0);
    wheel(0, 0, 7);
    assert.equal(drive.state.article, 1);
    swipe(1150, 350, 1150, 190);
    assert.equal(drive.state.article, 1);
    swipe(1150, 190, 1150, 350);
    assert.equal(drive.state.article, 0);
});

test('the notification centers each line across the full toast', () => {
    const message = 'Aviso de prueba. Comprueba los ajustes de navegación y vuelve a intentar la operación.';
    const cv = new Recorder(width, height), lines = [];
    const text = cv.text.bind(cv);
    cv.text = (value, x, y, size, color, opts) => {
        if (message.includes(value) && value.length > 10) lines.push({ value, x, y, align: opts.align });
        return text(value, x, y, size, color, opts);
    };
    drawHome(cv, { selected: 0 }, 0, { toast: { message, severity: 'warning', until: 2000 }, energy: [] }, () => null, 1000);
    assert(lines.length > 1);
    assert.equal(lines.map(line => line.value).join(' '), message);
    for (const line of lines) {
        assert.equal(line.align, 'center');
        assert.equal(line.x, Math.round(map.x + map.w / 2));
    }
});

test('tapping only the visible forecast slides the days in from above and returns to the hours', () => {
    let now = 0;
    const drive = createDriveHub(() => {}, () => now);
    drive.selectCard(2);
    now = 300;
    const scroll = drive.position();
    const weatherX = viewport.x + cards[2].x - scroll;
    const x = weatherX + weatherForecast.x + 40, y = viewport.y + weatherForecast.y + 44;
    const tap = (at, available = true) => {
        drive.touch('down', at, y, available);
        drive.touch('up', at, y, available);
    };
    const displayed = parseWeather(JSON.parse(forecast()), 'Madrid');
    let columnText, solar;
    const rows = () => {
        columnText = [];
        solar = new Map();
        const cv = new Recorder(width, height), labels = {};
        const text = cv.text.bind(cv);
        cv.text = (value, x, y, ...style) => {
            if (value === 'Próximas horas' || value === 'Próximos días') labels[value] = y;
            if (displayed.hours.some(hour => hour.time === value) || /° · \d+%$/.test(value))
                columnText.push({ x, align: style[2].align });
            if (['Salida del sol', displayed.sunrise, 'Puesta de sol', displayed.sunset].includes(value))
                solar.set(value, { x, y, size: style[0], opts: style[2] });
            return text(value, x, y, ...style);
        };
        drawHome(cv, drive.state, scroll, { weather: displayed, weatherStatus: 'ready', energy: [] }, () => null, now);
        return labels;
    };

    const top = viewport.y + weatherForecast.y + 25;
    assert.deepEqual(rows(), { 'Próximas horas': top });
    assert.equal(columnText.length, 6);
    for (let index = 0; index < columnText.length; index += 2)
        assert.deepEqual(columnText[index], { x: columnText[index + 1].x, align: 'center' });
    assert.equal(weatherX + cards[2].w - columnText.at(-1).x, 74);
    for (const [title, hour] of [['Salida del sol', displayed.sunrise], ['Puesta de sol', displayed.sunset]]) {
        const label = solar.get(title), time = solar.get(hour);
        assert.equal(time.x, label.x);
        assert.equal(time.opts.align, 'center');
        assert.equal(label.opts.align, 'center');
        assert(time.y > label.y);
    }
    const sunset = solar.get('Puesta de sol');
    const rightEdge = sunset.x + Math.max(...['Puesta de sol', displayed.sunset].map(value => {
        const { size, opts } = solar.get(value);
        return new Recorder(width, height).textWidth(value, size, opts);
    })) / 2;
    assert.equal(weatherX + cards[2].w - rightEdge, 16);
    tap(weatherX + 8);
    tap(x, false);
    assert.equal(drive.state.weatherForecastDays, false);

    tap(x);
    assert.equal(drive.animating(), true);
    assert.equal(forecastPosition(drive.state, now), 0);
    now += 60;
    const during = rows();
    assert.ok(during['Próximos días'] < top);
    assert.ok(during['Próximas horas'] > top);
    assert.equal(during['Próximas horas'] - during['Próximos días'], weatherForecast.h);
    now += 300;
    assert.equal(drive.animating(), true, 'the final frame is scheduled');
    assert.equal(drive.animating(), false);
    assert.deepEqual(rows(), { 'Próximos días': top });

    tap(x);
    now += 60;
    const returning = forecastPosition(drive.state, now);
    assert.ok(returning > 0 && returning < 1);
    tap(x);
    assert.equal(forecastPosition(drive.state, now), returning, 'a repeated touch reverses from the current position');
    now += 300;
    assert.deepEqual(rows(), { 'Próximos días': top });
    tap(x);
    now += 300;
    assert.deepEqual(rows(), { 'Próximas horas': top });
    assert.equal(drive.state.weatherPage, 'summary');
});

test('RSS keeps Spanish text and recovers image metadata from the article', () => {
    const xml = '<rss xmlns:media="http://search.yahoo.com/mrss/"><channel><item><title>Árbol &amp; lluvia</title>'
        + '<description><![CDATA[<p>Un d&iacute;a lluvioso.</p>]]></description><link>https://ejemplo.es/lluvia</link>'
        + '<media:content url="https://ejemplo.es/lluvia.jpg" type="image/jpeg"/></item></channel></rss>';
    const [article] = parseFeed(xml, 'Ejemplo');
    assert.equal(article.title, 'Árbol & lluvia');
    assert.equal(article.summary, 'Un día lluvioso.');
    assert.equal(article.image, 'https://ejemplo.es/lluvia.jpg');
});

test('Open-Meteo groups hourly precipitation by its local calendar day', () => {
    const weather = parseWeather({
        current: { ...JSON.parse(forecast()).current, time: '2026-11-11T22:15', temperature_2m: 13, weather_code: 0, is_day: 0 },
        daily: { time: ['2026-11-11', '2026-11-12', '2026-11-13'], temperature_2m_max: [13, 14, 15],
            temperature_2m_min: [9, 10, 11], weather_code: [63, 2, 0],
            sunrise: ['2026-11-11T07:56', '2026-11-12T07:57', '2026-11-13T07:58'],
            sunset: ['2026-11-11T17:59', '2026-11-12T17:59', '2026-11-13T17:58'], precipitation_sum: [0.8, 2.1, 0] },
        hourly: { time: ['2026-11-11T22:00', '2026-11-11T23:00', '2026-11-12T00:00', '2026-11-12T01:00'],
            temperature_2m: [13, 12, 11, 10], weather_code: [0, 2, 63, 63],
            is_day: [0, 0, 0, 0], precipitation_probability: [0, 60, 90, 98], precipitation: [0, 0.8, 1, 1.1] }
    }, 'Madrid');
    assert.equal(weather.kind, 'night');
    assert.equal(weather.hours[1].time, '00:00');
    assert.equal(weather.cockpitIcon, 'clear_night');
    assert.deepEqual(weather.hours.map(hour => hour.icon), ['partly_cloudy_night', 'rain', 'rain']);
    assert.deepEqual(weather.days.map(day => day.icon), ['rain', 'partly_cloudy_day', 'clear_day']);
    assert.deepEqual(weather.dailyRain.map(day => day.hours.map(hour => hour.mm)), [[0, 0.8], [1, 1.1], []]);
});

test('packaged artwork and font cover the dashboard states and Spanish glyphs', () => {
    const art = loadArtwork();
    assert.equal(art('news'), null);
    for (const name of ['weather-rain', 'icon-rain', 'radio', 'battery-low', 'battery-mid', 'battery-high', 'range']) {
        assert.ok(art(name).data.length > 0, name);
    }
    const cockpitArt = loadArtwork('cockpit-weather.rgba.gz');
    for (const name of ['clear_day', 'clear_night', 'partly_cloudy_day', 'partly_cloudy_night', 'cloudy', 'rain', 'storm', 'snow', 'fog']) {
        assert.deepEqual(art('cockpit-weather:' + name).data, cockpitArt(name).data);
    }
    const sample = 'Energía, precipitación, próximo, día, ñ, Á, ¿qué?';
    const atlas = fonts.get('label', 20, sample);
    for (const glyph of sample) assert.ok(atlas.glyphs[glyph.codePointAt(0)], glyph);
});

test('the app uses the full default panoramic content area on iDrive 8', () => {
    const area = { x: 0, y: 76, w: 2880, h: 764 };
    const fitted = fitArea(area, width, 520);
    assert.deepEqual({ x: fitted.x, y: fitted.y, w: fitted.w, h: fitted.h }, area);
    assert.equal(map.w, 954 + 84);
    assert.equal(energyBar.x, map.x);
    assert.equal(energyBar.w, map.w);
    assert.equal(energyBar.h, 44);
    assert.equal(energyBar.y - (map.y + map.h), 4);
    assert.equal(energyBar.y + energyBar.h, viewport.y + viewport.h);
});

test('FrontCCU frames from the OAP preserve rotation and all four deflections', () => {
    const frames = [];
    const read = consume((frame) => frames.push(frame));
    const build = (knob, button, deflection) => sample({
        frontRotaryEncoderOperation: knob, frontRotaryEncoderPushButton: button, frontRotaryEncoderDeflection: deflection
    });
    const bytes = Buffer.concat([build(22, 0, 'WEST_KURZ_GEDRUECKT'),
        build(23, 'DREHGEBER_KURZ_GEDRUECKT', 'NORD_KURZ_GEDRUECKT'), build(23, 'DREHGEBER_LANG_GEDRUECKT', 0),
        build(23, 0, 'OST_LANG_GEDRUECKT'), build(23, 0, 8)]);
    assert.equal(build(0xffff, 15, 15), null);
    assert.ok(read(bytes.slice(0, 3)));
    assert.ok(read(bytes.slice(3)));
    assert.deepEqual(frames, [{ knob: 22, press: 0, tilt: 10 }, { knob: 23, press: 1, tilt: 1 },
        { knob: 23, press: 2, tilt: 0 }, { knob: 23, press: 0, tilt: 5 }, { knob: 23, press: 0, tilt: 8 }]);
});

test('the rendered session uses OAP rotation and releases capture when hidden or covered', async (t) => {
    const gpu = new EventEmitter();
    Object.assign(gpu, { place() {}, claim() {}, show() {}, close() {}, grab() { assert.fail('unexpected grab'); } });
    let last;
    gpu.frame = (recording) => { last = recording.words().slice(); };
    const confirmed = [];
    const session = createSession(gpu, { area: () => ({ scale: 1 }), fixture: { news: [] },
        useOap: true, onCaptureScreen: (visible) => confirmed.push(visible) });
    t.after(() => session.close());
    gpu.emit('ready', {}, { controller: true, touch: true });
    session.show(true);
    assert.equal(confirmed.at(-1), false);
    gpu.emit('state', { onScreen: true });
    assert.equal(confirmed.at(-1), true);
    const initial = last;
    const turn = (knob, tilt = 0) => ({ knob, press: 0, tilt });
    session.controller(turn(100));
    session.controller(turn(101));
    await new Promise((resolve) => setTimeout(resolve, 55));
    assert.notDeepEqual(last, initial);
    gpu.emit('state', { onScreen: false });
    assert.equal(confirmed.at(-1), false);
    gpu.emit('state', { onScreen: true });
    assert.equal(confirmed.at(-1), true);
    const beforeExit = last;
    session.show(false);
    assert.equal(confirmed.at(-1), false);
    session.controller(turn(102));
    await new Promise((resolve) => setTimeout(resolve, 55));
    assert.equal(last, beforeExit);
});

test('wheel skip notifications are edge-triggered and independent of the rotary position', () => {
    const events = [], receive = steeringInput(consume((event) => events.push(event)));
    const button = (value) => ({ operationPushButtonAudioAutomaticTuningSteeringWheel: value });
    receive(button(2), true);
    receive(button(2));
    receive(button(0));
    receive(button('SUCHLAUF_ABWAERTS_MENUE_SKIP_LINKS'));
    receive(button(1)); receive(button(3)); receive(button(1));
    receive(button('KEINE_AKTION'));
    receive(button('SUCHLAUF_AUFWAERTS_MENUE_SKIP_RECHTS'));
    assert.deepEqual(events, [{ skip: -1 }, { skip: 1 }]);
});

test('physical Back is mapped independently of the rotary and fires once for short plus long press', () => {
    const events = [];
    const receive = backInput(consume(event => events.push(event)));
    receive({ frontOperationButton7: 1 }, true);
    receive({ frontOperationButton7: 2 });
    receive({ frontOperationButton7: 0, frontOperationButton8: 1 });
    receive({ frontOperationButton7: 'TASTE_KURZ_GEDRUECKT' });
    receive({ frontOperationButton7: 7 });
    receive({ frontOperationButton7: 'TASTE_LANG_GEDRUECKT' });
    receive({ frontOperationButton7: 'KEINE_BETAETIGUNG' });
    receive({ frontOperationButton7: 2 });
    assert.deepEqual(events, [{ back: true }, { back: true }]);
});

test('the OAP subscribes to both FrontCCU inputs and releases both subscriptions', async () => {
    const steps = [];
    const attribute = (name, sample) => ({
        subscribe() { steps.push('subscribe ' + name); return name; },
        getValue() { return sample; },
        unsubscribe(token) { steps.push('unsubscribe ' + token); }
    });
    const controller = observe({ buildTypedProxy() {
        return { init() {}, waitUntilAvailable() {}, shutdown() { steps.push('shutdown'); },
            statusRotaryEncoderState: attribute('rotary', { frontRotaryEncoderOperation: 0 }),
            statusPushButtonsState: attribute('buttons', { frontOperationButton7: 0 }) };
    } });
    await new Promise(setImmediate);
    await controller.close();
    assert.deepEqual(steps, ['subscribe rotary', 'subscribe buttons', 'unsubscribe rotary', 'unsubscribe buttons', 'shutdown']);
});

test('Back crosses the FrontCCU transport and returns from the TDT player to the list', async (t) => {
    t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: 1000 });
    const gpu = new EventEmitter();
    let labels;
    const text = Recorder.prototype.text;
    t.mock.method(Recorder.prototype, 'text', function (label, ...args) {
        if (labels) labels.add(label);
        return text.call(this, label, ...args);
    });
    Object.assign(gpu, { place() {}, claim() {}, show() {}, close() {}, frame() {} });
    const session = createSession(gpu, { area: () => ({ scale: 1 }), useOap: true, fixture: { news: [] } });
    t.after(() => session.close());
    gpu.emit('ready', {}, { touch: true });
    session.show(true);
    gpu.emit('state', { onScreen: true });
    session.controller({ knob: 16, press: 0, tilt: 0 });
    session.controller({ knob: 20, press: 0, tilt: 0 });
    t.mock.timers.tick(300);
    session.controller({ knob: 20, press: 1, tilt: 0 });
    session.controller({ knob: 20, press: 0, tilt: 0 });
    labels = new Set();
    t.mock.timers.tick(40);
    assert.ok(labels.has('Reproductor no disponible en este equipo'), 'starts in the TV player');
    assert.ok(!labels.has('TDTWORLD') && !labels.has('Canales'));
    assert.ok(!labels.has('Volver'));
    gpu.emit('touch', 'down', preconditioningButton.x + 10, preconditioningButton.y + 10);
    gpu.emit('touch', 'up', preconditioningButton.x + 10, preconditioningButton.y + 10);
    labels = new Set();
    t.mock.timers.tick(40);
    assert.ok([...labels].some(label => label.includes('Esperando el estado')));
    session.controller({ knob: 20, press: 0, tilt: 10 });
    const receive = backInput(consume(session.controller));
    receive({ frontOperationButton7: 1 });
    labels = new Set();
    t.mock.timers.tick(40);
    assert.ok(labels.has('Configuración'), 'returns to the channel browser');
    assert.ok(!labels.has('Canales'));
});

test('the playing source survives card swipes and yields only when the other source starts', async (t) => {
    const { createAudioPolicy } = require('../../native/javi-carlab/audio-policy');
    const { playerLayout } = require('../../native/javi-carlab/radio-ui');
    t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: 1000 });
    const gpu = new EventEmitter();
    Object.assign(gpu, { place() {}, claim() {}, show() {}, close() {}, frame() {} });
    let radioStarts = 0, radioStops = 0, radioRunning = false, tvStarts = 0, tvStops = 0, tvRunning = false;
    let pictureDraws = 0;
    const source = { id: 21 };
    const video = Recorder.prototype.video;
    t.mock.method(Recorder.prototype, 'video', function (id, ...args) {
        if (id === source.id) pictureDraws++;
        return video.call(this, id, ...args);
    });
    const audioPolicy = createAudioPolicy(() => {});
    const fixture = { news: [], tdtChannels: [{ id: 'tv', name: 'TV de prueba', sources: ['https://tv.invalid/live'] }] };
    const session = createSession(gpu, { area: () => ({ scale: 1 }), fixture, audioPolicy,
        autoStartRadio: true,
        radioCatalog: () => [{ id: 'one', name: 'Radio de prueba', groups: [] }],
        radioPlayer: {
            play(station, change) { radioStarts++; radioRunning = true; change('playing'); },
            stop() { if (radioRunning) radioStops++; radioRunning = false; }
        },
        tdtPlayer: {
            ready() {},
            start(sources, change) { tvStarts++; tvRunning = true; change('playing'); },
            stop() { if (tvRunning) tvStops++; tvRunning = false; },
            frame: () => tvRunning ? source : undefined
        }
    });
    t.after(() => session.close());
    gpu.emit('ready', {}, { touch: true });
    session.show(true);
    gpu.emit('state', { onScreen: true });
    await new Promise(resolve => setImmediate(resolve));
    const tick = () => t.mock.timers.tick(400);
    const swipe = direction => {
        const first = viewport.x + (direction > 0 ? 640 : 200);
        const last = viewport.x + (direction > 0 ? 200 : 640);
        gpu.emit('touch', 'down', first, 220);
        gpu.emit('touch', 'move', last, 220);
        gpu.emit('touch', 'up', last, 220);
        tick();
    };
    tick();
    assert.equal(radioStarts, 1);
    swipe(1);
    swipe(1);
    swipe(1);
    assert.equal(audioPolicy.snapshot().programme, 'radio');
    assert.equal(radioStops, 0, 'browsing TDT keeps radio');

    session.controller({ knob: 20, press: 0, tilt: 0 });
    session.controller({ knob: 20, press: 1, tilt: 0 });
    session.controller({ knob: 20, press: 0, tilt: 0 });
    await new Promise(resolve => setImmediate(resolve));
    tick();
    assert.equal(audioPolicy.snapshot().programme, 'tv');
    assert.equal(tvStarts, 1);
    assert.equal(radioStops, 1);

    swipe(-1);
    assert.equal(audioPolicy.snapshot().programme, 'tv');
    assert.equal(tvStops, 0, 'leaving the TV card keeps its player');
    const framesInNews = pictureDraws;
    swipe(1);
    assert(pictureDraws > framesInNews, 'returning draws the same video source');
    assert.equal(tvStarts, 1, 'there is no retune on return');

    swipe(-1);
    swipe(-1);
    const logo = playerLayout(cards[1].w, viewport.h).logo;
    const x = viewport.x + logo.x + logo.w / 2, y = viewport.y + logo.y + logo.h / 2;
    gpu.emit('touch', 'down', x, y);
    gpu.emit('touch', 'up', x, y);
    tick();
    assert.equal(audioPolicy.snapshot().programme, 'radio');
    assert.equal(radioStarts, 2);
    assert.equal(tvStops, 1);
    session.show(false);
    assert.equal(radioStops, 2, 'leaving the launcher releases audio');
});

test('the trip chart retains narrow peaks while bounding the drawing commands for 6000 points', () => {
    const heights = Array(6000).fill(600);
    heights[119] = 500;
    heights[120] = 1100;
    const cv = new Recorder(width, height);
    let points;
    cv.fillUnder = (value) => { points = value; };
    drawHome(cv, { selected: 0 }, 0, { altitudeHistory: { values: heights }, energy: [] }, () => null, 0);
    assert(points.length <= cards[0].w - 74);
    assert(points[0][0] < points.at(-1)[0]);
    const trough = points.indexOf(points.reduce((a, b) => a[1] > b[1] ? a : b));
    const crest = points.indexOf(points.reduce((a, b) => a[1] < b[1] ? a : b));
    assert.equal(crest, trough + 1);
    assert(points[trough][1] - points[crest][1] > 60);
});

test('the elevation fill interpolates vertex opacity from the trace to the transparent baseline', () => {
    const cv = new Recorder(40, 40);
    cv.fillUnder([[1, 5], [38, 5]], 35, [85, 217, 255, 153], 5);
    const canvas = new Canvas(40, 40);
    play(cv.words(), canvas);
    const alpha = (x, y) => canvas.d[(y * canvas.w + x) * 4 + 3];
    assert.ok(alpha(10, 7) > alpha(10, 20));
    assert.ok(alpha(10, 20) > alpha(10, 32));
    assert.equal(alpha(10, 36), 0);
});

test('the cockpit starts without a centre display and refreshes weather, power and consumption after exit', async (t) => {
    t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: 1000 });
    const gpu = new EventEmitter();
    let centralFrames = 0, closed = 0;
    const updates = [];
    Object.assign(gpu, { place() {}, claim() {}, show() {}, close() {}, frame() { centralFrames++; } });
    const session = createSession(gpu, { area: () => ({ scale: 1 }),
        async get(url) {
            if (url.includes('www.ign.es')) return locality('Madrid');
            if (!url.includes('open-meteo')) return Buffer.from('<rss><channel><item><title>Prueba</title><link>https://example.com/item</link></item></channel></rss>');
            const temperature = new URL(url).searchParams.get('latitude') === '40.45' ? 21 : 19;
            return forecast(temperature);
        },
        loadCockpit: async () => ({
            visible: () => true, status: () => 'Widget visible',
            update(readings, now, weather) { updates.push({ ...readings, weather }); }, close() { closed++; }
        }) });
    t.after(() => session.close());
    function samples(distance, minute, latitude, kw) {
        return [{ signal: 'bcDataAll', status: 'sample', fields: {
            'bcUnits.tachoDigital': 1, 'trip.counterDistance': distance,
            'trip.dateTimeTrip.day': 0, 'trip.dateTimeTrip.hour': 0, 'trip.dateTimeTrip.minute': minute, 'trip.dateTimeTrip.second': 0,
            'bcUnits.averageConsumptionElectric': 1, 'trip.consumptionElectricAverageDigit': 65535 + minute * 40
        } }, { signal: 'batteryPowerHv', status: 'sample', fields: { kw } },
        { signal: 'rawPositionData', status: 'sample', fields: {
            'position.coordinatesValid': true, 'position.latitude': latitude, 'position.longitude': -3.7
        } }];
    }
    session.telemetry(samples(25, 4, 40.4, 20));
    await Promise.resolve();
    await new Promise(setImmediate);
    t.mock.timers.tick(1000);
    assert.equal(updates.at(-1)?.trip.duration, 240, 'the first readings reach the widget at startup');
    assert.equal(updates.at(-1)?.weather.temp, 19);
    assert.equal(centralFrames, 0);
    gpu.emit('ready', {}, { touch: true });
    session.show(true);
    gpu.emit('state', { onScreen: false });
    session.show(false);
    const before = centralFrames;
    session.telemetry(samples(39, 6, 40.45, -4));
    t.mock.timers.tick(60000);
    await new Promise(setImmediate);
    t.mock.timers.tick(1000);
    assert.equal(updates.at(-1)?.trip.duration, 360);
    assert.equal(updates.at(-1)?.trip.distance, 3.9);
    assert.equal(updates.at(-1)?.trip.average, 24);
    assert.equal(updates.at(-1)?.power, -4);
    assert.equal(updates.at(-1)?.weather.temp, 21);
    assert.equal(centralFrames, before);
    session.telemetry([{ signal: 'batteryPowerHv', status: 'error' }]);
    t.mock.timers.tick(32000);
    assert.equal(updates.at(-1)?.power, -4, 'temporary errors retain the last valid power');
    assert.equal(updates.at(-1)?.trip.average, 24, 'missing trip data retains the last valid consumption');
    assert.equal(updates.at(-1)?.location, undefined, 'an old GPS fix is never reused');
    session.telemetry(null);
    t.mock.timers.tick(1000);
    assert.equal(updates.at(-1)?.power, -4, 'reconnecting the telemetry socket preserves the display');
    session.telemetry(samples(0, 0, 40.45, 0));
    t.mock.timers.tick(1000);
    assert.equal(updates.at(-1)?.power, 0, 'real zero replaces the last value');
    assert.equal(updates.at(-1)?.trip.average, 0);
    assert.equal(closed, 0);
    await session.close();
    assert.equal(closed, 1);
});

test('cockpit focus survives a phone interruption and ends on an actual departure', async (t) => {
    t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: 1000 });
    const gpu = new EventEmitter();
    Object.assign(gpu, { place() {}, claim() {}, show() {}, close() {}, frame() {} });
    const calls = [];
    const session = createSession(gpu, {
        area: () => ({ scale: 1 }),
        get: async () => Buffer.from(''),
        loadCockpit: async () => ({
            visible: () => false, status: () => '', update() {}, close() {},
            requestFocus() {
                calls.push('focus');
                return 'sent';
            },
            renewFocus() { calls.push('renew'); return true; },
            cancelFocus() { calls.push('cancel'); }
        })
    });
    t.after(() => session.close());
    await new Promise(setImmediate);
    gpu.emit('ready', {}, { touch: true });
    gpu.emit('state', { onScreen: true });
    assert.deepEqual(calls, []);
    session.show(true, true);
    t.mock.timers.tick(1000);
    assert.deepEqual(calls, []);
    gpu.emit('state', { onScreen: true });
    gpu.emit('state', { onScreen: true });
    assert.deepEqual(calls, ['focus']);
    t.mock.timers.tick(500);
    assert.deepEqual(calls, ['focus', 'renew'], 'the lease renews between cartography ticks');
    gpu.emit('state', { onScreen: false });
    session.show(false, false, true);
    t.mock.timers.tick(500);
    assert.deepEqual(calls, ['focus', 'renew', 'renew']);
    session.show(true, false);
    gpu.emit('state', { onScreen: true });
    t.mock.timers.tick(500);
    assert.deepEqual(calls, ['focus', 'renew', 'renew', 'renew']);

    session.show(false);
    t.mock.timers.tick(10000);
    assert.deepEqual(calls, ['focus', 'renew', 'renew', 'renew', 'cancel']);
});

test('a parked or late cockpit recovers while BMWLauncher is visible and yields when covered', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: 1000 });
    const gpu = new EventEmitter();
    Object.assign(gpu, { place() {}, claim() {}, show() {}, close() {}, frame() {} });
    let parked = false, focusLost = false;
    const requests = [];
    const session = createSession(gpu, {
        area: () => ({ scale: 1 }), fixture: { news: [] },
        loadCockpit: async () => ({
            visible: () => !parked, status: () => '', update() {}, close() {}, cancelFocus() {},
            requestFocus() {
                if (!parked) return 'waiting';
                requests.push(Date.now());
                return 'sent';
            },
            renewFocus() { return !focusLost; }
        })
    });
    t.after(() => session.close());
    await new Promise(setImmediate);
    gpu.emit('ready', {}, { touch: true }); session.show(true, true);
    gpu.emit('state', { onScreen: true });
    t.mock.timers.tick(8000);
    parked = true;
    t.mock.timers.tick(1000);
    assert.deepEqual(requests, [10000], 'a late renderer still gets a request');
    focusLost = true;
    t.mock.timers.tick(3000);
    assert.deepEqual(requests, [10000], 'recovery does not flood the renderer');
    t.mock.timers.tick(1000);
    assert.deepEqual(requests, [10000, 14000]);
    gpu.emit('state', { onScreen: false });
    t.mock.timers.tick(6000);
    assert.deepEqual(requests, [10000, 14000]);
    gpu.emit('state', { onScreen: true });
    assert.deepEqual(requests, [10000, 14000, 20000]);
});

test('a shown widget is requested again immediately on both HUD transitions while BMWLauncher stays visible', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: 1000 });
    const { createCockpit } = require('../../native/javi-carlab/cockpit');
    const gpu = new EventEmitter();
    Object.assign(gpu, { place() {}, claim() {}, show() {}, close() {}, frame() {} });
    const requests = [];
    const renewals = [];
    let client;
    class Renderer extends EventEmitter {
        connect() {
            client = this;
            Object.assign(this, { ready: true, backend: 'id8', targets: 'widget:2240x896', widgetFocusLease: true });
            this.emit('ready');
        }
        image() { return 7; }
        pixels() {}
        focusWidget() { requests.push(Date.now()); return true; }
        renewWidgetFocus() { renewals.push(Date.now()); return true; }
        cancelWidgetFocus() {}
        close() {}
    }
    const session = createSession(gpu, {
        area: () => ({ scale: 1 }), fixture: { news: [] },
        loadCockpit: async onParked => createCockpit(Renderer, undefined, { warn() {} }, { onParked })
    });
    t.after(() => session.close());
    await new Promise(setImmediate);
    client.emit('target', 'widget', 'parked');
    assert.deepEqual(requests, [], 'an initial offer leaves the native view selected');
    gpu.emit('ready', {}, { touch: true });
    session.show(true, true);
    gpu.emit('state', { onScreen: true });
    assert.deepEqual(requests, [1000]);

    function showWidget() {
        client.emit('target', 'widget', 'shown');
        client.emit('layer', 7, 'shown');
    }
    function parkWidget() {
        client.emit('layer', 7, 'waiting');
        client.emit('target', 'widget', 'parked');
    }
    showWidget();
    t.mock.timers.tick(1500);
    parkWidget();
    assert.deepEqual(requests, [1000, 2500], 'opening the list recovers before the next timer tick');
    const renewalsBefore = renewals.length;
    client.emit('refused', 'renew_widget_focus', 7, 'previous lease ended');
    parkWidget();
    assert.deepEqual(requests, [1000, 2500], 'a repeated parked event cannot repeat the request');

    showWidget();
    t.mock.timers.tick(1500);
    assert(renewals.length > renewalsBefore, 'a refusal for the previous lease preserves the new renewal');
    parkWidget();
    assert.deepEqual(requests, [1000, 2500, 4000], 'closing the list recovers inside the old four second delay');
    showWidget();
    t.mock.timers.tick(100);
    parkWidget();
    assert.deepEqual(requests, [1000, 2500, 4000], 'rapid changes are rate-limited');
    session.show(false);
    t.mock.timers.tick(5000);
    assert.deepEqual(requests, [1000, 2500, 4000], 'departing cancels recovery');
});

test('the automatic cockpit palette follows BMW when the central screen does not draw', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: 1000 });
    const gpu = new EventEmitter(), themes = [];
    let centralFrames = 0;
    Object.assign(gpu, { place() {}, claim() {}, show() {}, close() {}, frame() { centralFrames++; } });
    const session = createSession(gpu, { area: () => ({ scale: 1 }), fixture: { news: [] },
        loadCockpit: async () => ({ visible: () => true, update(readings, now, forecast, marker, night) { themes.push(night); }, close() {} }) });
    t.after(() => session.close());
    await new Promise(setImmediate);
    const update = theme => session.navigation({ version: 1, at: Date.now(), state: 'inactive', theme, route: null,
        destinations: [], segments: [] });
    update('day'); t.mock.timers.tick(1000);
    assert.equal(themes.at(-1), false);
    update('night'); t.mock.timers.tick(1000);
    assert.equal(themes.at(-1), true);
    assert.equal(centralFrames, 0);
});

test('only the observed ringing and connected phone contexts preserve cockpit ownership', () => {
    const { isPhoneOverlay } = require('../../native/javi-carlab/home-context');
    for (const state of [3, 4]) assert(isPhoneOverlay({ state, applet: 33 }));
    for (const context of [null, { state: 1, applet: 33 }, { state: 4, applet: 50 }, { state: 1, applet: 20005 }])
        assert(!isPhoneOverlay(context));
});

test('iDrive parking a visible widget at call start allows one retry and one restoration after the call', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: 1000 });
    const gpu = new EventEmitter();
    Object.assign(gpu, { place() {}, claim() {}, show() {}, close() {}, frame() {} });
    let requests = 0, lost = false, parked = false;
    const session = createSession(gpu, {
        area: () => ({ scale: 1 }), fixture: { news: [] },
        loadCockpit: async () => ({
            visible: () => false, status: () => '', update() {}, close() {}, cancelFocus() {},
            requestFocus() {
                if (lost && !parked) return 'waiting';
                ++requests;
                return 'sent';
            },
            renewFocus: () => !lost
        })
    });
    t.after(() => session.close());
    await new Promise(setImmediate);
    gpu.emit('ready', {}, { touch: true }); session.show(true, true); gpu.emit('state', { onScreen: true });
    assert.equal(requests, 1);
    gpu.emit('state', { onScreen: false }); session.show(false, false, true);
    lost = true;
    t.mock.timers.tick(1000);
    assert.equal(requests, 1);
    parked = true;
    t.mock.timers.tick(1000);
    assert.equal(requests, 2);
    t.mock.timers.tick(4000);
    assert.equal(requests, 2);
    session.show(true, false); gpu.emit('state', { onScreen: true });
    assert.equal(requests, 3);
    t.mock.timers.tick(2000);
    assert.equal(requests, 3);
});

test('the whole content receives touch and the house exits only on a completed hold', (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: 1000 });
    const gpu = new EventEmitter();
    let exits = 0;
    let claimed;
    Object.assign(gpu, { place() {}, claim(rects) { claimed = rects; }, show() {}, close() {}, frame() {} });
    const session = createSession(gpu, { area: () => ({ scale: 1 }), fixture: { news: [] }, onExit: () => ++exits });
    t.after(() => session.close());
    gpu.emit('ready', {}, { touch: true });
    session.show(true); gpu.emit('state', { onScreen: true });
    session.setHome('ready');
    assert.deepEqual(claimed, [{ x: 0, y: 0, w: width, h: height }]);
    const { x, y } = { x: home.x + 12, y: home.y + 12 };
    gpu.emit('touch', 'down', x - 80, y);
    gpu.emit('touch', 'up', x, y);
    gpu.emit('touch', 'down', x, y);
    t.mock.timers.tick(700);
    gpu.emit('touch', 'move', x - 80, y);
    gpu.emit('touch', 'up', x, y);
    assert.equal(exits, 0);
    gpu.emit('touch', 'down', x, y);
    gpu.emit('touch', 'up', x, y);
    assert.equal(exits, 0);
    gpu.emit('touch', 'down', x, y);
    t.mock.timers.tick(700);
    gpu.emit('touch', 'up', x, y);
    assert.equal(exits, 1);
    gpu.emit('closed');
    gpu.emit('touch', 'down', x, y);
    t.mock.timers.tick(700);
    gpu.emit('touch', 'up', x, y);
    assert.equal(exits, 1);
});

test('an outside climate touch can restore a dismissed layer only if iDrive still selects BMWLauncher', (t) => {
    const gpu = new EventEmitter(), visibility = [], capture = [];
    Object.assign(gpu, { place() {}, claim() {}, frame() {}, close() {}, show(on) { visibility.push(on); } });
    const session = createSession(gpu, { area: () => ({ scale: 1 }), fixture: { news: [] },
        onCaptureScreen(confirmed) { capture.push(confirmed); } });
    t.after(() => session.close());
    gpu.emit('ready', {}, { touch: true });
    session.show(true); gpu.emit('state', { onScreen: true });
    const before = visibility.length;
    gpu.emit('closed'); gpu.emit('state', { onScreen: false, front: true });
    assert.equal(capture.at(-1), false);
    assert.equal(visibility.length, before, 'wait for the next iDrive context poll');
    session.show(true); session.show(true);
    assert.deepEqual(visibility.slice(before), [true], 'reissue SHOW once after CLOSED');
    assert.equal(capture.at(-1), false, 'input stays withdrawn until the renderer confirms');
    gpu.emit('state', { onScreen: true });
    assert.equal(capture.at(-1), true);

    gpu.emit('state', { onScreen: false, front: false }); session.show(true);
    assert.deepEqual(visibility.slice(before), [true], 'other occlusion is left to the renderer');
    gpu.emit('state', { onScreen: true });
    gpu.emit('closed'); session.show(false); session.show(false);
    assert.deepEqual(visibility.slice(before), [true, false], 'a genuine departure stays hidden');
});

test('outside touches keep the live AA decoder while the same context returns and suspend touch until confirmed', t => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 });
    const gpu = new EventEmitter(), active = [], input = [], capture = [];
    Object.assign(gpu, { place() {}, claim() {}, frame() {}, close() {}, show() {} });
    const aa = {
        ready() {}, frame() {}, status: () => ({ state: 'playing', inputReady: true }),
        setVisible(on) { active.push(on); }, setInputFocus(on) { input.push(on); }, close() {}
    };
    const session = createSession(gpu, { area: () => ({ scale: 1 }), fixture: { news: [] }, aa,
        onCaptureScreen(confirmed, reason) { capture.push([confirmed, reason]); } });
    t.after(() => session.close());
    gpu.emit('ready', {}, { touch: true });
    session.show(true); gpu.emit('state', { onScreen: true });
    assert.deepEqual(active, [true]);
    for (let press = 0; press < 2; press++) {
        const hidden = { mode: 'layer', onScreen: false, front: true };
        if (press === 0) { gpu.emit('closed'); gpu.emit('state', hidden); }
        else { gpu.emit('state', hidden); gpu.emit('closed'); }
        assert.deepEqual(capture.at(-1), [false, press === 0 ? 'outside-touch' : 'renderer-layer-transition']);
        assert.equal(input.at(-1), false);
        session.show(true);
        assert.deepEqual(active, [true], 'redrawing during context confirmation reuses MAIN');
        assert.equal(input.at(-1), false);
        gpu.emit('state', { onScreen: true });
        assert.equal(input.at(-1), true);
    }
    gpu.emit('closed'); session.show(false);
    assert.deepEqual(active, [true, false], 'departing for a different iDrive context releases MAIN');
    session.show(true); gpu.emit('state', { onScreen: true });
    gpu.emit('closed'); gpu.emit('state', { onScreen: false, front: true });
    t.mock.timers.tick(849);
    assert.deepEqual(active, [true, false, true]);
    t.mock.timers.tick(1);
    assert.deepEqual(active, [true, false, true, false], 'a missing confirmation releases MAIN at the deadline');
    assert.deepEqual(capture.at(-1), [false, 'outside-touch-timeout']);
});

test('native cover preserves a short AA projection and waits for Hmi8 before re-enabling input', t => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 });
    const gpu = new EventEmitter(), active = [], input = [], capture = [];
    Object.assign(gpu, { place() {}, claim() {}, frame() {}, close() {}, show() {} });
    const aa = {
        ready() {}, frame() {}, status: () => ({ state: 'playing', inputReady: true }),
        setVisible(on) { active.push(on); }, setInputFocus(on) { input.push(on); }, close() {}
    };
    const session = createSession(gpu, { area: () => ({ scale: 1 }), fixture: { news: [] }, aa,
        onCaptureScreen(confirmed, reason) { capture.push([confirmed, reason]); } });
    t.after(() => session.close());
    gpu.emit('ready', {}, { touch: true });
    session.show(true);
    gpu.emit('state', { onScreen: true, covered: false });
    gpu.emit('state', { mode: 'layer', onScreen: false, front: false });
    gpu.emit('state', { onScreen: false, covered: true });
    assert.deepEqual(capture.at(-1), [false, 'renderer-covered']);
    assert.equal(input.at(-1), false);
    t.mock.timers.tick(1000);
    gpu.emit('state', { onScreen: false, covered: false });
    assert.deepEqual(capture.at(-1), [false, 'renderer-uncovered']);
    assert.equal(input.at(-1), false, 'a compositor event alone cannot regain control');
    assert.deepEqual(active, [true], 'camera does not restart the decoder during a short cover');
    session.show(true);
    assert.deepEqual(active, [true], 'a new frame can be sent while the renderer is still returning');
    gpu.emit('state', { onScreen: true, covered: false });
    assert.equal(input.at(-1), true);
    assert.deepEqual(capture.at(-1), [true, undefined]);

    gpu.emit('state', { onScreen: false, covered: true });
    t.mock.timers.tick(8000);
    assert.deepEqual(active, [true, false]);
    assert.deepEqual(capture.at(-1), [false, 'renderer-cover-timeout']);
    gpu.emit('state', { onScreen: true, covered: false });
    session.show(false);
    assert.deepEqual(active, [true, false], 'another confirmed page must not restart AA');
});

test('a brief camera cover keeps the active cockpit lease and an actual departure cancels it', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now: 1000 });
    const gpu = new EventEmitter(), calls = [];
    Object.assign(gpu, { place() {}, claim() {}, frame() {}, close() {}, show() {} });
    const session = createSession(gpu, { area: () => ({ scale: 1 }), fixture: { news: [] },
        loadCockpit: async () => ({
            visible: () => true, status: () => '', update() {}, close() {},
            requestFocus() { calls.push('focus'); return 'sent'; },
            renewFocus() { calls.push('renew'); return true; },
            cancelFocus() { calls.push('cancel'); }
        }) });
    t.after(() => session.close());
    await new Promise(setImmediate);
    gpu.emit('ready', {}, { touch: true });
    session.show(true, true);
    gpu.emit('state', { onScreen: true, covered: false });
    gpu.emit('state', { onScreen: false, covered: true });
    t.mock.timers.tick(500);
    assert.deepEqual(calls, ['focus', 'renew']);
    gpu.emit('state', { onScreen: true, covered: false });
    session.show(false);
    assert.deepEqual(calls, ['focus', 'renew', 'cancel']);
});

test('iDrive context commands use only validated state and applet IDs', () => {
    const previous = parseContext('ok 420 15 -1 -1 -1');
    assert.equal(openContext(previous), 'open 420 15');
    assert.equal(isLauncher(previous, 333), false);
    assert.equal(isLauncher(parseContext('ok 420 3333 0 0 0'), 333), true);
    for (const reply of ['error', 'ok 420 -1 0 0 0', 'ok 420 15 0 0 0\nopen 1 2']) assert.equal(parseContext(reply), null);
});

test('the controller lease is renewed and removed on release', (t) => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'bmwlauncher-lease-'));
    const file = path.join(base, 'frontccu.lease');
    t.after(() => { if (fs.existsSync(file)) fs.unlinkSync(file); fs.rmdirSync(base); });
    fs.writeFileSync(file, 'old');
    const update = createLease(file, (err) => assert.fail(err.message));
    assert.equal(fs.existsSync(file), false);
    update(true);
    fs.utimesSync(file, new Date(0), new Date(0));
    update(true);
    assert.ok(fs.statSync(file).mtimeMs > 0);
    update(true, 'aa');
    assert.equal(fs.readFileSync(file, 'utf8'), 'aa');
    assert.equal(fs.statSync(file).size, 2);
    update(true, 'all');
    assert.equal(fs.statSync(file).size, 0);
    update(false);
    assert.equal(fs.existsSync(file), false);
});

test('the ID8 app can restore only its declared internet access after a queued update', (t) => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'bmwlauncher-uplink-'));
    t.after(() => {
        assert.equal(path.dirname(base), path.resolve(os.tmpdir()));
        assert.match(path.basename(base), /^bmwlauncher-uplink-/);
        fs.rmSync(base, { recursive: true });
    });
    const oap = path.join(base, 'oap');
    const uplink = path.join(base, 'uplink');
    const id = 'javi_carlauncher';
    const registry = path.join(oap, 'oap_12201/security');
    const packageDir = path.join(oap, 'oap_13330/source');
    const packageFile = path.join(packageDir, 'package.json');
    const marker = path.join(uplink, 'apps.d', id);
    fs.mkdirSync(registry, { recursive: true });
    fs.mkdirSync(packageDir, { recursive: true });
    fs.mkdirSync(uplink);
    fs.writeFileSync(path.join(registry, 'uids.txt'), '0=javi_carlauncher\n13331=javi_carlauncher2\n13330 = javi_carlauncher\r\n');
    const uid = appUid(oap, id);
    assert.equal(uid, 13330);
    fs.writeFileSync(packageFile, JSON.stringify({ name: id, mguInternet: false }));
    assert.equal(authorizeApp({ oap, uplink, id, uid }), false);
    assert.equal(fs.existsSync(marker), false);
    fs.writeFileSync(packageFile, JSON.stringify({ name: id, mguInternet: true }));
    assert.equal(authorizeApp({ oap, uplink, id, uid }), true);
    assert.equal(authorizeApp({ oap, uplink, id, uid }), true);
    assert.equal(fs.readFileSync(marker, 'utf8'), id + '\n');
});

test('news retains a network error code when all sources fail', async () => {
    const error = Object.assign(new Error('connection denied'), { code: 'UPLINK_APP' });
    await assert.rejects(loadNews(async () => { throw error; }), { code: 'UPLINK_APP' });
    assert.equal(networkDetail('UPLINK_APP'), 'Acceso a internet de BMWLauncher pendiente');
    assert.equal(networkDetail('ENOTFOUND'), 'Fallo de DNS');
    assert.equal(networkDetail('CERT_HAS_EXPIRED'), 'Fallo al verificar la conexión segura');
});
