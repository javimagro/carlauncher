'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createActions, contracts, tripDefinition, routeOptions } = require('../../apps/javi_carlauncher/navegacion-acciones');
const { createNavigation, distance } = require('../../native/javi-carlab/navigation-model');
const scene = require('../../native/javi-carlab/navigation-scene');
const { instruction } = require('../../apps/javi_carlauncher/navegacion-indicaciones');
const { world, geo, project, fit, clipSegment, createMap } = require('../../native/javi-carlab/navigation-map');
const { createNavigationUI } = require('../../native/javi-carlab/navigation-ui');
const { controls, searchMessage } = require('../../native/javi-carlab/navigation-panels');
const { Recorder } = require('../../native/javi-carlab/vendor/kit_record');
const { map } = require('../../native/javi-carlab/drivehub-state');
const flush = () => new Promise((resolve) => setImmediate(resolve));
const address = { optionPOILocation: { coordinatesValid: true, heightValid: false, latitude: 40.4168, longitude: -3.7038, name: 'Museo de prueba', naviLocation: { opaque: 'kept' } } };
const defaults = { costModel: 'FASTEST', routePreferences: [{ type: 'FERRIES', action: 'AVOID' }], detourPreference: 'AUTOMATIC',
    eRoutePreference: { eRoutesOn: true, minSoCAtChargingStation: 10, minSoCAtFinalDestination: 10, preferBmwChargingStations: false } };
function fixture(options) {
    const calls = [], events = {}, proxies = {}; let time = 0, session = 10, definition;
    function event(name) { return { subscribe: async (fn) => { events[name] = fn; return name; }, unsubscribe: async () => { delete events[name]; calls.push(['unsubscribe', name]); } }; }
    Object.keys(contracts).forEach((key) => {
        const p = { dispose: async () => calls.push(['dispose', key]) };
        (contracts[key].methods || []).forEach((m) => p[m] = async (args) => { calls.push([m, args]); return { GenericError: 0 }; });
        (contracts[key].broadcasts || []).forEach((b) => p[b] = event(key + '.' + b));
        proxies[key] = p;
    });
    for (const key of ['search', 'poi']) {
        const p = proxies[key];
        p[key === 'poi' ? 'createPOISearchSession' : 'createSession'] = async () => ({ NoMoreHandlesError: 0, sessionID: ++session });
        p.createViewByIndex = async (args) => { calls.push(['createViewByIndex', args]); return { ListError: 0, view: Object.assign({ view: 1 }, args.list) }; };
    }
    proxies.search.getValidatedLocation = async () => ({ InvalidListKey: 0, address });
    proxies.poi.getPOIDetail = async () => ({ POIDetailError: 0, validatedLocation: address, detail: { telefonNumber: '900 000 000' } });
    proxies.categories.specialCategoryList = { getValue: async () => [{ type: 'CHARGING_STATION', categories: [{ categoryId: { id: '98765432123456789', sourceId: 1 } }] }] };
    proxies.routing.userCommonOptions = { getValue: async () => defaults };
    proxies.routing.routeSummary = { getValue: async () => [{ sessionID: 80, routeSummaryElementList: [{ validity: true,
        routeIdentifier: { sessionID: 80, routeHandle: 3 }, routeStatus: { routeCalculationStatus: { calculationProgress: 'ROUTE_FULLY_AVAILABLE' } } }] }] };
    proxies.routing.createRoutingSession = async (args) => { calls.push(['createRoutingSession', args]); definition = args.tripDefinition; return { CreateRoutingSessionError: 0, sessionID: 80 }; };
    proxies.routing.calculateRoute = async (args) => { calls.push(['calculateRoute', args]); return { CalculateRouteError: 0, routeIdentifier: { sessionID: 80, routeHandle: 3 } }; };
    proxies.routing.getTripDefinition = async () => ({ GenericRouteSessionError: 0, tripDefinition: definition });
    proxies.trips.currentTrips = { getValue: async () => [] };
    const builders = { buildAndInitTypedProxy: async (name) => proxies[Object.keys(contracts).find((k) => contracts[k].name === name)] };
    const engine = createActions(builders, Object.assign({ now: () => time, sleep: async (n) => { time += n; } }, options));
    function results(poi, id) {
        const sessionID = id || session;
        const row = { key: 3, poiName: 'Museo de prueba', type: 'POI', poiID: { id: '123', sourceId: 1 }, distanceToPOI: { unit: 'KM', displayLength: 1.2, rawLengthMeter: 1200 } };
        events[(poi ? 'poi' : 'search') + '.resultList']({ viewUpdateInfo: { viewId: { listname: String(sessionID), view: 1 } },
            resultList: poi ? { sessionID, poiResultElement: [row] } : { resultListElements: [row] } });
    }
    return { engine, events, calls, proxies, results, advance(n) { time += n; } };
}
async function select(f) { await f.engine.command({ request: 1, action: 'search', query: 'Museo' }); f.results(); await f.engine.command({ request: 2, action: 'select', id: '11:3' }); }

test('SDK methods without inputs receive no parameter object as their timeout', async () => {
    for (const poi of [false, true]) {
        const f = fixture(), p = f.proxies[poi ? 'poi' : 'search'];
        let received;
        p[poi ? 'createPOISearchSession' : 'createSession'] = async function (timeoutMs) {
            received = Array.from(arguments);
            if (timeoutMs !== undefined && typeof timeoutMs !== 'number') throw new Error('INVALID_TIMEOUT');
            return { sessionID: 11, NoMoreHandlesError: 0 };
        };
        await f.engine.command({ request: 1, action: poi ? 'chargers' : 'search', query: 'Calle Mayor' });
        assert.deepEqual(received, []);
        assert.equal(f.engine.snapshot().error, '');
        f.results(poi, 11);
        assert.equal(f.engine.snapshot().results.length, 1);
        await f.engine.stop();
    }
});

test('parking uses the BMW parking category and resolves coordinates without classifying results as chargers', async () => {
    const f = fixture();
    const parking = { id: '11223344556677889', sourceId: 1 };
    f.proxies.categories.specialCategoryList.getValue = async () => [
        { type: 'CHARGING_STATION', categories: [{ categoryId: { id: '9', sourceId: 1 } }] },
        { type: 1, categories: [{ categoryId: parking }] }
    ];
    await f.engine.command({ request: 1, action: 'parking' });
    assert.deepEqual(f.calls.find(([m]) => m === 'setCategories')[1].categoryList, [parking]);
    assert.equal(f.calls.find(([m]) => m === 'setSearchConfiguration')[1].searchRadius, 6000);
    f.results(true);
    await flush();
    const [result] = f.engine.snapshot().results;
    assert.equal(result.type, 'parking');
    assert.equal(result.positionState, 'ready');
    await f.engine.command({ request: 2, action: 'select', id: result.id });
    assert.equal(f.engine.snapshot().selected.type, 'parking');
    await f.engine.stop();
    assert(f.calls.some(([m]) => m === 'deletePOISearchSession'));
});

