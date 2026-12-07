'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { chooseStop, energyProfile, evaluate, hasCompatibleData, searchCorridor, routeMetrics } = require('../../apps/javi_carlauncher/navegacion-carga');
const { createActions, contracts } = require('../../apps/javi_carlauncher/navegacion-acciones');
const origin = { latitude: 40, longitude: -3 };
const car = energyProfile({ origin, availableWh: 28000, capacityWh: 80000, kwh100: 20, temperature: 23 });
const location = (name, longitude) => ({ name, latitude: 40, longitude,
    address: { optionPOILocation: { name, latitude: 40, longitude, coordinatesValid: true } } });
const target = location('Destino', -1);
const sameSide = Object.assign(location('Mismo sentido', -2.35), { details: ['Conector · Combo 2', 'Potencia (kW) · 125'] });
const otherSide = Object.assign(location('Otro sentido', -2.34), { details: ['CCS2', 'Potencia · 150 kW'] });
const leg = (km, min) => ({ metres: km * 1000, seconds: min * 60 });
const row = (id, right) => ({ poiID: { id }, sideOfRoute: { isOnRightSideOfRoute: right } });
const settings = {
    car, route: { sessionID: 1, routeHandle: 1 }, stops: [target], baseLegs: [leg(200, 125)],
    reserve: 10, finalReserve: 15, minPower: 100, live: () => true
};

test('uses the fastest onward itinerary and retains only its private BMW route', async () => {
    const released = [], attempted = [];
    const result = await chooseStop({ ...settings, find: async () => [row(2, false), row(1, true), row(3, true)],
        details: async r => r.poiID.id === 1 ? sameSide : r.poiID.id === 2 ? otherSide :
            { ...location('Solo alterna', -2.3), details: ['Tipo 2', '22 kW'] },
        trial: async stops => {
            const id = stops[0] === sameSide ? 1 : 2;
            attempted.push(id);
            return { owner: id, legs: id === 1 ? [leg(77, 42), leg(127, 85)] : [leg(98, 56), leg(141, 91)] };
        },
        discard: async owner => released.push(owner) });
    assert.deepEqual(attempted, [1, 2]);
    assert.deepEqual(released, [2]);
    assert.equal(result.owner, 1);
    assert.equal(result.status, 'ready');
    assert.equal(result.estimate.itinerary[0].name, sameSide.name);
    assert(result.estimate.itinerary[0].arrivalSoc >= 10);
    assert(result.estimate.itinerary[1].arrivalSoc >= 15);
    assert(result.estimate.itinerary[0].chargeSeconds > 0);
});

test('applies verified CCS2 power and reachability before suggesting any stop', async () => {
    assert.equal(hasCompatibleData(['CCS2', '150 kW', 'Operador · Prueba'], 100), 150);
    assert.equal(hasCompatibleData(['Tipo 2', '150 kW'], 0), null);
    assert.equal(hasCompatibleData(['CCS2', 'Potencia (kW) · 75'], 100), null);
    assert.equal(hasCompatibleData(['CCS2', '11 kW'], 0), 11);
    assert.equal(hasCompatibleData(['CCS2', '11 kW'], 11), 11);
    assert.equal(hasCompatibleData(['CCS2', '11 kW'], 22), null);
    assert.equal(hasCompatibleData(['CCS2', '200 kW'], 200), 200);
    assert.equal(hasCompatibleData(['CCS2', '11 kW AC'], 0), null);
    assert.equal(hasCompatibleData(['CCS2'], 0), null);
    const released = [];
    const result = await chooseStop({ ...settings, find: async () => [row(1, true)], details: async () => sameSide,
        trial: async () => ({ owner: 7, legs: [leg(160, 97), leg(80, 46)] }), discard: async owner => released.push(owner) });
    assert.equal(result.status, 'no-stop');
    assert.deepEqual(released, [7]);
});

