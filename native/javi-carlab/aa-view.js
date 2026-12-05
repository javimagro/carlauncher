'use strict';

const { map, home, settingsButton, energyBar } = require('./drivehub-state');
const { palettes } = require('./navigation-panels');
const { icon } = require('./navigation-icons');
const { fitGeometry } = require('./aa-frame');
const { projectionLayout, drawSign } = require('./road-alert-view');
const { loadArtwork } = require('./drivehub-data');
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
const cycleMs = 4000;
const pulseDurationMs = 2300;
const artwork = loadArtwork('aa-logo.rgba.gz');
const glintDirections = [28, 141, 259].map(degrees => {
    const angle = degrees * Math.PI / 180;
    return [Math.cos(angle), Math.sin(angle)];
});

function showsConnectionWait(status, frame) {
    if (status.state === 'error' || showsRecovery(status)) return false;
    if (status.state === 'waiting-connection' || status.state === 'unavailable') return true;
    return !frame || !(status.state === 'playing' || status.preview);
}
function showsRecovery(status) {
    return status.state !== 'error' && !!(status.reconnecting || status.preview);
}
function connectionAnimationActive(elapsed) {
    return elapsed !== undefined && elapsed % cycleMs < pulseDurationMs;
}

const clamp = (n) => Math.min(1, Math.max(0, n));
const easeOut = (p) => 1 - Math.pow(1 - p, 3);

function drawConnectionWait(cv, box, elapsed) {
    const phase = elapsed === undefined ? pulseDurationMs : elapsed % cycleMs;
    const diameter = Math.min(276, box.h * 0.57, box.w * 0.7);
    const preferred = Math.min(38, box.h * 0.08);
    const font = Math.min(preferred, preferred * (box.w - 32) / cv.textWidth(waitTitle, preferred, loadingTitle));
    const gap = 28;
    const x = box.x + box.w / 2;
    const y = box.y + (box.h - gap - font) / 2;
    const glint = Math.sin(Math.PI * clamp(phase / 1150));
    const glow = artwork('glow');
    cv.alpha(0.42 + 0.58 * glint);
    cv.image(glow, x - diameter / 2, y - diameter / 2, diameter, diameter);
    cv.alpha(1);
    for (let i = 0; i < 3; i++) {
        const progress = (phase - 210 - i * 300) / 1450;
        if (progress <= 0 || progress >= 1) continue;
        // Constant radial speed keeps successive wavefronts distinct all the way out.
        const radius = diameter * (0.25 + 0.24 * progress);
        const opacity = Math.sin(Math.PI * progress);
        cv.arc(x, y, radius - 3, radius + 3, 0, 360, [45, 133, 218, Math.round(65 * opacity)]);
        cv.arc(x, y, radius - 1, radius + 1, 0, 360, [128, 192, 244, Math.round(190 * opacity)]);
        const [dx, dy] = glintDirections[i];
        const color = [192, 221, 243, Math.round(212 * opacity)];
        cv.circle(x + radius * dx, y + radius * dy, 2.4, color);
        cv.circle(x - radius * dx, y - radius * dy, 1.8, color);
    }

    const arrival = elapsed === undefined ? 1 : easeOut(clamp(elapsed / 470));
    const logo = artwork('android-auto');
    const h = diameter * 0.44 * (0.9 + 0.1 * arrival);
    if (logo) {
        const w = h * logo.w / logo.h;
        cv.alpha(0.56 + 0.44 * arrival);
        cv.image(logo, x - w / 2, y - h / 2, w, h);
    }
    cv.alpha(1);
    cv.text(waitTitle, x, y + diameter / 2 + gap + font * 0.82, font, '#D5DFEB', loadingTitle);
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
function drawMenu(cv, ui) {
    if (!ui || !ui.state.menu) return;
    const p = palettes.night, b = layout.menu;
    cv.roundRect(map.x, map.y, map.w, map.h, 10, [0, 0, 0, 150]);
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
}
function drawAA(cv, ui, night, now = Date.now(), box = layout.content, alert) {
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
    const content = placed ? placed.content : available;
    if (ui.setContentRect) ui.setContentRect(content);
    if (content !== available) picture = fitGeometry(content, frame.geometry);
    const p = palettes[night || !picture ? 'night' : 'day'];
    const paused = status.state === 'error', waiting = showsConnectionWait(status, picture);
    cv.roundRect(box.x, box.y, box.w, box.h, 10, waiting || paused || !picture ? '#000000' : p.ground);
    if (waiting) {
        drawConnectionWait(cv, box, ui.connectionElapsed(now));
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
    if (placed && placed.sign) drawSign(cv, alert, placed.sign, night);
    if (recovery) drawRecovery(cv, box, picture, now);
    else if (inputNotice) {
        cv.text('Controles de Android Auto no disponibles', box.x + box.w / 2, box.y + box.h - 9, 16, p.text, { align: 'center' });
    }
}

module.exports = { drawAA, drawHomeButton, drawSettings, drawMenu, layout, menuActions, showsConnectionWait, showsRecovery, connectionAnimationActive };
