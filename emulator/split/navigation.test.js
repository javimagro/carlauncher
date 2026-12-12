'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createProbe, report, services, tripSummary, polyline } = require('../../apps/javi_carlauncher/navegacion-bmw');
const { consume, createNavigation, decodePolyline, routeGeometry, validate } = require('../../native/javi-carlab/navigation-model');
const { drawNavigation, projection, controls } = require('../../native/javi-carlab/navigation-view');
const { Recorder } = require('../../native/javi-carlab/vendor/kit_record');
const { EventEmitter, once } = require('node:events');
const net = require('node:net');
const createSession = require('../../native/javi-carlab/drivehub-session');
const flush = () => new Promise((resolve) => setImmediate(resolve));
const encoded = '_p~iF~ps|U_ulLnnqC_mqNvxq`@';
const end = { latitude: 43.252, longitude: -126.453 };
function frame() {
    return { version: 1, at: 1000, state: 'active', routeStatus: 'ready', theme: 'day', electricRouting: true,
        route: { key: '1:2', at: 1000, encoded }, destinationsKnown: true,
        destinations: [{ position: Object.assign({}, end), charging: false, final: true, metres: 12345, seconds: 1234 }],
        segments: [{ name: 'Estación de carga', charging: false, preferences: { enabled: true, arrivalMinimum: 10 } }] };
}
test('BMW E5 polyline matches the public oracle, verifies its endpoint and bounds malformed geometry', () => {
    assert.deepEqual(decodePolyline(encoded), [{ latitude: 38.5, longitude: -120.2 }, { latitude: 40.7, longitude: -120.95 }, end]);
    assert.equal(routeGeometry(encoded, end).length, 3);
    assert.throws(() => routeGeometry(encoded, { latitude: 40, longitude: -3 }), /mismatch/);
    assert.throws(() => routeGeometry(encoded, null), /missing/);
    for (const s of ['_', '??_', '\u00e9?', '~~~~~~~?', '?'.repeat(65537), '']) assert.throws(() => decodePolyline(s));
    assert.equal(polyline([-193, 63]), null);
    assert.equal(polyline(Buffer.from(encoded)), encoded);
});
test('navigation transport preserves split UTF-8 and rejects invalid or oversized messages', () => {
    const rows = [], read = consume((f) => rows.push(f));
    const bytes = Buffer.from(JSON.stringify(frame()) + '\n');
    for (const byte of bytes) assert.equal(read(Buffer.from([byte])), true);
    assert.equal(rows[0].segments[0].name, 'Estación de carga');
    assert.equal(consume(() => {})(Buffer.alloc(128 * 1024 + 1, 65)), false);
    for (const mutate of [(f) => { f.state = 'unknown'; }, (f) => { f.destinations[0].position.latitude = 91; },
        (f) => { f.route.encoded = '<'; }, (f) => { f.segments[0].preferences.arrivalMinimum = -1; }]) {
        const f = frame(); mutate(f); assert.equal(validate(f), false);
    }
});
test('a stale traffic report leaves the navigator connected and keeps the current route', () => {
    const model = createNavigation();
    const read = consume(f => model.receive(f, f.at));
    const active = { ...frame(), routeKey: '1:2', traffic: { key: '1:2', status: 'heavy', delaySeconds: 240 } };
    const publish = packet => read(Buffer.from(JSON.stringify(packet) + '\n'));
    assert.equal(publish(active), true);
    assert.equal(model.snapshot(1000).traffic.status, 'heavy');
    const currentPoints = model.snapshot(1000).points;

    const badTraffic = [
        { ...active.traffic, key: '1:1' },
        { ...active.traffic, delaySeconds: -1 },
        { ...active.traffic, detail: 'unrecognised' }
    ];
    badTraffic.forEach((traffic, index) => {
        const at = 2000 + index * 1000;
        const packet = { ...active, at, traffic, destinations: [{ ...active.destinations[0], seconds: at }] };
        assert.equal(validate(packet), false);
        assert.equal(publish(packet), true);
        const current = model.snapshot(at);
        assert.equal(current.traffic, undefined);
        assert.equal(current.destinations[0].seconds, at);
        assert.strictEqual(current.points, currentPoints);
    });
    assert.equal(publish({ ...active, at: 4500 }), true);
    assert.equal(model.snapshot(4500).traffic.status, 'heavy');
    assert.equal(publish({ ...active, at: 4900, state: 'unknown' }), false);
});

