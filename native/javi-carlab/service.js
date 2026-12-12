'use strict';

const fs = require('fs');
const path = require('path');
const { URL } = require('url');
const { execFile, fork } = require('child_process');
const displayProfile = require('./display-profile');
if (process.env.JAVI_DRIVEHUB_TALL === '1' && !displayProfile.selectEnvironment(process.env)) {
    console.warn('BMWLauncher: vista normal hasta reiniciar iDrive y confirmar la configuración táctil');
}
const record = require('./vendor/kit_record.js');
const createSession = require('./drivehub-session.js');
const { createAudioOrchestrator } = require('./audio-orchestrator');
const { listen } = require('./controller-input.js');
const { createLease, createGateProbe, captureReason, projectionBlocker } = require('./controller-lease.js');
const { createInstallation } = require('./installation.js');
const { idriveHome, parseContext, isLauncher, isPhoneOverlay, isIDriveHome, openContext } = require('./home-context.js');
const { consume: consumeTelemetry } = require('./telemetry-input.js');
const { consume: consumeNavigation } = require('./navigation-model.js');
const { appUid, authorizeApp } = require('./drivehub-uplink.js');
const { width, height } = require('./drivehub-state.js');
const { createCockpit } = require('./cockpit.js');
const { createBmwMap } = require('./navigation-bmw-map');
const { createIntegration: createAndroidAuto } = require('./aa-integration');
const { createUnderlay } = require('./aa-underlay');
const { isAAApplet } = require('./aa-context');
const { createInput: createAAInput } = require('./aa-input-process');
const { climateClient } = require('./renderer-climate');
const { RenderClient } = require('/var/opt/mgu-render/current/mgu_render_client.js');
const nativeAudio = require('./tdt-bmw-bridge');
const bmwAudio = nativeAudio.createBridge((message) => audio.send(message), () => session.nativeSampleChanged());
const recordTdt = require('./tdt-trace').createTrace('/run/javi-carlab/tdt-audio.jsonl', console);

const launcherId = 'javi_carlauncher';
const directory = '/var/opt/public/oap';
const dataDirectory = '/var/opt/javi-carlab';
const uplink = '/var/opt/mgu-uplink';
const uplinkLease = '/run/mgu-uplink/lease.json';
const tdtAudio = process.env.JAVI_TDT_PCM || 'plug:smartx:MediaSink_AudioOut_Front_CF_48_COMBINED_STEREO_MULTICHANNEL';
const clusterClient = '/var/opt/cluster-render/current/cluster_render_client.js';
const lease = createLease('/run/javi-carlab/frontccu.lease', (err) => console.warn('BMWLauncher: captura del mando: ' + err.code));
const aaVisibleLease = createLease('/run/javi-carlab/aa-visible.lease', (err) => console.warn('BMWLauncher: sesión AA: ' + err.code));
const cockpitVisibleLease = createLease('/run/javi-carlab/cockpit-visible.lease', (err) => console.warn('BMWLauncher: cuadro: ' + err.code));
let aaListRequested = false;
let aaListOwnsRotary = false;
let screenConfirmed = false;
let ccuReady = false;
let launcherVisible = false;
let launcherContextVisible = false;
let restoringUnderlay = false;
let rendererCovered = false;
let nativeReturnUntil = 0;
let nativePage;
let climateTouchUntil = 0;
let coverGeneration = 0;
let checkTouchContext = false;
let polling = false;
let pollTimer;
let lastContext;
let returnContext;
let contextPendingUntil = 0;
let homeRequest = false;
let homeDeadline = 0;
let exitFailed = false;
let contextAt = 0;
let gate = false;
let gateCheckedAt = 0;
let gatePending = false;
let stopping = false;
const inspectGate = createGateProbe();
const installation = createInstallation(directory, launcherId);

function releaseController() { aaListOwnsRotary = false; lease(false); }

function releaseVisibility() { releaseController(); aaVisibleLease(false); }

function controllerState() {
    return { visible: launcherVisible, contextAt, gate, returnContext, exitFailed, ccuReady, screenConfirmed };
}

function controllerReason(now) {
    if (contextPendingUntil) return 'Comprobando pantalla de iDrive';
    return homeRequest || homeDeadline ? 'Volviendo a iDrive' : captureReason(controllerState(), now);
}

function aaRequirement() {
    if (!inspectGate.aaReady()) return 'aa-gate-restart-required';
    return projectionBlocker(controllerState(), Date.now());
}

