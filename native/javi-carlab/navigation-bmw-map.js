'use strict';

const { map } = require('./drivehub-state');
const { world, geo, cameraProjection, angleDelta, streetPitch } = require('./navigation-map');
const { createMapLoader } = require('./cockpit-map-loader');
const { mapDetailLevel, tileWindow, tileOrigin, tileId, tileParents, tileCorners, buildingTerrainKinds } = require('./cockpit-nds-tiles');
const { drawMapRoads, drawMapDashedLines, drawMapWatercourses } = require('./navigation-map-roads');
const { terrainOrder, vegetationFade, roadStyles, railwayStyle, ferryStyle, watercourseStyle, roadDirectionStyle, canalStyle, placeLabels,
    surfaceLabels, streetLabels, labelZoomBand, poiMapZoom,
    withOpacity, day, night: dark } = require('./map-style');
const { createVegetation } = require('./navigation-map-vegetation');
const { drawMapMeshes, drawMapRelief } = require('./navigation-map-mesh');
const { unpackModelMeshes } = require('./navigation-model-packet');
const { maxCells } = require('./navigation-nds-pois');
const { reliefKeys } = require('./navigation-nds-relief');
const { matchSurfaceNames } = require('./navigation-surface-labels');
const { Recorder, pack } = require('./vendor/kit_record');

const streetZoom = 18.2;
const minimumZoom = 10;
const minimumOverviewZoom = 7;
const regionalZoom = 11.4;
const regionalZoomMargin = .18;
const maximumZoom = 19.2;
const buildingZoom = 16.25;
const buildingFadeSpan = .55;
const footprintMinArea = 9, footprintFullArea = 36;
const modelFadeMs = 240;
const streetNameReadZoom = streetLabels.highway.min - labelZoomBand;
const roadNumberReadZoom = streetLabels.highway.shieldMin - labelZoomBand;
const labelJunctionZoom = 15.5;
const surfaceNameZoom = Math.min(...Object.keys(surfaceLabels).map(kind => surfaceLabels[kind].min)) - labelZoomBand;
const area = { x: map.x + 2, y: map.y + 2, w: map.w - 4, h: map.h - 4 };
const terrainMargin = 24;
const terrainInOrder = new WeakMap();

function smoothFade(progress) {
    const t = Math.max(0, Math.min(1, progress));
    return t * t * (3 - 2 * t);
}

function visibleTileKeys(keys, projection) {
    const left = area.x - terrainMargin, right = area.x + area.w + terrainMargin;
    const top = area.y - terrainMargin, bottom = area.y + area.h + terrainMargin;
    const cx = area.x + area.w / 2, cy = area.y + area.h * .65;
    const ranked = [];
    for (const key of keys) {
        const ground = tileCorners(key).map(projection.ground);
        const points = ground.every(point => point[1] <= projection.near) ? ground.map(projection.display) :
            projection.clipTriangle(ground.slice(0, 3)).concat(projection.clipTriangle(ground.slice(1)));
        if (points.length < 3) continue;
        const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
        const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
        if (minX > right || maxX < left || minY > bottom || maxY < top) continue;
        const dx = Math.max(minX - cx, cx - maxX, 0), dy = Math.max(minY - cy, cy - maxY, 0);
        ranked.push({ key, distance: dx * dx + dy * dy });
    }
    return ranked.sort((a, b) => a.distance - b.distance || a.key - b.key).map(item => item.key);
}

function orderedTerrain(terrain) {
    let ordered = terrainInOrder.get(terrain);
    if (!ordered) {
        const groups = new Map();
        for (const mesh of terrain) {
            if (!groups.has(mesh.kind)) groups.set(mesh.kind, []);
            groups.get(mesh.kind).push(mesh);
        }
        ordered = {
            ground: [].concat(...terrainOrder.map(kind => groups.get(kind) || [])),
            footprints: buildingTerrainKinds.map(kind => groups.get(kind) || [])
        };
        terrainInOrder.set(terrain, ordered);
    }
    return ordered;
}

