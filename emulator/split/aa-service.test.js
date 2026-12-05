'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { EventEmitter } = require('node:events');
const { createUnderlay } = require('../../native/javi-carlab/aa-underlay');
const { createIntegration } = require('../../native/javi-carlab/aa-integration');
const controllerLease = require('../../native/javi-carlab/controller-lease');
const homeContext = require('../../native/javi-carlab/home-context');

test('service projects AA and restores BMWLauncher after touch timeout, camera, climate or shutdown', async () => {
    const menu = 'ok 1 11 0 0 0', launcher = 'ok 200 1000 0 0 0', aa = 'ok 1 50 0 0 0';
    const commands = [], exits = [], timers = new Map();
    const frame = { id: 7 }, leases = new Map(), controllerEvents = [];
    let context = menu, adapter, terminate, playerChanged, receive, disconnected, setAAList, dismissLayer, expireLayer;
    let recovering = false, deferContext, resumeContext, setCamera, expireCamera, renderer;
    let shown = false;
    let armed = 0;
    const noop = () => {};
    const turn = () => new Promise(resolve => setImmediate(resolve));
    const tick = async (ms = 400) => {
        assert.ok(timers.has(ms), 'service polls HMI at ' + ms + ' ms');
        const poll = timers.get(ms); timers.delete(ms); poll(); await turn();
    };
    const modules = {
        path,
        './tdt-trace': { createTrace: () => noop },
        './tdt-bmw-bridge': { createBridge: () => ({ stop: noop }) },
        './controller-lease.js': Object.assign({}, controllerLease, {
            createLease: file => (on, mode = 'all') => { leases.set(path.posix.basename(file), on ? mode : false); return on; },
            createGateProbe: () => Object.assign(async () => true, { aaReady: () => true })
        }),
        './installation.js': { createInstallation: () => async () => ({ applet: 1000 }) },
        './home-context.js': homeContext,
        './renderer-climate': require('../../native/javi-carlab/renderer-climate'),
        '/var/opt/mgu-render/current/mgu_render_client.js': { RenderClient: class extends EventEmitter { connect() {} } },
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
            renderer = gpu;
            options.aa.ready({ video: true }); setAAList = options.onAAList;
            dismissLayer = () => {
                recovering = true;
                options.onCaptureScreen(false, 'outside-touch');
            };
            expireLayer = () => {
                recovering = false;
                options.aa.setVisible(false);
                options.onCaptureScreen(false, 'outside-touch-timeout');
            };
            setCamera = covered => {
                if (!covered) recovering = true;
                options.onCaptureScreen(false, covered ? 'renderer-covered' : 'renderer-uncovered');
            };
            expireCamera = () => {
                options.aa.setVisible(false);
                options.onCaptureScreen(false, 'renderer-cover-timeout');
            };
            return {
                show(on) {
                    if (on === shown && !recovering) return;
                    recovering = false;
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
            if (command === 'ctx') {
                if (!deferContext) return context;
                deferContext = false;
                return new Promise(resolve => { resumeContext = resolve; });
            }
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

    deferContext = true;
    await tick();
    dismissLayer(); resumeContext(aa); await turn();
    assert.equal(recovering, true, 'a context reply begun before the touch cannot restore the layer');
    assert.equal(leases.get('aa-visible.lease'), false);
    await tick(0);
    assert.equal(recovering, false);
    assert.equal(leases.get('aa-visible.lease'), 'all');
    assert.equal(armed, 1);
    assert.deepEqual(commands.filter(command => command !== 'ctx'), ['open 1 50']);

    dismissLayer(); expireLayer(); await turn();
    await tick(0);
    assert.equal(shown, false);
    assert.deepEqual(commands.filter(command => command !== 'ctx'), ['open 1 50', 'open 200 1000']);
    await tick(); await tick(); await tick();
    assert.equal(shown, true);
    assert.equal(armed, 2);
    playerChanged('playing');
    assert.equal(adapter.status().state, 'playing');

    deferContext = true;
    await tick();
    setCamera(true);
    context = 'ok 4 900 0 0 0'; // A different, opaque iDrive context while the camera is visible.
    resumeContext(context); await turn(); await tick();
    assert.equal(shown, true, 'leave SHOW asserted so the native renderer can uncover the layer');
    assert.equal(leases.get('frontccu.lease'), false);
    assert.equal(leases.get('aa-visible.lease'), false);
    assert.deepEqual(commands.filter(command => command !== 'ctx'), ['open 1 50', 'open 200 1000', 'open 1 50']);
    const pollsWhileCovered = commands.length;
    await tick();
    assert.equal(commands.length, pollsWhileCovered, 'do not query or open HMI through the camera');
    context = aa;
    setCamera(false); await turn(); await tick(60);
    assert.equal(shown, true);
    assert.equal(armed, 2, 'a brief camera visit uses the current projection');
    assert.equal(leases.get('aa-visible.lease'), 'all');
    assert.deepEqual(commands.filter(command => command !== 'ctx'), ['open 1 50', 'open 200 1000', 'open 1 50']);

    setCamera(true); await tick(60); expireCamera(); await turn();
    context = 'ok 4 900 0 0 0';
    setCamera(false); await tick(60);
    assert.equal(leases.get('aa-visible.lease'), false, 'a transitional HMI reply cannot resume input');
    assert.equal(commands.at(-1), 'ctx');
    context = aa; await tick(60);
    assert.equal(commands.at(-1), 'open 200 1000');
    await tick(); await tick(); await tick();
    assert.equal(shown, true);
    assert.equal(armed, 3);

    playerChanged('playing');
    renderer.emit('native-climate-touch');
    context = 'ok 4 901 0 0 0';
    await tick(); await tick();
    assert.equal(shown, false, 'let the native climate page own the screen');
    assert.equal(leases.get('aa-visible.lease'), false);
    assert.equal(commands.at(-1), 'ctx');
    context = aa; await tick();
    assert.equal(commands.at(-1), 'open 200 1000');
    await tick(); await tick(); await tick();
    assert.equal(shown, true);
    assert.equal(armed, 4);

    const beforeLeaving = commands.filter(command => command !== 'ctx');
    renderer.emit('native-climate-touch');
    context = 'ok 4 901 0 0 0';
    await tick();
    context = menu;
    await tick();
    context = aa;
    await tick();
    assert.equal(shown, false, 'a later manual AA start stays native after selecting another page');
    assert.deepEqual(commands.filter(command => command !== 'ctx'), beforeLeaving);
    context = launcher;
    await tick(); await tick(); await tick();
    assert.equal(armed, 5);

    terminate(); await turn();
    assert.deepEqual(exits, []);
    await tick(); await tick();
    assert.deepEqual(commands.filter(command => command !== 'ctx'),
        ['open 1 50', 'open 200 1000', 'open 1 50', 'open 200 1000', 'open 1 50',
            'open 200 1000', 'open 1 50', 'open 1 50', 'open 200 1000']);
    assert.deepEqual(exits, [0]);
    assert.equal(timers.size, 0);
});