function renewController() {
    if (stopping) return;
    const now = Date.now();
    if (!gatePending && now - gateCheckedAt >= 2000) {
        gatePending = true;
        inspectGate().then((loaded) => { gate = loaded; }, () => { gate = false; }).then(() => {
            gateCheckedAt = Date.now();
            gatePending = false;
        });
    }
    const reason = controllerReason(now);
    const rotaryToAA = aaListRequested && reason === 'Captura activa' && androidAuto.status().listOpen === true;
    aaListOwnsRotary = lease(reason === 'Captura activa', rotaryToAA ? 'aa' : 'all') && rotaryToAA;
    aaVisibleLease(!contextPendingUntil && underlay.holding() && launcherVisible && screenConfirmed && now - contextAt < 800);
    session.setController(aaListOwnsRotary ? 'Captura activa · lista de Android Auto' : reason);
}

function loadCockpit(onParked) {
    return new Promise(resolve => fs.access(clusterClient, (error) => {
        if (!error) {
            try {
                const { ClusterRender } = require(clusterClient);
                if (typeof ClusterRender === 'function') {
                    const trace = process.env.JAVI_COCKPIT_TRACE === '1' ? event => console.info('BMWLauncher cockpit ' + JSON.stringify(event)) : undefined;
                    return resolve(createCockpit(ClusterRender, downloadAsApp, console, { bmwMap: true, onParked, trace }));
                }
            } catch (_) { console.warn('BMWLauncher: cliente de cockpit no disponible'); }
        }
        resolve(undefined);
    }));
}

const LauncherRenderer = climateClient(RenderClient);
const gpu = new LauncherRenderer('javi_carlab_frame', console, { kit: record });
const underlay = createUnderlay({
    request(line) { return request(line); },
    allowed: () => aaRequirement() === null,
    beforeOpen: renewController
});
const aaInput = createAAInput({ allowed: () => !contextPendingUntil && !homeRequest && !homeDeadline && inspectGate.aaReady() &&
    underlay.inputReady() && launcherVisible && screenConfirmed });
