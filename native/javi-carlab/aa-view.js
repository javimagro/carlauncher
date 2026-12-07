'use strict';

const { map, home, settingsButton, energyBar } = require('./drivehub-state');
const { palettes } = require('./navigation-panels');
const { icon } = require('./navigation-icons');
const { fitGeometry } = require('./aa-frame');
const { projectionLayout, drawSlidingSign } = require('./road-alert-view');
const { offset } = require('./panel-motion');
const { drawPanelWait, connectionAnimationActive } = require('./panel-wait');
const menu = { x: map.x + (map.w - 448) / 2, y: map.y + (map.h - 266) / 2, w: 448, h: 266 };
const layout = {
    settings: settingsButton,
    energyInset: energyBar.x + energyBar.w - home.x + 8,
    content: map,
    menu,
    aa: { x: menu.x + 24, y: menu.y + 70, w: menu.w - 48, h: 50 },
    bmw: { x: menu.x + 24, y: menu.y + 130, w: menu.w - 48, h: 50 },
    diagnostics: { x: menu.x + 24, y: menu.y + 190, w: menu.w - 48, h: 50 },
    close: { x: menu.x + menu.w - 62, y: menu.y + 12, w: 44, h: 44 }
};
const menuActions = ['aa', 'bmw', 'diagnostics', 'close'];
const modeLabels = { aa: 'Android Auto', bmw: 'BMW', diagnostics: 'Datos del coche' };
const loadingTitle = { align: 'center', font: 'bold' };
const waitTitle = 'Esperando conexión con el teléfono';

