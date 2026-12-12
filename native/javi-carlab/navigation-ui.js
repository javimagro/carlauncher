'use strict';

const fs = require('fs');
const { map, home, contains } = require('./drivehub-state');
const { createMap, world, geo, fit, cameraProjection, angleDelta, createPositionMotion, streetPitch } = require('./navigation-map');
const { streetZoom, minimumZoom, maximumZoom } = require('./navigation-bmw-map');
const { createCourse } = require('./cockpit-free-map');
const { createDeadReckoning } = require('./navigation-dead-reckoning');
const { panels: panelMotion } = require('./panel-motion');
const { dropImage } = require('./vendor/kit_record');
const layout = require('./navigation-layout');
const scene = require('./navigation-scene');
const { createPoiEnrichment, detailForDisplay } = require('./navigation-poi');
const { mapPoiQueryZoom, poiZoomFade, poiGroups, poiCategories, poiGroupState, poiVisible } = require('./map-style');
const { loadHistory, remember, suggest } = require('./navigation-suggestions');
const { distance } = require('./navigation-model');
const assistantPanel = require('./assistant-panel');
const displayPanel = require('./navigation-displays');
const { styles: cockpitMarkerStyles } = require('./map-vehicle-marker');
const directions = { 1: 'up', 2: 'up', 4: 'right', 5: 'right', 7: 'down', 8: 'down', 10: 'left', 11: 'left' };
const zoomDuration = 440, centerDuration = 650;
const detailStartSpeed = 65, detailFullSpeed = 110, drivingDetailLimit = 1.15;
const orientations = ['perspective', 'heading', 'north'];
const panelActions = new Set(['settings', 'recent', 'search', 'add-stop-search', 'route-panel', 'chargers', 'parking',
    'query', 'route', 'add-stop', 'recalculate', 'stop', 'assistant:settings', 'assistant:key', 'assistant:voice']);
