'use strict';

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { tileOrigin, tileParents, bmdGroup, decodeRoads, decodeTerrain } = require('./cockpit-nds-tiles');
const { createLocalPoiSource } = require('./navigation-nds-pois');
const { createModelSource } = require('./navigation-nds-model-source');
const { createReliefSource } = require('./navigation-nds-relief');
const { createMapNameSource, createRoadNameSource } = require('./navigation-nds-names');
const { placeReferences } = require('./navigation-nds-road-references');
const { readRoutingReply, createRoutingNameSource } = require('./navigation-nds-routing');

const carMaps = '/mnt/dataro/hddata/nav/database/active';
const maxBytes = 8 * 1024 * 1024;
const maxTilesPerRead = 72;
const basePreviewDelay = 120;
const maxRoutingReadCells = 4;
const maxRoutingRetainedCells = 2;
const routingCachePointLimit = 46000;
const localPlaceRankLimit = 4096;
const levels = [7, 9, 11, 13, 15];

function product(root) {
    const active = fs.readdirSync(root).filter(name => /^AMD_[A-Z0-9_]+$/.test(name) &&
        fs.existsSync(path.join(root, name, 'ROOT.NDS')));
    if (active.length !== 1) throw Error('NDS active database');
    const dir = path.join(root, active[0], 'ME__');
    const files = fs.readdirSync(dir).filter(name => /^0ME__[A-Z0-9]+\.NDS$/.test(name));
    if (files.length !== 1) throw Error('NDS product');
    const file = path.join(dir, files[0]);
    const info = fs.statSync(file);
    if (!info.isFile()) throw Error('NDS product');
    return { dir, file, version: file + ':' + info.mtimeMs + ':' + info.size };
}

function indexMemberPath(dir, uri) {
    const valid = /^(?:file:)?(?:ME__\/)?(E[0-9A-Z]{2}\/NHE[0-9A-Z]{5}\.NDS)$/.exec(uri || '');
    return valid && path.join(dir, valid[1]);
}

function readIndex(buffer, dir) {
    const rows = [], paths = new Map();
    let member;
    for (const line of buffer.toString('utf8').trim().split('\n')) {
        if (line[0] === '@') { member = line.slice(1); continue; }
        const [l, id, w, h, uri = member] = line.split('\t');
        const level = Number(l), key = Number(id), width = Number(w), height = Number(h);
        if (!paths.has(uri)) paths.set(uri, indexMemberPath(dir, uri));
        const file = paths.get(uri);
        if (!levels.includes(level) || !Number.isInteger(key) || !file ||
            !Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) continue;
        const tile = tileOrigin(key);
        if (tile.level === level) rows.push({ tile, width, height, file });
    }
    if (!rows.length) throw Error('NDS tile index');
    return rows;
}

function readMapIndex(buffer, dir) {
    const text = buffer.toString('utf8').trim();
    if (text.charCodeAt(0) !== 64) return readIndex(buffer, dir);
    const rows = [];
    let member;
    for (let start = 0, next; start < text.length; start = next) {
        const newline = text.indexOf('\n', start);
        let end = newline < 0 ? text.length : newline;
        next = end + 1;
        if (text.charCodeAt(end - 1) === 13) end--;
        if (text.charCodeAt(start) === 64) {
            member = indexMemberPath(dir, text.slice(start + 1, end));
            continue;
        }
        // The grouped reader sends one URI for the whole run of rectangles.
        const line = text.slice(start, end);
        const levelEnd = line.indexOf('\t');
        if (levelEnd < 0) continue;
        const keyEnd = line.indexOf('\t', levelEnd + 1);
        if (keyEnd < 0) continue;
        const widthEnd = line.indexOf('\t', keyEnd + 1);
        if (widthEnd < 0) continue;
        const fourthTab = line.indexOf('\t', widthEnd + 1);
        let file = member;
        if (fourthTab >= 0) {
            const uriEnd = line.indexOf('\t', fourthTab + 1);
            file = indexMemberPath(dir, line.slice(fourthTab + 1, uriEnd < 0 ? line.length : uriEnd));
        }
        if (!file) continue;
        const level = Number(line.slice(0, levelEnd)), key = Number(line.slice(levelEnd + 1, keyEnd));
        const width = Number(line.slice(keyEnd + 1, widthEnd));
        const height = Number(line.slice(widthEnd + 1, fourthTab < 0 ? line.length : fourthTab));
        if (!levels.includes(level) || !Number.isInteger(key) || !Number.isInteger(width) || !Number.isInteger(height) ||
            width < 1 || height < 1) continue;
        const tile = tileOrigin(key);
        if (tile.level === level) rows.push({ tile, width, height, file });
    }
    if (!rows.length) throw Error('NDS tile index');
    return rows;
}

