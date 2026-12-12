'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { createWeather, refreshMs, weatherPlace } = require('../../native/javi-carlab/weather-location');
const { createData, parseWeather, weatherUrl } = require('../../native/javi-carlab/drivehub-data');
const settle = async () => { for (let i = 0; i < 8; i++) await new Promise(setImmediate); };
const point = { latitude: 40.4168, longitude: -3.7038 };
const moved = { latitude: 40.4368, longitude: -3.7038 };
const { forecast, unit, localities, locality } = require('./weather-fixture');
function setup(get, cache, getLocality = () => locality('Madrid')) {
    let now = 1000000;
    const requests = [], localityRequests = [], changes = [], stores = [];
    const weather = createWeather({ url: weatherUrl, parse: parseWeather, cache, now: () => now,
        get: (url, limit) => {
            const address = new URL(url);
            if (address.hostname === 'www.ign.es') {
                localityRequests.push({ address, limit }); return getLocality();
            }
            requests.push(address); return get ? get() : forecast();
        }, store: (v) => stores.push(v)
    }, (value, status) => changes.push({ value, status }));
    return { weather, requests, localityRequests, changes, stores, advance: (ms) => { now += ms; },
        update: (location = point, visible = true) => weather.update(location, now, visible), snapshot: () => weather.snapshot(now), now: () => now };
}
test('weather waits for valid car GPS and uses that location, never a default city', async () => {
    const f = setup(); f.update(null); f.update({ latitude: 91, longitude: 0 }); await settle(); assert.equal(f.requests.length, 0);
    f.update(); await settle(); assert.equal(f.requests.length, 1);
    assert.equal(f.requests[0].searchParams.get('latitude'), '40.417'); assert.equal(f.snapshot().name, 'Madrid');
    const query = f.localityRequests[0].address.searchParams;
    assert.equal(query.get('REQUEST'), 'GetFeatureInfo');
    assert.equal(query.get('BBOX'), '-3.703900,40.416700,-3.703700,40.416900');
    assert.equal(query.get('propertyName'), 'nationallevel,nameunit');
    assert.equal(f.localityRequests[0].limit, 16 * 1024);
    f.update(null); assert.equal(f.snapshot().name, 'Madrid');
    assert.equal(weatherPlace(f.snapshot()), 'Madrid');
    f.advance(refreshMs * 20); f.update(null); assert.equal(f.snapshot().temp, 20);
    assert.equal(f.changes.at(-1).status, 'stale'); f.weather.close();
});
test('weather refreshes every ten minutes and after one kilometre, with a minute cadence', async () => {
    const f = setup(); f.update(); await settle();
    f.advance(60000); f.update({ latitude: point.latitude + .001, longitude: point.longitude }); await settle(); assert.equal(f.requests.length, 1);
    f.advance(refreshMs - 60000); f.update(); await settle(); assert.equal(f.requests.length, 2);
    assert.equal(f.localityRequests.length, 1, 'a stationary refresh reuses the known municipality');
    f.advance(60000); f.update(moved); assert.equal(f.snapshot().temp, 20); await settle();
    assert.equal(f.requests.length, 3); assert.equal(f.requests[2].searchParams.get('latitude'), '40.437'); f.weather.close();
});
test('a move replaces the old named forecast once, after both new responses arrive', async () => {
    let response, name, movedRequest = false;
    const f = setup(() => movedRequest ? new Promise(resolve => { response = resolve; }) : forecast(20), null,
        () => movedRequest ? new Promise(resolve => { name = resolve; }) : locality('Madrid'));
    f.update(); await settle();
    const previous = f.snapshot();
    movedRequest = true;
    f.advance(60000); f.update(moved); await settle();
    assert.equal(f.snapshot(), previous);
    assert.equal(weatherPlace(f.snapshot()), 'Madrid');
    const count = f.changes.length;
    response(forecast(22)); await settle();
    assert.equal(f.snapshot(), previous);
    assert.equal(f.changes.length, count);
    name(locality('Alcobendas')); await settle();
    assert.equal(f.snapshot().temp, 22);
    assert.equal(f.snapshot().name, 'Alcobendas');
    assert.equal(f.changes.length, count + 1);
    f.weather.close();
});
test('the point lookup displays only an unambiguous municipality', async () => {
    const municipality = setup(null, null, () => localities(unit('Madrid', '3rdOrder'), unit('Pedrezuela', '4thOrder')));
    municipality.update({ latitude: 40.741, longitude: -3.605 }); await settle();
    assert.equal(municipality.snapshot().name, 'Pedrezuela'); municipality.weather.close();
    const province = setup(null, null, () => localities(unit('Barcelona', '3rdOrder'),
        unit('Tiana', '4thOrder'), unit('Badalona', '4thOrder')));
    province.update(); await settle();
    assert.equal(weatherPlace(province.snapshot()), '');
    assert.equal(province.snapshot().temp, 20); province.weather.close();
    assert.equal(weatherPlace({ name: 'Barcelona', nameKind: 'province' }), '');
    const unavailable = setup(null, null, () => Promise.reject(new Error('OFFLINE')));
    unavailable.update(); await settle();
    assert.equal(unavailable.snapshot(), undefined);
    assert.equal(unavailable.changes.at(-1).status, 'offline'); unavailable.weather.close();
});
test('one pending forecast cannot overwrite a new location or the hidden session', async () => {
    let resolve; const f = setup(() => new Promise((r) => { resolve = r; }));
    f.update(); await settle(); f.advance(60000); f.update(moved); f.update(moved);
    assert.equal(f.requests.length, 1); resolve(forecast(30)); await settle(); assert.equal(f.snapshot(), undefined); assert.equal(f.stores.length, 0);
    f.update(moved); await settle(); assert.equal(f.requests.length, 2);
    f.weather.suspend(); resolve(forecast()); await settle(); assert.equal(f.stores.length, 0);
    f.update(moved); await settle(); assert.equal(f.requests.length, 3); f.weather.close(); resolve(forecast()); await settle(); assert.equal(f.stores.length, 0);
});
test('hiding the forecast cancels both transports before their stale responses can publish', async () => {
    let now = 1000000, published = 0;
    const jobs = [];
    const weather = createWeather({ now: () => now, url: weatherUrl, parse: parseWeather,
        store() { published++; },
        get(url, bytes, timeout, owner) {
            return new Promise((resolve, reject) => {
                const job = { url, cancelled: false, resolve };
                jobs.push(job);
                if (owner) owner.once('cancel', () => { job.cancelled = true; reject(Error('CANCELLED')); });
            });
        }
    }, () => {});
    try {
        weather.update(point, now, true);
        await settle(); assert.equal(jobs.length, 2);
        weather.suspend();
        assert.equal(jobs.filter(job => job.cancelled).length, 2);
        assert.equal(weather.snapshot(now), undefined);
        await settle(); now += 1;
        weather.update(moved, now, true); await settle();
        assert.equal(jobs.length, 4);
        for (const job of jobs.slice(2)) job.resolve(job.url.includes('open-meteo') ? forecast() : locality('Alcobendas'));
        await settle(); assert.equal(published, 1); assert.equal(weather.snapshot(now).name, 'Alcobendas');
    } finally { weather.close(); }
});

