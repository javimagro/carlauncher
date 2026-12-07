'use strict';

const { map } = require('./drivehub-state');
const { world, geo, cameraProjection, streetPitch } = require('./navigation-map');
const { createMapLoader } = require('./cockpit-map-loader');
const { mapDetailLevel, tileWindow } = require('./cockpit-nds-tiles');
const { drawMapRoads } = require('./cockpit-free-map');
const { prepareMesh, prepareRelief, drawMapMeshes, drawMapRelief } = require('./navigation-map-mesh');
const { reliefKeys } = require('./navigation-nds-relief');
const { Recorder } = require('./vendor/kit_record');

const streetZoom = 17.2;
const minimumZoom = 10;
const buildingZoom = 16.25;
const area = { x: map.x + 2, y: map.y + 2, w: map.w - 4, h: map.h - 4 };
const palettes = {
    day: {
        land: '#BBCFB9', urban: '#E4E7EA', woodland: '#86BD80', park: '#9AD28B', water: '#479DC9', distance: [233, 239, 244, 58],
        buildings: { roof: [223, 228, 233], wall: [161, 174, 186], contrast: 24 },
        relief: { shade: [50, 64, 77], light: [255, 254, 240] },
        roads: {
            service: { color: '#A1ADB4', width: 1.6, minZoom: 0 },
            road: { color: '#F5F6F6', edge: '#9BA8AF', width: 1.8, minZoom: 14.5 },
            local: { color: '#FCFDFD', edge: '#8797A1', width: 2.2, minZoom: 0 },
            linked: { color: '#F0F2F4', edge: '#748795', width: 2.9, minZoom: 0 },
            collector: { color: '#FAFBFB', edge: '#718391', width: 3.5, minZoom: 0 },
            arterial: { color: '#FAE9C0', edge: '#8E7957', width: 5.0, minZoom: 0 },
            highway: { color: '#F4D597', edge: '#8B6C40', width: 6.8, minZoom: 0 }
        }
    },
    night: {
        land: '#233B31', urban: '#3B4756', woodland: '#326646', park: '#3D8056', water: '#216792', distance: [42, 63, 86, 62],
        buildings: { roof: [83, 103, 120], wall: [50, 67, 82], contrast: 18 },
        relief: { shade: [9, 20, 32], light: [104, 123, 140] },
        roads: {
            service: { color: '#798995', width: 1.6, minZoom: 0 },
            road: { color: '#8999A6', edge: '#283745', width: 1.8, minZoom: 14.5 },
            local: { color: '#B3C0CA', edge: '#293949', width: 2.1, minZoom: 0 },
            linked: { color: '#BAC8D1', edge: '#293B4B', width: 2.8, minZoom: 0 },
            collector: { color: '#C3CFD8', edge: '#304554', width: 3.4, minZoom: 0 },
            arterial: { color: '#DECDAA', edge: '#62523B', width: 4.8, minZoom: 0 },
            highway: { color: '#EBC989', edge: '#695335', width: 6.5, minZoom: 0 }
        }
    }
};

function drawMapTerrain(cv, projection, tiles, colors) {
    const kinds = ['land', 'urban', 'woodland', 'park', 'water'];
    let visible = false;
    function paint(points, color) {
        if (points.length < 3) return;
        const left = area.x, right = left + area.w, top = area.y, bottom = top + area.h;
        if (points.every(p => p[0] < left) || points.every(p => p[0] > right) ||
            points.every(p => p[1] < top) || points.every(p => p[1] > bottom)) return;
        cv.triangleStrip(points, color);
        visible = true;
    }
    function strip(points, color) {
        if (points.length < 3) return;
        const ground = points.map(projection.ground);
        if (ground.every(p => p[1] <= projection.near)) paint(ground.map(projection.display), color);
        else if (ground.some(p => p[1] <= projection.near)) {
            for (let i = 2; i < ground.length; i++) {
                paint(projection.clipTriangle([ground[i - 2], ground[i - 1], ground[i]]), color);
            }
        }
    }
    for (const tile of tiles) {
        strip(tile.corners, colors.water);
        for (const kind of kinds) {
            for (const mesh of tile.terrain) {
                if (kind === mesh.kind) strip(mesh.points, colors[kind]);
            }
        }
    }
    return visible;
}

function coverage(projection) {
    const right = area.x + area.w, bottom = area.y + area.h;
    const corners = [[area.x, area.y], [right, area.y], [area.x, bottom], [right, bottom]].map(projection.toWorld);
    const xs = corners.map(p => p[0]), ys = corners.map(p => p[1]);
    return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}

function roadBounds(projection, box) {
    const { scale } = projection, half = (box.right - box.left) / (2 * scale);
    const cx = (box.left + box.right) / (2 * scale), top = box.top / scale, bottom = box.bottom / scale;
    return bounds => {
        if (!bounds) return true;
        const [west, north, east, south] = bounds;
        if (south < top || north > bottom) return false;
        const width = east - west;
        if (width > 128) return true;
        const left = (west - cx + 384) % 256 - 128;
        return left <= half && left + width >= -half;
    };
}