function memberRequests(keys, index, useParentIndex) {
    const files = new Map(), associated = new Map(), located = new Map();
    function members(key) {
        let matches = located.get(key);
        if (!matches) {
            const { level, x, y } = tileOrigin(key), wrap = Math.pow(2, level + 1);
            matches = [];
            const rows = index instanceof Map ? index.get(level) || [] : index;
            for (const { tile, width, height, file } of rows) {
                if (level === tile.level && y >= tile.y && y < tile.y + height &&
                    (x - tile.x + wrap) % wrap < width) matches.push(file);
            }
            located.set(key, matches);
        }
        return matches;
    }
    for (const key of keys) {
        let matches = members(key);
        if (useParentIndex && !matches.length) {
            // Some regional members contain detailed tiles without their own
            // product-index row. Probe the exact ID in the nearest known member.
            for (const parent of tileParents(key).slice(1)) {
                matches = members(parent);
                if (matches.length) break;
            }
        }
        for (const file of matches) {
            if (!files.has(file)) files.set(file, new Set());
            const requested = files.get(file);
            if (requested.has(key)) continue;
            requested.add(key);
            associated.set(key, (associated.get(key) || 0) + 1);
        }
    }
    return { files, associated };
}

function readTileReply(buffer, requested, landCover, viewRoads, member, interrupted, localPlaces) {
    const results = new Map();
    const region = viewRoads && path.basename(member);
    let at = 0;
    while (at < buffer.length) {
        if (buffer.length - at < 8) {
            if (interrupted) break;
            throw Error('NDS reply header');
        }
        const key = buffer.readInt32LE(at), size = buffer.readUInt32LE(at + 4);
        at += 8;
        if (!requested.has(key) || !size) throw Error('NDS reply size');
        if (at + size > buffer.length) {
            if (interrupted) break;
            throw Error('NDS reply size');
        }
        const blob = buffer.subarray(at, at + size);
        const tile = { roads: [], terrain: [] };
        try {
            tile.roads = decodeRoads(blob, key, viewRoads ? 80000 : undefined, viewRoads);
            if (viewRoads) {
                for (const road of tile.roads) {
                    if (road.nameId) road.nameKey = region + ':' + road.nameId;
                    if (road.numberId) road.numberKey = region + ':' + road.numberId;
                }
            }
        } catch (_) { tile.linesIncomplete = viewRoads; }
        try { tile.terrain = decodeTerrain(blob, key, landCover, viewRoads, tile.roads); }
        catch (_) { tile.terrainIncomplete = viewRoads; }
        const level = viewRoads && tileOrigin(key).level;
        if (level === 11 || level === 13) {
            try {
                // The tile is already in memory. Keep the coarsest local
                // occurrence of each named point without reading BMD again.
                const points = placeReferences(blob, bmdGroup(blob, 2), bmdGroup(blob, 1));
                for (const id of points.keys()) {
                    const name = region + ':' + id, previous = localPlaces.get(name);
                    if (previous !== undefined) localPlaces.delete(name);
                    localPlaces.set(name, previous === undefined ? level : Math.min(level, previous));
                }
                while (localPlaces.size > localPlaceRankLimit) localPlaces.delete(localPlaces.keys().next().value);
            } catch (_) { /* A missing rank keeps the default local zoom. */ }
        }

        results.set(key, tile);
        at += size;
    }
    return results;
}

function mergeTiles(left, right) {
    if (!left || !right) return left || right;
    return { roads: left.roads.concat(right.roads), terrain: left.terrain.concat(right.terrain) };
}

function ancestors(keys) {
    const all = new Set(keys);
    for (const key of keys) for (const parent of tileParents(key)) all.add(parent);
    return all;
}

function routingCell(key) {
    const parents = tileParents(key, 13);
    const parent = parents[parents.length - 1];
    return tileOrigin(parent).level === 13 ? parent : undefined;
}