test('a failed forecast cancels the concurrent locality lookup before retry', async () => {
    const now = 1000000;
    let failForecast, cancelled = false;
    const weather = createWeather({ url: weatherUrl, parse: parseWeather, now: () => now,
        get(url, limit, lookup, owner) {
            return new Promise((resolve, reject) => {
                if (url.includes('open-meteo')) failForecast = reject;
                else owner.once('cancel', () => { cancelled = true; reject(Error('CANCELLED')); });
            });
        }
    }, (value, status) => { if (status === 'offline') assert.equal(value, undefined); });
    try {
        weather.update(point, now, true); await settle();
        failForecast(Error('OFFLINE')); await settle();
        assert.equal(cancelled, true);
    } finally { weather.close(); }
});

test('cached weather labels its status in the header without overlapping the town', () => {
    const { Recorder } = require('../../native/javi-carlab/vendor/kit_record');
    const { drawHome } = require('../../native/javi-carlab/drivehub-view');
    const { width, height, cards } = require('../../native/javi-carlab/drivehub-state');
    const cv = new Recorder(width, height), labels = [];
    const original = cv.text.bind(cv);
    cv.text = (value, x, y, size, color, options) => {
        labels.push({ value, x, y, size, width: cv.textWidth(value, size, options) });
        return original(value, x, y, size, color, options);
    };
    const weather = parseWeather(JSON.parse(forecast()), 'San Sebastián de los Reyes');
    const draw = (weatherStatus, weather) => {
        labels.length = 0; cv.reset();
        drawHome(cv, { selected: 2, weatherPage: 'summary' }, cards[1].x,
            { weather, weatherStatus, energy: [], diagnostics: true }, () => null, 0);
    };
    draw('stale', { ...weather, previousLocation: true });
    const title = labels.find(label => label.value.startsWith('EL TIEMPO - '));
    const badge = labels.find(label => label.value === 'Sin actualizar');
    assert.ok(title && badge && badge.size >= 14);
    assert.doesNotMatch(title.value, /Anterior|Posterior/i);
    assert.ok(Math.abs(title.y - badge.y) <= 2);
    assert.ok(title.x + title.width < badge.x - badge.width / 2);
    draw('ready', weather);
    assert.ok(!labels.some(label => label.value === 'Sin actualizar'));
    draw('offline');
    assert.ok(labels.some(label => label.value === 'El tiempo no está disponible'));
});

