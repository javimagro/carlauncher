'use strict';

const { clean, displayDetails } = require('./navegacion-detalle.js');
const safe = fn => Promise.resolve().then(fn).catch(() => undefined);
const routeKey = r => r && r.sessionID + ':' + r.routeHandle;
const measure = (a, b) => {
    const rad = Math.PI / 180;
    const h = Math.pow(Math.sin((b.latitude - a.latitude) * rad / 2), 2) +
        Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.pow(Math.sin((b.longitude - a.longitude) * rad / 2), 2);
    return 12742000 * Math.asin(Math.sqrt(Math.min(1, h)));
};
const point = p => p && Number.isFinite(p.latitude) && Math.abs(p.latitude) <= 90 &&
    Number.isFinite(p.longitude) && Math.abs(p.longitude) <= 180;

function energyProfile(e) {
    if (!e || !point(e.origin) || !Number.isFinite(e.capacityWh) || e.capacityWh < 20000 || e.capacityWh > 150000 ||
        !Number.isFinite(e.availableWh) || e.availableWh < 0 || e.availableWh > e.capacityWh ||
        !Number.isFinite(e.kwh100) || e.kwh100 < 8 || e.kwh100 > 60) return null;
    return { origin: { latitude: e.origin.latitude, longitude: e.origin.longitude },
        capacity: e.capacityWh / 1000, available: e.availableWh / 1000, kwh100: e.kwh100,
        temperature: Number.isFinite(e.temperature) && e.temperature >= -40 && e.temperature <= 85 ? e.temperature : null };
}
function legEnergy(leg, car) {
    const speed = leg.seconds > 0 ? 3.6 * leg.metres / leg.seconds : 0;
    // Keep an explicit reserve for the unknown grade and for consumption above the recent average.
    const rate = Math.max(car.kwh100, speed >= 95 ? 21 : 15) * 1.12;
    return rate * leg.metres / 100000;
}
function chargeTime(car, from, to, station) {
    const temperatureFactor = car.temperature !== null && car.temperature < 17 ? 0.65 : 0.9;
    const bands = [[0.38, 155], [0.6, 125], [0.8, 85], [0.9, 48], [1, 30]];
    let seconds = 0, bottom = 0;
    for (const [top, max] of bands) {
        const kwh = Math.max(0, Math.min(to, car.capacity * top) - Math.max(from, car.capacity * bottom));
        seconds += 3600 * kwh / Math.min(station.powerKw, max * temperatureFactor);
        bottom = top;
    }
    return Math.ceil(seconds + 240);
}
function evaluate(car, stops, legs, reserve, finalReserve) {
    if (legs.length !== stops.length || legs.some(l => !l || !Number.isFinite(l.metres) || !Number.isFinite(l.seconds))) return null;
    const required = legs.map(l => legEnergy(l, car));
    const percent = value => Math.max(0, Math.min(100, Math.floor(100 * value / car.capacity)));
    let available = car.available, seconds = 0, metres = 0;
    const itinerary = [];
    for (let i = 0; i < stops.length; i++) {
        const station = stops[i].localCharge;
        available -= required[i];
        seconds += legs[i].seconds;
        metres += legs[i].metres;
        const minimum = car.capacity * (i === stops.length - 1 ? finalReserve : reserve) / 100;
        if (available < minimum) return null;
        const entry = Object.assign({}, stops[i], { arrivalSoc: percent(available) });
        if (station) {
            let needed = 0, end = i + 1;
            for (; end < stops.length; end++) {
                needed += required[end];
                if (stops[end].localCharge || end === stops.length - 1) break;
            }
            needed += car.capacity * (end === stops.length - 1 ? finalReserve : reserve) / 100;
            needed = Math.ceil(needed / car.capacity * 100) / 100 * car.capacity;
            if (needed > car.capacity) return null;
            if (needed > available) {
                entry.chargeSeconds = chargeTime(car, available, needed, station);
                seconds += entry.chargeSeconds;
                available = needed;
            }
            entry.departureSoc = percent(available);
            entry.powerKw = station.powerKw;
            entry.details = station.details;
        }
        itinerary.push(entry);
    }
    return { itinerary, seconds, metres };
}
function hasCompatibleData(lines, minimum, operator) {
    if (!lines.some(line => /\b(?:CCS\s*2|combo\s*2)\b/i.test(line))) return null;
    // A row with several power estimates cannot safely attribute the highest to CCS2.
    const rates = lines.filter(line => !/\bAC\b|altern[ao]/i.test(line))
        .map(line => /\b(\d{2,3})(?:[.,]\d+)?\s*kW(?!h)\b/i.exec(line) || /\bkW\b\)?\s*·\s*(\d{2,3})\b/i.exec(line))
        .filter(Boolean).map(match => Number(match[1])).filter(v => v >= 20 && v <= 400);
    const power = rates.length ? Math.min.apply(null, rates) : 0;
    if (power < minimum || operator && !lines.some(line => line.toLowerCase().includes(operator.toLowerCase()))) return null;
    return power;
}
function waypointCandidates(rows) {
    const out = [], ids = new Set();
    for (const row of rows) {
        if (!row || !row.poiID || row.POIAdditionalInfo && row.POIAdditionalInfo.isGuidable === false) continue;
        const id = JSON.stringify(row.poiID);
        if (!ids.has(id)) { ids.add(id); out.push(row); }
    }
    const priority = r => r.sideOfRoute && r.sideOfRoute.isOnRoute ? 0 : r.sideOfRoute && r.sideOfRoute.isOnRightSideOfRoute ? 1 : 2;
    return out.sort((a, b) => priority(a) - priority(b));
}
function searchCorridor(p, categories, route, call, live) {
    return searchPoiResults(p, categories, call, live, route, 4000, 32);
}
function searchNearbyPois(p, categories, call, live) {
    return searchPoiResults(p, categories, call, live, null, 2500, 8);
}
async function searchPoiResults(p, categories, call, live, route, radius, limit) {
    const handles = [], rows = [];
    let id, view, complete = false, finish;
    const done = new Promise(resolve => { finish = resolve; });
    const check = () => { if (complete && rows.length) finish(); };
    let timer;
    function cleanup(method, args) { return safe(() => p[method](args, 1500)); }
    try {
        const session = await call(p, 'createPOISearchSession', undefined, 2300);
        id = session.sessionID;
        if (!Number.isInteger(id) || !live()) return [];
        const status = p.searchStatus, list = p.resultList;
        const listen = async (event, receive) => {
            // On a timeout an eventual subscription still belongs to this search.
            let expired = false, timeout;
            const pending = event.subscribe(receive);
            try {
                const sub = await Promise.race([pending, new Promise((resolve, reject) => {
                    timeout = setTimeout(() => { expired = true; reject(new Error('POI_SUBSCRIPTION')); }, 1800);
                })]);
                handles.push([event, sub]);
            } finally {
                clearTimeout(timeout);
                if (expired) pending.then(sub => safe(() => event.unsubscribe(sub)), () => {});
            }
        };
        await listen(status, e => {
            if (!live()) return finish();
            if (e && e.sessionID === id && [3, 'FINISHED'].includes(e.searchState && e.searchState.searchStatus)) { complete = true; check(); }
        });
        await listen(list, e => {
            if (!live()) return finish();
            const v = e && e.viewUpdateInfo && e.viewUpdateInfo.viewId;
            const data = e && e.resultList;
            if (v && v.listname === String(id) && (!view || view.view === v.view) &&
                data && data.sessionID === id && Array.isArray(data.poiResultElement)) {
                rows.splice(0, rows.length, ...data.poiResultElement.slice(0, limit)); check();
            }
        });
        const step = async (method, args) => {
            if (!live()) throw new Error('CANCELLED');
            return call(p, method, Object.assign({ sessionID: id }, args), 2200);
        };
        if (route) await step('setRoute', { routeIdentifier: route });
        else await step('setCCPLocation', {});
        await step('setCategories', { categoryList: categories, excludedCategoryList: [] });
        await step('setSearchConfiguration', { searchRadius: radius, maxNumberOfResult: limit });
        await step('startPOISearch', { inputString: '' });
        const result = await call(p, 'createViewByIndex', { list: { listname: String(id) }, viewsize: limit, position: 0, policy: 'START', offset: 0 }, 2200);
        view = result.view;
        if (!view || view.listname !== String(id)) return [];
        timer = setTimeout(finish, 2600);
        await done;
        return rows;
    } finally {
        clearTimeout(timer);
        handles.forEach(([event, sub]) => safe(() => event.unsubscribe(sub)));
        if (view) await cleanup('destroyView', { view });
        if (Number.isInteger(id)) {
            await cleanup('cancelPOISearch', { sessionID: id });
            await cleanup('deletePOISearchSession', { sessionID: id });
        }
    }
}
function routeMetrics(p, owner, count, call) {
    const legs = new Map(), route = owner.route, key = routeKey(route);
    const unit = { 1: .001, 2: 1, 3: 60, 4: 3600, MILLISECONDS: .001, SECONDS: 1, MINUTES: 60, HOURS: 3600 };
    function record(id, list) {
        if (!Number.isInteger(id) || id < 1 || id > count || !Array.isArray(list)) return;
        const entry = list.find(r => r && [1, 'ROUTE_INFO'].includes(r.key));
        const section = entry && entry.value && entry.value.sectionInfo;
        const m = section && section.length && section.length.rawLengthMeter;
        const time = section && section.duration;
        const seconds = time && time.duration * unit[time.timebase];
        if (Number.isFinite(m) && m >= 0 && m < 50000000 && Number.isFinite(seconds) && seconds >= 0 && seconds < 604800)
            legs.set(id, { metres: m, seconds });
    }
    async function read(proxy, notification, request, stop, args, apply) {
        const event = proxy && proxy[notification];
        if (!event || !proxy[request]) return;
        let resolve, subscription, timer, late = false, pending;
        const done = new Promise(r => { resolve = r; });
        try {
            pending = event.subscribe(input => { apply(input); if (legs.size >= count) resolve(); });
            subscription = await Promise.race([pending, new Promise((r, reject) => {
                timer = setTimeout(() => { late = true; reject(new Error('ROUTE_INFO_SUBSCRIPTION')); }, 1800);
            })]);
            clearTimeout(timer);
            await call(proxy, request, args, 2200);
            timer = setTimeout(resolve, 2100);
            await done;
        } catch (_) {
            if (late) pending.then(sub => safe(() => event.unsubscribe(sub)), () => {});
        } finally {
            clearTimeout(timer);
            if (subscription !== undefined) {
                safe(() => event.unsubscribe(subscription));
                await safe(() => proxy[stop]({ routeIdentifier: route }, 1500));
            }
        }
    }
    return read(p, 'routeInfoUpdate', 'requestRouteInfoUpdate', 'stopRouteInfoUpdate', {
        routeIdentifier: route, tripSegmentUpdateSelection: 'ALL_SEGMENTS', routeInfoKeyList: ['ROUTE_INFO'],
        includeInterpolationPoints: false
    }, input => {
        if (!input || routeKey(input.routeIdentifier) !== key || !Array.isArray(input.routeInfoList)) return;
        for (const row of input.routeInfoList.slice(0, 48)) {
            if (row && (!row.interpolationPointID || row.interpolationPointID === '0')) record(row.tripSegmentID, row.routeInfos);
        }
    }).then(async () => {
        if (legs.size < count) await read(owner.p, 'routeInfoUpdateForTripSegments', 'requestRouteInfoUpdateForTripSegments',
            'stopRouteInfoUpdateForTripSegments', { routeIdentifier: route }, input => {
                if (!input || routeKey(input.routeIdentifier) !== key || !Array.isArray(input.routeInfoSegmentList)) return;
                for (const row of input.routeInfoSegmentList.slice(0, 48)) if (row) record(row.tripSegmentID, row.routeInfoList);
            });
        if (count === 1 && !legs.size) await read(owner.p, 'routeInfoUpdate', 'requestRouteInfoUpdate', 'stopRouteInfoUpdate',
            { routeIdentifier: route, useNextDestination: false, routeInfoKeyList: ['ROUTE_INFO'] }, input => {
                const results = input && input.routeInfoList;
                const current = Array.isArray(results) && results.find(r => r && routeKey(r.routeIdentifier) === key);
                if (current) record(1, current.routeInfos);
            });
        return legs;
    });
}

