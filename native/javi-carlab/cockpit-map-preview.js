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

function createMapPreview(w, h, fadeStart, viewportHeight = h) {
    const camera = createFreeMapCamera();
    const commands = new Recorder(w, h);
    const surface = new Canvas(w, h);
    const area = { x: 0, y: 0, w, h: viewportHeight };
    const rgba = surface.d;
    const opacity = Array.from({ length: w - fadeStart }, (_, i) => {
        const t = i / (w - fadeStart - 1);
        return Math.round(255 * (1 - t * t * (3 - 2 * t)));
    });
    return {
        update(speed, at) { return camera.update(speed, at); },
        render(zoom) {
            commands.reset();
            commands.clear([0, 0, 0, 0]);
            commands.fillRect(0, 0, w, viewportHeight, '#202a32');
            drawFreeMap(commands, area, samplePosition, zoom, sampleRoads);
            play(commands.words(), surface);
            for (let y = 0; y < h; y++) {
                const start = (y * w + fadeStart) * 4 + 3;
                for (let x = 0; x < opacity.length; x++) {
                    const i = start + x * 4;
                    rgba[i] = Math.round(rgba[i] * opacity[x] / 255);
                }
            }
            if (viewportHeight < h) {
                for (let y = viewportHeight - 36; y < viewportHeight; y++) {
                    const t = (viewportHeight - 1 - y) / 35;
                    const fade = t * t * (3 - 2 * t);
                    for (let x = 0; x < w; x++) {
                        const alpha = (y * w + x) * 4 + 3;
                        rgba[alpha] = Math.round(rgba[alpha] * fade);
                    }
                }
            }
            return surface;
        }
    };
}

module.exports = { createMapPreview };