test('weather separates the current readings and centres the forecast above the solar times', () => {
    const { Recorder } = require('../../native/javi-carlab/vendor/kit_record');
    const { drawHome } = require('../../native/javi-carlab/drivehub-view');
    const { width, height, cards } = require('../../native/javi-carlab/drivehub-state');
    const cv = new Recorder(width, height), images = [], labels = [];
    const artwork = { imageId: 1, w: 64, h: 64 };
    const image = cv.image.bind(cv), text = cv.text.bind(cv);
    cv.image = (img, x, y, w, h, ...rest) => {
        if (img === artwork) images.push({ x, y, w, h });
        return image(img, x, y, w, h, ...rest);
    };
    cv.text = (label, x, y, size, ink, opts) => {
        labels.push({ label, x, y, size, align: opts && opts.align });
        return text(label, x, y, size, ink, opts);
    };
    const weather = { ...parseWeather(JSON.parse(forecast()), 'San Sebastián de los Reyes'),
        temp: -7, feels: -12, high: 6, low: -10, wind: 138, direction: 359, rain: 31.7, probability: 100 };
    const draw = daily => {
        labels.length = 0; images.length = 0; cv.reset();
        drawHome(cv, { selected: 2, weatherPage: 'summary', weatherForecastDays: daily }, cards[1].x,
            { weather, weatherStatus: 'stale', energy: [] },
            name => name.startsWith('cockpit-weather:') ? artwork : null, 0);
    };
    draw(false);
    const main = images.find(img => img.w === 104);
    assert(main);
    const feels = labels.find(line => line.label === 'Sensación -12°');
    const extremes = labels.find(line => line.label === 'Máx. 6° · Mín. -10°');
    const temperature = labels.find(line => line.label === '-7°' && line.size === 64);
    const hours = labels.find(line => line.label === 'Próximas horas');
    for (const line of [feels, extremes]) {
        assert.equal(line.align, 'center');
        assert.equal(line.x, main.x + main.w / 2);
        assert(line.y - line.size * .75 > main.y + main.h);
    }
    assert(feels.y < extremes.y);
    assert(hours.y - hours.size - extremes.y >= 18, 'separate current details and forecast heading');
    const wind = labels.find(line => line.label === '138 km/h · 359°');
    const rain = labels.find(line => line.label === '100% · 31,7 mm');
    const halfTemperature = cv.textWidth(temperature.label, temperature.size) / 2;
    assert.equal(temperature.align, 'center');
    assert(temperature.x - halfTemperature > main.x + main.w + 12);
    assert.equal(wind.x, rain.x);
    assert(rain.x > temperature.x + halfTemperature + 12);
    const artworkTop = main.y + Math.round(main.h * 0.2);
    const iconBlockCenter = (artworkTop + extremes.y) / 2;
    const rainHeading = labels.find(line => line.label === 'Precipitación');
    const detailsCenter = (rainHeading.y - rainHeading.size * .75 + wind.y) / 2;
    assert(Math.abs(temperature.y - temperature.size * .35 - iconBlockCenter) <= 2);
    assert(Math.abs(detailsCenter - iconBlockCenter) <= 2);
    assert(Math.max(rain.size, wind.size) <= 20);
    assert(wind.y - rain.y <= 52);
    for (const name of ['Precipitación', 'Viento']) {
        const heading = labels.find(line => line.label === name);
        assert.equal(heading.size, 16);
        assert.equal(heading.x, rain.x);
    }

    for (const daily of [false, true]) {
        draw(daily);
        const icons = images.filter(img => img.w === 68);
        assert.equal(icons.length, 3);
        const sunrise = labels.find(line => line.label === 'Salida del sol');
        const heading = labels.find(line => line.label === (daily ? 'Próximos días' : 'Próximas horas'));
        const gapAbove = heading.y - heading.size * .75 - extremes.y;
        for (const icon of icons) {
            const lines = labels.filter(line => line.x === icon.x + icon.w / 2 && line.align === 'center');
            assert.equal(lines.length, 2);
            assert(icon.y - lines[0].y >= 7, 'separate time or day from icon');
            assert(lines[1].y - lines[1].size * .75 > icon.y + icon.h, 'separate icon and values');
            const gapBelow = sunrise.y - sunrise.size * .75 - lines[1].y;
            assert(Math.abs(gapAbove - gapBelow) <= 2, 'centre forecast vertically between readings and solar times');
            assert(cv.textWidth(lines[1].label, lines[1].size) <= icons[1].x - icons[0].x - 16);
        }
    }
});

