'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createFreeMapCamera, createCourse, drawFreeMap, mapOrientation } = require('../../native/javi-carlab/cockpit-free-map');
const { createMapPreview } = require('../../native/javi-carlab/cockpit-map-preview');

test('free cockpit map preserves the stopped scale and opens following the Carlinkit speed curve', () => {
    for (const [speed, expected] of [[0, 16.5], [10, 16.5], [35, 13.5], [70, 12.6], [100, 11.9], [130, 11.1], [240, 11.1]]) {
        assert.equal(createFreeMapCamera().update(speed, 1000), expected);
    }
    assert.equal(createFreeMapCamera().update(22.5, 1000), 15);
});

test('zoom opens gradually on acceleration and waits for sustained slowing before closing', () => {
    const camera = createFreeMapCamera();
    assert.equal(camera.update(35, 1000), 13.5);
    assert.equal(camera.update(130, 2000), 13.2);
    assert.equal(camera.update(130, 1500), 13.2, 'old samples cannot move the camera');
    for (let second = 3; second <= 6; second++) assert.equal(camera.update(5, second * 1000), 13.2);
    assert.equal(camera.update(5, 7000), 13.5);
    assert.equal(camera.update(undefined, 8000), 13.5);
    assert.equal(camera.update(5, 12000), 13.5, 'missing speed cancels the confirmation');
    assert.equal(camera.update(130, 32000), 13.2, 'a sampling gap cannot jump the zoom');
});

test('small changes in town do not move the zoom while substantial speed changes do', () => {
    const camera = createFreeMapCamera();
    const initial = camera.update(20, 1000);
    for (let second = 2; second <= 60; second++) {
        assert.equal(camera.update(second % 12 < 6 ? 22 : 19, second * 1000), initial);
    }
    assert(camera.update(28, 61000) < initial);
});

test('the real map eases a zoom over the CarLauncher reframe interval without reloading tiles per frame', () => {
    const position = { latitude: 40, longitude: -3 };
    const requests = [];
    const source = { update: ids => requests.push(ids), roads: () => [], revision: () => 0 };
    const preview = createMapPreview(400, 320, 300, 320, source);
    const zoom = key => Number(key.split(':')[0]);
    const first = zoom(preview.update(35, 1000, position, true));
    assert.equal(zoom(preview.update(64, 2000, position, true)), first);
    const snapshots = [2000, 2150, 2300, 2450].map(at => zoom(preview.advance(at)));
    const steps = snapshots.slice(1).map((value, i) => snapshots[i] - value);
    assert(steps.every(step => step > 0 && step < .15), 'no frame applies the entire sample step');
    assert(steps[0] < steps[1] && steps[2] < steps[1], 'both ends ease into place');
    assert.equal(snapshots.at(-1), 13.2);
    assert.equal(requests.length, 2);
    assert.equal(preview.animating(), false);
});

test('a stopped cockpit starts with detailed tiles before the first speed sample and eases the first turn', () => {
    const { tileOrigin } = require('../../native/javi-carlab/cockpit-nds-tiles');
    const requests = [];
    const source = { update: ids => requests.push(ids), roads: () => [], revision: () => 0 };
    const preview = createMapPreview(400, 320, 300, 320, source);
    const location = { latitude: 40, longitude: -3 };
    const first = preview.update(undefined, 1000, location, true);
    assert.equal(Number(first.split(':')[0]), 16.5);
    assert.equal(tileOrigin(requests[0][0]).level, 15);
    assert(preview.update(25, 2000, { ...location, longitude: -2.9998 }, true));
    const heading = at => Number(preview.advance(at).split(':')[4]) / 4;
    assert.equal(heading(2000), 0);
    assert.equal(heading(2360), 45);
    assert.equal(heading(2720), 90);
    assert.equal(requests.length, 2, 'animation frames do not drive requests');
});

