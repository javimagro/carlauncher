'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { createData } = require('../../native/javi-carlab/drivehub-data');
const { vehicleReadings } = require('../../native/javi-carlab/vehicle-readings');
const { createLease, captureBlocker } = require('../../native/javi-carlab/controller-lease');
const settle = () => new Promise(resolve => setImmediate(resolve));

test('future GPS, speed and SOC samples cannot feed map, gong, or energy estimates', () => {
    const rows = new Map();
    function add(signal, fields) { rows.set(signal, { status: 'sample', sampledAt: 1100, freshForMs: 1000, fields }); }
    add('rawPositionData', { 'position.coordinatesValid': true, 'position.latitude': 40, 'position.longitude': -3 });
    add('statusCarSpeed2', { speedVehicleCentreOfGravity: 3200 });
    add('statusChargeOfBatteryHybrid', { displayChargingConditionHighVoltageStorage: 100 });
    const future = vehicleReadings(rows, 1000), good = vehicleReadings(rows, 1100);
    assert.equal(future.location, undefined); assert.equal(future.speed, undefined); assert.equal(future.soc, undefined);
    assert.equal(good.speed, 50); assert.equal(good.soc, 50); assert.equal(good.location.latitude, 40);
});

test('receiving an old RawGNSS fix again does not renew its age', () => {
    const fixedAt = Date.UTC(2026, 11, 6, 15, 5, 0);
    const reading = {
        status: 'sample', sampledAt: fixedAt + 14000, freshForMs: 30000, fields: {
            fixType: 'FIX_3D', 'position.latitude': 40, 'position.longitude': -3, 'position.coordinatesValid': true,
            'utcDateTime.date.invalid': false, 'utcDateTime.date.year': 2026, 'utcDateTime.date.month': 12, 'utcDateTime.date.day': 6,
            'utcDateTime.time.invalid': false, 'utcDateTime.time.hour': 15, 'utcDateTime.time.minute': 5, 'utcDateTime.time.seconds': 0
        }
    };
    const records = new Map([['rawPositionData', reading]]);
    let car = vehicleReadings(records, fixedAt + 14000);
    assert.equal(car.location, undefined);
    assert.equal(car.positionSampledAt, fixedAt);
    reading.fields['utcDateTime.time.seconds'] = 14;
    car = vehicleReadings(records, fixedAt + 14000);
    assert.equal(car.location.latitude, 40);
    assert.equal(car.positionSampledAt, fixedAt + 14000);
});

test('input requires a successful unexpired lease and a current iDrive context', t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bmw-lease-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    let mono = 5000;
    const update = createLease(path.join(dir, 'gate'), assert.fail, () => mono);
    assert.equal(update.current(), false); assert.equal(update(true), true);
    mono += 699; assert.equal(update.current(), true); mono++; assert.equal(update.current(), false);
    update(true, 'aa'); update(false); assert.equal(update.current(), false);
    const state = { visible: true, screenConfirmed: true, gate: true, returnContext: true, ccuReady: true, contextAt: 1000 };
    assert.equal(captureBlocker(state, 999), 'context-unavailable');
});

test('leaving News cancels all feeds and discards stale responses before parsing or notifying', async t => {
    const jobs = [], events = [];
    const data = createData({ get(url, limit, timeout, owner) {
        return new Promise(resolve => jobs.push({ resolve, owner }));
    } }, name => events.push(name));
    t.after(() => data.close());
    data.refresh(1000, null, false, false); assert.equal(jobs.length, 0);
    data.refresh(1000, null, true, false); await settle(); assert.equal(jobs.length, 3);
    data.suspend(false);
    for (const job of jobs) { assert(job.owner.cancelled); job.resolve({ toString() { assert.fail('obsolete RSS parsed'); } }); }
    await settle(); assert(!events.includes('news'));
    data.refresh(2000, null, true, false); await settle(); assert.equal(jobs.length, 6);
    for (const job of jobs.slice(3)) job.resolve(Buffer.from('<rss><channel><item><title>Prueba</title><link>https://example.test/a</link></item></channel></rss>'));
    await settle(); assert.equal(data.data.news.length, 1); assert.deepEqual(events, ['news']);
});

test('no OAP rotation reaches a card before visible touch is confirmed; hiding cancels its feeds', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: 10000 });
    const { EventEmitter } = require('node:events');
    const createSession = require('../../native/javi-carlab/drivehub-session');
    const gpu = new EventEmitter(), feeds = [];
    Object.assign(gpu, { place() {}, claim() {}, show() {}, frame() {}, close() {} });
    const session = createSession(gpu, { useOap: true, area: () => ({ scale: 1 }), get(url, limit, timeout, owner) {
        feeds.push(owner); return new Promise(() => {});
    } });
    t.after(() => session.close());
    session.show(true); gpu.emit('ready', {}, { touch: true });
    const rotate = k => session.controller({ knob: k, press: 0, tilt: 0 });
    rotate(0); rotate(3); t.mock.timers.tick(300); assert.equal(feeds.length, 0);
    gpu.emit('state', { onScreen: true }); t.mock.timers.tick(40); assert.equal(feeds.length, 0);
    rotate(10); rotate(13); t.mock.timers.tick(300); await settle(); assert.equal(feeds.length, 3);
    gpu.emit('state', { onScreen: false }); rotate(14); assert(feeds.every(owner => owner.cancelled));
});

test('a disk read completing after close discards the bytes before decoding the cache', async t => {
    const { PassThrough } = require('node:stream');
    const input = new PassThrough();
    t.mock.method(fs, 'createReadStream', () => input);
    let parsed = 0;
    const parse = JSON.parse;
    t.mock.method(JSON, 'parse', (text, ...rest) => {
        if (text.includes('after-close-forecast')) parsed++;
        return parse(text, ...rest);
    });
    const provider = createData({ cacheFile: 'fixture' }, () => assert.fail('late notification'));
    const closing = provider.close();
    input.end('{"name":"after-close-forecast"}');
    await closing; assert.equal(parsed, 0);
});

test('malformed persisted weather and news never reach card rendering', async t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bmw-cache-'));
    const cacheFile = path.join(dir, 'cache.json'), at = Date.now();
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const location = { latitude: 40, longitude: -3 };
    fs.writeFileSync(cacheFile, JSON.stringify({ news: { at, value: { bad: true } },
        weather: { at, location, nameSource: 'ign-wms', value: { temp: 21 } } }));
    const provider = createData({ cacheFile, get: () => new Promise(() => {}) }, () => {});
    t.after(() => provider.close());
    await provider.ready; provider.refresh(at, location);
    assert.equal(provider.data.weather, undefined);
    assert.equal(provider.data.news, undefined);
});
