'use strict';

const { viewport, contains } = require('./drivehub-state');
const { mapInputPoint } = require('./aa-frame');
const { layout, menuActions, showsConnectionWait, showsRecovery } = require('./aa-view');

function touchPoint(frame, box, x, y, clamp) {
    const point = frame && frame.geometry && mapInputPoint(box, x, y, clamp, frame.geometry);
    // The MAIN touch relay uses the content origin horizontally. The native
    // vertical calibration still expects a position on the decoded frame.
    return point && { x: point.contentX, y: point.y };
}

// Only assigns UI regions. The adapter owns transport, capture and BMW focus.
function createAAUI(adapter, changed, action, initial, onList = () => {}, deferPanelOpening = () => false) {
    const state = { source: initial || (adapter ? 'aa' : 'bmw'), menu: false, menuIndex: 0 };
    let visible = false, active = false, closed = false, inputFocused = false, gesture, lastPoint, unwatch;
    let listOpen = false;
    let waitSince, content = layout.content;
    let menuKnob, menuPressed = false, ignoreMenuPress = false, closing;
    changed = changed || (() => {});
    action = action || (() => {});
    function status() { return adapter && adapter.status() || { state: 'unavailable', inputReady: false }; }
    function frame() { return active && adapter.frame(); }
    function showingConnectionWait() { return visible && state.source === 'aa' && !state.menu && showsConnectionWait(status(), frame()); }
    function connectionElapsed(now) {
        if (!showingConnectionWait()) { waitSince = undefined; return undefined; }
        if (waitSince === undefined || now < waitSince) waitSince = now;
        return now - waitSince;
    }
    function available() { const s = status(); return visible && active && s.state === 'playing' && !!s.inputReady; }
    function synchronizeTouch() {
        const next = available() && !state.menu;
        if (inputFocused !== next) {
            inputFocused = next;
            if (adapter.setInputFocus) adapter.setInputFocus(next);
        }
        const list = next && status().listOpen === true;
        if (listOpen !== list) { listOpen = list; onList(list); }
    }
    function cancel() {
        if (gesture && gesture.type === 'content' && lastPoint) adapter.touch('cancel', lastPoint);
        gesture = lastPoint = undefined;
    }
    function checkGesture() {
        if (gesture && gesture.type === 'content' && (!available() || gesture.frame !== adapter.frame())) cancel();
    }
    function refresh() {
        if (closed) return;
        if (!showingConnectionWait()) waitSince = undefined;
        checkGesture();
        synchronizeTouch(); changed();
    }
    if (adapter && adapter.changed) unwatch = adapter.changed(refresh);
    function setActive(next, keepPicture) {
        if (next === active) return;
        waitSince = undefined;
        cancel(); content = layout.content; active = next; synchronizeTouch(); adapter.setVisible(next, keepPicture); changed();
    }
    function update(onScreen, diagnostics, keepCapture) {
        if (closed) return;
        visible = !!onScreen;
        if (!visible) {
            waitSince = undefined;
            cancel();
            if (state.menu) showMenu(false);
        }
        if (adapter) {
            const useAA = !diagnostics && state.source === 'aa';
            setActive(useAA && (visible || (keepCapture === true && active)), !visible && useAA);
        }
        // IPC readiness can change independently of playback state.
        checkGesture();
        synchronizeTouch();
    }
    function select(source) {
        if (source !== 'aa' && source !== 'bmw' && source !== 'diagnostics') return false;
        if (source !== state.source) {
            cancel(); state.source = source;
            if (adapter) setActive(visible && source === 'aa');
            changed();
        }
        if (state.menu) showMenu(false);
        return true;
    }
    function showMenu(open) {
        waitSince = undefined;
        cancel(); state.menu = open; menuKnob = undefined; menuPressed = ignoreMenuPress = false;
        if (open) state.menuIndex = menuActions.indexOf(state.source);
        synchronizeTouch(); changed();
    }
    function perform(chosen) {
        if (chosen === 'settings' && !state.menu) {
            const open = () => { if (!closed && visible && !state.menu) showMenu(true); };
            if (!deferPanelOpening(open)) open();
        } else if (chosen === 'settings' || chosen === 'close') showMenu(false);
        else if (select(chosen)) action(chosen);
    }
    function actionAt(x, y) {
        if (contains(layout.settings, x, y)) return 'settings';
        if (state.menu) return menuActions.find(id => contains(layout[id], x, y));
    }
    function touch(phase, x, y) {
        if (closed || !visible) return false;
        const action = actionAt(x, y);
        if (phase === 'down') {
            cancel();
            if (action) { gesture = { type: 'button', action, valid: true }; return true; }
            if (state.menu) {
                if (!contains(layout.menu, x, y)) showMenu(false);
                gesture = { type: 'ignored' }; return true;
            }
            if (contains(viewport, x, y)) return false;
            if (!active || !contains(layout.content, x, y)) return false;
            const frame = adapter.frame();
            const point = touchPoint(frame, content, x, y, false);
            if (!point || !available()) { gesture = { type: 'ignored' }; return true; }
            synchronizeTouch();
            lastPoint = point; gesture = { type: 'content', frame }; adapter.touch('down', point); return true;
        }
        if (!gesture) return false;
        if (gesture.type === 'content') {
            if (!available() || gesture.frame !== adapter.frame()) { cancel(); return true; }
            lastPoint = touchPoint(gesture.frame, content, x, y, true) || lastPoint;
            if (phase === 'move' || phase === 'up' || phase === 'cancel') adapter.touch(phase, lastPoint);
        } else if (gesture.type === 'button') {
            if (gesture.action !== action) gesture.valid = false;
            if (phase === 'up' && gesture.valid) {
                const chosen = gesture.action; gesture = undefined;
                perform(chosen);
            }
        }
        if (phase === 'up' || phase === 'cancel') gesture = lastPoint = undefined;
        return true;
    }
    return {
        state, status, update, touch, select,
        setContentRect(box) {
            if (content.x === box.x && content.y === box.y && content.w === box.w && content.h === box.h) return;
            if (gesture && gesture.type === 'content') cancel();
            content = box;
        },
        dismiss() { if (state.menu) showMenu(false); },
        frame, connectionElapsed, synchronizeTouch,
        recoveryAnimationActive: () => visible && active && !state.menu && showsRecovery(status()),
        ready(info) { if (adapter) adapter.ready(info); },
        trackInput(event) {
            if (!state.menu || !Number.isInteger(event.knob) || event.knob < 0 || event.knob >= 65535 ||
                event.press === 15 && event.tilt === 15) return;
            menuKnob = event.knob;
            menuPressed = false;
            ignoreMenuPress = event.press === 1 || event.press === 2;
        },
        controller(event) {
            if (closed || state.source === 'aa') return false;
            if (state.menu) {
                const valid = Number.isInteger(event.knob) && event.knob >= 0 && event.knob < 65535;
                const pressed = event.press === 1 || event.press === 2;
                if (valid && menuKnob !== undefined) {
                    const delta = (event.knob - menuKnob + 65535 + 32767) % 65535 - 32767;
                    if (delta && Math.abs(delta) <= 64) { state.menuIndex = Math.max(0, Math.min(menuActions.length - 1, state.menuIndex + delta)); changed(); }
                    if (!pressed && menuPressed) perform(menuActions[state.menuIndex]);
                }
                if (valid) menuKnob = event.knob;
                if (!pressed) ignoreMenuPress = false;
                menuPressed = pressed && !ignoreMenuPress;
                return true;
            }
            return false;
        },
        close() {
            if (closed) return closing;
            cancel(); if (adapter) setActive(false); closed = true;
            if (typeof unwatch === 'function') unwatch();
            try { closing = Promise.resolve(adapter && adapter.close()); }
            catch (error) { closing = Promise.reject(error); }
            closing.catch(() => {});
            return closing;
        }
    };
}
module.exports = { createAAUI };
