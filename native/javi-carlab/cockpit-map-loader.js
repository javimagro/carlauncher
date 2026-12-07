'use strict';

const path = require('path');
const { fork } = require('child_process');
const { tileOrigin, tileParents, tileCorners } = require('./cockpit-nds-tiles');
const { world } = require('./navigation-map');

function createMapLoader({ start = () => fork(path.join(__dirname, 'cockpit-nds-worker.js'), [],
    { execArgv: [], stdio: ['ignore', 'ignore', 'ignore', 'ipc'] }), onChange = () => {} } = {}) {
    let child, pending, sequence = 0, retryAt = 0, loadedUntil = 0;
    let wanted = '', loaded = '', state = 'waiting', tiles = new Map(), revision = 0;
    let version, cachedVertices = 0, currentKeys = [], latestIds, latestAt;
    let models = [], relief = [], details = {};
    function stop(keepTiles) {
        const previous = child;
        child = undefined;
        if (pending) clearTimeout(pending.timeout);
        pending = undefined;
        if (previous) previous.kill();
        if (!keepTiles) {
            tiles = new Map();
            cachedVertices = 0;
            models = [];
            relief = [];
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
            if (current !== child || !pending || !message || message.seq !== pending.seq) return;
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
                loadedUntil = completed.now + (message.incomplete ? 5000 : 60000);
                if (message.version !== version) {
                    tiles.clear();
                    cachedVertices = 0;
                    models = [];
                    relief = [];
                    version = message.version;
                }
                if (!stale && completed.models) models = Array.isArray(message.models) ? message.models : [];
                if (!stale && completed.relief) relief = Array.isArray(message.relief) ? message.relief : [];
                for (const [id, lines, meshes] of message.tiles) {
                    if ((useful && !useful.has(id)) || (!lines.length && !meshes.length)) continue;
                    const unpack = (line, includeBounds) => {
                        const points = [];
                        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
                        for (let i = 1; i + 1 < line.length; i += 2) {
                            const point = { latitude: line[i] / 1e6, longitude: line[i + 1] / 1e6 };
                            const mercator = world(point, 0);
                            points.push({ mercator });
                            if (includeBounds) {
                                minX = Math.min(minX, mercator[0]); maxX = Math.max(maxX, mercator[0]);
                                minY = Math.min(minY, mercator[1]); maxY = Math.max(maxY, mercator[1]);
                            }
                        }
                        return { kind: line[0], points, bounds: includeBounds ? [minX, minY, maxX, maxY] : undefined };
                    };
                    const old = tiles.get(id);
                    // A partial reply can omit either group. Keep geometry
                    // already decoded for the same map product.
                    const complete = !message.incomplete && !stale;
                    const replace = complete && old && !old.complete;
                    const roads = old && old.roads.length && !(replace && lines.length) ? old.roads : lines.map(line => unpack(line, true));
                    const terrain = old && old.terrain.length && !(replace && meshes.length) ? old.terrain : meshes.map(mesh => unpack(mesh, false));
                    const corners = old && terrain === old.terrain ? old.corners : terrain.some(mesh => mesh.kind === 'land') ?
                        tileCorners(id).map(coordinate => ({ mercator: world(coordinate, 0) })) : [];
                    const vertices = roads.concat(terrain).reduce((sum, feature) => sum + feature.points.length, 0);
                    if (old) { tiles.delete(id); cachedVertices -= old.vertices; }
                    tiles.set(id, { roads, terrain, level: tileOrigin(id).level, corners, vertices,
                        hasRoadNetwork: roads === (old && old.roads) ? old.hasRoadNetwork : roads.some(road => road.kind !== 'road'),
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
        pending = { seq, key: wanted, now, models: details.models, relief: details.relief, timeout: setTimeout(() => {
            retryAt = now + 12000;
            state = 'unavailable';
            stop(true);
            onChange();
        }, 6500) };
        const message = { seq, keys: ids };
        if (details.models) message.models = true;
        if (details.landCover) message.landCover = true;
        if (details.relief) message.relief = details.relief;
        worker.send(message, error => {
            if (error && child === worker && pending && pending.seq === seq) {
                retryAt = now + 5000;
                state = 'unavailable';
                stop(true);
                onChange();
            }
        });
    }

    function update(ids, now, layers = {}) {
        const key = ids.slice().sort((a, b) => a - b).join(',') + (layers.models ? ':models' : '') + (layers.landCover ? ':cover' : '') +
            (layers.relief ? ':relief:' + layers.relief.slice().sort((a, b) => a - b).join(',') : '');
        if (key !== wanted) {
            wanted = key;
            currentKeys = Array.from(new Set([].concat(...ids.map(id => tileParents(id))))).reverse();
        }
        details = layers;
        latestIds = ids;
        latestAt = now;
        request(ids, now);
    }

    function selectTiles(ids, field, minimumLevel, includeAncestors) {
        const selection = new Map();
        for (const id of ids) {
            for (const key of tileParents(id, minimumLevel)) {
                const tile = tiles.get(key);
                if (!tile || !tile[field].length) continue;
                selection.set(key, tile);
                // A detailed tile with only auxiliary lines does not replace
                // the street network in its parent.
                if (!includeAncestors && (field !== 'roads' || tile.hasRoadNetwork)) break;
            }
        }
        return Array.from(selection.values());
    }

    return {
        update,
        roads: (ids, includeAncestors = false) => [].concat(...selectTiles(ids, 'roads', 11, includeAncestors).map(tile => tile.roads)),
        terrain: ids => selectTiles(ids, 'terrain', 9, true).sort((a, b) => a.level - b.level),
        models: () => models,
        relief: () => relief,
        status: () => state, loading: () => !!pending, revision: () => revision,
        suspend: () => stop(true), close: () => stop(false)
    };
}

module.exports = { createMapLoader };
