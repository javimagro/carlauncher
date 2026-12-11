'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createDeadReckoning } = require('../../native/javi-carlab/navigation-dead-reckoning');
const { vehicleReadings } = require('../../native/javi-carlab/vehicle-readings');
const { distance } = require('../../native/javi-carlab/navigation-model');
const position = { latitude: 40.4, longitude: -3.7 };
const movement = (at, more = {}) => ({ heading: 90, speed: 72, speedSampledAt: at, headingSampledAt: at, ...more });

test('BMW positioning supplies an absolute heading at rest and does not reuse an expired measurement', () => {
    const records = new Map([
        ['currentLocation', { status: 'sample', sampledAt: 1000, freshForMs: 6000, fields: {
            coordinatesValid: true, heading: -90
        } }],
        ['drivingDirection', { status: 'sample', sampledAt: 1000, freshForMs: 6000,
            fields: { drivingDirectionConfirmed: 'FAHRZEUG_STEHT' } }],
        ['statusCarSpeed2', { status: 'sample', sampledAt: 1000, freshForMs: 6000,
            fields: { speedVehicleCentreOfGravity: 0 } }]
    ]);
    const parked = vehicleReadings(records, 1000);
    assert.equal(parked.heading, 270); assert.equal(parked.headingSampledAt, 1000);
    assert.equal(parked.direction, 0); assert.equal(parked.speed, 0); assert.equal(parked.location, undefined);
    assert.equal(vehicleReadings(records, 7000).heading, undefined);
    records.get('currentLocation').fields.coordinatesValid = false;
    assert.equal(vehicleReadings(records, 2000).heading, undefined);
    records.get('currentLocation').fields.coordinatesValid = true;
    records.get('currentLocation').fields.heading = 65535;
    assert.equal(vehicleReadings(records, 2000).heading, undefined);
});

test('a replay through a tunnel advances by BMW speed and heading, rolls through north and respects stops and reverse', () => {
    const tracker = createDeadReckoning();
    assert.equal(tracker.update(movement(1000), 1000), undefined);
    tracker.update(movement(1000, { location: position, positionSampledAt: 1000, heading: 359 }), 1000);
    const near = tracker.update(movement(2000, { heading: 1 }), 2000);
    assert(Math.abs(distance(position, near.point) - 20) < .02);
    assert(near.point.latitude > position.latitude && Math.abs(near.point.longitude - position.longitude) < 1e-8);
    const parked = tracker.update(movement(3000, { heading: 1, speed: 0, direction: 0 }), 3000);
    assert.deepEqual(parked.point, near.point);
    assert.equal(parked.moving, false);
    const back = tracker.update(movement(4000, { heading: 0, speed: 36, direction: -1 }), 4000);
    assert(Math.abs(distance(parked.point, back.point) - 10) < .02 && back.point.latitude < parked.point.latitude);
    assert.deepEqual(tracker.update(movement(4000, { heading: 0, speed: 36, direction: -1 }), 4000), back);
});

test('a position estimate stops at stale samples, a clock gap, or the end of its distance and time limits', () => {
    const tracker = createDeadReckoning();
    const fix = at => tracker.update(movement(at, { location: position, positionSampledAt: at }), at);
    fix(1000);
    assert(tracker.update(movement(2000), 2000));
    assert.equal(tracker.update(movement(3000, { headingSampledAt: 0 }), 5000)?.moving, true);
    assert.equal(tracker.update(movement(7000, { headingSampledAt: 0 }), 7000), undefined);
    assert.equal(tracker.update(movement(8000), 8000), undefined);
    fix(9000);
    assert.equal(tracker.update(movement(13000), 13000), undefined);
    fix(14000);
    for (let at = 15000; at <= 64000; at += 1000) assert(tracker.update(movement(at, { speed: 180 }), at));
    assert.equal(tracker.update(movement(65000, { speed: 180 }), 65000), undefined);
    fix(66000);
    for (let at = 67000; at <= 156000; at += 1000) assert(tracker.update(movement(at, { speed: 0 }), at));
    assert.equal(tracker.update(movement(157000, { speed: 0 }), 157000), undefined);
});
