'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createEnergy, chargingValue, trafficValue } = require('../../apps/javi_carlauncher/navegacion-energia');
const { drawHome } = require('../../native/javi-carlab/drivehub-view');
const { energyBar } = require('../../native/javi-carlab/drivehub-state');
const { Recorder } = require('../../native/javi-carlab/vendor/kit_record');
const { validate } = require('../../native/javi-carlab/navigation-model');
const flush = () => new Promise((r) => setImmediate(r));
const route = { sessionID: 3, routeHandle: 2 };
const row = (value) => [{ key: 'CHARGING_INFO', value: { chargingInfo: value } }];
const trafficRow = value => [{ key: 'TRAFFIC_STATUS', value: { trafficStatus: value } }];
const trip = (ids) => [{ active: true, routeIdentifer: route, tripDefinition: {
    tripSegment: ids.map((tripSegmentID, i) => ({ tripSegmentID, destinationStatus: i ? 'UPCOMING' : 'ACTIVATED' }))
} }];

test('BMW energy keeps zero and percent units, and rejects sentinel or ambiguous union values', () => {
    assert.deepEqual(chargingValue(row({ chargeStatus: { estimatedStateOfEnergy: 0 } })), { charging: false, arrival: 0, departure: null });
    assert.deepEqual(chargingValue(row({ chargingStationInfo: { arrivalStateOfEnergy: 12, targetStateOfEnergy: 80 } })),
        { charging: true, arrival: 12, departure: 80 });
    for (const v of [101, 65535, -1, 0.5, '33', null]) assert.equal(chargingValue(row({ chargeStatus: { estimatedStateOfEnergy: v } })).arrival, null);
    assert.equal(chargingValue(row({ chargeStatus: {}, chargingStationInfo: {} })), null);
    assert.equal(chargingValue([{ key: 'ROUTE_OPTIONS', value: { minSoCAtFinalDestination: 10 } }]), null);
});

test('BMW energy follows all route segments, expires predictions and excludes passed stops', async (t) => {
    let callback, time = 1000; const calls = [], stops = [];
    const probe = createEnergy({ now: () => time }); t.after(() => probe.close());
    await probe.attach({ routeInfoUpdate: { async subscribe(fn) { callback = fn; return 1; }, async unsubscribe() {} },
        async requestRouteInfoUpdate(args) { calls.push(args); return { RequestRouteInfoError: 'NO_ERROR' }; },
        async stopRouteInfoUpdate(args) { stops.push(args); }
    });
    probe.snapshot(route, trip([6, 7, 8]), true); await flush();
    assert.equal(calls[0].tripSegmentUpdateSelection, 'ALL_SEGMENTS');
    callback({ routeIdentifier: route, routeInfoList: [
        { tripSegmentID: 7, interpolationPointID: '0', routeInfos: row({ chargingStationInfo: { arrivalStateOfEnergy: 12, targetStateOfEnergy: 80 } }) },
        { tripSegmentID: 8, interpolationPointID: '0', routeInfos: row({ chargeStatus: { estimatedStateOfEnergy: 28 } }) }
    ] });
    assert.equal(probe.snapshot(route, trip([6, 7, 8]), true).stopSoc, null);
    assert.equal(probe.snapshot(route, trip([6, 7, 8]), true).destinationSoc, 28);
    callback({ routeIdentifier: route, routeInfoList: [{ tripSegmentID: 6, routeInfos:
        row({ chargeStatus: { estimatedStateOfEnergy: 40 } }) }] });
    assert.equal(probe.snapshot(route, trip([6, 7, 8]), true).stopSoc, 12);
    probe.snapshot(route, trip([7, 8]), true); await flush();
    callback({ routeIdentifier: route, routeInfoList: [
        { tripSegmentID: 7, interpolationPointID: '0', routeInfos: row({ chargingStationInfo: { arrivalStateOfEnergy: 12, targetStateOfEnergy: 80 } }) },
        { tripSegmentID: 8, interpolationPointID: '0', routeInfos: row({ chargeStatus: { estimatedStateOfEnergy: 28 } }) }
    ] });
    assert.deepEqual(probe.snapshot(route, trip([7, 8]), true), { source: 'bmw', destinationSoc: 28, stopSoc: 12, chargedSoc: 80 });
    callback({ routeIdentifier: { sessionID: 9, routeHandle: 1 }, routeInfoList: [{ tripSegmentID: 8, routeInfos: row({ chargeStatus: { estimatedStateOfEnergy: 99 } }) }] });
    assert.equal(probe.snapshot(route, trip([7, 8]), true).destinationSoc, 28);
    time += 30001; probe.snapshot(route, trip([7, 8]), true); await flush();
    assert.equal(probe.snapshot(route, trip([7, 8]), true).destinationSoc, null);
    const next = trip([7, 8]); next[0].tripDefinition.tripSegment[0].destinationStatus = 'PASSED';
    assert.equal(probe.snapshot(route, next, true), null); await flush();
    callback({ routeIdentifier: route, routeInfoList: [{ tripSegmentID: 7, routeInfos: row({ chargingStationInfo: { arrivalStateOfEnergy: 12, targetStateOfEnergy: 80 } }) }] });
    assert.equal(probe.snapshot(route, next, true).stopSoc, null);
    assert.equal(probe.snapshot(route, next, false), null); await flush();
    assert(stops.length >= 2);
});