test('search cleanup uses the SDK shutdown after deleting owned views and sessions', async () => {
    const f = fixture();
    delete f.proxies.search.dispose;
    f.proxies.search.shutdown = async () => f.calls.push(['shutdown', 'search']);
    await f.engine.command({ request: 1, action: 'search', query: 'Museo' });
    await f.engine.stop(); await f.engine.stop();
    const shut = f.calls.findIndex(([method]) => method === 'shutdown');
    assert(shut > f.calls.findIndex(([method]) => method === 'destroyView'));
    assert(shut > f.calls.findIndex(([method]) => method === 'deleteSession'));
    assert(shut > f.calls.findIndex(([method]) => method === 'unsubscribe'));
    assert.equal(f.calls.filter(([method]) => method === 'shutdown').length, 1);
});

test('a late SDK proxy is shut down once when closing before session creation', async () => {
    let resolveProxy, shutdowns = 0, creations = 0;
    const engine = createActions({ buildAndInitTypedProxy: () => new Promise((resolve) => { resolveProxy = resolve; }) });
    const pending = engine.command({ request: 1, action: 'search', query: 'Museo' });
    await flush(); engine.stop();
    resolveProxy({ shutdown: async () => { shutdowns++; }, createSession: async () => { creations++; return { sessionID: 11 }; } });
    await pending; await engine.stop();
    assert.equal(creations, 0); assert.equal(shutdowns, 1);
});

test('SDK shutdown waits for pending list unsubscriptions to complete', async () => {
    const f = fixture(); let finishUnsubscribe, shutdowns = 0;
    f.proxies.search.shutdown = async () => { shutdowns++; };
    f.proxies.search.resultList.unsubscribe = () => new Promise((resolve) => { finishUnsubscribe = resolve; });
    await f.engine.command({ request: 1, action: 'search', query: 'Museo' });
    const stopped = f.engine.stop(); await flush();
    assert.equal(typeof finishUnsubscribe, 'function'); assert.equal(shutdowns, 0);
    finishUnsubscribe(); await stopped;
    assert.equal(shutdowns, 1);
});

test('confirming a written destination waits for BMW HAPTIC/FTS session configuration', async () => {
    const f = fixture(); let finishConfiguration, configuration;
    f.proxies.search.setConfiguration = (args) => {
        configuration = args;
        return new Promise((resolve) => { finishConfiguration = resolve; });
    };
    const pending = f.engine.command({ request: 1, action: 'search', query: 'Calle Mayor' });
    await flush();
    const frame = { version: 1, at: 100, controls: f.engine.snapshot(), state: 'inactive', theme: 'day',
        destinations: [], segments: [], electricRouting: null, destinationsKnown: true, route: null };
    const consume = require('../../native/javi-carlab/navigation-model').consume;
    assert.equal(consume(() => {})(Buffer.from(JSON.stringify(frame) + '\n')), true);
    assert.deepEqual(configuration, { sessionID: 11, searchConfigurations: {
        INPUTMETHOD: { stringParam: 'HAPTIC' }, FEATURE: { stringParam: 'FTS' }, USECASE: { stringParam: 'HMI-FTS' }
    } });
    assert.equal(f.calls.some(([method]) => method === 'startSearch'), false);
    finishConfiguration({ SetLocationError: 0 }); await pending;
    assert.equal(f.calls.find(([method]) => method === 'startSearch')[1].inputString, 'Calle Mayor');
    assert.equal(f.engine.snapshot().error, ''); await f.engine.stop();
});

test('rejected BMW text-search configuration releases its session without starting a search', async () => {
    const f = fixture();
    f.proxies.search.setConfiguration = async () => ({ SetLocationError: 'HANDLE_NOT_AVAILABLE' });
    await f.engine.command({ request: 1, action: 'search', query: 'Calle Mayor' });
    assert.equal(f.engine.snapshot().error, 'SetLocationError:HANDLE_NOT_AVAILABLE');
    assert.equal(f.calls.some(([method]) => method === 'startSearch'), false);
    assert.equal(f.calls.some(([method]) => method === 'createViewByIndex'), false);
    assert.equal(f.calls.some(([method, args]) => method === 'deleteSession' && args.sessionID === 11), true);
    await f.engine.stop();
});

test('BMW search owns its decimal session list, filters foreign results and preserves the validated location', async () => {
    const f = fixture();
    assert.equal(f.calls.length, 0);
    await f.engine.command({ request: 1, action: 'search', query: 'Museo' });
    assert.deepEqual(f.calls.find((c) => c[0] === 'createViewByIndex')[1], { list: { listname: '11' }, viewsize: 32, position: 0, policy: 'START', offset: 0 });
    f.results(false, 99); assert.equal(f.engine.snapshot().results.length, 0);
    f.results(); assert.equal(f.engine.snapshot().results[0].name, 'Museo de prueba');
    await f.engine.command({ request: 2, action: 'select', id: '11:3' });
    assert.equal(f.engine.snapshot().selected.latitude, 40.4168);
    await f.engine.command({ request: 3, action: 'route', preferences: { charging: true, arrival: 15 } });
    const segment = f.calls.find((c) => c[0] === 'createRoutingSession')[1].tripDefinition.tripSegment[0];
    assert.deepEqual(segment.destination, address); assert.equal(segment.routeOptions.eRoutePreference.minSoCAtFinalDestination, 15);
    assert.equal(f.calls.some((c) => c[0] === 'startGuidance'), false);
    await f.engine.stop(); assert.equal(f.calls.filter((c) => c[0] === 'deleteSession').length, 2);
});

test('adding from ETA preserves the active BMW destination and avoids copying past or automatic stops', async (t) => {
    const f = fixture(); t.after(() => f.engine.stop());
    await select(f);
    const command = { action: 'add-stop', activeRoute: true };
    await f.engine.command({ ...command, request: 3 });
    assert.equal(f.engine.snapshot().error, 'BMW_ACTIVE_TRIP_UNAVAILABLE');
    assert(!f.calls.some(([name]) => name === 'createRoutingSession'));

    const waypoint = poiAt(40.45), final = poiAt(40.5);
    function poiAt(latitude) { return { optionPOILocation: { ...address.optionPOILocation, latitude } }; }
    f.proxies.trips.currentTrips.getValue = async () => [{ active: true, tripDefinition: { tripSegment: [
        { destination: poiAt(40.42), destinationStatus: 'PASSED' },
        { destination: waypoint, destinationStatus: 'ACTIVATED' },
        { destination: poiAt(40.48), destinationStatus: 'UPCOMING', isERouteTripSegment: true },
        { destination: final, destinationStatus: 'UPCOMING' }
    ] } }];
    await f.engine.command({ ...command, request: 4 });
    const segments = f.calls.find(([name]) => name === 'createRoutingSession')[1].tripDefinition.tripSegment;
    assert.deepEqual(segments.map((segment) => segment.destination), [waypoint, address, final]);
    assert.equal(segments[2].destinationType, 'DESTINATION');
    assert(!f.calls.some(([name]) => name === 'startGuidance' || name === 'stopGuidance'));
});

