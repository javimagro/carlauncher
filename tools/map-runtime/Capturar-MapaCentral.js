'use strict';

// PC, Node 24. Use one explicit local catalog and reader per checkout.
// Outputs stay in the directory supplied by the caller.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { fork } = require('node:child_process');
const { Session } = require('node:inspector/promises');
const { performance } = require('node:perf_hooks');
const { setTimeout: sleep } = require('node:timers/promises');

const args = process.argv.slice(2);
const profileDraw = args.at(-1) === '--profile';
if (profileDraw) args.pop();
const [catalog, binary, input, output, checkout = process.cwd()] = args;
if (!output || args.length > 5)
    throw Error('Uso: node Capturar-MapaCentral.js BASE_NDS LECTOR ESCENAS_JSON SALIDA [CHECKOUT] [--profile]');
const measurement = profileDraw ? { warmup: 100, frames: 280, sampleIntervalUs: 250 } : { warmup: 12, frames: 60 };
const root = path.resolve(checkout), runtime = path.join(root, 'native/javi-carlab');
const use = name => require(path.join(runtime, name));
const { Recorder, play } = require(path.join(root, 'emulator/split/software-renderer.js'));

const scenes = JSON.parse(fs.readFileSync(input, 'utf8').replace(/^\uFEFF/, ''));
assert(Array.isArray(scenes) && scenes.length > 0 && scenes.length <= 40, 'Se esperan entre 1 y 40 escenas');
const ids = new Set();
const layerNames = ['routing', 'models', 'relief', 'placeNames', 'streetNames', 'pois'];
for (const scene of scenes) {
    const { id, latitude, longitude, zoom, pitch, bearing, speed, theme, route, missing,
        minimumReplies = 1, requiredLayers = [], timeoutMs = 14000 } = scene;
    assert(typeof id === 'string' && /^[a-z0-9-]+$/.test(id) && !ids.has(id), 'ID de escena inválido o repetido');
    assert([latitude, longitude, zoom, pitch, bearing, speed].every(Number.isFinite) &&
        Math.abs(latitude) <= 85 && Math.abs(longitude) <= 180 && zoom >= 7 && zoom <= 19.2 &&
        pitch >= 0 && pitch <= 71 && speed >= 0 && speed <= 250 && ['day', 'night'].includes(theme), id);
    assert(Number.isInteger(minimumReplies) && minimumReplies >= 1 && minimumReplies <= 64, id + ' mínimo de respuestas inválido');
    assert(Number.isInteger(timeoutMs) && timeoutMs >= 5000 && timeoutMs <= 60000, id + ' plazo inválido');
    assert(Array.isArray(requiredLayers) && requiredLayers.every(layer => layerNames.includes(layer)) &&
        new Set(requiredLayers).size === requiredLayers.length && (!missing || !requiredLayers.length),
        id + ' capas requeridas inválidas');
    if (route !== undefined) assert(Array.isArray(route) && route.length >= 2 && route.length <= 12000 &&
        route.every(point => point && Number.isFinite(point.latitude) && Math.abs(point.latitude) <= 85 &&
            Number.isFinite(point.longitude) && Math.abs(point.longitude) <= 180), id + ' trazado inválido');
    ids.add(id);
}
fs.mkdirSync(output, { recursive: true });

const { map, width, height } = use('drivehub-state');
// Shared visible extent of the 0.2.81 and 0.2.85 standard navigation panels.
const box = { x: 4, y: 4, w: 1038, h: 464 };
const viewport = { x: 82, y: 68, w: 940, h: 352 };
assert(map.x === box.x && map.y === box.y && map.w === box.w && map.h >= box.h, 'El panel no contiene el recorte común');
// Equalize focal length and the car anchor before loading the projection.
map.h = box.h;
const { Canvas } = use('vendor/kit_canvas'), { createBmwMap } = use('navigation-bmw-map');
const { drawNavigation } = use('navigation-view'), { createNavigationUI } = use('navigation-ui');
const { cameraProjection } = use('navigation-map');