test('a replacement route never paints the old route shape or reuses its geometry identity', () => {
    const model = createNavigation();
    const read = consume(f => model.receive(f, f.at));
    const publish = packet => read(Buffer.from(JSON.stringify(packet) + '\n'));
    const original = { ...frame(), routeKey: '1:2' };
    assert.equal(publish(original), true);
    const oldPoints = model.snapshot(1000).points;
    assert.equal(oldPoints.length, 3);

    const updated = { ...original, at: 2000, routeKey: '1:3' };
    assert.equal(publish(updated), true);
    const waiting = model.snapshot(2000);
    assert.equal(waiting.routeKey, '1:3');
    assert.equal(waiting.traffic, undefined);
    assert.equal(waiting.routeStatus === 'ready', false);
    assert.equal(waiting.points.length, 0);

    const current = { ...updated, at: 3000, route: { ...original.route, at: 3000, key: '1:3' } };
    assert.equal(publish(current), true);
    assert.deepEqual(model.snapshot(3000).points, oldPoints);
    assert.notStrictEqual(model.snapshot(3000).points, oldPoints);
    assert.equal(publish({ ...current, at: 4000, routeKey: '1:4', route: { ...current.route, at: 4000, key: '1:4' } }), true);
    assert.notStrictEqual(model.snapshot(4000).points, model.snapshot(3000).points);
});

test('refreshing the same BMW route keeps its verified endpoint during a partial arrival update', () => {
    const model = createNavigation();
    const publish = packet => consume(f => model.receive(f, f.at))(Buffer.from(JSON.stringify(packet) + '\n'));
    const original = { ...frame(), routeKey: '1:2' };
    assert.equal(publish(original), true);
    const initial = model.snapshot(1000);
    assert.equal(initial.points.length, 3);

    const refresh = { ...original, at: 2000, route: { ...original.route, at: 2000, encoded: encoded + '??' },
        destinations: [{ ...original.destinations[0], position: null, seconds: 900 }] };
    assert.equal(publish(refresh), true);
    const updated = model.snapshot(2000);
    assert.equal(updated.destinations[0].seconds, 900);
    assert.equal(updated.points.length, 4);
    assert.deepEqual(updated.points[3], end);

    const newRoute = { ...refresh, at: 3000, routeKey: '1:3', route: { ...refresh.route, key: '1:3', at: 3000 } };
    assert.equal(publish(newRoute), true);
    assert.equal(model.snapshot(3000).points.length, 0);
});

test('malformed optional maneuver map hints do not interrupt a BMW maneuver or route', () => {
    const model = createNavigation();
    const read = consume(f => model.receive(f, f.at));
    const publish = packet => read(Buffer.from(JSON.stringify(packet) + '\n'));
    const instruction = { kind: 'intersection', direction: 'RIGHT', metres: 80, road: 'Calle del ensayo', exit: null,
        turnPoint: { latitude: 38.5, longitude: -120.2 } };
    const active = { ...frame(), instruction };
    assert.equal(validate(active), true);
    assert.equal(publish(active), true);
    const start = model.snapshot(1000);
    assert.deepEqual(start.instruction.turnPoint, instruction.turnPoint);
    const malformed = { ...active, at: 2000, instruction: { ...instruction, turnPoint: { latitude: 91, longitude: 0 } } };
    assert.equal(validate(malformed), false);
    assert.equal(publish(malformed), true);
    const current = model.snapshot(2000);
    assert.equal(current.instruction.turnPoint, undefined);
    assert.equal(current.instruction.direction, 'RIGHT');
    assert.strictEqual(current.points, start.points);

    const roundabout = { kind: 'roundabout', direction: 'NONE', metres: 80, road: 'Calle del ensayo', exit: 2,
        roundaboutExit: { from: start.instruction.turnPoint, to: end } };
    const next = { ...active, at: 3000, instruction: roundabout };
    assert.equal(validate(next), true);
    assert.equal(publish(next), true);
    assert.deepEqual(model.snapshot(3000).instruction.roundaboutExit, roundabout.roundaboutExit);
    const badExit = { ...next, at: 4000, instruction: { ...roundabout, roundaboutExit: { from: end } } };
    assert.equal(validate(badExit), false);
    assert.equal(publish(badExit), true);
    assert.equal(model.snapshot(4000).instruction.exit, 2);
    assert.equal(model.snapshot(4000).instruction.roundaboutExit, undefined);
    assert.strictEqual(model.snapshot(4000).points, start.points);
});

