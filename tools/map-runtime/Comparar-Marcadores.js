'use strict';

// Node on the PC. All geographic inputs and rendered map files stay local.
const fs = require('node:fs');
const path = require('node:path');
const { fork } = require('node:child_process');
const { EventEmitter } = require('node:events');
const { performance } = require('node:perf_hooks');
if (process.argv[2] === '--lamina') {
    const { Canvas } = require('../../native/javi-carlab/vendor/kit_canvas');
    const { Recorder, play } = require('../../native/javi-carlab/vendor/kit_record');
    const { drawVehicleMarker, styles } = require('../../native/javi-carlab/map-vehicle-marker');
    const canvas = new Canvas(760, 330);
    canvas.clear('#192633');
    const centered = { align: 'center' };
    styles.forEach(({ id, name }, i) => {
        const cx = 186 + i * 230;
        canvas.text(name, cx, 35, 21, '#F1F3F4', centered);
        for (const night of [false, true]) {
            const top = night ? 189 : 54, tile = new Canvas(66, 66);
            const bg = night ? '#33424C' : '#E5E4DE';
            const cv = new Recorder(66, 66);
            tile.clear(bg); drawVehicleMarker(cv, id, 33, 33, 0, night); play(cv.words(), tile);
            canvas.fillRect(cx - 108, top, 216, 126, bg);
            canvas.image(tile, cx - 56, top + 7, 112, 112);
        }
    });
    canvas.text('Día', 34, 123, 18, '#F1F3F4', centered);
    canvas.text('Noche', 34, 258, 18, '#F1F3F4', centered);
    fs.writeFileSync(process.argv[3], canvas.png(6));
    process.exit(0);
}
const [database, reader, pointFile, output, checkout = path.join(__dirname, '../..')] = process.argv.slice(2);
if (!output) throw Error('Uso: node Comparar-Marcadores.js BASE_NDS LECTOR POSICION_JSON SALIDA [CHECKOUT]');
const root = path.resolve(checkout), runtime = path.join(root, 'native/javi-carlab');
const use = name => require(path.join(runtime, name));
const { Recorder, play } = require(path.join(root, 'emulator/split/software-renderer'));
const { Canvas } = use('vendor/kit_canvas');
const { width, height } = use('drivehub-state');
const { drawHome } = use('drivehub-view');
const { drawNavigation } = use('navigation-view');
const { composition } = use('cockpit-view');
const { latitude, longitude, previous } = JSON.parse(fs.readFileSync(pointFile));
if (!Number.isFinite(latitude) || Math.abs(latitude) > 85 || !Number.isFinite(longitude) || Math.abs(longitude) > 180)
    throw Error('Posición de ensayo inválida');