aaInput.enable(true);
const androidAuto = createAndroidAuto(gpu, {
    ffmpeg: path.join(__dirname, 'bin/ffmpeg'),
    capture: path.join(__dirname, 'bin/aa-capture'),
    input: aaInput,
    formatHeight: height,
    requirement: aaRequirement,
    createFocus: underlay.acquire,
    vehicleReadings: () => session.aaVehicleReadings()
});
const mediaOutput = tdtAudio !== 'off' && { command: path.join(__dirname, 'bin/tdt-pcm'), args: [tdtAudio], handshake: true, bmwFocus: true };
const mix = mediaOutput && createAudioOrchestrator('/run/javi-carlab', mediaOutput, console);
const session = createSession(gpu, {
    audioPolicy: mix || null,
    createNavigationMap: createBmwMap,
    navigationRenderTrace: process.env.JAVI_NAV_RENDER_TRACE === '1' ?
        frames => console.info('BMWLauncher mapa-render ' + JSON.stringify({ pid: process.pid, frames })) : undefined,
    navigationClock() { const elapsed = process.hrtime(); return elapsed[0] * 1000 + elapsed[1] / 1e6; },
    aa: androidAuto,
    diagnostics: false,
    useOap: true,
    autoStartRadio: true,
    preconditioningCommand(command) { return launcherVisible && screenConfirmed && telemetry.send(JSON.stringify(command) + '\n'); },
    radioFile: path.join(dataDirectory, 'radio-ip.json'),
    radioGuide: downloadAsApp,
    radioPlayback: {
        ffmpeg: path.join(__dirname, 'bin/ffmpeg'),
        caFile: path.join(__dirname, 'bin/ca-certificates.crt'),
        proxy: startRadioProxy,
        audio: mix && mix.outlet('radio', mediaOutput)
    },
    screenFile: path.join(dataDirectory, 'screen-view'),
    navigationCommand(command) { return launcherVisible && screenConfirmed && navigation.send(JSON.stringify(command) + '\n'); },
    loadCockpit,
    onAAList(open) { aaListRequested = open; renewController(); },
    aaListOwnsRotary: () => aaListOwnsRotary,
    onCockpitVisible(visible) { cockpitVisibleLease(visible); },
    onCaptureScreen(confirmed, reason) {
        screenConfirmed = confirmed;
        if (reason === 'renderer-covered' || reason === 'renderer-uncovered' || reason === 'renderer-disconnected') {
            rendererCovered = reason === 'renderer-covered';
            nativeReturnUntil = reason === 'renderer-uncovered' ? Date.now() + 600 : 0;
            coverGeneration++;
            underlay.setCovered(rendererCovered || !!nativePage);
            if (!polling) schedulePoll(60);
        }
        if (underlay.holding() && (reason === 'renderer-cover-timeout' || reason === 'renderer-hidden' ||
            reason === 'renderer-disconnected' || reason === 'outside-touch-timeout'))
            restoringUnderlay = true;
        if (!confirmed) {
            if (reason === 'outside-touch' || reason === 'renderer-layer-transition') {
                checkTouchContext = true;
                if (!polling) schedulePoll(0);
            } else {
                if (!stopping && !homeRequest && !homeDeadline && !restoringUnderlay &&
                    !rendererCovered && !nativeReturnUntil && !nativePage) underlay.abandon();
            }
            releaseVisibility();
        }
    },
    onExit() {
        if (!launcherVisible || homeRequest || homeDeadline) return;
        homeRequest = true;
        climateTouchUntil = 0;
        releaseController();
        session.setHome('pending');
        if (!polling) schedulePoll(0);
    },
    cacheFile: path.join(dataDirectory, 'drivehub-cache.json'),
    tripHistoryFile: path.join(dataDirectory, 'trip-history.json'),
    navigationFile: path.join(dataDirectory, 'navigation.json'),
    assistantDirectory: path.join(dataDirectory, 'assistant'),
    assistantNetwork: async () => ({ uid: await onlineApp(), uplink: true }),
    assistantAudio: {
        ffmpeg: path.join(__dirname, 'bin/ffmpeg'),
        playback: mix && mix.outlet('assistant', mediaOutput),
        // Never select a telephone/emergency capture channel by guesswork. Set only after an ENET validation.
        capture: process.env.JAVI_ASSISTANT_CAPTURE_DEVICE ? {
            command: path.join(__dirname, 'bin/tdt-pcm'), args: ['--capture', process.env.JAVI_ASSISTANT_CAPTURE_DEVICE]
        } : null
    },
    radarAudio: mix && { ffmpeg: path.join(__dirname, 'bin/ffmpeg'), playback: mix.outlet('radar', mediaOutput) },
    radarAudioError: reason => console.warn('BMWLauncher: aviso de radar sin salida: ' + reason),
    tdtDirectory: dataDirectory,
    tdtMediaset: resolveTdtMediaset,
    tdtPlayback: {
        nativeAudio: bmwAudio,
        ffmpeg: process.env.JAVI_TDT_FFMPEG || path.join(__dirname, 'bin/ffmpeg'),
        gpuDecoder: process.env.JAVI_TDT_GPU === 'off' ? null : path.join(__dirname, 'bin/tdt-vaapi'),
        gpuDemux: path.join(__dirname, 'bin/tdt-demux'),
        recordStats: (session, stats) => recordTdt(session, stats, underlay.holding()),
        caFile: path.join(__dirname, 'bin/ca-certificates.crt'),
        proxy: startTdtProxy,
        get: downloadAsApp,
        audio: mix && mix.outlet('tv', mediaOutput)
    },
    get: downloadAsApp,
    poiRequest: (url, limit, timeout, owner, form) => downloadAsApp(url, limit, timeout, owner, ['poi'].concat(form === undefined ? [] : [form])),
    area(screen, info) {
        const area = displayProfile.selectArea(screen, info, width, height);
        if (!area) console.warn('BMWLauncher requiere el área central ID8 de 2880 x 960 y modo layer');
        return area;
    }
});
gpu.on('native-climate-touch', () => {
    if (!launcherVisible || !screenConfirmed || homeRequest || homeDeadline) return;
    climateTouchUntil = Date.now() + 1600;
    // Do not classify a native-page transition using a context request that
    // was already in flight before iDrive received the footer gesture.
    checkTouchContext = true;
    if (!polling) schedulePoll(0);
});
const input = listen('/run/javi-carlab/controller.sock', (event) => {
    if (event.rotarySubscribed) {
        ccuReady = true;
        renewController();
        return;
    }
    if (!event.skip && !event.back) ccuReady = true;
    if (!stopping && lease.current() && controllerReason(Date.now()) === 'Captura activa') {
        session.controller(event);
    } else if (!event.skip && !event.back) session.trackController(event);
}, (err) => console.warn('BMWLauncher: entrada OAP: ' + err.code), undefined, () => {
    ccuReady = false;
    releaseController();
});
const telemetry = listen('/run/javi-carlab/telemetry.sock', session.telemetry,
    (err) => console.warn('BMWLauncher: telemetría OAP: ' + err.code),
    consumeTelemetry, () => session.telemetry(null));
