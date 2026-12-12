'use strict';

const fs = require('fs');
const { Recorder } = require('./vendor/kit_record.js');
const { createDriveHub, width, height, viewport, cards, map, home, preconditioningButton, contains } = require('./drivehub-state.js');
const { createData, loadArtwork } = require('./drivehub-data.js');
const { drawHome, clampDiagnosticOffset, diagnosticFirstRow, diagnosticRow } = require('./drivehub-view.js');
const { createTdt, waitingForVideo } = require('./tdtworld.js');
const { createPlayer } = require('./tdt-player.js');
const { createIsolatedPlayer } = require('./tdt-process.js');
const { reveal } = require('./panel-motion');
const { createAlertMotion } = require('./road-alert-view');
const { createRoadAlerts } = require('./road-alerts');
const { createPhotoLoader } = require('./photo-loader.js');
const { createRadioUI } = require('./radio-ui.js');
const { createNavigation, commandReceipt } = require('./navigation-model.js');
const { createNavigationRenderTrace } = require('./navigation-render-trace');
const { createNavigationUI } = require('./navigation-ui');
const { vehicleReadings, comfortReadings, createVehicleDisplay } = require('./vehicle-readings');
const { createTripHistory } = require('./trip-history');
const { createPreconditioningUI } = require('./preconditioning-ui');
const { createAssistant } = require('./assistant');
const { createCommands } = require('./assistant-drivehub');
const { createAAUI } = require('./aa-ui');
const { connectionAnimationActive } = require('./panel-wait');

