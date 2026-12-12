'use strict';

const fs = require('fs');
const path = require('path');
const { decodeBody, decodeSpatialTree, degrees, readRecords } = require('./navigation-nds-mesh');
const { tileCorners } = require('./cockpit-nds-tiles');
const { cameraProjection } = require('./navigation-map');
const { map } = require('./drivehub-state');

function overlaps(a, b) {
    return a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
}

function boundsForTile(key) {
    const [nw, , , se] = tileCorners(key);
    return [nw.longitude / degrees, se.latitude / degrees, se.longitude / degrees, nw.latitude / degrees];
}

function fitsBounds(group, { bounds, lowest, highest }) {
    return group.points.every(([x, y, z]) => x >= bounds[0] && x <= bounds[2] && y >= bounds[1] && y <= bounds[3] &&
        z >= lowest && z <= highest);
}

function modelView(camera) {
    if (!camera) return;
    const { latitude, longitude, zoom, pitch, bearing, viewport = map } = camera;
    if (![latitude, longitude, zoom].every(Number.isFinite) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180 ||
        zoom < 0 || zoom > 20 || pitch !== undefined && (!Number.isFinite(pitch) || pitch < 0 || pitch > 80) ||
        bearing !== undefined && !Number.isFinite(bearing) ||
        !viewport || ![viewport.x, viewport.y, viewport.w, viewport.h].every(Number.isFinite) ||
        viewport.w <= 0 || viewport.h <= 0) return;
    const projection = cameraProjection(camera);
    return { projection, anchor: projection.screen(camera) };
}

function screenRank(leaf, { projection, anchor }) {
    const [west, south, east, north] = leaf.bounds;
    const height = (leaf.highest - leaf.lowest) / 100;
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity, corners = 0;
    for (const longitude of [west * degrees, east * degrees]) for (const latitude of [south * degrees, north * degrees]) {
        const point = { latitude, longitude };
        for (const metres of [0, height]) {
            const screen = projection.elevated(point, metres);
            if (!screen) continue;
            const [x, y] = screen;
            left = Math.min(left, x); top = Math.min(top, y);
            right = Math.max(right, x); bottom = Math.max(bottom, y);
            corners++;
        }
    }
    // Mixed depth cannot be ruled out by the projected corners alone.
    if (!corners) return { visibility: 2, distance: 0 };
    if (corners < 8) return { visibility: 1, distance: 0 };
    if (left > map.x + map.w || right < map.x || top > map.y + map.h || bottom < map.y)
        return { visibility: 2, distance: 0 };
    return { visibility: 0, distance: Math.hypot(Math.max(0, left - anchor[0], anchor[0] - right),
        Math.max(0, top - anchor[1], anchor[1] - bottom)) };
}

function modelLeaves(leaves, windows, view) {
    if (!view) return leaves.filter(leaf => windows.some(window => overlaps(window, leaf.bounds)));
    const candidates = [];
    for (let i = 0; i < leaves.length; i++) {
        const leaf = leaves[i], tile = windows.findIndex(window => overlaps(window, leaf.bounds));
        if (tile >= 0) candidates.push({ leaf, tile, index: i, rank: screenRank(leaf, view) });
    }
    candidates.sort((a, b) => a.rank.visibility - b.rank.visibility || a.rank.distance - b.rank.distance ||
        a.tile - b.tile || a.index - b.index);
    return candidates.map(candidate => candidate.leaf);
}

