'use strict';

const { Recorder, play } = require('./vendor/kit_record.js');
const { Canvas } = require('./vendor/kit_canvas.js');
const { loadArtwork, parseWeather, weatherUrl } = require('./drivehub-data.js');
const { drawCockpitBackground, drawCockpitGround, drawCockpit, composition, mapArea, mapViewportWidth, telemetry, bands } = require('./cockpit-view.js');
const { createMapPreview } = require('./cockpit-map-preview.js');
const { createMapLoader } = require('./cockpit-map-loader.js');
const { createWeather, weatherPlace } = require('./weather-location.js');

const mapFps = 6;
const mapInterval = 1000 / mapFps;
const since = start => { const t = process.hrtime(start); return t[0] * 1000 + t[1] / 1e6; };
const layerStatus = {
    shown: 'Widget visible',
    waiting: 'Widget en espera',
    suspended: 'Otra capa ocupa el cuadro',
    stalled: 'Esperando imagen',
    hidden: 'Widget oculto',
    error: 'Cluster renderer rechazó la capa'
};

function createCockpit(Client, get, log = console, { mapPreview = false, bmwMap = false, onParked, trace } = {}) {
    const { x, y, w: width, h: height } = telemetry;
    const bounds = mapPreview || bmwMap ? composition : telemetry;
    const telemetryX = x - bounds.x, telemetryY = y - bounds.y;
    const mapSource = bmwMap === true ? createMapLoader() : bmwMap || undefined;
    // Both sides of the join must start fully opaque. Fade only where
    // the map already has the matching telemetry ground underneath.
    const preview = mapPreview || bmwMap ? createMapPreview(mapViewportWidth, composition.h, telemetryX, mapArea.h, mapSource) : null;
    const overlapWidth = preview ? mapViewportWidth - telemetryX : 0;
    const overlap = preview ? new Canvas(overlapWidth, height) : null;
    const mapOverlap = preview ? new Canvas(overlapWidth, height) : null;
    const overlapBackground = preview ? new Canvas(overlapWidth, height) : null;
    const ground = preview ? new Canvas(width, height) : null;
    const right = preview ? new Canvas(width - overlapWidth, height) : null;
    let renderer;
    let layer;
    let frameKeys;
    let fullFrameRequired = false;
    let supported = false;
    let status;
    let visible = false;
    let parked = false;
    let targetState;
    let wasShown = false;
    let focusRequested = false;
    let focusRenewed = false;
    let connectingSince;
    let ownWeather, weatherTime;
    const art = loadArtwork('cockpit-weather.rgba.gz', () => {
        if (frameKeys && frameKeys[0]) frameKeys[0] = null;
    });
    const cv = new Recorder(width, height);
    const surface = new Canvas(width, height);
    const readingsLayer = preview ? new Canvas(width, height) : null;
    const background = new Canvas(width, height);
    let backgroundPixels;
    let connection = 0, lastFocus, lastUpload, metricsAt = 0, produced = 0, sent = 0, bytes = 0, gpsAgeMs;
    const intervals = [], costs = [];
    function report(event, detail) {
        if (trace) trace(Object.assign({ event, connection, layer, pid: process.pid }, detail));
    }
    function upload(rectangles, pixels, started) {
        const ok = renderer.pixels(layer, rectangles, pixels) !== false;
        if (trace) {
            produced++;
            if (ok) { sent++; bytes += pixels.length; }
            costs.push(since(started));
            if (lastUpload) intervals.push(since(lastUpload));
            lastUpload = process.hrtime();
            const now = Date.now();
            if (now - metricsAt >= 10000) {
                function stats(list) {
                    list.sort((a, b) => a - b);
                    return [.5, .95, 1].map(q => list.length ? Math.round(list[Math.ceil(q * list.length) - 1] * 10) / 10 : null);
                }
                report('frames', { produced, sent, bytes, drawMs: stats(costs), intervalMs: stats(intervals), gpsAgeMs,
                    mapRevision: mapSource && mapSource.revision(), layerState: status, targetState, accepted: ok });
                produced = sent = bytes = costs.length = intervals.length = 0;
                metricsAt = now;
            } else {
                if (costs.length > 120) costs.shift();
                if (intervals.length > 120) intervals.shift();
            }
        }
        return ok;
    }

    function open(now) {
        const client = new Client('javi_bmwlauncher');
        renderer = client;
        connectingSince = now;
        client.on('ready', () => {
            if (renderer !== client) return;
            focusRequested = false;
            connection++;
            report('ready', { backend: client.backend, widgetFocus: !!client.widgetFocusLease });
            supported = client.backend === 'id8' && typeof client.targets === 'string' &&
                client.targets.split(',').includes('widget:2240x896');
            if (!supported) {
                status = 'Widget incompatible con esta versión';
                return;
            }
            status = layerStatus.waiting;
            parked = false;
            targetState = undefined;
            wasShown = false;
            // A reference identifies a logical layer, not a remote texture.
            // On reconnect the official client replays its own cache, but also
            // submit a complete current frame before any new partial updates.
            fullFrameRequired = true;
            frameKeys = undefined;
            if (layer) return;
            layer = client.image({ target: 'widget', klass: 'overlay', contend: false,
                x: bounds.x, y: bounds.y, w: bounds.w, h: bounds.h, iw: bounds.w, ih: bounds.h, fps: mapSource ? mapFps : 2, sampling: 'bilinear' });
        });
        client.on('layer', (ref, state) => {
            if (renderer !== client || ref !== layer) return;
            if (status !== layerStatus[state]) report('layer', { state });
            status = layerStatus[state] || status;
            visible = state === 'shown';
            if (visible) {
                parked = false;
                wasShown = true;
            } else if (state === 'hidden' || state === 'suspended') {
                parked = true;
                stopAnimation();
                if (preview) preview.suspend();
            }
        });
        client.on('target', (target, state) => {
            if (renderer !== client || target !== 'widget') return;
            if (targetState !== state) report('target', { state });
            targetState = state;
            if (state === 'shown') {
                parked = false;
                wasShown = true;
            }
            if (state === 'parked' || state === 'unavailable') {
                const lostShownWidget = wasShown && state === 'parked';
                wasShown = false;
                parked = true;
                visible = false;
                stopAnimation();
                if (preview) preview.suspend();
                status = state === 'parked' ? 'Selecciona Cluster renderer en el cuadro' : 'El cuadro no admite el widget';
                if (lostShownWidget) {
                    // This renderer expires focus once a shown widget is parked.
                    focusRequested = false;
                    if (onParked) onParked();
                }
            }
        });
        client.on('refused', (op, ref, reason) => {
            if (renderer !== client || ref !== layer) return;
            report('refused', { operation: op });
            if (op === 'renew_widget_focus') {
                // A reply from the previous request can arrive just after parking.
                if (focusRenewed) focusRequested = false;
                return;
            }
            log.warn('BMWLauncher: cluster-render: ' + op + ' · ' + reason);
            if (op === 'focus_widget' || op === 'cancel_widget_focus') { focusRequested = false; return; }
            visible = false;
            parked = true;
            stopAnimation();
            if (preview) preview.suspend();
            status = layerStatus.error;
        });
        client.on('disconnected', () => {
            if (renderer !== client) return;
            focusRequested = false;
            report('disconnected');
            status = undefined;
            visible = false;
            frameKeys = undefined;
            stopAnimation();
            if (preview) preview.suspend();
            connectingSince = Date.now();
        });
        client.on('error', (error) => {
            log.warn('BMWLauncher: cluster-render: ' + (error && error.code || 'protocolo'));
        });
        client.connect();
    }

    function paint(readings, currentWeather, zoom) {
        const keys = [JSON.stringify(currentWeather),
            JSON.stringify([readings.batteryTemperature, readings.preconditioning === true]),
            JSON.stringify([readings.power, readings.trip.average, readings.trip.averageUnit])];
        if (preview) keys.push(zoom);
        if (frameKeys && keys.every((key, i) => key === frameKeys[i])) return;

        const started = trace && process.hrtime();
        const mapChanged = preview && (!frameKeys || zoom !== frameKeys[bands.length]);
        const mapImage = mapChanged ? preview.render(zoom) : null;
        const dirty = frameKeys ? bands.filter((_, i) => keys[i] !== frameKeys[i]) : bands;
        const rects = [], pixels = [];
        if (dirty.length || mapImage) {
            if (!backgroundPixels) {
                drawCockpitBackground(background);
                if (ground) {
                    drawCockpitGround(ground);
                    overlapBackground.copyRows(background, 0, 0);
                    // Compose the same tint over the ground on both sides
                    // of the map edge, including the whole power panel.
                    surface.copyRows(background, 0, 0);
                    background.copyRows(ground, 0, 0);
                    background.blit(surface, 0, 0);
                }
            }
            if (mapImage) {
                overlap.copyRows(ground, 0, 0);
                mapOverlap.clear();
                mapOverlap.copyRows(mapImage, -telemetryX, -telemetryY);
                overlap.blit(mapOverlap, 0, 0);
                overlap.blit(overlapBackground, 0, 0);
                surface.d.set(background.d);
                surface.copyRows(overlap, 0, 0);
                backgroundPixels = surface.d.slice();
            } else {
                backgroundPixels = backgroundPixels || background.d;
                surface.d.set(backgroundPixels);
            }
            if (!readingsLayer || dirty.length) {
                cv.reset();
                drawCockpit(cv, readings, currentWeather, art);
                if (readingsLayer) readingsLayer.clear();
                play(cv.words(), readingsLayer || surface);
            }
            if (readingsLayer) surface.blit(readingsLayer, 0, 0);
            let readingSurface = surface, readingsX = telemetryX;
            if (mapImage) {
                mapImage.copyRows(surface, telemetryX, telemetryY);
                if (fullFrameRequired) {
                    const complete = new Canvas(bounds.w, bounds.h);
                    complete.copyRows(mapImage, 0, 0);
                    complete.copyRows(surface, telemetryX, telemetryY);
                    if (upload(null, Buffer.from(complete.d.buffer), started)) {
                        frameKeys = keys;
                        fullFrameRequired = false;
                    }
                    return;
                }
                rects.push({ x: 0, y: 0, w: mapImage.w, h: mapImage.h });
                pixels.push(Buffer.from(mapImage.d.buffer, mapImage.d.byteOffset, mapImage.d.byteLength));
                if (dirty.length) right.copyRows(surface, -overlapWidth, 0);
                readingSurface = right;
                readingsX += overlapWidth;
            }
            const rgba = Buffer.from(readingSurface.d.buffer, readingSurface.d.byteOffset, readingSurface.d.byteLength);
            if (!preview && dirty.length === bands.length) {
                if (upload(null, rgba, started)) { frameKeys = keys; fullFrameRequired = false; }
                return;
            }
            dirty.forEach(([y, h]) => {
                rects.push({ x: readingsX, y: telemetryY + y, w: readingSurface.w, h });
                pixels.push(rgba.slice(y * readingSurface.w * 4, (y + h) * readingSurface.w * 4));
            });
        }
        if (upload(rects, pixels.length > 1 ? Buffer.concat(pixels) : pixels[0], started)) frameKeys = keys;
    }

    let animation;
    function stopAnimation() {
        clearTimeout(animation);
        animation = undefined;
    }

    function animateMap(readings, weather, at) {
        const started = process.hrtime();
        function step() {
            animation = undefined;
            if (!visible || parked || !renderer || !renderer.ready) return;
            const elapsed = since(started);
            paint(readings, weather, preview.advance(at + elapsed));
            // Do not generate full buffers faster than the target consumes them.
            if (preview.animating()) animation = setTimeout(step, Math.max(1, mapInterval - (since(started) - elapsed)));
        }
        animation = setTimeout(step, mapInterval);
    }

    return {
        visible: () => visible,
        status(now) {
            if (visible && mapSource) {
                const mapStatus = preview.status();
                if (mapStatus === 'no-position') return 'Widget visible · Sin posición GPS';
                if (mapStatus === 'last-position') return 'Widget visible · Última posición GPS';
                if (mapStatus === 'unavailable') return 'Widget visible · Sin carreteras BMW para esta vista';
            }
            if (status) return status;
            return now - connectingSince >= 5000 ? 'Cluster renderer no responde' : 'Conectando al cuadro…';
        },
        requestFocus() {
            if (!renderer || !renderer.ready) return 'waiting';
            if (!supported || !renderer.widgetFocusLease || visible || targetState === 'shown') return 'skipped';
            if (targetState !== 'parked' || !layer || !frameKeys) return 'waiting';
            focusRenewed = false;
            focusRequested = renderer.focusWidget(layer);
            if (trace) { lastFocus = process.hrtime(); report('focus', { sent: focusRequested }); }
            return focusRequested ? 'sent' : 'skipped';
        },
        renewFocus() {
            if (!focusRequested) return false;
            focusRenewed = renderer.renewWidgetFocus(layer);
            if (trace) {
                const gap = lastFocus && since(lastFocus);
                lastFocus = process.hrtime();
                if (!focusRenewed || gap >= 900) report('renew', { sent: focusRenewed, gapMs: Math.round(gap || 0) });
            }
            return focusRenewed;
        },
        cancelFocus() {
            if (focusRequested) renderer.cancelWidgetFocus(layer);
            focusRequested = false;
        },
        update(readings, now, sharedWeather, markerStyle, night) {
            if (!renderer) open(now);
            if (!renderer.ready || !supported || !layer) return;
            if (parked && frameKeys) {
                if (ownWeather) ownWeather.suspend();
                return;
            }
            // The rendered session owns one GPS forecast for both displays. Standalone
            // consumers can still own a provider, with the same movement/expiry policy.
            if (arguments.length < 3) {
                weatherTime = now;
                if (!ownWeather) ownWeather = createWeather({ get, url: weatherUrl, parse: parseWeather, now: () => weatherTime }, () => {});
                ownWeather.update(readings.location, now, true);
                sharedWeather = ownWeather.snapshot(now);
            }
            const currentWeather = sharedWeather ? { icon: sharedWeather.cockpitIcon,
                name: weatherPlace(sharedWeather), temp: sharedWeather.temp, probability: sharedWeather.probability } : undefined;
            if (trace) gpsAgeMs = Number.isFinite(readings.positionSampledAt) ? now - readings.positionSampledAt : null;
            const zoom = preview && preview.update(readings.speed, now, readings.location,
                !!(visible && mapSource), markerStyle, night, readings.positionSampledAt);
            stopAnimation();
            paint(readings, currentWeather, zoom);
            if (visible && preview && preview.animating()) animateMap(readings, currentWeather, now);
        },
        close() {
            art.close();
            stopAnimation();
            if (preview) preview.close();
            if (ownWeather) { ownWeather.close(); ownWeather = undefined; }
            if (!renderer) return;
            renderer.close();
            renderer = undefined;
            layer = undefined;
            frameKeys = undefined;
            fullFrameRequired = false;
            status = undefined;
            visible = false;
            parked = false;
            targetState = undefined;
            focusRequested = false;
            connectingSince = undefined;
            backgroundPixels = undefined;
        }
    };
}

module.exports = { createCockpit };
