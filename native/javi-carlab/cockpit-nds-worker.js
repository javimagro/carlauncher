'use strict';

const { createHash } = require('crypto');

const { createSource } = require('./cockpit-nds-source');
const { tileOrigin, tileParents, tileCorners, buildingTerrainKinds, detailedTerrainKinds, terrainPacketBudget } = require('./cockpit-nds-tiles');
const { amusementParkSurfaces, confirmAmusementParks, confirmProtectedSites, maxCells, nearestPois } = require('./navigation-nds-pois');
const { visibleLineKinds } = require('./map-style');
const { uncoveredRoads, matchingRoadLoops } = require('./navigation-nds-routing');
const { levelCrossings, labelJunctions } = require('./navigation-road-crossings');
const { maxReliefTiles } = require('./navigation-nds-relief');

const networkOrder = ['highway', 'trunk', 'arterial', 'collector', 'linked', 'local', 'service', 'minorAccess', 'rail', 'road', 'watercourse', 'ferry', 'canalLine'];
const roadBudget = 40000;
const displayRoadOrder = ['highway', 'trunk', 'arterial', 'ferry', 'canalLine', 'watercourse', 'rail',
    'collector', 'linked', 'local', 'service', 'road', 'minorAccess'];
const groundMask = new Set(['land', 'sea', 'water', 'coastalWater']);
const naturalCover = new Set(['protected', 'woodland', 'park']);
function viewBounds(keys) {
    const bounds = { west: 180, east: -180, south: 90, north: -90 };
    for (const id of keys) {
        const { level, x, y } = tileOrigin(id), unit = 180 / Math.pow(2, level);
        bounds.west = Math.min(bounds.west, x * unit);
        bounds.east = Math.max(bounds.east, (x + 1) * unit);
        bounds.south = Math.min(bounds.south, y * unit);
        bounds.north = Math.max(bounds.north, (y + 1) * unit);
    }
    if (bounds.east - bounds.west > 180) { bounds.west = -180; bounds.east = 180; }
    return bounds;
}
function touchesWindow(line, bounds) {
    let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
    for (const point of line.points) {
        west = Math.min(west, point.longitude); east = Math.max(east, point.longitude);
        south = Math.min(south, point.latitude); north = Math.max(north, point.latitude);
    }
    return west <= bounds.east && east >= bounds.west && south <= bounds.north && north >= bounds.south;
}

function coordinates(feature) {
    const values = [feature.kind];
    for (const { latitude, longitude } of feature.points)
        values.push(Math.round(latitude * 1e6), Math.round(longitude * 1e6));
    if (feature.nameKey || feature.numberKey || feature.structure || feature.nameOwnerKey || feature.oneWay) {
        const metadata = [feature.nameKey || '', feature.numberKey || '', feature.structure || '', feature.nameOwnerKey || '', feature.oneWay || 0];
        while (metadata.length > 2 && !metadata[metadata.length - 1]) metadata.pop();
        values.push(metadata);
    }
    return values;
}

function terrainCoordinates(meshes, retained) {
    return (retained ? meshes.filter(mesh => !retained.has(mesh.kind)) : meshes).map(coordinates);
}

function includesTerrain(record, kind) {
    return record[2].some(mesh => mesh[0] === kind) || record[5] && record[5].includes(kind);
}

function wholeLand(tile) {
    if (!includesTerrain(tile.record, 'land')) return false;
    const masks = (tile.sourceTerrain || tile.terrain).filter(mesh => mesh.kind === 'land' || mesh.kind === 'sea');
    if (masks.length !== 1 || masks[0].kind !== 'land' || masks[0].points.length !== 4) return false;
    const corners = tileCorners(tile.record[0]);
    const square = masks[0].points.map(vertex => corners.findIndex(point =>
        Math.round(point.latitude * 1e6) === Math.round(vertex.latitude * 1e6) &&
        Math.round(point.longitude * 1e6) === Math.round(vertex.longitude * 1e6)));
    return square.every(index => index >= 0) && new Set(square).size === 4 && (square[1] ^ square[2]) === 3;
}

function markCoverFallbacks(tiles, omitted) {
    if (!omitted.size) return;
    const byId = new Map(tiles.map(tile => [tile.record[0], tile]));
    for (const [id, kinds] of omitted) {
        const detail = byId.get(id);
        if (!wholeLand(detail)) continue;
        const bounds = viewBounds([id]);
        for (const parent of tileParents(id).slice(1)) {
            const tile = byId.get(parent);
            if (!tile || !(includesTerrain(tile.record, 'land') || includesTerrain(tile.record, 'sea'))) continue;
            if (wholeLand(tile)) {
                const keep = kinds.filter(kind => includesTerrain(tile.record, kind) &&
                    (tile.sourceTerrain || tile.terrain).some(mesh => mesh.kind === kind && touchesWindow(mesh, bounds)));
                if (keep.length) detail.record[6] = [parent].concat(keep);
            }
            break;
        }
    }
}

