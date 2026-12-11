'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const path = require('node:path');
const { indexRegion, detect, routeSections } = require('../../native/javi-carlab/road-alert-detector');
const { openCatalog } = require('../../native/javi-carlab/road-alert-catalog');
const { createRoadAlerts } = require('../../native/javi-carlab/road-alerts');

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
    const { bmwBox } = require('../../native/javi-carlab/road-alert-view');
    const state = { panel: 'none', keyboard: false, quickDestinations: [{}, {}, {}] }, ui = { state };
    const panel = layout.panel(state);
    const overlaps = (a,b) => a.x < b.x+b.w && a.x+a.w > b.x && a.y < b.y+b.h && a.y+a.h > b.y;
    const free = bmwBox(ui, { state: 'inactive' });
    assert.deepEqual(free, { x: panel.x, y: panel.y + 58 + 3 * 57 + 10 + 8, w: 420, h: 72 });
    const nav = { state: 'active', instruction: {} };
    const active = bmwBox(ui, nav);
    assert.deepEqual(active, { x: panel.x, y: panel.y + 88 + 8, w: 420, h: 72 });
    assert.ok(!overlaps(active, layout.eta()));
    assert.equal(bmwBox(ui, { state: 'active' }).y, panel.y + 52 + 8);
    state.buttons = [{ x: active.x, y: active.y + 4, w: active.w, h: 40 }];
    state.camera = { zoom: 16, bearing: 128 };
    assert.deepEqual(bmwBox(ui, nav), active);
    for (const keyboard of [false, true]) {
        state.panel = 'search'; state.keyboard = keyboard;
        const box = bmwBox(ui);
        assert.ok(box && !overlaps(box, layout.panel(state)));
        assert.ok(box.x >= map.x && box.y >= map.y && box.x + box.w <= map.x + map.w && box.y + box.h <= map.y + map.h);
        assert.ok(!overlaps(box, viewport));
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

test('BMW and AA require distinct recent GPS fixes, suppress stale speed and release pending work', t => {
    const peers = [], cues = [];
    let now = 1000;
    const manager = createRoadAlerts({ now: () => now, start() {
        const peer = new EventEmitter();
        peer.send = msg => { peer.last = msg; };
        peer.kill = () => { peer.killed = true; };
        peers.push(peer); return peer;
    }, chime: { play: warning => { cues.push(warning); return true; }, stop() {} } }, () => {});
    t.after(() => manager.suspend());
    const hit = { id: 'one', kind: 'fixed_speed_camera', limit: 50, metres: 250 };
    const update = (mode, x, fix = now, speedAt = now) => manager.update(mode, { location: xy(x), speed: 60 }, fix, speedAt, null, false, now);
    const reply = (peer, value) => peer.emit('message', { seq: peer.last.seq, alert: value });
    for (const mode of ['bmw', 'aa']) {
        hit.id = mode + '-camera';
        now += 100; update(mode, 0);
        now += 1000; update(mode, 16);
        const peer = peers.at(-1);
        reply(peer, hit);
        assert.equal(update(mode, 16), null);
        const first = now;
        now += 1700;
        assert.equal(update(mode, 16, first), null, 'repainting the same fix cannot confirm a radar');
        update(mode, 45); reply(peer, hit);
        assert.equal(update(mode, 45, now, now - 3100).speeding, false);
        assert.equal(update(mode, 45).speeding, true);
        const total = cues.length;
        update(mode, 45); assert.equal(cues.length, total);
        now += 4200; assert.equal(update(mode, 45, now - 4200), null);
        assert.ok(peer.killed);
        reply(peer, hit);
    }
    assert.ok(cues.includes(true) && cues.includes(false));
});

test('the same camera rings on a new approach and stays quiet after a short GPS dropout', t => {
    let now, peer, gongs = 0;
    const manager = createRoadAlerts({ now: () => now, start() {
        peer = new EventEmitter();
        peer.send = msg => { peer.seq = msg.seq; };
        peer.kill = () => {};
        return peer;
    }, chime: { play() { gongs++; return true; }, stop() {} } }, () => {});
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
    const { createAlertMotion, drawSlidingSign } = require('../../native/javi-carlab/road-alert-view');
    const { Recorder } = require('../../native/javi-carlab/vendor/kit_record');
    const motion = createAlertMotion(), sign = { kind: 'fixed_speed_camera', limit: 90, metres: 250 };
    const box = { x: 90, y: 120, w: 378, h: 72 };
    function y(frame) {
        const cv = new Recorder(1960, 520), draw = cv.text.bind(cv);
        let baseline;
        cv.text = (label, x, at, ...rest) => {
            if (label === 'Radar fijo') baseline = at;
            return draw(label, x, at, ...rest);
        };
        if (frame) drawSlidingSign(cv, frame.alert, box, false, frame.fraction);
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