test('charge search uses the vehicle category IDs and explicit view bounds, without text guessing', async () => {
    const f = fixture(); await f.engine.command({ request: 1, action: 'chargers' }); f.results(true);
    assert.equal(f.engine.snapshot().results[0].type, 'charger');
    assert.deepEqual(f.calls.find((c) => c[0] === 'setCategories')[1].categoryList, [{ id: '98765432123456789', sourceId: 1 }]);
    await f.engine.stop(); assert.equal(f.calls.some((c) => c[0] === 'deletePOISearchSession'), true);
});

test('visible BMW search results gain validated coordinates without serializing private addresses into every row', async () => {
    const f = fixture(); let pendingDetail, calls = 0;
    f.proxies.poi.getPOIDetail = () => { calls++; return new Promise((resolve) => { pendingDetail = resolve; }); };
    await f.engine.command({ request: 1, action: 'chargers' }); f.results(true); f.results(true);
    assert.equal(calls, 1);
    assert.equal(f.engine.snapshot().results[0].positionState, 'pending');
    const selection = f.engine.command({ request: 2, action: 'select', id: '11:3' });
    assert.equal(calls, 1, 'selection shares an in-flight lookup');
    pendingDetail({ POIDetailError: 0, validatedLocation: address, detail: {} });
    await selection; await flush();
    const row = f.engine.snapshot().results[0];
    assert.equal(row.latitude, address.optionPOILocation.latitude); assert.equal(row.positionState, 'ready');
    assert.equal(row.address, undefined); assert.equal(f.engine.snapshot().status, 'detail');
    assert.equal(f.engine.snapshot().selected.type, 'charger');
    assert.deepEqual(f.engine.snapshot().selected.address, address);
    await f.engine.stop();
});

test('background result lookup is bounded, ignores an old session and stops scheduling after close', async () => {
    const f = fixture(); const pending = []; let calls = 0;
    f.proxies.poi.getPOIDetail = () => { calls++; return new Promise((resolve) => pending.push(resolve)); };
    await f.engine.command({ request: 1, action: 'chargers' });
    const event = { viewUpdateInfo: { viewId: { listname: '11', view: 1 } }, resultList: { sessionID: 11,
        poiResultElement: Array.from({ length: 100 }, (_, i) => ({ key: i, poiName: 'Lugar', poiID: { id: String(i), sourceId: 1 } })) } };
    f.events['poi.resultList'](event); assert.equal(calls, 1); assert.equal(f.engine.snapshot().results.length, 32);
    await f.engine.command({ request: 2, action: 'search', query: 'Otra búsqueda' });
    pending.shift()({ POIDetailError: 0, validatedLocation: address }); await flush();
    assert.deepEqual(f.engine.snapshot().results, []); assert.equal(calls, 1);
    await f.engine.command({ request: 3, action: 'chargers' });
    event.viewUpdateInfo.viewId.listname = '13'; event.resultList.sessionID = 13;
    f.events['poi.resultList'](event); assert.equal(calls, 2);
    await f.engine.stop(); pending.shift()({ POIDetailError: 0, validatedLocation: address }); await flush();
    assert.equal(calls, 2);
});

test('a missing BMW coordinate is not replaced by the vehicle position and does not discard the result', async () => {
    const f = fixture(); f.proxies.poi.getPOIDetail = async () => ({ POIDetailError: 0, validatedLocation: { optionPOILocation: { coordinatesValid: false } } });
    await f.engine.command({ request: 1, action: 'chargers' }); f.results(true); await flush();
    const row = f.engine.snapshot().results[0]; assert.equal(row.positionState, 'unavailable'); assert.equal(row.latitude, undefined);
    assert.equal(row.name, 'Museo de prueba'); assert.equal(f.engine.snapshot().status, 'results');
    await f.engine.stop();
});

test('BMW POI completion uses SearchState.searchStatus, while FTS publishes the enum directly', async () => {
    const f = fixture();
    await f.engine.command({ request: 1, action: 'chargers' });
    f.events['poi.searchStatus']({ sessionID: 99, searchState: { searchStatus: 3 } });
    assert.equal(f.engine.snapshot().status, 'loading');
    f.events['poi.searchStatus']({ sessionID: 11, searchState: { searchStatus: 3,
        onlineSearchState: { onlineSearchStatus: 1, errorReason: 0 } } });
    assert.equal(f.engine.snapshot().status, 'results');
    f.advance(31000); assert.equal(f.engine.snapshot().error, '');
    assert.deepEqual(f.engine.snapshot().results, []);
    await f.engine.command({ request: 2, action: 'search', query: 'Calle Mayor' });
    f.events['search.searchStatus']({ sessionID: 12, searchState: 'FINISHED' });
    assert.equal(f.engine.snapshot().status, 'results');
    await f.engine.stop();
});

test('an initial empty BMW view stays loading until completion, and early results survive view creation', async () => {
    const f = fixture();
    f.proxies.poi.createViewByIndex = async (args) => {
        f.events['poi.resultList']({ viewUpdateInfo: { viewId: { listname: '11', view: 1 }, operation: 'DATA_CHANGED', positionInList: 0, positionInView: 0 },
            resultList: { sessionID: 11, poiResultElement: [] } });
        assert.equal(f.engine.snapshot().status, 'loading');
        f.results(true);
        return { ListError: 0, view: Object.assign({ view: 1 }, args.list) };
    };
    await f.engine.command({ request: 1, action: 'chargers' });
    assert.equal(f.engine.snapshot().results.length, 1);
    assert.equal(f.engine.snapshot().status, 'results');
    await f.engine.stop();
});

test('BMW list size distinguishes lost results from no matches and a destroyed view cannot revive', async () => {
    const f = fixture(); await f.engine.command({ request: 1, action: 'chargers' });
    function changed(operation, size, view) {
        f.events['poi.changedViewInfo']({ operation, list_update: { list: { listname: '11' }, size, views: 1 },
            view_update: { view: { listname: '11', view: view || 1 }, size } });
    }
    changed('DATA_CHANGED', 4);
    f.events['poi.searchStatus']({ sessionID: 11, searchState: { searchStatus: 'FINISHED' } });
    assert.equal(f.engine.snapshot().status, 'loading');
    f.advance(6000);
    f.events['poi.searchStatus']({ sessionID: 11, searchState: { searchStatus: 'FINISHED' } });
    assert.equal(f.engine.snapshot().error, 'BMW_LIST_NOT_RECEIVED');
    f.results(true); assert.equal(f.engine.snapshot().status, 'results'); assert.equal(f.engine.snapshot().error, '');
    changed('DESTROYED', 0, 2); assert.equal(f.engine.snapshot().status, 'results');
    changed('DESTROYED', 0); assert.equal(f.engine.snapshot().error, 'BMW_LIST_DESTROYED');
    changed('DATA_CHANGED', 4);
    f.results(true); f.events['poi.searchStatus']({ sessionID: 11, searchState: { searchStatus: 3 } });
    assert.equal(f.engine.snapshot().status, 'error'); assert.deepEqual(f.engine.snapshot().results, []);
    await f.engine.stop();
});

