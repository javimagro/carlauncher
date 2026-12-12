'use strict';

const path = require('path');
const { fork } = require('child_process');
const { tileOrigin, tileParents, tileCorners, buildingTerrainKinds, terrainPacketBudget } = require('./cockpit-nds-tiles');
const { world, clipSegment } = require('./navigation-map');
const { joinNamedRoads, endpointKey } = require('./navigation-map-roads');
const { placeStreetJunctions, maxLabelJunctions } = require('./navigation-road-crossings');
const { visibleLineKinds } = require('./map-style');

const maxRoadNames = 768;
const maxWaterNames = 96;
const maxNameOwners = 144;
const maxCachedVertices = 114000;
const poiRefreshDistanceMicrodegrees = 250;
const poiRefreshInterval = 750;

function retainNames(cache, entries, capacity) {
    if (!Array.isArray(entries)) return false;
    let changed = false;
    for (const [key, value] of entries) {
        const previous = cache.get(key);
        if (previous !== value && (!Array.isArray(value) || !previous ||
            previous[0] !== value[0] || previous[1] !== value[1])) changed = true;
        cache.delete(key);
        cache.set(key, value);
    }
    while (cache.size > capacity) {
        cache.delete(cache.keys().next().value);
        changed = true;
    }
    return changed;
}

function updateJunctionPoints(current, entries) {
    if (!Array.isArray(entries) || entries.length > maxLabelJunctions) return current;
    const next = new Map();
    for (const pair of entries) {
        if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(Number.isInteger) ||
            Math.abs(pair[0]) > 90e6 || Math.abs(pair[1]) > 180e6) continue;
        const point = { mercator: world({ latitude: pair[0] / 1e6, longitude: pair[1] / 1e6 }, 0) };
        next.set(endpointKey(point), point);
    }
    return next.size !== current.size || Array.from(next.keys()).some(key => !current.has(key)) ? next : current;
}

function unpack(line, includeBounds, shared) {
    const points = [];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 1; i + 1 < line.length; i += 2) {
        const key = shared && (line[i] + ':' + line[i + 1]);
        let vertex = shared && shared.get(key);
        if (!vertex) {
            vertex = { mercator: world({ latitude: line[i] / 1e6, longitude: line[i + 1] / 1e6 }, 0) };
            if (shared) {
                // The main map owns this projection buffer for the lifetime of the tile.
                vertex.projected = [0, 0];
                vertex.frame = null;
                vertex.outside = 0;
                shared.set(key, vertex);
            }
        }
        points.push(vertex);
        if (includeBounds) {
            const mercator = vertex.mercator;
            minX = Math.min(minX, mercator[0]); maxX = Math.max(maxX, mercator[0]);
            minY = Math.min(minY, mercator[1]); maxY = Math.max(maxY, mercator[1]);
        }
    }
    const last = line[line.length - 1];
    const feature = { kind: line[0], points, bounds: includeBounds ? [minX, minY, maxX, maxY] : undefined };
    if (Array.isArray(last)) {
        if (last[0]) feature.nameKey = last[0];
        if (last[1]) feature.numberKey = last[1];
        if (last[2] === 'bridge' || last[2] === 'tunnel') feature.structure = last[2];
        if (last[3]) feature.nameOwnerKey = last[3];
        if (last[4] === -1 || last[4] === 1) feature.oneWay = last[4];
    }
    return feature;
}

function roadKey(road) {
    const points = road.points;
    return road.kind + ':' + points.length + ':' + endpointKey(points[0]) + ':' + endpointKey(points[points.length - 1]);
}

function replacedRoads(records) {
    const byKey = new Map();
    if (!Array.isArray(records)) return byKey;
    for (const record of records) {
        const road = unpack(record, false), key = roadKey(road);
        if (!byKey.has(key)) byKey.set(key, []);
        byKey.get(key).push(road);
    }
    return byKey;
}

function hidesRoad(road, replacements) {
    if (road.structure) return false;
    const candidates = replacements.get(roadKey(road));
    return candidates && candidates.some(other => road.points.every(({ mercator }, i) =>
        mercator[0] === other.points[i].mercator[0] && mercator[1] === other.points[i].mercator[1]));
}

function visibleRoad({ kind }) {
    return kind !== 'road' && kind !== 'rail' && kind !== 'watercourse' &&
        kind !== 'canalLine' && kind !== 'minorAccess' && kind !== 'ferry';
}

function unpackTerrain(meshes, includeBounds) {
    let shared;
    return meshes.map(mesh => {
        if (includeBounds && buildingTerrainKinds.includes(mesh[0])) {
            if (!shared) shared = new Map();
            return unpack(mesh, true, shared);
        }
        return unpack(mesh, includeBounds);
    });
}

function namedWater(lines, names) {
    const distinct = new Map(), aliases = new Map();
    for (const { kind, nameKey, points, bounds } of lines) {
        const text = names.get(nameKey);
        if (!text) continue;
        // The member can carry identical coordinates for two official names.
        // Reserve a single label even if one of the strings runs in reverse.
        const vertices = points.map(endpointKey), forward = vertices.join('|'), backward = vertices.reverse().join('|');
        const key = forward < backward ? forward : backward, prior = distinct.get(key);
        if (!prior) distinct.set(key, { id: nameKey, text, kind, points, bounds });
        else if (nameKey !== prior.id) {
            if (!prior.aliases) prior.aliases = new Set([prior.id]);
            prior.aliases.add(nameKey);
            if (nameKey < prior.id) Object.assign(prior, { id: nameKey, text, kind, points, bounds });
        }
    }
    // Joining adjacent pieces preserves the data of the first one. Give every
    // piece with the same owner the verified aliases of the whole visible line.
    for (const line of distinct.values()) {
        if (!line.aliases) continue;
        let ids = aliases.get(line.id);
        if (!ids) aliases.set(line.id, ids = new Set());
        for (const id of line.aliases) ids.add(id);
    }
    for (const line of distinct.values()) line.aliases = aliases.get(line.id);
    return Array.from(distinct.values());
}

function sameItems(first, next, equal) {
    return first === next || first && next && first.length === next.length &&
        first.every((item, i) => equal ? equal(item, next[i]) : item === next[i]);
}

function samePosition(a, b) {
    return a.mercator[0] === b.mercator[0] && a.mercator[1] === b.mercator[1];
}