function distribution(values) {
    const sorted = values.slice().sort((a, b) => a - b);
    const percentile = p => +sorted[Math.ceil(p * sorted.length) - 1].toFixed(3);
    return { mean: +(values.reduce((sum, n) => sum + n, 0) / values.length).toFixed(3),
        p50: percentile(.5), p95: percentile(.95), max: percentile(1) };
}

async function capture(scene) {
    const { id, latitude, longitude, zoom, pitch, bearing, speed, theme, route, missing = false,
        minimumReplies = 1, requiredLayers = [], timeoutMs = 14000 } = scene;
    const location = { latitude, longitude }, vehicle = { location, speed, bearing };
    const camera = { ...location, zoom, pitch, bearing, perspective: pitch > 0, streetView: pitch > 0, viewport };
    const nav = { state: route ? 'active' : 'inactive', theme, points: route || [], destinations: [], segments: [] };
    const recorder = new Recorder(width, height);
    const start = performance.now();
    let lastResponse = start, replies = 0, poiReplies = 0, receivedRoads = 0, receivedMeshes = 0, firstMap, tiles;
    const stages = {}, detailRequests = new Set();
    const packets = { routing: 0, models: 0, relief: 0 };
    const resetPackets = () => { packets.routing = packets.models = packets.relief = 0; };
    let version;
    const observe = (name, value) => {
        if (value && stages[name] === undefined) stages[name] = +(lastResponse - start).toFixed(1);
    };
    const ui = createNavigationUI({ createNavigationMap: onChange => {
        tiles = createBmwMap(onChange, () => {
            resetPackets();
            version = undefined;
            detailRequests.clear();
            const child = fork(path.join(runtime, 'cockpit-nds-worker.js'), [path.resolve(catalog), path.resolve(binary)],
                { execArgv: [], stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
            const send = child.send;
            child.send = function(message, ...args) {
                if (message.names && !message.terrainOnly) detailRequests.add(message.seq);
                return send.call(this, message, ...args);
            };
            child.on('message', message => {
                lastResponse = performance.now();
                replies++;
                if (message.poiData === true) poiReplies++;
                const geometry = !message.terrainOnly && message.tiles && message.tiles.some(([, roads, meshes]) =>
                    roads.length || meshes.length);
                observe('firstGeometryMs', geometry);
                observe('firstDetailReplyMs', !message.terrainOnly && Array.isArray(message.tiles) && detailRequests.has(message.seq));
                observe('firstModelsMs', message.models && message.models.length);
                if (Array.isArray(message.tiles) && !message.terrainOnly && !message.basePreview &&
                    message.version !== version) {
                    version = message.version;
                    resetPackets();
                }
                if (message.version === version && !message.basePreview) {
                    if (Array.isArray(message.routingRoads) && !message.routingIncomplete)
                        packets.routing = message.routingRoads.length;
                    if (Array.isArray(message.models) && !message.modelsIncomplete) packets.models = message.models.length;
                    if (Array.isArray(message.relief) && !message.reliefIncomplete) packets.relief = message.relief.length;
                    observe('firstRoutingMs', packets.routing);
                    observe('firstReliefMs', packets.relief);
                }
                observe('firstPlaceNamesMs', message.mapNames && message.mapNames.length);
                observe('firstStreetNamesMs', message.roadNames && message.roadNames.length);
                observe('firstPoisMs', message.localPois && message.localPois.length);
                for (const [, roads, meshes] of message.tiles || []) {
                    receivedRoads += roads.length;
                    receivedMeshes += meshes.length;
                }
            });
            return child;
        });
        // The interface still updates speed, panels and route state. Only the
        // fixed replay camera can schedule map reads in this comparison.
        return Object.assign({}, tiles, { update() {} });
    } }, () => {});
    const frame = (pose, at = Date.now()) => {
        Object.assign(ui.state, { camera: pose, nav, orientation: pitch > 0 ? 'perspective' : 'heading',
            follow: true, visualLocation: location, mapLocation: location, bearing, theme });
        tiles.update(pose, true);
        recorder.reset();
        drawNavigation(recorder, nav, vehicle, 1, at, ui);
    };
    let layers;
    try {
        for (;;) {
            ui.update(nav, vehicle, true);
            frame(camera);
            const now = performance.now(), { ready, loading } = ui.tiles.status();
            if (ready && firstMap === undefined) firstMap = now - start;
            const settled = ready === !missing && (ready || !loading);
            const withinWindow = settled && replies - poiReplies >= minimumReplies &&
                now - start >= (missing ? 1800 : 3900) && now - lastResponse >= 800;
            const expired = now - start > timeoutMs;
            if (withinWindow || expired) {
                layers = { ...packets, placeNames: tiles.names?.()?.length || 0,
                    streetNames: tiles.streetNames?.()?.length || 0, pois: tiles.localPois?.()?.length || 0 };
                const pending = requiredLayers.filter(layer => !layers[layer]);
                if (withinWindow && !pending.length) break;
                if (expired) {
                    const awaited = pending.length ? '; faltan capas: ' + pending.join(', ') : '';
                    const coverage = settled ? '' : '; cobertura pendiente';
                    throw Error(`${id} no se estabiliza (${replies - poiReplies}/${minimumReplies} respuestas mínimas${coverage}${awaited})`);
                }
            }
            await sleep(45);
        }
        const status = ui.tiles.status();
        assert.equal(status.ready, !missing, id + ' estado de cobertura inesperado');
        if (!missing) assert(receivedRoads || receivedMeshes, id + ' no recibió geometría BMW');
        const image = new Canvas(width, height), crop = new Canvas(box.w + box.x, box.h + box.y);
        play(recorder.words(), image);
        for (let y = 0; y < crop.h; y++) {
            const row = y * image.w * 4;
            crop.d.set(image.d.subarray(row, row + crop.w * 4), y * crop.w * 4);
        }
        const png = crop.png(4);
        const imageSha256 = createHash('sha256').update(png).digest('hex');
        fs.writeFileSync(path.join(output, id + '.png'), png);
        const elapsed = [], words = [];
        let processCpuMs;
        if (!missing) {
            // Advance the presentation clock by the same amount in both checkouts.
            const replayStart = Date.now();
            const poseAt = i => ({ ...camera, longitude: longitude + Math.sin(i / 16) * .00012, bearing: bearing + i / 30 });
            for (let i = 0; i < measurement.warmup; i++) frame(poseAt(i), replayStart + i * 16);
            const session = profileDraw ? new Session() : undefined;
            try {
                if (session) {
                    session.connect();
                    await session.post('Profiler.enable');
                    await session.post('Profiler.setSamplingInterval', { interval: measurement.sampleIntervalUs });
                    await session.post('Profiler.start');
                }
                const cpuStart = process.cpuUsage();
                for (let i = measurement.warmup; i < measurement.warmup + measurement.frames; i++) {
                    const before = performance.now();
                    frame(poseAt(i), replayStart + i * 16);
                    elapsed.push(performance.now() - before);
                    words.push(recorder.words().length);
                }
                const { user, system } = process.cpuUsage(cpuStart);
                processCpuMs = +((user + system) / 1000).toFixed(3);
                if (session) {
                    const { profile } = await session.post('Profiler.stop');
                    fs.writeFileSync(path.join(output, id + '.cpuprofile'), JSON.stringify(profile));
                }
            } finally { if (session) session.disconnect(); }
        }
        const measure = cameraProjection(camera);
        const calibration = [measure.screen(location), measure.screen({ latitude: latitude + .0002, longitude }),
            measure.screen({ latitude, longitude: longitude + .0002 })];
        return { id, ready: status.ready, issue: status.issue, firstMapMs: firstMap && +firstMap.toFixed(1), replies,
            receivedRoads, receivedMeshes, stages, layers, calibration, imageSha256, routePoints: nav.points.length, processCpuMs,
            cpuFrameMs: elapsed.length ? distribution(elapsed) : undefined,
            words: words.length ? distribution(words) : undefined };
    } finally { ui.close(); }
}

async function main() {
    await new Promise(resolve => use('navigation-icons').preload(resolve));
    const data = [];
    for (const scene of scenes) {
        const row = await capture(scene);
        data.push(row);
        console.log(JSON.stringify(row));
    }
    fs.writeFileSync(path.join(output, 'medicion.json'),
        JSON.stringify({ node: process.version, viewport, box, measurement, scenes: data }, null, 2));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