const navigation = listen('/run/javi-carlab/navigation.sock', session.navigation,
    (err) => console.warn('BMWLauncher: navegación OAP: ' + err.code),
    consumeNavigation, () => session.navigation(null));

const audio = listen('/run/javi-carlab/audio.sock', message => {
    if (message && message.state === 'interruptions') {
        if (session.audioInterruptions(message) && !polling) schedulePoll(0);
        bmwAudio.sampleRoute(message.sampleRoute, message.sampleRouteAt);
    } else bmwAudio.receive(message);
}, (err) => console.warn('BMWLauncher: audio BMW: ' + err.code), nativeAudio.consume, () => {
    bmwAudio.disconnected();
    session.audioInterruptions(null);
});

function networkError(code) {
    return Object.assign(new Error(code), { code });
}

async function onlineApp(owner) {
    if (owner && owner.cancelled) throw networkError('CANCELLED');
    if (!fs.existsSync(uplinkLease)) throw networkError('UPLINK_OFFLINE');
    const uid = appUid(directory, launcherId);
    if (!uid || !authorizeApp({ oap: directory, uplink, id: launcherId, uid })) throw networkError('UPLINK_APP');
    const lease = path.join(directory, 'oap_' + uid, 'data/uplink.json');
    // The upstream uplink rescans app registrations every five seconds.
    for (let i = 0; i < 7 && !fs.existsSync(lease); i++) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        if (owner && owner.cancelled) throw networkError('CANCELLED');
    }
    if (!fs.existsSync(uplinkLease)) throw networkError('UPLINK_OFFLINE');
    if (!fs.existsSync(lease)) throw networkError('UPLINK_APP');
    return uid;
}

async function downloadAsApp(url, limit, timeout = 36000, owner, args = []) {
    const uid = await onlineApp(owner);
    if (owner && owner.cancelled) throw networkError('CANCELLED');
    return new Promise((resolve, reject) => {
        const child = execFile(process.execPath, [path.join(__dirname, 'drivehub-network.js'), url, String(limit)].concat(args), {
            uid, gid: uid, encoding: 'buffer', maxBuffer: limit + 1024, timeout
        }, (err, bytes, stderr) => {
            if (owner) owner.removeListener('cancel', cancel);
            if (!err) { resolve(bytes); return; }
            const code = String(stderr).trim();
            reject(networkError(/^[A-Z0-9_]{2,45}$/.test(code) ? code : err.killed ? 'ETIMEDOUT' : 'UPLINK_WORKER'));
        });
        function cancel() { child.kill(); }
        if (owner) owner.once('cancel', cancel);
    });
}

function startRadioProxy(owner, streams) {
    const ports = streams.map(value => new URL(value)).filter(url => url.port).map(url => url.origin);
    return startTdtProxy(owner, ports);
}

async function startTdtProxy(owner, ports) {
    const uid = await onlineApp(owner);
    if (owner && owner.cancelled) throw networkError('CANCELLED');
    return new Promise((resolve, reject) => {
        const worker = fork(path.join(__dirname, 'tdt-proxy.js'), ports || [], { uid, gid: uid, silent: true });
        const close = () => { if (worker.connected) worker.disconnect(); worker.kill(); };
        function cleanup() {
            clearTimeout(timer);
            if (owner) owner.removeListener('cancel', cancel);
        }
        function fail(error) { cleanup(); close(); reject(error); }
        function cancel() { fail(networkError('CANCELLED')); }
        const timer = setTimeout(() => fail(networkError('UPLINK_WORKER')), 4000);
        if (owner) owner.once('cancel', cancel);
        worker.once('error', fail);
        worker.once('exit', () => fail(networkError('UPLINK_WORKER')));
        worker.once('message', (network) => {
            cleanup();
            resolve({ uid, url: network.url, dashUrl: network.dashUrl, close });
        });
    });
}

