'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const path = require('node:path');
const { indexRegion, detect, routeSections } = require('../../native/javi-carlab/road-alert-detector');
const { openCatalog } = require('../../native/javi-carlab/road-alert-catalog');
const { createRoadAlerts } = require('../../native/javi-carlab/road-alerts');
const { createAudioPolicy } = require('../../native/javi-carlab/audio-policy');

const xy = (x, y = 0) => ({ longitude: x / 111195, latitude: y / 111195 });
const seg = (id, way, n, m, a, b, one = 0) => [id, way, n, m, a.latitude, a.longitude, b.latitude, b.longitude, one];
const camera = (x, way, heading = 90, origin = 'enforcement') => ['test:1', 'fixed_speed_camera', 0, xy(x).longitude, 50, [[way, origin, heading]]];
test('road and direction proof excludes opposite flow, passed cameras, parallels and forks', () => {
    const base = seg(1, 10, 1, 2, xy(0), xy(200));
    const onward = seg(2, 11, 2, 3, xy(200), xy(600));
    const parallel = seg(3, 12, 9, 10, xy(0, 3), xy(200, 3));
    const fork = seg(4, 13, 2, 4, xy(200), xy(450, 130));
    const cam = camera(500, 11);
    const plain = indexRegion([base, onward], [cam]);
    assert.equal(detect(plain, xy(30), 90).metres, 470);
    // The camera is on the second segment of the same way, 40 m after its first endpoint.
    const sameWay = indexRegion([base, seg(2, 10, 2, 3, xy(200), xy(600))], [camera(240, 10)]);
    assert.equal(detect(sameWay, xy(30), 90).metres, 210);
    assert.equal(detect(plain, xy(560), 90), null);
    assert.equal(detect(plain, xy(530), 270), null);
    assert.equal(detect(indexRegion([base, onward, parallel], [cam]), xy(30, 1.5), 90), null);
    const split = indexRegion([base, onward, fork], [cam]);
    assert.equal(detect(split, xy(30), 90), null);
    assert.equal(detect(split, xy(30), 90, routeSections([xy(0), xy(200), xy(600)])).metres, 470);
    assert.equal(detect(split, xy(30), 90, routeSections([xy(0), xy(200), xy(450, 130)])), null);
    assert.equal(detect(plain, xy(-2000), 90), null);
    assert.equal(detect(indexRegion([base], [camera(120, 10, null)]), xy(30), 90), null);
});

test('BMW radar shares the width and position of the top stack throughout map movement', () => {
    const { map, viewport } = require('../../native/javi-carlab/drivehub-state');
    const layout = require('../../native/javi-carlab/navigation-layout');
    const { bmwBox, bmwRadarBounds } = require('../../native/javi-carlab/road-alert-view');
    const state = { panel: 'none', keyboard: false, quickDestinations: [{}, {}, {}] }, ui = { state };
    const panel = layout.panel(state);
    const overlaps = (a,b) => a.x < b.x+b.w && a.x+a.w > b.x && a.y < b.y+b.h && a.y+a.h > b.y;
    const free = bmwBox(ui, { state: 'inactive' });
    assert.deepEqual(free, { x: panel.x, y: panel.y + 58 + 3 * 57 + 10 + 8, w: 378, h: 106 });
    const nav = { state: 'active', instruction: {} };
    const active = bmwBox(ui, nav);
    assert.deepEqual(active, { x: panel.x, y: panel.y + 88 + 8, w: 420, h: 106 });
    const radar = bmwRadarBounds(active), traffic = layout.etaTraffic();
    const trafficShadow = layout.etaTrafficBounds();
    assert.ok(!overlaps(radar, layout.eta()));
    assert.ok(!overlaps(radar, trafficShadow));
    assert.ok(!overlaps(layout.eta(), trafficShadow));
    assert.ok(traffic.x + traffic.w + 6 <= map.x + map.w);
    assert.equal(bmwBox(ui, { state: 'active' }).y, panel.y + 52 + 8);
    state.buttons = [{ x: active.x, y: active.y + 4, w: active.w, h: 40 }];
    state.camera = { zoom: 16, bearing: 128 };
    assert.deepEqual(bmwBox(ui, nav), active);
    for (const keyboard of [false, true]) {
        state.panel = 'search'; state.keyboard = keyboard;
        const box = bmwBox(ui);
        assert.ok(box);
        const bounds = bmwRadarBounds(box);
        assert.ok(!overlaps(bounds, layout.panel(state)));
        assert.ok(bounds.x >= map.x && bounds.y >= map.y &&
            bounds.x + bounds.w <= map.x + map.w && bounds.y + bounds.h <= map.y + map.h);
        assert.ok(!overlaps(bounds, viewport));
    }
});