async function chooseStop(options) {
    const { car, route, stops, baseLegs, find, details, trial, discard, live, reserve, finalReserve,
        minPower, operator, excluded, minNextMetres } = options;
    const direct = evaluate(car, stops, baseLegs, reserve, finalReserve);
    if (direct) return { status: 'safe', estimate: direct };
    // Without a baseline length or ordered stops the remaining route cannot be evaluated safely.
    if (!baseLegs.length || !baseLegs.every(Boolean) || stops.length > 10) return { status: 'unavailable' };
    const candidates = [];
    for (const row of waypointCandidates(await find(route)).slice(0, 10)) {
        if (!live()) break;
        try {
            const stop = await details(row);
            if (!point(stop) || !stop.address || point(excluded) && measure(excluded, stop) < 70 || stops.some(s => point(s) && measure(s, stop) < 70)) continue;
            const powerKw = hasCompatibleData(stop.details, minPower, operator);
            if (!powerKw || stop.details.some(line => /\b(?:sin servicio|fuera de servicio|out of service|temporarily closed)\b/i.test(line))) continue;
            const priority = row.sideOfRoute && (row.sideOfRoute.isOnRoute || row.sideOfRoute.isOnRightSideOfRoute) ? 0 : 160;
            stop.localCharge = { powerKw, priority, details: stop.details.slice(0, 4) };
            candidates.push(stop);
        } catch (_) {}
        if (candidates.length >= 5) break;
    }
    const baseline = baseLegs.reduce((total, leg) => total + leg.seconds, 0);
    const singles = [];
    let best;
    async function score(added) {
        let calc, keep = false;
        try {
            const itinerary = added.concat(stops);
            calc = await trial(itinerary);
            if (!live()) return;
            const first = calc.legs[0];
            if (!first || first.metres < Math.max(minNextMetres || 0, measure(car.origin, added[0]) * .94)) return;
            if (added.length === 1) singles.push({ stop: added[0], from: first.metres });
            const result = evaluate(car, itinerary, calc.legs, reserve, finalReserve);
            if (!result || !result.itinerary.some(s => s.chargeSeconds)) return;
            const cost = result.seconds + added.reduce((sum, s) => sum + s.localCharge.priority, 0);
            if (cost < (best ? best.cost : Infinity)) {
                if (best) await discard(best.owner);
                best = { owner: calc.owner, result, cost, detourSeconds: Math.max(0, calc.legs.reduce((sum, l) => sum + l.seconds, 0) - baseline) };
                keep = true;
            }
        } catch (_) {}
        finally { if (calc && !keep) await discard(calc.owner); }
    }
    for (const candidate of candidates) { if (!live()) break; await score([candidate]); }
    if (!best && live()) {
        singles.sort((a, b) => a.from - b.from);
        let pairs = 0;
        for (let i = 0; i + 1 < singles.length && live() && pairs < 3; i++) {
            for (let j = singles.length - 1; j > i && live() && pairs < 3; j--) {
                pairs++;
                await score([singles[i].stop, singles[j].stop]);
            }
        }
    }
    if (!live() && best) { await discard(best.owner); best = null; }
    return best ? { status: 'ready', owner: best.owner, estimate: best.result, detourSeconds: best.detourSeconds } : { status: 'no-stop' };
}
function stationName(row) { return clean(row.poiName).trim() || 'Estación de carga'; }

module.exports = { energyProfile, evaluate, hasCompatibleData, searchCorridor, searchNearbyPois, routeMetrics, chooseStop, stationName, displayDetails };