test('navigation removes stale data and never presents endpoint-mismatched or inactive geometry', () => {
    const model = createNavigation();
    model.receive(frame(), 1000);
    assert.equal(model.snapshot(1001).points.length, 3);
    assert.equal(model.snapshot(7000).state, 'unavailable');
    const changed = frame(); changed.destinations[0].position = { latitude: 40, longitude: -3 };
    model.receive(changed, 2000);
    assert.equal(model.snapshot(2000).points.length, 0);
    assert.equal(model.snapshot(2000).geometryError, 'route-endpoint-mismatch');
    model.receive(Object.assign(frame(), { state: 'inactive', route: null, destinations: [], segments: [] }), 2000);
    assert.equal(model.snapshot(2000).points.length, 0);
    model.receive(null, 3000); assert.equal(model.snapshot(3000).state, 'unavailable');
});
test('the active itinerary retains completed stops while BMW updates the remaining guidance', () => {
    const model = createNavigation();
    const a = { ...frame(), route: null, routeKey: '1:2' };
    const visited = { id: 1, name: 'Recarga visitada', charging: true, completed: true, preferences: null };
    const pending = { id: 2, name: 'Destino', charging: false, completed: false, preferences: null };
    model.receive({ ...a, segments: [visited, pending] }, 1000);
    model.receive({ ...a, at: 2000, segments: [], destinations: [{ ...a.destinations[0], metres: 8700 }] }, 2000);
    assert.deepEqual(model.snapshot(2000).segments, [visited, pending]);
    assert.equal(model.snapshot(2000).destinations[0].metres, 8700);
    model.receive({ ...a, at: 3000, segments: [pending] }, 3000);
    assert.deepEqual(model.snapshot(3000).segments, [visited, pending]);
    model.receive({ ...a, at: 4000, routeKey: '1:3', segments: [pending] }, 4000);
    assert.deepEqual(model.snapshot(4000).segments, [pending]);
});
function rig(state, create = true, withTraffic = false) {
    const callbacks = {}, timers = [], calls = [], disposed = [], removed = [];
    const values = { guidanceState: state, currentRoute: { sessionID: 1, routeHandle: 2 },
        allDestinationsInfo: [{ position: Object.assign({ coordinatesValid: true }, end), isCheckeredFlag: true,
            isChargingStation: false, travelTime: 1234, formattedDistance: { rawDistance: 12345 } }],
        currentTrips: [], eRoutesOn: true, dayNightMode: 'DAY' };
    const proxies = {};
    Object.keys(services).forEach((key) => {
        const spec = services[key], p = { dispose() { disposed.push(key); } };
        (spec.attributes || []).forEach((name) => { p[name] = {
            async getValue() { return values[name]; },
            async subscribe(fn) { callbacks[name] = fn; return name; },
            async unsubscribe(id) { removed.push(id); }
        }; });
        if (key === 'guidance') {
            p.activeRouteChanged = { async subscribe(fn) { callbacks.activeRouteChanged = fn; return 'activeRouteChanged'; },
                async unsubscribe(id) { removed.push(id); } };
        }
        if (key === 'routing') {
            p.routeExported = { async subscribe(fn) { callbacks.exported = fn; return 42; }, async unsubscribe(id) { removed.push(id); } };
            p.exportActiveRoute = async (args) => { calls.push(args); return { ExportRouteError: 'NO_ERROR' }; };
        }
        if (key === 'trips' && withTraffic) {
            p.routeInfoUpdate = { async subscribe(fn) { callbacks.traffic = fn; return 'traffic'; }, async unsubscribe() {} };
            p.requestRouteInfoUpdate = async () => ({ RequestRouteInfoError: 'NO_ERROR' });
            p.stopRouteInfoUpdate = async () => {};
        }
        proxies[spec.name] = p;
    });
    let time = 1000;
    const builders = { async buildAndInitTypedProxy(name, instance) {
        assert.equal(instance, name === services.light.name ? '1' : 'Main_Instance');
        return proxies[name];
    } };
    const probe = create && createProbe(builders,
        { now: () => time, every(fn, ms) { const t = { fn, ms }; timers.push(t); return t; }, cancel(t) { t.cancelled = true; } });
    return { probe, builders, callbacks, timers, calls, disposed, removed, values, proxies,
        advance(n) { time += n; }, async tick(ms) { timers.filter((t) => !t.cancelled && t.ms === ms).forEach((t) => t.fn()); await flush(); } };
}

