'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { projection, guiding, observe } = require('../../tools/Observar-Parada-AA');

function session(active, metadata, readPoints) {
    const closed = [], opened = [];
    const builders = { async buildAndInitTypedProxy(name, instance) {
        opened.push(name);
        if (name === projection) {
            assert.equal(instance, 'AndroidAutoProjectedManagerInst1');
            return {
                projectedGuidanceActive: { getValue: () => active.shift() },
                projectedGuidanceMetadataAvailable: { getValue: () => metadata.shift() },
                dispose: () => closed.push(name)
            };
        }
        assert.equal(name, guiding);
        assert.equal(instance, 'Main_Instance');
        return { waypoints: { getValue: readPoints }, dispose: () => closed.push(name) };
    } };
    return { run: () => observe(builders), closed, opened };
}

test('projected charging probe retains BMW flags and omits route identifiers and coordinates', async () => {
    const sample = session([true, true], [true, true], () => [
        { position: { coordinatesValid: true, latitude: 40, longitude: -2 }, isChargingStation: true, isCheckeredFlag: false },
        { position: { coordinatesValid: true, latitude: 94, longitude: 1 }, isChargingStation: false, isCheckeredFlag: true },
        {}
    ]);
    assert.deepEqual(await sample.run(), { estado: 'lectura-proyectada', destinos: [
        { cargador: true, destinoFinal: false, posicionValida: true },
        { cargador: false, destinoFinal: true, posicionValida: false },
        { cargador: null, destinoFinal: null, posicionValida: false }
    ] });
    assert.deepEqual(sample.closed, [guiding, projection]);
});

test('inactive AA or absent metadata do not expose waypoints from another provider', async () => {
    for (const [active, metadata, estado] of [[false, true, 'sin-guiado-AA'], [true, false, 'sin-metadatos-AA']]) {
        const sample = session([active], [metadata]);
        assert.deepEqual(await sample.run(), { estado });
        assert.deepEqual(sample.opened, [projection]);
        assert.deepEqual(sample.closed, [projection]);
    }
});

test('a failed read or a change of guidance discards the list and closes both proxies', async () => {
    const sample = session([true, false], [true, false], () => [{ isChargingStation: true }]);
    assert.deepEqual(await sample.run(), { estado: 'guiado-o-metadatos-perdidos' });
    assert.deepEqual(sample.closed, [guiding, projection]);
    const failed = session([true], [true], () => { throw new Error('unavailable'); });
    await assert.rejects(failed.run(), /unavailable/);
    assert.deepEqual(failed.closed, [guiding, projection]);
});
