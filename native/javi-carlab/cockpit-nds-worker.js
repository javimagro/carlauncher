'use strict';

const { createSource } = require('./cockpit-nds-source');
const { tileOrigin } = require('./cockpit-nds-tiles');

function pack(tiles) {
    let roadBudget = 40000;
    let terrainBudget = 36000;
    const terrainOrder = tiles.map(([id, tile], index) => ({ id, tile, index, level: tileOrigin(id).level }))
        .sort((a, b) => a.level - b.level || a.index - b.index);
    function coordinates(feature) {
        const values = [feature.kind];
        for (const { latitude, longitude } of feature.points)
            values.push(Math.round(latitude * 1e6), Math.round(longitude * 1e6));
        return values;
    }
    const linesByTile = new Map();
    for (const [id, { roads }] of tiles) {
        const count = roads.reduce((sum, line) => sum + line.points.length, 0);
        // Include complete road tiles, including short junction arcs.
        if (!count || count > roadBudget) continue;
        roadBudget -= count;
        linesByTile.set(id, roads.map(coordinates));
    }
    return terrainOrder.map(({ id, tile: { terrain } }) => {
        const lines = linesByTile.get(id) || [];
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
            const relief = Array.isArray(request.relief) && request.relief.length <= 24 &&
                request.relief.every(key => Number.isInteger(key) && (key | 0) === key) ? request.relief : undefined;
            const result = await read(request.keys, { models: request.models === true, landCover: request.landCover === true, relief });
            if (process.connected) process.send({ seq: request.seq, tiles: pack(result.tiles), version: result.version,
                models: result.models, relief: result.relief, incomplete: result.incomplete });
        } catch (_) {
            if (process.connected) process.send({ seq: request.seq, unavailable: true });
        } finally { active = false; }
    });
}

module.exports = { pack };
