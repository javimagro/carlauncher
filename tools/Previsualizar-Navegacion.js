'use strict';

// Synthetic UI only; never fetches or reads external map tiles.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { Recorder, play, makeImage, dropImage } = require('../emulator/split/software-renderer');
const { Canvas } = require('../native/javi-carlab/vendor/kit_canvas');
const { drawHome } = require('../native/javi-carlab/drivehub-view');
const { energyBar, height, viewport, width } = require('../native/javi-carlab/drivehub-state');
const { loadArtwork } = require('../native/javi-carlab/drivehub-data');
const { readPreview } = require('../apps/javi_carlauncher/navegacion-previa');
const { createNavigation, consume, distance } = require('../native/javi-carlab/navigation-model');
const scene = require('../native/javi-carlab/navigation-scene');
const navigationLayout = require('../native/javi-carlab/navigation-layout');
const { createNavigationUI } = require('../native/javi-carlab/navigation-ui');
const { createConfig } = require('../native/javi-carlab/assistant-config');
const { vehicleReadings } = require('../native/javi-carlab/vehicle-readings');
const output = path.resolve(height === 572 ? 'dist/navigation-preview-tall' : 'dist/navigation-preview');
if (process.argv.includes('--online')) throw new Error('Navegación BMW no usa mapas online');
fs.mkdirSync(output, { recursive: true });
const point = { latitude: 40.4168, longitude: -3.7038 };
const samples = {
    statusChargeOfBatteryHybrid: { displayChargingConditionHighVoltageStorage: 182 },
    displayRangeElectricVehicle: { displayRangeElectricVehicle: 431 },
    ExteriorTemperature: { temperatureExterior: 112 },
    statusBatteryTemperature: { actualValueTemperatureHighVoltageStorage: 83 },
    rawPositionData: { 'position.coordinatesValid': true, 'position.latitude': point.latitude, 'position.longitude': point.longitude,
        'position.heightValid': true, 'position.height.rawLengthMeter': 635 }
};
const telemetry = Object.keys(samples).map((signal) => ({ signal, fields: samples[signal], status: 'sample', sampledAt: 1000 }));
const vehicle = vehicleReadings(new Map(telemetry.map((r) => [r.signal, r])), 1000);
const address = { optionPOILocation: Object.assign({ coordinatesValid: true, name: 'Destino de prueba' }, point) };
const controls = { request: 1, busy: false, status: 'results', query: 'MADRID', error: '', selected: Object.assign({ name: 'Destino de prueba', address, phone: '', details: [] }, point),
    results: Array.from({ length: 8 }, (_, i) => ({ id: '1:' + i, name: 'Estación de prueba ' + (i + 1), metres: 1000 * (i + 1), type: 'charger',
        latitude: point.latitude + .02 * i, longitude: point.longitude + .04 * i, positionState: 'ready', details: ['Conector · CCS2', 'Potencia (kW) · 150'] })),
    stops: [{ name: 'Cargador de prueba', charging: true, latitude: 40.45, longitude: -3.65 }, { name: 'Destino de prueba', charging: false, latitude: 40.51, longitude: -3.53 }],
    plan: { key: '80:3', charging: true, arrival: 15, metres: 50400, seconds: 2399 } };
