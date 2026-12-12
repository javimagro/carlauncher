'use strict';

// Commands use private search/routing sessions. Opening a panel never changes guidance.
const { clean, displayDetails, detailFields, poiId, createDetailWatch } = require('./navegacion-detalle.js');
const charge = require('./navegacion-carga.js');
const { readPreview } = require('./navegacion-previa.js');
const ns = 'de.bmw.infotainment.navigation.';
const contracts = {
    search: { name: ns + 'freetextsearch.FreeTextSearch', methods: ['createSession', 'deleteSession', 'setCCPLocation', 'setConfiguration', 'startSearch', 'cancelSearch', 'getValidatedLocation', 'createViewByIndex', 'destroyView'], broadcasts: ['resultList', 'searchStatus', 'changedViewInfo'] },
    poi: { name: ns + 'poisearch.POISearch', methods: ['createPOISearchSession', 'deletePOISearchSession', 'setCCPLocation', 'setRoute', 'setCategories', 'setSearchConfiguration', 'startPOISearch', 'cancelPOISearch', 'getPOIDetail', 'createPOIDetailSession', 'deletePOIDetailSession', 'registerPoiDetail', 'unregisterPoiDetail', 'createViewByIndex', 'destroyView'], broadcasts: ['resultList', 'searchStatus', 'changedViewInfo', 'poiDetailUpdated'] },
    categories: { name: ns + 'poicategorytree.POICategoryTree', attributes: { specialCategoryList: 'r', visibleCategories: 'r' } },
    routing: { name: ns + 'routing.Routing', methods: ['createRoutingSession', 'deleteSession', 'calculateRoute', 'getTripDefinition', 'requestRouteInfoUpdate', 'stopRouteInfoUpdate', 'requestRouteInfoUpdateForTripSegments', 'stopRouteInfoUpdateForTripSegments'], attributes: { userCommonOptions: 'r', routeSummary: 'r' }, broadcasts: ['routeInfoUpdate', 'routeInfoUpdateForTripSegments'] },
    trips: { name: ns + 'routing2.Routing2', attributes: { currentTrips: 'r' }, methods: ['requestRouteInfoUpdate', 'stopRouteInfoUpdate'], broadcasts: ['routeInfoUpdate'] },
    guidance: { name: ns + 'guiding.Guidance', methods: ['startGuidance', 'startGuidance2', 'stopGuidance'], attributes: {
        junction3dViewInKombiEnabled: 'rw', visualizationInKombiNonNaviEnabled: 'rw',
        additionalInformationEnabled: 'rw', guidingPopupsEnabled: 'rw', signboardPopupsEnabled: 'rw', voiceGuidanceEnabled: 'rw'
    } }
};
const clone = (v) => JSON.parse(JSON.stringify(v, (key, item) => key === 'internalData' && item instanceof Uint8Array ?
    { type: 'Buffer', data: Array.from(item) } : item), (key, item) => {
    if (key === 'internalData' && item && item.type === 'Buffer' && Array.isArray(item.data) && item.data.length <= 24000 &&
        item.data.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) return Buffer.from(item.data);
    return item;
});
const ignore = (fn) => Promise.resolve().then(fn).catch(() => {});
function routeReply(reply, duration, error, late) {
    return new Promise((resolve, reject) => {
        let expired = false;
        const timer = setTimeout(() => { expired = true; reject(new Error(error)); }, Math.max(0, duration));
        Promise.resolve(reply).then(value => {
            clearTimeout(timer);
            if (!expired) resolve(value);
            else if (late) ignore(() => late(value));
        }, reason => { clearTimeout(timer); if (!expired) reject(reason); });
    });
}
function metres(distance) { return distance && Number.isFinite(distance.rawLengthMeter) && distance.rawLengthMeter >= 0 ? distance.rawLengthMeter : null; }
function seconds(value) {
    const factor = { 1: 0.001, 2: 1, 3: 60, 4: 3600, MILLISECONDS: 0.001, SECONDS: 1, MINUTES: 60, HOURS: 3600 };
    return value && Number.isFinite(value.duration) && value.duration >= 0 && factor[value.timebase] ? value.duration * factor[value.timebase] : null;
}
function checked(result) {
    if (!result || typeof result !== 'object') throw new Error('BMW_RESPONSE');
    Object.keys(result).filter((k) => /Error$|^InvalidListKey$/.test(k)).forEach((k) => {
        if (![0, 'NO_ERROR', 'OK'].includes(result[k])) throw new Error(k + ':' + result[k]);
    });
    return result;
}
function validOrigin(p) {
    return p && Number.isFinite(p.latitude) && Math.abs(p.latitude) <= 90 && Number.isFinite(p.longitude) &&
        Math.abs(p.longitude) <= 180 ? { latitude: p.latitude, longitude: p.longitude } : undefined;
}
function location(union) {
    const p = union && (union.optionPOILocation || union.optionLocation || union.contactLocation);
    return p && p.coordinatesValid === true && Number.isFinite(p.latitude) && Math.abs(p.latitude) <= 90 &&
        Number.isFinite(p.longitude) && Math.abs(p.longitude) <= 180 ? p : null;
}
function resultLabel(row) {
    if (row.poiName) return clean(row.poiName);
    const values = (row.textDescription || row.highlightTextDescription || {}).textDescription || {};
    const entries = Object.keys(values).map((k) => clean(values[k] && values[k].text && values[k].text.orthography)).filter(Boolean);
    return entries.filter((v, i) => entries.indexOf(v) === i).join(', ').slice(0, 140) || clean(row.takeoverSearchString);
}
function rowIdentity(row) {
    return row.poiID ? JSON.stringify(row.poiID) : resultLabel(row);
}
function routeOptions(base, prefs) {
    if (!base || !base.eRoutePreference || !Array.isArray(base.routePreferences)) throw new Error('BMW_ROUTE_OPTIONS');
    const options = clone(base);
    if (prefs) {
        if (typeof prefs.charging === 'boolean') options.eRoutePreference.eRoutesOn = prefs.charging;
        if (Number.isInteger(prefs.arrival) && prefs.arrival >= 5 && prefs.arrival <= 50) options.eRoutePreference.minSoCAtFinalDestination = prefs.arrival;
        [['tolls', 3, 'TOLLROADS'], ['motorways', 1, 'MOTORWAY']].forEach(([name, id, type]) => {
            if (typeof prefs[name] !== 'boolean') return;
            options.routePreferences = options.routePreferences.filter((p) => p.type !== id && p.type !== type);
            options.routePreferences.push({ type, action: prefs[name] ? 'USE' : 'AVOID' });
        });
    }
    return options;
}
function tripDefinition(stops, options) {
    return { tripHeader: { tripId: 0, tripType: 'TRIP', tripTextDescription: 'BMWLauncher', readingData: '' },
        tripSegment: stops.map((stop, i) => ({ tripSegmentID: i + 1,
            destinationType: i === stops.length - 1 ? 'DESTINATION' : 'HARD_VIAPOINT', destinationStatus: 'ACTIVATED',
            destination: stop.address, interpolationPointList: [], routeOptions: clone(options), isERouteTripSegment: false })) };
}
function tripStops(definition) {
    const list = definition && definition.tripSegment;
    if (!Array.isArray(list)) return [];
    return list.slice(0, 24).map((s) => {
        const point = location(s.destination);
        if (!point) return null;
        const names = point.textDescription && point.textDescription.textDescriptorList || {};
        const first = names.LOCATION_NAME || names['1'] || names.FULL_ADDRESS || names['2'];
        return { name: clean(point.name || first && first.orthography || 'Destino BMW'), address: s.destination,
            latitude: point.latitude, longitude: point.longitude, poiId: poiId(point.poiID), charging: s.isERouteTripSegment === true };
    }).filter(Boolean);
}

