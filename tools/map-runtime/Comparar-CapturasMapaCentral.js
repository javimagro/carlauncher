'use strict';

// Node on the PC. The report embeds the locally rendered PNGs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const [referenceDir, candidateDir, sceneFile, reportFile, referenceLabel = 'Referencia',
    candidateLabel = 'Candidato'] = process.argv.slice(2);
if (!reportFile) throw Error('Uso: node Comparar-CapturasMapaCentral.js REFERENCIA CANDIDATO ESCENAS_JSON INFORME_HTML [ETIQUETA_REFERENCIA] [ETIQUETA_CANDIDATO]');

const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const scenes = readJson(sceneFile);
const reference = readJson(path.join(referenceDir, 'medicion.json'));
const candidate = readJson(path.join(candidateDir, 'medicion.json'));
assert.deepEqual(reference.box, candidate.box, 'El recorte lógico difiere');
assert.deepEqual(reference.viewport, candidate.viewport, 'Los viewports difieren');
const ids = scenes.map(scene => scene.id);
assert(ids.every(id => typeof id === 'string' && /^[a-z0-9-]+$/.test(id)), 'ID de escena inválido');
assert.equal(new Set(ids).size, ids.length, 'IDs de escena repetidos');
for (const run of [reference, candidate]) {
    assert.deepEqual(run.scenes.map(row => row.id), ids, 'Las escenas deben ser las mismas y estar en el mismo orden');
}

function html(value) {
    return String(value).replace(/[&<>"']/g, char => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[char]);
}

const pngHeader = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const imageWidth = reference.box.w + reference.box.x;
const imageHeight = reference.box.h + reference.box.y;
function image(directory, id, label, sha256) {
    const png = fs.readFileSync(path.join(directory, id + '.png'));
    assert(png.length >= 24 && png.subarray(0, 8).equals(pngHeader), id + ' no es un PNG');
    assert.equal(png.readUInt32BE(16), imageWidth, id + ' tiene otro ancho');
    assert.equal(png.readUInt32BE(20), imageHeight, id + ' tiene otro alto');
    if (sha256 !== undefined) assert.equal(createHash('sha256').update(png).digest('hex'), sha256,
        id + ' no corresponde al PNG de la medición');
    return '<figure><img alt="' + html(id + ' · ' + label) + '" width="' + imageWidth + '" height="' + imageHeight +
        '" loading="lazy" src="data:image/png;base64,' + png.toString('base64') + '"><figcaption>' + html(label) + '</figcaption></figure>';
}

const number = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });
const measurement = (value, units = '') => Number.isFinite(value) ? number.format(value) + units : '—';
const pair = (label, a, b, units) =>
    '<div><dt>' + label + '</dt><dd>' + measurement(a, units) + ' → ' + measurement(b, units) + '</dd></div>';
const layerTitles = { routing: 'Vías de Routing', models: 'Registros de edificios', relief: 'Registros de relieve',
    placeNames: 'Nombres de lugares', streetNames: 'Vías con nombre o referencia', pois: 'Puntos de interés' };
const panels = [];
let covered = 0;
for (const [index, scene] of scenes.entries()) {
    const { id, title = id, zoom, pitch, bearing, speed, theme, missing, route, requiredLayers = [] } = scene;
    const before = reference.scenes[index], after = candidate.scenes[index];
    const expected = !missing, routePoints = route ? route.length : 0;
    assert(Array.isArray(requiredLayers) && requiredLayers.every(layer => Object.hasOwn(layerTitles, layer)),
        id + ' capas requeridas inválidas');
    for (const row of [before, after]) {
        for (const layer of requiredLayers) {
            assert(Number.isSafeInteger(row.layers?.[layer]) && row.layers[layer] > 0,
                id + ' falta acreditar la capa: ' + layer);
        }
        assert.equal(row.ready, expected, id + ' no coincide con la cobertura del ensayo');
        assert.equal(row.routePoints, routePoints, id + ' no usó el trazado de ensayo previsto');
        assert(row.calibration.length === 3 && row.calibration.every(point =>
            point.length === 2 && point.every(Number.isFinite)), id + ' no tiene tres anclajes válidos');
    }
    const offset = Math.max(...before.calibration.flat().map((value, i) => Math.abs(value - after.calibration.flat()[i])));
    assert(offset <= .01, id + ' usa cámaras distintas (diferencia de anclaje ' + offset + ' px)');
    if (expected) covered++;
    const subtitle = [
        theme === 'night' ? 'Noche' : 'Día',
        pitch ? 'Perspectiva ' + measurement(pitch, '°') : 'Planta',
        'Zoom ' + measurement(zoom),
        'Rumbo ' + measurement(bearing, '°'),
        'Velocidad de ensayo ' + measurement(speed, ' km/h')
    ].concat(route ? ['Trazado de ensayo de ' + routePoints + ' puntos'] : []).join(' · ');
    const metrics = expected ? '<dl>' +
        pair('Primer mapa en PC', before.firstMapMs, after.firstMapMs, ' ms') +
        pair('p95 de preparación en PC', before.cpuFrameMs?.p95, after.cpuFrameMs?.p95, ' ms') +
        pair('Mediana de órdenes', before.words?.p50, after.words?.p50) +
        requiredLayers.map(layer => pair(layerTitles[layer], before.layers[layer], after.layers[layer])).join('') + '</dl>' :
        '<p>Control sin cobertura de la muestra local en ambas revisiones.</p>';
    panels.push('<section><h2>' + html(title) + '</h2><p>' + html(subtitle) + '</p><div class="pair">' +
        image(referenceDir, id, referenceLabel, before.imageSha256) +
        image(candidateDir, id, candidateLabel, after.imageSha256) + '</div>' + metrics + '</section>');
}

const summary = covered + ' escenas con cartografía BMW y ' + (scenes.length - covered) + ' controles sin cobertura local.';
fs.writeFileSync(reportFile, '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" ' +
    'content="width=device-width, initial-scale=1"><title>Comparativa del mapa principal de BMWLauncher</title><style>' +
    'body{font:16px/1.5 system-ui,sans-serif;background:#f4f6f7;color:#172734;margin:32px auto;padding:0 24px;max-width:1450px}' +
    'h1,h2{line-height:1.2}h2{font-size:21px;margin:0}section{padding:24px;margin:20px 0;background:#fff;border:1px solid #d5dee4;border-radius:12px}' +
    'p{margin:.5em 0 1em;color:#3e5261}.pair,dl{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}' +
    'figure,dd{margin:0}img{width:100%;height:auto;display:block}figcaption,dt{font-weight:600;margin-top:8px}' +
    'dl{grid-template-columns:repeat(auto-fit,minmax(170px,1fr));margin-bottom:0}dd{font-variant-numeric:tabular-nums}' +
    '@media(max-width:720px){.pair{grid-template-columns:1fr}section{padding:12px}body{padding:0 12px}}' +
    '</style><body><h1>Mapa principal de BMWLauncher</h1><p>' + html(summary) +
    ' Se verificaron tres anclajes por escena con una tolerancia de 0,01 píxeles lógicos.</p>' +
    '<p>La cámara se fija para cada pareja. El encuadre del ensayo puede superar el que admitían los controles de una revisión histórica.</p>' +
    '<p>Capturas y tiempos del emulador en el PC. Los tiempos se toman antes de la transferencia y la presentación en la unidad.</p>' +
    panels.join('') + '</body></html>');
console.log(summary + ' Informe guardado en ' + reportFile);