function createModelSource(run) {
    const directoryFiles = new Map();
    const trees = new Map();
    const bodies = new Map();
    let catalogVersion;

    async function modelFiles(directory, fresh) {
        if (!directoryFiles.has(directory)) {
            const names = await new Promise(resolve => fs.readdir(directory, (error, files) => resolve(error ? [] : files)));
            if (!fresh()) return [];
            // MCE carries city models. LME carries individual landmark models.
            const files = names.filter(name => /^(?:MC|LM)E[0-9A-Z]{5}\.NDS$/.test(name))
                .sort((a, b) => b.localeCompare(a)).slice(0, 2).map(name => path.join(directory, name));
            if (directoryFiles.size >= 24) directoryFiles.delete(directoryFiles.keys().next().value);
            directoryFiles.set(directory, files);
        }
        return directoryFiles.get(directory);
    }

    async function leaves(file, read, fresh) {
        const cached = trees.get(file);
        if (cached) return cached;
        const bytes = await read(['trees', file]);
        if (!fresh()) return [];
        const records = readRecords(bytes);
        const entries = [];
        for (const blob of records.values()) {
            try { entries.push(...decodeSpatialTree(blob).slice(0, 4096 - entries.length)); }
            catch (_) { /* Unsupported subtree; independent subtrees are still usable. */ }
            if (entries.length >= 4096) break;
        }
        if (trees.size >= 6) trees.delete(trees.keys().next().value);
        trees.set(file, entries);
        return entries;
    }

    async function loadBodies(file, refs, read, fresh) {
        const ids = Array.from(new Set(refs.map(ref => ref.body)));
        const missing = ids.filter(id => !bodies.has(file + ':' + id));
        if (!missing.length) return;
        // Keep compressed bodies. Decode each body only once per viewport.
        const bytes = await read(['bodies', file].concat(missing.map(String)));
        if (!fresh()) return;
        const records = readRecords(bytes);
        for (const [id, blob] of records) {
            if (bodies.size >= 10) bodies.delete(bodies.keys().next().value);
            bodies.set(file + ':' + id, blob);
        }
    }

    return async function readModels(keys, members, version, camera, current = () => true) {
        if (!current()) return;
        if (version !== catalogVersion) {
            catalogVersion = version;
            directoryFiles.clear();
            trees.clear();
            bodies.clear();
        }
        const fresh = () => version === catalogVersion && current();
        const deadline = Date.now() + 1500;
        function read(args) {
            const timeLeft = deadline - Date.now();
            if (timeLeft <= 0) throw Error('NDS model deadline');
            return run(args, Math.min(timeLeft, 750));
        }
        const windows = keys.map(boundsForTile), view = modelView(camera);
        const directories = Array.from(new Set(Array.from(members, file => path.dirname(file)))).slice(0, 2);
        const models = [], selectedIds = [];
        let faceBudget = 4400, vertexBudget = 7200, modelsLimited = false, modelsIncomplete = false;
        for (const dir of directories) {
            const files = await modelFiles(dir, fresh);
            if (!fresh()) return;
            for (const file of files) {
                try {
                    const entries = await leaves(file, read, fresh);
                    if (!fresh()) return;
                    const selected = modelLeaves(entries, windows, view);
                    if (!selected.length) continue;
                    const references = selected.reduce((all, leaf) => all.concat(leaf.references), []);
                    if (references.length > 8) modelsLimited = true;
                    const refs = references.slice(0, 8);
                    await loadBodies(file, refs, read, fresh);
                    if (!fresh()) return;
                    const decoded = new Map(), used = new Set();
                    for (const leaf of selected) {
                        for (const ref of leaf.references) {
                            if (!refs.includes(ref)) continue;
                            if (!decoded.has(ref.body)) {
                                const blob = bodies.get(file + ':' + ref.body);
                                try { decoded.set(ref.body, blob ? decodeBody(blob) : []); }
                                catch (_) { decoded.set(ref.body, []); }
                            }
                            const groups = decoded.get(ref.body);
                            for (let i = ref.first; i < ref.first + ref.count && i < groups.length; i++) {
                                const group = groups[i], id = ref.body + ':' + i;
                                const count = group.indices.length / 3;
                                if (used.has(id) || !count) continue;
                                if (count > faceBudget || group.points.length > vertexBudget) {
                                    if (!modelsLimited && fitsBounds(group, leaf)) modelsLimited = true;
                                    continue;
                                }
                                if (!fitsBounds(group, leaf)) continue;
                                used.add(id);
                                faceBudget -= count;
                                vertexBudget -= group.points.length;
                                models.push({ points: group.points.map(([x, y, z]) => [x, y, z - leaf.lowest]),
                                    indices: group.indices });
                                selectedIds.push(path.basename(dir) + '/' + path.basename(file) + ':' + id + ':' + leaf.lowest);
                            }
                        }
                    }
                } catch (_) {
                    if (!fresh()) return;
                    modelsIncomplete = true;
                }
            }
        }
        return { models, modelsLimited, modelsIncomplete, modelSignature: selectedIds.sort().join('|') };
    };
}

module.exports = { createModelSource };