const panelActionPrefixes = ['marker:itinerary:', 'result:', 'map-poi:', 'local-poi:', 'favorite:', 'history:', 'suggestion:'];
const cameraPitch = orientation => orientation === 'heading' ? 0 : streetPitch;
function followingZoom(speed) {
    if (!Number.isFinite(speed) || speed < 0 || speed > 350) return streetZoom;
    // One extra Mercator level doubles the street scale up to 30 km/h.
    const streetBoost = Math.max(0, Math.min(1, (70 - speed) / 40));
    return Math.max(14.9, streetZoom - 1 + streetBoost - Math.max(0, speed - 12) * 0.013);
}
function approach(value, target, elapsed, milliseconds, precision) {
    const delta = target - value;
    return Math.abs(delta) <= precision ? target : value - delta * Math.expm1(-elapsed / milliseconds);
}
function createNavigationUI(options, invalidate) {
    const notify = options.notify || (() => {});
    const releaseIcons = require('./navigation-icons').preload(() => { if (!closed) invalidate(); });
    const tiles = options.createNavigationMap ? options.createNavigationMap(invalidate) : createMap();
    const course = options.createNavigationMap && createCourse();
    const positionMotion = createPositionMotion();
    const deadReckoning = createDeadReckoning();
    let estimatedMotion = false;
    const state = { panel: 'none', query: '', cursor: 0, searchKind: 'text', keyboard: false, keyboardNumbers: false, focus: -1, offset: 0, buttons: [],
        camera: null, follow: true, drivingDetailReduction: 0, orientation: 'perspective', theme: 'auto', markerStyle: null, settingsOffset: 0, recent: [], favorites: [], suggestions: [],
        quickDestinations: [], savedTab: 'recent',
        preferences: { charging: true, arrival: 10, minPower: 50, tolls: true, motorways: true }, nav: null, controls: null,
        stack: [], routePage: 'summary', addingStop: false };
    for (const type of poiCategories) state.preferences['poi-' + type] = true;
    let gesture, knob, press = false, tilt, request = 0, pending = 0, deadline = 0, on = false, closed = false, saving = false, saveAgain = false;
    let loadedState = !options.navigationFile, changedTheme = false, changedOrientation = false;
    let closeWrite, finishClose;
    const savedPreferences = {};
    let presentRequest = 0, cameraSignature = '', cameraRoute, manualPanelCamera = false;
    let zoomMotion, centerMotion, mapWaitSince, drawnOverlays;
    let pictureOwner, pictureIndex = 0, chargeRequest, loadingPicture;
    const failedPictures = new Set();
    const pois = createPoiEnrichment(options.poiRequest, invalidate);
    const drawerMotion = panelMotion(280), retiredPictures = new Set();
    let viewHeading = 0, manualHeading = 0, viewPitch = streetPitch, viewAt, movingView = false, autoScale = true, acceptedSpeed;
    let displayRequest, acceptedRequest;
    let voiceChange;
    let destinationHistory = [], usageRequest, plannedDestination, suggestionRequest = 0;
    let quickAt, quickOrigin, quickHistory, quickFavorites;
    let mapPoiAttempt, mapPoiOrigin;
    function refreshMapPois(nav, now) {
        const location = state.location, confirmed = nav.controls && nav.controls.mapPois;
        const types = Object.keys(scene.poiTypes).filter(type => state.preferences['poi-' + type]);
        const zoom = state.camera && state.camera.zoom;
        const visible = course && on && types.length && state.panel === 'none' && zoom > mapPoiQueryZoom - poiZoomFade && tiles.status().ready;
        if (!visible || !location || !options.navigationCommand) {
            state.mapPois = undefined;
            if (mapPoiAttempt !== undefined) options.navigationCommand({ action: 'stop-map-pois' });
            mapPoiAttempt = mapPoiOrigin = undefined;
            return;
        }
        state.mapPois = confirmed && now >= confirmed.at && now - confirmed.at < 240000 && distance(location, confirmed.origin) < 1800 ? confirmed.items : undefined;
        const elapsed = mapPoiAttempt === undefined ? Infinity : now - mapPoiAttempt;
        if (zoom < mapPoiQueryZoom || !nav.controls || pending || nav.controls.busy || elapsed < 0 || elapsed < 12000 ||
            elapsed < 60000 && mapPoiOrigin && distance(location, mapPoiOrigin) < 450) return;
        mapPoiAttempt = now;
        if (options.navigationCommand({ action: 'map-pois', origin: location, types })) mapPoiOrigin = location;
    }
    let carSample, replanKey, replanSince, replanReason, lastReplan;
    const validPreference = (key, value) => key === 'arrival' ? Number.isInteger(value) && value >= 5 && value <= 50 :
        key === 'minPower' ? layout.minimumPowers.includes(value) : typeof value === 'boolean';
    function retirePicture(picture) {
        if (picture === undefined) return;
        if (drawerMotion.holds(picture)) retiredPictures.add(picture);
        else dropImage(picture);
    }
    function prunePictures() {
        retiredPictures.forEach(picture => {
            if (!drawerMotion.holds(picture)) { retiredPictures.delete(picture); dropImage(picture); }
        });
    }
    function clearPicture() {
        pictureOwner = loadingPicture = undefined;
        for (const picture of Object.values(state.placePictures || {})) retirePicture(picture);
        state.picture = undefined;
        state.placePictures = {};
        state.pictureFailed = state.placeGalleryVisible = false;
        failedPictures.clear();
    }
    function scrollPlace(offset) {
        state.placeOffset = Math.max(0, Math.min(state.placeScrollMax || 0, offset));
    }
    function releasePoint() {
        const card = state.pointCard;
        if (!card) return;
        state.pointCard = state.placeDetail = undefined;
        pois.updateDetail();
        clearPicture();
        if (card.request && options.navigationCommand)
            options.navigationCommand({ action: 'release-point-detail', request: card.request });
    }
    function recenterMap() {
        if (!state.follow && state.camera && state.mapLocation) centerMotion = { from: world(state.camera, 0) };
        state.follow = true;
    }
    function closeLocalPoint() {
        releasePoint();
        const previous = state.stack.pop();
        if (previous) Object.assign(state, previous);
        else state.panel = 'none';
        if (state.panel === 'none') recenterMap();
        syncCamera(true);
    }
    function showPoint(id) {
        const old = state.pointCard;
        const previous = old ? old.previous : { routeFocus: state.routeFocus, camera: state.camera, follow: state.follow, focus: state.focus };
        const point = scene.itinerary(state).find(item => item.action === id);
        if (!point) return;
        releasePoint();
        state.routeFocus = id;
        zoomMotion = undefined;
        const card = { point, previous, route: state.controls && state.controls.plan && state.controls.plan.key || state.nav && state.nav.routeKey };
        if (point.poiId && options.navigationCommand) {
            request = Math.max(request + 1, Date.now());
            if (options.navigationCommand({ action: 'point-detail', request, poiId: point.poiId })) card.request = request;
        }
        state.pointCard = card;
        state.placeOffset = 0;
        state.focus = 'point-back';
    }
    function updatePlaces() {
        const c = state.controls, card = state.pointCard;
        const selected = state.panel === 'detail' && c && c.status === 'detail' && c.selected;
        const place = card ? card.point : selected;
        const isPoi = place && place.kind !== 'origin' && (place.poiId || place.ambient || place.category || place.charging || place.kind === 'charge' ||
            ['charger', 'poi', 'parking', 'fuel'].includes(place.type));
        const key = on && isPoi && (card ? 'point:' + (card.request || place.action) : 'detail:' + c.request);
        const info = pois.updateDetail(key, place);
        state.placeDetail = place ? detailForDisplay(card ? card.detail : selected, place, info) : undefined;

        const searchOpen = on && !pending && state.panel === 'search' && !state.keyboard &&
            state.searchKind === 'chargers' && c && c.status !== 'error';
        if (searchOpen) state.chargeSearch = pois.updateSearch(chargeRequest, state.preferences.minPower,
            c.results || [], c.busy || c.searchPhase !== 'finished');
        else pois.updateSearch();
    }
    function updatePicture() {
        const card = state.pointCard, selected = state.panel === 'detail' && state.controls && state.controls.selected;
        const detail = state.placeDetail || (card ? card.detail : selected);
        const owner = card ? card.request || card.point.action : selected && state.controls.request;
        if (owner !== pictureOwner) { clearPicture(); pictureOwner = owner; pictureIndex = 0; }
        const pictures = detail && detail.pictures || [];
        if (pictureIndex >= pictures.length) pictureIndex = 0;
        state.pictureIndex = pictureIndex;
        const url = on && pictures[pictureIndex];
        if (!url || !options.photo || !options.get) return;
        const wanted = state.placeGalleryVisible ? [url].concat(pictures.filter(candidate => candidate !== url)) : [url];
        const imageCache = state.placePictures || {};
        state.picture = imageCache[url];
        state.pictureFailed = failedPictures.has(url);
        for (const key of Object.keys(imageCache)) {
            if (pictures.includes(key)) continue;
            const next = Object.assign({}, state.placePictures);
            delete next[key];
            state.placePictures = next;
            retirePicture(imageCache[key]);
        }
        if (loadingPicture && !wanted.includes(loadingPicture.url)) loadingPicture = undefined;
        if (loadingPicture) return;
        const next = wanted.find(key => !imageCache[key] && !failedPictures.has(key));
        if (!next) return;
        const job = loadingPicture = { url: next };
        const current = () => !closed && on && loadingPicture === job;
        const geometry = layout.placePhoto(state);
        const width = next === url ? 720 : 320;
        const height = Math.round(width * geometry.h / geometry.w);
        options.photo(next, options.get, width, height, false, current).then(image => {
            if (!current()) { dropImage(image); return; }
            state.placePictures = Object.assign({}, state.placePictures, { [next]: image });
        }, () => { if (current()) failedPictures.add(next); }).then(() => {
            if (!current()) return;
            loadingPicture = undefined;
            invalidate();
        });
    }
    function releaseDetail() {
        pois.updateDetail();
        state.placeDetail = undefined;
        const selecting = usageRequest && usageRequest.action === 'select' && usageRequest.request === presentRequest;
        const owner = selecting ? presentRequest : state.panel === 'detail' && state.controls && state.controls.request;
        if (owner && options.navigationCommand) options.navigationCommand({ action: 'release-detail', request: owner });
        if (selecting) presentRequest = 0;
    }
    function show(panel) {
        if (panel !== state.panel) { releasePoint(); clearPicture(); state.placeDetail = undefined; }
        if (panel !== state.panel && panel !== 'detail') releaseDetail();
        if (state.panel !== panel) {
            zoomMotion = centerMotion = undefined;
            manualPanelCamera = false;
            state.stack.push({ panel: state.panel, keyboard: state.keyboard, searchKind: state.searchKind,
                offset: state.offset, focus: state.focus, camera: state.camera, follow: state.follow, routePage: state.routePage, routeFocus: state.routeFocus, addingStop: state.addingStop });
            if (state.stack.length > 8) state.stack.shift();
        }
        if (panel === 'detail' || panel === 'map-place') state.placeOffset = 0;
        if (panel === 'settings' && state.panel !== 'settings') state.settingsOffset = 0;
        if (panel === 'route' && state.panel !== panel) state.routeFocus = null;
        state.panel = panel; state.keyboard = false; state.offset = 0; state.focus = -1; state.buttons = [];
    }
    function syncCamera(force) {
        if (!state.nav) return;
        if (state.panel === 'search' && !state.keyboard) state.offset = Math.max(0, Math.min(state.offset,
            Math.max(0, layout.searchResults(state).length - layout.pageSize(state))));
        const fitPanel = state.panel === 'search' && !state.keyboard || state.panel === 'detail' || state.panel === 'route' || state.panel === 'map-place';
        // Geometry is owned by navigation-model and replaced when its encoding changes.
        // Compare its identity instead of serializing up to 12,000 points every frame.
        const route = state.panel === 'route' ? scene.routePoints(state) : null;
        const targets = !fitPanel ? [] : state.panel === 'route' ? [scene.selectedStop(state)].filter(Boolean).concat(scene.itinerary(state)) : scene.targets(state);
        const signature = fitPanel ? JSON.stringify([state.panel, state.panel === 'route' ? state.routeFocus : state.offset, targets.map((p) => [p.latitude, p.longitude])]) : '';
        if (force) manualPanelCamera = false;
        if (fitPanel && (force || !manualPanelCamera && (route !== cameraRoute || signature !== cameraSignature))) scene.frame(state);
        else if (state.camera) {
            const free = !!course && state.panel === 'none';
            const pitch = free ? viewPitch : 0;
            state.camera = Object.assign({}, state.camera, { viewport: layout.viewport(state), perspective: pitch > 0, pitch,
                streetView: free, bearing: free ? viewHeading : undefined });
        }
        cameraSignature = signature; cameraRoute = route;
    }
    function moveCamera(now, speed) {
        movingView = false;
        if (!course || !on || !state.camera || state.panel !== 'none') { viewAt = undefined; return; }
        const elapsed = viewAt === undefined ? 0 : Math.min(120, Math.max(0, now - viewAt));
        viewAt = now;
        const heading = state.follow ? state.bearing : manualHeading;
        const targetHeading = state.orientation === 'north' ? 0 : Number.isFinite(heading) ? heading : viewHeading;
        const turn = angleDelta(viewHeading, targetHeading);
        const pitch = cameraPitch(state.orientation);
        viewHeading = (approach(viewHeading, viewHeading + turn, elapsed, 130, 0.3) + 360) % 360;
        viewPitch = approach(viewPitch, pitch, elapsed, 120, 0.3);
        movingView = Math.abs(angleDelta(viewHeading, targetHeading)) > 0.001 || viewPitch !== pitch;
        if (!state.follow || !state.mapLocation) return;
        const speedKnown = Number.isFinite(speed) && speed >= 0 && speed <= 350;
        if (speedKnown && (acceptedSpeed === undefined || Math.abs(speed - acceptedSpeed) >= 4 || (speed <= 1 && acceptedSpeed > 1)))
            acceptedSpeed = speed;
        if (acceptedSpeed === undefined) return;
        const targetReduction = drivingDetailLimit * Math.max(0, Math.min(1,
            (acceptedSpeed - detailStartSpeed) / (detailFullSpeed - detailStartSpeed)));
        state.drivingDetailReduction = approach(state.drivingDetailReduction, targetReduction, elapsed, 450, .015);
        movingView = movingView || state.drivingDetailReduction !== targetReduction;
        if (!autoScale || !speedKnown) return;
        const targetZoom = followingZoom(acceptedSpeed);
        state.camera.zoom = approach(state.camera.zoom, targetZoom, elapsed, 380, 0.015);
        movingView = movingView || state.camera.zoom !== targetZoom;
    }
    const validSaved = (s) => s && typeof s.name === 'string' && s.name.length <= 140 && s.address &&
        typeof s.address === 'object' && Buffer.byteLength(JSON.stringify(s.address)) <= 24000;
    function loaded(err, text) {
        // A selection made before the first read must still merge with the
        // existing favorites if the service closes before that read finishes.
        if (closed && !saveAgain) return;
        try {
            const saved = err ? {} : JSON.parse(text);
            if (Array.isArray(saved.recent)) state.recent = Array.from(new Set(state.recent.concat(saved.recent.filter((s) => typeof s === 'string' && s.length <= 140)))).slice(0, 12);
            if (Array.isArray(saved.favorites)) state.favorites = state.favorites.concat(saved.favorites.filter(validSaved)).slice(0, 12);
            destinationHistory = loadHistory(saved.destinationHistory, destinationHistory);
            if (!changedTheme && ['auto', 'day', 'night'].includes(saved.theme)) state.theme = saved.theme;
            if (cockpitMarkerStyles.some(style => style.id === saved.markerStyle)) state.markerStyle = saved.markerStyle;
            if (!changedOrientation && orientations.includes(saved.orientation)) {
                state.orientation = saved.orientation;
                if (!on) viewPitch = cameraPitch(state.orientation);
            }
            if (saved.preferences) Object.keys(state.preferences).forEach((key) => {
                if (Object.prototype.hasOwnProperty.call(savedPreferences, key)) return;
                const value = key.startsWith('poi-') ? poiVisible(key.slice(4), saved.preferences) : saved.preferences[key];
                if (validPreference(key, value)) {
                    state.preferences[key] = savedPreferences[key] = value;
                }
            });
            if (!closed) invalidate();
        } catch (_) {}
        loadedState = true;
        if (saveAgain) { saveAgain = false; save(); }
    }
    if (options.navigationFile) fs.stat(options.navigationFile, (err, info) => {
        if (!err && info.size <= 512 * 1024) fs.readFile(options.navigationFile, 'utf8', loaded);
        else loaded(err || new Error('NAVIGATION_FILE_SIZE'));
    });
    function save() {
        if (!options.navigationFile) return;
        if (saving || !loadedState) { saveAgain = true; return; }
        saving = true;
        const content = JSON.stringify({ recent: state.recent, favorites: state.favorites, destinationHistory,
            theme: state.theme, markerStyle: state.markerStyle, orientation: state.orientation, preferences: preferencesToSave() });
        function done(error) {
            saving = false;
            if (error && !closed) notify('No se han podido guardar los ajustes y destinos', 'error');
            if (saveAgain) { saveAgain = false; save(); }
            else if (finishClose) { finishClose(!error); finishClose = undefined; }
        }
        const temporary = options.navigationFile + '.tmp';
        function replace(attempt) {
            fs.rename(temporary, options.navigationFile, (error) => {
                // Windows can temporarily refuse replacing a file held open by a reader.
                if (error && ['EPERM', 'EBUSY'].includes(error.code) && attempt < 4) {
                    setTimeout(() => replace(attempt + 1), 25 * (attempt + 1));
                } else done(error);
            });
        }
        fs.writeFile(temporary, content, { mode: 0o600 }, (error) => {
            if (error) done(error); else replace(0);
        });
    }
    function preferencesToSave() {
        const preferences = Object.assign({}, savedPreferences);
        for (const type of poiCategories) {
            const key = 'poi-' + type;
            preferences[key] = state.preferences[key];
        }
        return preferences;
    }

    function setPreference(key, value) {
        if (!Object.prototype.hasOwnProperty.call(state.preferences, key)) return false;
        if (!validPreference(key, value)) return false;
        state.preferences[key] = savedPreferences[key] = value;
        save();
        return true;
    }
    function setToggle(id, value) {
        if (id.startsWith(layout.poiGroupAction)) {
            const group = poiGroups.find(group => id === layout.poiGroupAction + group.id);
            if (!group) return;
            const enabled = value === undefined ? poiGroupState(group, state.preferences) !== 'on' : value;
            for (const type of group.types) {
                const key = 'poi-' + type;
                state.preferences[key] = savedPreferences[key] = enabled;
            }
            save();
        } else {
            const key = id.slice(5);
            if (typeof state.preferences[key] === 'boolean')
                setPreference(key, value === undefined ? !state.preferences[key] : value);
        }
    }
    function send(action, extra) {
        if (pending || state.controls && state.controls.busy) { notify('Espera a que termine BMW'); return; }
        request = Math.max(request + 1, Date.now());
        const command = Object.assign({ action, request }, extra);
        if (['route', 'add-stop', 'recalculate', 'charge-replan'].includes(action)) {
            command.origin = state.location;
            command.energy = carSample || null;
        }
        if (action === 'add-stop' && state.addingStop === 'active') command.activeRoute = true;
        if (!options.navigationCommand || !options.navigationCommand(command)) { notify('Sin conexión con navegación BMW', 'warning'); return; }
        pending = request; state.pending = true; deadline = Date.now() + 4500;
        acceptedRequest = undefined;
        presentRequest = action === 'guidance-setting' ? 0 : request;
        if (action === 'guidance-setting') displayRequest = request;
        if (['search', 'chargers', 'parking'].includes(action)) {
            chargeRequest = action === 'chargers' ? request : undefined;
            state.controls = null;
            state.chargeSearch = chargeRequest && state.preferences.minPower ? { results: [], threshold: state.preferences.minPower } : undefined;
            pois.updateSearch();
        }
        if (['select', 'restore', 'route', 'start'].includes(action)) {
            usageRequest = { request, action, at: Date.now(), origin: state.location, addingStop: state.addingStop,
                destination: action === 'start' ? plannedDestination : state.controls && state.controls.selected };
        }
        return request;
    }
    function finishCommand(requestId, reason) {
        if (requestId !== pending && requestId !== presentRequest && requestId !== displayRequest) return;
        if (requestId === pending) { pending = 0; state.pending = false; }
        if (requestId === presentRequest) presentRequest = 0;
        if (displayRequest === requestId) displayRequest = undefined;
        if (voiceChange && voiceChange.request === requestId) clearVoiceChange();
        if (usageRequest && usageRequest.request === requestId) usageRequest = undefined;
        if (suggestionRequest === requestId) suggestionRequest = 0;
        notify(reason, 'warning');
        invalidate();
    }
    function recordDestination(c) {
        const use = usageRequest;
        if (!use || c.request !== use.request || c.busy) return;
        if (c.status === 'error') { usageRequest = undefined; return; }
        if (use.action === 'route' && c.status === 'preview') {
            plannedDestination = use.destination;
            usageRequest = undefined;
            return;
        }
        const navigated = use.action === 'start';
        if (navigated ? c.status !== 'guiding' : c.status !== 'detail') return;
        usageRequest = undefined;
        if (use.addingStop && !navigated) return;
        const next = remember(destinationHistory, navigated ? use.destination : c.selected, use.at, navigated, use.origin);
        if (next !== destinationHistory) { destinationHistory = next; save(); }
    }
    function openSearch(addingStop) {
        state.suggestions = addingStop ? suggest(destinationHistory, state.favorites, state.location, Date.now()) : [];
        show(state.suggestions.length ? 'suggestions' : 'search');
        state.searchKind = 'text'; state.keyboard = !state.suggestions.length;
        state.cursor = state.query.length; state.addingStop = addingStop;
    }
    function refreshQuickDestinations(now) {
        const origin = state.location, age = now - quickAt;
        if (quickHistory === destinationHistory && quickFavorites === state.favorites &&
            !!quickOrigin === !!origin && age >= 0 && age < 300000 &&
            (age < 30000 || !origin || distance(origin, quickOrigin) < 250)) return;
        state.quickDestinations = suggest(destinationHistory, state.favorites, origin, now);
        quickAt = now; quickOrigin = origin; quickHistory = destinationHistory; quickFavorites = state.favorites;
    }
    function search(query, action = 'search') {
        query = query.trim().slice(0, 140);
        const textSearch = action === 'search';
        if (textSearch && !query) return false;
        if (!send(action, textSearch ? { query } : undefined)) return false;
        show('search');
        state.searchKind = textSearch ? 'text' : action;
        if (textSearch) {
            state.query = query;
            state.cursor = query.length;
            state.recent = [query].concat(state.recent.filter((s) => s !== query)).slice(0, 12);
            save();
        }
        return true;
    }
    function guidanceSetting(setting) {
        const presentation = state.nav && state.nav.presentation;
        return presentation && presentation.options[setting];
    }
    function clearVoiceChange() {
        voiceChange = undefined;
        state.voiceGuidance = undefined;
    }
    function toggleGuidanceVoice() {
        const setting = 'voiceGuidanceEnabled', current = guidanceSetting(setting);
        if (!on || voiceChange || typeof current !== 'boolean' || pending || state.controls && state.controls.busy) return;
        const change = voiceChange = { enabled: !current };
        state.voiceGuidance = change.enabled;
        invalidate();
        if (options.renderNavigationChange) options.renderNavigationChange();
        setImmediate(() => {
            if (voiceChange !== change || closed) return;
            if (on) change.request = send('guidance-setting', { setting, enabled: change.enabled });
            if (!change.request) clearVoiceChange();
            invalidate();
        });
    }
    function setGuidanceSetting(setting, enabled) {
        if (setting !== 'voiceGuidanceEnabled' && !displayPanel.settings.some(s => s[0] === setting)) return { status: 'unavailable' };
        const current = guidanceSetting(setting);
        if (!on || closed || typeof enabled !== 'boolean' || typeof current !== 'boolean') return { status: 'unavailable' };
        if (pending || state.controls && state.controls.busy) return { status: 'busy' };
        if (enabled === current) return { status: 'unchanged', enabled };
        const submitted = send('guidance-setting', { setting, enabled });
        invalidate();
        return submitted ? { status: 'requested', enabled } : { status: 'unavailable' };
    }
    function activate(id, afterToast) {
        if (closed) return;
        if (!afterToast && options.deferPanelOpening &&
            (panelActions.has(id) || panelActionPrefixes.some(prefix => id.indexOf(prefix) === 0))) {
            const origin = state.panel, point = state.pointCard;
            if (options.deferPanelOpening(() => {
                if (on && state.panel === origin && state.pointCard === point) activate(id, true);
            })) return;
        }
        if (id === 'point-card') return;
        const previousPanel = state.panel;
        if (id === 'point-back' || id === 'point-close' || id === 'back' && state.pointCard) {
            const card = state.pointCard;
            if (!card) return;
            if (state.panel === 'map-place') {
                closeLocalPoint(); invalidate(); return;
            }
            releasePoint();
            const previous = card.previous;
            state.routeFocus = previous.routeFocus;
            syncCamera(true);
            state.camera = previous.camera;
            state.follow = previous.follow;
            state.focus = previous.focus;
            invalidate(); return;
        }
        if (id === 'place-website' && layout.isPlacePanel(state)) {
            scrollPlace(state.placeWebsiteOffset || 0);
            invalidate(); return;
        }
        if (id === 'place-photo' || id.indexOf('place-photo:') === 0) {
            if (id === 'place-photo') pictureIndex++;
            else { pictureIndex = Number(id.slice(12)); scrollPlace(0); }
            const picture = state.placeDetail && state.placeDetail.pictures[pictureIndex];
            if (picture) failedPictures.delete(picture);
            updatePicture(); invalidate(); return;
        }
        if (state.panel === 'none' && id.indexOf('local-poi:') === 0 && tiles.localPois) {
            const point = scene.markers(state, tiles.localPois()).find(marker => marker.action === id);
            if (!point) return;
            if (point.mapPoiId) { send('select-map-poi', { id: point.mapPoiId }); return; }
            show('map-place');
            state.pointCard = { point };
            state.focus = 'point-back';
            syncCamera(true); invalidate(); return;
        }
        if (state.panel === 'route' && id.indexOf('marker:itinerary:') === 0) {
            showPoint(id.slice(7)); syncCamera(true); invalidate(); return;
        }
        if (state.panel === 'map-place') closeLocalPoint();
        else if (state.pointCard) releasePoint();
        if (['fit', 'center', 'close', 'back'].includes(id)) zoomMotion = undefined;
        if (id === 'back' || id === 'close' || id === 'center') releaseDetail();
        if (id === 'audio') {
            toggleGuidanceVoice();
            return;
        }
        if ((id === 'assistant' || id === 'search-voice') && api.assistant) {
            if (state.panel !== 'none') activate('close');
            if (!api.assistant.toggleVoice() && api.assistant.state.status === 'error')
                notify(api.assistant.state.message, 'warning');
            return;
        }
        if (id === 'close' && state.panel.indexOf('assistant') === 0 && api.assistant) api.assistant.stop();
        if (id.indexOf('assistant:') === 0 && assistantPanel.action(api, id, show, invalidate)) { invalidate(); return; }
        if (id.indexOf('guidance-setting:') === 0) {
            const setting = id.slice('guidance-setting:'.length), current = guidanceSetting(setting);
            if (typeof current === 'boolean') setGuidanceSetting(setting, !current);
            return;
        }
        if (['back', 'close'].includes(id) && state.assistantEditor) { state.assistantEditor.draft = ''; state.assistantEditor = null; }
        const commandAction = ['chargers', 'parking', 'keyboard-done', 'route-panel', 'route', 'add-stop', 'recalculate', 'start', 'confirm-stop'].includes(id) ||
            id.indexOf('result:') === 0 || id.indexOf('favorite:') === 0 || id.indexOf('history:') === 0 ||
            id.indexOf('suggestion:') === 0 || id.indexOf('map-poi:') === 0;
        if (commandAction && (pending || state.controls && state.controls.busy)) {
            notify('Espera a que termine BMW'); invalidate(); return;
        }
        if (id === 'search') openSearch(false);
        else if (id === 'add-stop-search') openSearch(state.nav && state.nav.state === 'active' && !(state.controls && state.controls.plan) ? 'active' : true);
        else if (id === 'settings') show('settings');
        else if (id === 'recent') show('recent');
        else if (id === 'route-panel') { show('route'); state.routePage = 'summary'; send('itinerary'); }
        else if (id === 'chargers' || id === 'parking') search('', id);
        else if (id === 'close' || id === 'back' && state.panel === 'search' && state.keyboard) { presentRequest = 0; state.stack = []; state.panel = 'none'; state.keyboard = false; state.focus = -1; state.addingStop = false; }
        else if (id === 'back') {
            presentRequest = 0;
            if (state.panel === 'route' && state.routeFocus) { state.routeFocus = null; }
            else if (state.panel === 'route' && state.routePage !== 'summary') { state.routePage = 'summary'; state.offset = 0; }
            else if (state.stack.length) Object.assign(state, state.stack.pop());
            else { state.panel = 'none'; state.focus = -1; }
        }
        else if (id === 'query') {
            if (state.panel === 'suggestions') { show('search'); state.searchKind = 'text'; }
            state.keyboard = true; state.cursor = state.query.length;
        }
        else if (id.indexOf('suggestion:') === 0 && (state.panel === 'none' || state.panel === 'suggestions')) {
            const inline = state.panel === 'none';
            const suggestion = (inline ? state.quickDestinations : state.suggestions)[Number(id.slice(11))];
            if (inline) state.addingStop = false;
            if (suggestion) suggestionRequest = send('restore', { bookmark: { name: suggestion.name, address: suggestion.address } }) || 0;
        }
        else if (id.indexOf(layout.powerAction) === 0) setPreference('minPower', Number(id.slice(layout.powerAction.length)));
        else if (id === 'keyboard-done') search(state.query);
        else if (id === 'clear') { state.query = ''; state.cursor = 0; }
        else if (id === 'erase' && state.cursor > 0) {
            state.query = state.query.slice(0, state.cursor - 1) + state.query.slice(state.cursor); state.cursor--;
        }
        else if (id === 'cursor-left') state.cursor = Math.max(0, state.cursor - 1);
        else if (id === 'cursor-right') state.cursor = Math.min(state.query.length, state.cursor + 1);
        else if (id === 'numbers') state.keyboardNumbers = !state.keyboardNumbers;
        else if (id.indexOf('key:') === 0 && state.query.length < 140) {
            state.query = state.query.slice(0, state.cursor) + id.slice(4) + state.query.slice(state.cursor); state.cursor += id.slice(4).length;
        }
        else if (id.indexOf('history:') === 0) search(state.recent[Number(id.slice(8))] || '');
        else if (id === 'saved-recent' || id === 'saved-favorites') { state.savedTab = id === 'saved-recent' ? 'recent' : 'favorites'; state.offset = 0; }
        else if (id === 'save-destination') {
            const selected = state.controls && state.controls.selected;
            if (validSaved(selected)) {
                const encoded = JSON.stringify(selected.address), existing = state.favorites.findIndex((s) => JSON.stringify(s.address) === encoded);
                if (existing >= 0) state.favorites = state.favorites.filter((_, i) => i !== existing);
                else if (state.favorites.length < 12) state.favorites = state.favorites.concat({ name: selected.name, address: selected.address });
                else notify('Ya tienes 12 destinos guardados', 'warning');
                save();
            }
        }
        else if (id.indexOf('favorite:') === 0) {
            const bookmark = state.favorites[Number(id.slice(9))]; if (bookmark) send('restore', { bookmark });
        }
        else if (id.indexOf('result:') === 0) send('select', { id: id.slice(7) });
        else if (id.indexOf('map-poi:') === 0) send('select-map-poi', { id: id.slice(8) });
        else if (['route', 'add-stop', 'recalculate'].includes(id)) {
            show('route');
            // Carlinkit returns from route preview to its result list, not a stale destination detail.
            if (state.stack.length && state.stack[state.stack.length - 1].panel === 'detail') state.stack.pop();
            state.routePage = 'summary'; state.routeFocus = null; send(id, { preferences: state.preferences });
        } else if (id === 'start') send('start');
        else if (id === 'stop') show('stop');
        else if (id === 'confirm-stop') send('stop');
        else if (id.indexOf('itinerary:') === 0 && state.panel === 'route') {
            if (scene.itinerary(state).some(stop => stop.action === id)) {
                state.routeFocus = id;
                zoomMotion = undefined;
                syncCamera(true);
            }
        }
        else if (id.indexOf('route-page:') === 0) { state.routePage = id.slice(11); state.routeFocus = null; state.offset = 0; }
        else if (id === 'page-up') state.offset = Math.max(0, state.offset - layout.pageSize(state));
        else if (id === 'page-down') state.offset += layout.pageSize(state);
        else if (id === 'fit') { state.routeFocus = null; manualPanelCamera = false; scene.frame(state); }
        else if (id === 'center') {
            presentRequest = 0;
            state.panel = 'none'; state.stack = []; state.keyboard = false;
            recenterMap();
            autoScale = true;
        }
        else if (id === 'orientation') {
            changedOrientation = true;
            state.orientation = orientations[(orientations.indexOf(state.orientation) + 1) % orientations.length];
            if (!state.follow && Number.isFinite(state.bearing)) manualHeading = state.bearing;
            save();
        }
        else if (id === 'zoom-in' || id === 'zoom-out') {
            if (state.camera) {
                if (state.panel === 'none') autoScale = false;
                const from = state.camera.zoom;
                const target = Math.max(minimumZoom, Math.min(maximumZoom, (zoomMotion ? zoomMotion.target : from) + (id === 'zoom-in' ? 1 : -1)));
                zoomMotion = from !== target ? { from, target } : undefined;
            }
        } else if (id === 'theme') { changedTheme = true; state.theme = ['auto', 'day', 'night'][(['auto', 'day', 'night'].indexOf(state.theme) + 1) % 3]; save(); }
        else if (id === 'arrival-up') setPreference('arrival', Math.min(50, state.preferences.arrival + 5));
        else if (id === 'arrival-down') setPreference('arrival', Math.max(5, state.preferences.arrival - 5));
        else if (id.startsWith('pref:') || id.startsWith(layout.poiGroupAction)) setToggle(id);
        const keepFocus = id.indexOf('itinerary:') === 0 || id.indexOf('key:') === 0 || id.indexOf('pref:') === 0 || id.indexOf('result:') === 0 ||
            id.startsWith(layout.powerAction) || id.startsWith(layout.poiGroupAction) ||
            ['erase', 'clear', 'cursor-left', 'cursor-right', 'numbers', 'arrival-up', 'arrival-down', 'zoom-in', 'zoom-out', 'orientation', 'theme', 'save-destination'].includes(id);
        state.focus = keepFocus ? id : id === 'back' ? state.focus :
            ['search', 'add-stop-search'].includes(id) && state.panel === 'suggestions' ? 'query' : -1;
        if (previousPanel !== 'none' && state.panel === 'none' && (id === 'back' || id === 'close')) recenterMap();
        syncCamera();
        invalidate();
    }
    function updateChargePlan(nav, vehicle, now) {
        const readings = [vehicle.trip, vehicle.factory];
        const measured = readings.map(r => r && r.averageUnit === 'kWh/100 mi' ? r.average / 1.609344 :
            r && r.averageUnit === 'kWh/100 km' ? r.average : null).find(v => Number.isFinite(v) && v >= 8 && v <= 60);
        const fromRange = vehicle.batteryEnergy && vehicle.range >= 20 ? vehicle.batteryEnergy.availableWh / (10 * vehicle.range) : null;
        const average = measured || (Number.isFinite(fromRange) && fromRange >= 8 && fromRange <= 60 ? fromRange : null);
        carSample = vehicle.location && vehicle.batteryEnergy && Number.isFinite(average) ?
            Object.assign({ origin: vehicle.location, kwh100: average, temperature: vehicle.batteryTemperature }, vehicle.batteryEnergy) : null;
        const managed = nav.controls && nav.controls.managed;
        const key = managed && managed.key;
        if (replanKey !== key) { replanKey = key; replanSince = lastReplan = undefined; }
        if (!on || state.panel !== 'none' && (state.panel !== 'route' || state.routeFocus || nav.controls && nav.controls.plan) || pending || !carSample || !managed || !managed.charging ||
            !state.preferences.charging || !key || key !== nav.routeKey || nav.state !== 'active' || nav.controls.busy ||
            lastReplan !== undefined && now - lastReplan < 180000) { replanSince = undefined; return; }
        const station = (managed.stations || []).find(s => !(nav.segments || []).some(seg => seg.id === s.id && seg.completed));
        const first = station || (!(managed.stations || []).length ? managed.stop : null);
        const target = first && nav.destinations.find(d => d.position && distance(d.position, first) < 400);
        const final = nav.destinations.find(d => d.final);
        const hasCharger = first && (first.charging || station);
        function estimate(destination) {
            if (!destination || !Number.isFinite(destination.metres) || destination.metres < 1000) return null;
            return 100 * (carSample.availableWh - destination.metres * Math.max(average, 18) * 0.0112) / carSample.capacityWh;
        }
        // BMW may report a prediction for the final destination but not for a normal intermediate POI.
        // Match the native stop when available, otherwise use measured consumption and road distance.
        const bmw = nav.energy && (hasCharger ? nav.energy.stopSoc : nav.energy.destinationSoc);
        const predicted = Number.isFinite(bmw) && bmw > 0 ? bmw : estimate(target || (!hasCharger ? final : null));
        const direct = estimate(final);
        const improve = hasCharger && (Number.isFinite(direct) && direct >= state.preferences.arrival + 6 ||
            target && target.metres >= 15000 && Number.isFinite(predicted) && predicted >= managed.reserve + 24);
        const reason = Number.isFinite(predicted) && predicted < managed.reserve ? 'low' : improve ? 'high' : null;
        if (!reason) { replanSince = undefined; return; }
        if (reason !== replanReason || replanSince === undefined || now < replanSince) { replanSince = now; replanReason = reason; }
        const urgent = reason === 'low' && predicted < 2;
        if ((urgent || now - replanSince >= (reason === 'low' ? 35000 : 120000)) &&
            send('charge-replan', { routeKey: key, reason, stopId: station && station.id, nextMetres: target && target.metres, preferences: state.preferences })) {
            lastReplan = now; replanSince = undefined;
        }
    }
    function actionAt(x, y) {
        const button = state.buttons.find(item => !item.disabled && contains(item, x, y));
        if (button) return button.id;
        if (!tiles.status().ready && state.panel !== 'route') return;
        const overlays = drawnOverlays && drawnOverlays.panel === state.panel && drawnOverlays.keyboard === state.keyboard ?
            drawnOverlays.bounds : undefined;
        const point = scene.hits(state, tiles.localPois && tiles.localPois(), overlays).find(item => contains(item, x, y));
        return point && point.id;
    }
    function controller(event) {
        if (state.panel === 'none' || event.knob === 65535 || event.press === 15 && event.tilt === 15) return;
        const down = event.press === 1 || event.press === 2, direction = directions[event.tilt];
        if (knob !== undefined) {
            const delta = (event.knob - knob + 65535 + 32767) % 65535 - 32767;
            const deflected = direction && direction !== tilt;
            const move = deflected && direction === 'up' ? -1 : deflected && direction === 'down' ? 1 :
                !deflected && Math.abs(delta) <= 64 ? Math.sign(delta) : 0;
            const panelX = layout.panel(state).x;
            const buttons = state.buttons.filter((b) => !b.disabled && b.x >= panelX && b.id !== 'point-card');
            if (move && state.panel === 'settings') {
                const order = ['back', 'close'];
                layout.settingsItems.forEach(item => {
                    if (item.ids && (item.ids[0] !== 'assistant:settings' || api.assistant)) order.push.apply(order, item.ids);
                });
                const old = order.indexOf(state.focus);
                state.focus = order[old < 0 ? move > 0 ? 0 : order.length - 1 : (old + move + order.length) % order.length];
                const item = layout.settingsItems.find(item => item.ids && item.ids.includes(state.focus));
                if (!item) state.settingsOffset = 0;
                else {
                    const height = layout.settingsBounds(state).h, end = item.top + item.height;
                    if (item.top < state.settingsOffset) state.settingsOffset = item.top;
                    else if (end > state.settingsOffset + height)
                        state.settingsOffset = layout.settingsScroll(state, end - height);
                }
            } else if (move && layout.isPlacePanel(state) && (deflected || buttons.length && (
                move > 0 && state.focus === buttons[buttons.length - 1].id && state.placeOffset < state.placeScrollMax ||
                move < 0 && state.focus === buttons[0].id && state.placeOffset > 0
            ))) {
                scrollPlace((state.placeOffset || 0) + move * Math.round(layout.placeBody(state).h * .68));
                state.focus = -1;
            } else if (move && buttons.length) {
                const results = state.panel === 'search' && !state.keyboard && !state.pending && !(state.controls && state.controls.busy) ? layout.searchResults(state) : [];
                const first = buttons.findIndex((b) => b.id.indexOf('result:') === 0);
                const order = Array.from(new Set(buttons.filter((b) => b.id.indexOf('result:') !== 0).map((b) => b.id)));
                if (results.length) order.splice.apply(order, [first < 0 ? 0 : first, 0].concat(results.map((r) => 'result:' + r.id)));
                const old = order.indexOf(state.focus);
                state.focus = old < 0 && results.length ? 'result:' + results[Math.min(state.offset, results.length - 1)].id :
                    order[old < 0 ? move > 0 ? 0 : order.length - 1 : (old + move + order.length) % order.length];
                const index = results.findIndex((r) => 'result:' + r.id === state.focus), count = layout.pageSize(state);
                if (index >= 0) { if (index < state.offset) state.offset = index; else if (index >= state.offset + count) state.offset = index - count + 1; syncCamera(); }
            }
            if (!down && press && state.focus !== -1) activate(state.focus);
            if (deflected && direction === 'left') activate('back');
        }
        knob = event.knob;
        press = down; tilt = direction; invalidate();
    }
    const routeLayer = require('./navigation-route-layer').createRouteLayer();
    const mapLabels = require('./navigation-map-labels').createMapLabels();
    const api = {
        state, tiles, routeLayer, mapLabels, activate, controller, syncCamera, setGuidanceSetting,
        setMapOverlays(bounds) { drawnOverlays = { bounds, panel: state.panel, keyboard: state.keyboard }; },
        commandReceipt(receipt) {
            if (receipt.status === 'accepted') {
                if (receipt.request === pending && receipt.request !== acceptedRequest) {
                    acceptedRequest = receipt.request;
                    deadline = Date.now() + 115000;
                }
                return;
            }
            const messages = { busy: 'BMW está procesando otra operación', closed: 'La navegación BMW ha perdido su sesión',
                invalid: 'BMWLauncher no admite esta orden', obsolete: 'Esta orden de navegación ya ha caducado',
                cancelled: 'La operación BMW se canceló al cerrar su sesión' };
            finishCommand(receipt.request, messages[receipt.status]);
        },
        navigationDisconnected() {
            const id = pending || (state.controls && state.controls.busy && state.controls.request);
            if (id) finishCommand(id, 'Se perdió la conexión con navegación BMW');
            state.controls = state.mapPois = state.chargeSearch = state.placeDetail = undefined;
            chargeRequest = undefined;
            pois.clear();
            mapPoiAttempt = mapPoiOrigin = undefined;
        },
        drawerMotion, prunePictures,
        warmMap(vehicle, now) {
            if (!tiles.prefetch || !vehicle.location || closed) return;
            const at = Number.isFinite(vehicle.positionSampledAt) ? vehicle.positionSampledAt : now;
            const gpsCourse = course.update(Object.assign({ at }, vehicle.location), vehicle.speed);
            if (Number.isFinite(vehicle.heading)) state.bearing = vehicle.heading;
            else if (Number.isFinite(gpsCourse)) state.bearing = gpsCourse;
            const pitch = cameraPitch(state.orientation);
            tiles.prefetch(Object.assign({}, vehicle.location, { zoom: followingZoom(vehicle.speed),
                viewport: layout.viewport({ panel: 'none' }), pitch, perspective: pitch > 0, streetView: true,
                bearing: state.orientation === 'north' ? 0 : state.bearing || 0 }), now);
        },
        animating: (now = Date.now()) => !!zoomMotion || !!centerMotion || movingView || positionMotion.moving() || estimatedMotion ||
            drawerMotion.moving() || mapLabels.moving(now) || !!(tiles.animating && tiles.animating(now)),
        canRecenter: () => !!state.mapLocation && (!state.follow || !autoScale),
        mapWaitElapsed(now, status = tiles.status()) {
            if (!course || !on || closed || state.panel !== 'none' || status.ready || (state.camera && !status.loading)) {
                mapWaitSince = undefined;
                return undefined;
            }
            if (mapWaitSince === undefined || now < mapWaitSince) mapWaitSince = now;
            return now - mapWaitSince;
        },
        assistantSearch(query, chargers) {
            if (!on || closed) return { status: 'unavailable', message: 'Abre la vista BMW de BMWLauncher para buscar' };
            if (pending || state.controls && state.controls.busy) return { status: 'busy', message: 'Espera a que termine la operación de BMW' };
            if (!search(query, chargers ? 'chargers' : 'search')) return { status: 'unavailable', message: 'Sin conexión con la búsqueda de BMW Maps' };
            state.addingStop = false;
            syncCamera();
            invalidate();
            return { status: 'requested', message: 'Selecciona un resultado para ver y calcular su ruta' };
        },
        setRoutePreference(key, value) {
            if (closed || !setPreference(key, value)) return false;
            invalidate();
            return true;
        },
        setTheme(theme) { if (!closed && ['auto', 'day', 'night'].includes(theme)) { changedTheme = true; state.theme = theme; save(); invalidate(); } },
        trackInput(event) {
            if (event.knob === 65535 || event.press === 15 && event.tilt === 15) return;
            knob = event.knob; press = false; tilt = directions[event.tilt];
        },
        update(nav, vehicle, visible, now = Date.now()) {
            if (on && !visible) {
                releaseDetail();
                if (state.panel === 'map-place') closeLocalPoint();
                else releasePoint();
                clearPicture();
            }
            if (!visible || !nav.points.length && !nav.preview) routeLayer.clear();
            if (!visible) {
                drawnOverlays = undefined;
                mapLabels.clear(); zoomMotion = centerMotion = mapWaitSince = acceptedSpeed = undefined;
                drawerMotion.reset(); prunePictures(); positionMotion.reset(); deadReckoning.reset(); state.drivingDetailReduction = 0;
            }
            const visualAt = options.navigationClock ? options.navigationClock() : now;
            state.nav = nav; on = visible;
            state.location = vehicle.location;
            updateChargePlan(nav, vehicle, now);
            const estimate = course && on && deadReckoning.update(vehicle, now, visualAt);
            const lastEstimate = state.positionEstimated && state.mapLocation;
            state.positionEstimated = !!estimate;
            estimatedMotion = !!(estimate && estimate.moving);
            state.mapLocation = vehicle.location || (estimate ? estimate.point : undefined);
            if (course && on && Number.isFinite(vehicle.heading)) state.bearing = vehicle.heading;
            if (course && on && state.location) {
                const at = Number.isFinite(vehicle.positionSampledAt) ? vehicle.positionSampledAt : now;
                const gpsCourse = course.update(Object.assign({ at }, state.location), vehicle.speed);
                if (!Number.isFinite(vehicle.heading) && Number.isFinite(gpsCourse)) state.bearing = gpsCourse;
                const recoverFrom = lastEstimate && distance(lastEstimate, state.location) <= 200 ? lastEstimate : undefined;
                positionMotion.accept(state.location, at, now, vehicle.speed, true, visualAt, recoverFrom);
            }
            const c = nav.controls;
            if (c && (!pending || c.request >= pending)) {
                if (displayRequest !== undefined && c.request >= displayRequest && !c.busy) {
                    if (c.request === displayRequest && c.error) notify(displayPanel.settingError(c.error), 'warning');
                    if (voiceChange && voiceChange.request === displayRequest) clearVoiceChange();
                    displayRequest = undefined;
                }
                if (pending && c.request >= pending) pending = 0;
                if (c !== state.controls && (!state.controls || c.request !== state.controls.request || c.status !== state.controls.status)) {
                    if (presentRequest && c.request === presentRequest) {
                        if (c.status === 'error' && state.panel !== 'search') {
                            const noActiveTrip = c.error === 'BMW_ACTIVE_TRIP_UNAVAILABLE';
                            notify(noActiveTrip ? 'BMW no ha facilitado el itinerario activo para añadir la parada'
                                : 'BMW: ' + (c.error || 'No se ha podido completar la operación'), noActiveTrip ? 'warning' : 'error');
                        }
                        if (c.status === 'detail' && c.request !== suggestionRequest) show('detail');
                        if (c.status === 'preview') { show('route'); state.routePage = 'summary'; state.routeFocus = null; state.addingStop = false;
                            if (c.plan && savedPreferences.arrival === undefined) state.preferences.arrival = c.plan.arrival; }
                        if (c.status === 'guiding' || c.status === 'idle') {
                            const overview = c.status === 'guiding' && c.managed && state.panel === 'route';
                            if (!overview) state.panel = 'none';
                            state.stack = [];
                            if (c.status === 'guiding') {
                                zoomMotion = undefined; state.routeFocus = null;
                                state.follow = !overview;
                                if (!overview && state.camera) state.camera.zoom = followingZoom(vehicle.speed);
                            }
                        }
                    }
                }
                state.controls = c;
                recordDestination(c);
                if (suggestionRequest === c.request && !c.busy && ['detail', 'error'].includes(c.status)) {
                    suggestionRequest = 0;
                    if (on && c.status === 'detail' && c.request === presentRequest &&
                        (state.panel === 'suggestions' || state.panel === 'none')) {
                        const action = state.addingStop ? 'add-stop' : 'route';
                        show('route'); state.routePage = 'summary';
                        send(action, { preferences: state.preferences });
                    }
                }
            } else if (!c) state.controls = null;
            if (state.pointCard && state.panel !== 'map-place') {
                const card = state.pointCard;
                const currentRoute = c && c.plan && c.plan.key || nav.routeKey;
                const same = state.panel === 'route' && card.route === currentRoute &&
                    scene.itinerary(state).some(p => p.action === card.point.action &&
                        p.latitude === card.point.latitude && p.longitude === card.point.longitude);
                if (!same) releasePoint();
                else if (c && c.pointDetail && c.pointDetail.request === card.request) card.detail = c.pointDetail;
            }
            updatePlaces();
            updatePicture();
            if (on && !gesture && state.panel === 'none' && nav.state !== 'active') refreshQuickDestinations(now);
            if (pending && Date.now() > deadline) finishCommand(pending, acceptedRequest === pending ?
                'La orden se recibió, pero faltó el resultado de BMW' : 'BMWLauncher no confirmó la recepción de la orden');
            state.pending = !!pending;
            const gpsVisual = positionMotion.advance(visualAt);
            state.visualLocation = vehicle.location ? gpsVisual || vehicle.location : state.mapLocation;
            if (!state.mapLocation || !state.follow) centerMotion = undefined;
            if (state.mapLocation && (state.follow || !state.camera)) {
                const zoom = Math.max(minimumZoom, state.camera ? state.camera.zoom : followingZoom(vehicle.speed));
                let center = state.visualLocation;
                if (centerMotion) {
                    if (centerMotion.start === undefined) centerMotion.start = visualAt;
                    const t = Math.max(0, Math.min(1, (visualAt - centerMotion.start) / centerDuration));
                    if (t >= 1) centerMotion = undefined;
                    else {
                        const [fromX, fromY] = centerMotion.from, [toX, toY] = world(center, 0);
                        const dx = (toX - fromX + 384) % 256 - 128;
                        const eased = t * t * (3 - 2 * t);
                        center = geo(fromX + dx * eased, fromY + (toY - fromY) * eased, 0);
                    }
                }
                state.camera = Object.assign({}, center, { zoom, bearing: state.bearing });
            }
            if (!state.camera && nav.points.length) state.camera = fit(nav.points);
            moveCamera(visualAt, vehicle.speed);
            syncCamera();
            refreshMapPois(nav, now);
            let coverageZoom;
            if (zoomMotion && state.camera) {
                if (zoomMotion.start === undefined) zoomMotion.start = visualAt;
                const t = Math.max(0, Math.min(1, (visualAt - zoomMotion.start) / zoomDuration));
                const eased = t * t * (3 - 2 * t);
                state.camera.zoom = zoomMotion.from + (zoomMotion.target - zoomMotion.from) * eased;
                if (t === 1) zoomMotion = undefined;
                else coverageZoom = Math.min(zoomMotion.from, zoomMotion.target);
            }
            const showPois = state.panel === 'none' && poiCategories.some(type => state.preferences['poi-' + type]);
            tiles.update(state.camera, on, now, coverageZoom, showPois);
        },
        touch(phase, x, y) {
            if (contains(home, x, y) && !gesture) return false;
            if (phase === 'down') {
                if (!contains(map, x, y)) return false;
                const action = actionAt(x, y);
                const toggle = action && state.buttons.some(b => b.id === action && b.toggle);
                gesture = { x, y, action, toggle, camera: state.camera && Object.assign({}, state.camera), valid: true,
                    keyboard: state.keyboard && contains(layout.keyboardBounds(), x, y),
                    settings: state.panel === 'settings' && contains(layout.settingsBounds(state), x, y),
                    offset: state.settingsOffset,
                    placeScroll: layout.isPlacePanel(state) && contains(layout.placeBody(state), x, y),
                    placeOffset: state.placeOffset || 0,
                    list: state.panel !== 'none' && !state.keyboard && contains(layout.listBounds(state), x, y) };
            }
            if (!gesture) return false;
            const delta = Math.hypot(x - gesture.x, y - gesture.y);
            if (delta > 10) gesture.valid = false;
            const dy = y - gesture.y, dx = x - gesture.x;
            if (gesture.placeScroll && (gesture.scrolling || Math.abs(dy) > 12 && Math.abs(dy) >= Math.abs(dx))) {
                gesture.scrolling = true;
                if (phase === 'move' || phase === 'up') scrollPlace(gesture.placeOffset - dy);
                if (phase === 'up' || phase === 'cancel') gesture = null;
                invalidate();
                return true;
            }
            if (gesture.settings && (gesture.scrolling || Math.abs(dy) > 12 && Math.abs(dy) >= Math.abs(dx))) {
                gesture.scrolling = true;
                state.preferenceDrag = undefined;
                if (phase === 'move' || phase === 'up') state.settingsOffset = layout.settingsScroll(state, gesture.offset - dy);
                if (phase === 'up' || phase === 'cancel') gesture = null;
                invalidate();
                return true;
            }
            const swiping = gesture.toggle && Math.abs(dy) <= 22 && Math.abs(dx) > 10;
            if (phase === 'move' && gesture.toggle) {
                state.preferenceDrag = swiping ? { id: gesture.action, x } : undefined;
                invalidate();
            }
            if (phase === 'move' && !gesture.action && !gesture.keyboard && contains(layout.viewport(state), gesture.x, gesture.y) && tiles.status().ready && gesture.camera) {
                zoomMotion = centerMotion = undefined;
                const { zoom } = gesture.camera, projection = cameraProjection(gesture.camera);
                const origin = world(gesture.camera, zoom);
                const start = projection.toWorld([gesture.x, gesture.y]), current = projection.toWorld([x, y]);
                state.camera = Object.assign({}, gesture.camera, geo(origin[0] + start[0] - current[0], origin[1] + start[1] - current[1], zoom));
                state.follow = false;
                if (state.panel === 'none') manualHeading = gesture.camera.bearing;
                manualPanelCamera = state.panel !== 'none';
                invalidate();
            }
            if (phase === 'up' || phase === 'cancel') {
                state.preferenceDrag = undefined;
                if (phase === 'up' && swiping) {
                    state.focus = gesture.action;
                    setToggle(gesture.action, x > gesture.x);
                    invalidate();
                } else if (phase === 'up' && gesture.valid && gesture.action === actionAt(x, y) && gesture.action) activate(gesture.action);
                else if (phase === 'up' && gesture.list && Math.abs(y - gesture.y) > 40) activate(y < gesture.y ? 'page-down' : 'page-up');
                gesture = null;
            }
            return true;
        },
        reset(exiting) {
            clearVoiceChange();
            drawerMotion.reset(); prunePictures();
            releaseDetail(); releasePoint(); clearPicture(); pois.clear(); state.placeDetail = undefined;
            routeLayer.clear(); mapLabels.clear();
            zoomMotion = centerMotion = mapWaitSince = undefined;
            drawnOverlays = undefined;
            movingView = false; viewAt = acceptedSpeed = undefined; state.drivingDetailReduction = 0;
            positionMotion.reset(); manualPanelCamera = false;
            gesture = null; knob = undefined; press = false; tilt = undefined; state.assistantEditor = null;
            state.preferenceDrag = undefined;
            if (suggestionRequest && suggestionRequest === presentRequest) presentRequest = 0;
            if (state.panel === 'assistant-edit') state.panel = 'assistant-settings';
            if (exiting) {
                pending = presentRequest = suggestionRequest = 0;
                displayRequest = undefined;
                state.controls = null; state.chargeSearch = undefined; state.pending = false; chargeRequest = undefined;
                state.panel = 'none'; state.stack = [];
            }
            tiles.update(state.camera, false);
        },
        close() {
            if (!closed) {
                releaseDetail(); releasePoint(); clearPicture(); pois.clear(); closed = true; drawerMotion.reset(); prunePictures(); routeLayer.clear(); mapLabels.clear(); releaseIcons(); tiles.close();
                if (saving || saveAgain) closeWrite = new Promise(resolve => { finishClose = resolve; });
            }
            return closeWrite;
        }
    };
    return api;
}
module.exports = { createNavigationUI };