function resolveTdtMediaset(code) {
    let child, cancelled = false;
    const result = onlineApp().then(uid => {
        if (cancelled) return [];
        return new Promise((resolve, reject) => {
            child = execFile(process.execPath, [path.join(__dirname, 'tdt-mediaset.js'), code],
                { uid, gid: uid, maxBuffer: 12 * 1024, timeout: require('./tdt-mediaset').lookupTimeout }, (error, stdout, stderr) => {
                    child = undefined;
                    if (cancelled) return resolve([]);
                    if (error) {
                        const reason = String(stderr).trim();
                        const network = /^(UPLINK_DNS|EAI_AGAIN|ENOTFOUND|ECONNRESET|ENETUNREACH|ETIMEDOUT)$/.test(reason);
                        return reject(networkError(network ? reason : error.killed || reason === 'mediaset-timeout' ?
                            'ETIMEDOUT' : 'MEDIASET_SOURCE'));
                    }
                    try { resolve(JSON.parse(stdout)); } catch (err) { reject(err); }
                });
        });
    });
    return { result, cancel() { cancelled = true; if (child) child.kill(); } };
}

const request = require('./hmi.js')('/var/opt/iteriodev-overlays/current/hmictl', (err) => {
    console.error(err.message);
    shutdown(1);
});

function schedulePoll(delay) {
    clearTimeout(pollTimer);
    pollTimer = setTimeout(poll, delay);
}

function suspendForNativePage(context, id, now) {
    const owned = isLauncher(context, id) || underlay.owns(context);
    const phone = isPhoneOverlay(context);
    if (nativePage) {
        const samePage = nativePage.phone ? phone :
            context.applet === nativePage.applet && context.state === nativePage.state;
        if (!owned && samePage) return true;
        // A different native page is an independent selection. Restore no
        // MAIN context unless iDrive brings back the one we already owned.
        if (!owned) {
            underlay.abandon();
            session.show(false, false, false);
        }
        else nativeReturnUntil = now + 600;
        nativePage = undefined;
        underlay.setCovered(rendererCovered);
        return false;
    }
    if (owned || !launcherContextVisible || (!phone && now >= climateTouchUntil)) return false;
    climateTouchUntil = 0;
    nativePage = { applet: context.applet, state: context.state, phone };
    underlay.setCovered(true);
    launcherVisible = false;
    session.show(false, false, phone, true);
    releaseVisibility();
    return true;
}

