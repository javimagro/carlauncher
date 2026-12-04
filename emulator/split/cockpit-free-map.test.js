'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createFreeMapCamera, createCourse, drawFreeMap, mapOrientation } = require('../../native/javi-carlab/cockpit-free-map');
const { createMapPreview } = require('../../native/javi-carlab/cockpit-map-preview');

test('free cockpit map preserves the stopped scale and keeps more detail at speed', () => {
    for (const [speed, expected] of [[0, 16.5], [10, 16.5], [35, 14.5], [70, 13.9], [100, 13.4], [130, 13], [240, 13]]) {
        assert.equal(createFreeMapCamera().update(speed, 1000), expected);
    }
    assert.equal(createFreeMapCamera().update(22.5, 1000), 15.5);
});

test('zoom opens gradually on acceleration and waits for sustained slowing before closing', () => {
    const camera = createFreeMapCamera();
    assert.equal(camera.update(35, 1000), 14.5);
    assert.equal(camera.update(130, 2000), 14.2);
    assert.equal(camera.update(130, 1500), 14.2, 'old samples cannot move the camera');
    for (let second = 3; second <= 6; second++) assert.equal(camera.update(5, second * 1000), 14.2);
    assert.equal(camera.update(5, 7000), 14.5);
    assert.equal(camera.update(undefined, 8000), 14.5);
    assert.equal(camera.update(5, 12000), 14.5, 'missing speed cancels the confirmation');
    assert.equal(camera.update(130, 32000), 14.2, 'a sampling gap cannot jump the zoom');
});

test('map shows the car at its own position with clipped roads and hides local streets at low zoom', () => {
    const map = { x: 10, y: 20, w: 600, h: 400 };
    const position = { latitude: 0, longitude: 179.99 };
    const points = [{ latitude: 0, longitude: 179 }, { latitude: 0, longitude: -179 }];
    const lines = [], markers = [];
    const cv = { line: (...args) => lines.push(args), image: (...args) => markers.push(args) };
    drawFreeMap(cv, map, position, 11.1, [{ kind: 'local', points }, { kind: 'highway', points }]);
    assert.deepEqual(lines.map(line => line.slice(0, 4).map(Math.round)), [[10, 220, 610, 220]]);
    assert.equal(markers.length, 1);
    const [icon, ...placement] = markers[0];
    assert.deepEqual(placement, [286, 196, 48, 48]);
    const rgba = (x, y) => Array.from(icon.data.subarray((y * 48 + x) * 4, (y * 48 + x + 1) * 4));
    assert.deepEqual(rgba(24, 22), [255, 156, 50, 255]);
    assert.equal(rgba(24, 43)[3], 0, 'the bottom centre is cut out');
    assert.equal(rgba(1, 1)[3], 0, 'the marker has no circular background');
});

test('the installed cockpit preview preserves the fractional camera steps', () => {
    const preview = createMapPreview(400, 320, 300);
    assert.equal(preview.update(35, 1000), 14.5);
    assert.equal(preview.update(130, 1250), 14.425);
    assert(Math.abs(preview.update(130, 1500) - 14.35) < 1e-10);
    const frame = preview.render(14.35);
    const centre = (160 * frame.w + 200) * 4;
    assert.deepEqual(Array.from(frame.d.subarray(centre, centre + 4)), [255, 156, 50, 255]);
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
    drawFreeMap({ line: (...args) => lines.push(args), image: (...args) => markers.push(args) },
        box, position, 13.9, [{ kind: 'linked', points }], orientation);
    const [[x, y, nextX, nextY, width, color]] = lines;
    assert.equal(x, nextX);
    assert.equal(y, 272);
    assert(nextY < y);
    assert.equal(color, '#a6c6db');
    assert.equal(width, 1.7);
    assert.equal(markers[0][2] + 24, y);
});
