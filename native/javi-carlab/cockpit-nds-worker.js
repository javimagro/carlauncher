'use strict';

const { createSource } = require('./cockpit-nds-source');
const { tileOrigin } = require('./cockpit-nds-tiles');

function pack(tiles) {
    const nonempty = tiles.filter(tile => tile[1].roads.length).length;
    const budget = Math.floor(16000 / Math.max(1, nonempty));
    let terrainBudget = 36000;
    const terrainOrder = tiles.map(([id, tile], index) => ({ id, tile, index, level: tileOrigin(id).level }))
        .sort((a, b) => a.level - b.level || a.index - b.index);
    function coordinates(feature) {
        const values = [feature.kind];
        for (const { latitude, longitude } of feature.points)
            values.push(Math.round(latitude * 1e6), Math.round(longitude * 1e6));
        return values;
    }
    return terrainOrder.map(({ id, tile: { roads, terrain } }) => {
        const lines = [];
        let left = budget;
        const sorted = roads.slice().sort((a, b) => b.points.length - a.points.length);
        for (const road of sorted) {
            if (road.points.length > left) continue;
            left -= road.points.length;
            lines.push(coordinates(road));
        }
        // Never send a partial land mesh: a dropped strip would look like sea.
        const count = terrain.reduce((sum, strip) => sum + strip.points.length, 0);
        if (count > terrainBudget) return [id, lines, []];
        terrainBudget -= count;
        return [id, lines, terrain.map(coordinates)];
    });
}

if (require.main === module && typeof process.send === 'function') {
    const read = createSource(process.argv.length > 3 ? { root: process.argv[2], binary: process.argv[3] } : undefined);
    let active = false;
    process.on('disconnect', () => process.exit(0));
    process.on('message', async request => {
        if (active || !request || !Number.isInteger(request.seq) || !Array.isArray(request.keys) ||
            request.keys.length > 64 || request.keys.some(key => !Number.isInteger(key) || (key | 0) !== key)) return;
        active = true;
        try {
            const result = await read(request.keys);
            if (process.connected) process.send({ seq: request.seq, tiles: pack(result.tiles), incomplete: result.incomplete });
        } catch (_) {
            if (process.connected) process.send({ seq: request.seq, unavailable: true });
        } finally { active = false; }
    });
}

module.exports = { pack };