test('BMW radar fits both numbers inside equal circles and reserves the floating speed and shadow', () => {
    const { Recorder } = require('../../native/javi-carlab/vendor/kit_record');
    const { bmwBox, bmwRadarBounds, drawBmwRadar } = require('../../native/javi-carlab/road-alert-view');
    const state = { panel: 'none', keyboard: false, quickDestinations: [] };
    const profiles = [
        ['none', false, 68, 80, 72, 'fixed_speed_camera', 'Radar fijo'],
        ['none', false, 68, 120, 108, 'average_speed_camera', 'Radar de tramo'],
        ['search', true, 48, 120, 108, 'red_light_camera', 'Radar de semáforo']
    ];
    for (const [panel, keyboard, diameter, limit, speed, kind, title] of profiles) {
        Object.assign(state, { panel, keyboard });
        const box = bmwBox({ state }), bounds = bmwRadarBounds(box);
        const cv = new Recorder(1960, 572), circles = [], labels = new Map(), clips = [];
        cv.circle = (...args) => circles.push(args);
        cv.text = (content, ...args) => labels.set(content, args);
        cv.clip = (...args) => clips.push(args);
        drawBmwRadar(cv, { limit, speed, kind, metres: 280 }, box, false);
        const [limitX, limitY, limitR] = circles.find(circle => circle[3] === '#FFFFFF');
        const [speedX, speedY, speedR] = circles.find(circle => circle[3] === '#14243A');
        assert.equal(limitR * 2, diameter); assert.equal(speedR * 2, diameter);
        assert(limitX + limitR < box.x + box.w && limitY + limitR < box.y + box.h && limitY - limitR > box.y);
        assert(speedY > limitY && speedX + speedR > box.x + box.w && speedY + speedR > box.y + box.h);
        assert(Math.hypot(speedX - limitX, speedY - limitY) - speedR - limitR >= 12);
        assert.equal(labels.get(title)[0], labels.get('a 280 m')[0]);
        assert(labels.get(title)[0] - box.x >= (keyboard ? 52 : 75));
        for (const digits of [String(limit), String(speed)]) {
            const [, , size, , font] = labels.get(digits);
            assert(cv.textWidth(digits, size, font) < diameter - 10);
        }
        assert(labels.get('km/h')[1] > labels.get(String(speed))[1]);
        for (const [x, y, r] of circles.filter(c => c[2] >= speedR)) {
            assert(x + r <= bounds.x + bounds.w && y + r <= bounds.y + bounds.h);
        }
        drawBmwRadar(cv, { limit, speed, kind, metres: 280 }, box, false, .6);
        assert.deepEqual(clips, [[bounds.x, bounds.y, bounds.w, bounds.h]]);
    }
});

test('packaged ODbL catalog reads Madrid roads and reports no coverage outside catalog', t => {
    const db = openCatalog(path.resolve(__dirname, '../../native/javi-carlab/road-alerts.dat'));
    t.after(() => db.close());
    const region = db.region(40.44, -3.68);
    assert.ok(region.roads.length > 0 && region.monitored.size > 0);
    assert.strictEqual(region, db.region(40.441, -3.68));
    const neighbour = db.region(40.4399, -3.68);
    assert.notStrictEqual(region, neighbour);
    assert.strictEqual(region, db.region(40.441, -3.68));
    db.region(0, 0);
    assert.notStrictEqual(neighbour, db.region(40.4399, -3.68), 'the cache retains at most two windows');
    const alert = detect(region, { latitude: 40.4388797, longitude: -3.71027884 }, 93);
    assert.equal(alert.kind, 'red_light_camera');
    assert.ok(alert.metres > 100 && alert.metres < 250);
    assert.equal(alert.limit, null);
    assert.equal(db.region(0, 0).roads.length, 0);
});