function retainRoadLabels(previous, labels) {
    if (!previous || !previous.length || !labels.length) return labels;
    // Keep an object only when its decoded vertices and visible metadata still match.
    const anchors = new Map();
    for (const label of previous) {
        const anchor = label.points[0];
        if (!anchors.has(anchor)) anchors.set(anchor, []);
        anchors.get(anchor).push(label);
    }
    return labels.map(label => {
        const candidates = anchors.get(label.points[0]);
        const retained = candidates && candidates.find(old => old.id === label.id && old.text === label.text &&
            old.kind === label.kind && old.structure === label.structure && old.numberKey === label.numberKey &&
            old.shield === label.shield && sameItems(old.points, label.points) && sameItems(old.bounds, label.bounds) &&
            sameItems(old.junctions, label.junctions, samePosition) && (old.aliases === label.aliases || old.aliases && label.aliases &&
                old.aliases.size === label.aliases.size && Array.from(old.aliases).every(id => label.aliases.has(id))));
        return retained || label;
    });
}

function mergeMainTerrain(old, meshes, complete, replacePartial) {
    const terrain = old ? old.terrain : [];
    const verified = old && old.verifiedTerrainKinds || new Set();
    const existing = complete || replacePartial ? verified : new Set(terrain.map(mesh => mesh.kind));
    // A ferry-only BMD member supplies a water tile, not a local polygon.
    // Other members can still place land in the same tile.
    const incoming = meshes.filter(([kind]) => (complete || kind !== 'sea') && !existing.has(kind));
    if (!incoming.length) return { terrain, verifiedTerrainKinds: verified };
    // The worker sends each included terrain class whole. Keep decoded
    // coverage for this product when a later budget leaves a class out.
    const changed = new Set(incoming.map(([kind]) => kind));
    return {
        terrain: terrain.filter(mesh => !changed.has(mesh.kind)).concat(unpackTerrain(incoming, true)),
        verifiedTerrainKinds: complete ? new Set([...verified, ...changed]) : verified
    };
}