test('a short trip stays direct and a cold battery increases estimated charge time', async () => {
    const direct = await chooseStop({ ...settings, baseLegs: [leg(50, 33)], find() { assert.fail('unexpected charger search'); } });
    assert.equal(direct.status, 'safe');
    const station = { ...sameSide, localCharge: { powerKw: 150, details: [] } };
    const heat = evaluate(car, [station, target], [leg(77, 42), leg(127, 85)], 10, 15);
    const cold = evaluate({ ...car, temperature: 9 }, [station, target], [leg(77, 42), leg(127, 85)], 10, 15);
    assert(cold.seconds > heat.seconds);
    assert(cold.itinerary[1].arrivalSoc >= 15);
});

function event() {
    const receivers = new Set();
    return { async subscribe(f) { receivers.add(f); return f; }, async unsubscribe(f) { receivers.delete(f); },
        emit(data) { receivers.forEach(f => f(data)); }, count() { return receivers.size; } };
}
test('search attaches the preview route, filters foreign lists and tears down its session', async () => {
    const resultList = event(), searchStatus = event(), ordered = [];
    const p = { resultList, searchStatus };
    const invoke = async (_, method, a) => {
        ordered.push([method, a]);
        if (method === 'createPOISearchSession') return { sessionID: 8 };
        if (method === 'createViewByIndex') {
            searchStatus.emit({ sessionID: 8, searchState: { searchStatus: 'FINISHED' } });
            for (const id of [9, 8]) resultList.emit({ viewUpdateInfo: { viewId: { listname: String(id), view: 4 } },
                resultList: { sessionID: id, poiResultElement: [row(id, true)] } });
            return { view: { listname: '8', view: 4 } };
        }
        return {};
    };
    for (const method of ['destroyView', 'cancelPOISearch', 'deletePOISearchSession'])
        p[method] = async a => invoke(p, method, a);
    const result = await searchCorridor(p, [5], settings.route, invoke, () => true);
    assert.deepEqual(result.map(r => r.poiID.id), [8]);
    assert(ordered.some(([m, args]) => m === 'setRoute' && args.routeIdentifier === settings.route));
    assert.deepEqual(ordered.slice(-3).map(([m]) => m), ['destroyView', 'cancelPOISearch', 'deletePOISearchSession']);
    assert.equal(resultList.count() + searchStatus.count(), 0);
});

test('the map reads local BMW POIs without taking the foreground search or guidance session', async () => {
    const resultList = event(), searchStatus = event(), calls = [], categories = new Map();
    const category = id => ({ id: String(id), sourceId: 1 });
    let next = 11, clock = 100000, holdDetail, pendingDetail;
    const poi = { resultList, searchStatus,
        async createPOISearchSession() { return { sessionID: next++ }; },
        async setCCPLocation({ sessionID }) { calls.push(['location', sessionID]); return {}; },
        async setCategories({ sessionID, categoryList }) { categories.set(sessionID, categoryList[0]); return {}; },
        async setSearchConfiguration(args) { assert.equal(args.searchRadius, 2500); return {}; },
        async startPOISearch() { return {}; },
        async createViewByIndex({ list }) {
            const sessionID = Number(list.listname), view = { ...list, view: sessionID + 10 };
            const categoryId = Number(categories.get(sessionID).id);
            const rows = [{ poiName: 'POI ' + categoryId, poiID: category(100 + categoryId) }];
            resultList.emit({ viewUpdateInfo: { viewId: view }, resultList: { sessionID: 99, poiResultElement: [] } });
            resultList.emit({ viewUpdateInfo: { viewId: view }, resultList: { sessionID, poiResultElement: rows } });
            searchStatus.emit({ sessionID, searchState: { searchStatus: 'FINISHED' } });
            return { view };
        },
        async destroyView() {}, async cancelPOISearch() {},
        async deletePOISearchSession({ sessionID }) { calls.push(['deleted', sessionID]); },
        async getPOIDetail() {
            if (holdDetail) await new Promise(resolve => { pendingDetail = resolve; });
            return { validatedLocation: location('BMW', -3.001).address };
        }
    };
    const catalog = { specialCategoryList: { async getValue() { return [{ type: 1, categories: [{ categoryId: category(8) }] }]; } },
        visibleCategories: { async getValue() { return [category(8), category(9)]; } } };
    const actions = createActions({ buildAndInitTypedProxy: async name => {
        if (name === contracts.poi.name) return poi;
        assert.equal(name, contracts.categories.name); return catalog;
    } }, { now: () => clock });
    await actions.command({ action: 'map-pois', origin });
    const value = actions.snapshot();
    assert.equal(value.request, 0); assert.equal(value.busy, false); assert.deepEqual(value.results, []);
    assert.deepEqual(value.mapPois.items.map(item => [item.id, item.type]), [['1:108', 'parking'], ['1:109', 'poi']]);
    assert.deepEqual(calls, [['location', 11], ['deleted', 11], ['location', 12], ['deleted', 12]]);
    await actions.command({ action: 'select-map-poi', id: '1:108', request: 1 });
    assert.equal(actions.snapshot().selected.address.optionPOILocation.longitude, -3.001);
    assert.equal(actions.snapshot().status, 'detail');
    holdDetail = true; clock += 9000;
    const later = actions.command({ action: 'map-pois', origin: { ...origin, longitude: -3.1 } });
    while (!pendingDetail) await new Promise(setImmediate);
    await actions.command({ action: 'stop-map-pois' });
    pendingDetail(); await later;
    assert.equal(actions.snapshot().mapPois, value.mapPois);
    assert.equal(resultList.count() + searchStatus.count(), 0);
    await actions.stop();
});