test('BMW requires distinct recent GPS fixes, suppresses stale speed and releases pending work', t => {
    const peers = [], cues = [];
    let now = 1000;
    const manager = createRoadAlerts({ now: () => now, start() {
        const peer = new EventEmitter();
        peer.send = msg => { peer.last = msg; };
        peer.kill = () => { peer.killed = true; };
        peers.push(peer); return peer;
    }, chime: { play: (warning, done) => { cues.push(warning); done('delivered'); return true; }, stop() {} } }, () => {});
    t.after(() => manager.suspend());
    const hit = { id: 'one', kind: 'fixed_speed_camera', limit: 50, metres: 250 };
    const update = (x, fix = now, speedAt = now) => manager.update('bmw', { location: xy(x), speed: 60 }, fix, speedAt, null, false, now);
    const reply = peer => peer.emit('message', { seq: peer.last.seq, alert: hit });
    update(0);
    now += 1000; update(16);
    const peer = peers[0];
    reply(peer);
    assert.equal(update(16), null);
    const first = now;
    now += 1700;
    assert.equal(update(16, first), null, 'repainting the same fix cannot confirm a radar');
    update(45); reply(peer);
    assert.equal(update(45, now, now - 3100).speeding, false);
    assert.equal(update(45).speeding, true);
    const total = cues.length;
    update(45); assert.equal(cues.length, total);
    now += 4200; assert.equal(update(45, now - 4200), null);
    assert.ok(peer.killed);
    reply(peer);
    assert.ok(cues.includes(true) && cues.includes(false));
});

test('entering Android Auto cancels a BMW gong and ignores late detections until BMW is visible again', t => {
    let now, finish, plays = 0, stops = 0;
    const peers = [];
    const manager = createRoadAlerts({ now: () => now, start() {
        const peer = new EventEmitter();
        peer.send = message => { peer.seq = message.seq; };
        peer.kill = () => { peer.killed = true; };
        peers.push(peer);
        return peer;
    }, chime: { play(_, done) { finish = done; plays++; return true; }, stop() { stops++; } } }, () => {});
    t.after(() => manager.suspend());
    const hit = { id: 'camera', kind: 'fixed_speed_camera', limit: 50, metres: 240 };
    const update = (mode, at, x) => {
        now = at;
        return manager.update(mode, { location: xy(x), speed: 40 }, at, at, null, false, at);
    };
    const reply = peer => peer.emit('message', { seq: peer.seq, alert: hit });
    update('bmw', 1000, 0);
    update('bmw', 2000, 15); reply(peers[0]);
    update('bmw', 3700, 34); reply(peers[0]);
    assert.equal(update('bmw', 3700, 34).id, hit.id);
    assert.equal(plays, 1);
    update('bmw', 4100, 40);
    const stopsBefore = stops;
    assert.equal(update('aa', 4110, 40), null);
    assert.equal(stops, stopsBefore + 1);
    assert.equal(peers[0].killed, true);
    finish('delivered');
    reply(peers[0]);
    assert.equal(update('aa', 5200, 52), null);
    assert.equal(update('aa', 7000, 72), null);
    assert.equal(peers.length, 1);
    assert.equal(plays, 1);
    assert.equal(update('bmw', 7100, 74), null);
    update('bmw', 8100, 89); reply(peers[1]);
    update('bmw', 9800, 108); reply(peers[1]);
    assert.equal(update('bmw', 9800, 108).id, hit.id);
    assert.equal(plays, 2);
});

test('the same camera rings on a new approach and stays quiet after a short GPS dropout', t => {
    let now, peer, gongs = 0;
    const manager = createRoadAlerts({ now: () => now, start() {
        peer = new EventEmitter();
        peer.send = msg => { peer.seq = msg.seq; };
        peer.kill = () => {};
        return peer;
    }, chime: { play(_, done) { gongs++; done('delivered'); return true; }, stop() {} } }, () => {});
    t.after(() => manager.suspend());
    const hit = { id: 'camera', kind: 'fixed_speed_camera', limit: 50, metres: 300 };
    const update = (at, x) => {
        now = at;
        return manager.update('bmw', { location: x === undefined ? null : xy(x), speed: 40 }, at, at, null, false, now);
    };
    function approach(start) {
        update(start, 0);
        update(start + 1000, 12);
        peer.emit('message', { seq: peer.seq, alert: hit });
        update(start + 2700, 32);
        peer.emit('message', { seq: peer.seq, alert: hit });
        assert.equal(update(start + 2700, 32).id, 'camera');
    }
    approach(1000); assert.equal(gongs, 1);
    update(4000);
    approach(8000); assert.equal(gongs, 1);
    manager.suspend();
    approach(35000); assert.equal(gongs, 2);
});