test('BMW recalculation with the same route handle drains the previous export and its traffic before using the replacement', async t => {
    const r = rig('ACTIVE', true, true);
    t.after(() => r.probe.stop());
    await flush();
    r.callbacks.allDestinationsInfo(r.values.allDestinationsInfo);
    await r.tick(1000);
    const event = { exportSuccess: true, referencingMethod: 'POLYLINE', encodedRoute: encoded,
        routeIdentifier: r.values.currentRoute };
    r.callbacks.exported(event);
    r.values.currentTrips = [{ active: true, routeIdentifer: r.values.currentRoute, tripDefinition: {
        tripSegment: [{ tripSegmentID: 8, destinationStatus: 'ACTIVATED' }]
    } }];
    r.callbacks.currentTrips(r.values.currentTrips);
    assert.equal(r.probe.snapshot().route.encoded, encoded);
    await flush();
    const traffic = trafficStatus => r.callbacks.traffic({ routeIdentifier: r.values.currentRoute,
        routeInfoList: [{ tripSegmentID: 8, routeInfos: [{ key: 'TRAFFIC_STATUS', value: { trafficStatus } }] }] });
    traffic({ roadBlocked: true });
    assert.equal(r.probe.snapshot().traffic.status, 'blocked');

    // BMW may signal a change between the method's acceptance and its export event.
    r.advance(1000);
    r.callbacks.activeRouteChanged({ routeChangeCause: 'DETOUR' });
    traffic({ roadBlocked: true });
    assert.equal(r.probe.snapshot().traffic, undefined);
    assert.equal(r.probe.snapshot().route, null);
    assert.equal(r.probe.snapshot().destinations[0].metres, 12345);
    await r.tick(1000);
    assert.equal(r.calls.length, 2);

    r.callbacks.activeRouteChanged({ routeChangeCause: 2 });
    await r.tick(1000);
    assert.equal(r.calls.length, 2);
    r.callbacks.exported(event);
    assert.equal(r.probe.snapshot().route, null);
    await r.tick(1000);
    assert.equal(r.calls.length, 3);

    const refreshed = encoded.slice(0, 10) + '??' + encoded.slice(10);
    traffic({ roadBlocked: true });
    r.callbacks.exported({ ...event, encodedRoute: refreshed });
    assert.equal(r.probe.snapshot().route.encoded, refreshed);
    assert.equal(r.probe.snapshot().traffic, undefined);
    traffic({ trafficSituationValidation: { trafficSituation: 'FREE_FLOW_TRAFFIC' } });
    assert.equal(r.probe.snapshot().traffic.status, 'free');
    r.callbacks.activeRouteChanged({ routeChangeCause: 'UNKNOWN' });
    assert.equal(r.probe.snapshot().route.encoded, refreshed);

    r.callbacks.activeRouteChanged({ routeChangeCause: 1 });
    await r.tick(1000);
    assert.equal(r.calls.length, 4);
    r.callbacks.activeRouteChanged({ routeChangeCause: 'DEVIATION' });
    r.advance(15001);
    await r.tick(5000);
    await r.tick(1000);
    assert.equal(r.calls.length, 5, 'a lost old export cannot block the next read indefinitely');
    r.probe.stop();
    await flush();
    assert.ok(r.removed.includes('activeRouteChanged'));
});

