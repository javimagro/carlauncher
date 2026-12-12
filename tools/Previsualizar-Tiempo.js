'use strict';
// Synthetic forecasts: no network and no car access. Uses the production card.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { Recorder, play } = require('../emulator/split/software-renderer');
const { Canvas } = require('../native/javi-carlab/vendor/kit_canvas');
const { drawHome } = require('../native/javi-carlab/drivehub-view');
const { loadArtwork, parseWeather } = require('../native/javi-carlab/drivehub-data');
const { createDriveHub, cards, viewport, weatherForecastTab, weatherForecast, width, height } = require('../native/javi-carlab/drivehub-state');
const out = path.resolve(height === 572 ? 'dist/weather-scroll-preview-tall' : 'dist/weather-scroll-preview'); fs.mkdirSync(out, { recursive: true });
const days = Array.from({ length: 7 }, (_, i) => '2026-11-' + (13 + i));
const hours = days.flatMap(day => Array.from({ length: 24 }, (_, i) => day + 'T' + String(i).padStart(2, '0') + ':00'));
const forecast = parseWeather({ current: { time: hours[13], temperature_2m: 18, apparent_temperature: 17, weather_code: 2, is_day: 1,
    precipitation: .2, wind_speed_10m: 12, wind_direction_10m: 225 },
    hourly: { time: hours, temperature_2m: hours.map((_, i) => [17, 18, 18, 18][i % 4]),
        weather_code: hours.map((_, i) => [3, 0, 3, 63][i % 4]), is_day: hours.map((_, i) => Number(i % 24 >= 8 && i % 24 <= 17)),
        precipitation: hours.map((_, i) => i % 24 > 14 && i % 24 < 20 ? .8 : .1),
        precipitation_probability: hours.map((_, i) => [10, 5, 60, 90][i % 4]) },
    daily: { time: days, weather_code: [2, 63, 0, 71, 2, 95, 45], temperature_2m_max: [21, 17, 19, 10, 14, 14, 13],
        temperature_2m_min: [12, 9, 8, 1, 4, 9, 5], sunrise: days.map(day => day + 'T07:58'),
        sunset: days.map(day => day + 'T17:59'), precipitation_sum: [4.7, 7.1, 0, 1.5, 0, 4.7, 0] }
}, 'Pedrezuela');
const night = { ...forecast, kind: 'night', cockpitIcon: 'partly_cloudy_night',
    hours: forecast.hours.map((hour, i) => ({ ...hour, time: (20 + i) + ':00',
        icon: ['clear_night', 'partly_cloudy_night', 'rain'][i] })) };
const extremes = { ...forecast, name: 'San Sebastián de los Reyes', temp: -7, feels: -12, high: 6, low: -10,
    wind: 138, direction: 359, probability: 100, rain: 31.7, cockpitIcon: 'snow', kind: 'snow' };
const art = loadArtwork(); let reference, now = 0;
const panel = createDriveHub(() => {}, () => now);
panel.selectCard(2); now = 1000;
function capture(status, name = status, state = panel.state) {
    const weather = name === 'extremos' ? extremes : status === 'night' ? night : forecast;
    const data = { weatherStatus: status, weather: ['location', 'loading'].includes(status) ? undefined : weather,
        telemetry: [], diagnostics: true, home: 'ready', energy: [] };
    const cv = new Recorder(width, height), surface = new Canvas(width, height);
    drawHome(cv, state, panel.position(), data, art, now);
    play(cv.words(), surface);
    if (!reference) reference = new Uint8Array(surface.d);
    else for (let y = 0; y < height; y++) assert.deepEqual(surface.d.subarray(y * width * 4, (y * width + 1050) * 4), reference.subarray(y * width * 4, (y * width + 1050) * 4));
    fs.writeFileSync(path.join(out, name + '.png'), surface.png(6));
    return surface.d;
}

const initial = capture('ready', 'horas');
for (const status of ['location', 'loading', 'night', 'offline', 'rain']) {
    capture(status, status, { ...panel.state, weatherPage: status === 'rain' ? 'rain' : 'summary' });
}

capture('stale', 'extremos');

const left = viewport.x + cards[2].x - panel.position();
const x = left + weatherForecastTab.x + weatherForecastTab.w / 2;
const y = viewport.y + weatherForecastTab.y + weatherForecastTab.h / 2;
function tapForecast() {
    panel.touch('down', x, y);
    panel.touch('up', x, y);
}
function verifyOutsideRow(pixels) {
    const top = (viewport.y + weatherForecast.y) * width * 4;
    const bottom = top + weatherForecast.h * width * 4;
    assert.deepEqual(pixels.subarray(0, top), initial.subarray(0, top));
    assert.deepEqual(pixels.subarray(bottom), initial.subarray(bottom));
}
tapForecast();
now += 60;
verifyOutsideRow(capture('ready', 'deslizamiento'));
now += 300;
const daily = capture('ready', 'dias');
assert.notDeepEqual(daily, initial);
verifyOutsideRow(daily);
tapForecast();
now += 300;
assert.deepEqual(capture('ready', 'horas-restauradas'), initial);
capture('ready', 'foco-mando', { ...panel.state, weatherForecastFocused: true });
console.log('Capturas de Tiempo con horas, deslizamiento, días y regreso. Se verifican el mapa, el resumen y las horas solares.');
