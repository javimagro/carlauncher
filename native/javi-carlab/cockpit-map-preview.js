'use strict';

const { Recorder, play } = require('./vendor/kit_record');
const { Canvas } = require('./vendor/kit_canvas');
const { geo, world } = require('./navigation-map');
const { createFreeMapCamera, createCourse, drawFreeMap, mapOrientation } = require('./cockpit-free-map');
const { tileWindow, mapDetailLevel } = require('./cockpit-nds-tiles');
const { drawTerrain } = require('./cockpit-map-terrain');
const { mapGround } = require('./cockpit-view');
const reframeMs = 450; // CarLauncher cockpit_route_reframe_ms at 788be1ca.
const gpsGraceMs = 12000;
const parkedGpsGraceMs = 120000;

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

function createMapPreview(w, h, fadeStart, viewportHeight = h, source) {
    const camera = createFreeMapCamera();
    const course = createCourse();
    const commands = new Recorder(w, h);
    const surface = new Canvas(w, h);
    const background = new Canvas(w, h);
    background.clear(mapGround);
    const compositionBottom = h - 10;
    if (viewportHeight < h) background.d.fill(0, w * compositionBottom * 4);
    const area = { x: 0, y: 0, w, h: viewportHeight };
    const rgba = surface.d;
    let position, previous, frame, bearing, detail, visibleRoads, targetZoom, transition, lastRoadIds;
    let holdingPosition = false, stationary = false;
    let markerStyle, night;
    const opacity = Array.from({ length: w - fadeStart }, (_, i) => {
        const t = i / (w - fadeStart - 1);
        return Math.round(255 * (1 - t * t * (3 - 2 * t)));
    });
    function advance(at) {
        if (!frame) return 'no-position';
        let zoom = targetZoom;
        if (transition) {
            const t = Math.max(0, Math.min(1, (at - transition.start) / reframeMs));
            const eased = t * t * (3 - 2 * t);
            zoom = transition.from + (targetZoom - transition.from) * eased;
            if (t === 1) transition = undefined;
        }
        frame.zoom = zoom;
        const [x, y] = world(frame.position, zoom);
        return [zoom, detail, Math.round(x / 3), Math.round(y / 3), bearing, source.revision(), markerStyle, night].join(':');
    }
    return {
        advance,
        animating: () => !!transition,
        update(speed, at, location, animate = false, style = 'arrow', dark = true) {
            markerStyle = style;
            night = dark;
            const zoom = camera.update(speed, at);
            if (!source) return zoom;
            const hasFix = location && Number.isFinite(location.latitude) && Math.abs(location.latitude) <= 90 &&
                Number.isFinite(location.longitude) && Math.abs(location.longitude) <= 180;
            if (Number.isFinite(speed) && speed >= 0) stationary = speed <= 0.5;
            holdingPosition = false;
            if (hasFix) {
                if (!position || position.latitude !== location.latitude || position.longitude !== location.longitude) {
                    if (position) previous = position;
                }
                position = { latitude: location.latitude, longitude: location.longitude, at };
                bearing = course.update(position, speed);
            } else if (position && at - position.at > gpsGraceMs) {
                holdingPosition = stationary && at - position.at <= parkedGpsGraceMs;
                if (!holdingPosition) {
                    position = previous = lastRoadIds = undefined;
                    course.reset();
                    bearing = detail = undefined;
                }
            }
            if (!position) {
                frame = transition = undefined;
                return 'no-position';
            }
            const orientation = mapOrientation(w, viewportHeight, bearing);
            const from = frame ? frame.zoom : zoom;
            if (!animate) transition = undefined;
            else if (zoom !== targetZoom && from !== zoom) transition = { from, start: at };
            targetZoom = zoom;
            // Keep one tile selection through each animation, covering the
            // widest of the two views. The normal sample loop loads it once.
            const coverageZoom = transition ? Math.min(transition.from, zoom) : zoom;
            detail = mapDetailLevel(transition ? transition.from : zoom, detail);
            const ids = tileWindow(position, previous, w, viewportHeight, coverageZoom, orientation, detail);
            if (hasFix || holdingPosition) source.update(ids, at);
            frame = { position, zoom: from, ids, orientation };
            return advance(at);
        },
        render(zoom) {
            commands.reset();
            rgba.set(background.d);
            if (!source) drawFreeMap(commands, area, samplePosition, zoom, sampleRoads, undefined, [], markerStyle, night);
            else if (frame) {
                if (source.terrain) drawTerrain(surface, area, frame.position, frame.zoom, frame.orientation, source.terrain(frame.ids));
                const drawn = drawFreeMap(commands, area, frame.position, frame.zoom, source.roads(frame.ids), frame.orientation, [
                    () => source.roads(frame.ids, true),
                    () => lastRoadIds ? source.roads(lastRoadIds, true) : []
                ], markerStyle, night);
                visibleRoads = drawn >= 0;
                if (drawn === 0 || drawn === 1) lastRoadIds = frame.ids;
            }
            play(commands.words(), surface);
            for (let y = 0; y < h; y++) {
                const start = (y * w + fadeStart) * 4 + 3;
                for (let x = 0; x < opacity.length; x++) {
                    const i = start + x * 4;
                    rgba[i] = Math.round(rgba[i] * opacity[x] / 255);
                }
            }
            if (viewportHeight < h) {
                for (let y = compositionBottom - 16; y < compositionBottom; y++) {
                    const t = (compositionBottom - 1 - y) / 15;
                    const fade = t * t * (3 - 2 * t);
                    for (let x = 0; x < w; x++) {
                        const alpha = (y * w + x) * 4 + 3;
                        rgba[alpha] = Math.round(rgba[alpha] * fade);
                    }
                }
            }
            return surface;
        },
        status() {
            if (!source) return;
            if (!frame) return 'no-position';
            const state = source.status();
            if (state === 'ready' && !visibleRoads) return 'unavailable';
            return holdingPosition ? 'last-position' : state;
        },
        suspend() { transition = undefined; if (source) source.suspend(); },
        close() { if (source) source.close(); }
    };
}

module.exports = { createMapPreview };