test('active BMW guidance keeps publishing while hidden and drops commands from closed controls', { timeout: 5000 }, async t => {
    const r = rig('ACTIVE', false);
    const server = net.createServer();
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const observer = report(r.builders, { host: '127.0.0.1', port: server.address().port });
    let peer, next, stopCalls = 0;
    r.proxies[services.guidance.name].stopGuidance = async () => { stopCalls++; };
    t.after(() => { observer.show(false); if (peer) peer.destroy(); server.close(); });
    const connected = once(server, 'connection');
    observer.setInteractive(true); observer.show(true);
    [peer] = await connected;
    r.callbacks.allDestinationsInfo(r.values.allDestinationsInfo);
    const receipts = [];
    const parse = consume(frame => { if (frame.receipt) receipts.push(frame.receipt); else if (next) next(frame); });
    peer.on('data', bytes => assert(parse(bytes)));
    const waitFrame = predicate => new Promise(resolve => {
        next = frame => { if (predicate(frame)) { next = undefined; resolve(frame); } };
    });
    const first = await waitFrame(frame => frame.state === 'active' && frame.destinations.length && frame.controls);
    assert.equal(first.destinations[0].metres, 12345);

    observer.setInteractive(false);
    peer.write('{"request":1,"action":"stop"}\n');
    r.values.allDestinationsInfo[0].formattedDistance.rawDistance = 7800;
    r.callbacks.allDestinationsInfo(r.values.allDestinationsInfo);
    const background = await waitFrame(frame => frame.destinations.length && frame.destinations[0].metres === 7800);
    assert.equal(background.state, 'active');
    assert.equal(background.controls, undefined);
    assert.deepEqual(receipts, [{ request: 1, status: 'closed' }]);
    assert.equal(stopCalls, 0);
});
test('BMW adapter exports only the active route, filters other sessions and releases every subscription', async () => {
    const r = rig('INACTIVE'); await flush(); await r.tick(1000); assert.equal(r.calls.length, 0);
    r.callbacks.guidanceState('ACTIVE'); await r.tick(5000); // refresh also re-reads the state
    r.values.guidanceState = 'ACTIVE'; await r.tick(5000); await r.tick(1000);
    assert.deepEqual(r.calls, [{ referencingMethod: 'POLYLINE' }]);
    const event = { exportSuccess: true, referencingMethod: 'POLYLINE', routeIdentifier: { sessionID: 7, routeHandle: 2 }, encodedRoute: Buffer.from(encoded) };
    r.callbacks.exported(event); assert.equal(r.probe.snapshot().route, null);
    event.routeIdentifier.sessionID = 1; r.callbacks.exported(event);
    assert.equal(r.probe.snapshot().route.encoded, encoded);
    assert.equal(validate(r.probe.snapshot()), true);
    r.callbacks.currentRoute({ sessionID: 1, routeHandle: 3 }); assert.equal(r.probe.snapshot().route, null);
    assert.deepEqual(r.probe.snapshot().destinations, []);
    r.callbacks.exported(event); assert.equal(r.probe.snapshot().route, null);
    r.probe.stop(); await flush();
    assert.equal(r.disposed.length, 5); assert.equal(r.removed.length, 11);
    assert.equal(r.timers.every((t) => t.cancelled), true);
    await r.tick(1000); assert.equal(r.calls.length, 1);
});
test('an unfinished BMW export invocation cannot block the next route or let the old line reappear', async t => {
    const r = rig('ACTIVE');
    t.after(() => r.probe.stop());
    const oldRoute = r.values.currentRoute;
    let finish;
    const unsettled = new Promise(resolve => { finish = resolve; });
    const calls = [];
    r.proxies[services.routing.name].exportActiveRoute = (args, deadline) => {
        calls.push({ args, deadline });
        return calls.length === 1 ? unsettled : Promise.resolve({ ExportRouteError: 'NO_ERROR' });
    };
    await flush();
    await r.tick(1000);
    assert.equal(calls.length, 1);
    r.advance(1000);
    r.values.currentRoute = { sessionID: 1, routeHandle: 3 };
    r.callbacks.currentRoute(r.values.currentRoute);
    r.callbacks.allDestinationsInfo(r.values.allDestinationsInfo);
    await r.tick(1000);
    assert.equal(calls.length, 2);
    const event = { exportSuccess: true, referencingMethod: 'POLYLINE', encodedRoute: encoded };
    r.callbacks.exported({ ...event, routeIdentifier: oldRoute });
    assert.equal(r.probe.snapshot().route, null);
    r.callbacks.exported({ ...event, routeIdentifier: r.values.currentRoute });
    finish({ ExportRouteError: 'ERROR' });
    await flush();
    const packet = r.probe.snapshot();
    assert.equal(packet.routeStatus, 'ready');
    assert.equal(packet.route.key, '1:3');
    assert(calls.every(call => call.args.referencingMethod === 'POLYLINE' && call.deadline > 0 && call.deadline < 15000));
    const model = createNavigation();
    model.receive(packet, packet.at);
    assert.equal(model.snapshot(packet.at).points.length, 3);
});

