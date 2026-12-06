'use strict';

// File access and JSON decoding run only in the road-alert worker.
const fs = require('fs');
function openCatalog(file) {
    const fd = fs.openSync(file, 'r');
    function read(at, size, max) {
        if (!Number.isSafeInteger(at) || at < 0 || !Number.isInteger(size) || size < 0 || size > max)
            throw new Error('Invalid radar block');
        const buffer = Buffer.alloc(size);
        let offset = 0;
        while (offset < size) {
            const n = fs.readSync(fd, buffer, offset, size - offset, at + offset);
            if (!n) throw new Error('Incomplete radar catalog');
            offset += n;
        }
        return buffer;
    }
    try {
        const prefix = read(0, 8, 8);
        if (prefix.toString('ascii', 0, 4) !== 'RAD1') throw new Error('Invalid radar catalog');
        const size = prefix.readUInt32LE(4), index = JSON.parse(read(8, size, 512 * 1024));
        const regions = new Map();
        return {
            region(lat, lon) {
                const y = Math.floor(lat * 25), x = Math.floor(lon * 25), next = y + ',' + x;
                const cached = regions.get(next);
                if (cached) { regions.delete(next); regions.set(next, cached); return cached; }
                const roads = new Map(), cameras = [];
                for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
                    const id = (y + dy) + ',' + (x + dx), entry = index[id];
                    if (!entry) continue;
                    const block = JSON.parse(read(8 + size + entry[0], entry[1], 1024 * 1024));
                    for (const row of block.roads) roads.set(row[0], row);
                    for (const camera of block.cameras) cameras.push(camera);
                }
                const region = require('./road-alert-detector').indexRegion(roads.values(), cameras);
                // Keep the previous window when a GPS fix crosses and recrosses a cell boundary.
                if (regions.size === 2) regions.delete(regions.keys().next().value);
                regions.set(next, region);
                return region;
            },
            close() { regions.clear(); fs.closeSync(fd); }
        };
    } catch (error) { fs.closeSync(fd); throw error; }
}
module.exports = { openCatalog };