function footprintInk(points, color, minimum, full) {
    let twiceArea = 0;
    for (let i = 2; i < points.length; i++) {
        const a = points[i - 2], b = points[i - 1], c = points[i];
        twiceArea += Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]));
        if (twiceArea >= 2 * full) return color;
    }
    const opacity = smoothFade((twiceArea / 2 - minimum) / (full - minimum));
    return (color & 0xffffff00) | Math.round((color & 255) * opacity);
}

function drawMapTerrain(cv, projection, tiles, vegetation, colors, zoom, perspective, scratch) {
    let visible = false;
    const { groundWorld, near } = projection;
    const left = area.x, right = area.x + area.w, top = area.y, bottom = area.y + area.h;
    const vegetationColors = new Map();
    function screenCode(point) {
        return (point[0] < left ? 1 : point[0] > right ? 2 : 0) |
            (point[1] < top ? 4 : point[1] > bottom ? 8 : 0);
    }
    function paint(points, color, footprint) {
        if (points.length < 3) return;
        if (points.every(p => p[0] < left) || points.every(p => p[0] > right) ||
            points.every(p => p[1] < top) || points.every(p => p[1] > bottom)) return;
        cv.triangleStrip(points, color, area);
        if (!footprint) visible = true;
    }
    function clipStrip(points, firstHidden, color, footprint) {
        const { ground, vertices, clipGround, screen } = scratch;
        const behindX = ground[0], behindY = ground[1];
        const triangle = [null, null, null];
        screen.length = 0;
        function flush() {
            if (!screen.length) return;
            cv.triangleStrip(screen, color, area);
            if (!footprint) visible = true;
            screen.length = 0;
        }
        function append(index) {
            const a = vertices[index - 2], b = vertices[index - 1], c = vertices[index];
            if (screenCode(a) & screenCode(b) & screenCode(c)) { flush(); return; }
            if (!screen.length) screen.push(a, b);
            screen.push(c);
        }
        for (let i = 2; i < firstHidden; i++) append(i);
        let a = clipGround[0], b = clipGround[1], c = clipGround[2], outside = 0;
        const start = Math.max(0, firstHidden - 2);
        for (let i = start; i < points.length; i++) {
            const point = vertices[i] || (vertices[i] = [0, 0]);
            if (i === firstHidden) {
                c[0] = behindX;
                c[1] = behindY;
            } else {
                const world = points[i].mercator;
                // Only the two vertices before the boundary need their ground
                // coordinates recovered. Their screen coordinates are intact.
                groundWorld(world[0], world[1], c, i > firstHidden ? point : undefined);
            }
            outside = (outside << 1 | (c[1] > near ? 1 : 0)) & 7;
            if (i >= start + 2) {
                if (!outside) append(i);
                else {
                    // A clipped or hidden face breaks the original strip.
                    flush();
                    if (outside !== 7) {
                        triangle[0] = a; triangle[1] = b; triangle[2] = c;
                        paint(projection.clipTriangle(triangle), color, footprint);
                    }
                }
            }
            const next = a;
            a = b; b = c; c = next;
        }
        flush();
    }
    function strip(points, color, footprint) {
        if (points.length < 3) return;
        const { ground, vertices, screen } = scratch;
        let outside = 15;
        for (let i = 0; i < points.length; i++) {
            const world = points[i].mercator;
            const point = vertices[i] || (vertices[i] = [0, 0]);
            groundWorld(world[0], world[1], ground, point);
            if (!(ground[1] <= near)) return clipStrip(points, i, color, footprint);
            outside &= (point[0] < left ? 1 : point[0] > right ? 2 : 0) |
                (point[1] < top ? 4 : point[1] > bottom ? 8 : 0);
            screen[i] = point;
        }
        if (outside) return;
        screen.length = points.length;
        cv.triangleStrip(screen, color, area);
        if (!footprint) visible = true;
    }
    const layers = tiles.map(tile => orderedTerrain(tile.terrain));
    const coverage = tiles.some(tile => tile.coverFallback) && new Map(tiles.map(tile => [tile.id, tile]));
    for (let i = 0; i < tiles.length; i++) {
        const tile = tiles[i];
        const fallback = tile.coverFallback;
        const parent = fallback && tile.verifiedTerrainKinds.has('land') && tileParents(tile.id).slice(1).map(id => coverage.get(id))
            .find(ancestor => ancestor && (ancestor.corners.length || ancestor.verifiedTerrainKinds && ancestor.verifiedTerrainKinds.has('sea')));
        const preserveCover = parent && parent.id === fallback[0] && parent.verifiedTerrainKinds && parent.verifiedTerrainKinds.has('land') &&
            fallback.slice(1).some(kind => parent.verifiedTerrainKinds.has(kind));
        // The worker has verified two full inland masks. Keep the wider
        // cover until the matching class from this tile is available.
        // A regional member can contain only its own part of the land mask.
        // The large overview paints water from the actual BMW mesh.
        if (tile.level > 7 && zoom >= minimumZoom && !preserveCover) strip(tile.corners, colors.sea);
        for (const mesh of layers[i].ground) {
            if (preserveCover && mesh.kind === 'land') continue;
            if (!projection.overlaps(mesh.bounds)) continue;
            let color = colors[mesh.kind];
            const fade = vegetationFade[mesh.kind];
            const surface = fade && vegetation.get(mesh);
            if (surface) {
                if (!vegetationColors.has(surface)) {
                    const [minimum, full] = fade;
                    const area = surface.area * projection.areaScale(surface.centre);
                    const progress = Math.max(0, Math.min(1, (area - minimum) / (full - minimum)));
                    const opacity = progress * progress * (3 - 2 * progress);
                    vegetationColors.set(surface, Math.round(255 * opacity) ? withOpacity(color, opacity) : null);
                }
                color = vegetationColors.get(surface);
            }
            if (color) strip(mesh.points, color);
        }
    }
    if (zoom <= buildingZoom) return visible;
    const screen = [], ground = [0, 0], opacity = Math.min(1, (zoom - buildingZoom) / buildingFadeSpan);
    const reduction = perspective ? smoothFade((streetZoom - zoom) / .5) : 0;
    const minimum = footprintMinArea * reduction, full = footprintFullArea * reduction;
    // The projected coordinates can only be reused within this camera frame.
    const frame = {};
    const behind = 16;
    for (let layer = 0; layer < buildingTerrainKinds.length; layer++) {
        const color = pack(withOpacity(colors[buildingTerrainKinds[layer]], opacity));
        for (const tile of layers) for (const mesh of tile.footprints[layer]) {
            if (!projection.overlaps(mesh.bounds)) continue;
            const points = mesh.points;
            let outside = 15, i = 0;
            for (; i < points.length; i++) {
                const vertex = points[i];
                if (vertex.frame !== frame) {
                    vertex.frame = frame;
                    const point = vertex.projected;
                    groundWorld(vertex.mercator[0], vertex.mercator[1], ground, point);
                    if (ground[1] > near) vertex.outside = behind;
                    else {
                        const x = point[0], y = point[1];
                        vertex.outside = (x < left ? 1 : x > right ? 2 : 0) | (y < top ? 4 : y > bottom ? 8 : 0);
                    }
                }
                if (vertex.outside === behind) break;
                screen[i] = vertex.projected;
                outside &= vertex.outside;
            }
            if (i !== points.length) strip(points, color, true);
            else if (!outside) {
                screen.length = points.length;
                // Tiny distant strips add noise in the tilted view. Keep the
                // original silhouette and fade its fill as the whole strip shrinks.
                const ink = reduction ? footprintInk(screen, color, minimum, full) : color;
                if (ink & 255) cv.triangleStrip(screen, ink, area);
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

function boundsIntersection(projection, box) {
    const { scale } = projection, half = (box.right - box.left) / (2 * scale);
    const cx = (box.left + box.right) / (2 * scale), top = box.top / scale, bottom = box.bottom / scale;
    return bounds => {
        if (!bounds) return true;
        const west = bounds[0], north = bounds[1], east = bounds[2], south = bounds[3];
        if (south < top || north > bottom) return false;
        const width = east - west;
        if (width > 128) return true;
        const left = (west - cx + 384) % 256 - 128;
        return left <= half && left + width >= -half;
    };
}

function newModelView(previous, camera) {
    if (!previous || previous.perspective !== camera.perspective || previous.streetView !== camera.streetView ||
        Math.abs(angleDelta(previous.bearing || 0, camera.bearing || 0)) >= 15 ||
        Math.abs((previous.pitch || 0) - (camera.pitch || 0)) >= 8 ||
        Math.abs(previous.zoom - camera.zoom) >= .4) return true;
    const a = previous.viewport || map, b = camera.viewport || map;
    if (Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.w - b.w), Math.abs(a.h - b.h)) >= 48) return true;
    const [x, y] = world(camera, 0), [previousX, previousY] = world(previous, 0);
    const dx = (x - previousX + 384) % 256 - 128;
    return Math.hypot(dx, y - previousY) * Math.pow(2, camera.zoom) >= 96;
}

function createModelPresentation() {
    let current = [], replacement, firstModelSince;
    const half = modelFadeMs / 2;
    function select(models, visible, now) {
        if (!visible) {
            current = models;
            replacement = firstModelSince = undefined;
        } else {
            if (replacement && now >= replacement.end) {
                current = replacement.next;
                replacement = undefined;
            }
            if (!replacement && current !== models) {
                if (!current.length) {
                    if (models.length) firstModelSince = now;
                    current = models;
                } else {
                    const outgoing = new Set(current.filter(mesh => !models.includes(mesh)));
                    const incoming = new Set(models.filter(mesh => !current.includes(mesh)));
                    if (outgoing.size || incoming.size) {
                        const swap = now + (outgoing.size ? half : 0);
                        replacement = { next: models, outgoing, incoming, swap, end: swap + (incoming.size ? half : 0) };
                    } else current = models;
                }
            }
        }
        if (firstModelSince !== undefined && now - firstModelSince >= modelFadeMs) firstModelSince = undefined;
        const opacity = firstModelSince === undefined ? 1 : smoothFade((now - firstModelSince) / modelFadeMs);
        if (!replacement) return { meshes: current, opacity };
        const leaving = now < replacement.swap;
        return { meshes: leaving ? current : replacement.next, opacity,
            fading: leaving ? replacement.outgoing : replacement.incoming,
            changedOpacity: smoothFade((leaving ? replacement.swap - now : now - replacement.swap) / half) };
    }
    return { select, moving: onScreen => !!replacement || onScreen && firstModelSince !== undefined };
}

function createBmwMap(invalidate, start) {
    const source = createMapLoader({ start, onChange: invalidate });
    const terrainScratch = { ground: [0, 0], vertices: [], screen: [], clipGround: [[0, 0], [0, 0], [0, 0]] };
    let vegetation = createVegetation();
    let groundRecording, roadRecording, buildingRecording, tunnelRecording, hasVolumes;
    let groundReady, groundRenderKey, roadRenderKey, roadFrame, ferryPixels;
    let rawModels, acceptedModels, recordedBuildings, recordedFade, referenceModelCamera, setModelAlpha, setReplacementAlpha;
    let buildings = [], modelView = 0, presentation = createModelPresentation();
    let rawNames, namesTerrain, surfaceNames, labelTiles, labelCoverage;
    let camera, projection, window, level, windowKey, tileKey, tiles, viewPriority, priorityKey, nextReadAt = 0, active = false;
    let surveyedBounds;
    let ready = false, hasDrawnMap = false, regional = false;
    function signature(c) {
        const [x, y] = world(c, c.zoom);
        const box = c.viewport || map;
        return [c.zoom, Math.round(x * 2), Math.round(y * 2), box.x, box.y, box.w, box.h, c.perspective, c.pitch, c.bearing, c.streetView].join(',');
    }
    function close() {
        source.close();
        terrainScratch.vertices.length = terrainScratch.screen.length = 0;
        vegetation = createVegetation();
        active = ready = hasDrawnMap = regional = false;
        windowKey = tileKey = tiles = viewPriority = priorityKey = window = projection = undefined;
        surveyedBounds = undefined;
        nextReadAt = 0;
        groundRecording = roadRecording = groundReady = groundRenderKey = roadRenderKey = roadFrame = ferryPixels = undefined;
        buildingRecording = tunnelRecording = hasVolumes = undefined;
        rawModels = acceptedModels = recordedBuildings = recordedFade = referenceModelCamera = setModelAlpha = setReplacementAlpha = undefined;
        buildings = [];
        presentation = createModelPresentation();
        rawNames = namesTerrain = surfaceNames = labelTiles = labelCoverage = undefined;
    }
    function prepare(next, now, widestZoom, showPois) {
        camera = next;
        const key = signature(camera);
        if (key !== windowKey) {
            projection = cameraProjection(camera);
            window = coverage(projection);
            windowKey = key;
        }
        // Coalesce nearby pans, but submit a distant recenter to the worker in this frame.
        if (now < nextReadAt && (key === tileKey || boundsIntersection(projection, window)(surveyedBounds))) return;
        const zoom = widestZoom === undefined ? camera.zoom : widestZoom;
        const survey = zoom === camera.zoom ? camera : Object.assign({}, camera, { zoom });
        const nextTileKey = signature(survey);
        if (tileKey !== nextTileKey) {
            const { left, right, top, bottom } = survey === camera ? window : coverage(cameraProjection(survey));
            const scale = Math.pow(2, zoom);
            surveyedBounds = [left / scale, top / scale, right / scale, bottom / scale];
            const centre = geo((left + right) / 2, (top + bottom) / 2, zoom);
            level = mapDetailLevel(zoom, level);
            const w = right - left, h = bottom - top;
            regional = zoom < regionalZoom + (regional ? regionalZoomMargin : -regionalZoomMargin);
            const overview = zoom < minimumZoom;
            const detailed = tileWindow(centre, null, w, h, zoom, undefined, overview ? 9 : level);
            // Reserve the entire regional window before prefetching the detail.
            const nextTiles = regional ?
                tileWindow(centre, null, w, h, zoom, undefined, overview ? 7 : 9).concat(detailed).slice(0, 64) : detailed;
            // The loader caches geographic selections by the identity of this ordered list.
            if (!tiles || nextTiles.length !== tiles.length || nextTiles.some((id, i) => tiles[i] !== id)) {
                const membership = nextTiles.slice().sort((a, b) => a - b).join(',');
                // Labels keep a stable order while the reader reprioritizes the same coverage.
                if (membership !== labelCoverage) {
                    labelTiles = nextTiles;
                    labelCoverage = membership;
                }
                tiles = nextTiles;
            }
            tileKey = nextTileKey;
        }
        const nextPriority = windowKey + '|' + tileKey;
        if (nextPriority !== priorityKey) {
            viewPriority = visibleTileKeys(tiles, projection);
            priorityKey = nextPriority;
        }
        nextReadAt = now + 250;
        const detailed = active && hasDrawnMap;
        const modelThreshold = referenceModelCamera ? buildingZoom - buildingFadeSpan / 2 : buildingZoom;
        const models = detailed && camera.zoom >= modelThreshold;
        const modelCamera = models ? Object.assign({}, camera) : undefined;
        if (!modelCamera) referenceModelCamera = undefined;
        else if (newModelView(referenceModelCamera, modelCamera)) {
            referenceModelCamera = modelCamera;
            modelView++;
        }
        const roadNameCentre = detailed && camera.zoom >= roadNumberReadZoom ?
            [camera.latitude, camera.longitude].map(value => Math.round(value * 500) * 2000) : undefined;
        const poiKeys = showPois && detailed && camera.zoom >= poiMapZoom ? tiles.reduce((ids, key) => {
            const cell = tileOrigin(key);
            if (cell.level < 13 || ids.length >= maxCells) return ids;
            const parent = cell.level === 13 ? key : tileId(13, Math.floor(cell.x / 4), Math.floor(cell.y / 4));
            if (!ids.includes(parent)) ids.push(parent);
            return ids;
        }, []) : undefined;
        const box = camera.viewport || map;
        const poiFocus = poiKeys && poiKeys.length ?
            geo(...projection.toWorld([box.x + box.w / 2, box.y + box.h / 2]), camera.zoom) : undefined;
        const poiCentre = poiFocus && [poiFocus.latitude, poiFocus.longitude].map(value => Math.round(value * 1e6));
        source.update(tiles, now, { landCover: true, viewRoads: true, names: detailed, progressiveTerrain: active,
            viewPriority, viewZoom: camera.zoom,
            regionalPlaces: detailed && camera.zoom < placeLabels.municipality.min - labelZoomBand,
            roadNameCentre, poiKeys, poiCentre, roadNumbersOnly: !!roadNameCentre && camera.zoom < streetNameReadZoom,
            models, modelCamera, modelView: models ? modelView : undefined,
            relief: detailed && camera.perspective ? reliefKeys(tiles, zoom) : undefined });
    }
    function hasVisibleMap() {
        return ready && (!source.previewOnly() || roadFrame && roadFrame.visible);
    }
    function recordModels(recording, palette, roofOnly, modelFrame) {
        const setAlpha = recording.animatableAlpha();
        const change = modelFrame.fading && { meshes: modelFrame.fading };
        if (drawMapMeshes(recording, area, projection, modelFrame.meshes, 0, palette, roofOnly, change)) setModelAlpha = setAlpha;
        setReplacementAlpha = change && change.setOpacity;
        recording.alpha(1);
    }
    return {
        update(next, visible, now = Date.now(), widestZoom, showPois = true) {
            const shown = !!(visible && next && next.zoom >= minimumOverviewZoom);
            if (active && !shown) {
                source.hideView();
                presentation.select(buildings, false, now);
            }
            active = shown;
            if (active) prepare(next, now, widestZoom, showPois);
            else camera = visible ? next : undefined;
        },
        prefetch(next, now) {
            if (!active && next.zoom >= minimumOverviewZoom) prepare(next, now);
        },
        animating() {
            return active && hasVisibleMap() && presentation.moving(!!setModelAlpha);
        },
        draw(cv, night, now = Date.now(), reduction = 0) {
            if (!active) return;
            const zoom = camera.zoom;
            if (zoom >= buildingZoom) {
                const models = source.models();
                if (models !== rawModels) {
                    const prepared = unpackModelMeshes(models, acceptedModels, buildings);
                    if (prepared) {
                        acceptedModels = models;
                        if (buildings.length !== prepared.length || prepared.some((mesh, i) => mesh !== buildings[i]))
                            buildings = prepared;
                    }
                    rawModels = models;
                }
            }
            const modelFrame = presentation.select(buildings, zoom > buildingZoom, now);
            if (!modelFrame.fading && recordedFade && modelFrame.meshes === recordedBuildings) {
                if (setReplacementAlpha) setReplacementAlpha(1);
                recordedFade = setReplacementAlpha = undefined;
            }
            const projectionKey = windowKey + ':' + night;
            const viewKey = projectionKey + ':' + labelCoverage;
            const groundKey = viewKey + ':' + source.baseRevision();
            const roadKey = viewKey + ':' + source.revision();
            // Routing adds or removes road strokes without changing the BMD background.
            const groundChanged = groundKey !== groundRenderKey || modelFrame.meshes !== recordedBuildings || modelFrame.fading !== recordedFade;
            if (groundChanged || roadKey !== roadRenderKey || !roadFrame || reduction !== roadFrame.reduction) {
                const colors = night ? dark : day, showModels = modelFrame.meshes.length && zoom > buildingZoom;
                const boundedProjection = Object.assign({ overlaps: boundsIntersection(projection, window) }, projection);
                if (groundChanged) {
                    setModelAlpha = setReplacementAlpha = undefined;
                    hasVolumes = false;
                    if (groundRecording) groundRecording.reset();
                    else groundRecording = new Recorder(map.x + map.w, map.y + map.h);
                    groundRecording.clip(area.x, area.y, area.w, area.h);
                    const groundTiles = source.terrain(tiles);
                    const overview = zoom < minimumZoom || groundTiles.length && groundTiles.every(tile => tile.level === 7);
                    groundRecording.fillRect(area.x, area.y, area.w, area.h,
                        overview ? colors.overviewBackground : colors.terrain.land);
                    const terrain = drawMapTerrain(groundRecording, boundedProjection, groundTiles, vegetation(groundTiles),
                        colors.terrain, zoom, camera.perspective, terrainScratch);
                    if (camera.perspective) drawMapRelief(groundRecording, area, projection, source.relief(), colors.relief);
                    if (showModels && !camera.perspective) recordModels(groundRecording, colors.buildings, true, modelFrame);
                    const streamStyle = watercourseStyle(zoom, colors);
                    const watercourses = streamStyle && drawMapWatercourses(groundRecording, area, boundedProjection,
                        source.watercourses(tiles), streamStyle);
                    const channels = canalStyle(zoom, colors);
                    const canals = channels && drawMapWatercourses(groundRecording, area, boundedProjection,
                        source.canals(tiles), channels, 'canalLine');
                    if (showModels && camera.perspective) {
                        if (buildingRecording) buildingRecording.reset();
                        else buildingRecording = new Recorder(groundRecording.w, groundRecording.h);
                        recordModels(buildingRecording, colors.buildings, false, modelFrame);
                        hasVolumes = !!setModelAlpha;
                    }
                    const tracks = railwayStyle(zoom, colors);
                    const railways = tracks && drawMapDashedLines(hasVolumes ? buildingRecording : groundRecording,
                        area, boundedProjection, source.railways(tiles), tracks);
                    ferryPixels = undefined;
                    drawMapDashedLines(groundRecording, area, boundedProjection, source.ferries(tiles), ferryStyle(zoom, colors),
                        (x0, y0, x1, y1, width) => {
                            if (!ferryPixels) ferryPixels = { segments: [], segmentPadding: [] };
                            ferryPixels.segments.push([[x0, y0], [x1, y1]]);
                            ferryPixels.segmentPadding.push(width / 2);
                        });
                    groundReady = terrain || !!ferryPixels || !!railways || !!watercourses || !!canals;
                    groundRenderKey = groundKey;
                }
                const roads = source.roads(tiles), crossings = source.crossings();
                const sameRoadFrame = roadFrame && roadFrame.projectionKey === projectionKey && roadFrame.reduction === reduction &&
                    roadFrame.roads === roads && roadFrame.crossings === crossings && roadFrame.hasVolumes === hasVolumes &&
                    (roadFrame.visible || roadFrame.groundReady === groundReady) &&
                    (!roadFrame.ancestors || roadFrame.ancestors === source.roads(tiles, true));
                if (!sameRoadFrame) {
                    if (roadRecording) roadRecording.reset();
                    else roadRecording = new Recorder(map.x + map.w, map.y + map.h);
                    if (hasVolumes) {
                        if (tunnelRecording) tunnelRecording.reset();
                        else tunnelRecording = new Recorder(roadRecording.w, roadRecording.h, { initialWords: 1024 });
                    }
                    const styles = roadStyles(zoom, colors, reduction), directionInk = roadDirectionStyle(zoom, colors);
                    const underground = hasVolumes ? tunnelRecording : roadRecording;
                    let ancestors, visible = drawMapRoads(roadRecording, area, boundedProjection, roads, styles, crossings, directionInk, underground);
                    if (!visible) {
                        ancestors = source.roads(tiles, true);
                        visible = drawMapRoads(roadRecording, area, boundedProjection, ancestors, styles, crossings, directionInk, underground);
                    }
                    if ((groundReady || visible) && camera.perspective) {
                        // The far ground gets a soft atmospheric tint. The route,
                        // vehicle and controls are drawn afterwards at full contrast.
                        const tint = colors.distance.slice();
                        if (camera.pitch !== undefined) tint[3] = Math.round(tint[3] * camera.pitch / (camera.streetView ? streetPitch : 66));
                        roadRecording.fillUnder([[area.x, area.y], [area.x + area.w, area.y]], area.y + area.h * 0.72, tint, area.y);
                    }
                    roadRecording.noclip();
                    roadFrame = { projectionKey, reduction, roads, crossings, hasVolumes, ancestors, visible, groundReady };
                }
                ready = groundReady || roadFrame.visible;
                roadRenderKey = roadKey;
                recordedBuildings = modelFrame.meshes;
                recordedFade = modelFrame.fading;
            }
            if (hasVisibleMap()) {
                if (setModelAlpha) setModelAlpha(smoothFade((zoom - buildingZoom) / buildingFadeSpan) *
                    modelFrame.opacity);
                if (setReplacementAlpha) setReplacementAlpha(modelFrame.changedOpacity);
                hasDrawnMap = true;
                // The terrain opens the clip and the roads close it. Surface
                // transport stays visible above buildings, underground links below.
                cv.append(groundRecording);
                if (hasVolumes) {
                    cv.append(tunnelRecording);
                    cv.append(buildingRecording);
                }
                cv.append(roadRecording);
                source.terrainDrawn();
            }
        },
        names() {
            const names = source.mapNames();
            if (!labelTiles || !names.length || camera && camera.zoom < surfaceNameZoom) return names;
            const terrain = source.terrain(labelTiles);
            if (names !== rawNames || terrain !== namesTerrain) {
                surfaceNames = matchSurfaceNames(names, terrain);
                rawNames = names;
                namesTerrain = terrain;
            }
            return surfaceNames;
        },
        ferryPixels: () => ferryPixels,
        localPois: () => active && ready && camera.zoom >= poiMapZoom ? source.localPois() : [],
        streetNames() {
            if (!ready || !active || camera.zoom < roadNumberReadZoom) return [];
            const overlaps = boundsIntersection(projection, window);
            return source.namedRoads(labelTiles, camera.zoom >= labelJunctionZoom).filter(road => overlaps(road.bounds));
        },
        status() {
            const available = active && !!hasVisibleMap();
            const loading = active && !available && source.loading();
            const issue = available ? undefined : !camera ? 'Esperando posición GPS del coche' :
                camera.zoom < minimumOverviewZoom ? 'Acerca el mapa para ver la cartografía BMW' :
                    loading ? 'Cargando mapa BMW…' : 'Mapa BMW no disponible en esta zona';
            return { source: 'bmw-local', ready: available, loading, issue };
        },
        close
    };
}

module.exports = { createBmwMap, streetZoom, minimumZoom, maximumZoom };
