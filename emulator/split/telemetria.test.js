'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const { start, report, comfortSignals } = require('../../apps/javi_carlauncher/telemetria-mgu.js');
const { createPowerProbe, service: tasu, instance: tasuInstance } = require('../../apps/javi_carlauncher/potencia-hv.js');
const { consume } = require('../../native/javi-carlab/telemetry-input.js');
const { clampDiagnosticOffset, drawHome } = require('../../native/javi-carlab/drivehub-view.js');
const { vehicleReadings, comfortReadings, createVehicleDisplay } = require('../../native/javi-carlab/vehicle-readings.js');
const turn = () => new Promise((resolve) => setImmediate(resolve));

test('comfort data keeps valid zones and BMW states, expires and discards late notifications', async (t) => {
    const callbacks = new Map(), stopped = [];
    const values = {
        statusClimateSystemOn: [{ operationZone: 'DRIVER', airConditioningOn: true }, { operationZone: 2, airConditioningOn: false }],
        statusAirCondAC: { statusAirCondAC: [{ operationZone: 0, acButton: false }] },
        statusTemperature: [{ operationZone: 'DRIVER', targetTemperature: 21.5 },
            { operationZone: 'PASSENGER', targetTemperature: 99 }, { operationZone: 7, targetTemperature: 23 }],
        statusSeatClimateHeating: [{ operationZone: 'DRIVER', actualIntensityLevel: 2 },
            { operationZone: 'DRIVER', actualIntensityLevel: 3 }, { operationZone: 'PASSENGER', actualIntensityLevel: 0 }],
        heatingState: { functionalityCoded: true, availability: true, heating: false },
        windowStatus: [{ windowId: 'PASSENGER', windowMovement: 2 }, { windowId: 'DRIVERREAR', windowMovement: 'NO_MOVEMENT' }],
        ambientLightActive: false
    };
    const options = { definitions: comfortSignals };
    const probe = start({ buildTypedProxy(service, instance) {
        assert.equal(instance, '1');
        const [, , fields] = comfortSignals.find(([name]) => name === service);
        const proxy = { init() {}, waitUntilAvailable() {}, shutdown() { stopped.push(service); } };
        for (const [field, [access]] of Object.entries(fields)) {
            proxy[field] = {
                subscribe(callback) { callbacks.set(field, callback); return field; },
                unsubscribe() {},
                getValue() { assert(access.includes('r')); return values[field]; }
            };
        }
        return proxy;
    } }, setTimeout, clearTimeout, options);
    t.after(() => probe.stop());
    await turn();
    callbacks.get('statusWindowsRoofMasterDRD')({ statusPositionWindowRegulatorDRD: 'ZWISCHENSTELLUNG' });
    callbacks.get('statusWindowsRoofMasterDVDR')({ statusPositionWindowRegulatorDRDR: 3 });
    callbacks.get('statusWindowsRoofMasterPSD')({ statusPositionWindowRegulatorPSD: 2 });
    const read = now => comfortReadings(new Map(probe.snapshot().map(row => [row.signal, row])), now);
    const now = Date.now(), readings = JSON.parse(JSON.stringify(read(now)));
    assert.deepEqual(readings, { climate: { all: { acButtonOn: false }, driver: { systemOn: true, targetCelsius: 21.5 },
        passenger: { systemOn: false, seatHeatingLevel: 0 } }, steeringWheelHeating: false,
        windowMovement: { passenger: 'OPENING', rearDriver: 'NO_MOVEMENT' }, windowPosition: { driver: 'partly_open', passenger: 'open' },
        ambientLightingOn: false });
    assert.deepEqual(JSON.parse(JSON.stringify(read(now + 31000))), { climate: {}, windowMovement: {}, windowPosition: {} });
    assert.equal(await probe.stop(), true);
    callbacks.get('statusClimateSystemOn')([{ operationZone: 'DRIVER', airConditioningOn: false }]);
    assert.equal(read(now).climate.driver.systemOn, true);
    assert.equal(stopped.length, comfortSignals.length);
});

test('the probe reads named fields only and unsubscribes when closed', async () => {
    const removed = [];
    let notify;
    const builders = {
        buildTypedProxy(service, instance) {
            if (service.endsWith('.Positioning')) {
                assert.equal(instance, 'Main_Instance');
                return {
                    init() {}, waitUntilAvailable() {},
                    currentLocation: { getValue: () => ({ coordinatesValid: true, heading: 141.5, status: 'ON_ROAD',
                        latitude: 40, longitude: -3 }) },
                    rawPositionData: { getValue: () => ({
                        fixType: 'FIX_3D', utcDateTime: 'test', position: {
                            heightValid: true, coordinatesValid: true, height: { rawLengthMeter: -14 },
                            latitude: 40, longitude: -3, unverifiedField: 42
                        }
                    }) }
                };
            }
            if (service.endsWith('.LSCDataSink')) {
                return {
                    init() {}, waitUntilAvailable() {},
                    displayConditionHybrid: {
                        subscribe(listener) { notify = listener; return 0; },
                        unsubscribe(id) { removed.push(id); }
                    },
                    dataRangeDisplay: {
                        subscribe() { return 1; },
                        unsubscribe(id) { removed.push(id); }
                    }
                };
            }
            throw new Error('proxy unavailable');
        }
    };
    const probe = start(builders);
    await turn();
    notify({ displayChargingconditionHighvoltageStorage: 255 });
    notify({ displayChargingconditionHighvoltageStorage: 0 });
    probe.stop();
    probe.stop();
    notify({ displayChargingconditionHighvoltageStorage: 25 });
    await turn();

    const records = probe.snapshot();
    const record = (name) => records.find(({ signal }) => signal === name);
    assert.deepEqual(record('rawPositionData').fields, {
        fixType: 'FIX_3D', 'position.heightValid': true, 'position.height.rawLengthMeter': -14,
        'position.coordinatesValid': true, 'position.latitude': 40, 'position.longitude': -3
    });
    assert.deepEqual(record('currentLocation').fields, { coordinatesValid: true, heading: 141.5, status: 'ON_ROAD' });
    assert.deepEqual(record('displayConditionHybrid').fields, { displayChargingconditionHighvoltageStorage: 0 });
    assert.equal(record('dataRangeDisplay').status, 'no-sample');
    assert.equal(record('statusCarSpeed2').phase, 'proxy');
    assert.deepEqual(removed, [0, 1]);
    assert.equal(records.length, new Set(records.map(({ signal }) => signal)).size);
});