const nav = { state: 'inactive', points: [], destinations: [], segments: [], theme: 'day', controls };
const ui = createNavigationUI({}, () => {});
ui.assistant = { state: { config: createConfig().snapshot() } };
const data = { telemetry, home: 'ready', navigation: nav, navigationUi: ui, energy: [{ label: 'Ahora' }, { label: 'En la parada' }, { label: 'Tras recarga' }, { label: 'En destino' }] };
const art = loadArtwork();
async function previewFixture() {
    const route = { sessionID: 80, routeHandle: 3 };
    const vertices = [point, { latitude: 40.421, longitude: -3.69 }, { latitude: 40.423, longitude: -3.68 },
        { latitude: 40.437, longitude: -3.66 }, controls.stops[0], { latitude: 40.455, longitude: -3.635 },
        { latitude: 40.468, longitude: -3.635 }, { latitude: 40.477, longitude: -3.615 },
        { latitude: 40.487, longitude: -3.588 }, { latitude: 40.499, longitude: -3.574 }, controls.stops[1]];
    const distances = vertices.map((p, i) => i ? distance(vertices[i - 1], p) : 0);
    const metres = distances.reduce((sum, d) => sum + d, 0);
    function at(offset) {
        let passed = metres - offset;
        for (let i = 1; i < vertices.length; i++) {
            if (passed > distances[i]) { passed -= distances[i]; continue; }
            const a = vertices[i - 1], b = vertices[i], t = passed / distances[i];
            return { latitude: a.latitude + t * (b.latitude - a.latitude), longitude: a.longitude + t * (b.longitude - a.longitude) };
        }
        return vertices[vertices.length - 1];
    }
    const geometry = await readPreview((id, offsets) => ({ route: id, points: offsets.map(at) }), route, point, controls.stops, metres);
    assert.ok(geometry);
    return { geometry, metres };
}
async function main() {
    let aaImage;
    try {
        await new Promise((resolve) => require('../native/javi-carlab/navigation-icons').preload(resolve));
        ui.update(nav, vehicle, true);
        let reference;
        const energyReferences = new Map();
        const compass = ['brujula-dia', 'brujula-noche', 'brujula-noche-giro'];
        const eta = ['guiado', 'guiado-eta', 'guiado-eta-noche', 'guiado-eta-distancia', 'guiado-eta-sin-datos',
            'radar-bmw-retencion', 'radar-bmw-retencion-noche'];
        const settings = ['ajustes', 'ajustes-navegacion', 'ajustes-cargadores', 'ajustes-poi', 'ajustes-poi-noche', 'ajustes-poi-final',
            'asistente', 'asistente-voces-noche', 'asistente-clave', 'guardados', 'aviso', ...compass];
        const scenarios = process.argv.includes('--eta') ? eta : process.argv.includes('--compass') ? compass : process.argv.includes('--settings') ? settings : ['mapa', 'teclado', 'resultados', 'cargadores-esperando', 'cargadores-error', 'cargadores-vacio', 'cargadores', 'cargadores-noche', 'detalle', 'ruta', 'ruta-paradas', 'ruta-bateria', 'ajustes', 'guardados', 'noche', 'guiado', 'ensayo-marcadores', 'ensayo-ruta', 'ensayo-parada', 'ensayo-ficha-cargador', 'ensayo-ficha-restaurante',
            'ajustes-navegacion', 'ajustes-cargadores', 'ajustes-poi', 'voz-activa', 'voz-silenciada', 'guiado-noche',
            'guiado-sin-bateria', 'guiado-fluido-prueba', 'guiado-fluido-prueba-noche', 'guiado-trafico-prueba', 'guiado-retencion-prueba', 'guiado-atasco-prueba-noche', 'guiado-corte-prueba-noche',
            'ensayo-flecha-dia', 'ensayo-flecha-noche', 'radar-bmw', 'radar-bmw-giro', 'radar-bmw-retencion', 'radar-bmw-retencion-noche',
            'radar-bmw-cargadores', 'radar-bmw-teclado', 'radar-aa-noche', 'radar-aa-completo', 'radar-aa-controles'];
        const realStatus = ui.tiles.status, realDraw = ui.tiles.draw;
        const fixture = await previewFixture();
        for (const scenario of scenarios) {
            ui.drawerMotion.reset();
            Object.assign(nav, { state: 'inactive', points: [], route: null, preview: undefined, instruction: null,
                destinations: [], segments: [], presentation: undefined, energy: undefined, traffic: undefined, currentRoad: '' });
            ui.tiles.status = realStatus; ui.tiles.draw = realDraw;
            data.roadAlert = data.aaUi = undefined;
            ui.state.offset = 0; ui.state.routeFocus = null; ui.state.pointCard = undefined; ui.state.routePage = 'summary'; ui.state.camera = Object.assign({ zoom: 16 }, point); ui.state.follow = true; data.toast = undefined;
            ui.state.panel = ({ teclado: 'search', resultados: 'search', detalle: 'detail', ruta: 'route', ajustes: 'settings', guardados: 'recent' })[scenario] || 'none';
            ui.state.theme = scenario.indexOf('noche') >= 0 ? 'night' : 'day'; ui.state.query = 'MADRID'; ui.state.cursor = 6; ui.state.keyboard = scenario === 'teclado';
            ui.state.recent = ['Destino de prueba', 'Madrid']; ui.state.controls = Object.assign({}, controls, { status: scenario === 'ruta' ? 'preview' : 'results' });
            ui.state.searchKind = 'text';
            if (['cargadores-esperando', 'cargadores-error', 'cargadores-vacio'].includes(scenario)) {
                ui.state.panel = 'search'; ui.state.searchKind = 'chargers';
                Object.assign(ui.state.controls, { results: [], selected: null, plan: null, searchPhase: 'results',
                    status: scenario === 'cargadores-esperando' ? 'loading' : scenario === 'cargadores-error' ? 'error' : 'results',
                    error: scenario === 'cargadores-error' ? 'BMW_SEARCH_TIMEOUT' : '' });
            }
            if (['cargadores', 'cargadores-noche', 'ensayo-marcadores'].includes(scenario)) {
                ui.state.panel = 'search'; ui.state.searchKind = 'chargers'; ui.state.focus = 'result:1:1';
            } else ui.state.focus = -1;
            if (scenario === 'detalle') ui.state.controls.selected = Object.assign({}, controls.selected, { type: 'charger', phone: 'Teléfono de prueba', details: ['Ubicación facilitada por BMW'] });
            if (scenario.indexOf('ruta-') === 0) { ui.state.panel = 'route'; ui.state.routePage = scenario === 'ruta-paradas' ? 'stops' : 'battery'; }
            if (scenario.startsWith('ajustes')) {
                const title = { 'ajustes-cargadores': 'Filtros de cargadores', 'ajustes-poi': 'Puntos de interés',
                    'ajustes-poi-noche': 'Puntos de interés', 'ajustes-poi-final': 'Deporte y ocio' }[scenario];
                const section = title && navigationLayout.settingsItems.find(item => item.title === title);
                ui.state.panel = 'settings';
                ui.state.settingsOffset = navigationLayout.settingsScroll(ui.state, section ? section.top : 0);
                ui.state.preferences['poi-parking-covered'] = scenario !== 'ajustes-poi-noche';
                if (scenario === 'ajustes-poi-noche') {
                    ui.state.focus = navigationLayout.poiGroupAction + 'road';
                }
            } else ui.state.settingsOffset = 0;
            if (scenario === 'asistente') { ui.state.panel = 'assistant-settings'; ui.state.focus = 'assistant:voice'; }
            if (scenario === 'asistente-voces-noche') {
                ui.state.panel = 'assistant-voices'; ui.state.focus = 'assistant:voice:ash';
            }
            if (scenario === 'asistente-clave') {
                ui.state.panel = 'assistant-edit'; ui.state.assistantEditor = { draft: '', caps: true };
            }
            if (scenario === 'guardados') ui.state.focus = 'history:0';
            if (scenario === 'aviso') data.toast = { message: 'Comprueba los ajustes de navegación y vuelve a intentar la operación.', severity: 'warning', until: 2000 };
            if (scenario.indexOf('voz-') === 0) nav.presentation = { options: { voiceGuidanceEnabled: scenario === 'voz-activa' } };
            if (scenario.startsWith('guiado')) {
                nav.state = 'active'; nav.points = [point, { latitude: point.latitude + .001, longitude: point.longitude + .001 }];
                nav.instruction = { kind: 'intersection', direction: 'RIGHT', road: 'Vía de prueba', metres: 200, exit: null };
                nav.currentRoad = 'Calle del Prado';
                nav.destinations = [{ final: true, metres: 92000, seconds: 3960 }]; nav.segments = [{ name: 'Destino de prueba' }];
                nav.at = new Date(2026, 0, 1, 21, 36).getTime();
                if (scenario !== 'guiado-sin-bateria') nav.energy = { source: 'bmw', destinationSoc: 17 };
                if (scenario === 'guiado-eta-distancia') {
                    nav.destinations[0].metres = 50000000;
                    nav.energy.destinationSoc = 100;
                }
                if (scenario === 'guiado-eta-sin-datos') {
                    nav.destinations = [];
                    nav.energy = undefined;
                }
                if (scenario.startsWith('guiado-fluido-prueba')) nav.traffic = { key: '80:3', status: 'free' };
                if (scenario === 'guiado-trafico-prueba') nav.traffic = { key: '80:3', status: 'slow', delaySeconds: 420 };
                if (scenario === 'guiado-retencion-prueba') nav.traffic = { key: '80:3', status: 'heavy', delaySeconds: 420, detail: 'queue' };
                if (scenario === 'guiado-atasco-prueba-noche') nav.traffic = { key: '80:3', status: 'heavy', delaySeconds: 900, detail: 'jam' };
                if (scenario === 'guiado-corte-prueba-noche') nav.traffic = { key: '80:3', status: 'blocked' };
            }
            const routeExample = ['ensayo-ruta', 'ensayo-parada', 'ensayo-ficha-cargador', 'ensayo-ficha-restaurante'].includes(scenario);
            if (routeExample) {
                ui.state.panel = 'route'; ui.state.routePage = 'stops';
                ui.state.controls = Object.assign({}, ui.state.controls, { status: 'preview', plan: Object.assign({}, controls.plan,
                    { origin: point, geometry: fixture.geometry, metres: fixture.metres, seconds: 1555, chargeStatus: 'ready' }) });
                ui.state.controls.stops = [Object.assign({ arrivalSoc: 18, departureSoc: 64, powerKw: 150, chargeSeconds: 1270 },
                    controls.stops[0]), Object.assign({}, controls.stops[1],
                        scenario === 'ensayo-ficha-restaurante' ? { name: 'Restaurante de prueba' } : undefined)];
                const model = createNavigation();
                const read = consume(frame => model.receive(frame, 1000));
                assert.equal(read(Buffer.from(JSON.stringify({ version: 1, at: 1000, state: 'inactive', route: null,
                    theme: 'day', electricRouting: null, destinationsKnown: true, destinations: [], segments: [], controls: ui.state.controls }) + '\n')), true);
                Object.assign(nav, model.snapshot(1000));
                assert.ok(nav.preview.points.length > 10);
                if (scenario !== 'ensayo-ruta') ui.state.routeFocus = scenario === 'ensayo-ficha-restaurante' ? 'itinerary:1' : 'itinerary:0';
                if (scenario.indexOf('ensayo-ficha-') === 0) {
                    const chosen = scene.selectedStop(ui.state);
                    const labels = chosen.charging ? ['Potencia · 150 kW', 'Disponibilidad · 3 de 6 libres', 'Precio · 0,45 €/kWh', 'Horario · 24 horas'] :
                        ['Horario · 13:00 a 23:00', 'Valoración · 4,6 sobre 5', 'Cocina mediterránea', 'Terraza disponible'];
                    ui.state.pointCard = { point: chosen, page: 0, detail: { status: 'ready', details: labels } };
                }
            }
            if (compass.includes(scenario) || scenario.startsWith('guiado-eta') || scenario.indexOf('ensayo-flecha') === 0 || scenario.indexOf('radar-') === 0) {
                // Representative geometry for visual regression, never used in the installed app.
                const night = ui.state.theme === 'night', { map } = require('../native/javi-carlab/drivehub-state');
                ui.tiles.status = () => ({ ready: true });
                ui.tiles.draw = cv => {
                    cv.fillRect(map.x, map.y, map.w, map.h, night ? '#34404C' : '#F0E8DC');
                    const centerX = 553, lane = night ? '#8B9399' : '#FFFCF0', edge = night ? '#283746' : '#C4BCA8';
                    for (const [a, b] of [[[centerX - 74, 8], [centerX + 74, map.h]], [[90, 360], [934, 168]], [[410, 10], [710, 495]]]) {
                        cv.polyline([a, b], 18, edge); cv.polyline([a, b], 13, lane);
                    }
                    if (compass.includes(scenario)) {
                        const crossing = [[map.x + map.w - 141, map.y + 2], [map.x + map.w + 8, map.y + 54]];
                        cv.clip(map.x, map.y, map.w, map.h);
                        cv.polyline(crossing, 15, edge);
                        cv.polyline(crossing, 11, lane);
                        cv.noclip();
                    }
                };
                if (scenario.indexOf('radar-') === 0) data.roadAlert = { kind: 'fixed_speed_camera', limit: 90, speed: night ? 94 : 82, metres: 320, speeding: night };
                if (scenario === 'radar-bmw-giro' || scenario.startsWith('radar-bmw-retencion')) {
                    nav.state = 'active';
                    nav.instruction = { kind: 'intersection', direction: 'RIGHT', road: 'Vía de prueba', metres: 200 };
                }
                if (scenario.startsWith('radar-bmw-retencion')) {
                    nav.points = [point, { latitude: point.latitude + .001, longitude: point.longitude + .001 }];
                    nav.currentRoad = 'Calle del Prado';
                    nav.destinations = [{ final: true, metres: 92000, seconds: 3960 }];
                    nav.at = new Date(2026, 0, 1, 21, 36).getTime();
                    nav.energy = { source: 'bmw', destinationSoc: 17 };
                    nav.traffic = { key: '80:3', status: 'heavy', delaySeconds: night ? 8100 : 420, detail: 'queue' };
                    data.roadAlert = { kind: night ? 'average_speed_camera' : 'fixed_speed_camera',
                        limit: night ? 120 : 80, speed: night ? 108 : 72, metres: 280, speeding: false };
                }
                if (scenario === 'radar-bmw-cargadores' || scenario === 'radar-bmw-teclado') {
                    ui.state.panel = 'search'; ui.state.searchKind = 'chargers'; ui.state.keyboard = scenario === 'radar-bmw-teclado';
                }
                if (scenario.indexOf('radar-aa') === 0) {
                    if (aaImage) dropImage(aaImage);
                    const sample = new Canvas(520, 258), projected = new Recorder(520, 258);
                    projected.fillRect(0, 0, 520, 258, '#34404C');
                    for (const lane of [[[104, 0], [160, 258]], [[0, 180], [520, 85]], [[230, 0], [405, 258]]])
                        projected.polyline(lane, 7, '#88969E');
                    projected.roundRect(14, 12, 161, 48, 6, '#15585B'); projected.text('Gira a la derecha', 26, 42, 14, '#FFFFFF');
                    projected.roundRect(11, 222, 498, 31, 5, '#162331');
                    projected.text('Navegación   ·   Música   ·   Teléfono', 30, 244, 13, '#FFFFFF');
                    play(projected.words(), sample);
                    aaImage = makeImage(520, 258, Buffer.from(sample.d));
                    const aaFrame = require('../native/javi-carlab/aa-frame');
                    const geometry = scenario !== 'radar-aa-noche' ? aaFrame.resolveGeometry({ display: 'MAIN', confirmed: true, x: 376, y: 250, w: 1168, h: 580 }) : aaFrame.geometry;
                    data.aaUi = { state: { source: 'aa' }, status: () => ({ state: 'playing', inputReady: scenario !== 'radar-aa-controles' }),
                        frame: () => ({ image: aaImage, geometry }) };
                }
            } else if (scenario.indexOf('ensayo-') === 0) {
                // Test fixture ONLY. Production createMap remains unavailable; no streets or map provider are invented.
                ui.tiles.status = () => ({ ready: true });
                ui.tiles.draw = (cv) => {

                    const box = require('../native/javi-carlab/navigation-layout').viewport(ui.state);
                    cv.text(routeExample ? 'SIMULACIÓN · ANTES DE INICIAR' : 'ENSAYO GEOMÉTRICO · SIN CARTOGRAFÍA',
                        box.x + box.w / 2, 60, 16, '#506278', { align: 'center' });
                };
            }
            ui.state.nav = nav; ui.syncCamera(true);
            if (compass.includes(scenario)) ui.state.camera.bearing = scenario.endsWith('-giro') ? 45 : 0;
            const cv = new Recorder(width, height), surface = new Canvas(width, height);
            drawHome(cv, { selected: 0, article: 0 }, 0, data, art, 1000); play(cv.words(), surface);
            if (!reference) reference = new Uint8Array(surface.d);
            const energyState = JSON.stringify([nav.state === 'active', nav.energy, !!data.aaUi]);
            if (!energyReferences.has(energyState)) energyReferences.set(energyState, new Uint8Array(surface.d.subarray(energyBar.y * width * 4)));
            for (let y = 0; y < height; y++) {
                const row = y * width * 4;
                if (y < energyBar.y) {
                    const start = row + viewport.x * 4;
                    assert.deepEqual(surface.d.subarray(start, row + width * 4), reference.subarray(start, row + width * 4), 'DriveHub cambia al abrir ' + scenario);
                } else {
                    const left = energyBar.x * 4, right = (energyBar.x + energyBar.w) * 4, ref = row - energyBar.y * width * 4;
                    assert.deepEqual(surface.d.subarray(row + left, row + right), energyReferences.get(energyState).subarray(ref + left, ref + right), 'La barra cambia con la misma previsión al abrir ' + scenario);
                }
            }
            fs.writeFileSync(path.join(output, scenario + '.png'), surface.png(6));
        }
        ui.tiles.status = realStatus; ui.tiles.draw = realDraw;
        console.log(scenarios.length + ' capturas a ' + width + '×' + height + '; DriveHub y barra inferior sin cambios de píxeles para el mismo estado de energía. Mapa: ' + JSON.stringify(ui.tiles.status()));
    } finally { ui.close(); art.close(); if (aaImage) dropImage(aaImage); }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