test('late BMW list and status events cannot replace the selected destination or route preview', async () => {
    const f = fixture(); await select(f);
    f.events['search.searchStatus']({ sessionID: 11, searchState: 3 }); f.results();
    assert.equal(f.engine.snapshot().status, 'detail');
    await f.engine.command({ request: 3, action: 'route' });
    f.events['search.searchStatus']({ sessionID: 11, searchState: 3 }); f.results();
    assert.equal(f.engine.snapshot().status, 'preview');
    await f.engine.stop();
});

test('failed recalculation clears a previous preview instead of exposing a deleted route', async () => {
    const f = fixture(); await select(f); await f.engine.command({ request: 3, action: 'route' });
    assert(f.engine.snapshot().plan);
    f.proxies.routing.calculateRoute = async () => ({ CalculateRouteError: 'INVALID_TRIP' });
    await f.engine.command({ request: 4, action: 'recalculate' });
    assert.equal(f.engine.snapshot().status, 'error'); assert.equal(f.engine.snapshot().plan, null);
    await f.engine.stop();
});

test('preview waits for BMW calculation, starts only on command, and hiding preserves active guidance', async () => {
    const f = fixture(); await select(f); await f.engine.command({ request: 3, action: 'route' });
    assert.equal(f.engine.snapshot().status, 'preview');
    f.events['routing.routeInfoUpdate']({ routeInfoList: [{ routeIdentifier: { sessionID: 80, routeHandle: 3 }, routeInfos: [{ key: 'ROUTE_INFO', value: { sectionInfo: {
        length: { unit: 'KM', displayLength: 50.4, rawLengthMeter: 50400 }, duration: { timebase: 'SECONDS', duration: 2399 } } } }] }] });
    assert.equal(f.engine.snapshot().plan.metres, 50400);
    await f.engine.command({ request: 4, action: 'start' }); assert.equal(f.engine.snapshot().status, 'guiding');
    await f.engine.command({ request: 4, action: 'start' });
    assert.equal(f.calls.filter((c) => c[0] === 'startGuidance').length, 1);
    await f.engine.stop();
    assert.equal(f.calls.some((c) => c[0] === 'stopGuidance'), false);
    assert.equal(f.calls.some((c) => c[0] === 'deleteSession' && c[1].sessionID === 80), false);
});

test('validated calculated geometry reaches the route panel while guidance is still inactive', async () => {
    const origin = { latitude: 40.4068, longitude: -3.7038 }, final = address.optionPOILocation;
    const metres = Math.round(distance(origin, final));
    const query = (route, offsets) => ({ route, points: offsets.map(offset => ({
        latitude: final.latitude + offset / metres * (origin.latitude - final.latitude), longitude: final.longitude
    })) });
    for (const change of ['none', 'foreign', 'closed']) {
        let reply;
        const f = fixture({ previewQuery: (route, offsets) => new Promise(resolve => {
            reply = () => resolve(query(change === 'foreign' ? { sessionID: 81, routeHandle: route.routeHandle } : route, offsets));
        }) });
        await select(f);
        await f.engine.command({ request: 3, action: 'route', origin });
        f.events['routing.routeInfoUpdate']({ routeInfoList: [{ routeIdentifier: { sessionID: 80, routeHandle: 3 }, routeInfos: [{
            key: 'ROUTE_INFO', value: { sectionInfo: { length: { rawLengthMeter: metres }, duration: { timebase: 'SECONDS', duration: 80 } } }
        }] }] });
        await flush();
        assert.equal(typeof reply, 'function');
        if (change === 'closed') await f.engine.command({ request: 4, action: 'cancel' });
        reply();
        await flush();
        const controls = f.engine.snapshot(), model = createNavigation();
        model.receive({ at: 1000, state: 'inactive', route: null, segments: [], controls }, 1000);
        const nav = model.snapshot(1000);
        const route = scene.routePoints({ nav, controls, panel: 'route' });
        if (change === 'none') {
            assert.equal(controls.status, 'preview');
            assert.equal(nav.state, 'inactive');
            assert(route.length > 10);
            assert.deepEqual(route[0], origin);
            assert.equal(f.calls.some(([method]) => method === 'startGuidance'), false);
        } else {
            assert.equal(route.length, 0);
            assert.equal(nav.preview, undefined);
        }
        await f.engine.stop();
    }
});

test('route marker details use the native POI identifier without replacing or starting the plan', async () => {
    const f = fixture();
    await select(f);
    await f.engine.command({ request: 3, action: 'route', origin: { latitude: 40.4, longitude: -3.7 } });
    const plan = f.engine.snapshot().plan, calls = [];
    let complete;
    f.proxies.poi.getPOIDetail = ({ poiID }) => {
        calls.push(poiID);
        if (poiID.id === '100') return new Promise(resolve => { complete = resolve; });
        return Promise.resolve({ POIDetailError: 0, detail: { telefonNumber: '', details: [
            { key: 'ATTRIBUTE', isDisplayable: true, value: { attributeValue: { priceAttribute: { name: 'Precio', price: { value: 0.45, currencyCode: 'EUR' } } } } },
            { key: 'DESCRIPTION', isDisplayable: true, value: { stringValue: 'Horario · 24 horas' } },
            { key: 'PICTURE_URL', isDisplayable: true, value: { stringValue: 'https://example.org/station.jpg' } },
            { key: 'PICTURE_URL', isDisplayable: true, value: { stringValue: 'http://example.org/other.jpg' } },
            { key: 'URL', isDisplayable: true, value: { stringValue: 'https://example.org/about.jpg' } }
        ] } });
    };
    await f.engine.command({ action: 'point-detail', request: 200, poiId: { id: '100', sourceId: 1 } });
    await flush();
    await f.engine.command({ action: 'point-detail', request: 201, poiId: { id: '101', sourceId: 1 } });
    await f.engine.command({ action: 'point-detail', request: 202, poiId: { id: '102', sourceId: 1 } });
    complete({ POIDetailError: 0, detail: { telefonNumber: 'ANTIGUO' } });
    await flush();
    await f.engine.command({ action: 'release-point-detail', request: 200 });
    const state = f.engine.snapshot();
    assert.deepEqual(calls.map(id => id.id), ['100', '102']);
    assert.equal(state.request, 3);
    assert.equal(state.status, 'preview');
    assert.deepEqual(state.plan, plan);
    assert.deepEqual(state.pointDetail, { request: 202, status: 'ready', phone: '',
        details: ['Precio · 0.45 EUR', 'Horario · 24 horas'], pictures: ['https://example.org/station.jpg'] });
    assert.equal(f.calls.some(([m]) => m === 'startGuidance'), false);
    await f.engine.command({ action: 'release-point-detail', request: 202 });
    assert.equal(f.engine.snapshot().pointDetail, undefined);
    await f.engine.stop();
});