async function poll() {
    if (stopping && !underlay.holding()) return;
    polling = true;
    checkTouchContext = false;
    let settlingNativeContext = false;
    try {
        const installed = await installation();
        if (stopping && !underlay.holding()) return;
        if (!stopping) {
            try {
                telemetry.setOwner(installed.uid || 0);
                navigation.setOwner(installed.uid || 0);
            } catch (_) { /* The passive clients retry while OAP registration completes. */ }
        }
        const id = installed.applet;
        const generation = coverGeneration;
        if (rendererCovered) return;
        const contextRequestedAt = Date.now();
        const context = parseContext(await request('ctx'));
        if (generation !== coverGeneration) return;
        // A reply already in flight before CLOSED cannot confirm that tap.
        if (!stopping && checkTouchContext) return;
        if (stopping) {
            // The normal UI is closed, but returning MAIN still needs live context.
            if (context) await underlay.poll(context, id, true);
            return;
        }
        const observedAt = Date.now();
        const sameProjection = underlay.owns(context);
        const homeInProgress = homeRequest || homeDeadline;
        if (!context && homeDeadline && observedAt < homeDeadline) {
            settlingNativeContext = true;
            return;
        }
        const rechecking = !context || (!nativePage && underlay.holding() && isAAApplet(context) && !sameProjection);
        // A missing reply or another state of the AA applet can occur during
        // native transitions. Keep the existing video, but withdraw input
        // until MAIN is confirmed. Unrelated menu selections are immediate.
        if (rechecking && launcherContextVisible && !homeRequest && !homeDeadline) {
            if (!contextPendingUntil) contextPendingUntil = observedAt + 650;
            if (observedAt < contextPendingUntil) {
                releaseVisibility();
                settlingNativeContext = true;
                return;
            }
        }
        contextPendingUntil = 0;
        if (!context) throw new Error('BMWLauncher: contexto de iDrive no disponible');
        if (suspendForNativePage(context, id, observedAt)) return;
        const ownContext = isLauncher(context, id) || sameProjection;
        if (nativeReturnUntil && !ownContext && observedAt < nativeReturnUntil) {
            // Wayland can finish the transition before Hmi8 reports MAIN.
            // Keep the layer/input unconfirmed until a fresh sample agrees.
            settlingNativeContext = true;
            return;
        }
        contextAt = observedAt;
        // A pending Home request takes precedence over opening or restoring MAIN.
        if (homeInProgress && isIDriveHome(context)) underlay.abandon();
        androidAuto.context(context, id);
        if (!homeInProgress || !ownContext) await underlay.poll(context, id);
        if (stopping || checkTouchContext || generation !== coverGeneration) return;
        if (restoringUnderlay && !homeInProgress) {
            // The recovery deadline stopped AA. Keep its context owner until cleanup
            // returns MAIN or observes that iDrive selected another screen.
            if (underlay.holding()) {
                session.show(!!(nativeReturnUntil && ownContext));
                return;
            }
            restoringUnderlay = false;
        }
        const visible = isLauncher(context, id) || underlay.owns(context);
        const callOverlay = launcherContextVisible && isPhoneOverlay(context);
        if (visible) {
            if (!launcherContextVisible) returnContext = lastContext && !isLauncher(lastContext, id) ? lastContext : null;
            try {
                const uid = installed.uid;
                if (uid) {
                    input.setOwner(uid);
                    audio.setOwner(uid);
                }
            }
            catch (_) { /* The touch renderer remains available during OAP registration. */ }
            if (homeRequest) {
                homeRequest = false;
                homeDeadline = Date.now() + 1800;
                const result = await request(openContext(idriveHome));
                const accepted = /^ok(?:\s|$)/.test(result);
                if (stopping) {
                    if (accepted) underlay.abandon();
                    return;
                }
                if (!accepted) failExit();
            } else if (homeDeadline && Date.now() >= homeDeadline) failExit();
            session.setHome(homeDeadline ? 'pending' : exitFailed ? 'error' : 'ready');
        } else {
            if (!callOverlay) {
                if (Number.isInteger(id) && !isPhoneOverlay(context)) lastContext = context;
                returnContext = null;
                exitFailed = false;
                restoringUnderlay = false;
            }
            homeRequest = false;
            homeDeadline = 0;
            releaseVisibility();
        }
        const enteringLauncher = visible && !launcherContextVisible;
        launcherContextVisible = visible || callOverlay;
        launcherVisible = visible;
        session.show(visible, enteringLauncher, callOverlay);
        if (visible && screenConfirmed && !homeInProgress && !homeRequest && !homeDeadline)
            session.confirmNativeRadio(contextRequestedAt);
        nativeReturnUntil = 0;
        if (!visible) climateTouchUntil = 0;
        renewController();
    } catch (err) {
        if (stopping) return;
        console.warn(err.message);
        launcherVisible = false;
        launcherContextVisible = false;
        restoringUnderlay = false;
        nativePage = undefined;
        nativeReturnUntil = climateTouchUntil = contextPendingUntil = 0;
        underlay.setCovered(rendererCovered);
        underlay.abandon();
        lastContext = null;
        homeRequest = false;
        homeDeadline = 0;
        releaseVisibility();
        session.show(false);
    } finally {
        polling = false;
        if (!stopping || underlay.holding()) {
            schedulePoll(checkTouchContext || homeRequest ? 0 : settlingNativeContext || homeDeadline ? 60 : 400);
        }
    }
}

function failExit() {
    homeDeadline = 0;
    exitFailed = true;
    releaseVisibility();
}

gpu.connect();
poll();
const controllerTimer = setInterval(renewController, 200);

function shutdown(code) {
    if (stopping) return;
    stopping = true;
    nativePage = undefined;
    underlay.setCovered(rendererCovered);
    clearInterval(controllerTimer);
    releaseVisibility();
    cockpitVisibleLease(false);
    input.close();
    telemetry.close();
    navigation.close();
    bmwAudio.stop();
    audio.close();
    // Preserve the process long enough to observe format restoration and the
    // capture guardian's retirement. Dropping IPC immediately is not proof.
    const deadline = setTimeout(() => {
        console.warn('BMWLauncher: cierre de Android Auto sin confirmar');
        process.exit(1);
    }, 15000);
    Promise.all([session.close(), mix && mix.close()]).then(() => {
        clearTimeout(deadline); process.exit(code);
    }, () => {
        clearTimeout(deadline);
        console.warn('BMWLauncher: no se confirmó la retirada de Android Auto');
        process.exit(1);
    });
}
process.once('SIGTERM', () => shutdown(0));