test('the cockpit diagnostic reads selection changes and displays the raw BMW code separately from visibility', async (t) => {
    const signal = 'statusKombiSelection';
    const field = 'statusActivationInstrumentPackContent';
    const manifest = require('../../apps/javi_carlauncher/package/manifest.json');
    assert.equal(manifest.proxies['de.bmw.infotainment.KombiIF'].attributes[signal], 'rs');
    let notify;
    const removed = [];
    const probe = start({
        buildTypedProxy(service, instance) {
            if (service !== 'de.bmw.infotainment.KombiIF') throw new Error('proxy unavailable');
            assert.equal(instance, '1');
            return {
                init() {}, waitUntilAvailable() {},
                statusKombiSelection: {
                    getValue() { return { [field]: 0 }; },
                    subscribe(listener) { notify = listener; return 34; },
                    unsubscribe(id) { removed.push(id); }
                }
            };
        }
    });
    t.after(() => probe.stop());
    await turn();
    const record = () => probe.snapshot().find(row => row.signal === signal);
    function diagnosticLabel(now = record().sampledAt) {
        const labels = [];
        const canvas = new Proxy({ text: text => labels.push(text), textWidth: () => 10 },
            { get: (target, key) => target[key] || (() => {}) });
        drawHome(canvas, { selected: 0, article: 0 }, 0, {
            diagnostics: true, diagnosticOffset: clampDiagnosticOffset(10), energy: [], telemetry: [record()], cockpitStatus: 'Widget visible'
        }, () => 1, now);
        assert(labels.includes('Widget visible'));
        return labels.find(text => text.startsWith('Cockpit · Cluster renderer'));
    }
    assert.equal(diagnosticLabel(), 'Cockpit · Cluster renderer · BMW 0');
    notify({ [field]: 321, statusBrightnessOffsetInstrumentPack: 31 });
    assert.deepEqual(record().fields, { [field]: 321 });
    assert.equal(diagnosticLabel(), 'Cockpit · Cluster renderer · BMW 321');
    assert.equal(diagnosticLabel(record().sampledAt + record().freshForMs + 1), 'Cockpit · Cluster renderer');
    notify({ [field]: 65535 });
    assert.equal(diagnosticLabel(), 'Cockpit · Cluster renderer');
    await probe.stop();
    assert.deepEqual(removed, [34]);
});

test('a subscription resolved after closing is still removed', async () => {
    const removed = [];
    let complete;
    const builders = {
        buildTypedProxy(service) {
            if (!service.endsWith('.EnvironmentalInformation')) throw new Error('proxy unavailable');
            return {
                init() {}, waitUntilAvailable() {},
                ExteriorTemperature: {
                    subscribe: () => new Promise((resolve) => { complete = resolve; }),
                    unsubscribe: (id) => removed.push(id)
                }
            };
        }
    };
    const probe = start(builders);
    await turn();
    probe.stop();
    complete(22);
    await turn();
    assert.deepEqual(removed, [22]);
});

test('speed is refreshed while visible and a getter cannot replace a newer notification', async () => {
    const pending = new Map();
    const removed = [];
    let notify;
    let complete;
    let calls = 0;
    const builders = {
        buildTypedProxy(service) {
            if (!service.endsWith('.Vehicle2')) throw new Error('proxy unavailable');
            return {
                init() {}, waitUntilAvailable() {},
                statusCarSpeed2: {
                    getValue() {
                        calls++;
                        if (calls === 1) return { speedVehicleCentreOfGravity: 0 };
                        if (calls === 2) return { speedVehicleCentreOfGravity: 640 };
                        return new Promise((resolve) => { complete = resolve; });
                    },
                    subscribe(listener) { notify = listener; return 12; },
                    unsubscribe(id) { removed.push(id); }
                }
            };
        }
    };
    const probe = start(builders, (fn, delay) => { pending.set(fn, delay); return fn; }, (id) => pending.delete(id));
    const speed = () => probe.snapshot().find(({ signal }) => signal === 'statusCarSpeed2');
    function next() {
        const [[run, delay]] = pending;
        assert.equal(delay, 2000);
        pending.delete(run);
        run();
    }
    await turn();
    assert.equal(speed().fields.speedVehicleCentreOfGravity, 0);
    next();
    await turn();
    assert.equal(speed().fields.speedVehicleCentreOfGravity, 640);
    assert.equal(speed().freshForMs, 6000);
    next();
    assert.equal(pending.size, 0);
    notify({ speedVehicleCentreOfGravity: 1280 });
    complete({ speedVehicleCentreOfGravity: 640 });
    await turn();
    assert.equal(speed().fields.speedVehicleCentreOfGravity, 1280);
    assert.equal(pending.size, 1);
    notify({ speedVehicleCentreOfGravity: 0 });
    assert.equal(speed().fields.speedVehicleCentreOfGravity, 0);
    probe.stop();
    await turn();
    assert.deepEqual(removed, [12]);
    assert.equal(pending.size, 0);
    assert.equal(calls, 3);
});