test('failed add-stop retries the same trip without duplicating the charger', async () => {
    const f = fixture(); await select(f);
    await f.engine.command({ request: 3, action: 'route' });
    await f.engine.command({ request: 4, action: 'restore', bookmark: { name: 'Carga', address } });
    const calculate = f.proxies.routing.calculateRoute;
    f.proxies.routing.calculateRoute = async () => ({ CalculateRouteError: 'INVALID_TRIP' });
    await f.engine.command({ request: 5, action: 'add-stop' });
    assert.equal(f.engine.snapshot().status, 'error');
    f.proxies.routing.calculateRoute = calculate;
    await f.engine.command({ request: 6, action: 'add-stop' });
    assert.equal(f.engine.snapshot().status, 'preview');
    const lengths = f.calls.filter(c => c[0] === 'createRoutingSession').map(c => c[1].tripDefinition.tripSegment.length);
    assert.deepEqual(lengths, [1, 2, 2]);
    await f.engine.stop();
});

test('charger details follow BMW attributes and updates for just the selected POI and session', async () => {
    const f = fixture(), p = f.proxies.poi;
    p.getPOIDetail = async () => ({ POIDetailError: 0, validatedLocation: address, detail: { details: [
        { isDisplayable: true, value: { attributeList: { attributeValues: [
            { integerAttribute: { name: 'Potencia (kW)', defaultValue: 150 } },
            { freeTextAttribute: { name: 'Conector', defaultText: 'CCS2' } }] } } },
        { isDisplayable: true, value: { attributeValue: { boolAttribute: { name: 'Abierto', defaultValue: false } } } },
        { isDisplayable: false, value: { stringValue: 'Oculto' } },
        { isDisplayable: true, key: 'PICTURE_URL', value: { stringValue: 'https://invalid' } }] } });
    p.createPOIDetailSession = async () => ({ NoMorePOISearchSessionsError: 0, sessionID: 84 });
    p.registerPoiDetail = async () => ({ POIDetailError: 0 });
    await f.engine.command({ request: 1, action: 'chargers' }); f.results(true);
    await f.engine.command({ request: 2, action: 'select', id: '11:3' }); await flush();
    assert.deepEqual(f.engine.snapshot().selected.details, ['Potencia (kW) · 150', 'Conector · CCS2', 'Abierto · No']);
    assert.deepEqual(f.engine.snapshot().results[0].details, ['Potencia (kW) · 150', 'Conector · CCS2']);
    const listener = f.events['poi.poiDetailUpdated'];
    function update(handle, id, name) {
        listener({ poiDetailList: [{ handle, poiDetail: [{ poiID: { id, sourceId: 1 }, detail: {
            details: [{ isDisplayable: true, value: { stringValue: name } }] } }] }] });
    }
    update(80, '123', 'Ajeno'); update(84, 'otro', 'Ajeno');
    assert.equal(f.engine.snapshot().selected.details.length, 3);
    update(84, '123', '4 conectores libres'); assert.deepEqual(f.engine.snapshot().selected.details, ['4 conectores libres']);
    assert.deepEqual(f.engine.snapshot().results[0].details, ['4 conectores libres']);
    await f.engine.command({ action: 'release-detail', request: 2 }); update(84, '123', 'Antiguo');
    assert.deepEqual(f.engine.snapshot().selected.details, ['4 conectores libres']);
    assert.ok(f.calls.some(c => c[0] === 'deletePOIDetailSession' && c[1].sessionID === 84));
    await f.engine.stop();
});

test('leaving while a selected charger is loading prevents a late detail subscription', async () => {
    const f = fixture(), p = f.proxies.poi;
    let pending;
    p.getPOIDetail = () => new Promise(resolve => { pending = resolve; });
    await f.engine.command({ request: 1, action: 'chargers' }); f.results(true);
    const selection = f.engine.command({ request: 2, action: 'select', id: '11:3' });
    await flush();
    await f.engine.command({ request: 2, action: 'release-detail' });
    pending({ POIDetailError: 0, validatedLocation: address });
    await selection; await flush();
    assert.equal(f.calls.some(c => c[0] === 'createPOIDetailSession'), false);
    await f.engine.stop();
});

test('a stalled POI detail call cannot hold guidance commands or unrelated proxy shutdown', async () => {
    const f = fixture(), p = f.proxies.poi;
    let create;
    p.createPOIDetailSession = () => new Promise(resolve => { create = resolve; });
    await f.engine.command({ request: 1, action: 'chargers' }); f.results(true);
    await f.engine.command({ request: 2, action: 'select', id: '11:3' }); await flush();
    const stopGuidance = f.engine.command({ request: 3, action: 'stop' });
    await flush();
    assert.equal(f.engine.snapshot().busy, false);
    assert.ok(f.calls.some(([method]) => method === 'stopGuidance'));
    const closed = f.engine.stop();
    await flush();
    assert.ok(f.calls.some(([method, name]) => method === 'dispose' && name === 'guidance'));
    assert.ok(!f.calls.some(([method, name]) => method === 'dispose' && name === 'poi'));
    create({ NoMorePOISearchSessionsError: 0, sessionID: 84 });
    await Promise.all([closed, stopGuidance]);
    const deleted = f.calls.findIndex(([method, args]) => method === 'deletePOIDetailSession' && args.sessionID === 84);
    assert.ok(deleted >= 0 && deleted < f.calls.findIndex(([method, name]) => method === 'dispose' && name === 'poi'));
});

