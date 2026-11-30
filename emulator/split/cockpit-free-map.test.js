'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createFreeMapCamera, drawFreeMap } = require('../../native/javi-carlab/cockpit-free-map');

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
    const cv = { roundRect() {}, line: (...args) => lines.push(args), circle: (...args) => markers.push(args) };
    drawFreeMap(cv, map, position, 11.1, [{ kind: 'local', points }, { kind: 'highway', points }]);
    assert.deepEqual(lines.map(line => line.slice(0, 4).map(Math.round)), [[10, 220, 610, 220]]);
    assert.equal(markers.length, 3);
    assert.deepEqual(markers[0].slice(0, 2), [310, 220]);
});