test('active route survives failed re-exports and a temporary gap in BMW arrival data', async t => {
    const r = rig('ACTIVE');
    t.after(() => r.probe.stop());
    await flush();
    r.callbacks.allDestinationsInfo(r.values.allDestinationsInfo);
    await r.tick(1000);
    r.callbacks.exported({ exportSuccess: true, referencingMethod: 'POLYLINE', encodedRoute: encoded,
        routeIdentifier: r.values.currentRoute });
    const model = createNavigation();
    const receive = () => {
        const frame = r.probe.snapshot();
        model.receive(frame, frame.at);
        return model.snapshot(frame.at).points;
    };
    const points = receive();
    assert(points.length > 1);
    r.proxies[services.routing.name].exportActiveRoute = async () => { throw new Error('not available'); };
    r.values.allDestinationsInfo = [];
    for (let i = 0; i < 13; i++) {
        r.advance(5000); await r.tick(5000); await r.tick(1000);
    }
    assert.equal(r.probe.snapshot().routeStatus, 'ready');
    assert.strictEqual(receive(), points);
    r.callbacks.currentRoute({ sessionID: 1, routeHandle: 3 });
    assert.deepEqual(receive(), []);
});
test('a late proxy is disposed and unresponsive fields expire without invented route data', async () => {
    let release; const pending = new Promise((resolve) => { release = resolve; }); let disposed = 0;
    const p = createProbe({ buildAndInitTypedProxy: () => pending }, { every: () => 1, cancel() {} });
    p.stop(); release({ dispose() { disposed++; } }); await flush(); assert.equal(disposed, 5);
    const r = rig('ACTIVE'); await flush(); r.advance(16000);
    assert.equal(r.probe.snapshot().state, 'unavailable'); assert.equal(r.probe.snapshot().route, null);
    r.probe.stop();
});

test('navigation retries unavailable services after startup, without duplicate proxies or retries after closing', async () => {
    const attempts = {}, timers = [], disposed = [];
    let time = 1000;
    const probe = createProbe({ async buildAndInitTypedProxy(name) {
        attempts[name] = (attempts[name] || 0) + 1;
        if (attempts[name] === 1) throw new Error('SERVICE_NOT_AVAILABLE');
        const spec = Object.keys(services).map((k) => services[k]).find((s) => s.name === name);
        const p = { dispose() { disposed.push(name); } };
        (spec.attributes || []).forEach((a) => { p[a] = { async subscribe() { return 1; }, async unsubscribe() {}, async getValue() { return a === 'guidanceState' ? 'INACTIVE' : undefined; } }; });
        p.routeExported = { async subscribe() { return 1; }, async unsubscribe() {} };
        return p;
    } }, { now: () => time, every(fn, ms) { const timer = { fn, ms }; timers.push(timer); return timer; }, cancel(t) { t.cancelled = true; } });
    await flush(); assert.equal(probe.snapshot().state, 'unavailable');
    time += 5000; timers.filter((t) => t.ms === 5000).forEach((t) => t.fn()); await flush();
    assert.equal(probe.snapshot().state, 'inactive');
    time += 5000; timers.filter((t) => t.ms === 5000).forEach((t) => t.fn()); await flush();
    assert(Object.values(attempts).every((count) => count === 2));
    probe.stop(); await flush();
    timers.forEach((t) => t.fn()); await flush();
    assert(Object.values(attempts).every((count) => count === 2)); assert.equal(disposed.length, 5);
    assert(timers.every((t) => t.cancelled));
});
test('electrical route preferences are read from the matching BMW route without guessing stop charge values', () => {
    const route = { sessionID: 1, routeHandle: 2 };
    const trips = [{ active: true, routeIdentifer: route, tripDefinition: { tripSegment: [
        { tripSegmentID: 7, destinationStatus: 'PASSED', destinationType: 'DESTINATION', isERouteTripSegment: false,
            destination: { optionPOILocation: { name: 'Área de recarga' } },
            routeOptions: { eRoutePreference: { eRoutesOn: true, minSoCAtFinalDestination: 10 } } }
    ] } }];
    assert.deepEqual(tripSummary(trips, route)[0].preferences, { enabled: true, arrivalMinimum: 10 });
    assert.deepEqual(tripSummary(trips, { sessionID: 2, routeHandle: 2 }), []);
    assert.equal(tripSummary(trips, route)[0].name, 'Área de recarga');
    assert.equal(tripSummary(trips, route)[0].id, 7);
    assert.equal(tripSummary(trips, route)[0].completed, true);
});

