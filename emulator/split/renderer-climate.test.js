'use strict';

const { EventEmitter } = require('node:events');
const test = require('node:test');
const assert = require('node:assert/strict');
const { climateClient } = require('../../native/javi-carlab/renderer-climate');
const store = require('../../mgu-repo.json');
const protection = require('../../native/javi-render-climate/component.json');

const stateEvent = 0x4d520102;
const words = (...values) => {
    const bytes = Buffer.alloc(values.length * 4);
    values.forEach((value, i) => bytes.writeUInt32LE(value, i * 4));
    return bytes;
};

test('climate builds preserve the meaning of native camera coverage on both sides of the transition', () => {
    const events = [];
    const Client = climateClient(class extends EventEmitter {
        _event(type, payload) { events.push([type, payload]); }
    });
    const renderer = new Client();
    renderer.on('state', value => events.push(value));
    renderer.on('native-climate-touch', () => events.push('climate'));

    renderer._event(stateEvent, words(1, 1, 1, 0));
    renderer._event(stateEvent, words(1, 0, 1, 1));
    renderer._event(stateEvent, words(1, 1, 1, 0));
    assert.deepEqual(events, [
        { mode: 'layer', onScreen: true, front: true, covered: false },
        { mode: 'layer', onScreen: false, front: true, covered: true },
        { mode: 'layer', onScreen: true, front: true, covered: false }
    ]);
    renderer._event(stateEvent, words(1, 1, 1, 2));
    assert.deepEqual(events.splice(3), ['climate', { mode: 'layer', onScreen: true, front: true, covered: false }]);

    const standard = words(1, 1, 1), foreign = words(1, 1, 1, 4);
    renderer._event(stateEvent, words(1, 1));
    renderer._event(stateEvent, standard);
    renderer._event(stateEvent, foreign);
    renderer._event(106, Buffer.alloc(0));
    assert.deepEqual(events.slice(3), [[stateEvent, standard], [stateEvent, foreign], [106, Buffer.alloc(0)]]);
});

test('an installation of BMWLauncher brings the matched protection as a separate reversible ID8 package', () => {
    const app = store.components.find(item => item.id === 'javi_carlauncher');
    const addon = store.components.find(item => item.id === protection.id);
    assert.equal(app.requires[protection.id], protection.version);
    assert.equal(addon.path, 'native/javi-render-climate');
    assert.deepEqual(protection.mguHmi, ['ID8']);
    assert.equal(protection.requires['mgu-render'], '0.6.32');
    assert.deepEqual(protection.restart, ['mgu-render.service']);
    assert.equal(protection.keepRunning, true);
    assert.equal(protection.uninstallable, true);
    assert.ok(!protection.units && !protection.activate);
});