test('BMW traffic follows the next active segment and separate deliveries preserve the energy predictions', async (t) => {
    let callback, time = 1000;
    const calls = [], probe = createEnergy({ now: () => time });
    t.after(() => probe.close());
    await probe.attach({ routeInfoUpdate: { async subscribe(fn) { callback = fn; return 1; }, async unsubscribe() {} },
        async requestRouteInfoUpdate(args) { calls.push(args); return { RequestRouteInfoError: 'NO_ERROR' }; },
        async stopRouteInfoUpdate() {}
    });
    assert.equal(trafficValue(trafficRow({ onrouteStatus: 'GREEN', delay: { timebase: 'SECONDS', duration: 0 } })), null);
    assert.equal(trafficValue(trafficRow({ roadBlocked: 'true', delay: { timebase: 'INVALID', duration: 8 } })), null);
    assert.equal(trafficValue(trafficRow({ onrouteStatus: 'RED',
        trafficSituationValidation: { trafficSituation: 'FREE_FLOW_TRAFFIC' } })).status, 'heavy');
    assert.equal(trafficValue(trafficRow({
        trafficSituationValidation: { trafficSituation: 'INVALID', trafficSituationComparison: 5 } })), null);
    probe.snapshot(route, trip([6, 8]), true); await flush();
    assert.deepEqual(calls[0].routeInfoKeyList, ['CHARGING_INFO', 'TRAFFIC_STATUS']);
    const emit = (tripSegmentID, routeInfos, routeIdentifier = route, interpolationPointID = 0) =>
        callback({ routeIdentifier, routeInfoList: [{ tripSegmentID, routeInfos, interpolationPointID }] });
    emit(6, trafficRow({ roadBlocked: true }), { sessionID: 8, routeHandle: 2 });
    emit(6, trafficRow({ roadBlocked: true }), route, 5);
    emit(8, trafficRow({ roadBlocked: true }));
    assert.equal(probe.traffic(), undefined);
    emit(8, row({ chargeStatus: { estimatedStateOfEnergy: 26 } }));
    emit(6, trafficRow({ onrouteStatus: 'YELLOW', delay: { timebase: 'MINUTES', duration: 7 } }));
    assert.deepEqual(probe.traffic(), { key: '3:2', status: 'slow', delaySeconds: 420 });
    assert.equal(probe.snapshot(route, trip([6, 8]), true).destinationSoc, 26);
    probe.invalidateTraffic();
    assert.equal(probe.traffic(), undefined);
    assert.equal(probe.snapshot(route, trip([6, 8]), true).destinationSoc, 26);
    emit(6, trafficRow({ onrouteStatus: 'RED', trafficSituationValidation: { trafficSituation: 'QUEUING_TRAFFIC' } }));
    assert.deepEqual(probe.traffic(), { key: '3:2', status: 'heavy', delaySeconds: undefined, detail: 'queue' });
    emit(6, trafficRow({ trafficSituationValidation: { trafficSituation: 5 } }));
    assert.deepEqual(probe.traffic(), { key: '3:2', status: 'heavy', delaySeconds: undefined, detail: 'jam' });
    time += 30001;
    assert.equal(probe.traffic(), undefined);
    emit(6, trafficRow({ roadBlocked: true, trafficSituationValidation: { trafficSituation: 5 } }));
    assert.deepEqual(probe.traffic(), { key: '3:2', status: 'blocked', delaySeconds: undefined });
    probe.snapshot(route, trip([8]), true);
    assert.equal(probe.traffic(), undefined);
});