module.exports = function createSession(gpu, options) {
    const photos = createPhotoLoader();
    options = Object.assign({}, options, { photo: photos.load, notify });
    const cv = new Recorder(width, height);
    const renderTrace = options.navigationRenderTrace && createNavigationRenderTrace(options.navigationRenderTrace);
    let dirty = true;
    const art = loadArtwork(undefined, () => { dirty = true; });
    let shown = false;
    let area;
    let canGrab = false;
    let onScreen = true;
    let dismissedByTouch = false;
    let touchRecovery;
    let rendererCovered = false;
    let nativeCoverTimeout;
    let waitingForNativeReturn = false;
    let touchAvailable = false;
    let confirmedOnScreen = false, confirmedAt;
    let mapGesture, pendingPanel, nextToast;
    let closing;
    let screenPending = !!options.screenFile;
    let screenChosen = false;
    let screenWrite = Promise.resolve();
    const navigation = createNavigation();
    const navigationUi = createNavigationUI(Object.assign({}, options, {
        deferPanelOpening,
        renderNavigationChange() {
            if (shown && onScreen && confirmedOnScreen && !waitingForNativeReturn) frame(Date.now());
        }
    }), () => { dirty = true; });
    const preconditioning = createPreconditioningUI(options.preconditioningCommand, () => { dirty = true; }, notify);
    const aa = createAAUI(options.aa, () => { dirty = true; }, mode => {
        if (mode === 'radio') selectRadio(aa.state.source === 'aa');
        else screenSelected(mode, true);
    },
        options.diagnostics ? 'diagnostics' : undefined, options.onAAList, deferPanelOpening);
    let lastFrame = 0;
    let lastArticle;
    let cockpit;
    let cockpitRetryAt = 0;
    let cockpitPending = false;
    let cockpitFocusRetryAt = 0;
    let cockpitLastFocusAt = -Infinity;
    let cockpitFocusUntil = 0;
    let cockpitFocusSent = false;
    let cockpitInCall = false;
    const player = options.tdtPlayer || (options.tdtPlayback &&
        (options.tdtPlayback.preview ? createPlayer : createIsolatedPlayer)(gpu, options.tdtPlayback));
    let programme = 'radio';
    function selectProgramme(source) {
        if (programme === source) return;
        programme = source;
        if (options.audioPolicy) options.audioPolicy.update({ programme });
        if (source === 'radio') tdt.back();
        else radio.yieldPlayback();
    }
    const tdt = createTdt(Object.assign({}, options, {
        tdtPlayer: player, deferPanelOpening: deferCardPanel,
        requestTdtPlayback: () => selectProgramme('tv'),
        mayResumeTdt: () => !cockpitInCall && !nativeCall && !radio.wantsPlayback()
    }), () => { dirty = true; });
    const radio = createRadioUI(Object.assign({}, options, {
        deferPanelOpening: deferCardPanel, requestRadioPlayback: () => selectProgramme('radio'),
        mayAutoStartRadio: () => programme === 'radio'
    }), () => { dirty = true; });
    const panel = createDriveHub(() => { dirty = true; }, Date.now, tdt, radio);
    const provider = createData(options, (field) => {
        if (field === 'news') {
            const articles = provider.data.news || [];
            const selected = articles.findIndex((item) => item.url === lastArticle);
            panel.setArticleCount(articles.length, selected < 0 ? 0 : selected);
        }
        dirty = true;
    });
    const data = provider.data;
    data.tdt = tdt;
    data.radio = radio;
    data.diagnostics = aa.state.source === 'diagnostics';
    if (options.onExit) data.home = 'unavailable';
    const tripHistory = createTripHistory(options.tripHistoryFile);
    data.altitudeHistory = tripHistory;
    data.navigationUi = navigationUi;
    data.preconditioning = preconditioning;
    data.aaUi = aa;
    data.menuMotion = reveal(280);
    data.radarMotion = createAlertMotion();
    const roadAlerts = createRoadAlerts({ audio: options.audioPolicy ? options.radarAudio : options.assistantAudio,
        soundError: options.radarAudioError }, () => { dirty = true; });
    let telemetryRecords;
    const currentVehicle = (now = Date.now()) => vehicleReadings(telemetryRecords, now);
    const vehicleDisplay = createVehicleDisplay();
    const assistant = createAssistant(options, createCommands({ panel, radio, tdt, navigation: navigationUi, data,
        vehicle: currentVehicle, weather: () => provider.weatherSnapshot(Date.now()),
        comfort: () => comfortReadings(telemetryRecords, Date.now()), preconditioning }), () => {
        dirty = true;
        if (options.audioPolicy) updateAudio(Date.now());
    });
    navigationUi.assistant = assistant;
    let nativeCall = false, nativeRoutesAt, builtinRadio, pendingNativeRadio;
    let nativeRoutes = { navigation: null, projectionSpeech: null, projectionMedia: null };
    const sampleAudio = options.tdtPlayback && options.tdtPlayback.nativeAudio;
    function rememberRoutes(value, now) {
        function observed(next, previous) {
            if (typeof next === 'boolean') return next;
            return previous === true ? true : null;
        }
        nativeRoutes = {
            navigation: observed(value && value.navigation, nativeRoutes.navigation),
            projectionSpeech: observed(value && value.projectionSpeech, nativeRoutes.projectionSpeech),
            projectionMedia: observed(value && value.projectionMedia, nativeRoutes.projectionMedia)
        };
        nativeRoutesAt = value ? now : undefined;
    }
    function routesExpired(now) {
        return nativeRoutesAt !== undefined && (now < nativeRoutesAt || now - nativeRoutesAt > 2500);
    }
    function publishAudio(state, now = Date.now()) {
        const policy = options.audioPolicy.update(state);
        roadAlerts.setQuiet(!policy.radar, now);
        return policy;
    }
    function updateAudio(now) {
        if (!options.audioPolicy) return null;
        if (routesExpired(now)) rememberRoutes(null);
        const currentCall = cockpitInCall || nativeCall;
        const voicing = nativeRoutes.navigation === true || nativeRoutes.projectionSpeech === true;
        const projected = aa.state.source === 'aa';
        const interrupted = currentCall || voicing || (projected && nativeRoutes.projectionMedia === true);
        assistant.setAudioBlocked(interrupted);
        const assistantActive = !!assistant.state.indicator || assistant.state.busy;
        if ((interrupted || assistantActive) && tdt.nativeSamplePlaying()) tdt.back();
        return publishAudio({
            visible: shown && onScreen && confirmedOnScreen,
            programme,
            callOverlay: cockpitInCall, call: nativeCall,
            navigation: nativeRoutes.navigation, projectionSpeech: nativeRoutes.projectionSpeech,
            projectionMedia: nativeRoutes.projectionMedia,
            guiding: !!data.navigation && data.navigation.state === 'active',
            projected, assistant: assistantActive,
            nativeSample: tdt.nativeSamplePlaying() || !!(sampleAudio && sampleAudio.engaged())
        }, now);
    }
    panel.setArticleCount((data.news || []).length);
    if (screenPending) fs.readFile(options.screenFile, 'utf8', (error, value) => {
        screenPending = false;
        if (closing) return;
        const mode = !error && value.trim();
        if (!screenChosen && ['aa', 'bmw', 'diagnostics'].indexOf(mode) >= 0) setScreen(mode, false);
        dirty = true;
    });

    function setScreen(mode, save) {
        if (aa.select(mode)) screenSelected(mode, save);
    }

    function selectRadio(reconnect) {
        if (!shown || !confirmedOnScreen || waitingForNativeReturn) return;
        pendingNativeRadio = undefined;
        if (aa.state.source !== 'bmw') setScreen('bmw', true);
        panel.selectCard(cards.findIndex(card => card.id === 'radio'));
        radio.back();
        radio.resumePlayback(reconnect);
    }

    function suspendRoadAlerts(keepApproach) {
        roadAlerts.suspend(keepApproach);
        data.roadAlert = null;
        data.radarMotion.reset();
    }

    function screenSelected(mode, save) {
        if (renderTrace && mode !== 'bmw') renderTrace.flush();
        data.diagnostics = mode === 'diagnostics';
        if (mode !== 'bmw') {
            suspendRoadAlerts();
            assistant.setVisible(false);
        }
        updateAudio(Date.now());
        if (data.diagnostics) data.diagnosticOffset = 0;
        dirty = true;
        if (!save || !options.screenFile) return;
        screenChosen = true;
        const file = options.screenFile, staged = file + '.tmp';
        screenWrite = screenWrite.then(() => new Promise(resolve => {
            function done(error) {
                if (error) notify('No se ha podido guardar la vista de la pantalla', 'warning');
                resolve();
            }
            fs.writeFile(staged, mode + '\n', { mode: 0o600 }, error => {
                if (error) done(error); else fs.rename(staged, file, done);
            });
        }));
    }

    function notify(message, severity = 'info', now = Date.now()) {
        if (!shown || !onScreen || !message) return;
        if (pendingPanel) { nextToast = { message, severity }; return; }
        data.toast = { message, severity, until: now + 4000 };
        dirty = true;
    }

    function deferPanelOpening(open) {
        const toast = data.toast, now = Date.now();
        if (!toast || now >= toast.until && !pendingPanel) return false;
        if (toast.fadeAt === undefined) {
            toast.fadeAt = now;
            toast.until = Math.min(toast.until, now + 160);
        }
        pendingPanel = open;
        dirty = true;
        return true;
    }

    function deferCardPanel(open) {
        const selected = panel.state.selected;
        return deferPanelOpening(() => { if (panel.state.selected === selected) open(); });
    }

    function reportScreen(reason) {
        if (options.onCaptureScreen) options.onCaptureScreen(!!(shown && area && touchAvailable && confirmedOnScreen), reason);
    }

    function focusCockpit(now) {
        if (!cockpit || cockpitFocusSent) return;
        if (cockpitInCall ? now >= cockpitFocusUntil :
            !shown || !area || !confirmedOnScreen || now < cockpitFocusRetryAt) return;
        const result = cockpit.requestFocus();
        if (result === 'waiting') return;
        cockpitFocusSent = result === 'sent';
        if (cockpitFocusSent) cockpitLastFocusAt = now;
        if (cockpitInCall) cockpitFocusUntil = 0;
        else cockpitFocusRetryAt = now + 4000;
    }

    function recoverParkedCockpit() {
        if (closing || !shown || !area) return;
        cockpitFocusSent = false;
        const now = Date.now();
        cockpitFocusRetryAt = Math.max(now, cockpitLastFocusAt + 1000);
        focusCockpit(now);
    }

    function releaseCockpitFocus() {
        if (cockpitFocusSent) cockpit.cancelFocus();
        cockpitFocusSent = false;
    }

    function hideAudio() {
        assistant.setVisible(false);
        if (options.audioPolicy) publishAudio({ visible: false });
        if (tdt.nativeSamplePlaying()) tdt.back();
    }

    function present() {
        if (!area) return;
        if (shown) frame(Date.now());
        gpu.show(shown);
        if (canGrab) gpu.grab(shown);
    }

    function frame(now) {
        aa.synchronizeTouch();
        const selectedCard = cards[panel.state.selected].id;
        const scroll = panel.position(), weatherCard = cards[2];
        const weatherVisible = weatherCard.x < scroll + viewport.w && weatherCard.x + weatherCard.w > scroll;
        const newsVisible = shown && onScreen && selectedCard === 'news';
        if (newsVisible) {
            const item = data.news && data.news[panel.state.article];
            lastArticle = item && item.url;
            provider.showPhoto(item && item.image);
        } else provider.showPhoto(undefined);
        cv.reset();
        data.navigation = navigation.snapshot(now);
        const vehicle = currentVehicle(now);
        data.tripSummary = vehicleDisplay.summary(vehicle);
        data.vehicleDisplay = vehicleDisplay.readings(vehicle);
        if (shown && onScreen) provider.refresh(now, vehicle.location, newsVisible,
            weatherVisible || !!(cockpit && cockpit.visible()) || navigationUi.state.panel.indexOf('assistant') === 0);
        assistant.setVisible(shown && onScreen && confirmedOnScreen && !data.diagnostics && aa.state.source === 'bmw');
        aa.update(shown && onScreen && confirmedOnScreen && touchAvailable && !!area,
            data.diagnostics || (screenPending && !screenChosen), !!(touchRecovery || nativeCoverTimeout));
        navigationUi.update(data.navigation, vehicle, shown && onScreen && !data.diagnostics && aa.state.source === 'bmw', now);
        if (options.loadCockpit) data.cockpitStatus = cockpit ? cockpit.status(now) : 'Falta Cluster renderer';
        if (player && player.stats) data.playbackStats = player.stats();
        const fix = telemetryRecords && telemetryRecords.get('rawPositionData');
        const speed = telemetryRecords && telemetryRecords.get('statusCarSpeed2');
        const alertMode = shown && onScreen && confirmedOnScreen && !data.diagnostics && aa.state.source;
        const audioPolicy = updateAudio(now);
        data.roadAlert = roadAlerts.update(alertMode, vehicle, fix && fix.sampledAt, speed && speed.sampledAt,
            data.navigation, audioPolicy ? !audioPolicy.radar : !!assistant.state.indicator || tdt.state.mode === 'player', now);
        const trace = renderTrace && shown && area && onScreen && !waitingForNativeReturn &&
            aa.state.source === 'bmw' && !data.diagnostics ? { started: renderTrace.now(), now: renderTrace.now } : undefined;
        drawHome(cv, panel.state, scroll, data, art, now, vehicle, telemetryRecords, trace);
        if (trace) {
            const built = renderTrace.now();
            renderTrace.complete(trace, built, gpu.frame(cv), cv.n * 4);
        } else gpu.frame(cv);
        lastFrame = now;
        dirty = false;
    }

    gpu.on('ready', (screen, info) => {
        if (renderTrace) renderTrace.flush();
        dismissedByTouch = false;
        endTouchRecovery();
        const target = options.area(screen, info);
        if (!target) { area = undefined; hidden(); gpu.show(false); return; }
        area = target;
        onScreen = true;
        confirmedOnScreen = false;
        hideAudio();
        touchAvailable = !!info.touch;
        reportScreen();
        if (player) player.ready(info);
        aa.ready(info);
        canGrab = !!info.controller && !options.useOap;
        cv.textScale = area.scale;
        gpu.place(area);
        gpu.claim(options.onExit ? [area.touchClaim || { x: 0, y: 0, w: width, h: height }] : [viewport]);
        present();
    });
    gpu.on('touch', (phase, x, y) => {
        if (!shown || !onScreen || waitingForNativeReturn) return;
        const homeTouch = options.onExit && contains(home, x, y);
        if (aa.state.menu && !homeTouch && (!mapGesture || mapGesture.action !== 'home') && aa.touch(phase, x, y)) return;
        const action = contains(preconditioningButton, x, y) ? 'precondition' : homeTouch ? 'home' : null;
        if (phase === 'down') {
            mapGesture = action ? { action, valid: true } : null;
            if (!action && data.diagnostics && contains(map, x, y) && y >= map.y + diagnosticFirstRow)
                mapGesture = { action: 'diagnostic-scroll', startY: y, offset: data.diagnosticOffset || 0 };
        }
        if (mapGesture && mapGesture.action === 'diagnostic-scroll') {
            if (phase === 'move' || phase === 'up') {
                const delta = Math.round((mapGesture.startY - y) / diagnosticRow);
                data.diagnosticOffset = clampDiagnosticOffset(mapGesture.offset + delta);
                dirty = true;
            }
            if (phase === 'up' || phase === 'cancel') mapGesture = null;
            return;
        }
        if (mapGesture) {
            if (action !== mapGesture.action) mapGesture.valid = false;
            if (phase === 'up' || phase === 'cancel') {
                const chosen = phase === 'up' && mapGesture.valid && mapGesture.action;
                mapGesture = null;
                if (chosen === 'precondition') preconditioning.toggle(Date.now());
                else if (chosen === 'home') options.onExit();
                if (chosen) dirty = true;
            }
            return;
        }
        if (aa.touch(phase, x, y)) return;
        if (aa.state.source === 'bmw' && navigationUi.touch(phase, x, y)) return;
        panel.touch(phase, x, y, !!data.weather);
    });
    function controller(event) {
        if (event.back) {
            const tdtSelected = cards[panel.state.selected].id === 'tdtworld';
            if (pendingPanel) {
                pendingPanel = nextToast = undefined;
                if (!tdtSelected || tdt.state.mode !== 'player') return;
            }
            if (aa.state.menu && aa.state.source !== 'aa') aa.dismiss();
            else if (tdtSelected) tdt.back();
            else panel.back();
            return;
        }
        if (aa.controller(event)) {
            panel.trackInput(event); navigationUi.trackInput(event); return;
        }
        const navigationOwnsInput = aa.state.source === 'bmw' && navigationUi.state.panel !== 'none';
        if (event.skip) {
            if (!navigationOwnsInput) panel.skip(event.skip);
        } else if (navigationOwnsInput) {
            panel.trackInput(event);
            navigationUi.controller(event);
        } else {
            navigationUi.trackInput(event);
            panel.controller(event, !!(options.aaListOwnsRotary && options.aaListOwnsRotary()), !!data.weather);
        }
    }
    gpu.on('ccu', (event) => { if (shown && onScreen && canGrab && !waitingForNativeReturn) controller(event); });
    function suspend(exiting, reason) {
        if (renderTrace) renderTrace.flush();
        if (exiting) {
            cockpitFocusUntil = 0;
            if (!cockpitInCall) releaseCockpitFocus();
        }
        data.toast = pendingPanel = nextToast = undefined;
        const call = cockpitInCall || (shown && nativeCall);
        suspendRoadAlerts(call || reason === 'renderer-covered');
        data.menuMotion.reset();
        confirmedOnScreen = false;
        hideAudio();
        provider.suspend(cockpit && cockpit.visible());
        mapGesture = null;
        aa.update(false, data.diagnostics, !!(touchRecovery || nativeCoverTimeout));
        navigationUi.reset(exiting);
        preconditioning.reset();
        reportScreen(reason);
        panel.resetInput();
        radio.update(Date.now(), false);
        // The renderer can see the new native layer before Hmi8 or the OAP reports a call.
        if (call || reason === 'renderer-covered') tdt.pauseForCall(call);
        else tdt.back();
        tdt.update(Date.now(), false);
        photos.prune();
    }
    function hidden(reason) { onScreen = false; suspend(false, reason); }
    function endTouchRecovery() {
        clearTimeout(touchRecovery);
        touchRecovery = undefined;
    }
    function endNativeCover() {
        clearTimeout(nativeCoverTimeout);
        nativeCoverTimeout = undefined;
        waitingForNativeReturn = false;
    }
    function holdNativeCover() {
        if (nativeCoverTimeout) return;
        nativeCoverTimeout = setTimeout(() => {
            nativeCoverTimeout = undefined;
            aa.update(false, data.diagnostics);
            reportScreen('renderer-cover-timeout');
        }, 8000);
    }
    function confirmVisibleLayer() {
        dismissedByTouch = false;
        endTouchRecovery();
        endNativeCover();
        if (!confirmedOnScreen) {
            confirmedAt = Date.now();
            dirty = true;
        }
        onScreen = confirmedOnScreen = true;
        aa.update(touchAvailable && !!area, data.diagnostics || (screenPending && !screenChosen));
        reportScreen();
        focusCockpit(Date.now());
    }
    function checkLayerContext(reason) {
        if (touchRecovery) return;
        if (renderTrace) renderTrace.flush();
        // CLOSED and STATE can arrive in either order. Suspend input while
        // sampling Hmi8, keeping the capture until a real departure or timeout.
        touchRecovery = setTimeout(() => {
            touchRecovery = undefined;
            hidden(dismissedByTouch ? 'outside-touch-timeout' : 'renderer-hidden');
        }, 850);
        onScreen = confirmedOnScreen = false;
        hideAudio();
        suspendRoadAlerts(true);
        data.menuMotion.reset();
        mapGesture = null;
        aa.update(false, data.diagnostics, true);
        panel.resetInput();
        reportScreen(reason);
    }
    gpu.on('closed', () => {
        if (rendererCovered) return;
        dismissedByTouch = shown;
        if (shown && (confirmedOnScreen || touchRecovery)) checkLayerContext('outside-touch');
        else hidden();
    });
    gpu.on('close', () => {
        rendererCovered = dismissedByTouch = false;
        data.climateRenderer = undefined;
        endTouchRecovery();
        endNativeCover();
        area = undefined;
        hidden('renderer-disconnected');
    });
    gpu.on('state', (state) => {
        const climateRenderer = typeof state.covered === 'boolean' ? 'Protección de barra inferior activa' : 'Renderer estándar';
        if (data.climateRenderer !== climateRenderer) {
            data.climateRenderer = climateRenderer;
            dirty = true;
        }
        if (state.covered && shown && (confirmedOnScreen || touchRecovery || rendererCovered || nativeCoverTimeout)) {
            if (!rendererCovered) {
                rendererCovered = true;
                endTouchRecovery();
                // Retain a ready projection through a short manoeuvre. The
                // renderer hides the layer and the controller is released.
                waitingForNativeReturn = false;
                holdNativeCover();
                hidden('renderer-covered');
            }
            return;
        }
        const wasCovered = rendererCovered;
        rendererCovered = false;
        if (shown && (wasCovered || waitingForNativeReturn)) {
            onScreen = state.onScreen;
            waitingForNativeReturn = true;
            if (wasCovered) reportScreen('renderer-uncovered');
            return;
        }
        if (state.onScreen && shown) confirmVisibleLayer();
        else if (shown && confirmedOnScreen && state.mode === 'layer') checkLayerContext('renderer-layer-transition');
        else if (!touchRecovery && onScreen) hidden();
    });

    const timer = setInterval(() => {
        if (!shown || !area || !onScreen || waitingForNativeReturn) return;
        const now = Date.now();
        if (data.toast && now >= data.toast.until) {
            const open = pendingPanel, following = nextToast;
            data.toast = pendingPanel = nextToast = undefined;
            if (open) open();
            if (following && !data.toast) notify(following.message, following.severity, now);
            dirty = true;
        }
        if (options.audioPolicy && routesExpired(now)) updateAudio(now);
        const radioCard = cards[1], radioX = viewport.x + radioCard.x - panel.position();
        const tdtSelected = cards[panel.state.selected].id === 'tdtworld';
        radio.update(now, radioX < viewport.x + viewport.w && radioX + radioCard.w > viewport.x, confirmedOnScreen);
        if (confirmedOnScreen && !nativeCall && programme === 'tv') tdt.resumeAfterCall();
        tdt.update(now, confirmedOnScreen && tdtSelected, confirmedOnScreen && programme === 'tv');
        if (tdtSelected && waitingForVideo(tdt.state.playback) && now - lastFrame >= 66) dirty = true;
        const newsLoading = onScreen && cards[panel.state.selected].id === 'news' && data.photoStatus === 'loading';
        const voiceIndicator = onScreen && !data.diagnostics && navigationUi.state.panel === 'none' && assistant.state.indicator;
        const aaLoading = confirmedOnScreen && (aa.recoveryAnimationActive() || connectionAnimationActive(aa.connectionElapsed(now)));
        const bmwLoading = confirmedOnScreen && !data.diagnostics && aa.state.source === 'bmw' &&
            navigationUi.mapWaitElapsed(now) !== undefined;
        const mapMoving = (navigationUi.animating(now) || data.menuMotion.moving() || data.radarMotion.moving()) && now - lastFrame >= 32;
        const toastMoving = data.toast && data.toast.fadeAt !== undefined;
        const frameInterval = voiceIndicator ? 50 : aaLoading || bmwLoading ? 66 : newsLoading ? 240 : 900;
        if (dirty || panel.animating() || mapMoving || toastMoving || now - lastFrame >= frameInterval) frame(now);
        photos.prune();
    }, 33);

    // The head unit starts this service before the central surface is opened.
    function updateBackground() {
        const now = Date.now();
        if (!cockpit && options.loadCockpit && !cockpitPending && now >= cockpitRetryAt) {
            cockpitRetryAt = now + 5000;
            cockpitPending = true;
            options.loadCockpit(recoverParkedCockpit).then(client => {
                if (closing) { if (client) client.close(); return; }
                cockpit = client;
                if (client) updateBackground();
            }, () => {}).then(() => { cockpitPending = false; });
        }
        const vehicle = currentVehicle(now);
        const hidden = !shown || !onScreen || !area;
        if (hidden) provider.refresh(now, vehicle.location, false, !!(cockpit && cockpit.visible()));
        if (!data.diagnostics && (hidden || aa.state.source === 'aa')) navigationUi.warmMap(vehicle, now);
        if (cockpit) {
            const { theme, markerStyle } = navigationUi.state;
            const night = (theme === 'auto' ? navigation.theme(now) : theme) !== 'day';
            cockpit.update(vehicleDisplay.readings(vehicle), now, provider.weatherSnapshot(now), markerStyle, night);
        }
        focusCockpit(now);
        if (options.onCockpitVisible) options.onCockpitVisible(!!(cockpit && cockpit.visible()));
    }
    // The renderer expires a focus request after three seconds. Renew on a
    // separate cadence from GPS, weather and large pixel uploads.
    const cockpitHeartbeat = options.loadCockpit && setInterval(() => {
        if (!cockpitFocusSent) return;
        if ((shown && (confirmedOnScreen || touchRecovery || waitingForNativeReturn)) || nativeCoverTimeout || cockpitInCall)
            cockpitFocusSent = cockpit.renewFocus();
        else releaseCockpitFocus();
    }, 500);
    const background = setInterval(updateBackground, 1000);
    updateBackground();

    return {
        navigation(frame) {
            const receipt = commandReceipt(frame);
            if (receipt) navigationUi.commandReceipt(receipt);
            else {
                if (!frame) navigationUi.navigationDisconnected();
                navigation.receive(frame, Date.now());
            }
            dirty = true;
        },
        nativeSampleChanged() { dirty = true; },
        audioInterruptions(value) {
            // Only a confirmed telephone state can end an active call.
            if (value && typeof value.call === 'boolean') nativeCall = value.call;
            if (nativeCall) tdt.confirmCallInterruption();
            const now = Date.now();
            rememberRoutes(value, now);
            updateAudio(now);
            const selected = value && value.builtinRadio;
            const selectedAt = value && value.builtinRadioAt;
            const changedToRadio = builtinRadio === false && selected === true;
            builtinRadio = typeof selected === 'boolean' ? selected : undefined;
            if (selected !== true || nativeCall || cockpitInCall) pendingNativeRadio = undefined;
            if (changedToRadio && shown && confirmedOnScreen && !nativeCall && !cockpitInCall &&
                Number.isFinite(selectedAt) && selectedAt >= confirmedAt &&
                now >= selectedAt && now - selectedAt < 1500) pendingNativeRadio = selectedAt;
            dirty = true;
            return changedToRadio && pendingNativeRadio !== undefined;
        },
        confirmNativeRadio(contextRequestedAt) {
            if (pendingNativeRadio === undefined || contextRequestedAt < pendingNativeRadio) return;
            const at = pendingNativeRadio;
            pendingNativeRadio = undefined;
            // A new Hmi8 context read must postdate the native source change.
            if (confirmedOnScreen && at >= confirmedAt && Date.now() - at < 1500) selectRadio(true);
        },
        setController(status) {
            if (data.controllerStatus !== status) { data.controllerStatus = status; dirty = true; }
        },
        setHome(status) {
            if (data.home === status) return;
            data.home = status;
            if (status === 'error') notify('No se ha podido volver a iDrive', 'error');
            dirty = true;
        },
        aaVehicleReadings() {
            const now = Date.now();
            const recent = signal => {
                const record = telemetryRecords && telemetryRecords.get(signal);
                return record && record.status === 'sample' && Number.isFinite(record.sampledAt) &&
                    Number.isFinite(record.freshForMs) && now >= record.sampledAt && now - record.sampledAt < record.freshForMs;
            };
            if (!recent('statusChargeOfBatteryHybrid')) return undefined;
            const vehicle = currentVehicle(now);
            return { soc: vehicle.soc, range: recent('displayRangeElectricVehicle') ? vehicle.range : undefined };
        },
        telemetry(records, thermal) {
            data.telemetry = records;
            telemetryRecords = records && new Map(records.map(row => [row.signal, row]));
            const now = Date.now();
            const vehicle = currentVehicle(now);
            vehicleDisplay.update(vehicle, telemetryRecords, now);
            tripHistory.sample(vehicle, now);
            if (shown && onScreen) preconditioning.receive(thermal, now);
            dirty = true;
        },
        trackController(event) { panel.trackInput(event); navigationUi.trackInput(event); aa.trackInput(event); },
        controller(event) {
            // In the emulator, Back is delivered separately from the renderer's rotary input.
            if (shown && confirmedOnScreen && touchAvailable && (!canGrab || event.back) && !waitingForNativeReturn) controller(event);
        },
        show(on, enteringLauncher, callOverlay, nativePage) {
            if (closing) return;
            if (!on) pendingNativeRadio = undefined;
            const wasInCall = cockpitInCall;
            cockpitInCall = !on && callOverlay === true;
            if (cockpitInCall) {
                tdt.confirmCallInterruption();
                if (options.audioPolicy) publishAudio({ callOverlay: true });
            }
            if (shown === on) {
                if (!on && !nativePage && nativeCoverTimeout) {
                    endNativeCover();
                    suspend(true);
                }
                if (on && waitingForNativeReturn) {
                    if (onScreen) confirmVisibleLayer();
                    else {
                        waitingForNativeReturn = false;
                        present();
                    }
                }
                // CLOSED clears the renderer's SHOW flag. A new iDrive poll
                // can still confirm our context, e.g. after a climate touch.
                if (on && dismissedByTouch) {
                    dismissedByTouch = false;
                    // CLOSED left a complete frame in the renderer. Show it
                    // immediately after the fresh context check, before drawing.
                    if (touchRecovery) gpu.show(true);
                    else present();
                }
                if (wasInCall && !cockpitInCall) {
                    tdt.back();
                    releaseCockpitFocus();
                    cockpitFocusUntil = 0;
                }
                return;
            }
            shown = on;
            dismissedByTouch = false;
            if (!on) {
                endTouchRecovery();
                endNativeCover();
                if (nativePage) holdNativeCover();
                const restoreDuringCall = cockpitInCall && !!(cockpitFocusSent || (cockpit && cockpit.visible()));
                suspend(!nativePage);
                // The native telephone overlay can revoke the renderer lease.
                // Allow one request as the call takes over, then let iDrive arbitrate.
                if (restoreDuringCall) cockpitFocusUntil = Date.now() + 3000;
            } else {
                if (enteringLauncher || wasInCall) cockpitFocusRetryAt = 0;
            }
            panel.resetInput();
            reportScreen();
            present();
        },
        close() {
            if (closing) return closing;
            releaseCockpitFocus();
            endTouchRecovery();
            endNativeCover();
            hidden();
            clearInterval(timer);
            clearInterval(background);
            clearInterval(cockpitHeartbeat);
            if (cockpit) cockpit.close();
            const cacheWrite = provider.close();
            photos.close();
            const navigationWrite = navigationUi.close();
            assistant.close();
            closing = Promise.all([aa.close(), radio.close(), tdt.close(), tripHistory.close(), screenWrite, cacheWrite, navigationWrite]);
            gpu.close();
            art.close();
            return closing;
        }
    };
};
