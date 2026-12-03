'use strict';

const { map, home, settingsButton, energyBar } = require('./drivehub-state');
const { palettes } = require('./navigation-panels');
const { icon } = require('./navigation-icons');
const { fitGeometry } = require('./aa-frame');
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
const centered = { align: 'center' };
const loadingTitle = { align: 'center', font: 'bold' };
const loadingBar = { width: 280, height: 8, segment: 84, cycleMs: 2200 };
const loadingLabels = {
    'waiting-connection': 'Esperando conexión con Android Auto',
    starting: 'Conectando Android Auto…',
    armed: 'Preparando la imagen de Android Auto…',
    'recovery-needed': 'Reconectando Android Auto…',
    retrying: 'Reintentando la conexión de Android Auto…'
};
const waitingFor = {
    'aa-gate-restart-required': 'Filtro del mando de iDrive no disponible',
    'context-unavailable': 'Esperando a iDrive…',
    'return-context-unavailable': 'Esperando la pantalla anterior de iDrive…',
    'launcher-exit-failed': 'Fallo al volver a iDrive',
    'touch-layer-unavailable': 'Esperando la pantalla táctil…'
};
function loadingMessage(status) {
    if (status.state === 'waiting') return waitingFor[status.detail] || 'Esperando los controles de BMWLauncher…';
    return loadingLabels[status.state];
}
function drawLoading(cv, box, message, now) {
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    const { width, height, segment, cycleMs } = loadingBar;
    const x = cx - width / 2, y = cy + 32, radius = height / 2;
    const phase = (1 - Math.cos(2 * Math.PI * (now % cycleMs) / cycleMs)) / 2;
    cv.text(message, cx, cy - 4, 28, palettes.night.text, loadingTitle);
    cv.roundRect(x, y, width, height, radius, palettes.night.line);
    cv.card(x + phase * (width - segment), y, segment, height, radius,
        [[0, '#B5DFFF'], [1, palettes.night.accent]]);
}
function drawConnectionWait(cv, box, message, now) {
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    const p = palettes.night, phone = cx - 128, car = cx + 128, y = cy - 34;
    // Phone and car stay legible throughout the pulse cycle.
    cv.roundRect(phone - 40, y - 40, 80, 80, 20, p.control);
    cv.strokeRoundRect(phone - 14, y - 24, 28, 48, 6, 2.5, p.text);
    cv.line(phone - 4, y + 16, phone + 4, y + 16, 2, p.text);
    cv.roundRect(car - 40, y - 40, 80, 80, 20, p.control);
    cv.polyline([[car - 22, y], [car - 15, y - 17], [car + 15, y - 17], [car + 22, y]], 2.5, p.text);
    cv.strokeRoundRect(car - 24, y, 48, 16, 5, 2.5, p.text);
    cv.line(car - 17, y + 16, car - 17, y + 22, 3, p.text);
    cv.line(car + 17, y + 16, car + 17, y + 22, 3, p.text);
    for (const x of [car - 15, car + 15]) cv.circle(x, y + 7, 2, p.text);
    for (let i = 0; i < 5; i++) {
        const x = cx + (i - 2) * 23;
        const phase = ((now % 1750) / 1750 - i * .12) * 2 * Math.PI;
        const strength = Math.pow((1 + Math.cos(phase)) / 2, 4);
        cv.circle(x, y, 5 + strength * 5, [68, 173, 246, Math.round(78 + strength * 177)]);
    }
    cv.text(message, cx, cy + 56, 28, p.text, loadingTitle);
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
function drawAA(cv, ui, night, now = Date.now()) {
    const box = layout.content, status = ui.status(), loading = loadingMessage(status);
    const frame = ui.frame();
    const picture = frame && fitGeometry(box, frame.geometry);
    const p = palettes[night || !picture ? 'night' : 'day'];
    const paused = status.state === 'error';
    cv.roundRect(box.x, box.y, box.w, box.h, 10, loading || paused || !picture ? '#000000' : p.ground);
    const preview = status.preview && picture;
    if (status.state === 'waiting-connection') {
        drawConnectionWait(cv, box, loading, now);
        return;
    } else if (loading && !preview) {
        drawLoading(cv, box, loading, now);
        return;
    }
    if (paused) {
        const label = /-unconfirmed$/.test(status.detail) ?
            'iDrive aún no ha liberado Android Auto' : 'Esperando una nueva sesión de Android Auto';
        drawLoading(cv, box, label, 0);
        return;
    }
    if (picture) {
        if (frame.image) cv.image(frame.image, picture.x, picture.y, picture.w, picture.h);
        else cv.video(frame.id, picture.x, picture.y, picture.w, picture.h);
    }
    if (preview) {
        const cx = box.x + box.w / 2, y = box.y + box.h - 18;
        cv.roundRect(cx - 165, y - 25, 330, 36, 8, palettes.night.surface);
        cv.text('Reconectando · Última imagen', cx, y, 18, palettes.night.text, centered);
    } else if (status.state === 'unavailable') {
        const y = frame ? box.y + box.h - 28 : box.y + box.h / 2;
        if (frame) cv.roundRect(box.x + 20, y - 24, box.w - 40, 36, 8, p.surface);
        cv.text('Conecta el teléfono a Android Auto', box.x + box.w / 2, y, 21, p.text, centered);
    } else if (status.state === 'playing' && !status.inputReady) {
        cv.text('Controles de Android Auto no disponibles', box.x + box.w / 2, box.y + box.h - 9, 16, p.secondary, centered);
    }
}

module.exports = { drawAA, drawHomeButton, drawSettings, drawMenu, layout, menuActions, loadingMessage };
