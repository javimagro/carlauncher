'use strict';

const { rgba } = require('./vendor/kit_canvas');
const { mapProjection } = require('./cockpit-free-map');
const { mapGround } = require('./cockpit-view');

function opaque(color) {
    return new Uint32Array(Uint8Array.from(rgba(color)).buffer)[0];
}

// CarLauncher cockpit_google_map_style.json.
const land = opaque(mapGround), urban = opaque('#153044'), water = opaque('#176b97');

// Sample pixel centres. Coverage at shared triangle edges must be solid:
// antialiasing separate triangles would make the strip boundaries visible.
function rasterizer(surface, area) {
    const { w, d } = surface;
    const pixels = new Uint32Array(d.buffer, d.byteOffset, d.length / 4);
    const xMin = area.x, xMax = area.x + area.w, yMin = area.y, yMax = area.y + area.h;
    function span(top, bottom, start, end, color) {
        const from = Math.max(yMin, Math.ceil(top[1] - 0.5));
        const to = Math.min(yMax, Math.ceil(bottom[1] - 0.5));
        if (from >= to) return;
        const dx = (bottom[0] - top[0]) / (bottom[1] - top[1]);
        const longDx = (end[0] - start[0]) / (end[1] - start[1]);
        for (let y = from; y < to; y++) {
            const a = top[0] + (y + 0.5 - top[1]) * dx;
            const b = start[0] + (y + 0.5 - start[1]) * longDx;
            const left = Math.max(xMin, Math.ceil(Math.min(a, b) - 0.5));
            const right = Math.min(xMax, Math.ceil(Math.max(a, b) - 0.5));
            if (right > left) pixels.fill(color, w * y + left, w * y + right);
        }
    }
    return function triangle(a, b, c, color) {
        if (a[1] > b[1]) { const p = a; a = b; b = p; }
        if (b[1] > c[1]) { const p = b; b = c; c = p; }
        if (a[1] > b[1]) { const p = a; a = b; b = p; }
        span(a, b, a, c, color);
        span(b, c, a, c, color);
    };
}

function drawTerrain(surface, area, position, zoom, orientation, tiles) {
    if (!tiles.length) return;
    const { screen } = mapProjection(area, position, zoom, orientation);
    const triangle = rasterizer(surface, area);
    function strip(points, color) {
        const pixels = points.map(screen);
        for (let i = 2; i < pixels.length; i++) triangle(pixels[i - 2], pixels[i - 1], pixels[i], color);
    }
    const colors = { land, urban, water };
    for (const tile of tiles) {
        // The coastal land mesh separates water from land within this tile.
        // Uncovered tiles retain the neutral background from the map.
        if (tile.corners.length) strip(tile.corners, water);
        for (const kind of Object.keys(colors)) {
            for (const mesh of tile.terrain) {
                if (kind === mesh.kind) strip(mesh.points, colors[kind]);
            }
        }
    }
}

module.exports = { drawTerrain };
