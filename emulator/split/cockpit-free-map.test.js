'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createFreeMapCamera, drawFreeMap } = require('../../native/javi-carlab/cockpit-free-map');
const { createMapPreview } = require('../../native/javi-carlab/cockpit-map-preview');

test('free cockpit map follows the five CarLauncher speed and zoom pairs', () => {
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
    assert.equal(preview.update(35, 1000), 13.5);
    assert.equal(preview.update(130, 1250), 13.425);
    assert(Math.abs(preview.update(130, 1500) - 13.35) < 1e-10);
    const frame = preview.render(13.35);
    const centre = (160 * frame.w + 200) * 4;
    assert.deepEqual(Array.from(frame.d.subarray(centre, centre + 4)), [255, 156, 50, 255]);
});