function writeTerrain(tiles, budget, windowed, priority, progress, omitted) {
    const optional = [];
    function deferred(meshes, count, retained) {
        if (progress && count <= terrainPacketBudget && (!retained || meshes.some(mesh => !retained.has(mesh.kind))))
            progress.terrainPending = true;
    }
    for (const tile of tiles) {
        const { record, terrain, retained } = tile;
        const base = priority ? terrain.filter(mesh => groundMask.has(mesh.kind)) :
            windowed ? terrain.filter(mesh => !buildingTerrainKinds.includes(mesh.kind) &&
            !detailedTerrainKinds.has(mesh.kind)) : terrain;
        // Keep the entire base of a tile together so its coastline stays valid.
        const count = base.reduce((sum, strip) => sum + strip.points.length, 0);
        if (count > budget) { deferred(base, count, retained); continue; }
        budget -= count;
        record[2] = terrainCoordinates(base, retained);
        if (base.length !== terrain.length) optional.push(tile);
    }
    if (priority) optional.sort((a, b) => priority.get(a.record[0]) - priority.get(b.record[0]));
    for (const { record, terrain, retained } of optional) {
        const groups = new Map();
        for (const mesh of terrain) {
            if (priority ? groundMask.has(mesh.kind) || buildingTerrainKinds.includes(mesh.kind) :
                !detailedTerrainKinds.has(mesh.kind)) continue;
            const key = priority ? mesh.kind : 'detail';
            if (!groups.has(key)) groups.set(key, []);
            groups.get(key).push(mesh);
        }
        for (const [kind, detail] of groups) {
            const count = detail.reduce((sum, strip) => sum + strip.points.length, 0);
            if (count > budget) {
                if (omitted && count <= terrainPacketBudget && naturalCover.has(kind) && (!retained || !retained.has(kind))) {
                    if (!omitted.has(record[0])) omitted.set(record[0], []);
                    omitted.get(record[0]).push(kind);
                }
                deferred(detail, count, retained);
                continue;
            }
            budget -= count;
            record[2] = record[2].concat(terrainCoordinates(detail, retained));
        }
    }
    for (const kind of buildingTerrainKinds) for (const { record, terrain, retained } of optional) {
        const buildings = terrain.filter(mesh => mesh.kind === kind);
        const count = buildings.reduce((sum, strip) => sum + strip.points.length, 0);
        if (!count) continue;
        if (count > budget) { deferred(buildings, count, retained); continue; }
        budget -= count;
        record[2] = record[2].concat(terrainCoordinates(buildings, retained));
    }
    return budget;
}

function viewportRanks(requested, keys) {
    if (!requested || !Array.isArray(keys) || !keys.length ||
        keys.length > requested.size || !keys.every(key => requested.has(key))) return;
    const priority = new Map();
    keys.forEach((key, index) => {
        for (const parent of tileParents(key)) if (!priority.has(parent)) priority.set(parent, index);
    });
    return priority;
}

function packRankedRoads(entries, priority, window, zoom) {
    const drawn = new Set(Number.isFinite(zoom) ? visibleLineKinds(zoom) : displayRoadOrder), visible = [], border = [];
    for (const entry of entries) {
        entry.groups = new Map();
        entry.selected = new Set();
        entry.roads.forEach((road, index) => {
            if (entry.vertices >= 16000 && !touchesWindow(road, window)) return;
            if (!entry.groups.has(road.kind)) entry.groups.set(road.kind, []);
            entry.groups.get(road.kind).push(index);
        });
        (priority.has(entry.id) ? visible : border).push(entry);
    }
    visible.sort((a, b) => priority.get(a.id) - priority.get(b.id) || a.order - b.order);
    const shown = displayRoadOrder.filter(kind => drawn.has(kind));
    const prefetched = displayRoadOrder.filter(kind => !drawn.has(kind));
    let remaining = roadBudget;
    function select(cells, kinds) {
        for (const kind of kinds) for (const entry of cells) {
            for (const index of entry.groups.get(kind) || []) {
                const count = entry.roads[index].points.length;
                if (count > remaining) continue;
                entry.selected.add(index);
                remaining -= count;
            }
        }
    }
    select(visible, shown);
    select(border, shown);
    select(visible, prefetched);
    select(border, prefetched);
    const linesByTile = new Map(), sliced = new Set();
    for (const { id, roads, selected, total } of entries) {
        if (selected.size < total) sliced.add(id);
        if (selected.size) linesByTile.set(id, roads.filter((_, i) => selected.has(i)).map(coordinates));
    }
    return { linesByTile, sliced };
}