test('a slower getter keeps updating without subscriptions and retries after a read failure', async () => {
    const pending = new Map();
    let calls = 0;
    const probe = start({
        buildTypedProxy(service) {
            if (!service.endsWith('.BcPersonal')) throw new Error('proxy unavailable');
            return {
                init() {}, waitUntilAvailable() {},
                driveSegment: { getValue() {
                    calls++;
                    if (calls === 2) throw new Error('read failed');
                    return { bcBeTripDistanceKm: calls * 10 };
                } }
            };
        }
    }, (fn, delay) => { pending.set(fn, delay); return fn; }, (id) => pending.delete(id));
    const segment = () => probe.snapshot().find(({ signal }) => signal === 'driveSegment');
    await turn();
    assert.equal(segment().fields.bcBeTripDistanceKm, 10);
    const initialTime = segment().sampledAt;
    for (let i = 0; i < 2; i++) {
        const [[run, delay]] = pending;
        assert.equal(delay, 10000);
        pending.delete(run);
        run();
        await turn();
        if (i === 0) assert.equal(segment().sampledAt, initialTime);
    }
    assert.equal(segment().fields.bcBeTripDistanceKm, 30);
    probe.stop();
    assert.equal(pending.size, 0);
});

test('preconditioning distinguishes the active flag from the selected mode and missing data', async () => {
    for (const [raw, expected] of [[1, true], [3, true], [4, false], [61, null], [63, null]]) {
        const builders = {
            buildTypedProxy(service) {
                if (!service.endsWith('.PredictiveThermalManagement')) throw new Error('proxy unavailable');
                return {
                    init() {}, waitUntilAvailable() {},
                    statusPredictiveThermalManagement: {
                        subscribe() { throw new Error('notifications unavailable'); },
                        unsubscribe() {},
                        getValue: () => ({ statusVWM: raw, statusFeedbackVWM: 2, operationModeVWM: 1 })
                    }
                };
            }
        };
        const probe = start(builders);
        await turn();
        probe.stop();
        const status = probe.snapshot().find(({ signal }) => signal === 'statusPredictiveThermalManagement');
        assert.deepEqual(status.fields, { statusVWM: raw, statusFeedbackVWM: 2, preconditioningActive: expected });
    }
});