test('timed-out POI handles are released when they arrive and no second watch accumulates', async t => {
    const { createDetailWatch } = require('../../apps/javi_carlauncher/navegacion-detalle');
    t.mock.timers.enable({ apis: ['setTimeout'] });
    for (const stall of ['create', 'subscribe', 'register']) {
        const watch = createDetailWatch(), poi = { id: '123', sourceId: 1 };
        const released = [];
        let resume, creations = 0;
        const result = (stage, value) => stage === stall ? new Promise(resolve => { resume = () => resolve(value); }) : value;
        const p = {
            createPOIDetailSession() { creations++; return result('create', { NoMorePOISearchSessionsError: 0, sessionID: 84 }); },
            deletePOIDetailSession(args) { released.push(['delete', args.sessionID]); },
            poiDetailUpdated: {
                subscribe() { return result('subscribe', 47); },
                unsubscribe(id) { released.push(['unsubscribe', id]); }
            },
            registerPoiDetail() { return result('register', { POIDetailError: 0 }); },
            unregisterPoiDetail(args) { released.push(['unregister', args.sessionID]); }
        };
        watch.open(p, poi, 1, () => assert.fail('retired detail was displayed'));
        await flush();
        assert.equal(typeof resume, 'function');
        const closed = watch.dismiss(1, 1);
        t.mock.timers.tick(3000); await closed;
        watch.open(p, poi, 2, () => {});
        await flush();
        assert.equal(creations, 1);
        resume(); await flush();
        assert.deepEqual(released.filter(([op]) => op === 'delete'), [['delete', 84]]);
        assert.deepEqual(released.filter(([op]) => op === 'unsubscribe'), stall === 'create' ? [] : [['unsubscribe', 47]]);
        assert.deepEqual(released.filter(([op]) => op === 'unregister'), stall === 'register' ? [['unregister', 84]] : []);
        await watch.close();
    }
});

test('the POI detail TTL detaches the callback and deletes the session even if unregister stalls', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const f = fixture(), p = f.proxies.poi;
    let unregister;
    p.createPOIDetailSession = async () => ({ NoMorePOISearchSessionsError: 0, sessionID: 84 });
    p.registerPoiDetail = async () => ({ POIDetailError: 0 });
    p.unregisterPoiDetail = () => new Promise(resolve => { unregister = resolve; });
    await f.engine.command({ request: 1, action: 'chargers' }); f.results(true);
    await f.engine.command({ request: 2, action: 'select', id: '11:3' }); await flush();
    t.mock.timers.tick(59999); await flush();
    assert.equal(typeof f.events['poi.poiDetailUpdated'], 'function');
    t.mock.timers.tick(1); await flush();
    assert.equal(typeof unregister, 'function');
    assert.equal(f.events['poi.poiDetailUpdated'], undefined);
    const closed = f.engine.stop();
    t.mock.timers.tick(3000); await closed;
    assert.ok(f.calls.some(([method]) => method === 'deletePOIDetailSession'));
    assert.ok(f.calls.some(([method, name]) => method === 'dispose' && name === 'poi'));
    unregister(); await flush();
    assert.equal(f.calls.filter(([method]) => method === 'deletePOIDetailSession').length, 1);
});

test('changing guidance voice preserves POI ownership on release, disconnect and late native updates', async () => {
    for (const release of ['displayed-request', 'selection-request', 'disconnect']) {
        const f = fixture(), p = f.proxies.poi;
        p.createPOIDetailSession = async () => ({ NoMorePOISearchSessionsError: 0, sessionID: 84 });
        p.registerPoiDetail = async () => ({ POIDetailError: 0 });
        p.unregisterPoiDetail = async () => { throw Error('native client disconnected'); };
        f.proxies.guidance.voiceGuidanceEnabled = { setValue: async () => {}, getValue: async () => false };
        await f.engine.command({ request: 1, action: 'chargers' }); f.results(true);
        await f.engine.command({ request: 2, action: 'select', id: '11:3' }); await flush();
        const late = f.events['poi.poiDetailUpdated'];
        await f.engine.command({ request: 3, action: 'guidance-setting', setting: 'voiceGuidanceEnabled', enabled: false });
        await f.engine.command({ request: 1, action: 'release-detail' });
        assert.strictEqual(f.events['poi.poiDetailUpdated'], late);
        if (release === 'disconnect') await f.engine.releaseDetail();
        else await f.engine.command({ request: release === 'displayed-request' ? 3 : 2, action: 'release-detail' });
        assert.equal(f.events['poi.poiDetailUpdated'], undefined);
        late({ poiDetailList: [{ handle: 84, poiDetail: [{ poiID: { id: '123', sourceId: 1 },
            detail: { details: [{ isDisplayable: true, value: { stringValue: 'late' } }] } }] }] });
        assert.deepEqual(f.engine.snapshot().selected.details, []);
        assert.equal(f.calls.filter(([method]) => method === 'deletePOIDetailSession').length, 1);
        await f.engine.stop();
    }
});

test('BMW identifies a charging arrival and reports connectors only for that maneuver', () => {
    const item = { chargingInfo: { value: { availability: 3, plugTypes: [7, 'TYPE2', 255, 7] } } };
    assert.deepEqual(instruction({ maneuver: { destinationManeuver: item } }).charging, { availability: 'AVAILABLE', plugs: ['COMBO2', 'TYPE2'] });
    assert.equal(instruction({ maneuver: { intersection: item } }).charging, undefined);
});

test('explicit stop releases our started route after stopping BMW guidance', async () => {
    const f = fixture(); await select(f); await f.engine.command({ request: 3, action: 'route' });
    f.proxies.guidance.stopGuidance = async function () {
        assert.equal(arguments.length, 0, 'stopGuidance also uses the SDK timeout-only signature');
        f.calls.push(['stopGuidance']); return { GenericError: 0 };
    };
    await f.engine.command({ request: 4, action: 'start' }); await f.engine.command({ request: 5, action: 'stop' });
    assert.equal(f.engine.snapshot().status, 'idle');
    assert.equal(f.calls.filter((c) => c[0] === 'stopGuidance').length, 1);
    assert.equal(f.calls.some((c) => c[0] === 'deleteSession' && c[1].sessionID === 80), true);
    await f.engine.stop();
});

test('a late optional route subscription cannot keep a calculated route busy', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const f = fixture();
    await select(f);
    let resolveSubscription;
    const removed = [], receipts = [];
    f.proxies.routing.routeInfoUpdate.subscribe = () => new Promise(resolve => { resolveSubscription = resolve; });
    f.proxies.routing.routeInfoUpdate.unsubscribe = id => { removed.push(id); };
    const calculation = f.engine.command({ request: 3, action: 'route' }, receipt => receipts.push(receipt));
    await flush();
    assert.equal(typeof resolveSubscription, 'function');
    assert.equal(f.engine.snapshot().status, 'preview');
    await f.engine.command({ request: 4, action: 'start' }, receipt => receipts.push(receipt));
    assert.deepEqual(receipts, [{ request: 3, status: 'accepted' }, { request: 4, status: 'busy' }]);
    t.mock.timers.tick(3000);
    await calculation;
    assert.equal(f.engine.snapshot().busy, false);
    assert(!f.calls.some(c => c[0] === 'startGuidance'));
    resolveSubscription(539);
    await flush();
    assert.deepEqual(removed, [539]);
    await f.engine.stop();
});

