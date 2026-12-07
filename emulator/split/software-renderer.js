'use strict';

// PC screenshot helper only. Match the renderer's scissor and solid triangle
// coverage without modifying the kit shipped with the car.
const fs = require('node:fs');
const Module = require('node:module');
const path = require('node:path');
const filename = require.resolve('../../native/javi-carlab/vendor/kit_record');
const original = fs.readFileSync(filename, 'utf8');
const pattern = /case OP\.CLIP: clip = \[f\[i\], f\[i \+ 1\], f\[i \+ 2\], f\[i \+ 3\]\]; i \+= 4; break;[^\r\n]*/;
const flatTriangle = 'if (a === second && a === third) cv.triangle(points, col(a));';
const playLayer = 'play(L.words, L.soft);';
if (!pattern.test(original) || !original.includes(flatTriangle) || !original.includes(playLayer)) {
    throw new Error('Revisar el adaptador gráfico al actualizar kit_record');
}
const source = original.replace(pattern,
    'case OP.CLIP: clip = [f[i], f[i + 1], f[i + 2], f[i + 3]].map(Math.round); i += 4; cv = new Canvas(real.w, real.h); cv.d.set(real.d); break;')
    .replace('case OP.NOCLIP: clip = null; break;',
        'case OP.NOCLIP: if (clip) { const [x, y, w, h] = clip; for (let row = Math.max(0, y); row < Math.min(real.h, y+h); row++) { const start = (row * real.w + Math.max(0,x)) * 4; const end = (row * real.w + Math.min(real.w,x+w)) * 4; real.d.set(cv.d.subarray(start,end),start); } cv = real; clip = null; } break;')
    // Apply the shared-edge rule to the scene and keep the preview's cached
    // artwork rasterization, including the vehicle marker.
    .replace('function play(words, real)', 'function play(words, real, cachedLayer)')
    .replace(playLayer, 'play(L.words, L.soft, true);')
    .replace(flatTriangle, 'if (a === second && a === third) { const flat = col(a); ' +
        'if (cachedLayer) cv.triangle(points, flat); else cv.convex(points, flat, () => flat); }');
const software = new Module(filename, module);
software.filename = filename;
software.paths = Module._nodeModulePaths(path.dirname(filename));
software._compile(source, filename);
require.cache[filename] = software;
module.exports = software.exports;
