'use strict';

const path = require('path');
const { fork } = require('child_process');
const { tileId, tileOrigin, tileCorners } = require('./cockpit-nds-tiles');
const { world } = require('./navigation-map');

function createMapLoader({ start = () => fork(path.join(__dirname, 'cockpit-nds-worker.js'), [],
    { execArgv: [], stdio: ['ignore', 'ignore', 'ignore', 'ipc'] }), onChange = () => {} } = {}) {
    let child, pending, sequence = 0, retryAt = 0, loadedUntil = 0;
    let wanted = '', loaded = '', state = 'waiting', tiles = new Map(), revision = 0;
    function stop(keepTiles) {
        const previous = child;
        child = undefined;
        if (pending) clearTimeout(pending.timeout);
        pending = undefined;
        if (previous) previous.kill();
        if (!keepTiles) {
            tiles = new Map();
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
            if (message.unavailable || !Array.isArray(message.tiles)) {
                state = 'unavailable';
                retryAt = completed.now + 5000;
            } else {
                loaded = completed.key;
                loadedUntil = completed.now + (message.incomplete ? 5000 : 60000);
                const next = new Map();
                for (const [id, lines, meshes] of message.tiles) {
                    if (!lines.length && !meshes.length) continue;
                    const unpack = line => {
                        const points = [];
                        for (let i = 1; i + 1 < line.length; i += 2) {
                            const point = { latitude: line[i] / 1e6, longitude: line[i + 1] / 1e6 };
                            points.push({ mercator: world(point, 0) });
                        }
                        return { kind: line[0], points };
                    };
                    const terrain = meshes.map(unpack);
                    next.set(id, { roads: lines.map(unpack), terrain, level: tileOrigin(id).level,
                        corners: terrain.some(mesh => mesh.kind === 'land') ?
                            tileCorners(id).map(coordinate => ({ mercator: world(coordinate, 0) })) : [] });
                }
                // A stale request may add coverage at the edge, never replace the useful current window.
                if (completed.key === wanted || !tiles.size) tiles = next;
                else {
                    for (const [id, roads] of next) if (tiles.size < 96 && !tiles.has(id)) tiles.set(id, roads);
                }
                state = tiles.size ? 'ready' : 'unavailable';
                revision++;
            }
            onChange();
        });
        return current;
    }

    function update(ids, now) {
        wanted = ids.slice().sort((a, b) => a - b).join(',');
        if (pending || now < retryAt || (wanted === loaded && now < loadedUntil)) return;
        const worker = child || open(now);
        if (!worker) return;
        const seq = ++sequence;
        pending = { seq, key: wanted, now, timeout: setTimeout(() => {
            retryAt = now + 12000;
            state = 'unavailable';
            stop(true);
            onChange();
        }, 6500) };
        worker.send({ seq, keys: ids }, error => {
            if (error && child === worker && pending && pending.seq === seq) {
                retryAt = now + 5000;
                state = 'unavailable';
                stop(true);
                onChange();
            }
        });
    }

    function selectTiles(ids, field, minimumLevel, includeAncestors) {
        const selection = new Map();
        for (const id of ids) {
            const { x, y, level } = tileOrigin(id);
            for (let parent = level; parent >= minimumLevel; parent -= 2) {
                const scale = Math.pow(2, level - parent);
                const key = tileId(parent, Math.floor(x / scale), Math.floor(y / scale));
                const tile = tiles.get(key);
                if (!tile || !tile[field].length) continue;
                selection.set(key, tile);
                if (!includeAncestors) break;
            }
        }
        return Array.from(selection.values());
    }

    return {
        update,
        roads: ids => [].concat(...selectTiles(ids, 'roads', 11, false).map(tile => tile.roads)),
        terrain: ids => selectTiles(ids, 'terrain', 9, true).sort((a, b) => a.level - b.level),
        status: () => state, revision: () => revision, suspend: () => stop(true), close: () => stop(false)
    };
}

module.exports = { createMapLoader };