test('a failed replacement retains the previous forecast without expiry and retries without storms', async () => {
    let fail = false; const f = setup(() => fail ? Promise.reject(new Error('OFFLINE')) : forecast());
    f.update(); await settle(); fail = true; f.advance(refreshMs); f.update(moved); await settle();
    assert.equal(f.changes.at(-1).status, 'offline'); assert.equal(f.snapshot().temp, 20);
    for (let i = 0; i < 30; i++) f.update(moved); await settle(); assert.equal(f.requests.length, 2);
    f.advance(60000); f.update(moved); await settle(); assert.equal(f.requests.length, 3);
    f.advance(refreshMs * 20); f.update(moved); await settle();
    assert.equal(f.snapshot().temp, 20);
    assert.equal(weatherPlace(f.snapshot()), 'Madrid'); f.weather.close();
});
test('persistent forecasts require coordinates and age; old fixed-city caches cannot become current weather', async () => {
    const value = parseWeather(JSON.parse(forecast()), 'Ubicación actual');
    const old = setup(null, { at: 1000000, value }); old.update(); await settle(); assert.equal(old.requests.length, 1); old.weather.close();
    const legacy = setup(null, { at: 999999, location: point, value: Object.assign({}, value, { name: 'Colmenar Viejo' }) });
    legacy.update(); assert.equal(legacy.snapshot().name, ''); assert.equal(legacy.snapshot().temp, 20);
    await settle(); assert.equal(legacy.snapshot().name, 'Madrid'); assert.equal(legacy.requests.length, 1); legacy.weather.close();
    const fresh = setup(null, { at: 999999, location: point, nameSource: 'ign-wms',
        value: Object.assign({}, value, { name: 'Madrid' }) });
    fresh.update(); assert.equal(fresh.snapshot().name, ''); await settle();
    assert.equal(fresh.localityRequests.length, 1); assert.equal(fresh.snapshot().nameKind, 'municipality');
    assert.equal(fresh.requests.length, 0);
    fresh.update(moved); assert.equal(fresh.snapshot().temp, 20); fresh.advance(60000); fresh.update(moved); await settle(); assert.equal(fresh.requests.length, 1); fresh.weather.close();
    const distant = setup(null, { at: 999999, location: point, value });
    distant.update(moved); assert.equal(distant.snapshot().temp, 20); await settle(); distant.weather.close();
});
test('DriveHub and cockpit receive the same forecast and closing prevents further requests', async () => {
    let now = 1000000; const requests = [];
    const data = createData({ now: () => now, get: (url) => { requests.push(url); return Promise.resolve(url.includes('open-meteo') ? forecast() : url.includes('www.ign.es') ? locality('Madrid') : Buffer.from('<rss><channel/></rss>')); } }, () => {});
    data.refresh(now, point); await settle(); assert.equal(data.data.weather, data.weatherSnapshot(now)); assert.equal(data.data.weather.temp, 20);
    data.refresh(now, null); assert.equal(data.data.weather, data.weatherSnapshot(now));
    data.close(); now += refreshMs; data.refresh(now, moved); await settle(); assert.equal(requests.filter((url) => url.includes('open-meteo')).length, 1);
});
test('a visible cockpit keeps the GPS forecast active while the central display is hidden', async t => {
    let now = 1000000;
    const requests = [];
    const data = createData({ now: () => now, get: async url => { requests.push(url); return url.includes('www.ign.es') ? locality('Madrid') : forecast(); } }, () => {});
    t.after(() => data.close());
    data.refresh(now, point, false, true);
    await settle();
    assert.equal(data.weatherSnapshot(now).temp, 20);
    data.suspend(true);
    assert.equal(data.weatherSnapshot(now).temp, 20);
    now += 60000;
    data.refresh(now, moved, false, true);
    await settle();
    assert.equal(requests.filter(url => new URL(url).hostname === 'api.open-meteo.com').length, 2);
    assert.equal(requests.filter(url => new URL(url).hostname === 'www.ign.es').length, 2);
    data.refresh(now, moved, false, false);
    assert.equal(data.weatherSnapshot(now), undefined);
});