test('the app sends samples to the renderer while visible and disconnects when hidden', async (context) => {
    const builders = {
        buildTypedProxy(service, instance) {
            if (!service.endsWith('.AndroidAutoProjectedManager')) throw new Error('proxy unavailable');
            assert.equal(instance, 'AndroidAutoProjectedManagerInst1');
            return {
                init() {}, waitUntilAvailable() {},
                isVideoStreaming: {
                    subscribe() { return 1; },
                    unsubscribe() {},
                    getValue() { return true; }
                }
            };
        }
    };
    let connected;
    let ready;
    const records = new Promise((resolve) => { ready = resolve; });
    const server = net.createServer((peer) => {
        connected = peer;
        const read = consume((rows) => ready(rows));
        peer.on('data', (data) => assert.equal(read(data), true));
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const client = report(builders, { host: '127.0.0.1', port: server.address().port });
    context.after(() => {
        client.show(false);
        if (connected) connected.destroy();
        server.close();
    });
    client.show(true);
    const rows = await records;
    assert.deepEqual(rows.find(({ signal }) => signal === 'isVideoStreaming').fields, { value: true });
    const closed = new Promise((resolve) => connected.once('close', resolve));
    client.show(false);
    await closed;
});

test('telemetry frames accept partial reads and reject malformed and oversized data', () => {
    const frames = [];
    const read = consume((records) => frames.push(records));
    const input = Buffer.from('{"version":1,"records":[{"signal":"driveSegment","status":"no-sample"}]}\n');
    assert.equal(read(input.subarray(0, 30)), true);
    assert.deepEqual(frames, []);
    assert.equal(read(input.subarray(30)), true);
    assert.deepEqual(frames, [[{ signal: 'driveSegment', status: 'no-sample' }]]);
    assert.equal(read(Buffer.from('{"version":2,"records":[]}\n')), false);
    assert.equal(read(Buffer.alloc(17 * 1024, 65)), false);
});

test('the dashboard shows diagnostics and thermal status without demo route predictions', () => {
    const labels = [];
    const canvas = new Proxy({ text: (text) => labels.push(text), textWidth: (text, size) => String(text).length * (size || 16) * 0.45 }, {
        get: (target, key) => target[key] || (() => {})
    });
    const state = { selected: 0, article: 0 };
    const data = {
        city: 'Madrid', energy: [{ label: 'Ahora', soc: 64, range: 248 }], diagnostics: true,
        cockpitStatus: 'Cluster renderer no responde',
        telemetry: [
            { signal: 'statusPredictiveThermalManagement', status: 'sample', fields: { preconditioningActive: true, statusVWM: 1 } },
            { signal: 'isVideoStreaming', status: 'sample', fields: { value: false } },
            { signal: 'statusChargeOfBatteryHybrid', status: 'error', phase: 'getter' }
        ]
    };
    for (const diagnosticOffset of [0, 7, clampDiagnosticOffset(10)])
        drawHome(canvas, state, 0, { ...data, diagnosticOffset }, () => 1, 0);
    for (const label of ['Sí  ·  1', 'Android Auto · vídeo', 'No', 'Cluster renderer no responde',
        'Error de lectura', 'TRAYECTO']) assert(labels.includes(label), label);
    for (const label of ['25,3 kWh/100 km', '50,9 km', '917 m', 'Activo', 'Periodo', 'Ruta de ejemplo']) assert(!labels.includes(label), label);
    assert(!labels.includes('64%'));
    assert(!labels.includes('248 km'));
});

test('the dashboard converts validated readings and never substitutes demo values for missing live energy', () => {
    const labels = [];
    const canvas = new Proxy({ text: (text) => labels.push(text), textWidth: (text, size) => String(text).length * (size || 16) * 0.45 }, {
        get: (target, key) => target[key] || (() => {})
    });
    const state = { selected: 0, article: 0 };
    const samples = {
        statusChargeOfBatteryHybrid: { displayChargingConditionHighVoltageStorage: 182 },
        displayRangeElectricVehicle: { displayRangeElectricVehicle: 431 },
        ExteriorTemperature: { temperatureExterior: 112 },
        statusBatteryTemperature: { actualValueTemperatureHighVoltageStorage: 69 },
        statusConsumptionAverageElectricVehicle: { consumptionAverageElectricVehicleBC1: 170,
            consumptionAverageElectricVehicleBC2: 4095, unitOfMeasurementConsumptionElectricVehicleBC: 1 }
    };
    const telemetry = Object.entries(samples).map(([signal, fields]) => ({ signal, fields, status: 'sample', sampledAt: 0, freshForMs: 30000 }));
    const data = { energy: [{ label: 'Ahora', soc: 64, range: 248 }, { label: 'En destino', soc: 24, range: 93 }],
        diagnostics: true, telemetry };
    drawHome(canvas, state, 0, data, () => 1, 1000);
    for (const label of ['91%', '91 %', '431 km', '16 °C', '19 °C', '17,0  ·  – kWh/100 km']) {
        assert(labels.includes(label), label);
    }
    assert.equal(labels.filter((label) => label === '431 km').length, 2);
    for (const label of ['24%', 'En destino', 'Ruta de ejemplo', 'Sin previsión']) assert(!labels.includes(label), label);
    labels.length = 0;
    drawHome(canvas, state, 0, data, () => 1, 30000);
    for (const label of ['91%', '431 km', '16 °C', '19 °C', '64%', '248 km']) assert(!labels.includes(label), label);
    assert(labels.includes('Sin actualizar'));

    const records = new Map(telemetry.map(row => [row.signal, row]));
    const display = createVehicleDisplay();
    display.update(vehicleReadings(records, 1000), records, 1000);
    labels.length = 0;
    drawHome(canvas, state, 0, { ...data, vehicleDisplay: display.readings(vehicleReadings(records, 30000)) }, () => 1, 30000);
    assert(labels.includes('91%'));
    assert.equal(labels.filter(label => label === '431 km').length, 1, 'only the energy strip keeps the range');
    assert(labels.includes('Sin actualizar'), 'diagnostics still reports the missing refresh');

    samples.statusBatteryTemperature.actualValueTemperatureHighVoltageStorage = 255;
    samples.statusChargeOfBatteryHybrid.displayChargingConditionHighVoltageStorage = 255;
    samples.displayRangeElectricVehicle.displayRangeElectricVehicle = 4095;
    labels.length = 0;
    drawHome(canvas, state, 0, data, () => 1, 1000);
    assert.equal(labels.filter((label) => label === 'Sin dato válido').length, 2);
    labels.length = 0;
    drawHome(canvas, state, 0, { ...data, diagnosticOffset: 6 }, () => 1, 1000);
    assert.equal(labels.filter((label) => label === 'Sin dato válido').length, 1);
    assert(!labels.includes('205 °C'));
});

test('display keeps valid trip metrics through partial samples with their own units and clears at a real reset', () => {
    const display = createVehicleDisplay();
    function update(sampledAt, now, fields) {
        const records = new Map([
            ['bcDataAll', { status: 'sample', sampledAt, freshForMs: 8000, fields }]
        ]);
        const current = vehicleReadings(records, now);
        display.update(current, records, now);
        return display.summary(current);
    }
    const first = update(1000, 1000, {
        'bcUnits.tachoDigital': 1, 'bcUnits.averageConsumptionElectric': 1,
        'trip.counterDistance': 70, 'trip.speedAverage': 840, 'trip.consumptionElectricAverageDigit': 65755,
        'trip.dateTimeTrip.day': 0, 'trip.dateTimeTrip.hour': 0, 'trip.dateTimeTrip.minute': 5, 'trip.dateTimeTrip.second': 0,
        'factory.consumptionElectricAverageDigit': 65715
    });
    assert.deepEqual([first.duration, first.distance, first.speed, first.average, first.historicalAverage, first.energy],
        [300, 7, 84, 22, 18, 1.54]);
    assert.equal(first.stale, false);
    const partial = update(2000, 2000, {
        'bcUnits.tachoDigital': 2, 'bcUnits.averageConsumptionElectric': 5,
        'trip.counterDistance': 45, 'trip.speedAverage': 0xffff, 'trip.consumptionElectricAverageDigit': 0xffffffff
    });
    assert.deepEqual([partial.distance, partial.distanceUnit, partial.speed, partial.speedUnit, partial.average, partial.averageUnit],
        [4.5, 'mi', 84, 'km', 22, 'kWh/100 km']);
    assert.equal(partial.energy, 1.54, 'display does not compute energy from measurements received separately');
    assert.equal(partial.stale, true);
    assert.equal(update(1500, 2400, { 'bcUnits.tachoDigital': 2, 'trip.counterDistance': 99 }).distance, 4.5);
    assert.equal(update(3000, 11000, { 'bcUnits.tachoDigital': 2, 'trip.counterDistance': 99 }).distance, 4.5);
    const reset = update(11001, 11001, { 'bcUnits.tachoDigital': 2, 'trip.counterDistance': 0 });
    assert.deepEqual([reset.distance, reset.duration, reset.speed, reset.average, reset.energy],
        [0, undefined, undefined, undefined, undefined]);
    assert.equal(reset.historicalAverage, 18);
});

test('the dashboard distinguishes zero speed, missing speed and an expired reading', () => {
    const labels = [];
    const canvas = new Proxy({ text: (text) => labels.push(text), textWidth: (text, size) => String(text).length * (size || 16) * 0.45 }, {
        get: (target, key) => target[key] || (() => {})
    });
    const state = { selected: 0, article: 0 };
    for (const [raw, now, expected] of [[0, 2000, '0 km/h'], [1280, 2000, '20 km/h'],
        [65535, 2000, 'Sin dato válido'], [0, 7000, 'Sin actualizar']]) {
        labels.length = 0;
        drawHome(canvas, state, 0, { energy: [], diagnostics: true, diagnosticOffset: clampDiagnosticOffset(10), telemetry: [{ signal: 'statusCarSpeed2',
            status: 'sample', fields: { speedVehicleCentreOfGravity: raw }, sampledAt: 1000, freshForMs: 6000 }] }, () => 1, now);
        assert(labels.includes(expected), expected);
    }
});

test('the trip probe maps periods by reset option and presents scaled distances and averages', async (t) => {
    const builders = {
        buildTypedProxy(service) {
            if (!service.endsWith('.ResetLogic3')) throw new Error('proxy unavailable');
            return {
                init() {}, waitUntilAvailable() {},
                bcDataAll: {
                    getValue: () => ({
                        bcUnits: { tachoDigital: 'KILOMETERS', averageConsumptionElectric: 1, currentConsumptionElectric: 1 },
                        activeResetLogic: 3,
                        bcData3: [
                            { resetOption: 5, counterDistance: 450340, consumptionElectricAverageDigit: 65718 },
                            { resetOption: 'STARTOFDRIVING', counterDistance: 345, consumptionElectricAverageDigit: 65753,
                                consumptionElectricCurrentDigit: 65745,
                                speedAverage: 425, dateTimeTrip: { day: 0, hour: 1, minute: 7, second: 0 } },
                            { resetOption: 'INDIVIDUAL', counterDistance: 0xfffffffd },
                            { resetOption: 3, counterDistance: 523, consumptionElectricAverageDigit: 65763,
                                consumptionElectricCurrentDigit: 65411 },
                            { resetOption: 'REFUEL', counterDistance: 900, consumptionElectricAverageDigit: 65742 }
                        ]
                    })
                }
            };
        }
    };
    const probe = start(builders);
    t.after(() => probe.stop());
    await turn();
    const labels = [];
    const canvas = new Proxy({ text: (text) => labels.push(text), textWidth: (text, size) => String(text).length * (size || 16) * 0.45 }, {
        get: (target, key) => target[key] || (() => {})
    });
    const telemetry = probe.snapshot();
    telemetry.push({ signal: 'batteryPowerHv', status: 'error', phase: 'getter',
        fields: { stage: 'voltage', failure: 'timeout' } });
    drawHome(canvas, { selected: 0, article: 0 }, 0,
        { energy: [], diagnostics: true, diagnosticOffset: 3, telemetry }, () => 1, Date.now());
    for (const label of ['34,5 km  ·  21,8 kWh/100 km', '52,3 km  ·  22,8 kWh/100 km',
        '45034 km  ·  18,3 kWh/100 km', '34,5 km', '21,8 kWh/100 km', '18,3 kWh/100 km',
        '43 km/h', '1 h 07 m', '7,5 kWh aprox.', '–  ·  –', 'Consumo instantáneo BMW', '-12,4 kWh/100 km',
        'Tensión · TASU sin evento de respuesta']) {
        assert(labels.includes(label), label);
    }
    assert(!labels.includes('90 km  ·  20,7 kWh/100 km'));
    labels.length = 0;
    drawHome(canvas, { selected: 0, article: 0 }, 0,
        { energy: [], telemetry: probe.snapshot() }, () => 1, Date.now());
    for (const label of ['Consumo medio', 'Consumo medio total', 'Distancia recorrida', 'Velocidad media',
        'Energía consumida', 'Duración', 'Altura', 'Exterior', 'Batería HV']) assert(labels.includes(label), label);
    for (const label of ['Inicio de viaje', 'Última carga', 'Individual', 'Desde fábrica',
        'Velocidad', 'Batería', 'Autonomía', 'Carga rápida', 'Precalentamiento']) assert(!labels.includes(label), label);
});

test('consumption readings need a fresh BMW digit with a supported unit', () => {
    const { vehicleReadings } = require('../../native/javi-carlab/vehicle-readings.js');
    const fields = { 'bcUnits.currentConsumptionElectric': 'KWH_100MI', 'active.consumptionElectricCurrentDigit': 65535 };
    const data = new Map([['bcDataAll', { status: 'sample', sampledAt: 1000, freshForMs: 30000, fields }]]);
    assert.deepEqual(vehicleReadings(data, 1000).currentConsumption, { value: 0, unit: 'kWh/100 mi' });
    assert.equal(vehicleReadings(data, 31000).currentConsumption, undefined);
    fields['active.consumptionElectricCurrentDigit'] = 0xfffffffd;
    assert.equal(vehicleReadings(data, 1000).currentConsumption, undefined);
    fields['active.consumptionElectricCurrentDigit'] = 65411;
    fields['bcUnits.currentConsumptionElectric'] = 'DEFAULT';
    assert.equal(vehicleReadings(data, 1000).currentConsumption, undefined);
});

test('the charging limit follows the fresh BMS status independently of battery temperature', () => {
    const labels = [];
    const canvas = new Proxy({ text: (text) => labels.push(text), textWidth: (text, size) => String(text).length * (size || 16) * 0.45 }, {
        get: (target, key) => target[key] || (() => {})
    });
    const thermal = { signal: 'statusHighVoltageBattery', status: 'sample', sampledAt: 1000, freshForMs: 15000,
        fields: { thermalStatusHighVoltageBatteryForFastCharging: 2 } };
    const data = { energy: [], diagnostics: true, diagnosticOffset: 6, telemetry: [thermal, {
        signal: 'statusBatteryTemperature', status: 'sample', sampledAt: 1000, freshForMs: 30000,
        fields: { actualValueTemperatureHighVoltageStorage: 83 }
    }] };
    const render = (now) => {
        labels.length = 0;
        drawHome(canvas, { selected: 0, article: 0 }, 0, data, () => 1, now);
    };
    render(1001);
    assert(labels.includes('33 °C'));
    assert(labels.includes('Limitación condicional por frío'));
    thermal.fields.thermalStatusHighVoltageBatteryForFastCharging = 'NO_THERMAL_LIMITATIONS';
    render(2000);
    assert(labels.includes('Sin limitaciones'));
    render(16000);
    assert(labels.includes('33 °C'));
    assert(labels.includes('Sin actualizar'));
    assert(!labels.includes('Sin limitaciones'));
});

function tasuReply(did, payload, ecu = 7) {
    return { errorCode: 'NO_ERROR', udsResponse: Buffer.from([
        0, 0, 0, 0, 0, 0, ecu, 0, 0, 0x62, did >> 8, did & 0xff, ...payload
    ]) };
}

test('the Carlinkit battery energy pair is read through the existing SME subscription', async (t) => {
    const requests = [];
    let notify, requestEnergy, responseEnergy;
    const pendingEnergy = new Promise(resolve => { requestEnergy = resolve; });
    const probe = createPowerProbe({ buildAndInitTypedProxy: () => ({
        sendTasuResponse: { subscribe(fn) { notify = fn; } },
        sendTasuRequest(request) {
            const did = request.udsData.readUInt16BE();
            requests.push(did);
            if (did === 0xe5c7) {
                responseEnergy = notify;
                requestEnergy();
            } else notify(tasuReply(did, did === 0xe54d ? [0x9c, 0x40] : [0, 0, 0xec, 0x78]));
        }
    }) }, { energyPeriodMs: 30000 });
    t.after(() => probe.show(false));
    probe.show(true);
    await pendingEnergy;
    assert.deepEqual(requests, [0xe54d, 0xe561, 0xe5c7]);
    assert.deepEqual(probe.snapshot().fields, { kw: 20, volts: 400, amps: 50 });
    responseEnergy(tasuReply(0xe5c7, [0x2b, 0x2a, 0x33, 0x0e], 0x12));
    responseEnergy(tasuReply(0xe54d, [0x9c, 0x40]));
    assert.equal(probe.energySnapshot().status, 'no-sample');
    responseEnergy(tasuReply(0xe5c7, [0x2b, 0x2a, 0x33, 0x0e]));
    await turn();
    const row = probe.energySnapshot();
    assert.equal(row.status, 'sample');
    assert.deepEqual(row.fields, { availableWh: 60500, capacityWh: 80700 });
    const records = new Map([[row.signal, row]]);
    assert.deepEqual(vehicleReadings(records, row.sampledAt).batteryEnergy, row.fields);
    assert.equal(vehicleReadings(records, row.sampledAt + row.freshForMs).batteryEnergy, undefined);
    const labels = [];
    const canvas = new Proxy({ text: value => labels.push(value), textWidth: value => String(value).length }, {
        get: (target, key) => target[key] || (() => {})
    });
    drawHome(canvas, { selected: 0, article: 0 }, 0,
        { energy: [], diagnostics: true, diagnosticOffset: 6, telemetry: [row] }, () => 1, row.sampledAt);
    assert(labels.includes('60,5 kWh  ·  80,7 kWh'));
    probe.show(false);
    assert.equal(probe.energySnapshot().status, 'no-sample');
});

test('SME capacity rejects incomplete and inconsistent replies while preserving the power reading', async (t) => {
    for (const [payload, failure] of [
        [[0x33, 0x0e], 'format'],
        [[0x33, 0x0f, 0x33, 0x0e], 'invalid-value'],
        [[0x2b, 0x2a, 0xff, 0xff], 'invalid-value']
    ]) {
        await t.test(failure + ' ' + Buffer.from(payload).toString('hex'), async (testCase) => {
            let notify, requested;
            const energyRequested = new Promise(resolve => { requested = resolve; });
            const probe = createPowerProbe({ buildAndInitTypedProxy: () => ({
                sendTasuResponse: { subscribe(fn) { notify = fn; } },
                sendTasuRequest(request) {
                    const did = request.udsData.readUInt16BE();
                    if (did === 0xe5c7) {
                        notify(tasuReply(did, payload));
                        requested();
                    } else notify(tasuReply(did, did === 0xe54d ? [0x9c, 0x40] : [0, 0, 0xec, 0x78]));
                }
            }) }, { energyPeriodMs: 30000 });
            testCase.after(() => probe.show(false));
            probe.show(true);
            await energyRequested;
            await turn();
            assert.equal(probe.snapshot().status, 'sample');
            assert.equal(probe.energySnapshot().status, 'error');
            assert.equal(probe.energySnapshot().fields.failure, failure);
        });
    }
});

test('SME native Buffers cross the OAP VM boundary without losing the voltage/current sample', async (t) => {
    const fs = require('node:fs'), vm = require('node:vm');
    const module = { exports: {} };
    const source = fs.readFileSync(require.resolve('../../apps/javi_carlauncher/potencia-hv'), 'utf8');
    const context = { module, Buffer, setTimeout, clearTimeout };
    vm.runInNewContext(source, context);
    assert.equal(vm.runInNewContext('Buffer.alloc(1) instanceof Uint8Array', context), false,
        'the native Buffer and app Uint8Array have different realms, as in the OAP runner');
    let notify;
    const probe = module.exports.createPowerProbe({ buildAndInitTypedProxy: () => ({
        sendTasuResponse: { subscribe(fn) { notify = fn; } },
        sendTasuRequest(request) {
            const did = request.udsData.readUInt16BE(0);
            notify(tasuReply(did, did === 0xe54d ? [0x9c, 0x40] : [0, 0, 0xec, 0x78]));
            return { TasuErrorEnum: 'REQUEST_PENDING' };
        }
    }) }, { replyMs: 20 });
    t.after(() => probe.show(false));
    probe.show(true);
    for (let i = 0; i < 30 && probe.snapshot().status === 'no-sample'; i++) {
        await new Promise((r) => setTimeout(r, 10));
    }
    assert.equal(probe.snapshot().status, 'sample');
    assert.deepEqual(JSON.parse(JSON.stringify(probe.snapshot().fields)), { kw: 20, volts: 400, amps: 50 });
});

test('a slow TASU acknowledgement leaves the full reply window for the SME', async (t) => {
    let notify;
    let begin;
    const firstRequest = new Promise((resolve) => { begin = resolve; });
    const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const probe = createPowerProbe({
        buildAndInitTypedProxy: () => ({
            sendTasuResponse: { subscribe(listener) { notify = listener; } },
            sendTasuRequest(request) {
                if (request.udsData.readUInt16BE() === 0xe54d) {
                    return new Promise((resolve) => begin(resolve));
                }
                notify(tasuReply(0xe561, [0, 0, 0xec, 0x78]));
            }
        })
    }, { replyMs: 30 });
    t.after(() => probe.show(false));
    probe.show(true);
    const accept = await firstRequest;
    await delay(60);
    accept({ TasuErrorEnum: 'NO_ERROR' });
    await turn();
    notify(tasuReply(0xe54d, [0x9c, 0x40]));
    for (let i = 0; i < 25 && probe.snapshot().status === 'no-sample'; i++) await delay(10);
    assert.deepEqual(probe.snapshot().fields, { kw: 20, volts: 400, amps: 50 });
});

test('a hung TASU method expires and releases the subscription before retrying', async (t) => {
    const lifecycle = [];
    const probe = createPowerProbe({
        buildAndInitTypedProxy() {
            lifecycle.push('open');
            return {
                sendTasuResponse: { subscribe: () => 0, unsubscribe: () => lifecycle.push('unsubscribe') },
                sendTasuRequest: () => new Promise(() => {}),
                dispose: () => lifecycle.push('dispose')
            };
        }
    }, { requestMs: 25, retryMs: 1000 });
    t.after(() => probe.show(false));
    probe.show(true);
    for (let i = 0; i < 25 && lifecycle.length < 3; i++) await new Promise((resolve) => setTimeout(resolve, 10));
    assert.deepEqual(probe.snapshot().fields, { stage: 'voltage', failure: 'request-timeout', code: undefined });
    assert.deepEqual(lifecycle, ['open', 'unsubscribe', 'dispose']);
});

test('SME timeout distinguishes silence, unrelated events and a pending reply', async (t) => {
    const pending = tasuReply(0xe54d, []);
    Buffer.from([0x7f, 0x22, 0x78]).copy(pending.udsResponse, 9);
    for (const [reply, failure] of [[undefined, 'timeout'], [tasuReply(0xe561, []), 'unmatched'],
        [pending, 'pending-timeout']]) {
        await t.test(failure, async (t) => {
            let notify;
            const probe = createPowerProbe({
                buildAndInitTypedProxy: () => ({
                    sendTasuResponse: { subscribe(listener) { notify = listener; } },
                    sendTasuRequest() {
                        if (reply) notify(reply);
                        return { TasuErrorEnum: 'NO_ERROR' };
                    }
                })
            }, { replyMs: 20 });
            t.after(() => probe.show(false));
            probe.show(true);
            for (let i = 0; i < 25 && probe.snapshot().status === 'no-sample'; i++) {
                await new Promise((resolve) => setTimeout(resolve, 10));
            }
            assert.deepEqual(probe.snapshot().fields, { stage: 'voltage', failure, code: undefined });
        });
    }
});

test('the installed SDK shutdown completes before a timed-out TASU connection is replaced', async (t) => {
    const lifecycle = [];
    let finishShutdown;
    const probe = createPowerProbe({ buildAndInitTypedProxy() {
        lifecycle.push('open');
        return {
            sendTasuResponse: { subscribe: () => 0, unsubscribe: () => lifecycle.push('unsubscribe') },
            sendTasuRequest: () => new Promise(() => {}),
            shutdown() {
                lifecycle.push('shutdown');
                return new Promise((resolve) => { finishShutdown = resolve; });
            },
            dispose() { assert.fail('The SDK shutdown owns the native proxy'); }
        };
    } }, { requestMs: 15, retryMs: 15 });
    t.after(() => { probe.show(false); if (finishShutdown) finishShutdown(); });
    probe.show(true);
    for (let i = 0; i < 30 && !finishShutdown; i++) await new Promise((r) => setTimeout(r, 10));
    assert.equal(typeof finishShutdown, 'function');
    await new Promise((r) => setTimeout(r, 45));
    assert.deepEqual(lifecycle, ['open', 'unsubscribe', 'shutdown']);
    finishShutdown();
    for (let i = 0; i < 30 && lifecycle.length === 3; i++) await new Promise((r) => setTimeout(r, 5));
    assert.equal(lifecycle[3], 'open');
});

test('the battery power probe reads only the SME voltage and signed current and displays their product', async (t) => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 });
    const requests = [];
    const removed = [];
    let notify;
    let currentRaw = [0, 0, 0xec, 0x78];
    const proxy = {
        sendTasuResponse: {
            subscribe(listener) { notify = listener; return 0; },
            unsubscribe(id) { removed.push(id); }
        },
        sendTasuRequest(request) {
            requests.push(request);
            const did = request.udsData.readUInt16BE();
            const payload = did === 0xe54d ? [0x9c, 0x40] : currentRaw;
            notify(tasuReply(did, [0, 0, 0, 0], 0x12));
            notify(tasuReply(0xe555, [0, 0, 0, 0]));
            notify(tasuReply(did, payload));
            return did === 0xe54d ? undefined : { TasuErrorEnum: 'NO_ERROR' };
        }
    };
    const probe = createPowerProbe({
        buildAndInitTypedProxy(service, instance) {
            assert.equal(service, tasu);
            assert.equal(instance, tasuInstance);
            return proxy;
        }
    }, { periodMs: 60 });
    t.after(() => probe.show(false));
    probe.show(true);
    await turn();
    t.mock.timers.tick(25);
    await turn();
    assert.deepEqual(probe.snapshot().fields, { kw: 20, volts: 400, amps: 50 });
    currentRaw = [0, 0, 0x13, 0x88];
    t.mock.timers.tick(35);
    await turn();
    t.mock.timers.tick(25);
    await turn();
    const record = probe.snapshot();
    assert.deepEqual(record.fields, { kw: -20, volts: 400, amps: -50 });
    assert.deepEqual(requests.map((request) => request.udsData.toString('hex')), ['e54d', 'e561', 'e54d', 'e561']);
    for (const request of requests) {
        assert.equal(request.targetAddress, 7);
        assert.equal(request.serviceID, 0x22);
        assert.equal(request.udsDataLength, 2);
    }
    const labels = [];
    const canvas = new Proxy({ text: (text) => labels.push(text), textWidth: (text, size) => String(text).length * (size || 16) * 0.45 }, {
        get: (target, key) => target[key] || (() => {})
    });
    drawHome(canvas, { selected: 0, article: 0 }, 0,
        { energy: [], diagnostics: true, diagnosticOffset: 6, telemetry: [record] }, () => 1, record.sampledAt);
    assert(labels.includes('-20 kW  ·  400 V  ·  -50 A'));
    probe.show(false);
    await turn();
    assert.deepEqual(removed, [0]);
    assert.equal(probe.snapshot().status, 'no-sample');
});

