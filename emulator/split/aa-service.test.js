'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { EventEmitter } = require('node:events');
const { createUnderlay } = require('../../native/javi-carlab/aa-underlay');
const { createIntegration } = require('../../native/javi-carlab/aa-integration');
const controllerLease = require('../../native/javi-carlab/controller-lease');
const homeContext = require('../../native/javi-carlab/home-context');

async function exerciseService(homeResult) {
    const menu = 'ok 1 11 0 0 0', launcher = 'ok 200 1000 0 0 0', aa = 'ok 1 50 0 0 0';
    const dashboard = 'ok 20000 4 0 0 0';
    const commands = [], exits = [], timers = new Map(), homeStates = [];
    const audioRoles = [], audioObservations = [], audioContexts = [];
    let closeMixer = 0, receiveAudio;
    const frame = { id: 7 }, leases = new Map(), controllerEvents = [], passiveSamples = [];
    let context = homeResult === 'cold' ? launcher : menu;
    let adapter, terminate, playerChanged, receive, disconnected, setAAList, dismissLayer, expireLayer;
    let recovering = false, deferContext, resumeContext, setCamera, expireCamera, renderer;
    let shown = false, nativePageSuspended = false;
    let home, completeReturn, heartbeat;
    let armed = 0, clock = Date.now(), inList = false;
    const noop = () => {};
    const turn = () => new Promise(resolve => setImmediate(resolve));
    const tick = async (ms = 400) => {
        assert.ok(timers.has(ms), 'service polls HMI at ' + ms + ' ms');
        const poll = timers.get(ms); timers.delete(ms); clock += ms; poll(); await turn();
    };
    const modules = {
        path,
        './tdt-trace': { createTrace: () => noop },
        './audio-orchestrator': { createAudioOrchestrator(base, config) {
            assert.equal(base, '/run/javi-carlab');
            return {
                outlet(source, playback) {
                    assert.equal(playback.command, config.command);
                    audioRoles.push(source);
                    return playback;
                },
                close() { closeMixer++; }
            };
        } },
        './tdt-bmw-bridge': { createBridge: () => ({ stop: noop, sampleRoute: noop }) },
        './controller-lease.js': Object.assign({}, controllerLease, {
            createLease(file) {
                const key = path.posix.basename(file);
                const update = (on, mode = 'all') => { leases.set(key, on ? mode : false); return on; };
                update.current = () => !!leases.get(key);
                return update;
            },
            createGateProbe: () => Object.assign(async () => true, { aaReady: () => true })
        }),
        './installation.js': { createInstallation: () => async () => ({ applet: 1000 }) },
        './home-context.js': homeContext,
        './renderer-climate': require('../../native/javi-carlab/renderer-climate'),
        '/var/opt/mgu-render/current/mgu_render_client.js': { RenderClient: class extends EventEmitter { connect() {} } },
        './aa-underlay': { createUnderlay },
        './aa-context': require('../../native/javi-carlab/aa-context'),
        './aa-input-process': { createInput: ({ allowed }) => ({ enable: noop, setVisible: noop, ready: allowed, close: noop }) },
        './drivehub-state.js': { width: 1960, height: 572 },
        './aa-integration': { createIntegration(gpu, options) {
            assert.equal(options.formatHeight, 572);
            assert.equal(options.createFormat, undefined);
            adapter = createIntegration(gpu, Object.assign({}, options, {
                inspect: async () => ({ pid: 70, starttime: '100' }),
                createPlayer: () => ({
                    ready: noop, stop: noop, frame: () => frame, listOpen: () => inList,
                    arm(identity, changed) { armed++; playerChanged = changed; changed('armed'); },
                    acquireFormat: async () => ({ display: 'MAIN', confirmed: true, x: 376, y: 250, w: 1168, h: 580, setStartedNs: '100' }),
                    configure: () => true
                })
            }));
            return adapter;
        } },
        './drivehub-session.js': (gpu, options) => {
            renderer = gpu;
            home = options.onExit;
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
                show(on, entering, phone, nativePage) {
                    if (on === shown && !recovering && !(nativePageSuspended && !nativePage)) return;
                    recovering = false;
                    shown = on;
                    nativePageSuspended = !!nativePage;
                    options.onCaptureScreen(on);
                    if (!nativePage) options.aa.setVisible(on);
                }, setHome: status => homeStates.push(status), setController: noop,
                controller: event => controllerEvents.push(event),
                trackController: event => passiveSamples.push(event),
                audioInterruptions(value) {
                    audioObservations.push(value);
                    return value.builtinRadio === true;
                },
                confirmNativeRadio: at => audioContexts.push(at),
                close() { options.onCaptureScreen(false); return options.aa.close(); }
            };
        },
        './controller-input.js': { listen(file, fn, warn, consume, closed) {
            if (file.endsWith('/controller.sock')) { receive = fn; disconnected = closed; }
            if (file.endsWith('/audio.sock')) receiveAudio = fn;
            return { close: noop, setOwner: noop };
        } },
        './hmi.js': () => async command => {
            commands.push(command);
            if (command === 'ctx') {
                if (!deferContext) return context;
                deferContext = false;
                return new Promise(resolve => { resumeContext = resolve; });
            }
            if (homeResult && command === 'open 20000 4') return new Promise(resolve => {
                completeReturn = () => resolve(homeResult === 'error' ? 'error' : 'ok');
            });
            context = command === 'open 1 50' ? aa : launcher;
            return 'ok';
        }
    };
    const file = path.resolve(__dirname, '../../native/javi-carlab/service.js');
    vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
        __dirname: path.dirname(file), require: name => modules[name] || {}, console, Date: { now: () => clock },
        process: { env: {}, once: (signal, callback) => { assert.equal(signal, 'SIGTERM'); terminate = callback; }, exit: code => exits.push(code) },
        setTimeout: (fn, ms) => { timers.set(ms, fn); return ms; }, clearTimeout: ms => timers.delete(ms),
        setInterval: (fn, ms) => { if (ms === 200) heartbeat = fn; }, clearInterval: noop
    }, { filename: file });
    await turn();
    assert.deepEqual(audioRoles, ['radio', 'assistant', 'radar', 'tv']);
    const signal = { state: 'interruptions', call: true, navigation: false, projectionSpeech: true };
    receiveAudio(signal);
    assert.deepEqual(audioObservations, [signal]);
    if (homeResult === 'cold') {
        assert.equal(homeStates.at(-1), 'ready');
        home(); await tick(0);
        assert.equal(commands.at(-1), 'open 20000 4');
        completeReturn(); await turn();
        context = dashboard;
        await tick(60);
        assert.equal(shown, false);
        assert.deepEqual(commands.filter(command => command !== 'ctx'), ['open 20000 4']);
        return;
    }
    context = launcher;
    await tick(); await tick(); await tick();
    assert.deepEqual(commands.filter(command => command !== 'ctx'), ['open 1 50']);
    playerChanged('playing');
    assert.deepEqual(adapter.status(), { state: 'playing', detail: undefined, inputReady: true });
    assert.equal(adapter.frame(), frame);
    const lastAudioContext = audioContexts.at(-1);
    receiveAudio({ state: 'interruptions', builtinRadio: true, builtinRadioAt: clock });
    await tick(0);
    assert(audioContexts.at(-1) >= lastAudioContext);
    assert.equal(audioContexts.at(-1), clock, 'a native radio selection requests a new Hmi8 context');
    receive({ back: true });
    assert.deepEqual(controllerEvents, []);
    assert.equal(leases.get('frontccu.lease'), false);
    assert.equal(leases.get('aa-visible.lease'), 'all');

    receive({ rotarySubscribed: true });
    assert.equal(leases.get('frontccu.lease'), 'all', 'subscription captures before the first physical detent');
    setAAList(true);
    assert.equal(leases.get('frontccu.lease'), 'all', 'a stale request cannot pass rotary to the phone');
    inList = true; setAAList(true);
    assert.equal(leases.get('frontccu.lease'), 'aa');
    inList = false; heartbeat();
    assert.equal(leases.get('frontccu.lease'), 'all');
    inList = true; setAAList(true);
    if (homeResult) {
        const radioConfirmations = audioContexts.length;
        home();
        assert.equal(leases.get('frontccu.lease'), false, 'the home tap immediately gives the wheel back to iDrive');
        heartbeat(); assert.equal(leases.get('frontccu.lease'), false, 'between the tap and the context request');
        home();
        await tick(0);
        assert.equal(commands.at(-1), 'open 20000 4', 'the native iDrive dashboard is requested');
        assert.equal(adapter.status().inputReady, false);
        heartbeat(); assert.equal(leases.get('frontccu.lease'), false, 'while awaiting HMI confirmation');
        receive({ knob: 11, press: 0, tilt: 0 });
        assert.equal(controllerEvents.length, 0);
        if (homeResult === 'ok') receiveAudio({ state: 'interruptions', builtinRadio: true, builtinRadioAt: clock });
        completeReturn(); await turn(); heartbeat();
        assert.equal(shown, true, 'the ACK alone cannot dismiss the launcher');
        if (homeResult === 'ok') {
            assert.equal(homeStates.at(-1), 'pending');
            assert.equal(audioContexts.length, radioConfirmations, 'the Home ACK cannot confirm a native radio selection');
            await tick(60);
            assert.equal(shown, true, 'the previous AA context is still visible');
            assert.equal(audioContexts.length, radioConfirmations, 'the old AA context cannot retake audio while leaving');
            context = dashboard;
            await tick(60);
            assert.equal(shown, false);
        } else if (homeResult === 'timeout') {
            for (let i = 0; i < 30; i++) await tick(60);
            assert.equal(shown, true);
            assert.equal(homeStates.at(-1), 'error');
        } else {
            assert.equal(homeStates.at(-1), 'error');
        }
        await tick(); heartbeat();
        assert.equal(leases.get('frontccu.lease'), false);
        assert.deepEqual(commands.filter(command => command !== 'ctx'), ['open 1 50', 'open 20000 4']);
        return;
    }
    receive({ back: true });
    assert.deepEqual(controllerEvents, [{ back: true }]);
    assert.deepEqual(passiveSamples, []);
    disconnected();
    assert.equal(leases.get('frontccu.lease'), false);
    assert.equal(leases.get('aa-visible.lease'), 'all');
    assert.equal(adapter.status().state, 'playing');
    assert.equal(armed, 1);

    // No OAP samples arrived during the disconnection. The first new wheel
    // position restores the baseline without consuming the rotation or release.
    receive({ knob: 21, press: 0, tilt: 0 });
    assert.equal(passiveSamples.length, 1);
    assert.equal(passiveSamples[0].knob, 21);
    assert.equal(controllerEvents.length, 1);
    await tick();
    receive({ knob: 22, press: 0, tilt: 0 });
    assert.equal(controllerEvents[1].knob, 22);

    context = 'error context temporarily unavailable';
    await tick();
    assert.equal(shown, true, 'a failed read is not a departure');
    assert.equal(leases.get('frontccu.lease'), false);
    assert.equal(leases.get('aa-visible.lease'), false);
    assert.equal(adapter.frame(), frame);
    context = 'ok 2 50 0 0 0';
    await tick(60);
    assert.equal(shown, true, 'an intermediate page within AA does not drop the projection on the first observation');
    assert.equal(leases.get('frontccu.lease'), false);
    context = aa;
    await tick(60);
    assert.equal(armed, 1);
    assert.equal(adapter.frame(), frame);
    assert.equal(leases.get('frontccu.lease'), 'aa');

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
    deferContext = true;
    await tick();
    renderer.emit('native-climate-touch');
    context = 'ok 4 901 0 0 0';
    resumeContext(aa); await turn();
    assert.equal(shown, true, 'pre-touch reply does not classify the new page');
    await tick(0); await tick();
    assert.equal(shown, false, 'let the native climate page own the screen');
    assert.equal(leases.get('aa-visible.lease'), false);
    assert.equal(commands.at(-1), 'ctx');
    assert.equal(adapter.frame(), frame);
    context = aa; await tick();
    assert.equal(commands.at(-1), 'ctx');
    assert.equal(shown, true);
    assert.equal(armed, 3, 'a brief climate page does not renegotiate AA');

    const beforeLeaving = commands.filter(command => command !== 'ctx');
    renderer.emit('native-climate-touch');
    context = 'ok 4 901 0 0 0';
    await tick(0);
    context = 'ok 2 50 0 0 0';
    await tick();
    assert.equal(shown, false, 'a page of AA does not retake focus after iDrive leaves the native climate page');
    context = menu;
    await tick();
    context = aa;
    await tick();
    assert.equal(shown, false, 'a later manual AA start stays native after selecting another page');
    assert.deepEqual(commands.filter(command => command !== 'ctx'), beforeLeaving);
    context = launcher;
    await tick(); await tick(); await tick();
    assert.equal(armed, 4);

    terminate(); await turn();
    assert.deepEqual(exits, []);
    await tick(); await tick();
    assert.deepEqual(commands.filter(command => command !== 'ctx'),
        ['open 1 50', 'open 200 1000', 'open 1 50', 'open 200 1000', 'open 1 50',
            'open 1 50', 'open 200 1000']);
    assert.deepEqual(exits, [0]);
    assert.equal(closeMixer, 1);
    assert.equal(timers.size, 0);
}

test('service projects AA and restores BMWLauncher after touch timeout, camera, climate or shutdown', () => exerciseService());
test('home releases the wheel before the service requests and confirms the return to iDrive', () => exerciseService('ok'));
test('home keeps the wheel with iDrive when the service receives a return error', () => exerciseService('error'));
test('home keeps the launcher visible when iDrive accepts the request but stays in AA', () => exerciseService('timeout'));
test('home opens the native dashboard when the service starts directly in BMWLauncher', () => exerciseService('cold'));