test('failed calculations never offer start, delete only their own session and preserve defaults', async () => {
    const f = fixture(); await select(f);
    const before = JSON.stringify(defaults);
    f.proxies.routing.calculateRoute = async () => ({ CalculateRouteError: 'INVALID_TRIP' });
    await f.engine.command({ request: 3, action: 'route', preferences: { charging: false, tolls: false } });
    assert.equal(f.engine.snapshot().status, 'error'); assert.equal(f.engine.snapshot().plan, null);
    assert.equal(f.calls.some((c) => c[0] === 'deleteSession' && c[1].sessionID === 80), true);
    assert.equal(JSON.stringify(defaults), before); await f.engine.stop();
});

test('closing during session creation cleans up the late session before disposing its proxy', async () => {
    const f = fixture(); let release;
    f.proxies.search.createSession = () => new Promise((r) => { release = r; });
    const pending = f.engine.command({ request: 1, action: 'search', query: 'Tarde' }); await flush(); f.engine.stop();
    release({ NoMoreHandlesError: 0, sessionID: 900 }); await pending;
    assert.equal(f.calls.some((c) => c[0] === 'startSearch'), false);
    const deletion = f.calls.findIndex((c) => c[0] === 'deleteSession' && c[1].sessionID === 900);
    assert(deletion >= 0); assert(f.calls.findIndex((c) => c[0] === 'dispose') > deletion);
});

test('an unresponsive search expires and invalid result selections cannot reuse an old destination', async () => {
    const f = fixture(); await f.engine.command({ request: 1, action: 'search', query: 'Nada' }); f.advance(31000);
    assert.equal(f.engine.snapshot().error, 'BMW_SEARCH_TIMEOUT');
    await f.engine.command({ request: 2, action: 'select', id: '99:3' });
    assert.equal(f.engine.snapshot().error, 'RESULT_EXPIRED'); await f.engine.stop();
});

test('manual stops retain their order and original navigation payload, while preferences stay per-route', () => {
    const prefs = routeOptions(defaults, { tolls: false, arrival: 20 });
    const def = tripDefinition([{ address }, { address }], prefs);
    assert.equal(def.tripSegment[0].destinationType, 'HARD_VIAPOINT'); assert.equal(def.tripSegment[1].destinationType, 'DESTINATION');
    assert.equal(def.tripSegment[0].isERouteTripSegment, false);
    assert.deepEqual(prefs.routePreferences, [{ type: 'FERRIES', action: 'AVOID' }, { type: 'TOLLROADS', action: 'AVOID' }]);
    assert.equal(defaults.eRoutePreference.minSoCAtFinalDestination, 10);
});

test('saved destinations restore BMW binary location data without turning bytes into a plain JSON object', async () => {
    const f = fixture();
    const bookmark = { name: 'Destino guardado', address: { optionPOILocation: Object.assign({}, address.optionPOILocation,
        { naviLocation: { vendorID: 1, containerVersion: 1, presentationArea: [], internalData: Buffer.from([0, 127, 255]) } }) } };
    await f.engine.command(JSON.parse(JSON.stringify({ request: 1, action: 'restore', bookmark })));
    await f.engine.command({ request: 2, action: 'route' });
    const used = f.calls.find((c) => c[0] === 'createRoutingSession')[1].tripDefinition.tripSegment[0].destination.optionPOILocation;
    assert(Buffer.isBuffer(used.naviLocation.internalData)); assert.deepEqual(Array.from(used.naviLocation.internalData), [0, 127, 255]);
    await f.engine.stop();
});

test('reopening a computed itinerary retains automatic charging stops and their coordinates', async () => {
    const f = fixture(); await select(f);
    f.proxies.routing.getTripDefinition = async () => ({ GenericRouteSessionError: 0, tripDefinition: { tripSegment: [
        { destination: address, isERouteTripSegment: true }, { destination: address, isERouteTripSegment: false }
    ] } });
    await f.engine.command({ request: 3, action: 'route' });
    assert.equal(f.engine.snapshot().stops[0].charging, true);
    await f.engine.command({ request: 4, action: 'itinerary' });
    assert.equal(f.engine.snapshot().stops.length, 2); assert.equal(f.engine.snapshot().stops[0].charging, true);
    assert.equal(f.engine.snapshot().stops[0].latitude, address.optionPOILocation.latitude);
    await f.engine.stop();
});

test('guidance uses BMW maneuver and distance, never infers a turn from a polyline', () => {
    assert.deepEqual(instruction({ maneuver: { roundabout: { exitNumber: 3, formattedDistance: { rawDistance: 180 }, description: { elements: [{ text: 'A-3' }] } } } }),
        { kind: 'roundabout', direction: 'NONE', metres: 180, road: 'A-3', exit: 3 });
    assert.equal(instruction({ maneuver: { intersection: { unreliable: true } } }), null);
    const from = { latitude: 38.81146, longitude: 0.02370 }, to = { latitude: 38.8114, longitude: 0.02424 };
    const endpoint = point => ({ ...point, coordinatesValid: true });
    const road = { startPointCoordinate: endpoint(from), endPointCoordinate: endpoint(to),
        linkDescriptor: { tileDescriptor: { tileId: 539535401 }, linkId: 188 } };
    const branch = { branchType: 'HIGHWAY_OUT_RIGHT', formattedDistance: { rawDistance: 280 },
        description: { elements: [{ text: 'N-332' }] }, roadlinks: { value: { exitLink: road } } };
    const turn = instruction({ maneuver: { branch } });
    assert.equal(turn.highwayExit, true);
    assert.deepEqual(turn.exitLinks, [{ tile: 539535401, id: 188, from, to, outgoing: true }]);
    assert.equal(instruction({ maneuver: { branch: { ...branch, branchType: 'HIGHWAY_IN_RIGHT' } } }).highwayExit, undefined);
    road.startPointCoordinate.coordinatesValid = false;
    assert.equal(instruction({ maneuver: { branch } }).exitLinks, undefined);
    road.startPointCoordinate.coordinatesValid = true;
    const arriving = { ...branch, roadlinks: { value: { entryLink: road } } };
    assert.deepEqual(instruction({ maneuver: { branch: arriving } }).exitLinks, [{ tile: 539535401, id: 188, from, to }]);
});

test('Mercator viewport, dateline fitting and segment clipping stay bounded at street zoom', () => {
    const center = { latitude: 40.4, longitude: -3.7, zoom: 16 }, xy = world(center, 16), back = geo(xy[0], xy[1], 16);
    assert(Math.abs(back.latitude - center.latitude) < 1e-8); assert(Math.abs(back.longitude - center.longitude) < 1e-8);
    assert.deepEqual(project(center, center), [map.x + map.w / 2, map.y + map.h / 2]);
    assert(fit([{ latitude: 0, longitude: 179.9 }, { latitude: 0, longitude: -179.9 }]).zoom > 8);
    const clipped = clipSegment([-100000, 20], [100000, 20], { x: 0, y: 0, w: 100, h: 50 });
    assert(Math.abs(clipped[0][0]) < 1e-8 && Math.abs(clipped[1][0] - 100) < 1e-8);
    assert.equal(clipped[0][1], 20); assert.equal(clipped[1][1], 20);
    assert.equal(clipSegment([-10, -10], [-5, -5], { x: 0, y: 0, w: 100, h: 50 }), null);
});