function createActions(builders, options) {
    options = options || {};
    const now = options.now || Date.now;
    const sleep = options.sleep || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    const proxies = {}, subscriptions = [];
    const watch = createDetailWatch(), pointWatch = createDetailWatch();
    let pointRequest = 0, pointTask, queuedPoint;
    let mapPoiTask, mapPoiGeneration = 0, mapPoiAttempt, mapPois;
    let closed = false, busy = false, generation = 0, search, selected, plan, routeSession, closing;
    let stops = [], rows = [], managed = options.managed, commandReceipt;
    const trace = options.trace;
    let state = { status: 'idle', request: 0, query: '', results: [], selected: null, stops: [], plan: null, error: '', searchPhase: 'idle' };
    const update = (values) => { if (!closed) state = Object.assign({}, state, values); };
    async function proxy(key) {
        if (!proxies[key]) proxies[key] = builders.buildAndInitTypedProxy(contracts[key].name, 'Main_Instance', { timeoutMs: 10000 })
            .catch((error) => { delete proxies[key]; throw error; });
        const p = await proxies[key];
        // finishClose owns shutdown, including a proxy resolving after stop().
        if (closed) throw new Error('CLOSED');
        return p;
    }
    function alive(token) { if (closed || token !== generation) throw new Error('CANCELLED'); }
    async function call(p, method, args, timeout) {
        // The SDK treats the first parameter of methods without inputs as the timeout.
        if (trace) trace({ request: state.request, generation, phase: 'method', method });
        try {
            const result = timeout !== undefined ? await (args === undefined ? p[method](timeout) : p[method](args, timeout)) :
                await (args === undefined ? p[method]() : p[method](args));
            return checked(result);
        } finally { if (trace) trace({ request: state.request, generation, phase: 'method-end', method }); }
    }
    async function clearSearch() {
        const old = search; search = null; rows = [];
        if (!old) return;
        if (old.view) await ignore(() => old.p.destroyView({ view: old.view }));
        await ignore(() => old.p[old.poi ? 'cancelPOISearch' : 'cancelSearch']({ sessionID: old.id }));
        await ignore(() => old.p[old.poi ? 'deletePOISearchSession' : 'deleteSession']({ sessionID: old.id }));
        await Promise.all(subscriptions.splice(0).map(([event, id]) => ignore(() => event.unsubscribe(id))));
    }
    async function clearPlan() {
        const old = routeSession; routeSession = null; plan = null;
        update({ plan: null });
        if (old && old.infoSubscription !== undefined) {
            await ignore(() => old.p.routeInfoUpdate.unsubscribe(old.infoSubscription));
            if (old.route) await ignore(() => old.p.stopRouteInfoUpdate({ routeIdentifier: old.route }));
        }
        if (old && !old.started) await ignore(() => old.p.deleteSession({ sessionID: old.id }));
    }
    function finishClose() {
        if (closing) return closing;
        const detailClosed = Promise.all([watch.close(), pointWatch.close(), pointTask, mapPoiTask]);
        closing = clearSearch().then(clearPlan).then(() => Promise.all(Object.keys(proxies).map((key) =>
            proxies[key].then(async (p) => {
                if (key === 'poi') await detailClosed;
                const shutdown = p.shutdown || p.dispose;
                return typeof shutdown === 'function' ? ignore(() => shutdown.call(p)) : undefined;
            }, () => {}))));
        return closing;
    }
    function detail(owner, row) {
        const key = String(row.key);
        if (!owner.details[key]) {
            const pending = call(owner.p, owner.poi ? 'getPOIDetail' : 'getValidatedLocation',
                owner.poi ? { poiID: row.poiID } : { sessionID: owner.id, key: row.key }).catch(error => {
                if (owner.details[key] === pending) delete owner.details[key];
                throw error;
            });
            owner.details[key] = pending;
        }
        return owner.details[key];
    }
    async function locateResults(owner) {
        // One background lookup; selecting the same row shares its pending call.
        // Never let late coordinates replace a newer list, detail or route.
        if (!owner || owner.locating || busy || closed || search !== owner || owner.destroyed) return;
        const row = rows.find((r) => !owner.attempted[r.key]);
        if (!row || owner.lookups >= 64) return;
        owner.locating = true; owner.attempted[row.key] = true; owner.lookups++;
        const identity = rowIdentity(row);
        const currentRow = () => rows.some(r => r.key === row.key && rowIdentity(r) === identity);
        try {
            const result = await detail(owner, row);
            if (closed || search !== owner || owner.destroyed) return;
            if (!currentRow()) return;
            const point = location(result.address || result.validatedLocation);
            const fields = point ? { latitude: point.latitude, longitude: point.longitude, positionState: 'ready' } : { positionState: 'unavailable' };
            if (owner.poi) fields.details = displayDetails(result.detail).slice(0, 2);
            update({ results: state.results.map(r => r.id === owner.id + ':' + row.key ? Object.assign({}, r, fields) : r) });
        } catch (_) {
            if (!closed && search === owner && !owner.destroyed && currentRow()) update({ results: state.results.map((r) =>
                r.id === owner.id + ':' + row.key ? Object.assign({}, r, { positionState: 'unavailable' }) : r) });
        } finally {
            owner.locating = false;
            if (!closed && search === owner) locateResults(owner);
        }
    }
    function receiveResults(owner, event) {
        if (closed || search !== owner || owner.destroyed || !event || !event.viewUpdateInfo) return;
        const view = event.viewUpdateInfo.viewId;
        if (!view || view.listname !== String(owner.id) || (owner.view && view.view !== owner.view.view)) return;
        const list = event.resultList;
        if (owner.poi && (!list || list.sessionID !== owner.id)) return;
        const entries = list && (owner.poi ? list.poiResultElement : list.resultListElements);
        if (!Array.isArray(entries)) return;
        const previous = rows;
        rows = entries.slice(0, 32).filter((r) => r && Number.isInteger(r.key));
        Object.keys(owner.details).forEach((key) => {
            if (!rows.some((r) => String(r.key) === key)) { delete owner.details[key]; delete owner.attempted[key]; }
        });
        const values = { results: rows.map((r) => {
            const oldRow = previous.find((p) => p.key === r.key);
            const same = oldRow && rowIdentity(oldRow) === rowIdentity(r);
            const old = same && state.results.find((p) => p.id === owner.id + ':' + r.key);
            if (!same) { delete owner.details[r.key]; delete owner.attempted[r.key]; }
            return Object.assign({}, old || {}, { id: String(owner.id) + ':' + r.key, name: resultLabel(r),
            metres: metres(r.distanceToEntry || r.distanceToPOI),
            type: owner.poi || ([2, 'POI'].includes(r.type) ? 'poi' : 'address'), positionState: old && old.positionState || 'pending' });
        }) };
        // Search notifications can keep arriving while detail or routing owns the UI.
        if (state.request === owner.request) {
            values.status = rows.length || !owner.waiting ? 'results' : 'loading';
            values.searchPhase = owner.waiting ? 'results' : 'finished';
            values.error = '';
        }
        update(values);
        locateResults(owner);
    }
    function receiveSearchStatus(owner, value) {
        if (closed || search !== owner || owner.destroyed || !value || value.sessionID !== owner.id) return;
        // Unlike FTS, POISearch publishes a SearchState struct, not the enum itself.
        const status = owner.poi ? value.searchState && value.searchState.searchStatus : value.searchState;
        if (![3, 'FINISHED'].includes(status)) return;
        if (owner.waiting) owner.finishedAt = now();
        owner.waiting = false;
        if (state.request === owner.request) update({ status: owner.listSize > 0 && !rows.length ? 'loading' : 'results', searchPhase: 'finished' });
    }
    function receiveViewInfo(owner, value) {
        if (closed || search !== owner || owner.destroyed || !value) return;
        const info = value.view_update, list = value.list_update, view = info && info.view;
        if (!view || view.listname !== String(owner.id) || owner.view && view.view !== owner.view.view ||
            !list || !list.list || list.list.listname !== String(owner.id)) return;
        if ([5, 'DESTROYED'].includes(value.operation)) {
            owner.waiting = false; owner.destroyed = true; rows = [];
            if (state.request === owner.request) update({ status: 'error', error: 'BMW_LIST_DESTROYED', results: [] });
        } else if (Number.isInteger(list.size) && list.size >= 0 && list.size <= 0xffffffff) {
            owner.listSize = list.size;
            if (state.request === owner.request && !owner.waiting && !rows.length && list.size > 0) update({ status: 'loading' });
        }
    }
    async function startSearch(command, token) {
        await clearSearch(); alive(token);
        const parking = command.action === 'parking', isPoi = parking || command.action === 'chargers';
        update({ searchPhase: 'session' });
        const p = await proxy(isPoi ? 'poi' : 'search'); alive(token);
        const result = await call(p, isPoi ? 'createPOISearchSession' : 'createSession');
        if (!Number.isInteger(result.sessionID)) throw new Error('BMW_SESSION');
        const owner = { p, id: result.sessionID, poi: isPoi ? (parking ? 'parking' : 'charger') : null, request: command.request, view: null, at: now(), waiting: true,
            details: Object.create(null), attempted: Object.create(null), locating: false, lookups: 0 };
        search = owner; alive(token);
        for (const name of ['resultList', 'searchStatus', 'changedViewInfo']) {
            const event = p[name];
            const id = await event.subscribe((value) => {
                if (name === 'resultList') receiveResults(owner, value);
                else if (name === 'searchStatus') receiveSearchStatus(owner, value);
                else receiveViewInfo(owner, value);
            });
            subscriptions.push([event, id]); alive(token);
        }
        update({ searchPhase: 'location' });
        await call(p, 'setCCPLocation', { sessionID: owner.id }); alive(token);
        if (isPoi) {
            update({ searchPhase: 'categories' });
            const c = await proxy('categories');
            const list = await c.specialCategoryList.getValue(); alive(token);
            const types = parking ? [1, 'PARKING_ASSISTANT'] : [3, 'CHARGING_STATION'];
            const group = Array.isArray(list) && list.find((g) => types.includes(g.type));
            const categoryIds = group && Array.isArray(group.categories) ? group.categories.map((g) => g.categoryId) : [];
            if (!categoryIds.length) throw new Error(parking ? 'BMW_PARKING_CATEGORY' : 'BMW_CHARGER_CATEGORY');
            await call(p, 'setCategories', { sessionID: owner.id, categoryList: categoryIds, excludedCategoryList: [] }); alive(token);
            await call(p, 'setSearchConfiguration', { sessionID: owner.id, searchRadius: parking ? 6000 : 50000, maxNumberOfResult: 32 }); alive(token);
            update({ searchPhase: 'search' });
            await call(p, 'startPOISearch', { sessionID: owner.id, inputString: '' });
        } else {
            // Hmi8's confirmed-speller/full-results flow, including the usecase
            // inserted by sendConfiguration. See NAVEGACION-MGU21.md.
            // Configure only this new session, not shared/global search filters.
            update({ searchPhase: 'configuration' });
            await call(p, 'setConfiguration', { sessionID: owner.id, searchConfigurations: {
                INPUTMETHOD: { stringParam: 'HAPTIC' }, FEATURE: { stringParam: 'FTS' },
                USECASE: { stringParam: 'HMI-FTS' }
            } }); alive(token);
            update({ searchPhase: 'search' });
            await call(p, 'startSearch', { sessionID: owner.id, inputString: command.query, nvc: false,
                filterAddressLevel: [], filterDataType: ['ADDRESS', 'POI'], filterDataSource: [] });
        }
        alive(token);
        // Hmi8 CNaviSearchSession's list-name getter formats its UInt32 session as "%u".
        update({ searchPhase: 'view' });
        const view = await call(p, 'createViewByIndex', { list: { listname: String(owner.id) }, viewsize: 32, position: 0, policy: 'START', offset: 0 });
        owner.view = view.view; alive(token);
        if (!owner.view || owner.view.listname !== String(owner.id) || !Number.isInteger(owner.view.view)) throw new Error('BMW_LIST_VIEW');
        update({ searchPhase: owner.waiting ? 'results' : 'finished' });
    }
    function releasePoint(request) {
        if (request !== undefined && pointRequest !== request) return;
        pointRequest = 0; queuedPoint = undefined;
        update({ pointDetail: undefined });
        return pointWatch.close();
    }
    function readPoint() {
        if (closed || pointTask || !queuedPoint) return;
        const { id, request } = queuedPoint;
        queuedPoint = undefined;
        const current = () => !closed && pointRequest === request;
        const publish = (status, data) => {
            if (current()) update({ pointDetail: Object.assign({ request, status }, detailFields(data)) });
        };
        pointTask = proxy('poi').then(p => {
            if (!current()) return;
            return call(p, 'getPOIDetail', { poiID: id }, 2500).then(result => {
                if (!current()) return;
                publish('ready', result.detail);
                pointWatch.open(p, id, request, data => publish('ready', data));
            });
        }).catch(() => publish('unavailable')).then(() => { pointTask = undefined; readPoint(); });
    }
    function requestPoint(command) {
        const id = poiId(command.poiId);
        if (!id || closed || !Number.isSafeInteger(command.request) || command.request <= pointRequest) return;
        pointRequest = command.request;
        pointWatch.close();
        queuedPoint = { id, request: pointRequest };
        update({ pointDetail: Object.assign({ request: pointRequest, status: 'loading' }, detailFields()) });
        readPoint();
    }
    function loadMapPois(command) {
        const origin = validOrigin(command.origin), started = now();
        if (!origin || closed || busy || mapPoiTask || mapPoiAttempt !== undefined && started - mapPoiAttempt < 8000) return;
        const types = new Set(Array.isArray(command.types) ? command.types.slice(0, 4) : ['charger', 'parking', 'fuel', 'poi']);
        if (!types.size) return;
        mapPoiAttempt = started;
        const token = ++mapPoiGeneration;
        const live = () => !closed && !busy && mapPoiGeneration === token && now() - started < 25000;
        const collect = async () => {
            const c = await proxy('categories');
            if (!live()) return;
            const list = await c.specialCategoryList.getValue().catch(() => []);
            if (!live()) return;
            const visible = c.visibleCategories ? await c.visibleCategories.getValue().catch(() => []) : [];
            if (!live()) return;
            const groups = [['charger', 3, 'CHARGING_STATION'], ['parking', 1, 'PARKING_ASSISTANT'], ['fuel', 4, 'PETROL_STATION']].map(([type, number, name]) => {
                const group = Array.isArray(list) && list.find(item => item && (item.type === number || item.type === name));
                return [type, group && Array.isArray(group.categories) ? group.categories.slice(0, 24).map(item => item && poiId(item.categoryId)).filter(Boolean) : []];
            });
            const key = id => id.sourceId + ':' + id.id;
            const special = new Set([].concat(...groups.map(group => group[1].map(key))));
            if (Array.isArray(visible)) groups.push(['poi', visible.slice(0, 64).map(poiId).filter(id => id && !special.has(key(id))).slice(0, 24)]);
            const p = await proxy('poi');
            if (!live()) return;
            const items = [], seen = new Set();
            for (const [type, categories] of groups) {
                if (!live()) return;
                if (!types.has(type) || !categories.length) continue;
                let rows;
                try { rows = await charge.searchNearbyPois(p, categories, call, live); } catch (_) { continue; }
                for (const row of rows.slice(0, 6)) {
                    if (!live()) return;
                    const id = row && poiId(row.poiID);
                    if (!id || seen.has(key(id))) continue;
                    seen.add(key(id));
                    const result = await call(p, 'getPOIDetail', { poiID: id }, 1500).catch(() => null);
                    if (!live()) return;
                    const point = result && location(result.address || result.validatedLocation);
                    if (!point) continue;
                    items.push({ id: key(id), poiId: id, type, name: resultLabel(row), latitude: point.latitude, longitude: point.longitude });
                }
                // Publish completed categories progressively, even when the next search is slow.
                if (items.length) mapPois = { origin, at: started, items: items.slice() };
            }
            if (live()) mapPois = { origin, at: started, items };
        };
        mapPoiTask = collect().catch(() => {}).then(() => { mapPoiTask = undefined; });
        return mapPoiTask;
    }
    async function chooseMapPoi(command, token) {
        const item = mapPois && now() - mapPois.at < 240000 && mapPois.items.find(p => p.id === command.id);
        if (!item) throw new Error('RESULT_EXPIRED');
        const p = await proxy('poi'); alive(token);
        const result = await call(p, 'getPOIDetail', { poiID: item.poiId }, 2500); alive(token);
        const address = result.address || result.validatedLocation;
        const point = location(address);
        if (!point) throw new Error('BMW_DESTINATION');
        selected = { name: item.name, address, latitude: point.latitude, longitude: point.longitude, poiId: item.poiId };
        update({ status: 'detail', selected: Object.assign({ id: item.id, name: item.name, type: item.type,
            latitude: point.latitude, longitude: point.longitude, address: Buffer.byteLength(JSON.stringify(address)) <= 24000 ? clone(address) : null }, detailFields(result.detail)) });
        watch.open(p, item.poiId, command.request, value => {
            if (!closed && state.request === command.request && state.status === 'detail')
                update({ selected: Object.assign({}, state.selected, detailFields(value)) });
        });
    }
    async function choose(command, token) {
        selected = null; update({ selected: null });
        const owner = search;
        const row = owner && rows.find((r) => String(owner.id) + ':' + r.key === command.id);
        if (!row) throw new Error('RESULT_EXPIRED');
        const result = await detail(owner, row);
        alive(token);
        if (owner.destroyed || !rows.some(r => r.key === row.key && rowIdentity(r) === rowIdentity(row))) throw new Error('RESULT_EXPIRED');
        const address = result.address || result.validatedLocation;
        const point = location(address);
        if (!point) throw new Error('BMW_DESTINATION');
        const id = poiId(row.poiID) || poiId(point.poiID);
        const isPoi = owner.poi || [2, 'POI'].includes(row.type) || row.type === undefined && id && address.optionPOILocation;
        let poi = owner.poi ? owner.p : null, info = result.detail;
        if (!poi && id && (isPoi || address.optionPOILocation)) {
            try {
                poi = await proxy('poi');
                alive(token);
                info = (await call(poi, 'getPOIDetail', { poiID: id }, 2500)).detail;
            } catch (_) { alive(token); }
        }
        alive(token);
        if (owner.destroyed || !rows.some(r => r.key === row.key && rowIdentity(r) === rowIdentity(row))) throw new Error('RESULT_EXPIRED');
        selected = { name: resultLabel(row), address, latitude: point.latitude, longitude: point.longitude, poiId: id };
        update({ status: 'detail', selected: Object.assign({ id: command.id, poiId: isPoi ? id : undefined, type: owner.poi || (isPoi ? 'poi' : 'address'),
            metres: metres(row.distanceToEntry || row.distanceToPOI), name: selected.name, latitude: point.latitude, longitude: point.longitude,
            address: Buffer.byteLength(JSON.stringify(address)) <= 24000 ? clone(address) : null,
        }, detailFields(info)) });
        if (poi && id) watch.open(poi, id, command.request, value => {
            if (closed || !state.selected || state.selected.id !== command.id || state.status !== 'detail') return;
            const fields = detailFields(value);
            const samePoi = rows.some(r => r.key === row.key && rowIdentity(r) === rowIdentity(row));
            update({ selected: Object.assign({}, state.selected, fields),
                results: samePoi ? state.results.map(r => r.id === command.id ? Object.assign({}, r, { details: fields.details.slice(0, 2) }) : r) : state.results });
        });
    }
    const routeKey = route => route && route.sessionID + ':' + route.routeHandle;
    const pendingSegment = segment => segment && [2, 4, 'ACTIVATED', 'UPCOMING'].includes(segment.destinationStatus);
    const publicStop = stop => ({ name: stop.name, latitude: stop.latitude, longitude: stop.longitude,
        charging: stop.charging === true || !!stop.localCharge, arrivalSoc: stop.arrivalSoc, departureSoc: stop.departureSoc,
        chargeSeconds: stop.chargeSeconds, powerKw: stop.powerKw, details: stop.details, poiId: stop.poiId });
    async function calculation(p, candidate, prefs, token, deadline, primary) {
        const created = await call(p, 'createRoutingSession', { tripDefinition: tripDefinition(candidate, prefs) }, primary ? undefined : 2500);
        if (!Number.isInteger(created.sessionID)) throw new Error('BMW_SESSION');
        const owner = { p, id: created.sessionID, started: false };
        if (primary) routeSession = owner;
        let successful = false;
        try {
            alive(token);
            const result = await call(p, 'calculateRoute', { sessionID: owner.id }, primary ? undefined : 3000);
            alive(token);
            if (!result.routeIdentifier || result.routeIdentifier.sessionID !== owner.id ||
                !Number.isInteger(result.routeIdentifier.routeHandle)) throw new Error('BMW_ROUTE');
            owner.route = result.routeIdentifier;
            if (trace) trace({ request: state.request, generation: token, phase: 'route-summary', session: owner.id, route: owner.route.routeHandle });
            while (now() < deadline) {
                const summary = await routeReply(p.routeSummary.getValue(), deadline - now(), 'BMW_CALCULATION_TIMEOUT');
                alive(token);
                const group = Array.isArray(summary) && summary.find(s => s && s.sessionID === owner.id);
                const item = group && Array.isArray(group.routeSummaryElementList) &&
                    group.routeSummaryElementList.find(r => r && r.routeIdentifier && r.routeIdentifier.routeHandle === owner.route.routeHandle &&
                        (r.routeIdentifier.sessionID === undefined || r.routeIdentifier.sessionID === owner.id));
                const progress = item && item.routeStatus && item.routeStatus.routeCalculationStatus && item.routeStatus.routeCalculationStatus.calculationProgress;
                if ([5, 'CALCULATION_FAILED'].includes(progress)) throw new Error('BMW_CALCULATION');
                if (item && item.validity === true && [4, 'ROUTE_FULLY_AVAILABLE'].includes(progress)) {
                    successful = true;
                    return owner;
                }
                await sleep(primary ? 1000 : 350); alive(token);
            }
            throw new Error('BMW_CALCULATION_TIMEOUT');
        } finally {
            if (!primary && !successful) await discard(owner);
        }
    }
    function preview(owner, view) {
        if (!options.previewQuery || owner.previewStarted || !view || !view.origin || !Number.isFinite(view.metres)) return;
        owner.previewStarted = true;
        readPreview(options.previewQuery, owner.route, view.origin, owner.displayStops, view.metres).then(geometry => {
            if (!geometry || closed || routeSession !== owner || owner.started || state.status !== 'preview' ||
                !state.plan || state.plan.key !== geometry.key) return;
            update({ plan: Object.assign({}, state.plan, { geometry }) });
        }, () => {});
    }
    function discard(owner) {
        return ignore(() => owner.p.deleteSession({ sessionID: owner.id }, 2000));
    }
    async function chargePlan(car, owner, candidate, prefs, command, token) {
        const deadline = now() + 43000;
        const live = () => !closed && token === generation && now() < deadline;
        const p = await proxy('trips'); alive(token);
        const metrics = await charge.routeMetrics(p, owner, candidate.length, call);
        alive(token);
        const baseLegs = candidate.map((s, i) => metrics.get(i + 1));
        const first = prefs.eRoutePreference;
        const reserve = Number.isInteger(first.minSoCAtChargingStation) && first.minSoCAtChargingStation >= 5 &&
            first.minSoCAtChargingStation <= 50 ? first.minSoCAtChargingStation : 10;
        const power = command.preferences && command.preferences.minPower;
        const minPower = Number.isInteger(power) && power >= 0 && power <= 400 ? power : 50;
        const plain = clone(prefs); plain.eRoutePreference.eRoutesOn = false;
        let poi;
        return charge.chooseStop({ car, route: owner.route, stops: candidate, baseLegs, reserve, finalReserve: first.minSoCAtFinalDestination,
            minPower, live, discard,
            excluded: command.action === 'charge-replan' && managed ?
                managed.stations.find(s => s.id === command.stopId) || managed.stop : null,
            minNextMetres: command.action === 'charge-replan' && command.reason === 'high' &&
                Number.isFinite(command.nextMetres) && command.nextMetres >= 0 && command.nextMetres < 5000000 ? command.nextMetres + 8000 : 0,
            async find(route) {
                poi = await proxy('poi');
                const c = await proxy('categories');
                const list = await c.specialCategoryList.getValue(); alive(token);
                const group = Array.isArray(list) && list.find(g => [3, 'CHARGING_STATION'].includes(g.type));
                const ids = group && Array.isArray(group.categories) ? group.categories.map(g => g.categoryId) : [];
                if (!ids.length) throw new Error('BMW_CHARGER_CATEGORY');
                return charge.searchCorridor(poi, ids, route, call, live);
            },
            async details(row) {
                const result = await call(poi, 'getPOIDetail', { poiID: row.poiID }, 2000); alive(token);
                const address = result.address || result.validatedLocation;
                const point = location(address);
                return point && { address, name: charge.stationName(row), latitude: point.latitude, longitude: point.longitude,
                    details: displayDetails(result.detail), poiId: poiId(row.poiID) || poiId(point.poiID) };
            },
            async trial(itinerary) {
                const candidateOwner = await calculation(owner.p, itinerary, plain, token, Math.min(deadline, now() + 6500), false);
                const result = await charge.routeMetrics(p, candidateOwner, itinerary.length, call);
                return { owner: candidateOwner, legs: itinerary.map((s, i) => result.get(i + 1)) };
            } });
    }
    async function calculate(command, token) {
        const replacement = command.action === 'charge-replan';
        if (!selected && !stops.length && !replacement) throw new Error('NO_DESTINATION');
        let candidateStops = stops;
        if (replacement) {
            if (!managed || command.routeKey !== managed.key || !managed.charging) return;
            const p = await proxy('trips');
            const trips = await p.currentTrips.getValue(); alive(token);
            const active = Array.isArray(trips) && trips.find(t => t.active && routeKey(t.routeIdentifer) === managed.key);
            const segments = active && active.tripDefinition && active.tripDefinition.tripSegment;
            if (!Array.isArray(segments) || !pendingSegment(segments[segments.length - 1])) throw new Error('BMW_ACTIVE_TRIP_UNAVAILABLE');
            candidateStops = tripStops({ tripSegment: segments.filter(s => pendingSegment(s) && !managed.automatic.includes(s.tripSegmentID)) });
            if (!candidateStops.length) throw new Error('BMW_ACTIVE_TRIP_UNAVAILABLE');
        }
        if (command.action === 'add-stop') {
            if (!selected) throw new Error('NO_DESTINATION');
            let remaining = stops;
            if (command.activeRoute === true) {
                const p = await proxy('trips'); const trips = await p.currentTrips.getValue(); alive(token);
                const active = Array.isArray(trips) ? trips.filter((trip) => trip && trip.active === true) : [];
                const definition = active.length === 1 && active[0].tripDefinition;
                const segments = definition && definition.tripSegment;
                const final = Array.isArray(segments) && segments[segments.length - 1];
                const pending = (segment) => segment && [2, 4, 'ACTIVATED', 'UPCOMING'].includes(segment.destinationStatus);
                if (!pending(final) || final.isERouteTripSegment === true || segments.length > 24) throw new Error('BMW_ACTIVE_TRIP_UNAVAILABLE');
                const manual = segments.filter((segment) => pending(segment) && segment.isERouteTripSegment !== true);
                remaining = tripStops({ tripSegment: manual });
                if (remaining.length !== manual.length) throw new Error('BMW_ACTIVE_TRIP_UNAVAILABLE');
            }
            if (remaining.length >= 12) throw new Error('STOP_LIMIT');
            // Insert before the final destination; manual stops are not automatic charging stops.
            candidateStops = remaining.slice();
            candidateStops.splice(Math.max(0, candidateStops.length - 1), 0, selected);
        } else if (command.action === 'route') candidateStops = [selected];
        await clearPlan(); alive(token);
        const p = await proxy('routing');
        const prefs = routeOptions(await p.userCommonOptions.getValue(), command.preferences); alive(token);
        let owner = await calculation(p, candidateStops, prefs, token, now() + 60000, true);
        let displayStops = candidateStops;
        try {
            const trip = await call(p, 'getTripDefinition', { sessionID: owner.id });
            alive(token);
            const found = tripStops(trip.tripDefinition);
            if (found.length) displayStops = found.map(stop => {
                const exact = candidateStops.find(item => item.latitude === stop.latitude && item.longitude === stop.longitude);
                return exact && !stop.poiId ? Object.assign({}, stop, { poiId: exact.poiId }) : stop;
            });
        } catch (_) { alive(token); }
        const car = charge.energyProfile(command.energy);
        const nativeStops = displayStops.some(stop => stop.charging);
        let proposal = null;
        if (car && prefs.eRoutePreference.eRoutesOn && !nativeStops) {
            update({ stops: displayStops.map(publicStop), plan: { key: routeKey(owner.route),
                charging: true, arrival: prefs.eRoutePreference.minSoCAtFinalDestination, origin: car.origin, chargeStatus: 'planning' } });
            try { proposal = await chargePlan(car, owner, candidateStops, prefs, command, token); }
            catch (_) { proposal = { status: 'unavailable' }; }
            if (closed || token !== generation) {
                if (proposal && proposal.owner) await discard(proposal.owner);
                alive(token);
            }
            if (proposal.owner) {
                await discard(owner);
                owner = routeSession = proposal.owner;
            }
            if (proposal.estimate) displayStops = proposal.estimate.itinerary;
        } else if (command.energy !== undefined && prefs.eRoutePreference.eRoutesOn && !nativeStops) {
            proposal = { status: 'unavailable' };
        }
        if (replacement && !(proposal && (proposal.owner || proposal.status === 'safe' && managed.automatic.length))) {
            await clearPlan(); update({ status: 'guiding', error: '', stops: [] }); return;
        }
        alive(token);
        owner.displayStops = displayStops;
        stops = candidateStops;
        plan = { route: owner.route, options: prefs, origin: car ? car.origin : validOrigin(command.origin), local: !!(proposal && proposal.owner),
            replaceKey: replacement ? managed.key : null };
        const proposed = proposal && proposal.estimate;
        const view = { key: routeKey(owner.route), charging: prefs.eRoutePreference.eRoutesOn,
            arrival: prefs.eRoutePreference.minSoCAtFinalDestination, origin: plan.origin,
            chargeStatus: proposal ? proposal.status : undefined, replacement: replacement || undefined };
        if (proposed) Object.assign(view, { metres: proposed.metres, seconds: proposed.seconds,
            detourSeconds: proposal.detourSeconds });
        update({ status: 'preview', plan: view, stops: displayStops.map(publicStop) });
        preview(owner, view);
        if (proposed) return;
        try {
            owner.infoSubscription = await routeReply(p.routeInfoUpdate.subscribe(event => {
                if (closed || routeSession !== owner || !state.plan || !event || !Array.isArray(event.routeInfoList)) return;
                const info = event.routeInfoList.find(e => routeKey(e.routeIdentifier) === routeKey(owner.route));
                const value = info && Array.isArray(info.routeInfos) && info.routeInfos.find(r => [1, 'ROUTE_INFO'].includes(r.key));
                const section = value && value.value && value.value.sectionInfo;
                const length = section && metres(section.length), duration = section && seconds(section.duration);
                if (length !== null && duration !== null && length < 50000000 && duration < 604800) {
                    update({ plan: Object.assign({}, state.plan, { metres: length, seconds: duration }) });
                    preview(owner, state.plan);
                }
            }), 3000, 'BMW_ROUTE_INFO_SUBSCRIBE_TIMEOUT', id => p.routeInfoUpdate.unsubscribe(id));
            alive(token);
            await call(p, 'requestRouteInfoUpdate', { useNextDestination: false, routeIdentifier: owner.route, routeInfoKeyList: ['ROUTE_INFO'] }, 3000);
            alive(token);
        } catch (_) { alive(token); }
    }
    return {
        managedState() { return managed; },
        snapshot() {
            if (search && search.waiting && !busy && now() - search.at > 30000 && state.status === 'loading') update({ status: 'error', error: 'BMW_SEARCH_TIMEOUT' });
            if (search && state.request === search.request && !busy && !search.waiting && !search.destroyed &&
                search.listSize > 0 && !rows.length && now() - search.finishedAt > 5000) update({ status: 'error', error: 'BMW_LIST_NOT_RECEIVED' });
            return Object.assign({}, state, { busy, mapPois, managed: managed && { key: managed.key, charging: managed.charging, reserve: managed.reserve,
                stop: managed.stop, origin: managed.origin, automatic: managed.automatic, stations: managed.stations } });
        },
        releaseDetail() { mapPoiGeneration++; return Promise.all([watch.dismiss(state.request, state.request), releasePoint()]); },
        async command(command, acknowledge = () => {}) {
            if (command && command.action === 'map-pois') return loadMapPois(command);
            if (command && command.action === 'stop-map-pois') { mapPoiGeneration++; return; }
            if (command && command.action === 'point-detail') return requestPoint(command);
            if (command && command.action === 'release-point-detail' && Number.isSafeInteger(command.request)) return releasePoint(command.request);
            if (command && command.action === 'release-detail' && Number.isInteger(command.request)) {
                return watch.dismiss(command.request, state.request);
            }
            if (!command || !Number.isSafeInteger(command.request) || command.request <= 0) return;
            const action = command.action;
            const receipt = status => acknowledge({ request: command.request, status });
            if (closed) return receipt('closed');
            if (command.request <= state.request) return receipt('obsolete');
            if (busy) return receipt('busy');
            const isSearch = ['search', 'chargers', 'parking'].includes(action);
            if (!isSearch && !['select', 'select-map-poi', 'restore', 'route', 'add-stop', 'recalculate', 'charge-replan', 'start', 'stop', 'cancel', 'itinerary', 'guidance-setting'].includes(action)) return receipt('invalid');
            if (action === 'search' && (typeof command.query !== 'string' || !command.query.trim() || command.query.length > 140)) return receipt('invalid');
            if (action === 'guidance-setting' && (!Object.prototype.hasOwnProperty.call(contracts.guidance.attributes, command.setting) || typeof command.enabled !== 'boolean')) return receipt('invalid');
            if (action === 'charge-replan' && (!managed || command.routeKey !== managed.key || !managed.charging)) return receipt('obsolete');
            const token = ++generation; busy = true; mapPoiGeneration++;
            commandReceipt = receipt;
            receipt('accepted');
            update({ request: command.request, error: '', status: action === 'guidance-setting' ? state.status : ['route', 'add-stop', 'recalculate', 'charge-replan'].includes(action) ? 'calculating' : 'loading' });
            try {
                if (action !== 'guidance-setting') { watch.close(); releasePoint(); }
                alive(token);
                if (action === 'guidance-setting') {
                    const p = await proxy('guidance'); alive(token);
                    const attribute = p[command.setting];
                    if (!attribute || typeof attribute.setValue !== 'function') throw new Error('BMW_GUIDANCE_SETTING_UNAVAILABLE');
                    // Explicit individual preference change. No startup writes, batch enabling or retry.
                    await attribute.setValue(command.enabled); alive(token);
                    const value = await attribute.getValue();
                    alive(token);
                    if (typeof value === 'boolean' && options.onGuidanceSetting) options.onGuidanceSetting(command.setting, value);
                    if (value !== command.enabled) throw new Error('BMW_GUIDANCE_SETTING_REJECTED');
                } else if (isSearch) {
                    selected = null;
                    update({ query: action === 'parking' ? 'Aparcamientos cercanos' :
                        action === 'chargers' ? 'Cargadores cercanos' : clean(command.query), results: [], selected: null });
                    await startSearch(command, token);
                } else if (action === 'select') await choose(command, token);
                else if (action === 'select-map-poi') await chooseMapPoi(command, token);
                else if (action === 'restore') {
                    const bookmark = command.bookmark, point = bookmark && location(bookmark.address);
                    if (!point || typeof bookmark.name !== 'string' || Buffer.byteLength(JSON.stringify(bookmark.address)) > 24000) throw new Error('INVALID_SAVED_DESTINATION');
                    selected = { name: clean(bookmark.name), address: clone(bookmark.address), latitude: point.latitude, longitude: point.longitude };
                    update({ status: 'detail', selected: { name: selected.name, address: selected.address, latitude: point.latitude, longitude: point.longitude, phone: '', details: [] } });
                }
                else if (action === 'itinerary') {
                    let displayStops = routeSession && routeSession.displayStops || stops;
                    if (!stops.length) {
                        const p = await proxy('trips'); const trips = await p.currentTrips.getValue(); alive(token);
                        const activeTrip = Array.isArray(trips) && trips.find((t) => t.active === true);
                        displayStops = activeTrip ? tripStops(activeTrip.tripDefinition) : [];
                        stops = displayStops.filter((s) => !s.charging).slice(0, 12);
                    }
                    update({ status: plan ? 'preview' : 'results', stops: displayStops.map(publicStop) });
                }
                else if (['route', 'add-stop', 'recalculate', 'charge-replan'].includes(action)) await calculate(command, token);
                else if (action === 'start') {
                    if (!plan || !routeSession) throw new Error('NO_ROUTE');
                    if (plan.replaceKey) {
                        const t = await proxy('trips');
                        const routes = await t.currentTrips.getValue(); alive(token);
                        if (!Array.isArray(routes) || !routes.some(r => r.active && routeKey(r.routeIdentifer) === plan.replaceKey))
                            throw new Error('BMW_ACTIVE_TRIP_UNAVAILABLE');
                    }
                    const p = await proxy('guidance'); alive(token);
                    const previous = managed;
                    if (plan.replaceKey && typeof p.startGuidance2 === 'function') {
                        await call(p, 'startGuidance2', { route: plan.route, startGuidanceInfo: {
                            startGuidanceReason: 'TRIP_MODIFICATION', startGuidanceCaller: 'APP' } });
                    } else await call(p, 'startGuidance', { route: plan.route });
                    routeSession.started = true;
                    if (plan.replaceKey && previous && Number.isInteger(previous.session) && previous.session !== routeSession.id) {
                        const t = await proxy('trips');
                        const routes = await t.currentTrips.getValue().catch(() => null);
                        if (Array.isArray(routes) && routes.some(r => r.active && routeKey(r.routeIdentifer) === routeKey(plan.route)) &&
                            !routes.some(r => r.active && r.routeIdentifer && r.routeIdentifer.sessionID === previous.session))
                            await discard({ id: previous.session, p: routeSession.p });
                    }
                    const first = routeSession.displayStops.find(s => s.localCharge) || routeSession.displayStops[routeSession.displayStops.length - 1];
                    managed = { key: routeKey(plan.route), session: routeSession.id, charging: plan.options.eRoutePreference.eRoutesOn && !routeSession.displayStops.some(s => s.charging),
                        origin: plan.replaceKey && previous && previous.origin || plan.origin,
                        automatic: routeSession.displayStops.map((s, i) => s.localCharge ? i + 1 : 0).filter(Boolean),
                        reserve: first && first.localCharge ? Math.max(5, plan.options.eRoutePreference.minSoCAtChargingStation || 10) :
                            plan.options.eRoutePreference.minSoCAtFinalDestination || 10,
                        stop: first && { latitude: first.latitude, longitude: first.longitude, charging: !!first.localCharge },
                        stations: routeSession.displayStops.map((s, i) => s.localCharge && Object.assign({ id: i + 1 }, publicStop(s))).filter(Boolean) };
                    plan = null;
                    update({ status: 'guiding', plan: null });
                } else if (action === 'stop') {
                    const p = await proxy('guidance'); alive(token);
                    await call(p, 'stopGuidance');
                    if (routeSession) routeSession.started = false;
                    managed = undefined; await clearPlan(); update({ status: 'idle', plan: null, stops: [] }); stops = [];
                } else { await clearSearch(); await clearPlan(); update({ status: 'idle', results: [], plan: null }); }
            } catch (error) {
                update({ status: action === 'guidance-setting' ? state.status : 'error', error: clean(error.message) });
                if (isSearch) await clearSearch();
                if (['route', 'add-stop', 'recalculate', 'charge-replan'].includes(action)) await clearPlan();
            } finally {
                busy = false;
                commandReceipt = undefined;
                if (trace) trace({ request: command.request, generation: token, phase: closed ? 'discarded' : state.status });
                if (closed) await finishClose();
                else locateResults(search);
            }
        },
        stop() {
            releasePoint();
            closed = true; generation++;
            if (commandReceipt) commandReceipt('cancelled');
            if (!busy) return finishClose();
        }
    };
}
module.exports = { createActions, contracts, routeOptions, tripDefinition, resultLabel, location, tripStops, metres, seconds };
