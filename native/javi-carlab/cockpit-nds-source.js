'use strict';

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { tileId, tileOrigin, decodeRoads } = require('./cockpit-nds-tiles');

const carMaps = '/mnt/dataro/hddata/nav/database/active';
const maxBytes = 8 * 1024 * 1024;
const levels = [11, 13, 15];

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

function readIndex(buffer, dir) {
    const rows = [];
    for (const line of buffer.toString('utf8').trim().split('\n')) {
        const [l, id, w, h, uri] = line.split('\t');
        const level = Number(l), key = Number(id), width = Number(w), height = Number(h);
        const file = /^(?:file:)?(?:ME__\/)?(E[0-9A-Z]{2}\/NHE[0-9A-Z]{5}\.NDS)$/.exec(uri || '');
        if (!levels.includes(level) || !Number.isInteger(key) || !file ||
            !Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) continue;
        const tile = tileOrigin(key);
        if (tile.level === level) rows.push({ tile, width, height, file: path.join(dir, file[1]) });
    }
    if (!rows.length) throw Error('NDS tile index');
    return rows;
}

function memberRequests(keys, index) {
    const files = new Map(), associated = new Map();
    for (const key of keys) {
        const { level, x, y } = tileOrigin(key);
        for (const row of index) {
            const origin = row.tile;
            const wrap = Math.pow(2, level + 1);
            const dx = (x - origin.x + wrap) % wrap;
            if (level !== origin.level || dx >= row.width || y < origin.y || y >= origin.y + row.height) continue;
            if (!files.has(row.file)) files.set(row.file, new Set());
            files.get(row.file).add(key);
            associated.set(key, true);
        }
    }
    return { files, associated };
}

function readTileReply(buffer, requested) {
    const results = new Map();
    let at = 0;
    while (at < buffer.length) {
        if (buffer.length - at < 8) throw Error('NDS reply header');
        const key = buffer.readInt32LE(at), size = buffer.readUInt32LE(at + 4);
        at += 8;
        if (!requested.has(key) || !size || at + size > buffer.length) throw Error('NDS reply size');
        try { results.set(key, decodeRoads(buffer.subarray(at, at + size), key)); }
        catch (_) { /* A bad tile must not hide valid tiles from the same NDS member. */ }
        at += size;
    }
    return results;
}

function ancestors(keys) {
    const all = new Set(keys);
    for (const key of keys) {
        const { level, x, y } = tileOrigin(key);
        for (let parent = level - 2; parent >= 11; parent -= 2) {
            const scale = Math.pow(2, level - parent);
            all.add(tileId(parent, Math.floor(x / scale), Math.floor(y / scale)));
        }
    }
    return all;
}

function createSource({ root = carMaps, binary = path.join(__dirname, 'bin/nds-read'), now = Date.now } = {}) {
    let catalog, nextCheck = 0, cachedPoints = 0;
    const cache = new Map();
    function run(args) {
        return new Promise((resolve, reject) => {
            execFile(binary, args, { encoding: 'buffer', maxBuffer: maxBytes, timeout: 1250, windowsHide: true },
                (error, output) => error ? reject(Error('NDS auxiliary read')) : resolve(output));
        });
    }
    function remember(key, roads) {
        const vertices = roads.reduce((sum, road) => sum + road.points.length, 0);
        cache.set(key, { roads, vertices });
        cachedPoints += vertices;
        while (cache.size > 112 || cachedPoints > 95000) {
            const oldest = cache.keys().next().value;
            cachedPoints -= cache.get(oldest).vertices;
            cache.delete(oldest);
        }
    }
    return async function read(keys) {
        const at = now();
        if (!catalog || at >= nextCheck) {
            const info = product(root);
            if (!catalog || catalog.version !== info.version) {
                catalog = { version: info.version, rows: readIndex(await run(['index', info.file]), info.dir) };
                cache.clear();
                cachedPoints = 0;
            }
            nextCheck = at + 60000;
        }
        const wanted = ancestors(keys);
        const missing = new Set();
        const available = new Map();
        for (const key of wanted) {
            const old = cache.get(key);
            if (old) { cache.delete(key); cache.set(key, old); available.set(key, old.roads); }
            else missing.add(key);
        }
        const { files, associated } = memberRequests(missing, catalog.rows);
        const found = new Map(), incomplete = new Set();
        for (const [member, ids] of files) {
            try {
                const reply = readTileReply(await run(['tiles', member].concat(Array.from(ids, String))), ids);
                for (const [id, roads] of reply) found.set(id, (found.get(id) || []).concat(roads));
            } catch (_) {
                for (const key of ids) incomplete.add(key);
            }
        }
        for (const key of missing) {
            if (incomplete.has(key)) continue;
            const roads = associated.has(key) ? found.get(key) || [] : [];
            remember(key, roads);
            available.set(key, roads);
        }
        return { version: catalog.version, tiles: Array.from(available), incomplete: incomplete.size > 0 };
    };
}

module.exports = { createSource, readIndex, memberRequests };