test('BMW detailed traffic fills missing severity and only reports an activated trip segment', async t => {
    const detail = trafficSituation => ({ trafficSituationValidation: { trafficSituation } });
    const classify = info => trafficValue(trafficRow(info));
    assert.equal(classify(detail('HEAVY_TRAFFIC')).status, 'heavy');
    assert.equal(classify(detail(3)).status, 'slow');
    assert.equal(classify({ onrouteStatus: 'RED', ...detail(3) }).status, 'heavy');
    assert.deepEqual(classify({ onrouteStatus: 'GREEN', ...detail('FREE_FLOW_TRAFFIC') }), { status: 'free' });
    assert.equal(classify({ ...detail(1), delay: { timebase: 'SECONDS', duration: 40 } }).status, 'delay');
    assert.equal(classify({ ...detail(1), roadBlocked: true }).status, 'blocked');
    assert.equal(classify(detail(0)), null);

    let emit;
    const probe = createEnergy();
    t.after(() => probe.close());
    await probe.attach({ routeInfoUpdate: { async subscribe(fn) { emit = fn; return 1; }, async unsubscribe() {} },
        async requestRouteInfoUpdate() { return { RequestRouteInfoError: 'NO_ERROR' }; }, async stopRouteInfoUpdate() {} });
    const current = trip([6, 8]), [later, active] = current[0].tripDefinition.tripSegment;
    later.destinationStatus = 'UPCOMING';
    active.destinationStatus = 2;
    probe.snapshot(route, current, true); await flush();
    emit({ routeIdentifier: route, routeInfoList: [
        { tripSegmentID: 6, routeInfos: trafficRow({ roadBlocked: true }) },
        { tripSegmentID: 8, routeInfos: trafficRow({ onrouteStatus: 'GREEN', ...detail('FREE_FLOW_TRAFFIC') }) }
    ] });
    assert.deepEqual(probe.traffic(), { key: '3:2', status: 'free' });
    active.destinationStatus = 'UPCOMING';
    probe.snapshot(route, current, true);
    assert.equal(probe.traffic(), undefined);
});

test('a failed optional traffic request falls back to charging data for the current route', async (t) => {
    const calls = [], cancelled = [], probe = createEnergy();
    t.after(() => probe.close());
    let notify;
    await probe.attach({ routeInfoUpdate: { async subscribe(fn) { notify = fn; return 1; }, async unsubscribe() {} },
        async requestRouteInfoUpdate(args) {
            calls.push(args.routeInfoKeyList);
            if (args.routeInfoKeyList.includes('TRAFFIC_STATUS')) throw Error('timeout');
            return { RequestRouteInfoError: 'NO_ERROR' };
        },
        async stopRouteInfoUpdate(args) { cancelled.push(args.routeIdentifier); }
    });
    probe.snapshot(route, trip([8]), true); await flush();
    assert.deepEqual(calls, [['CHARGING_INFO', 'TRAFFIC_STATUS'], ['CHARGING_INFO']]);
    assert.deepEqual(cancelled, [route]);
    notify({ routeIdentifier: route, routeInfoList: [
        { tripSegmentID: 8, routeInfos: trafficRow({ roadBlocked: true }).concat(row({ chargeStatus: { estimatedStateOfEnergy: 25 } })) }
    ] });
    assert.equal(probe.traffic(), undefined);
    assert.equal(probe.snapshot(route, trip([8]), true).destinationSoc, 25);
});