function createMapLoader({ start = () => fork(path.join(__dirname, 'cockpit-nds-worker.js'), [],
    { execArgv: [], stdio: ['ignore', 'ignore', 'ignore', 'ipc'] }), onChange = () => {} } = {}) {
    let child, pending, sequence = 0, retryAt = 0, loadedUntil = 0;
    let wanted = '', loaded = '', state = 'waiting', tiles = new Map(), revision = 0, baseRevision = 0;
    let version, cachedVertices = 0, currentKeys = [], latestIds, latestAt;
    let models = [], relief = [], reliefSignature, unpackReliefMeshes, details = {}, mapNames = [], namesSeq = 0, poiSeq = 0;
    let modelPending, modelView, attemptedModelView, modelSignature, deferredModelWindow, modelsLimited = false;
    let modelRetryAt = 0;
    let modelRevision = 0, nextModelAt = 0;
    const roadNames = new Map(), waterNames = new Map(), nameOwners = new Map();
    let poiPending, placedPoiCentre, nextPoiAt = 0;
    let localPois = [], namesOwner, nameRevision = 0, junctionPoints = new Map(), routingJunctions = new Map();
    let routingOwner, routingNameOwner, routingRevision, confirmedRoutingWindow, routing = [], routingCrossings = [];
    let routingReplaced = new Map();
    let budgetedRoads = new Set(), roadCoverage = new Map(), nextRoadAt = 0;
    let terrainFill, terrainFilledKey;
    let missingLineTiles = new Set();
    const views = new WeakMap();
    const mainLineSelections = new Map();
    let mainNames, mainJunctionNames;

    function baseChanged() {
        baseRevision++;
        revision++;
    }

    function storeTile(id, old, roads, terrain, verifiedTerrainKinds, flags) {
        const sameRoads = old && roads === old.roads;
        const { complete, completeRoads, roadSlice, viewRoads, roadSignature } = flags;
        const cover = viewRoads && (flags.coverFallback || old && old.coverFallback);
        const missingCover = cover && cover.slice(1).filter(kind => !verifiedTerrainKinds.has(kind));
        const coverFallback = missingCover && missingCover.length ? [cover[0]].concat(missingCover) : undefined;
        const networkComplete = sameRoads ? old.completeRoads || !!(completeRoads && roadSignature && roadSignature === old.roadSignature) : completeRoads;
        if (flags.viewRoads && sameRoads && terrain === old.terrain) {
            const coverChanged = String(old.coverFallback) !== String(coverFallback);
            old.complete = complete || old.complete;
            old.verifiedTerrainKinds = verifiedTerrainKinds;
            old.completeRoads = networkComplete;
            old.coverFallback = coverFallback;
            if (networkComplete) old.roadSlice = false;
            tiles.delete(id);
            tiles.set(id, old);
            return coverChanged;
        }
        let corners = old ? old.corners : [];
        if (!old || terrain !== old.terrain) {
            const landMask = viewRoads ? verifiedTerrainKinds && verifiedTerrainKinds.has('land') :
                terrain.some(mesh => mesh.kind === 'land');
            if (!landMask) corners = [];
            else if (!corners.length) corners = tileCorners(id).map(coordinate => ({ mercator: world(coordinate, 0) }));
        }
        const vertices = roads.concat(terrain).reduce((sum, feature) => sum + feature.points.length, 0);
        if (old) { tiles.delete(id); cachedVertices -= old.vertices; }
        tiles.set(id, { id, roads, terrain, level: tileOrigin(id).level, corners, vertices, verifiedTerrainKinds, coverFallback,
            railways: sameRoads ? old.railways : viewRoads && roads.filter(road => road.kind === 'rail'),
            watercourses: sameRoads ? old.watercourses : viewRoads && roads.filter(road => road.kind === 'watercourse'),
            canals: sameRoads ? old.canals : viewRoads && roads.filter(road => road.kind === 'canalLine'),
            ferries: sameRoads ? old.ferries : viewRoads && roads.filter(road => road.kind === 'ferry'),
            hasRoadNetwork: sameRoads ? old.hasRoadNetwork : roads.some(visibleRoad),
            roadSlice: sameRoads ? old.roadSlice && !networkComplete : !!roadSlice,
            completeRoads: networkComplete,
            roadSignature: sameRoads ? old.roadSignature : roadSignature,
            complete: complete || old && old.complete });
        cachedVertices += vertices;
        return true;
    }

    function trimTiles() {
        // Discard distant and prefetched tiles before those in use.
        for (const key of currentKeys) {
            const tile = tiles.get(key);
            if (tile) { tiles.delete(key); tiles.set(key, tile); }
        }
        let trimmed = false;
        while (tiles.size > 112 || cachedVertices > maxCachedVertices) {
            const key = tiles.keys().next().value;
            cachedVertices -= tiles.get(key).vertices;
            tiles.delete(key);
            trimmed = true;
        }
        return trimmed;
    }

    function priorityRoadTiles(priorities) {
        const selected = new Set();
        for (const key of priorities || []) for (const id of tileParents(key))
            if (budgetedRoads.has(id)) selected.add(id);
        return selected;
    }

    function acceptRoadRefresh(message, completed) {
        if (completed.key !== wanted) return;
        if (message.version && message.version !== version) loadedUntil = 0;
        const relevant = priorityRoadTiles(details.viewPriority);
        for (const id of completed.targets) {
            if (!relevant.has(id)) continue;
            const covered = roadCoverage.get(id);
            const kinds = completed.kinds;
            roadCoverage.set(id, covered ? Array.from(new Set(covered.concat(kinds))) : kinds);
        }
        if (message.version !== version || !Array.isArray(message.roadTiles)) return;
        let changed = false;
        for (const [id, lines, , slice] of message.roadTiles) {
            if (!relevant.has(id) || !completed.targets.includes(id) || !lines.length) continue;
            const old = tiles.get(id);
            if (old && old.roads.length && (old.completeRoads || slice || message.incomplete)) continue;
            const kinds = new Set(lines.map(line => line[0]));
            const retained = old ? old.roads.filter(road => !kinds.has(road.kind)) : [];
            const roads = retained.concat(lines.map(line => unpack(line, true)));
            const options = { viewRoads: true, roadSlice: true, completeRoads: false, complete: false };
            storeTile(id, old, roads, old ? old.terrain : [], old && old.verifiedTerrainKinds, options);
            changed = true;
        }
        if (!changed) return;
        if (retainNames(waterNames, message.waterNames, maxWaterNames)) nameRevision++;
        trimTiles();
        baseChanged();
        onChange();
    }
    function finishModelRequest() {
        if (modelPending) clearTimeout(modelPending.timeout);
        modelPending = undefined;
    }

    function retryDeferredModels(request) {
        if (request.initial && request.key === wanted && deferredModelWindow === wanted)
            modelRetryAt = latestAt + 5000;
    }

    function usesCachedModels(message) {
        return message.modelsUnchanged === true && modelSignature !== undefined && message.modelSignature === modelSignature;
    }

    function acceptModels(message, view) {
        if (usesCachedModels(message)) {
            modelView = view;
            modelsLimited = message.modelsLimited === true;
            return false;
        }
        if (!Array.isArray(message.models)) return false;
        modelView = view;
        if (message.modelsIncomplete && models.length) return false;
        modelsLimited = message.modelsLimited === true;
        if (message.modelSignature !== undefined && message.modelSignature === modelSignature) return false;
        modelSignature = message.modelSignature;
        models = message.models;
        modelRevision++;
        return true;
    }

    function acceptTerrain(message) {
        if (message.terrainOnly !== true || message.version !== version || !Array.isArray(message.tiles)) return;
        let changed = false;
        const relevant = new Set(currentKeys);
        for (const [id, , meshes, , , retained, coverFallback] of message.tiles) {
            if (!relevant.has(id)) continue;
            const old = tiles.get(id);
            if (Array.isArray(retained) && retained.some(kind => !old || !old.verifiedTerrainKinds || !old.verifiedTerrainKinds.has(kind)))
                loadedUntil = Math.min(loadedUntil, latestAt + 5000);
            const cover = Array.isArray(coverFallback) ? coverFallback : undefined;
            if (!meshes.length && !(old && cover)) continue;
            const { terrain, verifiedTerrainKinds } = mergeMainTerrain(old, meshes, true);
            if (storeTile(id, old, old ? old.roads : [], terrain, verifiedTerrainKinds,
                { complete: true, viewRoads: true, coverFallback: cover })) changed = true;
        }
        if (changed) { trimTiles(); baseChanged(); onChange(); }
    }

    function releaseTerrain(seq) {
        if (child && child.connected !== false) child.send({ releaseTerrain: seq }, () => {});
    }

    function cancelTerrainFill() {
        if (terrainFill) releaseTerrain(terrainFill.seq);
        terrainFill = undefined;
        if (pending && pending.terrainOnly) {
            clearTimeout(pending.timeout);
            pending = undefined;
        }
    }

    function stop(keepTiles) {
        terrainFill = undefined;
        const previous = child;
        child = namesOwner = routingOwner = routingNameOwner = undefined;
        if (pending) clearTimeout(pending.timeout);
        pending = poiPending = placedPoiCentre = undefined;
        nextPoiAt = 0;
        finishModelRequest();
        deferredModelWindow = undefined;
        modelRetryAt = 0;
        if (previous) previous.kill();
        if (!keepTiles) {
            tiles = new Map();
            cachedVertices = 0;
            models = [];
            modelView = attemptedModelView = modelSignature = undefined;
            modelsLimited = false;
            nextModelAt = 0;
            relief = [];
            reliefSignature = undefined;
            mapNames = [];
            roadNames.clear();
            waterNames.clear();
            junctionPoints.clear();
            routingJunctions.clear();
            localPois = [];
            routing = [];
            routingReplaced = new Map();
            routingCrossings = [];
            mainLineSelections.clear();
            mainNames = mainJunctionNames = undefined;
            routingRevision = confirmedRoutingWindow = undefined;
            nameOwners.clear();
            namesSeq = poiSeq = 0;
            version = undefined;
            loaded = '';
            terrainFilledKey = undefined;
            missingLineTiles.clear();
            budgetedRoads.clear();
            roadCoverage.clear();
            nextRoadAt = 0;
            state = 'waiting';
            retryAt = 0;
            baseChanged();
        }
    }

    function acceptPois(message, centre, at) {
        let points = Array.isArray(message.localPois) ? message.localPois : [];
        const incomplete = message.incompletePoiKeys, poiKeys = details.poiKeys;
        const unread = poiKeys && Array.isArray(incomplete) && incomplete.length <= poiKeys.length ?
            new Set(incomplete.filter(key => poiKeys.includes(key))) : undefined;
        const protectedSites = poiKeys && Array.isArray(message.pendingProtectedSites) &&
            message.pendingProtectedSites.length ? new Set(message.pendingProtectedSites) : undefined;
        if (unread && unread.size || protectedSites) {
            loadedUntil = Math.min(loadedUntil, at + 5000);
            const { poiCell, nearestPois } = require('./navigation-nds-pois');
            const received = new Set(points.map(point => point.id));
            const retained = localPois.filter(point => {
                if (received.has(point.id)) return false;
                const cell = poiCell(point);
                return unread && unread.has(cell) ||
                    protectedSites && point.outdoor === 'reserve' && protectedSites.has(point.id) && poiKeys.includes(cell);
            });
            if (retained.length) points = nearestPois(points.concat(retained), centre);
        }
        localPois = points;
    }

    function ownsLabels(message) {
        return namesOwner && namesOwner.key === wanted && namesOwner.seq === message.seq && message.version === version;
    }

    function acceptInitialPois(message) {
        acceptPois(message, namesOwner.poiCentre || details.roadNameCentre, namesOwner.now);
        placedPoiCentre = namesOwner.poiCentre;
        poiPending = undefined;
        poiSeq = message.seq;
    }

    function open(now) {
        let current;
        try { current = start(); }
        catch (_) { state = 'unavailable'; retryAt = now + 5000; return; }
        child = current;
        function failure() {
            if (child !== current) return;
            retryAt = now + 5000;
            state = 'unavailable';
            stop(true);
            onChange();
        }
        current.on('error', failure);
        current.on('exit', failure);
        current.on('disconnect', failure);
        current.on('message', message => {
            if (current !== child || !message) return;
            const routingRoads = Array.isArray(message.routingRoads);
            if (routingRoads || message.routingIncomplete || message.routingUnchanged === true) {
                if (routingOwner && routingOwner.key === wanted && routingOwner.seq === message.seq &&
                    message.version === version) {
                    if (message.routingIncomplete) loadedUntil = Math.min(loadedUntil, routingOwner.now + 5000);
                    // The ordered keys determine both the clipped window and the detail cells the worker reads.
                    const keepConfirmed = message.routingIncomplete && confirmedRoutingWindow === routingOwner.roadWindow;
                    if (routingRoads && !keepConfirmed) {
                        confirmedRoutingWindow = message.routingIncomplete ? undefined : routingOwner.roadWindow;
                        routingNameOwner = routingOwner;
                        routingRevision = Number.isSafeInteger(message.routingRevision) ? message.routingRevision : undefined;
                        const crossings = Array.isArray(message.crossings) ? message.crossings : [];
                        const changed = routing.length || message.routingRoads.length || routingCrossings.length || crossings.length;
                        routing = message.routingRoads.map(line => unpack(line, true));
                        routingReplaced = routing.length ? replacedRoads(message.routingReplaced) : new Map();
                        routingCrossings = crossings;
                        if (!routing.length && routingJunctions.size) routingJunctions = new Map();
                        if (changed) { revision++; onChange(); }
                    } else if (message.routingUnchanged === true) {
                        if (routingRevision !== undefined && message.routingRevision === routingRevision) {
                            if (!message.routingIncomplete) confirmedRoutingWindow = routingOwner.roadWindow;
                            routingNameOwner = routingOwner;
                        } else {
                            routingRevision = undefined;
                            loadedUntil = Math.min(loadedUntil, routingOwner.now + 5000);
                        }
                    }
                    routingOwner = undefined;
                }
                return;
            }
            if (Array.isArray(message.routingNames)) {
                if (routingNameOwner && routingNameOwner.key === wanted && routingNameOwner.seq === message.seq &&
                    message.version === version) {
                    routingNameOwner = undefined;
                    const textsChanged = retainNames(roadNames, message.routingNames, maxRoadNames);
                    const ownersChanged = retainNames(nameOwners, message.nameOwners, maxNameOwners);
                    const nextJunctions = updateJunctionPoints(routingJunctions, message.routingLabelJunctions);
                    const junctionsChanged = nextJunctions !== routingJunctions;
                    routingJunctions = nextJunctions;
                    if (textsChanged || ownersChanged) nameRevision++;
                    if (textsChanged || ownersChanged || junctionsChanged) onChange();
                }
                return;
            }
            if (message.poiData === true) {
                if (ownsLabels(message) && message.seq > poiSeq && Array.isArray(message.localPois)) {
                    acceptInitialPois(message);
                    onChange();
                }
                return;
            }
            if (Array.isArray(message.mapNames)) {
                if (ownsLabels(message) && message.seq > namesSeq) {
                    mapNames = message.mapNames;
                    const streetsChanged = retainNames(roadNames, message.roadNames, maxRoadNames);
                    const waterChanged = retainNames(waterNames, message.waterNames, maxWaterNames);
                    const nextJunctions = updateJunctionPoints(junctionPoints, message.labelJunctions);
                    if (streetsChanged || waterChanged) nameRevision++;
                    junctionPoints = nextJunctions;
                    if (message.seq > poiSeq && Array.isArray(message.localPois)) acceptInitialPois(message);
                    namesSeq = message.seq;
                    onChange();
                }
                return;
            }
            if (message.poiRefresh === true) {
                if (!poiPending || message.seq !== poiPending.seq) return;
                const completed = poiPending;
                poiPending = undefined;
                if (completed.key !== wanted || message.baseSeq !== poiSeq || message.baseSeq !== completed.baseSeq ||
                    message.version !== version) return;
                // The worker has moved on from this source. Its next full result will supply another centre.
                if (!Array.isArray(message.localPois)) {
                    placedPoiCentre = undefined;
                    return;
                }
                const previous = localPois;
                acceptPois(message, completed.centre, completed.now);
                placedPoiCentre = completed.centre;
                if (previous.length === localPois.length && previous.every((point, index) => point.id === localPois[index].id))
                    localPois = previous;
                else onChange();
                return;
            }
            if (message.modelRefresh === true) {
                if (!modelPending || message.seq !== modelPending.seq) return;
                const completed = modelPending;
                finishModelRequest();
                if (completed.key === wanted && loaded === wanted && message.version === version &&
                    completed.modelView === details.modelView) {
                    if (completed.initial) {
                        if (!message.modelsIncomplete && (Array.isArray(message.models) || usesCachedModels(message)))
                            deferredModelWindow = undefined;
                        else retryDeferredModels(completed);
                    }
                    if (acceptModels(message, completed.modelView)) onChange();
                }
                return;
            }
            if (!pending || message.seq !== pending.seq) return;
            const completed = pending;
            const preview = message.basePreview === true;
            if (preview) {
                if (!completed.previewBase || completed.previewed || completed.key !== wanted ||
                    !message.incomplete || !Array.isArray(message.tiles)) return;
                completed.previewed = true;
            } else {
                clearTimeout(completed.timeout);
                pending = undefined;
            }
            if (completed.terrainOnly) {
                if (completed.key === wanted) acceptTerrain(message);
                return;
            }
            if (completed.targets) {
                if (completed.key === undefined) return;
                if (message.roadRefresh) acceptRoadRefresh(message, completed);
                if (completed.key !== wanted) request(latestIds, latestAt);
                return;
            }
            const stale = completed.key !== wanted;
            // The worker can also return coarser tiles shared by the two windows.
            // Decide what is useful before converting a single coordinate.
            const useful = stale ? new Set(currentKeys) : null;
            if (stale && (!Array.isArray(message.tiles) ||
                !message.tiles.some(tile => useful.has(tile[0]) && (tile[1].length || tile[2].length)))) {
                if (message.terrainPending === true) releaseTerrain(completed.seq);
                request(latestIds, latestAt);
                return;
            }
            if (message.unavailable || !Array.isArray(message.tiles)) {
                state = 'unavailable';
                retryAt = completed.now + 5000;
            } else {
                if (!preview) {
                    loaded = completed.key;
                    if (!stale) {
                        namesOwner = completed.names ? completed : undefined;
                        routingOwner = completed.viewRoads ? completed : undefined;
                        routingNameOwner = undefined;
                        budgetedRoads = new Set(completed.viewPriority ? message.tiles.filter(tile => tile[3]).map(tile => tile[0]) : []);
                        roadCoverage = new Map(Array.from(priorityRoadTiles(completed.viewPriority), key => [key, completed.lineKinds]));
                    }
                    loadedUntil = completed.now + (message.incomplete || message.reliefIncomplete ? 5000 : 60000);
                }
                let geometryChanged = message.version !== version;
                if (geometryChanged) {
                    missingLineTiles.clear();
                    terrainFilledKey = undefined;
                    tiles.clear();
                    cachedVertices = 0;
                    models = [];
                    modelView = attemptedModelView = modelSignature = deferredModelWindow = undefined;
                    modelsLimited = false;
                    modelRetryAt = 0;
                    finishModelRequest();
                    relief = [];
                    reliefSignature = undefined;
                    mapNames = [];
                    roadNames.clear();
                    waterNames.clear();
                    junctionPoints.clear();
                    routingJunctions.clear();
                    localPois = [];
                    routing = [];
                    routingReplaced = new Map();
                    routingCrossings = [];
                    mainLineSelections.clear();
                    mainNames = mainJunctionNames = undefined;
                    routingRevision = confirmedRoutingWindow = undefined;
                    nameOwners.clear();
                    namesSeq = poiSeq = 0;
                    version = message.version;
                }
                if (preview && Array.isArray(message.previewRoads)) {
                    routing = message.previewRoads.map(line => unpack(line, true));
                    routingReplaced = routing.length ? replacedRoads(message.routingReplaced) : new Map();
                    routingCrossings = Array.isArray(message.crossings) ? message.crossings : [];
                    geometryChanged = true;
                }
                if (!preview && !stale && completed.models) {
                    if (completed.deferModels && message.modelsDeferred === true) {
                        deferredModelWindow = completed.key;
                        attemptedModelView = undefined;
                        modelRetryAt = 0;
                    } else {
                        deferredModelWindow = undefined;
                        acceptModels(message, completed.modelView);
                    }
                }
                if (!preview && !stale && completed.relief && !message.reliefIncomplete && Array.isArray(message.relief) &&
                    (reliefSignature === undefined || message.reliefSignature !== reliefSignature)) {
                    if (!unpackReliefMeshes) unpackReliefMeshes = require('./navigation-relief-packet').unpackReliefMeshes;
                    const prepared = unpackReliefMeshes(message.relief);
                    if (prepared) {
                        relief = prepared;
                        reliefSignature = message.reliefSignature;
                        geometryChanged = true;
                    } else loadedUntil = completed.now + 5000;
                }
                const incompleteLines = completed.viewRoads && Array.isArray(message.incompleteLineTiles) &&
                    new Set(message.incompleteLineTiles);
                if (!stale && completed.viewRoads) {
                    const next = incompleteLines || new Set();
                    if (next.size !== missingLineTiles.size || Array.from(next).some(id => !missingLineTiles.has(id)))
                        geometryChanged = true;
                    missingLineTiles = next;
                }
                const incompleteTerrain = completed.viewRoads && message.incomplete && Array.isArray(message.incompleteTiles) &&
                    new Set(message.incompleteTiles);
                const replacePreview = !preview && completed.previewed;
                for (const [id, lines, meshes, roadSlice, roadSignature, retainedTerrain, coverFallback] of message.tiles) {
                    if (useful && !useful.has(id)) continue;
                    const old = tiles.get(id);
                    if (Array.isArray(retainedTerrain) && retainedTerrain.some(kind =>
                        !old || !old.verifiedTerrainKinds || !old.verifiedTerrainKinds.has(kind)))
                        loadedUntil = Math.min(loadedUntil, completed.now + 5000);
                    const cover = Array.isArray(coverFallback) ? coverFallback : undefined;
                    if (!lines.length && !meshes.length && !roadSignature && !(old && cover)) continue;
                    // A partial reply can omit either group. Keep geometry
                    // already decoded for the same map product.
                    const complete = !message.incomplete && !stale;
                    const replace = (complete || replacePreview) && old && !old.complete;
                    const windowChanged = !stale && (roadSlice || old && old.roadSlice);
                    // A main-map packet may cut a tile to stay within its road budget.
                    // Keep the full network already available for this map product.
                    const samePacket = old && roadSignature && roadSignature === old.roadSignature;
                    if (roadSignature && !lines.length && !samePacket) {
                        loadedUntil = Math.min(loadedUntil, completed.now + 5000);
                        if (!meshes.length) continue;
                    }
                    const signature = lines.length || samePacket ? roadSignature : undefined;
                    const linesComplete = complete || !stale && incompleteLines && !incompleteLines.has(id);
                    const completeRoads = completed.viewRoads && linesComplete && (lines.length > 0 || samePacket) && !roadSlice;
                    const keepRoads = old && (completed.viewRoads && (!lines.length || samePacket) || old.roads.length &&
                        (old.completeRoads || !lines.length || !(replace || windowChanged || completeRoads)));
                    const roads = keepRoads ? old.roads : lines.map(line => unpack(line, true));
                    const completeTerrain = complete || !stale && incompleteTerrain && !incompleteTerrain.has(id);
                    const { terrain, verifiedTerrainKinds } = completed.viewRoads ? mergeMainTerrain(old, meshes, completeTerrain, replacePreview) : {
                        terrain: old && old.terrain.length && !(replace && meshes.length) ? old.terrain : unpackTerrain(meshes, false)
                    };
                    if (storeTile(id, old, roads, terrain, verifiedTerrainKinds,
                        { complete, completeRoads, roadSlice, viewRoads: completed.viewRoads, roadSignature: signature,
                            coverFallback: completeTerrain ? cover : undefined })) geometryChanged = true;
                }
                const trimmed = trimTiles();
                state = tiles.size ? 'ready' : 'unavailable';
                if (!completed.viewRoads || geometryChanged || trimmed) baseChanged();
                if (message.terrainPending === true) {
                    if (!stale && completed.progressiveTerrain && !message.incomplete && cachedVertices &&
                        cachedVertices + terrainPacketBudget <= maxCachedVertices && terrainFilledKey !== completed.key)
                        terrainFill = { key: completed.key, seq: completed.seq, drawn: false };
                    else releaseTerrain(completed.seq);
                }
            }
            if (stale) request(latestIds, latestAt);
            onChange();
        });
        return current;
    }

    function request(ids, now) {
        const fill = details.progressiveTerrain && terrainFill && terrainFill.drawn && terrainFill.key === wanted &&
            cachedVertices + terrainPacketBudget <= maxCachedVertices ? terrainFill : undefined;
        if (pending || now < retryAt || (wanted === loaded && now < loadedUntil && !fill)) return;
        const worker = child || open(now);
        if (!worker) return;
        if (fill) terrainFilledKey = wanted;
        terrainFill = undefined;
        const seq = ++sequence;
        const deferModels = !fill && details.viewRoads && details.models && !!details.modelCamera && modelSignature === undefined;
        const previewBase = !fill && !tiles.size && details.viewRoads && details.progressiveTerrain &&
            details.viewPriority && !!details.viewPriority.length;
        pending = { seq, key: wanted, now, terrainOnly: !!fill, models: details.models, modelView: details.modelView, deferModels, previewBase,
            relief: details.relief,
            viewRoads: details.viewRoads, roadWindow: details.viewRoads ? ids.join(',') : undefined,
            names: details.names, viewPriority: details.viewPriority, poiCentre: details.poiCentre,
            progressiveTerrain: details.progressiveTerrain,
            lineKinds: details.viewPriority && visibleLineKinds(details.viewZoom), timeout: setTimeout(() => {
            if (fill) { pending = undefined; return; }
            retryAt = now + 12000;
            state = 'unavailable';
            stop(true);
            onChange();
        }, fill ? 2200 : 6500) };
        const message = { seq, keys: ids };
        if (fill) message.terrainOnly = fill.seq;
        if (details.models) {
            message.models = true;
            if (details.modelCamera) {
                message.modelCamera = details.modelCamera;
                message.modelPackets = true;
                if (deferModels) message.deferModels = true;
            }
        }
        if (details.landCover) message.landCover = true;
        if (details.viewRoads) {
            message.viewRoads = true;
            if (details.progressiveTerrain) message.progressiveTerrain = true;
            if (previewBase) message.previewBase = true;
            if (routingRevision !== undefined) message.knownRouting = routingRevision;
            const knownRoads = [], knownTerrain = [];
            for (const key of currentKeys) {
                const tile = tiles.get(key);
                if (!tile) continue;
                if (tile.roadSignature) knownRoads.push([key, tile.roadSignature]);
                if (tile.verifiedTerrainKinds && tile.verifiedTerrainKinds.size)
                    knownTerrain.push([key, [...tile.verifiedTerrainKinds]]);
            }
            if (knownRoads.length) message.knownRoads = { version, entries: knownRoads };
            if (knownTerrain.length) message.knownTerrain = { version, entries: knownTerrain,
                spareVertices: Math.max(0, maxCachedVertices - cachedVertices) };
        }
        if (details.viewPriority) {
            message.viewPriority = details.viewPriority;
            message.viewZoom = details.viewZoom;
        }
        if (details.names) {
            message.names = true;
            if (details.viewRoads && details.poiKeys && details.poiKeys.length) message.splitPois = true;
        }
        if (details.regionalPlaces) message.regionalPlaces = true;
        if (details.roadNameCentre) message.roadNameCentre = details.roadNameCentre;
        if (details.roadNumbersOnly) message.roadNumbersOnly = true;
        if (details.poiKeys) message.poiKeys = details.poiKeys;
        if (details.poiCentre) message.poiCentre = details.poiCentre;
        if (details.relief) {
            message.relief = details.relief;
            if (reliefSignature !== undefined) message.knownRelief = { version, signature: reliefSignature };
        }
        worker.send(message, error => {
            if (error && child === worker && pending && pending.seq === seq) {
                if (fill) { clearTimeout(pending.timeout); pending = undefined; return; }
                retryAt = now + 5000;
                state = 'unavailable';
                stop(true);
                onChange();
            }
        });
    }

    function requestRoads(ids, now) {
        if (!child || pending || modelPending || wanted !== loaded || now < nextRoadAt ||
            !budgetedRoads.size || !details.viewPriority || !Number.isFinite(details.viewZoom)) return;
        const kinds = visibleLineKinds(details.viewZoom), targets = [];
        for (const key of priorityRoadTiles(details.viewPriority)) {
            const tile = tiles.get(key), covered = roadCoverage.get(key);
            if (tile && tile.completeRoads || covered && kinds.every(kind => covered.includes(kind))) continue;
            targets.push(key);
            if (targets.length >= 4) break;
        }
        if (!targets.length) return;
        const seq = ++sequence, owner = child;
        nextRoadAt = now + 800;
        function finish() {
            if (child !== owner || !pending || pending.seq !== seq) return;
            clearTimeout(pending.timeout);
            pending = undefined;
            if (wanted !== loaded) request(latestIds, latestAt);
        }
        pending = { seq, key: wanted, targets, kinds, timeout: setTimeout(() => {
            // A timed-out read can still own the auxiliary. Terminate it before
            // sending the next window, leaving its decoded tiles on screen.
            stop(true);
            loadedUntil = 0;
            retryAt = latestAt + 5000;
            onChange();
        }, 4000) };
        owner.send({ seq, version, keys: ids, roadTargets: targets, viewZoom: details.viewZoom,
            roadNameCentre: details.roadNameCentre }, error => { if (error) finish(); });
    }

    function requestModels(ids, now) {
        const { modelCamera, modelView: view } = details;
        const initial = deferredModelWindow !== undefined && deferredModelWindow === wanted;
        if (!child || pending && !(initial && pending.terrainOnly) || modelPending || wanted !== loaded ||
            !modelCamera || view === undefined || now < nextModelAt) return;
        if (!initial && (!modelsLimited || view === modelView)) return;
        const retry = initial && modelRetryAt > 0 && now >= modelRetryAt;
        if (view === attemptedModelView && !retry) return;
        const seq = ++sequence;
        attemptedModelView = view;
        modelRetryAt = 0;
        nextModelAt = now + 800;
        function fail() {
            if (!modelPending || modelPending.seq !== seq) return;
            retryDeferredModels(modelPending);
            finishModelRequest();
        }
        // The first selection still has the budget of the combined geometry request.
        modelPending = { seq, key: wanted, modelView: view, initial, timeout: setTimeout(fail, initial ? 6500 : 2200) };
        child.send({ seq, keys: ids, version, modelsOnly: true, modelPackets: true, modelCamera, modelSignature }, error => {
            if (error) fail();
        });
    }

    function requestPois(now) {
        if (poiPending) {
            if (now >= poiPending.until) poiPending = placedPoiCentre = undefined;
            return;
        }
        const centre = details.poiCentre;
        if (!child || !centre || !placedPoiCentre || !namesOwner || namesOwner.seq !== poiSeq || namesOwner.key !== wanted ||
            pending || loaded !== wanted || now < nextPoiAt) return;
        const dx = (centre[1] - placedPoiCentre[1] + 540e6) % 360e6 - 180e6;
        if (Math.hypot(centre[0] - placedPoiCentre[0], dx * Math.cos(centre[0] * Math.PI / 180e6)) <
            poiRefreshDistanceMicrodegrees) return;
        const seq = ++sequence;
        nextPoiAt = now + poiRefreshInterval;
        poiPending = { seq, key: wanted, baseSeq: poiSeq, centre, now, until: now + 2200 };
        child.send({ seq, keys: [], poisOnly: true, baseSeq: poiSeq, version, poiCentre: centre }, error => {
            if (error && poiPending && poiPending.seq === seq) poiPending = undefined;
        });
    }

    function update(ids, now, layers = {}) {
        const key = ids.slice().sort((a, b) => a - b).join(',') + (layers.models ? ':models' : '') + (layers.landCover ? ':cover' : '') +
            (layers.regionalPlaces ? ':regional-places' : layers.names ? ':names' : '') +
            (layers.roadNameCentre ? ':roads:' + layers.roadNameCentre.join(',') : '') +
            (layers.roadNumbersOnly ? ':numbers-only' : '') +
            (layers.poiKeys ? ':poi:' + layers.poiKeys.slice().sort((a, b) => a - b).join(',') : '') +
            (layers.viewRoads ? ':view-roads' : '') + (layers.relief ? ':relief:' + layers.relief.slice().sort((a, b) => a - b).join(',') : '');
        if (key !== wanted) {
            wanted = key;
            poiPending = undefined;
            deferredModelWindow = undefined;
            modelRetryAt = 0;
            cancelTerrainFill();
            terrainFilledKey = undefined;
            attemptedModelView = undefined;
            const floor = layers.viewRoads ? 7 : 9;
            currentKeys = Array.from(new Set([].concat(...ids.map(id => tileParents(id, floor))))).reverse();
        }
        details = layers;
        latestIds = ids;
        latestAt = now;
        request(ids, now);
        requestModels(ids, now);
        requestRoads(ids, now);
        requestPois(now);
    }

    function selectTiles(ids, field, minimumLevel, includeAncestors) {
        const selection = new Map();
        for (const id of ids) {
            for (const key of tileParents(id, minimumLevel)) {
                const tile = tiles.get(key);
                if (!tile || !tile[field] || !tile[field].length) continue;
                selection.set(key, tile);
                // A detailed tile with only auxiliary lines does not replace
                // the street network in its parent.
                if (!includeAncestors && (field !== 'roads' || tile.hasRoadNetwork)) break;
            }
        }
        return Array.from(selection.values());
    }

    function hasLines(tile, field) {
        return tile && tile[field] && tile[field].length && (field !== 'roads' || tile.hasRoadNetwork);
    }

    function missingPart(ancestry, tile, field) {
        for (const id of ancestry) {
            const detail = tiles.get(id);
            if (detail && detail.completeRoads) return false;
            if (!missingLineTiles.has(id)) continue;
            const corners = tileCorners(id);
            const [x, y] = world(corners[0], 0), [right, bottom] = world(corners[3], 0);
            const box = { x, y, w: right - x, h: bottom - y };
            for (const line of tile[field]) {
                if (field === 'roads' && !visibleRoad(line)) continue;
                const [left, top, maxX, maxY] = line.bounds;
                if (left > right || maxX < x || top > bottom || maxY < y) continue;
                for (let i = 1; i < line.points.length; i++) {
                    if (clipSegment(line.points[i - 1].mercator, line.points[i].mercator, box)) return true;
                }
            }
        }
        return false;
    }

    function cachedRegionalLines(ids, field, floor = 9) {
        const regions = new Map(), held = new Set();
        for (const id of ids) {
            const ancestry = tileParents(id, floor), parent = ancestry.pop(), tile = tiles.get(parent);
            if (held.has(parent) || !hasLines(tile, field)) continue;
            if (missingLineTiles.size && missingPart(ancestry, tile, field)) held.add(parent);
            if (regions.get(parent) !== false)
                regions.set(parent, !ancestry.some(key => hasLines(tiles.get(key), field)));
        }
        // Keep one continuous representation per layer and region until the
        // geometry through the unconfirmed part is available.
        return Array.from(regions).filter(([id, fallback]) => fallback || held.has(id)).map(([id]) => id);
    }

    function replacePartialRegionalRoads(covered, ids, regionalLevel) {
        const partial = new Map();
        for (const id of covered)
            if (missingLineTiles.has(id) && !tiles.get(id).completeRoads) partial.set(id, 0);
        if (!partial.size) return;
        // The next BMD level divides each regional cell into a 4×4 grid.
        // Replace the whole network together so simplification cannot split a road at a seam.
        for (const id of ids) {
            const tile = tiles.get(id);
            if (!tile || tile.level !== regionalLevel + 2 || !tile.completeRoads || !tile.hasRoadNetwork) continue;
            const [, parent] = tileParents(id, regionalLevel);
            if (partial.has(parent)) partial.set(parent, partial.get(parent) + 1);
        }
        for (const [id, count] of partial) if (count === 16) covered.delete(id);
    }

    function holdLocalRoads(ids, selected, minimumLevel) {
        const held = new Map();
        for (const id of ids) {
            const ancestry = tileParents(id, minimumLevel);
            for (let index = 1; index < ancestry.length; index++) {
                const parent = tiles.get(ancestry[index]);
                if (!parent || !parent.completeRoads || !parent.hasRoadNetwork) continue;
                if (missingPart(ancestry.slice(0, index), parent, 'roads')) {
                    held.set(parent.id, parent);
                    break;
                }
            }
        }
        if (!held.size) return selected;
        const network = new Map(selected.map(tile => [tile.id, tile]));
        for (const [id, tile] of held) network.set(id, tile);
        // Keep roads through the affected cell in one representation until
        // the detailed read finishes, without touching neighboring parents.
        return Array.from(network.values()).filter(tile =>
            !tileParents(tile.id, minimumLevel).slice(1).some(id => held.has(id)));
    }

    function selectLines(ids, field, minimumLevel, includeAncestors = false) {
        const overview = ids.some(id => tileOrigin(id).level === 7);
        const regionalLevel = overview ? 7 : 9;
        if (overview) minimumLevel = 9;
        let regional = ids.filter(id => tileOrigin(id).level === regionalLevel);
        const regionalView = regional.length > 0;
        if (!regional.length && details.viewRoads && minimumLevel > 9) regional = cachedRegionalLines(ids, field);
        const covered = new Set(regional.filter(id => hasLines(tiles.get(id), field)));
        if (regionalView && details.viewRoads && field === 'roads' && missingLineTiles.size)
            replacePartialRegionalRoads(covered, ids, regionalLevel);
        const detail = regional.length ? ids.filter(id => {
            const parents = tileParents(id, regionalLevel);
            return parents.length > 1 && !covered.has(parents[parents.length - 1]);
        }) : ids;
        let selected = selectTiles(detail, field, minimumLevel, includeAncestors);
        if (details.viewRoads && field === 'roads' && missingLineTiles.size)
            selected = holdLocalRoads(detail, selected, minimumLevel);
        selected = Array.from(covered, id => tiles.get(id)).concat(selected);
        if (overview || !details.viewRoads) return selected;
        const backing = new Set(cachedRegionalLines(ids, field, 7));
        if (!backing.size) return selected;
        // Reproject the cached overview until the same geographic area has a replacement.
        return Array.from(backing, id => tiles.get(id)).concat(selected.filter(tile =>
            !backing.has(tileParents(tile.id, 7).pop())));
    }

    function selectTerrain(ids) {
        if (ids.some(id => tileOrigin(id).level === 7)) return selectTiles(ids, 'terrain', 7, true);
        const selected = selectTiles(ids, 'terrain', 9, true);
        if (!details.viewRoads) return selected;
        const backing = new Set();
        for (const id of ids) {
            const ancestry = tileParents(id, 7), parent = ancestry.pop(), tile = tiles.get(parent);
            if (backing.has(parent) || !tile || !tile.terrain.length) continue;
            const covered = ancestry.some(key => {
                const detail = tiles.get(key), kinds = detail && detail.verifiedTerrainKinds;
                return kinds && (kinds.has('land') || kinds.has('sea'));
            });
            if (!covered) backing.add(parent);
        }
        return selected.concat(Array.from(backing, id => tiles.get(id)));
    }

    function view(ids) {
        let cached = views.get(ids);
        if (!cached || cached.revision !== revision) {
            cached = { revision };
            views.set(ids, cached);
        }
        return cached;
    }

    function linesFor(ids, field, minimumLevel, includeAncestors = false) {
        const cached = view(ids), key = includeAncestors ? 'ancestors' : field;
        if (cached[key]) return cached[key];
        const layers = selectLines(ids, field, minimumLevel, includeAncestors).map(tile => tile[field]);
        const showRouting = field === 'roads' && routing.length && details.viewRoads && ids.some(id => tileOrigin(id).level >= 13);
        if (showRouting) layers.push(routing);
        // A terrain or view update can retain the same line arrays in the same order.
        const previous = details.viewRoads && mainLineSelections.get(key);
        if (previous && sameItems(previous.layers, layers)) cached[key] = previous.lines;
        else {
            const lines = showRouting && routingReplaced.size ?
                [].concat(...layers.slice(0, -1)).filter(road => !hidesRoad(road, routingReplaced)).concat(routing) :
                [].concat(...layers);
            // Share the dash phase across unambiguous endpoints of the same ferry reference.
            cached[key] = field === 'ferries' ? joinNamedRoads(lines, ferry => ferry.nameKey) : lines;
            if (details.viewRoads) mainLineSelections.set(key, { layers, lines: cached[key] });
        }
        return cached[key];
    }

    return {
        update,
        roads(ids, includeAncestors = false) {
            return linesFor(ids, 'roads', 11, includeAncestors);
        },
        crossings: () => routingCrossings,
        railways(ids) {
            return linesFor(ids, 'railways', 11);
        },
        ferries(ids) {
            return linesFor(ids, 'ferries', 11);
        },
        watercourses(ids) {
            return linesFor(ids, 'watercourses', 11);
        },
        canals(ids) {
            return linesFor(ids, 'canals', 9);
        },
        terrain(ids) {
            const cached = view(ids);
            if (!cached.terrain) cached.terrain = selectTerrain(ids).sort((a, b) => a.level - b.level);
            return cached.terrain;
        },
        namedRoads(ids, clearJunctions) {
            if (!roadNames.size && !waterNames.size) return [];
            const cached = view(ids);
            if (!cached.names || cached.names.revision !== nameRevision) {
                const roads = this.roads(ids), ferries = this.ferries(ids);
                const watercourses = waterNames.size && this.watercourses(ids), canals = waterNames.size && this.canals(ids);
                const previous = details.viewRoads && mainNames;
                if (previous && previous.revision === nameRevision && previous.roads === roads && previous.ferries === ferries &&
                    previous.watercourses === watercourses && previous.canals === canals) cached.names = previous;
                else {
                    const named = [];
                    for (const road of roads) {
                        const { kind, points, bounds, structure } = road;
                        if (kind === 'ferry' || kind === 'watercourse' || kind === 'canalLine') continue;
                        const owner = nameOwners.get(road.nameOwnerKey);
                        const nameKey = road.nameKey || owner && owner[0], numberKey = road.numberKey || owner && owner[1];
                        const name = roadNames.get(nameKey);
                        const number = roadNames.get(numberKey);
                        if (name) named.push({ id: nameKey, text: name, kind, points, bounds, structure, numberKey });
                        if (number) named.push({ id: numberKey, text: number, kind, points, bounds, structure, shield: true });
                    }
                    for (const { kind, nameKey, points, bounds } of ferries) {
                        const name = roadNames.get(nameKey);
                        if (name) named.push({ id: nameKey, text: name, kind, points, bounds });
                    }
                    if (watercourses) named.push(...namedWater(watercourses.concat(canals), waterNames));
                    const labels = retainRoadLabels(previous && previous.labels, joinNamedRoads(named));
                    cached.names = { revision: nameRevision, roads, ferries, watercourses, canals, labels };
                    if (details.viewRoads) mainNames = cached.names;
                }
            }
            const names = cached.names;
            if (!clearJunctions || !junctionPoints.size && !routingJunctions.size) return names.labels;
            const context = names.junctions;
            if (!context || context.base !== junctionPoints || context.routing !== routingJunctions || context.crossings !== routingCrossings) {
                const labels = placeStreetJunctions(names.labels, junctionPoints, routingCrossings, endpointKey, routingJunctions);
                names.junctions = { base: junctionPoints, routing: routingJunctions, crossings: routingCrossings,
                    labels: retainRoadLabels(details.viewRoads && mainJunctionNames, labels) };
                if (details.viewRoads) mainJunctionNames = names.junctions.labels;
            }
            return names.junctions.labels;
        },
        mapNames: () => mapNames,
        localPois: () => localPois,
        models: () => models,
        modelRevision: () => modelRevision,
        terrainDrawn() {
            const fill = terrainFill;
            if (!fill || fill.drawn || fill.key !== wanted || loaded !== wanted) return;
            fill.drawn = true;
            // Return the base frame to the renderer before sending more data.
            setImmediate(() => {
                if (terrainFill === fill) request(latestIds, latestAt);
            });
        },
        hideView() {
            poiPending = undefined;
            cancelTerrainFill();
            if (pending) pending.progressiveTerrain = pending.previewBase = false;
            if (modelPending) {
                modelPending.key = undefined;
                attemptedModelView = undefined;
            }
            if (pending && pending.targets) pending.key = undefined;
        },
        relief: () => relief,
        previewOnly: () => !loaded && !!tiles.size,
        status: () => state, loading: () => !!pending, revision: () => revision, baseRevision: () => baseRevision,
        suspend: () => stop(true), close: () => stop(false)
    };
}

module.exports = { createMapLoader };