function showsConnectionWait(status, frame) {
    if (status.state === 'error' || showsRecovery(status)) return false;
    if (status.state === 'waiting-connection' || status.state === 'unavailable') return true;
    return !frame || !(status.state === 'playing' || status.preview);
}
function showsRecovery(status) {
    return status.state !== 'error' && !!(status.reconnecting || status.preview);
}
function drawRecovery(cv, box, picture, now) {
    const x = picture ? picture.x + picture.w - 39 : box.x + box.w / 2;
    const y = picture ? picture.y + picture.h - 39 : box.y + box.h / 2;
    const angle = now % 1050 / 1050 * 360;
    cv.circle(x, y, 23, [13, 23, 35, 231]);
    cv.arc(x, y, 12, 15, 0, 360, '#3F5870');
    cv.arc(x, y, 12, 15, angle, angle + 116, '#78C4FF', { round: true });
}
function drawSettings(cv, ui) {
    if (!ui) return;
    const b = layout.settings, p = palettes.night;
    cv.roundRect(b.x, b.y, b.w, b.h, 8, ui.state.menu ? p.selected : p.control);
    icon(cv, 'settings', b.x + b.w / 2, b.y + b.h / 2, p.text, p.control, 0.8);
}
function drawHomeButton(cv, status) {
    if (!status) return;
    const p = palettes.night, { x, y, w, h } = home, cx = x + w / 2, cy = y + h / 2;
    const ink = status === 'ready' ? p.text : p.secondary;
    cv.roundRect(x, y, w, h, 8, p.control);
    cv.polyline([[cx - 12, cy], [cx, cy - 10], [cx + 12, cy]], 2.5, ink);
    cv.strokeRoundRect(cx - 7, cy - 1, 14, 12, 2, 2, ink);
}
function drawMenu(cv, ui, fraction = ui && ui.state.menu ? 1 : 0) {
    if (!ui || fraction <= 0) return;
    const p = palettes.night, b = layout.menu;
    cv.roundRect(map.x, map.y, map.w, map.h, 10, [0, 0, 0, Math.round(150 * fraction)]);
    const target = cv;
    if (fraction < 1) {
        target.clip(map.x, map.y, map.w, map.h);
        target.alpha(fraction);
        cv = offset(target, -118 * (1 - fraction), 0);
    }
    cv.roundRect(b.x, b.y, b.w, b.h, 12, '#000000');
    cv.strokeRoundRect(b.x, b.y, b.w, b.h, 12, 1, p.line);
    cv.text('Ajustes de pantalla', b.x + 24, b.y + 44, 28, p.text, { font: 'bold' });
    menuActions.forEach((action, index) => {
        const box = layout[action], selected = action === ui.state.source;
        const cy = box.y + box.h / 2;
        cv.roundRect(box.x, box.y, box.w, box.h, 8, selected ? p.selected : p.ground);
        if (action === 'close') {
            icon(cv, 'close', box.x + box.w / 2, cy, p.text, p.ground, 0.8);
        } else {
            const available = action !== 'aa' || ui.state.hasAA;
            cv.text(modeLabels[action], box.x + 16, cy + 9, 25, available ? p.text : p.secondary);
            if (selected) {
                const x = box.x + box.w - 30;
                cv.polyline([[x - 7, cy], [x - 2, cy + 5], [x + 8, cy - 5]], 2.5, p.primaryText);
            }
        }
        if (index === ui.state.menuIndex) cv.strokeRoundRect(box.x - 2, box.y - 2, box.w + 4, box.h + 4, 9, 2, p.accent);
    });
    if (fraction < 1) { target.alpha(1); target.noclip(); }
}
function drawAA(cv, ui, night, now = Date.now(), box = layout.content, alert, fraction = 1) {
    const status = ui.status();
    const frame = ui.frame(), recovery = showsRecovery(status);
    let picture = frame && fitGeometry(box, frame.geometry);
    const inputNotice = picture && status.state === 'playing' && !recovery && !status.inputReady;
    const noticeHeight = 32;
    const available = inputNotice && box.h > noticeHeight && box.y + box.h - picture.y - picture.h < noticeHeight ?
        Object.assign({}, box, { h: box.h - noticeHeight }) : box;
    if (available !== box) picture = fitGeometry(available, frame.geometry);
    const placed = alert && !ui.state.menu && status.state === 'playing' && !recovery && picture &&
        projectionLayout(available, picture);
    const target = placed ? placed.content : available;
    const inset = (target.y - available.y) * fraction;
    const content = inset ? Object.assign({}, available, { y: available.y + inset, h: available.h - inset }) : available;
    if (ui.setContentRect) ui.setContentRect(content);
    if (content !== available) picture = fitGeometry(content, frame.geometry);
    const p = palettes[night || !picture ? 'night' : 'day'];
    const paused = status.state === 'error', waiting = showsConnectionWait(status, picture);
    cv.roundRect(box.x, box.y, box.w, box.h, 10, waiting || paused || !picture ? '#000000' : p.ground);
    if (waiting) {
        drawPanelWait(cv, box, ui.connectionElapsed(now), waitTitle);
        return;
    }
    if (paused) {
        const label = /-unconfirmed$/.test(status.detail) ?
            'iDrive aún no ha liberado Android Auto' : 'Esperando una nueva sesión de Android Auto';
        cv.text(label, box.x + box.w / 2, box.y + box.h / 2, 28, palettes.night.text, loadingTitle);
        return;
    }
    if (picture) {
        if (frame.image) cv.image(frame.image, picture.x, picture.y, picture.w, picture.h);
        else cv.video(frame.id, picture.x, picture.y, picture.w, picture.h);
    }
    if (placed && placed.sign) drawSlidingSign(cv, alert, placed.sign, night, fraction);
    if (recovery) drawRecovery(cv, box, picture, now);
    else if (inputNotice) {
        cv.text('Controles de Android Auto no disponibles', box.x + box.w / 2, box.y + box.h - 9, 16, p.text, { align: 'center' });
    }
}

module.exports = { drawAA, drawHomeButton, drawSettings, drawMenu, layout, menuActions, showsConnectionWait, showsRecovery, connectionAnimationActive };
