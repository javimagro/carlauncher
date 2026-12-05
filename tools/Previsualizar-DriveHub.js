'use strict';

// Production card renderer with local fixtures and no network.
const fs = require('fs'), path = require('path');
const { Recorder, play } = require('../emulator/split/software-renderer');
const { Canvas } = require('../native/javi-carlab/vendor/kit_canvas');
const { drawHome } = require('../native/javi-carlab/drivehub-view');
const { createTdt } = require('../native/javi-carlab/tdtworld');
const { loadArtwork } = require('../native/javi-carlab/drivehub-data');
const { cards, width, height } = require('../native/javi-carlab/drivehub-state');
const out = path.resolve('dist/drivehub-preview', String(height));
fs.mkdirSync(out, { recursive: true });
const tdt = createTdt({ fixture: {}, now: () => 10000 }, () => {});
const art = loadArtwork();
const scenarios = ['trayecto', 'diagnostico', 'noticias', 'noticias-sin-red', 'tdt-canales', 'tdt-ajustes', 'tdt-reconexion', 'tdt-error'];
try {
    tdt.update(10000, true);
    for (const scenario of scenarios) {
        const idx = scenario.startsWith('tdt') ? 4 : scenario.startsWith('noticias') ? 3 : 0;
        const data = { tdt, diagnostics: scenario === 'diagnostico', home: 'ready', telemetry: [],
            altitudeHistory: { values: [620, 625, 623, 631, 640, 635, 630] },
            tripSummary: { distance: 24.6, distanceUnit: 'km', duration: 1500, speed: 59, speedUnit: 'km',
                average: 17.1, averageUnit: 'kWh/100 km', energy: 4.2, altitude: 630, outside: 12, batteryTemperature: 21 },
            energy: [{ label: 'Ahora' }], newsStatus: 'offline',
            news: scenario === 'noticias' ? [{ title: 'Pruebas de carga en carretera', source: 'Boletín de ensayo',
                date: 9500, summary: 'Comparativa de estaciones durante un recorrido simulado.', url: 'https://example.test/' }] : [] };
        if (idx === 4) {
            tdt.state.mode = scenario === 'tdt-canales' ? 'browse' : scenario === 'tdt-ajustes' ? 'settings' : 'player';
            tdt.state.playback = scenario === 'tdt-reconexion' ? 'reconnecting' : 'error';
        }
        const recorder = new Recorder(width, height), surface = new Canvas(width, height);
        drawHome(recorder, { selected: idx, article: 0 }, cards[idx].x, data, art, 10000);
        play(recorder.words(), surface);
        fs.writeFileSync(path.join(out, scenario + '.png'), surface.png(6));
    }
} finally { tdt.close(); art.close(); }