test('radar scrolls down on entry and scrolls up when the live alert goes away', () => {
    const { createAlertMotion, drawBmwRadar } = require('../../native/javi-carlab/road-alert-view');
    const { Recorder } = require('../../native/javi-carlab/vendor/kit_record');
    const motion = createAlertMotion(), sign = { kind: 'fixed_speed_camera', limit: 90, metres: 250 };
    const box = { x: 90, y: 120, w: 378, h: 106 };
    function y(frame) {
        const cv = new Recorder(1960, 520), draw = cv.text.bind(cv);
        let baseline;
        cv.text = (label, x, at, ...rest) => {
            if (label === 'Radar fijo') baseline = at;
            return draw(label, x, at, ...rest);
        };
        if (frame) drawBmwRadar(cv, frame.alert, box, false, frame.fraction);
        return baseline;
    }
    assert.equal(y(motion.update(sign, 0)), undefined);
    const entering = y(motion.update(sign, 115));
    const visible = y(motion.update(sign, 230));
    assert(entering < visible);
    assert.equal(y(motion.update(null, 300)), visible);
    assert.equal(y(motion.update(null, 415)), entering);
    assert.equal(motion.update(null, 530), null);
    assert.equal(motion.moving(), false);
});

test('BMW radar defers its gong through navigation and drops it when the camera is passed', t => {
    let now, peer, played = 0;
    const policy = createAudioPolicy(() => {});
    policy.update({ visible: true, navigation: false });
    const manager = createRoadAlerts({ now: () => now, start() {
        peer = new EventEmitter();
        peer.send = message => { peer.seq = message.seq; };
        peer.kill = () => {};
        return peer;
    }, chime: { play(_, done) { played++; done('delivered'); return true; }, stop() {} } }, () => {});
    t.after(() => manager.suspend());
    const hit = { id: 'camera', kind: 'fixed_speed_camera', limit: 50, metres: 240 };
    const update = (at, x, speaking) => {
        now = at;
        const audio = policy.update({ navigation: speaking });
        return manager.update('bmw', { location: xy(x), speed: 40 }, at, at, null, !audio.radar, at);
    };
    function observe(at, x, value, quiet) {
        update(at, x, quiet);
        peer.emit('message', { seq: peer.seq, alert: value });
        return update(at, x, quiet);
    }

    update(1000, 0, true);
    observe(2000, 15, hit, true);
    assert.equal(observe(3700, 34, hit, true).id, 'camera');
    observe(6400, 63, hit, true);
    assert.equal(played, 0);
    assert.equal(update(9000, 90, false).id, 'camera');
    assert.equal(played, 0, 'the gong waits for the detector to confirm the new fix');
    assert.equal(observe(9000, 90, hit, false).id, 'camera');
    assert.equal(played, 1, 'plays once even after the original window if still approaching');
    update(9000, 90, false);
    assert.equal(played, 1);

    manager.suspend();
    hit.id = 'later';
    update(20000, 0, true);
    observe(21000, 15, hit, true);
    observe(22700, 34, hit, true);
    assert.equal(update(24000, 50, false).id, 'later');
    assert.equal(played, 1, 'speech can finish before the detector says the camera has been passed');
    assert.equal(observe(24000, 50, null, false), null);
    assert.equal(update(24500, 56, false), null);
    assert.equal(played, 1, 'a deferred alert is cancelled once the camera is no longer relevant');
});