test('a fresh city with incomplete weather and fresh weather without a city retain the last complete pair', async (t) => {
    let candidate = forecast(20), municipality = 'Pedrezuela';
    const f = setup(() => candidate, null, () => locality(municipality));
    t.after(() => f.weather.close());
    f.update(); await settle();
    const previous = f.snapshot();
    const partial = JSON.parse(forecast(22));
    partial.daily.weather_code[1] = null;
    candidate = Buffer.from(JSON.stringify(partial));
    municipality = 'Alcobendas';
    f.advance(60000); f.update(moved); await settle();
    assert.equal(f.snapshot(), previous);
    assert.equal(f.stores.length, 1);
    candidate = forecast(22);
    municipality = '';
    f.advance(60000); f.update(moved); await settle();
    assert.equal(f.snapshot(), previous);
    assert.equal(f.stores.length, 1);
    municipality = 'Alcobendas';
    f.advance(60000); f.update(moved); await settle();
    assert.equal(weatherPlace(f.snapshot()), 'Alcobendas');
    assert.equal(f.snapshot().temp, 22);
    assert.equal(f.stores.length, 2);
});

test('the card and cockpit restore the last saved forecast on restart before GPS or internet return', async (t) => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'javi-weather-test-'));
    t.after(() => fs.rm(directory, { recursive: true, force: true }));
    const cacheFile = path.join(directory, 'drivehub.json');
    let now = 1000000, firstShown;
    const visible = new Promise(resolve => { firstShown = resolve; });
    const first = createData({ cacheFile, now: () => now,
        get: async url => url.includes('www.ign.es') ? locality('Pedrezuela') : forecast(20)
    }, () => { if (first.data.weather) firstShown(); });
    await first.ready;
    first.refresh(now, point, false, true);
    await visible;
    await first.close();

    now += 24 * 60 * 60 * 1000;
    let attempts = 0;
    const restarted = createData({ cacheFile, now: () => now, get: async () => { attempts++; throw Error('OFFLINE'); } }, () => {});
    t.after(() => restarted.close());
    restarted.refresh(now, null, false, true);
    await restarted.ready;
    assert.equal(attempts, 0);
    const cached = restarted.data.weather;
    assert.equal(restarted.weatherSnapshot(now), cached);
    assert.equal(weatherPlace(cached), 'Pedrezuela');
    assert.equal(cached.temp, 20);
    assert.equal(cached.days.length, 3);
    assert.equal(restarted.data.weatherStatus, 'stale');
    restarted.refresh(now, moved, false, true); await settle();
    assert.ok(attempts > 0);
    assert.equal(restarted.data.weatherStatus, 'offline');
    assert.equal(restarted.data.weather, cached);
    assert.equal(restarted.weatherSnapshot(now), cached);
});
