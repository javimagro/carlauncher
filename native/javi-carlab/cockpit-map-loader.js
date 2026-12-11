'use strict';

const path = require('path');
const { fork } = require('child_process');
const { tileOrigin, tileParents, tileCorners, buildingTerrainKinds } = require('./cockpit-nds-tiles');
const { world } = require('./navigation-map');
const { joinNamedRoads } = require('./navigation-map-roads');

const maxRoadNames = 768;
const maxNameOwners = 144;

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

function mergeMainTerrain(old, meshes, complete) {
    const terrain = old ? old.terrain : [];
    const verified = old && old.verifiedTerrainKinds || new Set();
    const existing = complete ? verified : new Set(terrain.map(mesh => mesh.kind));
    const incoming = meshes.filter(([kind]) => !existing.has(kind));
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
    let wanted = '', loaded = '', state = 'waiting', tiles = new Map(), revision = 0;
    let version, cachedVertices = 0, currentKeys = [], latestIds, latestAt;
    let models = [], relief = [], reliefSignature, unpackReliefMeshes, details = {}, mapNames = [], namesSeq = 0;
    let modelPending, modelView, attemptedModelView, modelSignature, modelsLimited = false;
    let modelRevision = 0, nextModelAt = 0;
    const roadNames = new Map(), nameOwners = new Map();
    let localPois = [], namesOwner, nameRevision = 0;
    let routingOwner, routingNameOwner, routing = [], routingCrossings = [];
    const views = new WeakMap();
    function finishModelRequest() {
        if (modelPending) clearTimeout(modelPending.timeout);
        modelPending = undefined;
    }

    function acceptModels(message, view) {
        if (message.modelsUnchanged === true && modelSignature !== undefined && message.modelSignature === modelSignature) {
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

    function stop(keepTiles) {
        const previous = child;
        child = namesOwner = routingOwner = routingNameOwner = undefined;
        if (pending) clearTimeout(pending.timeout);
        pending = undefined;
        finishModelRequest();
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
            localPois = [];
            routing = [];
            routingCrossings = [];
            nameOwners.clear();
            namesSeq = 0;
            version = undefined;
            loaded = '';
            state = 'waiting';
            retryAt = 0;
            revision++;
        }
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
            if (routingRoads || message.routingIncomplete) {
                if (routingOwner && routingOwner.key === wanted && routingOwner.seq === message.seq &&
                    message.version === version) {
                    if (message.routingIncomplete) loadedUntil = Math.min(loadedUntil, routingOwner.now + 5000);
                    if (routingRoads) {
                        routingNameOwner = routingOwner;
                        routing = message.routingRoads.map(line => unpack(line, true));
                        routingCrossings = Array.isArray(message.crossings) ? message.crossings : [];
                        revision++;
                        onChange();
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
                    if (textsChanged || ownersChanged) {
                        nameRevision++;
                        onChange();
                    }
                }
                return;
            }
            if (Array.isArray(message.mapNames)) {
                if (namesOwner && namesOwner.key === wanted && namesOwner.seq === message.seq &&
                    message.version === version && message.seq > namesSeq) {
                    mapNames = message.mapNames;
                    if (retainNames(roadNames, message.roadNames, maxRoadNames)) nameRevision++;
                    localPois = Array.isArray(message.localPois) ? message.localPois : [];
                    namesSeq = message.seq;
                    onChange();
                }
                return;
            }
            if (message.modelRefresh === true) {
                if (!modelPending || message.seq !== modelPending.seq) return;
                const completed = modelPending;
                finishModelRequest();
                if (completed.key === wanted && loaded === wanted && message.version === version &&
                    completed.modelView === details.modelView && acceptModels(message, completed.modelView)) onChange();
                return;
            }
            if (!pending || message.seq !== pending.seq) return;
            const completed = pending;
            clearTimeout(completed.timeout);
            pending = undefined;
            const stale = completed.key !== wanted;
            // The worker can also return coarser tiles shared by the two windows.
            // Decide what is useful before converting a single coordinate.
            const useful = stale ? new Set(currentKeys) : null;
            if (stale && (!Array.isArray(message.tiles) ||
                !message.tiles.some(tile => useful.has(tile[0]) && (tile[1].length || tile[2].length)))) {
                request(latestIds, latestAt);
                return;
            }
            if (message.unavailable || !Array.isArray(message.tiles)) {
                state = 'unavailable';
                retryAt = completed.now + 5000;
            } else {
                loaded = completed.key;
                if (!stale) {
                    namesOwner = completed.names ? completed : undefined;
                    routingOwner = completed.viewRoads ? completed : undefined;
                    routingNameOwner = undefined;
                }
                loadedUntil = completed.now + (message.incomplete || message.reliefIncomplete ? 5000 : 60000);
                if (message.version !== version) {
                    tiles.clear();
                    cachedVertices = 0;
                    models = [];
                    modelView = attemptedModelView = modelSignature = undefined;
                    modelsLimited = false;
                    finishModelRequest();
                    relief = [];
                    reliefSignature = undefined;
                    mapNames = [];
                    roadNames.clear();
                    localPois = [];
                    routing = [];
                    routingCrossings = [];
                    nameOwners.clear();
                    namesSeq = 0;
                    version = message.version;
                }
                if (!stale && completed.models) acceptModels(message, completed.modelView);
                if (!stale && completed.relief && !message.reliefIncomplete && Array.isArray(message.relief) &&
                    (reliefSignature === undefined || message.reliefSignature !== reliefSignature)) {
                    if (!unpackReliefMeshes) unpackReliefMeshes = require('./navigation-relief-packet').unpackReliefMeshes;
                    const prepared = unpackReliefMeshes(message.relief);
                    if (prepared) {
                        relief = prepared;
                        reliefSignature = message.reliefSignature;
                    } else loadedUntil = completed.now + 5000;
                }
                for (const [id, lines, meshes, roadSlice] of message.tiles) {
                    if ((useful && !useful.has(id)) || (!lines.length && !meshes.length)) continue;
                    const old = tiles.get(id);
                    // A partial reply can omit either group. Keep geometry
                    // already decoded for the same map product.
                    const complete = !message.incomplete && !stale;
                    const replace = complete && old && !old.complete;
                    const windowChanged = !stale && (roadSlice || old && old.roadSlice);
                    // A main-map packet may cut a tile to stay within its road budget.
                    // Keep the full network already available for this map product.
                    const completeRoads = completed.viewRoads && complete && lines.length > 0 && !roadSlice;
                    const keepRoads = old && old.roads.length &&
                        (old.completeRoads || !lines.length || !(replace || windowChanged || completeRoads));
                    const roads = keepRoads ? old.roads : lines.map(line => unpack(line, true));
                    const { terrain, verifiedTerrainKinds } = completed.viewRoads ? mergeMainTerrain(old, meshes, complete) : {
                        terrain: old && old.terrain.length && !(replace && meshes.length) ? old.terrain : unpackTerrain(meshes, false)
                    };
                    const corners = old && terrain === old.terrain ? old.corners : terrain.some(mesh => mesh.kind === 'land') ?
                        (old && old.corners.length ? old.corners :
                            tileCorners(id).map(coordinate => ({ mercator: world(coordinate, 0) }))) : [];
                    const vertices = roads.concat(terrain).reduce((sum, feature) => sum + feature.points.length, 0);
                    if (old) { tiles.delete(id); cachedVertices -= old.vertices; }
                    const sameRoads = old && roads === old.roads;
                    tiles.set(id, { roads, terrain, level: tileOrigin(id).level, corners, vertices,
                        verifiedTerrainKinds,
                        railways: sameRoads ? old.railways : completed.viewRoads && roads.filter(road => road.kind === 'rail'),
                        watercourses: sameRoads ? old.watercourses : completed.viewRoads && roads.filter(road => road.kind === 'watercourse'),
                        canals: sameRoads ? old.canals : completed.viewRoads && roads.filter(road => road.kind === 'canalLine'),
                        ferries: sameRoads ? old.ferries : completed.viewRoads && roads.filter(road => road.kind === 'ferry'),
                        hasRoadNetwork: sameRoads ? old.hasRoadNetwork :
                            roads.some(road => road.kind !== 'road' && road.kind !== 'rail' &&
                                road.kind !== 'watercourse' && road.kind !== 'canalLine' && road.kind !== 'minorAccess' && road.kind !== 'ferry'),
                        roadSlice: roads === (old && old.roads) ? old.roadSlice : !!roadSlice,
                        completeRoads: keepRoads ? old.completeRoads : completeRoads,
                        complete: complete || old && old.complete });
                    cachedVertices += vertices;
                }
                // Discard distant and prefetched tiles before those in use.
                for (const key of currentKeys) {
                    const tile = tiles.get(key);
                    if (tile) { tiles.delete(key); tiles.set(key, tile); }
                }
                while (tiles.size > 112 || cachedVertices > 114000) {
                    const key = tiles.keys().next().value;
                    cachedVertices -= tiles.get(key).vertices;
                    tiles.delete(key);
                }
                state = tiles.size ? 'ready' : 'unavailable';
                revision++;
            }
            if (stale) request(latestIds, latestAt);
            onChange();
        });
        return current;
    }

    function request(ids, now) {
        if (pending || now < retryAt || (wanted === loaded && now < loadedUntil)) return;
        const worker = child || open(now);
        if (!worker) return;
        const seq = ++sequence;
        pending = { seq, key: wanted, now, models: details.models, modelView: details.modelView, relief: details.relief,
            viewRoads: details.viewRoads, names: details.names, timeout: setTimeout(() => {
            retryAt = now + 12000;
            state = 'unavailable';
            stop(true);
            onChange();
        }, 6500) };
        const message = { seq, keys: ids };
        if (details.models) {
            message.models = true;
            if (details.modelCamera) {
                message.modelCamera = details.modelCamera;
                message.modelPackets = true;
            }
        }
        if (details.landCover) message.landCover = true;
        if (details.viewRoads) message.viewRoads = true;
        if (details.viewPriority) {
            message.viewPriority = details.viewPriority;
            message.viewZoom = details.viewZoom;
        }
        if (details.names) message.names = true;
        if (details.regionalPlaces) message.regionalPlaces = true;
        if (details.roadNameCentre) message.roadNameCentre = details.roadNameCentre;
        if (details.roadNumbersOnly) message.roadNumbersOnly = true;
        if (details.poiKeys) message.poiKeys = details.poiKeys;
        if (details.relief) {
            message.relief = details.relief;
            if (reliefSignature !== undefined) message.knownRelief = { version, signature: reliefSignature };
        }
        worker.send(message, error => {
            if (error && child === worker && pending && pending.seq === seq) {
                retryAt = now + 5000;
                state = 'unavailable';
                stop(true);
                onChange();
            }
        });
    }

    function requestModels(ids, now) {
        const { modelCamera, modelView: view } = details;
        if (!child || pending || modelPending || wanted !== loaded || !modelsLimited ||
            !modelCamera || view === undefined || view === modelView || view === attemptedModelView ||
            now < nextModelAt) return;
        const seq = ++sequence;
        attemptedModelView = view;
        nextModelAt = now + 800;
        modelPending = { seq, key: wanted, modelView: view, timeout: setTimeout(finishModelRequest, 2200) };
        child.send({ seq, keys: ids, version, modelsOnly: true, modelPackets: true, modelCamera, modelSignature }, error => {
            if (error && modelPending && modelPending.seq === seq) finishModelRequest();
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
            attemptedModelView = undefined;
            currentKeys = Array.from(new Set([].concat(...ids.map(id => tileParents(id))))).reverse();
        }
        details = layers;
        latestIds = ids;
        latestAt = now;
        request(ids, now);
        requestModels(ids, now);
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

    function selectLines(ids, field, minimumLevel, includeAncestors = false) {
        const regional = ids.filter(id => tileOrigin(id).level === 9);
        if (!regional.length) return selectTiles(ids, field, minimumLevel, includeAncestors);
        const covered = new Set(regional.filter(id => {
            const tile = tiles.get(id);
            return tile && tile[field] && tile[field].length && (field !== 'roads' || tile.hasRoadNetwork);
        }));
        const detail = ids.filter(id => {
            const parents = tileParents(id, 9);
            return parents.length > 1 && !covered.has(parents[parents.length - 1]);
        });
        return Array.from(covered, id => tiles.get(id)).concat(selectTiles(detail, field, minimumLevel, includeAncestors));
    }

    function view(ids) {
        let cached = views.get(ids);
        if (!cached || cached.revision !== revision) {
            cached = { revision };
            views.set(ids, cached);
        }
        return cached;
    }

    return {
        update,
        roads(ids, includeAncestors = false) {
            const cached = view(ids), key = includeAncestors ? 'ancestors' : 'roads';
            if (!cached[key]) {
                cached[key] = [].concat(...selectLines(ids, 'roads', 11, includeAncestors).map(tile => tile.roads));
                if (routing.length && details.viewRoads && ids.some(id => tileOrigin(id).level >= 13))
                    cached[key] = cached[key].concat(routing);
            }
            return cached[key];
        },
        crossings: () => routingCrossings,
        railways(ids) {
            const cached = view(ids);
            if (!cached.railways) cached.railways = [].concat(...selectLines(ids, 'railways', 11, false).map(tile => tile.railways));
            return cached.railways;
        },
        ferries(ids) {
            const cached = view(ids);
            if (!cached.ferries) cached.ferries = [].concat(...selectLines(ids, 'ferries', 11, false).map(tile => tile.ferries));
            return cached.ferries;
        },
        watercourses(ids) {
            const cached = view(ids);
            if (!cached.watercourses)
                cached.watercourses = [].concat(...selectLines(ids, 'watercourses', 11, false).map(tile => tile.watercourses));
            return cached.watercourses;
        },
        canals(ids) {
            const cached = view(ids);
            if (!cached.canals) cached.canals = [].concat(...selectLines(ids, 'canals', 9, false).map(tile => tile.canals));
            return cached.canals;
        },
        terrain(ids) {
            const cached = view(ids);
            if (!cached.terrain) cached.terrain = selectTiles(ids, 'terrain', 9, true).sort((a, b) => a.level - b.level);
            return cached.terrain;
        },
        namedRoads(ids) {
            if (!roadNames.size) return [];
            const cached = view(ids);
            if (cached.nameRevision !== nameRevision) {
                cached.nameRevision = nameRevision;
                const named = [];
                for (const road of this.roads(ids)) {
                    const { kind, points, bounds, structure } = road;
                    if (kind === 'ferry') continue;
                    const owner = nameOwners.get(road.nameOwnerKey);
                    const nameKey = road.nameKey || owner && owner[0], numberKey = road.numberKey || owner && owner[1];
                    const name = roadNames.get(nameKey);
                    const number = roadNames.get(numberKey);
                    if (name) named.push({ id: nameKey, text: name, kind, points, bounds, structure, numberKey });
                    if (number) named.push({ id: numberKey, text: number, kind, points, bounds, structure, shield: true });
                }
                for (const { kind, nameKey, points, bounds } of this.ferries(ids)) {
                    const name = roadNames.get(nameKey);
                    if (name) named.push({ id: nameKey, text: name, kind, points, bounds });
                }
                cached.namedRoads = joinNamedRoads(named);
            }
            return cached.namedRoads;
        },
        mapNames: () => mapNames,
        localPois: () => localPois,
        models: () => models,
        modelRevision: () => modelRevision,
        hideModels() {
            if (modelPending) {
                modelPending.key = undefined;
                attemptedModelView = undefined;
            }
        },
        relief: () => relief,
        status: () => state, loading: () => !!pending, revision: () => revision,
        suspend: () => stop(true), close: () => stop(false)
    };
}

module.exports = { createMapLoader };