function* roadEntries(tiles, requested) {
    let order = 0;
    for (const [id, tile] of tiles) {
        const total = tile.roads.length;
        // A detailed window only needs the regional parent's canal fallback.
        const roads = requested && tileOrigin(id).level === 9 && !requested.has(id) ?
            tile.roads.filter(road => road.kind === 'canalLine') : tile.roads;
        yield { id, order: order++, roads, total, vertices: roads.reduce((sum, line) => sum + line.points.length, 0) };
    }
}

function packRoads(tiles, requested, window, priority, zoom) {
    let entries = roadEntries(tiles, requested);
    if (priority) {
        entries = Array.from(entries);
        if (entries.reduce((sum, entry) => sum + entry.vertices, 0) > roadBudget)
            return packRankedRoads(entries, priority, window, zoom);
    }
    const linesByTile = new Map(), sliced = new Set();
    let remaining = roadBudget;
    for (const { id, roads, total, vertices } of entries) {
        if (!remaining) break;
        if (roads.length !== total) sliced.add(id);
        let count = vertices;
        if (!count) continue;
        if (window && (count >= 16000 || count > remaining)) {
            // Dense parent tiles can contain the whole of a city. Keep complete
            // polylines from the requested window instead of discarding the tile.
            let visible = roads.filter(road => touchesWindow(road, window));
            count = visible.reduce((sum, line) => sum + line.points.length, 0);
            if (count > remaining) {
                visible = networkOrder.reduce((items, kind) => items.concat(visible.filter(road => road.kind === kind)), []);
                count = 0;
                visible = visible.filter(road => {
                    if (count + road.points.length > remaining) return false;
                    count += road.points.length; return true;
                });
            }
            if (count) {
                remaining -= count;
                sliced.add(id);
                linesByTile.set(id, visible.map(coordinates));
            }
        } else if (count <= remaining) {
            remaining -= count;
            linesByTile.set(id, roads.map(coordinates));
        }
    }
    return { linesByTile, sliced };
}

function pack(tiles, viewKeys, viewPriority, zoom, knownTerrain, progress) {
    const terrainOrder = tiles.map(([id, tile], index) => ({ id, tile, index, level: tileOrigin(id).level }))
        .sort((a, b) => a.level - b.level || a.index - b.index);
    const requested = viewKeys && new Set(viewKeys), window = viewKeys && viewBounds(viewKeys);
    const priority = viewportRanks(requested, viewPriority);
    const { linesByTile, sliced } = packRoads(tiles, requested, window, priority, zoom);
    const entries = viewKeys && knownTerrain && knownTerrain.entries;
    const cached = new Map(Array.isArray(entries) && entries.length <= 112 ? entries.filter(entry =>
        Array.isArray(entry) && Number.isInteger(entry[0]) && Array.isArray(entry[1]) && entry[1].length <= 64) : []);
    const fillMissing = cached.size && knownTerrain.spareVertices >= terrainPacketBudget;
    const records = terrainOrder.map(({ id, tile: { terrain } }) => {
        const record = [id, linesByTile.get(id) || [], []];
        if (sliced.has(id)) record.push(true);
        const knownKinds = cached.get(id);
        if (knownKinds) {
            const retained = new Set(terrain.map(mesh => mesh.kind).filter(kind => knownKinds.includes(kind)));
            if (retained.size) {
                record[5] = [...retained];
                // Keep the original bounds on selection when the client's
                // decoded cache has no room for another terrain packet.
                return fillMissing ? { record, terrain: terrain.filter(mesh => !retained.has(mesh.kind)), sourceTerrain: terrain } :
                    { record, terrain, retained };
            }
        }
        return { record, terrain };
    });
    if (priority) {
        const visible = records.filter(({ record }) => priority.has(record[0]));
        const border = records.filter(({ record }) => !priority.has(record[0]));
        const omitted = new Map();
        // A second pass may still be unable to fit the entire panorama.
        // Leave the remaining classes to the normal renewal in that case.
        writeTerrain(border, writeTerrain(visible, terrainPacketBudget, true, priority, fillMissing ? undefined : progress, omitted), true);
        markCoverFallbacks(visible, omitted);
    } else writeTerrain(records, terrainPacketBudget, !!window);
    return records.map(({ record }) => record);
}

function roadPayload(tiles, known) {
    const signatures = new Map(Array.isArray(known) && known.length <= 112 ? known.filter(entry =>
        Array.isArray(entry) && Number.isInteger(entry[0]) && typeof entry[1] === 'string') : []);
    return tiles.map(record => {
        const [id, lines] = record;
        if (!lines.length) return record;
        const signature = createHash('sha256').update(JSON.stringify(lines)).digest('hex');
        const response = record.slice();
        if (signatures.get(id) === signature) response[1] = [];
        response[3] = !!response[3];
        response[4] = signature;
        return response;
    });
}

