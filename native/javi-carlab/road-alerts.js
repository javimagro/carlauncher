'use strict';
const { fork } = require('child_process');
const path = require('path');
const { createCourse } = require('./cockpit-free-map');
const { createChime } = require('./road-alert-sound');
const rearmAfterMs = 15000;

function createRoadAlerts(options, changed) {
    const clock = options.now || Date.now, course = createCourse(), sound = options.chime || createChime(options.audio);
    let worker, seq = 0, waiting, alarm, candidate, since, lastFix, lastSent, lastRoute;
    let retry = 0, quiet = false, warned, lastSeenWarned, repeat = 0, overspeed = false, latestFix, confirmedAt, deferred;
    let cue, cueErrors = 0, lastSoundError = -Infinity;
    function stopSound() {
        cue = null;
        sound.stop();
    }
    function deferCue(now, interrupted) {
        if (alarm && warned !== alarm.id && deferred === undefined && (interrupted || now - since < 5500))
            deferred = now + 12000;
    }
    function setQuiet(value, now) {
        if (quiet === value) return;
        quiet = value;
        if (quiet && cue) {
            deferCue(now, true);
            stopSound();
        }
    }
    function clear() {
        if (alarm || candidate) stopSound();
        if (alarm) changed();
        alarm = candidate = null; confirmedAt = deferred = undefined; overspeed = false; cueErrors = repeat = 0;
    }
    function suspend(keepApproach) {
        clearTimeout(waiting); waiting = null;
        const old = worker; worker = null;
        if (old) old.kill();
        course.reset();
        if (keepApproach && candidate) {
            // Retain the original deadline, but require a new detection to
            // show the alert or play it after the native overlay closes.
            deferCue(clock(), !!cue);
            stopSound();
            if (alarm) changed();
            alarm = null;
            confirmedAt = undefined;
            overspeed = false;
        } else clear();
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
    function update(mode, vehicle, fixAt, speedAt, nav, muted, now) {
        setQuiet(muted, now);
        // One gong per approach. A short GPS dropout or renderer cover should
        // not restart the same gong while the car is still near the camera.
        if (warned !== undefined && (now < lastSeenWarned || now - lastSeenWarned >= rearmAfterMs)) warned = undefined;
        if (mode !== 'bmw' || !vehicle.location || !(vehicle.speed >= 5) || !Number.isFinite(fixAt) || now < fixAt || now - fixAt > 4000) {
            if (worker || lastFix !== undefined) suspend();
            return null;
        }
        if (alarm && now - confirmedAt > 4000) clear();
        latestFix = fixAt;
        if (lastFix !== undefined && (fixAt < lastFix || fixAt - lastFix > 4000)) { suspend(); latestFix = fixAt; }
        const route = nav && nav.state === 'active' && nav.points.length ? nav.points : null;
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
        if (overspeed && !speeding) stopSound();
        if (speeding && !overspeed) repeat = 0;
        overspeed = speeding;
        if (quiet) deferCue(now, false);
        const recent = deferred === undefined ? now - since < 5500 : now < deferred;
        // The last confirmed radar can stay visible while the detector checks a new fix.
        if (confirmedAt === fixAt && !quiet && !cue && cueErrors < 2 && now >= repeat &&
            (speeding || warned !== alarm.id && recent)) {
            const attempt = cue = { id: alarm.id };
            const started = sound.play(speeding, outcome => {
                if (cue !== attempt) return;
                cue = null;
                if (outcome === 'delivered') {
                    warned = attempt.id; lastSeenWarned = confirmedAt; repeat = now + 1000; deferred = undefined;
                    cueErrors = 0;
                } else {
                    cueErrors++; repeat = clock() + 1000;
                    if (cueErrors === 1 && deferred === undefined) deferred = now + 12000;
                    if (options.soundError && clock() - lastSoundError >= 15000) {
                        lastSoundError = clock();
                        options.soundError(outcome);
                    }
                }
            });
            if (!started) cue = null;
        }
        return Object.assign({ speeding, speed: freshSpeed ? Math.round(vehicle.speed) : null }, alarm);
    }
    return { update, setQuiet, suspend };
}
module.exports = { createRoadAlerts };