function createSource({ root = carMaps, binary = path.join(__dirname, 'bin/nds-read'), now = Date.now, exec = execFile } = {}) {
    let catalog, nextCheck = 0, cachedPoints = 0, landCover = false, windowedRoads = false;
    const cache = new Map();
    const routingCache = new Map();
    let routingPoints = 0;
    function clearRouting() { routingCache.clear(); routingPoints = 0; }
    function run(args, timeout = 1250, keepPartial = false) {
        return new Promise((resolve, reject) => {
            exec(binary, args, { encoding: 'buffer', maxBuffer: maxBytes, timeout, windowsHide: true }, (error, output) => {
                if (error && (!keepPartial || !Buffer.isBuffer(output) || !output.length))
                    return reject(Object.assign(Error('NDS auxiliary read'), { code: error.code }));
                resolve(keepPartial ? { buffer: output, interrupted: !!error } : output);
            });
        });
    }
    const readModels = createModelSource(run);
    const readRelief = createReliefSource(run);
    async function readRouting(keys, at, visibleKeys, previewMember) {
        const wanted = new Set();
        for (const key of keys) {
            const parent = routingCell(key);
            if (parent !== undefined) wanted.add(parent);
            if (wanted.size === maxRoutingReadCells) break;
        }
        const missing = new Map(), geometry = new Map();
        let incomplete = false;
        for (const key of wanted) {
            const entry = routingCache.get(key);
            if (entry && entry.until > at) {
                routingCache.delete(key);
                routingCache.set(key, entry);
                if (entry.roads.length) geometry.set(key, entry.roads);
                incomplete = incomplete || entry.incomplete;
            } else missing.set(key, { previous: entry, members: new Map(entry && entry.members) });
        }
        const { files } = memberRequests(missing.keys(), catalog.rows, true);
        const failed = new Set(), owner = catalog;
        for (const [member, ids] of files) {
            const pending = new Set(Array.from(ids).filter(key => !missing.get(key).members.has(member)));
            if (!pending.size) continue;
            if (previewMember && member !== previewMember) {
                for (const key of pending) failed.add(key);
                continue;
            }
            try {
                const damaged = new Set();
                const reply = readRoutingReply(await run(['routing-with-levels', member].concat(Array.from(pending, String)), 1100),
                    pending, true, damaged);
                const region = path.basename(member);
                for (const key of pending) {
                    if (damaged.has(key)) { failed.add(key); continue; }
                    const roads = reply.get(key) || [];
                    for (const road of roads) {
                        if (road.nameId) road.nameKey = region + ':' + road.nameId;
                        if (road.numberId) road.numberKey = region + ':' + road.numberId;
                        if (road.nameOwner) road.nameOwnerKey = region + ':' + road.nameOwner.join(':');
                    }
                    missing.get(key).members.set(member, roads);
                }
            } catch (_) { for (const key of pending) failed.add(key); }
            if (catalog !== owner) return;
        }
        for (const [key, { previous, members }] of missing) {
            if (previous) { routingPoints -= previous.points; routingCache.delete(key); }
            const previewed = !!(previewMember || previous && previous.previewed);
            const order = previewed ? Array.from(files.keys()).filter(member => members.has(member)) : members.keys();
            const roads = previous && previous.members.size === members.size ?
                previous.roads : [].concat(...Array.from(order, member => members.get(member)));
            const points = roads.reduce((sum, road) => sum + road.points.length, 0), retry = failed.has(key);
            // Complete members belong to this immutable product. Retry the
            // unread members without dropping streets already verified.
            // The final request can immediately read members omitted from the preview.
            const until = retry ? at + (previewMember ? 0 : 5000) : Infinity;
            routingCache.set(key, { members, roads, points, incomplete: retry, until, previewed: retry && previewed });
            routingPoints += points;
            if (roads.length) geometry.set(key, roads);
            incomplete = incomplete || retry;
        }
        if (wanted.size && Array.isArray(visibleKeys)) {
            const requested = new Set(keys);
            let remaining = routingCachePointLimit, retained = 0;
            for (const key of wanted) remaining -= routingCache.get(key).points;
            for (const key of visibleKeys) {
                if (!requested.has(key)) continue;
                const cell = routingCell(key);
                if (cell === undefined || wanted.has(cell) || geometry.has(cell)) continue;
                const entry = routingCache.get(cell);
                if (!entry || entry.incomplete || !entry.roads.length || entry.points > remaining) continue;
                // Keep the part of the previous view that is still on screen.
                // New reads retain their priority and share the existing packet budget.
                geometry.set(cell, entry.roads);
                remaining -= entry.points;
                routingCache.delete(cell);
                routingCache.set(cell, entry);
                if (++retained === maxRoutingRetainedCells) break;
            }
        }
        while (routingCache.size > 12 || routingPoints > routingCachePointLimit) {
            const key = routingCache.keys().next().value;
            routingPoints -= routingCache.get(key).points;
            routingCache.delete(key);
        }
        return { geometry, incomplete };
    }
    function remember(key, tile, members) {
        const old = cache.get(key);
        if (old) { cache.delete(key); cachedPoints -= old.vertices; }
        let vertices = 0;
        for (const part of members ? members.values() : [tile]) {
            if (!part) continue;
            for (const road of part.roads) vertices += road.points.length;
            for (const mesh of part.terrain) vertices += mesh.points.length;
        }
        cache.set(key, { tile, vertices, members });
        cachedPoints += vertices;
        while (cache.size > 112 || cachedPoints > 95000) {
            const oldest = cache.keys().next().value;
            cachedPoints -= cache.get(oldest).vertices;
            cache.delete(oldest);
        }
    }
    async function read(keys, details = {}) {
        const at = now();
        if (landCover !== !!details.landCover || windowedRoads !== !!details.viewRoads) {
            landCover = !!details.landCover;
            windowedRoads = !!details.viewRoads;
            cache.clear(); cachedPoints = 0;
            clearRouting();
        }
        if (!catalog || catalog.mainMap !== windowedRoads || at >= nextCheck) {
            const info = product(root);
            if (!catalog || catalog.mainMap !== windowedRoads || catalog.version !== info.version) {
                clearRouting();
                const result = await run([windowedRoads ? 'map-index' : 'index', info.file]);
                const rows = windowedRoads ? readMapIndex(result, info.dir) : readIndex(result, info.dir);
                const byLevel = new Map(), members = new Map();
                let previousFile;
                for (const row of rows) {
                    if (row.file !== previousFile) {
                        members.set(path.basename(row.file), row.file);
                        previousFile = row.file;
                    }
                    if (windowedRoads) {
                        const level = row.tile.level;
                        if (!byLevel.has(level)) byLevel.set(level, []);
                        byLevel.get(level).push(row);
                    }
                }
                catalog = { version: info.version, dir: info.dir, mainMap: windowedRoads,
                    rows: windowedRoads ? byLevel : rows, members, localPlaces: new Map() };
                cache.clear();
                cachedPoints = 0;
            }
            nextCheck = at + 60000;
        }
        const wanted = ancestors(keys);
        const missing = new Set();
        const available = new Map(), verified = new Map();
        for (const key of wanted) {
            const old = cache.get(key);
            if (old) {
                cache.delete(key); cache.set(key, old);
                if (old.members) verified.set(key, old.members);
                else { available.set(key, old.tile); continue; }
            }
            missing.add(key);
        }
        const { files, associated } = memberRequests(missing, catalog.rows, windowedRoads);
        const found = new Map(), incomplete = new Set(), incompleteLines = new Set(), incompleteTerrain = new Set();
        const command = windowedRoads ? 'map-tiles' : 'tiles';
        function addTile(id, tile) {
            if (tile) found.set(id, mergeTiles(found.get(id), tile));
        }
        function rememberMember(id, member, tile) {
            if (!verified.has(id)) verified.set(id, new Map());
            verified.get(id).set(member, tile);
        }
        function markUnfinished(batch, reply) {
            for (const key of batch) {
                if (reply && reply.has(key)) continue;
                incomplete.add(key);
                if (windowedRoads) {
                    incompleteLines.add(key);
                    incompleteTerrain.add(key);
                }
            }
        }
        let previewSent = false, firstMember;
        function sendBasePreview() {
            const tiles = [];
            for (const id of wanted) {
                const tile = available.get(id) || found.get(id);
                if (tile && (tile.roads.length || tile.terrain.length)) tiles.push([id, tile]);
            }
            if (tiles.length) previewSent = details.preview({ version: catalog.version, tiles, firstMember }) === true;
        }
        for (const [member, ids] of files) {
            const keys = [];
            for (const id of ids) {
                const members = verified.get(id);
                if (members && members.has(member)) addTile(id, members.get(member));
                else keys.push(id);
            }
            for (let at = 0; at < keys.length; at += maxTilesPerRead) {
                const batch = keys.slice(at, at + maxTilesPerRead);
                const previewTimer = windowedRoads && typeof details.preview === 'function' && !previewSent &&
                    (found.size || available.size) ?
                    setTimeout(sendBasePreview, basePreviewDelay) : undefined;
                try {
                    const response = await run([command, member].concat(batch.map(String)), undefined, windowedRoads);
                    const packet = windowedRoads ? response : { buffer: response, interrupted: false };
                    const reply = readTileReply(packet.buffer, new Set(batch), landCover, windowedRoads, member,
                        packet.interrupted, catalog.localPlaces);
                    if (details.preview && !firstMember && Array.from(reply.values()).some(tile => tile.roads.length || tile.terrain.length))
                        firstMember = member;
                    // The native reader writes a separately framed blob for each key.
                    // An interrupted process cannot confirm keys it has not returned.
                    if (packet.interrupted) markUnfinished(batch, reply);
                    for (const id of batch) {
                        const tile = reply.get(id);
                        if (tile && (tile.terrainIncomplete || tile.linesIncomplete)) {
                            incomplete.add(id);
                            if (tile.linesIncomplete) incompleteLines.add(id);
                            if (tile.terrainIncomplete) incompleteTerrain.add(id);
                        } else if (windowedRoads && associated.get(id) > 1 && (tile || !packet.interrupted)) {
                            // A clean EOF also confirms that this member has no such tile.
                            rememberMember(id, member, tile);
                        }
                        addTile(id, tile);
                    }
                } catch (_) { markUnfinished(batch); }
                finally { if (previewTimer) clearTimeout(previewTimer); }
            }
        }
        for (const key of missing) {
            const tile = found.get(key) || { roads: [], terrain: [] };
            if (incomplete.has(key)) {
                // Reuse confirmed members while retrying the other part of the tile.
                const members = verified.get(key);
                if (members) remember(key, null, members);
                if (tile.roads.length || tile.terrain.length) available.set(key, tile);
                continue;
            }
            remember(key, tile);
            available.set(key, tile);
        }
        // A cache hit must not move a prefetched tile ahead of the visible ones.
        const tiles = Array.from(wanted).filter(key => available.has(key)).map(key => [key, available.get(key)]);
        const [modelSelection, relief] = await Promise.all([
            details.models && read.models(keys, catalog.version, details.modelCamera),
            details.relief && readRelief(details.relief, catalog.dir, catalog.version)
        ]);
        const status = { version: catalog.version, tiles, incomplete: incomplete.size > 0 };
        if (windowedRoads && incomplete.size) {
            status.incompleteTiles = Array.from(incomplete);
            status.incompleteLineTiles = Array.from(incompleteLines);
            status.incompleteTerrainTiles = Array.from(incompleteTerrain);
        }
        return Object.assign(status, modelSelection, relief);
    }
    read.models = async (keys, version, camera, current = () => true) => {
        const owner = catalog;
        if (!owner || owner.version !== version || !current()) return;
        const fresh = () => owner === catalog && current();
        const selection = await readModels(keys, memberRequests(ancestors(keys), owner.rows).files.keys(), version, camera, fresh);
        if (fresh()) return selection;
    };
    read.routing = (keys, version, visibleKeys, previewMember) =>
        catalog && catalog.version === version ? readRouting(keys, now(), visibleKeys, previewMember) : Promise.resolve();
    const routingNameRefs = createRoutingNameSource(run);
    read.routingNameRefs = (aliases, version, current) => {
        const owner = catalog;
        if (!owner || owner.version !== version) return [];
        return routingNameRefs(aliases, owner.members, version, () => owner === catalog && current());
    };
    let readNames;
    read.mapNames = (keys, version, current, regionalPlaces) => {
        const owner = catalog;
        if (!owner || version !== owner.version) return [];
        if (!readNames) readNames = createMapNameSource(run);
        return readNames(keys, memberRequests(ancestors(keys), owner.rows).files.keys(), version,
            () => owner === catalog && current(), regionalPlaces, owner.localPlaces);
    };
    read.landmarkNames = (keys, version) => readNames && catalog && version === catalog.version ?
        readNames.landmarks(keys, version) : [];
    let roadNames;
    read.roadNames = (keys, version) => {
        if (!catalog || version !== catalog.version) return [];
        if (!roadNames) roadNames = createRoadNameSource(run);
        return roadNames(keys, catalog.members, version);
    };
    let localPois;
    read.localPois = (keys, version, current) => {
        if (!catalog || version !== catalog.version || !keys.length) return { points: [], incomplete: [] };
        if (!localPois) localPois = createLocalPoiSource(run);
        return localPois(memberRequests(keys, catalog.rows, true).files, version, current);
    };
    return read;
}

module.exports = { createSource, readIndex, memberRequests };