// Reuse the same source and packet budget for the few clipped tiles that
// enter the current panel. Their terrain and optional data are already owned.
async function refreshRoads(read, request) {
    const targets = request.roadTargets;
    if (!Array.isArray(targets) || !targets.length || targets.length > 4 ||
        targets.some(key => !Number.isInteger(key) || (key | 0) !== key ||
            !request.keys.some(id => tileParents(id).includes(key)))) return {};
    const result = await read(targets, { landCover: true, viewRoads: true });
    if (result.version !== request.version) return { version: result.version };
    const targetIds = new Set(targets), requested = new Set(request.keys);
    const kinds = new Set(visibleLineKinds(request.viewZoom));
    const entries = result.tiles.filter(([id]) => targetIds.has(id)).map(([id, tile]) =>
        [id, { roads: tile.roads.filter(road => kinds.has(road.kind)) }]);
    const priority = new Map(targets.map((key, rank) => [key, rank]));
    const { linesByTile, sliced } = packRoads(entries, requested, viewBounds(request.keys), priority, request.viewZoom);
    const roadTiles = entries.map(([id]) => [id, linesByTile.get(id) || [], [], sliced.has(id)]);
    const waterKeys = nearbyWaterNames(roadTiles, validCentre(request.roadNameCentre));
    return { version: result.version, roadTiles, waterNames: read.landmarkNames(waterKeys, result.version), incomplete: result.incomplete };
}

function regionalFallback(keys, result, regionalLevel = 9) {
    const covered = new Set();
    const incomplete = result.incomplete && Array.isArray(result.incompleteTiles) && new Set(result.incompleteTiles);
    if (!result.incomplete || incomplete) for (const [id, tile] of result.tiles) {
        if (incomplete && incomplete.has(id)) continue;
        const sea = tile.terrain.some(mesh => mesh.kind === 'sea');
        const land = tile.terrain.some(mesh => mesh.kind === 'land') &&
            tile.roads.some(road => road.kind === 'highway' || road.kind === 'trunk' || road.kind === 'arterial');
        if (sea || land) covered.add(id);
    }
    return keys.filter(id => {
        const parents = tileParents(id, regionalLevel);
        return parents.length > 1 && !covered.has(parents[parents.length - 1]);
    });
}

function packRouting(tiles, routing, keys) {
    const records = [], replaced = [];
    if (!routing.size) return { records, replaced };
    const window = viewBounds(keys);
    const visible = line => touchesWindow(line, window);
    const baseEntries = tiles.filter(([id]) => tileOrigin(id).level >= 11)
        .map(([id, tile]) => [id, tile.roads.filter(visible)]);
    const baseline = [].concat(...baseEntries.map(([, roads]) => roads));
    // The BMD maritime layer already supplies these links across the visible window.
    const detailed = [].concat(...Array.from(routing.values(), lines => lines.filter(line => line.kind !== 'ferry' && visible(line))));
    const latitude = (window.north + window.south) / 2;
    const retained = new Set();
    let loopBudget = 768;
    for (const { roads, base } of matchingRoadLoops(baseEntries, detailed, latitude)) {
        const cost = roads.concat(base).reduce((sum, road) => sum + road.points.length, 0);
        if (cost > loopBudget) continue;
        loopBudget -= cost;
        for (const road of roads) retained.add(road);
        for (const road of base) replaced.push(coordinates(road));
    }
    // Reserve room for the whole loop before advertising its replacement.
    const uncovered = Array.from(retained).concat(uncoveredRoads(baseline, detailed.filter(road => !retained.has(road)), latitude));
    let budget = 10000;
    const indices = new Map();
    for (const line of uncovered) {
        const record = coordinates(line);
        const metadata = record[record.length - 1];
        const geometry = Array.isArray(metadata) ? record.slice(0, -1) : record;
        const key = JSON.stringify(geometry.concat(line.structure || ''));
        const previous = indices.get(key);
        if (previous !== undefined) {
            const old = records[previous][records[previous].length - 1];
            if (Array.isArray(metadata) && (!Array.isArray(old) || !old[0] && !old[1]) &&
                (metadata[0] || metadata[1] || metadata[3] && !old[3] || metadata[4] && !old[4])) records[previous] = record;
            continue;
        }
        if (line.points.length > budget) continue;
        indices.set(key, records.length);
        records.push(record);
        budget -= line.points.length;
    }
    return { records, replaced };
}

function validCentre(centre) {
    return Array.isArray(centre) && centre.length === 2 &&
        centre.every(value => Number.isInteger(value) && Math.abs(value) <= 180e6) ? centre : undefined;
}

function lineDistance(line, centre) {
    // Measure against the complete segment, even when both vertices are far away.
    let distance = Infinity, x = line[2] - centre[1], y = line[1] - centre[0];
    for (let i = 3; i + 1 < line.length - 1; i += 2) {
        const nx = line[i + 1] - centre[1], ny = line[i] - centre[0];
        const dx = nx - x, dy = ny - y, square = dx * dx + dy * dy;
        const t = square ? Math.max(0, Math.min(1, -(x * dx + y * dy) / square)) : 0;
        distance = Math.min(distance, Math.hypot(x + t * dx, y + t * dy));
        x = nx; y = ny;
    }
    return distance;
}

