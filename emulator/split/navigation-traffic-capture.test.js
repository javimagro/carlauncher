'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { decodePolyline, distance } = require('../../native/javi-carlab/navigation-model');
const { compareCapture } = require('../../tools/Verificar-TraficoRuta');

function capture() {
    const encodedRoute = 'g||kFw|A?gEoF??wQ';
    const [, start, end, finalDestination] = decodePolyline(encodedRoute);
    const length = distance(start, end), pastNextStop = distance(end, finalDestination);
    const routeIdentifier = { sessionID: 34, routeHandle: 9 }, uid = '9007199254740993';
    const trafficFlowItem = { uid, sourceId: { simpleId: { id: '10894234' } }, unreliable: false,
        distanceToDestination: length + pastNextStop, length, flowStatus: 'ORANGE' };
    const query = { GuidanceEventListError: 'NO_ERROR', viewContent: [{ eventsInView: [{ trafficFlowItem }] }] };
    const before = { routeIdentifier, generation: 1, encodedRoute, finalDestination, query };
    const endOfRange = (point, next) => ({ routeIdentifier: { ...routeIdentifier }, tripSegmentId: 7,
        coordinate: { ...point, coordinatesValid: true }, distanceToNextDestination: { rawLengthMeter: next },
        distanceToFinalDestination: { rawLengthMeter: next + pastNextStop } });
    return { before, after: JSON.parse(JSON.stringify(before)),
        anchors: [{ uid, start: endOfRange(start, length), end: endOfRange(end, 0) }] };
}

test('a BMW traffic observation verifies the endpoint and destination basis against the active exported geometry', () => {
    const data = capture();
    const result = compareCapture(data);
    const [range] = result.intervals;
    assert.deepEqual(result.supported, ['destino-final-inicio']);
    assert.equal(range.lengthErrorMetres, 0);
    assert.equal(range.remainingErrorMetres, 0);
    assert.ok(!JSON.stringify(result).includes(data.before.encodedRoute));

    for (const route of [data.before, data.after]) route.query.viewContent[0].eventsInView[0].trafficFlowItem.distanceToDestination = 0;
    assert.deepEqual(compareCapture(data).supported, ['próxima-parada-fin']);
    for (const point of [data.anchors[0].start, data.anchors[0].end]) point.distanceToNextDestination = point.distanceToFinalDestination;
    assert.deepEqual(compareCapture(data).supported, []);
});

test('matching final and next-stop distances leave the destination reference ambiguous', () => {
    const data = capture();
    for (const point of [data.anchors[0].start, data.anchors[0].end]) point.distanceToNextDestination = point.distanceToFinalDestination;
    assert.deepEqual(compareCapture(data).supported, ['destino-final-inicio', 'próxima-parada-inicio']);
});

test('the traffic comparison rejects a recalculation, unstable flow and faulty spatial anchors', () => {
    const recalculated = capture();
    recalculated.after.generation++;
    assert.throws(() => compareCapture(recalculated), /El guiado cambió/);
    const differentExport = capture();
    differentExport.after.encodedRoute += '??';
    assert.throws(() => compareCapture(differentExport), /El guiado cambió/);
    const unstable = capture();
    unstable.after.query.viewContent[0].eventsInView[0].trafficFlowItem.length += 15;
    assert.throws(() => compareCapture(unstable), /El flujo cambió/);
    const otherSource = capture();
    otherSource.after.query.viewContent[0].eventsInView[0].trafficFlowItem.sourceId.simpleId.id = '10894101';
    assert.throws(() => compareCapture(otherSource), /El flujo cambió/);
    const unrelated = capture();
    unrelated.anchors[0].start.routeIdentifier.routeHandle++;
    assert.throws(() => compareCapture(unrelated), /Anclaje BMW fuera de la ruta/);
    const displaced = capture();
    displaced.anchors[0].start.coordinate.longitude += .001;
    assert.throws(() => compareCapture(displaced), /Anclaje ausente o ambiguo/);
    const reversed = capture();
    const [{ start, end }] = reversed.anchors;
    Object.assign(reversed.anchors[0], { start: end, end: start });
    assert.throws(() => compareCapture(reversed), /invertidos o coincidentes/);
});

test('a consistent BMW length alone cannot establish alignment with the exported route', () => {
    const data = capture();
    for (const point of [data.anchors[0].start, data.anchors[0].end]) point.distanceToFinalDestination.rawLengthMeter += 45;
    for (const route of [data.before, data.after]) route.query.viewContent[0].eventsInView[0].trafficFlowItem.distanceToDestination += 45;
    const result = compareCapture(data);
    assert.equal(result.intervals[0].lengthErrorMetres, 0);
    assert.equal(result.intervals[0].remainingErrorMetres, 45);
    assert.equal(result.intervals[0].errors['destino-final-inicio'].supported, true);
    assert.deepEqual(result.supported, []);
});