test('map UI searches only on keyboard confirmation, keeps gestures inside its panel and cancels on coverage', () => {
    const sent = [], ui = createNavigationUI({ navigationCommand: (c) => { sent.push(c); return true; } }, () => {});
    const nav = { state: 'inactive', points: [], destinations: [], segments: [], theme: 'day' };
    ui.update(nav, {}, true); ui.activate('search'); ui.activate('key:M'); ui.activate('key:Á');
    assert.equal(sent.length, 0); ui.activate('keyboard-done'); assert.equal(sent[0].query, 'MÁ');
    const cv = new Recorder(1960, 520); controls(cv, ui, nav);
    assert(ui.state.buttons.every((b) => b.x >= map.x && b.y >= map.y && b.x + b.w <= map.x + map.w && b.y + b.h <= map.y + map.h));
    const b = ui.state.buttons.find((b) => b.id === 'close');
    ui.touch('down', b.x + 2, b.y + 2); ui.reset(); ui.touch('up', b.x + 2, b.y + 2);
    assert.equal(ui.state.panel, 'search'); ui.close();
});

test('charger panel reports waiting, failure and empty results separately and retries the POI search', () => {
    const sent = [], ui = createNavigationUI({ navigationCommand: (c) => { sent.push(c); return true; } }, () => {});
    const nav = { state: 'inactive', points: [], destinations: [], segments: [], theme: 'day' };
    ui.update(nav, {}, true); ui.activate('chargers');
    assert.equal(ui.state.pending, true);
    const idle = { request: 0, status: 'idle', busy: false, results: [], stops: [], selected: null, plan: null, error: '' };
    ui.update(Object.assign({}, nav, { controls: idle }), {}, true);
    assert.equal(ui.state.panel, 'search'); assert.equal(ui.state.controls, null);
    const failure = Object.assign({}, idle, { request: sent[0].request, status: 'error', error: 'BMW_SEARCH_TIMEOUT', searchPhase: 'results' });
    ui.update(Object.assign({}, nav, { controls: failure }), {}, true);
    assert.equal(ui.state.pending, false);
    controls(new Recorder(1960, 520), ui, nav);
    // The persistent charger control is also the retry entry point in the simplified panel.
    const retry = ui.state.buttons.find((b) => b.id === 'chargers');
    assert(retry && !retry.disabled);
    ui.touch('down', retry.x + retry.w / 2, retry.y + retry.h / 2);
    ui.touch('up', retry.x + retry.w / 2, retry.y + retry.h / 2);
    assert.equal(sent[1].action, 'chargers');
    assert.match(searchMessage(failure, false), /no ha enviado resultados/);
    assert.match(searchMessage({ status: 'results' }, false, true), /No se han encontrado cargadores/);
    assert.match(searchMessage({ status: 'results' }, false, false), /No se ha encontrado ningún destino/);
    assert.match(searchMessage({ status: 'loading', searchPhase: 'categories' }, false), /categorías/);
    ui.close();
});

test('navigation wheel selects items only with an open panel and drops a covered press', () => {
    const ui = createNavigationUI({}, () => {}), cv = new Recorder(1960, 520);
    const nav = { state: 'inactive', points: [], destinations: [], segments: [], theme: 'day' };
    ui.update(nav, {}, true); controls(cv, ui, nav);
    ui.controller({ knob: 0, press: 0, tilt: 0 });
    ui.controller({ knob: 1, press: 0, tilt: 0 });
    assert.equal(ui.state.focus, -1);
    ui.activate('settings'); controls(cv, ui, nav);
    ui.trackInput({ knob: 1, press: 0, tilt: 0 });
    ui.controller({ knob: 1, press: 0, tilt: 7 });
    assert.equal(ui.state.focus, 'back');
    ui.controller({ knob: 1, press: 1, tilt: 0 }); ui.reset();
    ui.controller({ knob: 1, press: 0, tilt: 0 }); assert.equal(ui.state.panel, 'settings');
    ui.controller({ knob: 1, press: 1, tilt: 0 }); ui.controller({ knob: 1, press: 0, tilt: 0 });
    assert.equal(ui.state.panel, 'none'); ui.close();
});

test('BMW local map never requests tiles or reads an external cache, including legacy options', async () => {
    let requests = 0;
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bmw-map-isolation-'));
    const file = path.join(root, 'legacy.png'); fs.writeFileSync(file, 'external cache sentinel');
    const mapper = createMap({ mapDirectory: root, mapTemplate: 'https://example.invalid/{z}/{x}/{y}.png',
        get: () => { requests++; throw new Error('External maps forbidden'); } }, () => {});
    try {
        mapper.update({ latitude: 40, longitude: -3, zoom: 16 }, true);
        mapper.draw(new Recorder(1960, 520), false);
        mapper.update({ latitude: 55, longitude: 10, zoom: 12 }, true);
        mapper.draw(new Recorder(1960, 520), true);
        await flush();
        assert.equal(requests, 0);
        assert.equal(mapper.status().ready, false);
        assert.equal(mapper.status().source, 'bmw-local');
        assert.equal(mapper.status().code, 'BMW_MAP_INSTANCE_UNAVAILABLE');
        assert.equal(mapper.status().mapVersion, null);
        assert.deepEqual(fs.readdirSync(root), ['legacy.png']);
        assert.equal(fs.readFileSync(file, 'utf8'), 'external cache sentinel');
        mapper.update(null, false); mapper.close();
        assert.equal(mapper.status().ready, false);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('all navigation modules are shipped with the OAP and native component', () => {
    const app = require('../../apps/javi_carlauncher/mgu-app.json');
    for (const file of app.modules) {
        const code = fs.readFileSync(path.join(__dirname, '../../apps/javi_carlauncher', file), 'utf8');
        const imports = code.matchAll(/require\(['"]\.\/([^'"]+)['"]\)/g);
        for (const match of imports) assert(app.modules.includes(match[1]), file + ' requires an exact module filename including .js: ' + match[1]);
    }
    const native = require('../../native/javi-carlab/component.json');
    ['navigation-model.js', 'navigation-view.js', 'navigation-map.js', 'navigation-bmw-map.js', 'navigation-ui.js', 'navigation-panels.js',
        'navigation-layout.js', 'navigation-suggestions.js', 'navigation-scene.js', 'navigation-icons.js', 'navigation-icons.rgba.gz',
        'navigation-icons.SOURCES.json'].forEach((file) => assert(native.files.some((f) => f.path === file)));
});