fs.mkdirSync(output, { recursive: true });
const styles = fs.existsSync(path.join(runtime, 'map-vehicle-marker.js')) ? use('map-vehicle-marker').styles.map(s => s.id) : ['anterior'];
const nav = { state: 'inactive', points: [], destinations: [], segments: [], theme: 'day' };
const location = { latitude, longitude }, now = 3000;
const vehicle = Object.assign(use('vehicle-readings').vehicleReadings(new Map(), now), { location, speed: previous ? 10 : 0 });
const counters = { roads: 0, meshes: 0, reads: 0 };
function start() {
    const child = fork(path.join(runtime, 'cockpit-nds-worker'), [database, reader], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
    child.on('message', message => {
        for (const [, roads, meshes] of message.tiles || []) { counters.roads += roads.length; counters.meshes += meshes.length; }
        counters.reads++;
    });
    return child;
}
function benchmark(run) {
    const ms = [];
    for (let i = 0; i < 90; i++) {
        const at = performance.now();
        run(i);
        if (i >= 10) ms.push(performance.now() - at);
    }
    ms.sort((a,b) => a - b);
    return { p50: ms[39], p95: ms[75], max: ms[79] };
}
async function waitFor(test) {
    const start = performance.now();
    while (!test()) {
        if (performance.now() - start > 12000) throw Error('El lector no ha devuelto cartografía BMW para esta posición.');
        await new Promise(resolve => setTimeout(resolve, 15));
    }
}
async function capture() {
    const ui = use('navigation-ui').createNavigationUI({ createNavigationMap: callback => use('navigation-bmw-map').createBmwMap(callback, start) }, () => {});
    const loader = use('cockpit-map-loader').createMapLoader({ start });
    const cluster = new Canvas(composition.w, composition.h);
    class Cluster extends EventEmitter {
        connect() { this.ready = true; this.backend = 'id8'; this.targets = 'widget:2240x896'; this.emit('ready'); }
        image() { return 1; }
        pixels(id, rects, payload) {
            if (!rects || !rects.length) {
                if (payload.length !== cluster.d.length) throw Error('Tamaño de fotograma del cuadro incorrecto');
                cluster.d.set(payload);
                return true;
            }
            let offset = 0;
            for (const rect of rects) {
                const length = rect.w * rect.h * 4;
                cluster.copyRows({ w: rect.w, h: rect.h, d: payload.subarray(offset, offset + length) }, rect.x, rect.y);
                offset += length;
            }
            return true;
        }
        close() {}
    }
    const widget = use('cockpit').createCockpit(Cluster, undefined, console, { bmwMap: loader });
    const art = use('drivehub-data').loadArtwork();
    const readings = { location, speed: vehicle.speed, batteryTemperature: 25, power: 0, trip: { average: 17.2 } };
    const weather = { cockpitIcon: 'clear_day', temp: 19, probability: 0 };
    const data = { navigationUi: ui, navigation: nav, telemetry: [], home: 'ready', energy: [] };
    const commands = new Recorder(width, height);
    const result = {};
    try {
        if (previous) {
            ui.update(nav, Object.assign({}, vehicle, { location: previous }), true, now - 2000);
            widget.update(Object.assign({}, readings, { location: previous }), now - 2000, weather);
            await waitFor(() => !ui.tiles.status().loading && !loader.loading());
        }
        ui.update(nav, vehicle, true, now);
        widget.update(readings, now, weather);
        await waitFor(() => !ui.tiles.status().loading && !loader.loading() && counters.reads >= 2);
        await new Promise(resolve => use('navigation-icons').preload(resolve));
        for (const theme of ['day','night']) for (const style of styles) {
            ui.state.markerStyle = style;
            ui.setTheme(theme);
            const night = theme === 'night';
            const label = (night ? 'noche-' : 'dia-') + style;
            const record = () => {
                commands.reset();
                drawHome(commands, { selected: 0, article: 0 }, 0, data, art, now, vehicle);
            };
            record();
            if (!ui.tiles.status().ready || loader.status() !== 'ready') throw Error('Falta cartografía en una pantalla');
            const surface = new Canvas(width, height);
            play(commands.words(), surface);
            fs.writeFileSync(path.join(output, 'central-' + label + '.png'), surface.png(6));
            widget.update(readings, now + 1000, Object.assign({}, weather, { cockpitIcon: night ? 'clear_night' : 'clear_day' }), style, night);
            fs.writeFileSync(path.join(output, 'cuadro-' + label + '.png'), cluster.png(6));
            const target = new Canvas(2240, 896);
            target.clear('#16202A');
            target.blit(cluster, composition.x, composition.y);
            fs.writeFileSync(path.join(output, 'cuadro-2240x896-' + label + '.png'), target.png(6));
            const bytesCentral = commands.words().byteLength;
            const recordMap = () => drawNavigation(commands.reset(), nav, vehicle, 1, now, ui);
            recordMap();
            result[label] = { bytesCentral, bytesMapa: commands.words().byteLength, dibujoMapaMs: benchmark(recordMap) };
        }
        if (!counters.roads) throw Error('La muestra no contiene calles.');
        fs.writeFileSync(path.join(output, 'medicion.json'), JSON.stringify({ node: process.version, size: [width,height],
            widget: [composition.w,composition.h], counters, frames: result }, null, 2));
    } finally { widget.close(); ui.close(); art.close(); }
}
capture().catch(error => { console.error(error.message); process.exitCode = 1; });