function nearbyWaterNames(tiles, centre) {
    if (!centre) return [];
    const rank = new Map();
    for (const [, lines] of tiles) for (const line of lines) {
        if (line[0] !== 'watercourse' && line[0] !== 'canalLine') continue;
        const refs = line[line.length - 1], name = Array.isArray(refs) && refs[0];
        if (!name) continue;
        const distance = lineDistance(line, centre);
        if (!rank.has(name) || rank.get(name) > distance) rank.set(name, distance);
    }
    return Array.from(rank).sort((a, b) => a[1] - b[1]).slice(0, 48).map(item => item[0]);
}

function nearbyRoadNames(tiles, centre, numbersOnly, ownersOnly = false) {
    const rank = new Map(), priority = networkOrder.slice(0, 8);
    for (const [, lines] of tiles) for (const line of lines) {
        const refs = line[line.length - 1];
        if (!Array.isArray(refs)) continue;
        const [name, number, , owner] = refs;
        const ferry = line[0] === 'ferry', showName = !numbersOnly || ferry;
        if (ownersOnly ? !owner : !number && (!showName || !name)) continue;
        const roadClass = ferry ? priority.length : priority.indexOf(line[0]);
        if (roadClass < 0) continue;
        const score = lineDistance(line, centre) + 130 * roadClass;
        if (ownersOnly) {
            if (!rank.has(owner) || score < rank.get(owner)) rank.set(owner, score);
        } else {
            if (number && (!rank.has(number) || score - 1000 < rank.get(number))) rank.set(number, score - 1000);
            if (showName && name && (!rank.has(name) || score < rank.get(name))) rank.set(name, score);
        }
    }
    return Array.from(rank).sort((a, b) => a[1] - b[1]).slice(0, 144).map(item => item[0]);
}

