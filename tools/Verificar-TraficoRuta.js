'use strict';

const { isDeepStrictEqual } = require('util');
const { distance, routeGeometry } = require('../native/javi-carlab/navigation-model');
const { routeProgress } = require('../native/javi-carlab/navigation-route-position');

const nonNegative = value => Number.isFinite(value) && value >= 0;
const metre = measure => measure && measure.rawLengthMeter;
const round = value => Math.round(value * 100) / 100;

function sameRoute(a, b) {
    return a && b && Number.isSafeInteger(a.sessionID) && Number.isSafeInteger(a.routeHandle) &&
        a.sessionID === b.sessionID && a.routeHandle === b.routeHandle;
}

function flowId(value) {
    if (Number.isSafeInteger(value) && value >= 0) return String(value);
    if (typeof value === 'string' && /^(?:0|[1-9]\d{0,19})$/.test(value) &&
        (value.length < 20 || value <= '18446744073709551615')) return value;
}

function flows(query) {
    if (!query || ![0, 'NO_ERROR'].includes(query.GuidanceEventListError) || !Array.isArray(query.viewContent) ||
        query.viewContent.some(view => !view || !Array.isArray(view.eventsInView)))
        throw Error('Falta un resultado válido de GuidanceEventList');
    return query.viewContent.flatMap(view => view.eventsInView)
        .map(event => event && event.trafficFlowItem).filter(Boolean);
}

function readFlow(items, id) {
    const matches = items.filter(item => flowId(item.uid) === id);
    const item = matches[0];
    if (matches.length !== 1 || item.unreliable !== false || !item.sourceId || typeof item.sourceId !== 'object' ||
        !nonNegative(item.distanceToDestination) ||
        !nonNegative(item.length) || !item.length || ![2, 3, 4, 5, 'GREEN', 'YELLOW', 'ORANGE', 'RED'].includes(item.flowStatus))
        throw Error('Falta un intervalo de tráfico único, fiable y con longitud positiva');
    return item;
}

function anchor(route, routeIdentifier, element, tolerance) {
    const point = element && element.coordinate;
    if (!element || !sameRoute(element.routeIdentifier, routeIdentifier) || !point || point.coordinatesValid !== true ||
        !Number.isFinite(point.latitude) || Math.abs(point.latitude) > 85 ||
        !Number.isFinite(point.longitude) || Math.abs(point.longitude) > 180 ||
        !nonNegative(metre(element.distanceToFinalDestination))) throw Error('Anclaje BMW fuera de la ruta o sin distancia válida');
    const progress = routeProgress(route, point, tolerance);
    if (!progress) throw Error('Anclaje ausente o ambiguo sobre la geometría exportada');
    let remaining = 0;
    for (let i = progress.index; i < route.length; i++)
        remaining += (i === progress.index ? 1 - progress.fraction : 1) * distance(route[i - 1], route[i]);
    return { remaining, final: metre(element.distanceToFinalDestination), next: metre(element.distanceToNextDestination),
        segment: element.tripSegmentId };
}

function compareBasis(errors, name, start, end, flow, tolerance) {
    if (!nonNegative(start) || !nonNegative(end) || start <= end) return;
    const value = flow.distanceToDestination;
    const startError = Math.max(Math.abs(start - value), Math.abs(end - value + flow.length));
    const endError = Math.max(Math.abs(start - value - flow.length), Math.abs(end - value));
    errors[name + '-inicio'] = { errorMetres: round(startError), supported: startError <= tolerance };
    errors[name + '-fin'] = { errorMetres: round(endError), supported: endError <= tolerance };
}

function compareCapture(capture, tolerance = 12) {
    if (!Number.isFinite(tolerance) || tolerance <= 0) throw Error('La tolerancia debe ser positiva');
    const { before, after, anchors } = capture || {};
    if (!before || !after || !sameRoute(before.routeIdentifier, after.routeIdentifier) ||
        !Number.isSafeInteger(before.generation) || before.generation !== after.generation ||
        before.encodedRoute !== after.encodedRoute) throw Error('El guiado cambió durante la captura');
    if (!Array.isArray(anchors) || !anchors.length) throw Error('Faltan extremos de tráfico observados en el mapa BMW');
    const route = routeGeometry(before.encodedRoute, before.finalDestination);
    const first = flows(before.query), last = flows(after.query), ids = new Set();
    const intervals = anchors.map(observed => {
        const id = flowId(observed.uid);
        if (id === undefined || ids.has(id)) throw Error('Identificador de tráfico ausente o repetido');
        ids.add(id);
        const flow = readFlow(first, id), current = readFlow(last, id);
        if (flow.distanceToDestination !== current.distanceToDestination || flow.length !== current.length ||
            flow.flowStatus !== current.flowStatus || !isDeepStrictEqual(flow.sourceId, current.sourceId))
            throw Error('El flujo cambió durante la captura');

        const start = anchor(route, before.routeIdentifier, observed.start, tolerance);
        const end = anchor(route, before.routeIdentifier, observed.end, tolerance);
        const geometryLength = start.remaining - end.remaining;
        if (geometryLength <= 0 || start.final <= end.final) throw Error('Extremos de tráfico invertidos o coincidentes');
        const lengthError = Math.max(Math.abs(geometryLength - flow.length),
            Math.abs(geometryLength - (start.final - end.final)));
        const remainingError = Math.max(Math.abs(start.remaining - start.final), Math.abs(end.remaining - end.final));
        const errors = {};
        compareBasis(errors, 'destino-final', start.final, end.final, flow, tolerance);
        if (Number.isSafeInteger(start.segment) && start.segment === end.segment)
            compareBasis(errors, 'próxima-parada', start.next, end.next, flow, tolerance);
        return { lengthMetres: round(flow.length), geometryLengthMetres: round(geometryLength),
            lengthErrorMetres: round(lengthError), remainingErrorMetres: round(remainingError), errors,
            supported: Math.max(lengthError, remainingError) <= tolerance ?
                Object.keys(errors).filter(key => errors[key].supported) : [] };
    });
    const supported = intervals[0].supported.filter(name => intervals.every(item => item.supported.includes(name)));
    return { toleranceMetres: tolerance, intervals, supported };
}

if (require.main === module) {
    try {
        const [, , file, tolerance] = process.argv;
        if (!file) throw Error('Uso: node tools/Verificar-TraficoRuta.js captura.json [tolerancia en metros]');
        const capture = JSON.parse(require('fs').readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
        const result = compareCapture(capture, tolerance === undefined ? undefined : Number(tolerance));
        console.log(JSON.stringify(result, null, 2));
        if (result.supported.length !== 1) process.exitCode = 1;
    } catch (error) {
        console.error(error instanceof SyntaxError ? 'Captura JSON inválida' : error.message);
        process.exitCode = 1;
    }
}

module.exports = { compareCapture };
