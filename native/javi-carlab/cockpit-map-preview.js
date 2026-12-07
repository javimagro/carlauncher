'use strict';

const { Recorder, play } = require('./vendor/kit_record');
const { Canvas } = require('./vendor/kit_canvas');
const { geo, world, angleDelta, createPositionMotion } = require('./navigation-map');
const { createFreeMapCamera, createCourse, drawFreeMap, mapOrientation } = require('./cockpit-free-map');
const { tileWindow, mapDetailLevel } = require('./cockpit-nds-tiles');
const { drawTerrain } = require('./cockpit-map-terrain');
const { mapGround } = require('./cockpit-view');
const reframeMs = 450; // CarLauncher cockpit_route_reframe_ms at 788be1ca.
const rotationMs = 720;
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
    const camera = createFreeMapCamera(source ? 16.5 : undefined);
    const course = createCourse();
    const positionMotion = createPositionMotion();
    const commands = new Recorder(w, h);
    const surface = new Canvas(w, h);
    const background = new Canvas(w, h);
    background.clear(mapGround);
    const compositionBottom = h - 10;
    if (viewportHeight < h) background.d.fill(0, w * compositionBottom * 4);
    const area = { x: 0, y: 0, w, h: viewportHeight };
    const rgba = surface.d;
    let position, previous, frame, bearing, detail, visibleRoads, targetZoom, transition, rotation;
    let lastRoadIds, lastNetwork;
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
        if (rotation) {
            const t = Math.max(0, Math.min(1, (at - rotation.start) / rotationMs));
            const eased = t * t * (3 - 2 * t);
            frame.heading = rotation.from + rotation.turn * eased;
            frame.follow = rotation.follow + (1 - rotation.follow) * eased;
            frame.orientation = mapOrientation(w, viewportHeight, frame.heading, frame.follow);
            if (t === 1) rotation = undefined;
        }
        frame.position = positionMotion.advance(at) || frame.position;
        const [x, y] = world(frame.position, zoom);
        return [zoom, detail, Math.round(x * 2), Math.round(y * 2), Math.round(frame.heading * 4),
            Math.round(frame.follow * 100), source.revision(), markerStyle, night].join(':');
    }
    return {
        advance,
        animating: () => !!(transition || rotation) || positionMotion.moving(),
        update(speed, at, location, animate = false, style = 'arrow', dark = true, sampledAt = at) {
            markerStyle = style;
            night = dark;
            const zoom = camera.update(speed, at);
            if (!source) return zoom;
            const hasFix = location && Number.isFinite(sampledAt) && sampledAt <= at &&
                at - sampledAt <= gpsGraceMs && (!position || sampledAt >= position.at) &&
                Number.isFinite(location.latitude) && Math.abs(location.latitude) <= 90 &&
                Number.isFinite(location.longitude) && Math.abs(location.longitude) <= 180;
            if (Number.isFinite(speed) && speed >= 0) stationary = speed <= 0.5;
            holdingPosition = false;
            if (hasFix && (!position || sampledAt > position.at)) {
                if (position && (position.latitude !== location.latitude || position.longitude !== location.longitude)) previous = position;
                position = { latitude: location.latitude, longitude: location.longitude, at: sampledAt };
                positionMotion.accept(position, sampledAt, at, speed, animate);
                const nextBearing = course.update(position, speed);
                if (Number.isFinite(nextBearing)) bearing = nextBearing;
            } else if (position && at - position.at > gpsGraceMs) {
                holdingPosition = stationary && at - position.at <= parkedGpsGraceMs;
                if (!holdingPosition) {
                    position = previous = lastRoadIds = lastNetwork = undefined;
                    course.reset(); positionMotion.reset();
                    bearing = detail = undefined;
                }
            }
            if (!position) {
                frame = transition = rotation = undefined;
                return 'no-position';
            }
            let heading = frame ? frame.heading : bearing || 0;
            let follow = frame ? frame.follow : bearing === undefined ? 0 : 1;
            if (!animate) {
                rotation = undefined;
                heading = bearing || 0;
                follow = bearing === undefined ? 0 : 1;
            } else if (bearing !== undefined && (!rotation || rotation.to !== bearing)) {
                const turn = angleDelta(heading, bearing);
                if (Math.abs(turn) >= 1 || follow < 1) rotation = { from: heading, to: bearing, turn, follow, start: at };
                else rotation = undefined;
            }
            const orientation = mapOrientation(w, viewportHeight, heading, follow);
            const from = frame ? frame.zoom : zoom;
            if (!animate) transition = undefined;
            else if (zoom !== targetZoom && from !== zoom) transition = { from, start: at };
            targetZoom = zoom;
            // Keep one tile selection through each animation, covering the
            // widest of the two views. The normal sample loop loads it once.
            const coverageZoom = transition ? Math.min(transition.from, zoom) : zoom;
            detail = mapDetailLevel(zoom, detail);
            const ids = tileWindow(position, previous, w, viewportHeight, coverageZoom, orientation, detail);
            if (rotation) {
                const destination = mapOrientation(w, viewportHeight, bearing);
                const ahead = tileWindow(position, previous, w, viewportHeight, coverageZoom, destination, detail);
                for (const id of ahead) {
                    if (ids.length >= 64) break;
                    if (!ids.includes(id)) ids.push(id);
                }
            }
            if (hasFix || holdingPosition) source.update(ids, at);
            frame = { position, zoom: from, ids, orientation, heading, follow };
            return advance(at);
        },
        render(zoom) {
            commands.reset();
            rgba.set(background.d);
            if (!source) drawFreeMap(commands, area, samplePosition, zoom, sampleRoads, undefined, [], markerStyle, night);
            else if (frame) {
                if (source.terrain) drawTerrain(surface, area, frame.position, frame.zoom, frame.orientation, source.terrain(frame.ids));
                let network = source.roads(frame.ids);
                const drawn = drawFreeMap(commands, area, frame.position, frame.zoom, network, frame.orientation, [
                    () => { network = source.roads(frame.ids, true); return network; },
                    () => lastRoadIds ? source.roads(lastRoadIds, true) : [],
                    () => lastNetwork || []
                ], markerStyle, night);
                visibleRoads = drawn >= 0;
                // Cache one proven network across window replacements. The same
                // viewport and road bounds still clip it at the current position.
                if (drawn === 0 || drawn === 1) { lastRoadIds = frame.ids; lastNetwork = network; }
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
        suspend() { transition = rotation = undefined; if (source) source.suspend(); },
        close() { lastRoadIds = lastNetwork = undefined; if (source) source.close(); }
    };
}

module.exports = { createMapPreview };
