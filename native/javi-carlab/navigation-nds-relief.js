'use strict';

const fs = require('fs');
const path = require('path');
const { bitReader, readRecords, skipAttributes, skipTextureDescriptor } = require('./navigation-nds-mesh');
const { tileId, tileOrigin } = require('./cockpit-nds-tiles');
const partitions = { 9: [117, 81], 10: [56, 39], 11: [27, 19] };
const maxReliefTiles = 24, maxReliefVertices = 2048, maxReliefFaces = 6000;

function reliefKeys(keys, zoom) {
    const level = Math.max(9, Math.min(11, Math.floor(zoom - 3)));
    const result = new Set();
    for (const id of keys) {
        const origin = tileOrigin(id), shift = Math.pow(2, origin.level - level);
        result.add(tileId(level, Math.floor(origin.x / shift), Math.floor(origin.y / shift)));
    }
    return Array.from(result).slice(0, maxReliefTiles);
}

function parseStrip(bits, pointCount, emit) {
    const width = bits.read(5) + 1;
    bits.align();
    const count = bits.var32();
    if (count > 16000) throw Error('NDS relief strip');
    let a, b;
    for (let i = 0; i < count; i++) {
        const c = bits.read(width);
        if (c >= pointCount) throw Error('NDS relief index');
        if (i >= 2 && a !== b && a !== c && b !== c) {
            if (i % 2) emit(b, a, c);
            else emit(a, b, c);
        }
        a = b; b = c;
    }
}

function decodeRelief(blob, id, altitude) {
    const { level, x, y } = tileOrigin(id);
    if (level < 9 || level > 11 || !Number.isInteger(altitude) || altitude < -500 || altitude > 9000)
        throw Error('NDS relief parameters');
    const bits = bitReader(blob);
    const xyBits = 32 - level, zBits = bits.read(5) + 1;
    const exponent = bits.signed(3), flags = bits.read(2);
    // This product uses a self-contained triangular surface in metres.
    // Other products can carry a regular grid or share a separate pattern.
    if (flags !== 0 || exponent !== 0) throw Error('NDS relief encoding');
    bits.align();
    const count = bits.var32(), half = Math.pow(2, 30 - level);
    if (count < 3 || count > maxReliefVertices) throw Error('NDS relief vertices');
    const cx = (2 * x + 1) * half, cy = (2 * y + 1) * half;
    const points = [];
    for (let i = 0; i < count; i++) {
        const east = bits.signed(xyBits), north = bits.signed(xyBits), elevation = altitude + bits.signed(zBits);
        if (Math.abs(east) > half || Math.abs(north) > half || elevation < -500 || elevation > 9000)
            throw Error('NDS relief vertex bounds');
        points.push([cx + east, cy + north, elevation * 100]);
    }
    bits.skip(count * 16); // encoded normals
    const indices = [];
    let surfaceArea = 0;
    const ignore = () => {};
    for (let section = 0; section < 6; section++) {
        const kind = bits.var32(), parts = bits.read(16);
        if (kind !== partitions[level][section < 2 ? 0 : 1] || parts > 256) throw Error('NDS relief partition');
        function emit(a, b, c) {
            if (section >= 2) return;
            const u = points[a], v = points[b], w = points[c];
            const cross = (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]);
            if (!cross) return;
            surfaceArea += Math.abs(cross) / 2;
            if (cross > 0) indices.push(a, b, c);
            else indices.push(a, c, b);
            if (indices.length > 12000) throw Error('NDS relief triangles');
        }
        for (let part = 0; part < parts; part++) {
            bits.skip(8);
            if (bits.read(1)) skipAttributes(bits);
            const strips = bits.var15();
            if (strips > 512) throw Error('NDS relief material');
            for (let i = 0; i < strips; i++) {
                if (bits.read(1)) skipTextureDescriptor(bits);
                parseStrip(bits, count, emit);
            }
        }
        parseStrip(bits, count, section < 2 ? emit : ignore);
    }
    bits.finish();
    if (surfaceArea !== 4 * half * half) throw Error('NDS relief coverage');
    return { points, indices };
}

function createReliefSource(run) {
    let version, member;
    const cache = new Map();
    return async function readRelief(keys, mapDirectory, mapVersion) {
        if (mapVersion !== version) {
            const dir = path.join(path.dirname(mapDirectory), 'TE__');
            let nextMember;
            try {
                const files = await new Promise((resolve, reject) => fs.readdir(dir, (error, names) => {
                    if (error && error.code !== 'ENOENT') reject(error);
                    else resolve(names || []);
                }));
                const terrain = files.filter(name => /^NDE__[A-Z0-9]+\.NDS$/.test(name));
                const products = files.filter(name => /^0TE__[A-Z0-9]+\.NDS$/.test(name));
                if (terrain.length === 1 && products.length === 1) {
                    const metadata = await run(['relief-metadata', path.join(dir, products[0])], 500);
                    if (metadata.length > 8) nextMember = path.join(dir, terrain[0]);
                }
            } catch (_) { return { reliefIncomplete: true }; }
            version = mapVersion;
            member = nextMember;
            cache.clear();
        }
        if (!member || !keys.length) return { relief: [], reliefSignature: '' };
        const selected = Array.from(new Set(keys));
        // Keep this window's cached tiles when a new set pushes older ones out.
        for (const key of selected) if (cache.has(key)) {
            const mesh = cache.get(key);
            cache.delete(key);
            cache.set(key, mesh);
        }
        const missing = selected.filter(key => !cache.has(key));
        if (missing.length) {
            let rows;
            try { rows = readRecords(await run(['relief', member].concat(missing.map(String)), 850)); }
            catch (_) { return { reliefIncomplete: true }; }
            for (const key of missing) {
                let mesh;
                const row = rows.get(key);
                if (row && row.length > 12 && row.readInt32LE(4) === 0 && row.readUInt32LE(8) === row.length - 12) {
                    try { mesh = decodeRelief(row.slice(12), key, row.readInt32LE(0)); }
                    catch (_) { /* Unsupported tile. Leave the base map visible. */ }
                }
                if (cache.size >= 36) cache.delete(cache.keys().next().value);
                cache.set(key, mesh);
            }
        }
        const relief = [], signature = [];
        let budget = maxReliefFaces;
        for (const key of selected) {
            const mesh = cache.get(key);
            if (!mesh || mesh.indices.length / 3 > budget) continue;
            budget -= mesh.indices.length / 3;
            relief.push(mesh);
            signature.push(key);
        }
        return { relief, reliefSignature: signature.join(',') };
    };
}

module.exports = { createReliefSource, decodeRelief, reliefKeys, maxReliefTiles, maxReliefVertices, maxReliefFaces };
