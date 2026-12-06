'use strict';

const fs = require('fs');
const path = require('path');
const { decodeBody, decodeSpatialTree, degrees, readRecords } = require('./navigation-nds-mesh');
const { tileCorners } = require('./cockpit-nds-tiles');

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

function createModelSource(run) {
    const directoryFiles = new Map();
    const trees = new Map();
    const bodies = new Map();
    let catalogVersion;

    async function modelFiles(directory) {
        if (!directoryFiles.has(directory)) {
            const names = await new Promise(resolve => fs.readdir(directory, (error, files) => resolve(error ? [] : files)));
            // MCE carries city models. LME carries individual landmark models.
            const files = names.filter(name => /^(?:MC|LM)E[0-9A-Z]{5}\.NDS$/.test(name))
                .sort((a, b) => b.localeCompare(a)).slice(0, 2).map(name => path.join(directory, name));
            if (directoryFiles.size >= 24) directoryFiles.delete(directoryFiles.keys().next().value);
            directoryFiles.set(directory, files);
        }
        return directoryFiles.get(directory);
    }

    async function leaves(file, read) {
        const cached = trees.get(file);
        if (cached) return cached;
        const records = readRecords(await read(['trees', file]));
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

    async function loadBodies(file, refs, read) {
        const ids = Array.from(new Set(refs.map(ref => ref.body)));
        const missing = ids.filter(id => !bodies.has(file + ':' + id));
        if (!missing.length) return;
        // Keep compressed bodies. Decode each body only once per viewport.
        const records = readRecords(await read(['bodies', file].concat(missing.map(String))));
        for (const [id, blob] of records) {
            if (bodies.size >= 10) bodies.delete(bodies.keys().next().value);
            bodies.set(file + ':' + id, blob);
        }
    }

    return async function readModels(keys, members, version) {
        if (version !== catalogVersion) {
            catalogVersion = version;
            directoryFiles.clear();
            trees.clear();
            bodies.clear();
        }
        const deadline = Date.now() + 1500;
        function read(args) {
            const timeLeft = deadline - Date.now();
            if (timeLeft <= 0) throw Error('NDS model deadline');
            return run(args, Math.min(timeLeft, 750));
        }
        const windows = keys.map(boundsForTile);
        const directories = Array.from(new Set(Array.from(members, file => path.dirname(file)))).slice(0, 2);
        const result = [];
        let faceBudget = 4400, vertexBudget = 7200;
        for (const dir of directories) {
            for (const file of await modelFiles(dir)) {
                try {
                    const selected = (await leaves(file, read)).filter(leaf => windows.some(window => overlaps(window, leaf.bounds)));
                    if (!selected.length) continue;
                    const refs = selected.reduce((all, leaf) => all.concat(leaf.references), []).slice(0, 8);
                    await loadBodies(file, refs, read);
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
                                if (used.has(id) || !count || count > faceBudget || group.points.length > vertexBudget ||
                                    !fitsBounds(group, leaf)) continue;
                                used.add(id);
                                faceBudget -= count;
                                vertexBudget -= group.points.length;
                                result.push({ points: group.points.map(([x, y, z]) => [x, y, z - leaf.lowest]),
                                    indices: group.indices });
                            }
                        }
                    }
                } catch (_) { /* Optional model member; the base map remains available. */ }
            }
        }
        return result;
    };
}

module.exports = { createModelSource };