test('hiding and reopening during a diagnostic request waits for the previous TASU proxy to close', async (t) => {
    let complete;
    let sent = 0;
    const lifecycle = [];
    const probe = createPowerProbe({
        buildAndInitTypedProxy() {
            lifecycle.push('open');
            return {
                sendTasuResponse: { subscribe() { return 1; }, unsubscribe() { lifecycle.push('unsubscribe'); } },
                sendTasuRequest() {
                    sent++;
                    if (sent === 1) return new Promise((resolve) => { complete = resolve; });
                    return { TasuErrorEnum: 'APP_REQUEST_TEMPORARILY_NOT_ACCEPTED' };
                },
                dispose() { lifecycle.push('dispose'); }
            };
        }
    });
    t.after(() => probe.show(false));
    probe.show(true);
    await turn();
    probe.show(false);
    probe.show(true);
    await turn();
    assert.deepEqual(lifecycle, ['open']);
    complete({ TasuErrorEnum: 'NO_ERROR' });
    await turn();
    assert.deepEqual(lifecycle, ['open', 'unsubscribe', 'dispose', 'open']);
    assert.equal(sent, 2);
    assert.equal(probe.snapshot().status, 'error');
    assert.deepEqual(probe.snapshot().fields, { stage: 'voltage', failure: 'tasu', code: 7 });
});

