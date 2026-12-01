'use strict';

const { Recorder, play } = require('./vendor/kit_record');
const { Canvas } = require('./vendor/kit_canvas');
const { geo, world } = require('./navigation-map');
const { createFreeMapCamera, drawFreeMap } = require('./cockpit-free-map');

const samplePosition = { latitude: 0, longitude: 0 };
const [originX, originY] = world(samplePosition, 13.5);
const sampleRoads = [];
function road(kind, offsets) {
    sampleRoads.push({ kind, points: offsets.map(([x, y]) => geo(originX + x, originY + y, 13.5)) });
}
for (const x of [-135, -88, -42, 16, 74, 113, 169]) road('local', [[x - 30, -220], [x, -12], [x + 31, 187]]);
for (const y of [-151, -100, -49, -10, 48, 96, 142]) road('local', [[-200, y + 29], [-10, y], [208, y - 45]]);
road('arterial', [[-1900, -485], [-825, -220], [-330, -135], [-75, -32], [90, 50], [790, -45], [1920, -240]]);
road('arterial', [[-550, -990], [-208, -152], [-103, 70], [-88, 330], [140, 920]]);
road('arterial', [[-1600, 266], [-940, 320], [-534, 238], [100, 145], [820, 238], [1930, 410]]);
road('highway', [[-1900, 585], [-1230, 380], [-590, 176], [-58, 31], [320, -88], [717, -315], [2100, -390]]);
road('highway', [[-125, -1860], [300, -850], [466, -380], [541, 24], [775, 420], [1700, 1380]]);
road('highway', [[-960, -1610], [-860, -656], [-550, -120], [-468, 334], [-590, 760], [-1001, 1550]]);

function createMapPreview(w, h) {
    const camera = createFreeMapCamera();
    const commands = new Recorder(w, h);
    const surface = new Canvas(w, h);
    const area = { x: 0, y: 0, w, h };
    const rgba = Buffer.from(surface.d.buffer, surface.d.byteOffset, surface.d.byteLength);
    return {
        update(speed, at) { return Math.round(camera.update(speed, at) * 10) / 10; },
        pixels(zoom) {
            commands.reset();
            commands.clear([0, 0, 0, 0]);
            drawFreeMap(commands, area, samplePosition, zoom, sampleRoads);
            commands.roundRect(16, 16, 258, 42, 8, '#101922');
            commands.text('MAPA DE PRUEBA', 32, 44, 21, '#f2f5f7', { font: 'bold' });
            commands.text('Sin cartografía real', 16, h - 18, 19, '#f2f5f7');
            play(commands.words(), surface);
            return rgba;
        }
    };
}

module.exports = { createMapPreview };