function createBmwMap(invalidate, start) {
    const source = createMapLoader({ start, onChange: invalidate });
    let recording;
    let rawModels, buildings, rawRelief, relief;
    let camera, projection, window, level, windowKey, tileKey, tiles, renderKey, nextReadAt = 0, active = false;
    let ready = false;
    function signature(c) {
        const [x, y] = world(c, c.zoom);
        const box = c.viewport || map;
        return [c.zoom, Math.round(x * 2), Math.round(y * 2), box.x, box.y, box.w, box.h, c.perspective, c.pitch, c.bearing, c.streetView].join(',');
    }
    function suspend() {
        if (!active) return;
        source.close();
        active = ready = false;
        windowKey = tileKey = renderKey = tiles = window = projection = undefined;
        nextReadAt = 0;
        recording = undefined;
        rawModels = buildings = rawRelief = relief = undefined;
    }
    return {
        update(next, visible, now = Date.now(), widestZoom) {
            camera = visible && next;
            if (!camera || camera.zoom < minimumZoom) { suspend(); return; }
            active = true;
            const key = signature(camera);
            if (key !== windowKey) {
                projection = cameraProjection(camera);
                window = coverage(projection);
                windowKey = key;
            }
            if (now >= nextReadAt) {
                const zoom = widestZoom === undefined ? camera.zoom : widestZoom;
                const survey = zoom === camera.zoom ? camera : Object.assign({}, camera, { zoom });
                const nextTileKey = signature(survey);
                if (tileKey !== nextTileKey) {
                    const { left, right, top, bottom } = survey === camera ? window : coverage(cameraProjection(survey));
                    const centre = geo((left + right) / 2, (top + bottom) / 2, zoom);
                    level = mapDetailLevel(zoom, level);
                    tiles = tileWindow(centre, null, right - left, bottom - top, zoom, undefined, level);
                    tileKey = nextTileKey;
                }
                nextReadAt = now + 250;
                const detailed = ready && camera.perspective;
                source.update(tiles, now, { landCover: true,
                    models: detailed && camera.zoom >= buildingZoom, relief: detailed ? reliefKeys(tiles, zoom) : undefined });
            }
        },
        draw(cv, night) {
            if (!active) return;
            const key = windowKey + ':' + source.revision() + ':' + night;
            if (key !== renderKey) {
                const colors = palettes[night ? 'night' : 'day'], zoom = camera.zoom;
                if (recording) recording.reset(); else recording = new Recorder(map.x + map.w, map.y + map.h);
                recording.clip(area.x, area.y, area.w, area.h);
                recording.fillRect(area.x, area.y, area.w, area.h, colors.land);
                const terrain = drawMapTerrain(recording, projection, source.terrain(tiles), colors);
                if (camera.perspective) {
                    const ground = source.relief();
                    if (ground !== rawRelief) {
                        relief = prepareRelief(ground);
                        rawRelief = ground;
                    }
                    drawMapRelief(recording, area, projection, relief, colors.relief);
                }
                const roadProjection = Object.assign({ overlaps: roadBounds(projection, window) }, projection);
                const roads = drawMapRoads(recording, area, zoom, roadProjection, source.roads(tiles), colors.roads) ||
                    drawMapRoads(recording, area, zoom, roadProjection, source.roads(tiles, true), colors.roads);
                ready = terrain || roads;
                if (ready && camera.perspective && zoom >= buildingZoom) {
                    const models = source.models();
                    if (models !== rawModels) {
                        buildings = models.map(({ points, indices }) => prepareMesh(points, indices));
                        rawModels = models;
                    }
                    drawMapMeshes(recording, area, projection, buildings, 0, colors.buildings);
                }
                if (ready && camera.perspective) {
                    // The far ground gets a soft atmospheric tint. The route,
                    // vehicle and controls are drawn afterwards at full contrast.
                    const tint = colors.distance.slice();
                    if (camera.pitch !== undefined) tint[3] = Math.round(tint[3] * camera.pitch / (camera.streetView ? streetPitch : 66));
                    recording.fillUnder([[area.x, area.y], [area.x + area.w, area.y]], area.y + area.h * 0.72, tint, area.y);
                }
                recording.noclip();
                renderKey = key;
            }
            if (ready) cv.append(recording);
        },
        status() {
            const loading = active && !ready && source.loading();
            const issue = ready ? undefined : !camera ? 'Esperando posición GPS del coche' :
                camera.zoom < minimumZoom ? 'Acerca el mapa para ver la cartografía BMW' :
                    loading ? 'Cargando mapa BMW…' : 'Mapa BMW no disponible en esta zona';
            return { source: 'bmw-local', ready, loading, issue };
        },
        close: suspend
    };
}

module.exports = { createBmwMap, streetZoom, minimumZoom };