test('native interruptions cancel the gong before the next frame and preserve its retry budget', t => {
    let now, peer, stops = 0;
    const attempts = [], failures = [];
    const manager = createRoadAlerts({ now: () => now, start() {
        peer = new EventEmitter();
        peer.send = message => { peer.seq = message.seq; };
        peer.kill = () => {};
        return peer;
    }, soundError: reason => failures.push(reason), chime: {
        play(_, done) { attempts.push(done); return true; },
        stop() { stops++; }
    } }, () => {});
    t.after(() => manager.suspend());
    const hit = { id: 'camera', kind: 'fixed_speed_camera', limit: 50, metres: 240 };
    function tick(at, east, quiet) {
        now = at;
        const update = () => manager.update('bmw', { location: xy(east), speed: 40 }, at, at, null, quiet, at);
        update();
        if (peer) peer.emit('message', { seq: peer.seq, alert: hit });
        return update();
    }
    function preempt(at) {
        now = at;
        const previousStops = stops;
        manager.setQuiet(true, at);
        assert.equal(stops, previousStops + 1, 'a policy change cancels the cue without drawing a frame');
        attempts.at(-1)('output');
    }

    tick(1000, 0, false);
    tick(2000, 15, false);
    tick(3700, 34, false);
    assert.equal(attempts.length, 1);
    preempt(3900);
    tick(5000, 46, true);
    tick(6800, 64, true);
    assert.equal(attempts.length, 1);
    manager.setQuiet(false, 7800);
    assert.equal(tick(7800, 74, false).id, 'camera');
    assert.equal(attempts.length, 2, 'the deferred gong still plays after its initial window');
    preempt(7950);
    manager.setQuiet(false, 9200);
    tick(9200, 90, false);
    assert.equal(attempts.length, 3, 'priority interruptions do not exhaust retries for output failures');
    attempts[2]('delivered');
    tick(9400, 92, false);
    assert.equal(attempts.length, 3);
    assert.deepEqual(failures, []);
});

test('a telephone overlay preserves the original deadline of an interrupted radar gong', t => {
    let now, peer, played = 0;
    const manager = createRoadAlerts({ now: () => now, start() {
        peer = new EventEmitter();
        peer.send = message => { peer.seq = message.seq; };
        peer.kill = () => {};
        return peer;
    }, chime: { play() { played++; return true; }, stop() {} } }, () => {});
    t.after(() => manager.suspend());
    const hit = { id: 'camera', kind: 'fixed_speed_camera', limit: 50, metres: 240 };
    function tick(at, east, alert = hit) {
        now = at;
        const update = () => manager.update('bmw', { location: xy(east), speed: 40 }, at, at, null, false, at);
        update();
        if (peer) peer.emit('message', { seq: peer.seq, alert });
        return update();
    }
    tick(1000, 0); tick(2000, 15); tick(3700, 34);
    assert.equal(played, 1);
    now = 3900;
    manager.suspend(true);
    assert.equal(tick(7000, 46), null, 'the old detection does not survive without a new fix and heading');
    assert.equal(tick(8500, 64).id, hit.id);
    assert.equal(played, 2, 'the interrupted gong resumes after the fresh detection');

    now = 8700;
    manager.suspend(true);
    tick(16000, 82);
    assert.equal(tick(17700, 102).id, hit.id, 'the expired gong does not remove a valid visual alert');
    tick(19500, 122);
    assert.equal(played, 2, 'a second interruption cannot extend the original deadline');
    assert.equal(tick(21300, 142, null), null);
});

test('a failed gong retries once while the same radar is ahead and stops after delivery', t => {
    let now, peer;
    const attempts = [], failures = [];
    const manager = createRoadAlerts({ now: () => now, start() {
        peer = new EventEmitter();
        peer.send = message => { peer.seq = message.seq; };
        peer.kill = () => {};
        return peer;
    }, soundError: reason => failures.push(reason), chime: {
        play(_, done) { attempts.push(done); return true; },
        stop() {}
    } }, () => {});
    t.after(() => manager.suspend());
    const hit = { id: 'camera', kind: 'fixed_speed_camera', limit: 50, metres: 240 };
    function update(at, east, report) {
        now = at;
        const tick = () => manager.update('bmw', { location: xy(east), speed: 40 }, at, at, null, false, at);
        tick();
        if (report) peer.emit('message', { seq: peer.seq, alert: hit });
        return tick();
    }
    update(1000, 0, false);
    update(2000, 15, true);
    update(3700, 34, true);
    assert.equal(attempts.length, 1);
    attempts[0]('output');
    update(4200, 40, true);
    assert.equal(attempts.length, 1);
    update(4900, 48, true);
    assert.equal(attempts.length, 2);
    attempts[1]('delivered');
    update(5500, 55, true);
    assert.equal(attempts.length, 2);
    assert.deepEqual(failures, ['output']);
});