test('automatic map theme uses the vehicle day/night signal and expires invalid values', async () => {
    const r = rig('INACTIVE'); await flush();
    r.callbacks.dayNightMode('AUTO'); r.callbacks.statusDayNightChangeOver({ dayNightChangeOver: 'TAG' });
    assert.equal(r.probe.snapshot().theme, 'day');
    r.callbacks.statusDayNightChangeOver({ dayNightChangeOver: 'KEINE_AENDERUNG' }); assert.equal(r.probe.snapshot().theme, 'day');
    r.callbacks.statusDayNightChangeOver({ dayNightChangeOver: 'NACHT' }); assert.equal(r.probe.snapshot().theme, 'night');
    r.callbacks.statusDayNightChangeOver({ dayNightChangeOver: 'SIGNAL_UNGUELTIG' }); assert.equal(r.probe.snapshot().theme, 'auto');
    r.probe.stop();
});
test('the route view contains no invented roads, identifies missing cartography and keeps controls inside the left panel', () => {
    const model = createNavigation(); model.receive(frame(), 1000);
    const cv = new Recorder(1960, 520), labels = [];
    const original = cv.text; cv.text = function(s) { labels.push(s); return original.apply(this, arguments); };
    drawNavigation(cv, model.snapshot(1000), {}, 1, 1000);
    assert.ok(labels.includes('Vista de ruta · cartografía pendiente'));
    assert.ok(labels.includes('Mínimo al destino: 10%'));
    assert(!labels.includes('Datos'));
    assert.ok(controls.every(box => box.x >= 0 && box.x + box.w <= 1050));
    const dateline = projection([{ latitude: 0, longitude: 179.9 }, { latitude: 0, longitude: -179.9 }], 1);
    assert.ok(dateline.points.every((p) => p.every(Number.isFinite)));
});
test('map controls use completed taps, preserve DriveHub input and cancel a gesture when covered', t => {
    t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: 1100 });
    class GPU extends EventEmitter {
        constructor() { super(); this.frames = []; }
        frame(cv) { this.frames.push(Array.from(cv.words())); }
        show() {} place() {} claim() {} grab() {} close() {}
    }
    const gpu = new GPU();
    const session = createSession(gpu, { fixture: {}, diagnostics: false, area: () => ({ x: 0, y: 0, w: 1960, h: 520, scale: 1 }) });
    try {
        session.show(true); gpu.emit('ready', {}, { touch: true });
        const initial = gpu.frames[0];
        const { map } = require('../../native/javi-carlab/drivehub-state');
        const x = map.x + map.w - 181, y = map.y + 15;
        gpu.emit('touch', 'down', x, y); gpu.emit('state', { onScreen: false });
        gpu.emit('state', { onScreen: true }); gpu.emit('touch', 'up', x, y);
        t.mock.timers.tick(33);
        assert.deepEqual(gpu.frames[gpu.frames.length - 1], initial);
        // The old Datos area has no hidden touch target in navigation.
        gpu.emit('touch', 'down', x, y); gpu.emit('touch', 'up', x, y);
        t.mock.timers.tick(33);
        assert.deepEqual(gpu.frames[gpu.frames.length - 1], initial);
        const { layout } = require('../../native/javi-carlab/aa-view');
        for (const target of [layout.settings, layout.diagnostics]) {
            gpu.emit('touch', 'down', target.x + 5, target.y + 5);
            gpu.emit('touch', 'up', target.x + 5, target.y + 5);
            t.mock.timers.tick(33);
        }
        assert.ok(gpu.frames.length > 1);
        assert.notDeepEqual(gpu.frames[gpu.frames.length - 1], initial);
        session.telemetry([{ signal: 'rawPositionData', status: 'sample', sampledAt: Date.now(), freshForMs: 5000,
            fields: { 'position.coordinatesValid': true, 'position.latitude': 40.4168, 'position.longitude': -3.7038 } }]);
        gpu.emit('touch', 'down', x, y); gpu.emit('touch', 'up', x, y);
        t.mock.timers.tick(33);
        assert.ok(gpu.frames.length > 2);
    } finally { session.close(); }
});