test('BMWLauncher plans off the active route and applies the winning session only on explicit start', async t => {
    let next = 1, active, selected;
    const trialDefinitions = new Map(), requested = [], released = [];
    const report = event(), poiResults = event(), poiStatus = event();
    const routing = {
        userCommonOptions: { async getValue() { return { routePreferences: [], eRoutePreference: {
            eRoutesOn: true, minSoCAtFinalDestination: 15, minSoCAtChargingStation: 10
        } }; } },
        async createRoutingSession(args) { const id = next++; trialDefinitions.set(id, args.tripDefinition); return { sessionID: id }; },
        async calculateRoute({ sessionID }) { return { routeIdentifier: { sessionID, routeHandle: 1 } }; },
        routeSummary: { async getValue() { return [...trialDefinitions.keys()].map(sessionID => ({ sessionID, routeSummaryElementList: [{
            validity: true, routeIdentifier: { routeHandle: 1 }, routeStatus: { routeCalculationStatus: { calculationProgress: 'ROUTE_FULLY_AVAILABLE' } }
        }] })); } },
        async getTripDefinition({ sessionID }) { return { tripDefinition: trialDefinitions.get(sessionID) }; },
        async deleteSession({ sessionID }) { released.push(sessionID); return {}; }
    };
    const trips = {
        routeInfoUpdate: report,
        currentTrips: { async getValue() { return active ? [{ active: true, routeIdentifer: active,
            tripDefinition: trialDefinitions.get(active.sessionID) }] : []; } },
        async requestRouteInfoUpdate(args) {
            const defs = trialDefinitions.get(args.routeIdentifier.sessionID);
            const lengths = defs.tripSegment.length > 1 ? [77000, 127000] : [200000];
            report.emit({ routeIdentifier: args.routeIdentifier, routeInfoList: lengths.map((m, i) => ({
                tripSegmentID: i + 1, routeInfos: [{ key: 'ROUTE_INFO', value: { sectionInfo: {
                    length: { rawLengthMeter: m }, duration: { duration: m / 22, timebase: 'SECONDS' }
                } } }]
            })) });
            return {};
        },
        async stopRouteInfoUpdate() { return {}; }
    };
    const poi = { resultList: poiResults, searchStatus: poiStatus,
        async createPOISearchSession() { return { sessionID: 88 }; },
        async setRoute(args) { requested.push(args.routeIdentifier); return {}; },
        async setCategories() { return {}; }, async setSearchConfiguration() { return {}; }, async startPOISearch() { return {}; },
        async createViewByIndex() {
            const view = { listname: '88', view: 0 };
            poiResults.emit({ viewUpdateInfo: { viewId: view }, resultList: { sessionID: 88,
                poiResultElement: [{ ...row(31, true), poiName: sameSide.name }] } });
            poiStatus.emit({ sessionID: 88, searchState: { searchStatus: 'FINISHED' } });
            return { view };
        },
        async getPOIDetail() { return { address: selected.address,
            detail: { details: selected.details.map(stringValue => ({ isDisplayable: true, value: { stringValue } })) } }; },
        async destroyView() { return {}; }, async cancelPOISearch() { return {}; }, async deletePOISearchSession() { return {}; }
    };
    const categories = { specialCategoryList: { async getValue() { return [{ type: 'CHARGING_STATION', categories: [{ categoryId: 5 }] }]; } } };
    const guidance = { async startGuidance(args) { active = args.route; return {}; },
        async startGuidance2(args) {
            assert.deepEqual(args.startGuidanceInfo, { startGuidanceReason: 'TRIP_MODIFICATION', startGuidanceCaller: 'APP' });
            active = args.route; return {};
        } };
    const mock = { routing, trips, poi, categories, guidance };
    const api = createActions({ async buildAndInitTypedProxy(name) { return mock[Object.keys(mock).find(key => contracts[key].name === name)]; } });
    t.after(() => api.stop());
    selected = Object.assign({}, sameSide, { details: ['CCS2', '11 kW'] });
    await api.command({ action: 'restore', request: 1, bookmark: target });
    const sample = { origin, capacityWh: 80000, availableWh: 28000, kwh100: 20, temperature: 22 };
    await api.command({ action: 'route', request: 2, energy: sample, preferences: { arrival: 15, minPower: 0, operator: 'Antiguo' } });
    assert.equal(api.snapshot().plan.chargeStatus, 'ready');
    assert.equal(api.snapshot().stops[0].charging, true);
    assert.equal(api.snapshot().stops[0].powerKw, 11);
    assert.equal(active, undefined);
    assert.deepEqual(requested, [{ sessionID: 1, routeHandle: 1 }]);
    assert.deepEqual(released, [1]);
    await api.command({ action: 'start', request: 3 });
    assert.deepEqual(active, { sessionID: 2, routeHandle: 1 });
    assert.equal(api.snapshot().managed.key, '2:1');
    await api.command({ action: 'charge-replan', request: 4, routeKey: '2:1', reason: 'high',
        energy: { ...sample, availableWh: 77000 }, preferences: { arrival: 15 } });
    assert.equal(api.snapshot().plan.replacement, true);
    assert.equal(api.snapshot().stops.length, 1);
    assert.equal(active.sessionID, 2);
    assert(!released.includes(2));
    await api.command({ action: 'start', request: 5 });
    assert.equal(active.sessionID, 3);
    assert(released.includes(2));
});

test('preview metrics use the legacy per-segment event when Routing2 has no usable data', async () => {
    const route = { sessionID: 41, routeHandle: 3 };
    const notifications = event(), calls = [];
    const legacy = { routeInfoUpdateForTripSegments: notifications,
        async requestRouteInfoUpdateForTripSegments(args) {
            assert.deepEqual(args.routeIdentifier, route);
            const row = { tripSegmentID: 1, routeInfoList: [{ key: 'ROUTE_INFO', value: { sectionInfo: {
                length: { rawLengthMeter: 26000 }, duration: { timebase: 'MINUTES', duration: 18 }
            } } }] };
            notifications.emit({ routeIdentifier: { ...route, routeHandle: 4 }, routeInfoSegmentList: [row] });
            notifications.emit({ routeIdentifier: route, routeInfoSegmentList: [row] });
            return {};
        },
        async stopRouteInfoUpdateForTripSegments() { calls.push('stop'); return {}; } };
    const result = await routeMetrics({}, { route, p: legacy }, 1, (p, method, args) => p[method](args));
    assert.deepEqual(result.get(1), { metres: 26000, seconds: 1080 });
    assert.deepEqual(calls, ['stop']);
    assert.equal(notifications.count(), 0);
});