if (require.main === module && typeof process.send === 'function') {
    const read = createSource(process.argv.length > 3 ? { root: process.argv[2], binary: process.argv[3] } : undefined);
    let active = false, readingModels = false, writingNames = false, nextNames, nextRoutingNames;
    let readingRouting = false, nextRouting, latest, packedRouting;
    let readingPois = false, nextPois;
    let terrainSource, poiSource;
    let packModelMeshes, packReliefMeshes;
    function modelPayload(result, packets, knownSignature) {
        if (!result || !Array.isArray(result.models)) return {};
        const payload = { modelSignature: result.modelSignature, modelsLimited: result.modelsLimited,
            modelsIncomplete: result.modelsIncomplete };
        if (!result.modelsIncomplete && typeof knownSignature === 'string' && knownSignature === result.modelSignature) {
            payload.modelsUnchanged = true;
        } else if (packets !== true) payload.models = result.models;
        else {
            try {
                if (!packModelMeshes) packModelMeshes = require('./navigation-model-packet').packModelMeshes;
                payload.models = packModelMeshes(result.models);
            } catch (_) { payload.modelsIncomplete = true; }
        }
        return payload;
    }

    function reliefPayload(result, known) {
        if (result.reliefIncomplete) return { reliefIncomplete: true };
        if (!result.relief) return {};
        const { reliefSignature } = result;
        if (known && known.version === result.version && known.signature === reliefSignature)
            return { reliefSignature };
        try {
            if (!packReliefMeshes) packReliefMeshes = require('./navigation-relief-packet').packReliefMeshes;
            return { relief: packReliefMeshes(result.relief), reliefSignature };
        } catch (_) { return { reliefIncomplete: true }; }
    }

    async function sendRouting() {
        if (readingRouting || !nextRouting) return;
        readingRouting = true;
        const request = nextRouting;
        nextRouting = undefined;
        try {
            const { seq, keys, result, centre, numbersOnly, knownRouting, viewPriority, roadTiles } = request;
            const routeTiles = await read.routing(keys, result.version, viewPriority);
            if (!routeTiles || !process.connected || seq !== latest) return;
            const { geometry, incomplete } = routeTiles;
            if (!geometry.size && incomplete) {
                process.send({ seq, version: result.version, routingIncomplete: true });
                return;
            }
            const unchangedRoads = packedRouting && packedRouting.tiles.length === result.tiles.length &&
                result.tiles.every(([id, tile], i) => id === packedRouting.tiles[i][0] && tile === packedRouting.tiles[i][1]);
            const previousCells = packedRouting && Array.from(packedRouting.geometry.keys());
            const unchangedGeometry = previousCells && previousCells.length === geometry.size &&
                Array.from(geometry).every(([id, roads], index) => previousCells[index] === id &&
                    packedRouting.geometry.get(id) === roads);
            const signature = result.version + ':' + keys.join(',');
            if (!packedRouting || signature !== packedRouting.signature || !unchangedRoads || !unchangedGeometry) {
                const { records, replaced } = packRouting(result.tiles, geometry, keys);
                packedRouting = { signature, revision: seq, tiles: result.tiles, geometry,
                    roads: records, replaced, crossings: levelCrossings(geometry, viewBounds(keys)) };
            }
            const response = { seq, version: result.version, routingRevision: packedRouting.revision, routingIncomplete: incomplete };
            if (knownRouting === packedRouting.revision) response.routingUnchanged = true;
            else Object.assign(response, { routingRoads: packedRouting.roads, routingReplaced: packedRouting.replaced,
                crossings: packedRouting.crossings });
            process.send(response);
            if (centre) {
                const records = [[0, packedRouting.roads]];
                const roadKeys = nearbyRoadNames(records, centre, numbersOnly).slice(0, 72);
                const owners = nearbyRoadNames(records, centre, numbersOnly, true).slice(0, 36);
                nextRoutingNames = { seq, version: result.version, roadKeys, owners, numbersOnly, centre,
                    roadTiles: roadTiles && roadTiles.concat(records), routing: true };
                sendNames();
            }
        } catch (_) { /* A missing route tile leaves the BMD frame available. */ }
        finally { readingRouting = false; if (process.connected) sendRouting(); }
    }
    function poisForView(source, centre) {
        return { localPois: nearestPois(source.points, centre),
            incompletePoiKeys: source.incompletePoiKeys, pendingProtectedSites: source.pendingProtectedSites };
    }

    async function sendPreviewRouting(request, result, payload, current) {
        readingRouting = true;
        try {
            let route;
            try { route = await read.routing(request.keys, result.version, undefined, result.firstMember); }
            catch (_) { /* Use any verified BMD geometry. */ }
            if (!current()) return;
            if (route && route.geometry.size) {
                const { records, replaced } = packRouting(result.tiles, route.geometry, request.keys);
                payload.previewRoads = records;
                payload.routingReplaced = replaced;
                payload.crossings = levelCrossings(route.geometry, viewBounds(request.keys));
            }
            process.send(payload);
        } catch (_) { /* Optional data must not delay the final base reply. */ }
        finally { readingRouting = false; if (process.connected) sendRouting(); }
    }

    function sendBasePreview(request, result, current) {
        if (!current()) return false;
        const centre = new Set(tileParents(request.viewPriority[0], 7));
        const usable = result.tiles.some(([id, tile]) => centre.has(id) &&
            (tile.terrain.some(mesh => mesh.kind === 'land' || mesh.kind === 'urban') ||
            tile.roads.some(road => road.kind === 'highway' || road.kind === 'trunk' || road.kind === 'arterial' ||
                road.kind === 'collector' || road.kind === 'local' || road.kind === 'linked')));
        if (!usable) return false;
        try {
            const tiles = pack(result.tiles, request.keys, request.viewPriority, request.viewZoom);
            if (!tiles.some(([, roads, terrain]) => roads.length || terrain.length)) return false;
            const ids = tiles.map(([id]) => id);
            const payload = { seq: request.seq, version: result.version, basePreview: true, tiles: roadPayload(tiles),
                incomplete: true, incompleteTiles: ids, incompleteLineTiles: ids };
            if (result.firstMember && !readingRouting && request.keys.some(key => tileOrigin(key).level >= 13))
                sendPreviewRouting(request, result, payload, current);
            else process.send(payload);
            return true;
        } catch (_) { return false; }
    }

    async function readPoiSelection(query, current) {
        const { seq, version, poiKeys, poiTerrain, incompleteTerrain, parks } = query;
        let localPois = { points: [], incomplete: [] };
        if (poiKeys.length) {
            try { localPois = await read.localPois(poiKeys, version, current); }
            catch (_) { localPois.incomplete = poiKeys; }
        }
        if (!current()) return;
        const protectedSites = confirmProtectedSites(localPois.points, poiTerrain, incompleteTerrain);
        return { seq, version, points: confirmAmusementParks(protectedSites.points, parks),
            incompletePoiKeys: localPois.incomplete.length ? localPois.incomplete : undefined,
            pendingProtectedSites: protectedSites.pending.length ? protectedSites.pending : undefined };
    }

    async function sendPois() {
        if (readingPois || !nextPois) return;
        readingPois = true;
        const query = nextPois;
        nextPois = undefined;
        const current = () => process.connected && query.seq === latest;
        try {
            if (!current()) return;
            const selection = await readPoiSelection(query, current);
            if (selection && current()) {
                poiSource = selection;
                process.send(Object.assign({ seq: query.seq, version: query.version, poiData: true },
                    poisForView(selection, query.poiCentre)));
            }
        } catch (_) { /* Optional POI never invalidate geometry or names. */ }
        finally { readingPois = false; if (process.connected) sendPois(); }
    }

    async function sendNames() {
        if (writingNames || !nextNames && !nextRoutingNames) return;
        writingNames = true;
        const { seq, keys, version, roadKeys, waterKeys, centre, routing, owners, numbersOnly, poiQuery,
            regionalPlaces, roadTiles } = nextNames || nextRoutingNames;
        if (routing) nextRoutingNames = undefined; else nextNames = undefined;
        const current = () => process.connected && seq === latest;
        try {
            if (routing) {
                if (!current()) return;
                const nameOwners = owners.length ? await read.routingNameRefs(owners, version, current) : [];
                if (!current()) return;
                const requested = new Set(roadKeys);
                for (const [, [name, number]] of nameOwners) {
                    if (number) requested.add(number);
                    if (!numbersOnly && name) requested.add(name);
                }
                const names = requested.size ? await read.roadNames(Array.from(requested), version) : [];
                if (current()) {
                    const routingLabelJunctions = roadTiles ? labelJunctions(roadTiles, names.map(([key]) => key), centre,
                        new Map(nameOwners.map(([key, [name]]) => [key, name]))) : [];
                    process.send({ seq, version, routingNames: names, nameOwners, routingLabelJunctions });
                }
                return;
            }
            const [mapNames, roadNames, selection] = await Promise.all([
                read.mapNames(keys, version, current, regionalPlaces), roadKeys.length ? read.roadNames(roadKeys, version) : [],
                poiQuery ? readPoiSelection(poiQuery, current) : undefined
            ]);
            if (current() && !nextNames) {
                const waterNames = read.landmarkNames(waterKeys, version);
                const payload = { seq, version, mapNames, roadNames, waterNames,
                    labelJunctions: roadTiles ? labelJunctions(roadTiles, roadKeys, centre) : [] };
                if (selection) {
                    poiSource = poiQuery.poiKeys.length ? selection : undefined;
                    Object.assign(payload, poisForView(selection, poiQuery.poiCentre));
                }
                process.send(payload);
            }
        } catch (_) { /* Optional labels never invalidate geometry. */ }
        finally { writingNames = false; if (process.connected) sendNames(); }
    }
    process.on('disconnect', () => process.exit(0));
    process.on('message', async request => {
        if (!request) return;
        if (Number.isInteger(request.releaseTerrain)) {
            if (terrainSource && terrainSource.seq === request.releaseTerrain) terrainSource = undefined;
            return;
        }
        if (!Number.isInteger(request.seq) || !Array.isArray(request.keys) ||
            request.keys.length > 64 || request.keys.some(key => !Number.isInteger(key) || (key | 0) !== key)) return;
        if (request.terrainOnly) {
            const response = { seq: request.seq, terrainOnly: true }, cached = terrainSource, known = request.knownTerrain;
            if (cached && cached.seq === request.terrainOnly) {
                terrainSource = undefined;
                if (known && known.version === cached.version && known.spareVertices >= terrainPacketBudget) {
                    try {
                        response.version = cached.version;
                        response.tiles = pack(cached.tiles, cached.keys, cached.priority, undefined, known);
                    } catch (_) { /* Optional terrain must not affect the current frame. */ }
                }
            }
            if (process.connected) process.send(response);
            return;
        }
        if (request.poisOnly === true) {
            const response = { seq: request.seq, poiRefresh: true, baseSeq: request.baseSeq, version: request.version };
            const centre = validCentre(request.poiCentre);
            if (centre && poiSource && latest === poiSource.seq && request.baseSeq === poiSource.seq &&
                request.version === poiSource.version) Object.assign(response, poisForView(poiSource, centre));
            if (process.connected) process.send(response);
            return;
        }
        if (request.modelsOnly === true) {
            const response = { seq: request.seq, version: request.version, modelRefresh: true };
            if (!active && !readingModels) {
                readingModels = true;
                const owner = latest;
                const current = () => process.connected && owner === latest;
                try {
                    const selection = await read.models(request.keys, request.version, request.modelCamera, current);
                    if (current()) Object.assign(response, modelPayload(selection, request.modelPackets, request.modelSignature));
                }
                catch (_) { /* A missing optional model leaves the existing selection in use. */ }
                finally { readingModels = false; }
            }
            if (process.connected) process.send(response);
            return;
        }
        if (request.roadTargets) {
            const response = { seq: request.seq, roadRefresh: true };
            if (!active && !readingModels) {
                active = true;
                try { Object.assign(response, await refreshRoads(read, request)); }
                catch (_) { /* Keep the last working tile after a failed refresh. */ }
                finally { active = false; }
            }
            if (process.connected) process.send(response);
            return;
        }
        if (active) return;
        active = true;
        terrainSource = poiSource = undefined;
        latest = request.seq;
        nextRoutingNames = undefined;
        let acceptingPreview = true;
        try {
            const relief = Array.isArray(request.relief) && request.relief.length <= maxReliefTiles &&
                request.relief.every(key => Number.isInteger(key) && (key | 0) === key) ? request.relief : undefined;
            const viewRoads = request.viewRoads === true;
            const deferModels = viewRoads && request.models === true && request.deferModels === true && !!request.modelCamera;
            const layers = { models: request.models === true && !readingModels && !deferModels,
                modelCamera: viewRoads ? request.modelCamera : undefined, landCover: request.landCover === true, viewRoads, relief };
            if (viewRoads && request.previewBase === true && request.progressiveTerrain === true &&
                Array.isArray(request.viewPriority) && request.keys.includes(request.viewPriority[0])) {
                let previewSent = false;
                layers.preview = result => {
                    if (!previewSent) previewSent = sendBasePreview(request, result,
                        () => acceptingPreview && process.connected && request.seq === latest);
                    return previewSent;
                };
            }
            const regionalLevel = request.keys.some(key => tileOrigin(key).level === 7) ? 7 : 9;
            const regional = viewRoads && !layers.models && !relief ?
                request.keys.filter(key => tileOrigin(key).level === regionalLevel) : [];
            let result;
            if (regional.length) {
                result = await read(regional, layers);
                const detail = regionalFallback(request.keys, result, regionalLevel);
                if (detail.length) result = await read(regional.concat(detail), layers);
            } else result = await read(request.keys, layers);
            acceptingPreview = false;
            const terrain = request.knownTerrain && request.knownTerrain.version === result.version ? request.knownTerrain : undefined;
            const progress = viewRoads && request.progressiveTerrain === true && !result.incomplete ? {} : undefined;
            const tiles = pack(result.tiles, viewRoads ? request.keys : undefined, request.viewPriority, request.viewZoom, terrain, progress);
            if (progress && progress.terrainPending) terrainSource = { seq: request.seq, version: result.version,
                keys: request.keys, priority: request.viewPriority, tiles: result.tiles.map(([id, tile]) => [id, { roads: [], terrain: tile.terrain }]) };
            const centre = request.names === true && viewRoads ? validCentre(request.roadNameCentre) : undefined;
            const knownRoads = request.knownRoads && request.knownRoads.version === result.version ? request.knownRoads.entries : undefined;
            if (process.connected) process.send(Object.assign({ seq: request.seq,
                tiles: viewRoads ? roadPayload(tiles, knownRoads) : tiles, version: result.version,
                incomplete: result.incomplete, incompleteTiles: result.incompleteTiles,
                incompleteLineTiles: result.incompleteLineTiles, modelsDeferred: deferModels || undefined },
            modelPayload(result, request.modelPackets), reliefPayload(result, request.knownRelief), progress));
            const roadTiles = centre && !request.roadNumbersOnly ? tiles.map(([id, lines]) => [id, lines]) : undefined;
            nextRouting = viewRoads && request.keys.some(key => tileOrigin(key).level >= 13) ?
                { seq: request.seq, keys: request.keys, result, centre, numbersOnly: request.roadNumbersOnly === true,
                    knownRouting: request.knownRouting, viewPriority: request.viewPriority, roadTiles } : undefined;
            sendRouting();
            if (request.names === true && process.connected) {
                const poiCentre = viewRoads ? validCentre(request.poiCentre) || centre : undefined;
                const poiKeys = poiCentre && Array.isArray(request.poiKeys) && request.poiKeys.length <= maxCells ?
                    request.poiKeys.filter(key => Number.isInteger(key) && (key | 0) === key && tileOrigin(key).level === 13) : [];
                const roadKeys = centre ? nearbyRoadNames(tiles, centre, request.roadNumbersOnly === true) : [];
                const waterKeys = nearbyWaterNames(tiles, centre);
                const poiQuery = { seq: request.seq, version: result.version, poiKeys, poiCentre,
                    parks: amusementParkSurfaces(result.tiles, poiKeys), poiTerrain: poiKeys.length ? result.tiles : undefined,
                    incompleteTerrain: result.incompleteTerrainTiles };
                const splitPois = viewRoads && request.splitPois === true && poiKeys.length > 0;
                nextNames = { seq: request.seq, keys: request.keys, version: result.version, roadKeys, waterKeys, centre,
                    regionalPlaces: viewRoads && request.regionalPlaces === true, roadTiles,
                    poiQuery: splitPois ? undefined : poiQuery };
                nextPois = splitPois ? poiQuery : undefined;
                sendNames();
                if (splitPois) sendPois();
            }
        } catch (_) {
            if (process.connected) process.send({ seq: request.seq, unavailable: true });
        } finally { acceptingPreview = false; active = false; }
    });
}

module.exports = { pack, nearbyRoadNames, packRouting, regionalFallback };
