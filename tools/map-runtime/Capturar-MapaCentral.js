'use strict';

// PC, Node 24. Use one explicit local catalog and reader per checkout.
// Outputs stay in the directory supplied by the caller.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { fork } = require('node:child_process');
const { performance } = require('node:perf_hooks');
const { setTimeout: sleep } = require('node:timers/promises');

const [catalog, binary, input, output, checkout = process.cwd()] = process.argv.slice(2);
if (!output) throw Error('Uso: node Capturar-MapaCentral.js BASE_NDS LECTOR ESCENAS_JSON SALIDA [CHECKOUT]');
const root = path.resolve(checkout), runtime = path.join(root, 'native/javi-carlab');
const use = name => require(path.join(runtime, name));
const { Recorder, play } = require(path.join(root, 'emulator/split/software-renderer.js'));

const scenes = JSON.parse(fs.readFileSync(input, 'utf8').replace(/^\uFEFF/, ''));
assert(Array.isArray(scenes) && scenes.length > 0 && scenes.length <= 40, 'Se esperan entre 1 y 40 escenas');
const ids = new Set();
for (const scene of scenes) {
    const { id, latitude, longitude, zoom, pitch, bearing, speed, theme, route } = scene;
    assert(typeof id === 'string' && /^[a-z0-9-]+$/.test(id) && !ids.has(id), 'ID de escena inválido o repetido');
    assert([latitude, longitude, zoom, pitch, bearing, speed].every(Number.isFinite) &&
        Math.abs(latitude) <= 85 && Math.abs(longitude) <= 180 && zoom >= 7 && zoom <= 19.2 &&
        pitch >= 0 && pitch <= 71 && speed >= 0 && speed <= 250 && ['day', 'night'].includes(theme), id);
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
    const { id, latitude, longitude, zoom, pitch, bearing, speed, theme, missing, route } = scene;
    const location = { latitude, longitude }, vehicle = { location, speed, bearing };
    const camera = { ...location, zoom, pitch, bearing, perspective: pitch > 0, streetView: pitch > 0, viewport };
    const nav = { state: route ? 'active' : 'inactive', theme, points: route || [], destinations: [], segments: [] };
    const recorder = new Recorder(width, height);
    const start = performance.now();
    let lastResponse = start, replies = 0, receivedRoads = 0, receivedMeshes = 0, firstMap, tiles;
    const ui = createNavigationUI({ createNavigationMap: onChange => {
        tiles = createBmwMap(onChange, () => {
            const child = fork(path.join(runtime, 'cockpit-nds-worker.js'), [path.resolve(catalog), path.resolve(binary)],
                { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
            child.on('message', message => {
                lastResponse = performance.now();
                replies++;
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
    const frame = pose => {
        Object.assign(ui.state, { camera: pose, nav, orientation: pitch > 0 ? 'perspective' : 'heading',
            follow: true, visualLocation: location, mapLocation: location, bearing, theme });
        tiles.update(pose, true);
        recorder.reset();
        drawNavigation(recorder, nav, vehicle, 1, Date.now(), ui);
    };
    try {
        for (;;) {
            ui.update(nav, vehicle, true);
            frame(camera);
            const now = performance.now(), { ready, loading } = ui.tiles.status();
            if (ready && firstMap === undefined) firstMap = now - start;
            if (replies && now - start >= (missing ? 1800 : 3900) && now - lastResponse >= 800 && (ready || !loading)) break;
            if (now - start > 14000) throw Error(id + ' no se estabiliza');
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
        fs.writeFileSync(path.join(output, id + '.png'), crop.png(4));
        const elapsed = [], words = [];
        if (!missing) {
            for (let i = 0; i < 72; i++) {
                const before = performance.now();
                frame({ ...camera, longitude: longitude + Math.sin(i / 16) * .00012, bearing: bearing + i / 30 });
                if (i >= 12) {
                    elapsed.push(performance.now() - before);
                    words.push(recorder.words().length);
                }
            }
        }
        const measure = cameraProjection(camera);
        const calibration = [measure.screen(location), measure.screen({ latitude: latitude + .0002, longitude }),
            measure.screen({ latitude, longitude: longitude + .0002 })];
        return { id, ready: status.ready, issue: status.issue, firstMapMs: firstMap && +firstMap.toFixed(1), replies,
            receivedRoads, receivedMeshes, calibration, routePoints: nav.points.length, cpuFrameMs: elapsed.length ? distribution(elapsed) : undefined,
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
        JSON.stringify({ node: process.version, viewport, box, scenes: data }, null, 2));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