test('map shows the car at its own position with clipped roads and hides local streets at low zoom', () => {
    const map = { x: 10, y: 20, w: 600, h: 400 };
    const position = { latitude: 0, longitude: 179.99 };
    const points = [{ latitude: 0, longitude: 179 }, { latitude: 0, longitude: -179 }];
    const lines = [], markers = [];
    const cv = { line: (...args) => lines.push(args), blit: (...args) => markers.push(args) };
    drawFreeMap(cv, map, position, 11.1, [{ kind: 'local', points }, { kind: 'highway', points }]);
    assert.deepEqual(lines.map(line => line.slice(0, 4).map(Math.round)), [[10, 220, 610, 220]]);
    assert.equal(markers.length, 1);
    const [icon, ...placement] = markers[0];
    assert.deepEqual(placement, [310 - icon.w / 2, 220 - icon.h / 2]);
    const { Canvas } = require('../../native/javi-carlab/vendor/kit_canvas');
    const { play } = require('../../native/javi-carlab/vendor/kit_record');
    const sample = new Canvas(icon.w, icon.h); play(icon.words, sample);
    const rgba = (x, y) => Array.from(sample.d.subarray((y * icon.w + x) * 4, (y * icon.w + x + 1) * 4));
    assert(rgba(32, 32)[0] > rgba(32, 32)[2] + 60, 'the orange marker covers the GPS anchor');
    assert.equal(rgba(32, 55)[3], 0, 'the bottom centre is cut out');
    assert.equal(rgba(1, 1)[3], 0, 'the marker has no circular background');
});

test('the installed cockpit preview preserves the fractional camera steps', () => {
    const preview = createMapPreview(400, 320, 300);
    assert.equal(preview.update(35, 1000), 13.5);
    assert.equal(preview.update(130, 1250), 13.425);
    assert(Math.abs(preview.update(130, 1500) - 13.35) < 1e-10);
    const frame = preview.render(13.35);
    const centre = (160 * frame.w + 200) * 4;
    assert(frame.d[centre] > frame.d[centre + 2] + 60);
});

test('display position follows consecutive fixes without jumping or taking the long way around', () => {
    const { createPositionMotion } = require('../../native/javi-carlab/navigation-map');
    const motion = createPositionMotion();
    const position = longitude => ({ latitude: 0, longitude });
    motion.accept(position(179.999), 1000, 1000, 50, true);
    motion.accept(position(-179.999), 2000, 2000, 50, true);
    const halfway = motion.advance(2500);
    assert(Math.abs(halfway.longitude) > 179.9999);
    motion.accept(position(-179.998), 2500, 2500, 50, true);
    assert.deepEqual(motion.advance(2500), halfway, 'replacement starts at the displayed point');
    motion.accept(position(5), 2000, 2550, 50, true);
    assert.equal(motion.advance(3000).longitude, -179.998);
    motion.accept(position(-179.99801), 3100, 3100, 0, true);
    assert.equal(motion.advance(3800).longitude, -179.998, 'parked metre-scale position noise is filtered');
});

test('the course crosses the antimeridian and ignores stationary drift and GPS jumps', () => {
    const course = createCourse();
    const sample = (longitude, at, speed) => course.update({ latitude: 0, longitude, at }, speed);
    assert.equal(sample(179.9999, 1000, 80), undefined);
    assert.equal(sample(-179.9999, 2000, 80), 90);
    assert.equal(sample(-179.9998, 3000, 0), 90);
    assert.equal(sample(-176, 4000, 80), 90);
    assert.equal(sample(-176.0002, 5000, 80), -90);
    course.reset();
    assert.equal(sample(-176.0002, 25000, 0), undefined);
});

test('heading east puts the road ahead above the marker and uses the CarLauncher palette', () => {
    const box = { x: 0, y: 0, w: 600, h: 400 };
    const position = { latitude: 0, longitude: 0 };
    const orientation = mapOrientation(box.w, box.h, 90);
    const points = [position, { latitude: 0, longitude: 0.01 }];
    const lines = [], markers = [];
    drawFreeMap({ line: (...args) => lines.push(args), blit: (...args) => markers.push(args) },
        box, position, 13.9, [{ kind: 'linked', points }], orientation);
    const [[x, y, nextX, nextY, width, color]] = lines;
    assert.equal(x, nextX);
    assert.equal(y, 272);
    assert(nextY < y);
    assert.equal(color, '#a6c6db');
    assert.equal(width, 1.7);
    assert.equal(markers[0][2] + markers[0][0].h / 2, y);
});

test('the first fresh GPS fix after an interruption clears the stale course', () => {
    const course = createCourse();
    const sample = (longitude, at) => course.update({ longitude, latitude: 0, at }, 80);
    sample(0, 1000);
    assert.equal(sample(.0002, 2000), 90);
    assert.equal(sample(-.0002, 1900), 90, 'an older sample cannot replace the anchor');
    assert.equal(sample(.0004, 3000), 90);
    assert.equal(sample(.001, 17000), undefined);
    assert.equal(sample(.0008, 18000), -90);
});
