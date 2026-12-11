'use strict';

const { vegetationFade } = require('./map-style');

function groupVegetation(tiles) {
    const meshes = [], parents = [], geometry = [], vertices = new Map(), edges = new Map();
    function root(index) {
        while (parents[index] !== index) {
            parents[index] = parents[parents[index]];
            index = parents[index];
        }
        return index;
    }

    for (const tile of tiles) for (const mesh of tile.terrain) {
        if (!vegetationFade[mesh.kind]) continue;
        const index = meshes.length, prefix = mesh.kind + ':' + tile.level + ':';
        meshes.push(mesh);
        parents.push(index);
        const points = mesh.points.map(point => point.mercator);
        const ids = points.map(([x, y]) => {
            const key = prefix + (x === 256 ? 0 : x) + ':' + y;
            if (!vertices.has(key)) vertices.set(key, vertices.size);
            return vertices.get(key);
        });
        let area = 0, east = 0, north = 0;
        function joinEdge(a, b) {
            const high = Math.max(a, b);
            const key = high * (high + 1) / 2 + Math.min(a, b);
            if (!edges.has(key)) edges.set(key, index);
            else parents[root(index)] = root(edges.get(key));
        }
        for (let i = 2; i < points.length; i++) {
            const a = points[i - 2], b = points[i - 1], c = points[i];
            const size = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
            if (!size) continue;
            area += size;
            east += size * (a[0] + b[0] + c[0]) / 3;
            north += size * (a[1] + b[1] + c[1]) / 3;
            joinEdge(ids[i - 2], ids[i - 1]);
            joinEdge(ids[i - 1], ids[i]);
            joinEdge(ids[i], ids[i - 2]);
        }
        geometry.push({ area, centre: area ? [east / area, north / area] : null });
    }

    const groups = new Map(), surfaces = new Map();
    for (let i = 0; i < meshes.length; i++) {
        const { area, centre } = geometry[i];
        if (!area) continue;
        const owner = root(i);
        let group = groups.get(owner);
        if (!group) {
            group = { area: 0, centre: [0, 0], reference: centre[0] };
            groups.set(owner, group);
        }
        const dx = (centre[0] - group.reference + 384) % 256 - 128;
        group.area += area;
        group.centre[0] += dx * area;
        group.centre[1] += centre[1] * area;
        surfaces.set(meshes[i], group);
    }
    for (const group of groups.values()) {
        group.centre[0] = (group.reference + group.centre[0] / group.area + 256) % 256;
        group.centre[1] /= group.area;
    }
    return surfaces;
}

function createVegetation() {
    let previous, terrain, surfaces;
    return tiles => {
        if (tiles !== previous) {
            // Camera updates and auxiliary layers may rebuild the list of tiles
            // while the actual ground meshes retain their identity.
            if (!terrain || terrain.size !== tiles.length || tiles.some(tile => !terrain.has(tile.terrain))) {
                surfaces = groupVegetation(tiles);
                terrain = new Set(tiles.map(tile => tile.terrain));
            }
            previous = tiles;
        }
        return surfaces;
    };
}

module.exports = { createVegetation };
