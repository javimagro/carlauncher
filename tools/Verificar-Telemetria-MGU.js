'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const assert = require('assert');
const { signals, comfortSignals } = require('../apps/javi_carlauncher/telemetria-mgu.js');
const { service: tasu, instance: tasuInstance } = require('../apps/javi_carlauncher/potencia-hv.js');
const manifest = require('../apps/javi_carlauncher/package/manifest.json');

function verifyCatalog(catalog) {
    for (const [service, instance, fields] of signals.concat(comfortSignals)) {
        const definition = catalog.interfaces[service];
        const instanceId = catalog.instanceIDs[service] && catalog.instanceIDs[service][instance];
        if (!definition || !Number.isInteger(instanceId)) {
            throw new Error('Falta la instancia ' + service + ' / ' + instance);
        }
        const proxy = manifest.proxies[service];
        assert(proxy && proxy.instances.includes(instance), service + ': falta permiso para ' + instance);
        for (const [name, [mode, ...paths]] of Object.entries(fields)) {
            const field = definition.fields[name];
            for (const access of mode) {
                const operation = field && field[access === 'r' ? 'getter' : 'notifier'];
                if (!operation || !Number.isInteger(operation.id) || operation.id <= 0) {
                    throw new Error('Falta la lectura de ' + service + '.' + name);
                }
                assert(proxy.attributes && (proxy.attributes[name] || '').includes(access),
                    service + '.' + name + ': falta permiso ' + access);
            }
            for (const memberPath of paths) {
                let type = catalog.datatypes[field.dataRef];
                for (const member of memberPath.split('.')) {
                    const array = member.endsWith('[]');
                    const key = array ? member.slice(0, -2) : member;
                    const entry = type && type.members && type.members.find((item) => item.name === key);
                    if (!entry || Boolean(entry.dimension) !== array) {
                        throw new Error('Falta ' + memberPath + ' en ' + service + '.' + name);
                    }
                    type = catalog.datatypes[entry.dataRef];
                }
            }
        }
    }
    for (const [service, instance, fields] of comfortSignals) {
        const definition = catalog.interfaces[service];
        assert.strictEqual(catalog.instanceIDs[service][instance], 1, service);
        assert.deepStrictEqual(manifest.proxies[service], { instances: [instance],
            attributes: Object.fromEntries(Object.entries(fields).map(([field, [access]]) => [field, access])) }, service);
        Object.keys(fields).filter(name => service.endsWith('.ClimateMaster') || name === 'windowStatus').forEach(name => {
            assert.strictEqual(definition.fields[name].dimension, 1, name);
            assert.strictEqual(definition.fields[name].arrayMaxLength, name === 'windowStatus' ? 4 : 6, name);
        });
    }
    const position = catalog.datatypes['de.bmw.body.doorsandwindowstypes.DoorsAndWindowsTypes.PositionWindowRegulator'];
    assert.deepStrictEqual(position.items, { FENSTER_GESCHLOSSEN: 0, FENSTER_OFFEN: 2, SIGNAL_UNGUELTIG: 3, ZWISCHENSTELLUNG: 1 });
    const { methods, events } = catalog.interfaces[tasu];
    assert.strictEqual(catalog.instanceIDs[tasu][tasuInstance], 128);
    assert.strictEqual(methods.sendTasuRequest.methodId, 1);
    assert.strictEqual(events.sendTasuResponse.eventId, 32769);
    assert.strictEqual(events.sendTasuResponse.selective, true);
    assert.deepStrictEqual(events.sendTasuResponse.eventgroups, [1]);
    assert.deepStrictEqual(manifest.proxies[tasu], {
        instances: [tasuInstance], methods: ['sendTasuRequest'], broadcasts: ['sendTasuResponse']
    }, tasu);
}

function readCatalog(file) {
    const bytes = fs.readFileSync(file);
    if (path.extname(file) === '.json') return JSON.parse(bytes);
    const member = bytes.indexOf('/etc/oap/someip/someip-interfaces.json');
    if (member === -1) throw new Error('El paquete SWFL no contiene el catálogo SOME/IP');
    // Cabecera observada en SWFL 000056EE 036_010_004.
    return JSON.parse(zlib.inflateSync(bytes.subarray(member + 66), { maxOutputLength: 8 * 1024 * 1024 }));
}

const catalogPath = process.argv[2];
if (!catalogPath) throw new Error('Uso: node tools/Verificar-Telemetria-MGU.js <someip-interfaces.json o SWFL 000056EE>');
verifyCatalog(readCatalog(catalogPath));
console.log('Catálogo y permisos OAP de telemetría verificados.');