test('hiding while BMW accepts an energy request releases only that read subscription', async () => {
    let resolve, stopped = 0, unsubscribed = 0;
    const probe = createEnergy();
    await probe.attach({ routeInfoUpdate: { async subscribe() { return 9; }, async unsubscribe(id) { assert.equal(id, 9); unsubscribed++; } },
        requestRouteInfoUpdate() { return new Promise((r) => { resolve = r; }); },
        async stopRouteInfoUpdate(args) { assert.deepEqual(args.routeIdentifier, route); stopped++; }
    });
    probe.snapshot(route, trip([1]), true);
    const closing = probe.close(); resolve({ RequestRouteInfoError: 'NO_ERROR' }); await closing;
    assert.equal(stopped, 1); assert.equal(unsubscribed, 1);
});

test('energy bar draws BMW arrival including zero, no demo forecast, and removes it when guidance stops', () => {
    const labels = [], cv = new Proxy({ text(v) { labels.push(v); }, textWidth: (s, size) => String(s).length * size * .45 }, { get: (o, k) => o[k] || (() => {}) });
    const data = { energy: ['Ahora', 'En la parada', 'Tras recarga', 'En destino'].map((label) => ({ label, soc: 88, range: 400 })),
        diagnostics: true, navigation: { state: 'active', destinations: [], energy: { source: 'bmw', destinationSoc: 0, stopSoc: null, chargedSoc: null } } };
    drawHome(cv, { selected: 0, article: 0 }, 0, data, () => 1, 1000);
    assert(labels.includes('0%')); assert(labels.includes('En destino')); assert(!labels.includes('En la parada'));
    assert(!labels.includes('88%')); assert(!labels.includes('400 km'));
    labels.length = 0; data.navigation.state = 'inactive';
    drawHome(cv, { selected: 0, article: 0 }, 0, data, () => 1, 1000);
    assert(!labels.includes('0%')); assert(!labels.includes('En destino'));
    const frame = { version: 1, at: 1, state: 'active', theme: 'auto', route: null, destinations: [], destinationsKnown: true,
        segments: [], electricRouting: true, energy: { source: 'bmw', destinationSoc: 101, stopSoc: null, chargedSoc: null } };
    assert.equal(validate(frame), false); frame.energy.destinationSoc = 0; assert.equal(validate(frame), true);
});

test('energy titles and values share a single baseline and retain the full current readings', () => {
    const labels = [];
    const recorder = new Recorder(1960, 520);
    const canvas = new Proxy({
        text(value, x, y, size) {
            if (x >= energyBar.x && x < energyBar.x + energyBar.w && y >= energyBar.y && y < energyBar.y + energyBar.h)
                labels.push({ value, x, y, size });
        },
        textWidth: recorder.textWidth.bind(recorder)
    }, { get: (obj, key) => obj[key] || (() => {}) });
    const data = { energy: ['Ahora', 'En la parada', 'Tras recarga', 'En destino'].map((label) => ({ label, soc: 99.5, range: 4094 })),
        navigation: { state: 'active', theme: 'day', points: [], segments: [], destinations: [{ charging: true }],
            energy: { source: 'bmw', stopSoc: 18, chargedSoc: 100, destinationSoc: 42 } } };
    drawHome(canvas, { selected: 0, article: 0 }, 0, data, () => 1, 1000);
    for (const value of ['99,5%', '4094 km', 'En la parada', 'Tras recarga', 'En destino', '18%', '100%', '42%']) {
        assert(labels.some((label) => label.value === value), value);
    }
    assert(!labels.some((label) => label.value === 'Ahora'));
    assert.equal(new Set(labels.map((label) => label.y)).size, 1);
    assert.equal(new Set(labels.map((label) => label.size)).size, 1);
});
