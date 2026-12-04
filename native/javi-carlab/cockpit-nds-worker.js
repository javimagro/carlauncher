'use strict';

const { createSource } = require('./cockpit-nds-source');

function pack(tiles) {
    const nonempty = tiles.filter(tile => tile[1].length).length;
    const budget = Math.floor(16000 / Math.max(1, nonempty));
    return tiles.map(([id, roads]) => {
        const lines = [];
        let left = budget;
        const sorted = roads.slice().sort((a, b) => b.points.length - a.points.length);
        for (const { kind, points } of sorted) {
            if (points.length > left) continue;
            left -= points.length;
            const line = [kind === 'linked' ? 1 : 0];
            for (const { latitude, longitude } of points) {
                line.push(Math.round(latitude * 1e6), Math.round(longitude * 1e6));
            }
            lines.push(line);
        }
        return [id, lines];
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
