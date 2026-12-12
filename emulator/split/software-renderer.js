'use strict';

// PC screenshot helper only. Match the renderer's scissor and solid triangle
// coverage without modifying the kit shipped with the car.
const fs = require('node:fs');
const Module = require('node:module');
const path = require('node:path');
const filename = require.resolve('../../native/javi-carlab/vendor/kit_record');
const original = fs.readFileSync(filename, 'utf8');
const scissor = `let clip = null, scissored, transformed = false;
    function flushClip() {
        if (!clip) return;
        const [left, top, right, bottom] = clip;
        if (right <= left || bottom <= top) return;
        for (let row = top; row < bottom; row++) {
            const start = (row * real.w + left) * 4, end = (row * real.w + right) * 4;
            real.d.set(scissored.d.subarray(start, end), start);
        }
    }
    function startClip(x, y, w, h) {
        flushClip();
        clip = [Math.max(0, Math.floor(x)), Math.max(0, Math.floor(y)),
            Math.min(real.w, Math.ceil(x + w)), Math.min(real.h, Math.ceil(y + h))];
        if (!scissored) scissored = new Canvas(real.w, real.h);
        scissored.d.set(real.d);
        if (!transformed) cv = scissored;
    }`;
let source = original;
for (const [pattern, replacement] of [
    ['let clip = null;', scissor],
    [/case OP\.CLIP: clip = \[f\[i\], f\[i \+ 1\], f\[i \+ 2\], f\[i \+ 3\]\]; i \+= 4; break;[^\r\n]*/,
        'case OP.CLIP: startClip(f[i], f[i + 1], f[i + 2], f[i + 3]); i += 4; break;'],
    ['case OP.NOCLIP: clip = null; break;',
        'case OP.NOCLIP: flushClip(); clip = null; cv = transformed ? NOP : real; break;'],
    ['case OP.XF: cv = f[i] > 0 ? NOP : real; i += 3; break;',
        'case OP.XF: transformed = f[i] > 0; cv = transformed ? NOP : clip ? scissored : real; i += 3; break;'],
    ['default: return real;', 'default: flushClip(); return real;'],
    ['void clip;', 'flushClip();'],
    // Keep the existing rasterization of cached artwork, including the vehicle marker.
    ['function play(words, real)', 'function play(words, real, cachedLayer)'],
    ['play(L.words, L.soft);', 'play(L.words, L.soft, true);'],
    ['if (a === second && a === third) cv.triangle(points, col(a));',
        'if (a === second && a === third) { const flat = col(a); ' +
        'if (cachedLayer) cv.triangle(points, flat); else cv.convex(points, flat, () => flat); }']
]) {
    const updated = source.replace(pattern, replacement);
    if (source === updated) throw Error('Revisar el adaptador gráfico al actualizar kit_record');
    source = updated;
}
const software = new Module(filename, module);
software.filename = filename;
software.paths = Module._nodeModulePaths(path.dirname(filename));
software._compile(source, filename);
require.cache[filename] = software;
module.exports = software.exports;