test('a negative SME reply identifies the current request and shows the UDS code', async (t) => {
    let notify;
    const probe = createPowerProbe({
        buildAndInitTypedProxy() {
            return {
                sendTasuResponse: { subscribe(listener) { notify = listener; }, unsubscribe() {} },
                sendTasuRequest(request) {
                    if (request.udsData.readUInt16BE() === 0xe54d) {
                        notify(tasuReply(0xe54d, [0x9c, 0x40]));
                    } else {
                        const reply = tasuReply(0xe561, []);
                        Buffer.from([0x7f, 0x22, 0x31]).copy(reply.udsResponse, 9);
                        notify(reply);
                    }
                    return { TasuErrorEnum: 'NO_ERROR' };
                }
            };
        }
    });
    t.after(() => probe.show(false));
    probe.show(true);
    for (let i = 0; i < 25 && probe.snapshot().status !== 'error'; i++) {
        await new Promise((resolve) => setTimeout(resolve, 10));
    }
    const record = probe.snapshot();
    assert.deepEqual(record.fields, { stage: 'current', failure: 'uds', code: 0x31 });
    const labels = [];
    const canvas = new Proxy({ text: (text) => labels.push(text), textWidth: (text, size) => String(text).length * (size || 16) * 0.45 }, {
        get: (target, key) => target[key] || (() => {})
    });
    drawHome(canvas, { selected: 0, article: 0 }, 0,
        { energy: [], diagnostics: true, diagnosticOffset: 6, telemetry: [record] }, () => 1, Date.now());
    assert(labels.includes('Corriente · UDS 0x31'));
});
