'use strict';
const { fork } = require('child_process');
const path = require('path');
const { createCourse } = require('./cockpit-free-map');
const { createChime } = require('./road-alert-sound');
const rearmAfterMs = 15000;

function createRoadAlerts(options, changed) {
    const clock = options.now || Date.now, course = createCourse(), sound = options.chime || createChime(options.audio);
    let worker, seq = 0, waiting, alarm, candidate, since, lastFix, lastSent, lastRoute, lastMode;
    let retry = 0, audible, warned, lastSeenWarned, repeat = 0, overspeed = false, latestFix, confirmedAt, deferred;
    function clear() {
        if (alarm || candidate) sound.stop();
        if (alarm) changed();
        alarm = candidate = null; confirmedAt = deferred = undefined; overspeed = false;
    }
    function suspend() {
        clearTimeout(waiting); waiting = null;
        const old = worker; worker = null;
        if (old) old.kill();
        course.reset(); clear(); sound.stop();
        lastFix = lastSent = lastRoute = latestFix = undefined;
    }
    function fail(peer) {
        if (worker !== peer) return;
        suspend(); retry = clock() + 10000;
    }
    function start() {
        const peer = (options.start || (() => fork(path.join(__dirname, 'road-alert-worker.js'), [],
            { execArgv: [], stdio: ['ignore', 'ignore', 'ignore', 'ipc'] })))();
        worker = peer;
        peer.on('error', () => fail(peer)); peer.on('exit', () => fail(peer));
        peer.on('message', m => {
            if (worker !== peer || !waiting || !m || m.seq !== seq) return;
            clearTimeout(waiting); waiting = null;
            if (m.error) { fail(peer); return; }
            if (lastSent !== latestFix || clock() - lastSent > 4000) { clear(); return; }
            const next = m.alert;
            if (!next) { clear(); return; }
            if (next.id === warned) lastSeenWarned = lastSent;
            if (candidate !== next.id) { clear(); candidate = next.id; since = lastSent; }
            if (lastSent - since < 1500) return;
            confirmedAt = lastSent;
            alarm = next; changed();
        });
        return peer;
    }
    function update(mode, vehicle, fixAt, speedAt, nav, quiet, now) {
        // One gong per approach. A short GPS dropout or renderer cover should
        // not restart the same gong while the car is still near the camera.
        if (warned !== undefined && (now < lastSeenWarned || now - lastSeenWarned >= rearmAfterMs)) warned = undefined;
        if (mode !== lastMode) { suspend(); lastMode = mode; }
        if (!mode || !vehicle.location || !(vehicle.speed >= 5) || !Number.isFinite(fixAt) || now < fixAt || now - fixAt > 4000) {
            if (worker || lastFix !== undefined) suspend();
            return null;
        }
        if (alarm && now - confirmedAt > 4000) clear();
        latestFix = fixAt;
        if (lastFix !== undefined && (fixAt < lastFix || fixAt - lastFix > 4000)) { suspend(); latestFix = fixAt; }
        const route = mode === 'bmw' && nav && nav.state === 'active' && nav.points.length ? nav.points : null;
        if (lastRoute !== undefined && lastRoute !== route) { suspend(); latestFix = fixAt; }
        if (lastFix !== fixAt || !waiting && lastSent !== fixAt) {
            const heading = course.update(Object.assign({ at: fixAt }, vehicle.location), vehicle.speed);
            lastFix = fixAt;
            if (Number.isFinite(heading) && vehicle.speed >= 5 && !waiting && now >= retry && lastSent !== fixAt) {
                try {
                    const peer = worker || start(), msg = { seq: ++seq, heading, position: vehicle.location };
                    if (route !== lastRoute) msg.route = route ? { encoded: nav.route.encoded,
                        destination: route[route.length - 1] } : null;
                    lastSent = fixAt; lastRoute = route;
                    waiting = setTimeout(() => fail(peer), 3000);
                    peer.send(msg, error => { if (error) fail(peer); });
                } catch (_) { suspend(); retry = now + 10000; }
            }
        }
        if (!alarm) return null;
        const freshSpeed = Number.isFinite(speedAt) && now >= speedAt && now - speedAt <= 3000;
        const speeding = freshSpeed && Number.isFinite(alarm.limit) && alarm.limit > 0 && vehicle.speed > alarm.limit;
        if (quiet && audible || overspeed && !speeding) sound.stop();
        audible = !quiet;
        if (speeding && !overspeed) repeat = 0;
        overspeed = speeding;
        if (quiet && warned !== alarm.id && now - since < 5500 && deferred === undefined)
            deferred = now + 12000;
        const recent = now - since < 5500 || (deferred !== undefined && now < deferred);
        if (!quiet && (speeding ? now >= repeat : warned !== alarm.id && recent)) {
            if (sound.play(speeding)) {
                warned = alarm.id; lastSeenWarned = confirmedAt; repeat = now + 1000; deferred = undefined;
            }
        }
        return Object.assign({ speeding, speed: freshSpeed ? Math.round(vehicle.speed) : null }, alarm);
    }
    return { update, suspend };
}
module.exports = { createRoadAlerts };
