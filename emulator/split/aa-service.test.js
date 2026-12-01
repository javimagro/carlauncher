'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { createUnderlay } = require('../../native/javi-carlab/aa-underlay');
const { createIntegration } = require('../../native/javi-carlab/aa-integration');
const controllerLease = require('../../native/javi-carlab/controller-lease');
const homeContext = require('../../native/javi-carlab/home-context');

test('service projects AA without the wheel and restores MAIN after an outside touch or shutdown', async () => {
    const menu = 'ok 1 11 0 0 0', launcher = 'ok 200 1000 0 0 0', aa = 'ok 1 50 0 0 0';
    const commands = [], exits = [], timers = new Map();
    const frame = { id: 7 }, leases = new Map(), controllerEvents = [];
    let context = menu, adapter, terminate, playerChanged, receive, disconnected, setAAList, dismissLayer;
    let shown = false;
    let armed = 0;
    const noop = () => {};
    const turn = () => new Promise(resolve => setImmediate(resolve));
    const tick = async () => {
        assert.ok(timers.has(400), 'service still polls HMI');
        const poll = timers.get(400); timers.delete(400); poll(); await turn();
    };
    const modules = {
        path,
        './tdt-bmw-bridge': { createBridge: () => ({ stop: noop }) },
        './controller-lease.js': Object.assign({}, controllerLease, {
            createLease: file => (on, mode = 'all') => { leases.set(path.posix.basename(file), on ? mode : false); return on; },
            createGateProbe: () => Object.assign(async () => true, { aaReady: () => true })
        }),
        './installation.js': { createInstallation: () => async () => ({ applet: 1000 }) },
        './home-context.js': homeContext,
        '/var/opt/mgu-render/current/mgu_render_client.js': { RenderClient: class { connect() {} } },
        './aa-underlay': { createUnderlay },
        './aa-input-process': { createInput: ({ allowed }) => ({ enable: noop, setVisible: noop, ready: allowed, close: noop }) },
        './drivehub-state.js': { width: 1960, height: 572 },
        './aa-integration': { createIntegration(gpu, options) {
            assert.equal(options.formatHeight, 572);
            assert.equal(options.createFormat, undefined);
            adapter = createIntegration(gpu, Object.assign({}, options, {
                inspect: async () => ({ pid: 70, starttime: '100' }),
                createPlayer: () => ({
                    ready: noop, stop: noop, frame: () => frame,
                    arm(identity, changed) { armed++; playerChanged = changed; changed('armed'); },
                    acquireFormat: async () => ({ display: 'MAIN', confirmed: true, x: 376, y: 250, w: 1168, h: 580, setStartedNs: '100' }),
                    configure: () => true
                })
            }));
            return adapter;
        } },
        './drivehub-session.js': (gpu, options) => {
            options.aa.ready({ video: true }); setAAList = options.onAAList;
            dismissLayer = () => {
                options.aa.setVisible(false);
                options.onCaptureScreen(false, 'outside-touch');
                options.onCaptureScreen(false); // The renderer sends STATE after CLOSED.
            };
            return {
                show(on) {
                    if (on === shown) return;
                    shown = on;
                    options.onCaptureScreen(on);
                    options.aa.setVisible(on);
                }, setHome: noop, setController: noop,
                controller: event => controllerEvents.push(event),
                close() { options.onCaptureScreen(false); return options.aa.close(); }
            };
        },
        './controller-input.js': { listen(file, fn, warn, consume, closed) {
            if (file.endsWith('/controller.sock')) { receive = fn; disconnected = closed; }
            return { close: noop, setOwner: noop };
        } },
        './hmi.js': () => async command => {
            commands.push(command);
            if (command === 'ctx') return context;
            context = command === 'open 1 50' ? aa : launcher;
            return 'ok';
        }
    };
    const file = path.resolve(__dirname, '../../native/javi-carlab/service.js');
    vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
        __dirname: path.dirname(file), require: name => modules[name] || {}, console,
        process: { env: {}, once: (signal, callback) => { assert.equal(signal, 'SIGTERM'); terminate = callback; }, exit: code => exits.push(code) },
        setTimeout: (fn, ms) => { timers.set(ms, fn); return ms; }, clearTimeout: ms => timers.delete(ms),
        setInterval: noop, clearInterval: noop
    }, { filename: file });
    await turn();
    context = launcher;
    await tick(); await tick(); await tick();
    assert.deepEqual(commands.filter(command => command !== 'ctx'), ['open 1 50']);
    playerChanged('playing');
    assert.deepEqual(adapter.status(), { state: 'playing', detail: undefined, inputReady: true });
    assert.equal(adapter.frame(), frame);
    receive({ back: true });
    setAAList(true);
    assert.deepEqual(controllerEvents, []);
    assert.equal(leases.get('frontccu.lease'), false);
    assert.equal(leases.get('aa-visible.lease'), 'all');

    receive({ knob: 0, press: 0, tilt: 0 });
    await tick();
    assert.equal(leases.get('frontccu.lease'), 'aa');
    receive({ back: true });
    assert.equal(controllerEvents.length, 2);
    disconnected();
    assert.equal(leases.get('frontccu.lease'), false);
    assert.equal(leases.get('aa-visible.lease'), 'all');
    assert.equal(adapter.status().state, 'playing');
    assert.equal(armed, 1);

    dismissLayer(); await turn();
    await tick();
    assert.equal(shown, false);
    assert.deepEqual(commands.filter(command => command !== 'ctx'), ['open 1 50', 'open 200 1000']);
    await tick(); await tick(); await tick();
    assert.equal(shown, true);
    assert.equal(armed, 2);
    playerChanged('playing');
    assert.equal(adapter.status().state, 'playing');

    terminate(); await turn();
    assert.deepEqual(exits, []);
    await tick(); await tick();
    assert.deepEqual(commands.filter(command => command !== 'ctx'), ['open 1 50', 'open 200 1000', 'open 1 50', 'open 200 1000']);
    assert.deepEqual(exits, [0]);
    assert.equal(timers.size, 0);
});
