'use strict';

// Uses DriveHub logos, a fixed programme and synthetic playback. No live requests.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const { Recorder, play } = require('../emulator/split/software-renderer');
const { Canvas } = require('../native/javi-carlab/vendor/kit_canvas');
const { drawHome } = require('../native/javi-carlab/drivehub-view');
const { loadArtwork } = require('../native/javi-carlab/drivehub-data');
const { createRadioUI } = require('../native/javi-carlab/radio-ui');
const { loadCatalog } = require('../native/javi-carlab/radio-catalog');
const { cards, width, height, viewport } = require('../native/javi-carlab/drivehub-state');
const { createPhotoLoader } = require('../native/javi-carlab/photo-loader');

const target = path.resolve('dist/radio-preview', String(height));
const now = Date.parse('2026-12-11T16:00:00+01:00');
const examples = {
    reproduciendo: { status: 'playing' }, pausa: { status: 'paused' },
    emisoras: { mode: 'list' }, favoritos: { mode: 'list', filters: ['favorites'] },
    deportes: { mode: 'list', filters: ['sports'] }, 'sin-conexion': { status: 'offline' },
    'sin-salida': { status: 'audio-error' }
};

async function run() {
    fs.mkdirSync(target, { recursive: true });
    const photos = createPhotoLoader();
    const ui = createRadioUI({ photo: photos.load });
    const art = loadArtwork();
    try {
        const catalog = await loadCatalog();
        while (ui.state.loading) await delay(15);
        const station = catalog.find(s => s.name === 'Onda Cero');
        ui.state.station = ui.allStations().find(s => s.id === station.id);
        if (!ui.favorite(ui.state.station)) ui.toggleFavorite(ui.state.station);
        ui.programme = s => s && s.id === station.id && { start: now - 3600000, end: now + 7200000, name: 'Por fin' };
        for (const theme of ['day', 'night']) {
            let reference;
            const data = { radio: ui, energy: [], telemetry: [], home: 'ready', navigation: { theme, state: 'unavailable', points: [], destinations: [], segments: [] } };
            for (const [name, example] of Object.entries(examples)) {
                Object.assign(ui.state, { mode: 'playing', status: 'idle', top: 0, index: 0, filters: [], message: '' }, example);
                const visible = ui.state.mode === 'list' ? ui.visibleStations() : [ui.state.station];
                const end = Date.now() + 18000;
                while (visible.some(s => s.logo && !ui.stationImage(s)) && Date.now() < end) {
                    ui.update(now, true, false);
                    await delay(20);
                }
                assert(visible.every(s => !s.logo || ui.stationImage(s)), 'Logo local ausente en ' + name);
                for (let n = 0; n < 12; n++) ui.update(now + n * 60, true, false);
                const cv = new Recorder(width, height), surface = new Canvas(width, height);
                drawHome(cv, { selected: 1, weatherPage: 'summary', article: 0 }, cards[1].x, data, art, now);
                play(cv.words(), surface);
                if (!reference) reference = new Uint8Array(surface.d);
                else for (let y = 0; y < height; y++) {
                    const start = y * width * 4, end = start + viewport.x * 4;
                    assert.deepEqual(surface.d.subarray(start, end), reference.subarray(start, end), 'Radio altera el mapa o la barra');
                }
                fs.writeFileSync(path.join(target, theme + '-' + name + '.png'), surface.png(6));
            }
        }
        console.log(Object.keys(examples).length * 2 + ' capturas de Radio con logos locales · ' + width + ' × ' + height);
    } finally { photos.close(); await ui.close(); }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
