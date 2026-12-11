'use strict';

const { filters, controls, listLayout } = require('./radio-ui');
const white = '#f2f7fb', muted = '#a9b8c7', accent = '#3ed8c2', gold = '#ffa327';
const center = { align: 'center' };
function fit(cv, value, x, y, size, width, color, align) {
    let s = String(value || '');
    while (s.length && cv.textWidth(s, size, align) > width) s = s.slice(0, -2) + '…';
    cv.text(s, x, y, size, color, align);
}
function icon(cv, type, x, y, color) {
    const line = (p) => cv.polyline(p.map((v) => [x + v[0], y + v[1]]), 2.5, color);
    if (type === 'favorites') {
        line([[0, 9], [-11, -1], [-11, -7], [-7, -10], [-2, -10], [0, -6], [2, -10], [7, -10], [11, -7], [11, -1], [0, 9]]);
    } else if (type === 'previous' || type === 'next') {
        const direction = type === 'previous' ? -1 : 1;
        line([[-7 * direction, -9], [4 * direction, 0], [-7 * direction, 9]]);
        line([[9 * direction, -9], [9 * direction, 9]]);
    } else if (type === 'play') {
        line([[-6, -9], [9, 0], [-6, 9], [-6, -9]]);
    } else if (type === 'pause') {
        line([[-4, -9], [-4, 9]]); line([[4, -9], [4, 9]]);
    } else if (type === 'popular') {
        const p = []; for (let i = 0; i <= 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 5 : 12; p.push([Math.cos(a) * r, Math.sin(a) * r]); } line(p);
    } else if (type === 'music') {
        line([[-5, 6], [-5, -9], [9, -12], [9, 3]]); cv.circle(x - 8, y + 7, 4, color); cv.circle(x + 6, y + 4, 4, color);
    } else if (type === 'sports') {
        cv.circle(x, y, 11, color); cv.circle(x, y, 8.5, '#193748'); line([[0, -5], [5, -1], [3, 5], [-3, 5], [-5, -1], [0, -5]]);
    } else {
        cv.roundRect(x - 17, y - 11, 34, 24, 3, '#284f63');
        cv.circle(x + 8, y + 1, 6, color); line([[-12, -4], [-3, -4]]); line([[-12, 1], [-3, 1]]); line([[-12, 6], [-3, 6]]); line([[-11, -12], [13, -22]]);
    }
}
function logo(cv, ui, s, x, y, size) {
    const image = ui.stationImage(s);
    if (image) cv.image(image, x, y, size, size, 9);
    else {
        cv.roundRect(x, y, size, size, 9, '#183c50'); icon(cv, 'radio', x + size / 2, y + size / 2, muted);
    }
}
const time = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hour12: false });
const statuses = {
    connecting: 'Conectando…', reconnecting: 'Reconectando…', playing: 'En directo', paused: 'En pausa',
    offline: 'Sin conexión · Pulsa para reintentar', interrupted: 'Audio interrumpido · Pulsa para continuar',
    'stream-error': 'Emisión no disponible', 'audio-error': 'Salida de audio no disponible'
};

function progress(cv, programme, now, x, y, w, size) {
    const fraction = (now - programme.start) / (programme.end - programme.start);
    const inset = size * 3.8;
    cv.text(time.format(programme.start), x, y + size / 3, size, muted);
    cv.text(time.format(programme.end), x + w, y + size / 3, size, muted, { align: 'right' });
    cv.roundRect(x + inset, y - 2, w - 2 * inset, 4, 2, '#254153');
    cv.roundRect(x + inset, y - 2, (w - 2 * inset) * fraction, 4, 2, accent);
}

function drawList(cv, x, y, w, h, ui, now) {
    const state = ui.state, layout = listLayout(w, h), bw = layout.filterWidth;
    filters.forEach((type, i) => {
        const left = x + 16 + i * (bw + 5), on = state.filters.includes(type);
        cv.roundRect(left, y + 48, bw, 52, 7, '#21495c');
        if (on) cv.roundRect(left + 2, y + 50, bw - 4, 48, 6, '#376c79');
        if (state.filterFocus === i) cv.strokeRoundRect(left + 1, y + 49, bw - 2, 50, 6, 2, accent);
        icon(cv, type, left + bw / 2, y + 74, on ? gold : white);
    });
    const rows = ui.rows();
    rows.slice(state.top, state.top + 4).forEach((station, i) => {
        const at = y + layout.rowTop + i * layout.rowStep, focused = state.filterFocus < 0 && state.index === state.top + i;
        const rowHeight = layout.rowStep - 4, programme = ui.programme(station, now), textWidth = w - 166;
        cv.roundRect(x + 16, at, w - 32, rowHeight, 8, focused ? '#51899b' : '#102331');
        cv.rampRect(x + 18, at + 2, w - 36, rowHeight - 4, 7, focused ? ['#1c5066', '#142e40'] : ['#162e40', '#0c1927']);
        logo(cv, ui, station, x + 28, at + (rowHeight - 54) / 2, 54);
        fit(cv, station.name, x + 93, at + 26, 19, textWidth, ui.favorite(station) ? gold : white);
        fit(cv, programme ? programme.name : station.description || 'Programación no disponible',
            x + 93, at + 46, 14, textWidth, muted);
        if (programme) progress(cv, programme, now, x + 93, at + rowHeight - 12, textWidth, 10);
        if (state.station === station && state.status === 'playing') cv.circle(x + w - 45, at + 59, 3, accent);
        icon(cv, 'favorites', x + w - 45, at + 31, ui.favorite(station) ? gold : '#9aafc0');
    });
    if (!rows.length) {
        const label = state.loading ? 'Cargando emisoras…' : state.catalogError ? 'Catálogo no disponible' :
            state.filters.includes('favorites') ? 'Sin emisoras favoritas' : 'No hay emisoras en este filtro';
        fit(cv, label, x + w / 2, y + 230, 18, w - 36, white, center);
    }
    fit(cv, state.message || (rows.length + ' emisoras'), x + 18, y + h - 58, 13, w - 36, muted);
    cv.roundRect(x + layout.back.x, y + layout.back.y, layout.back.w, layout.back.h, 6, '#21495c');
    cv.text('Volver', x + w / 2, y + h - 24, 15, white, center);
}

function drawRadio(cv, x, y, w, h, ui, now) {
    if (!ui) return;
    if (ui.state.mode === 'list') { drawList(cv, x, y, w, h, ui, now); return; }
    const state = ui.state, station = state.station, programme = ui.programme(station, now);
    const playing = state.status === 'playing';
    const connecting = state.status === 'connecting' || state.status === 'reconnecting';
    fit(cv, station ? station.name : state.loading ? 'Cargando emisoras…' : 'Catálogo no disponible',
        x + 26, y + 72, 24, w - 52, station && ui.favorite(station) ? gold : white);
    if (station) {
        fit(cv, programme ? programme.name : 'Programación no disponible', x + 26, y + 102, 16, w - 52, muted);
        if (programme) progress(cv, programme, now, x + 26, y + 127, w - 52, 13);
    }
    cv.line(x + 26, y + 145, x + w - 26, y + 145, 1, '#364957');
    logo(cv, ui, station, x + (w - 144) / 2, y + h / 2 - 66, 144);
    if (state.status === 'paused') {
        cv.circle(x + w / 2, y + h / 2 + 6, 22, '#173447');
        icon(cv, 'pause', x + w / 2, y + h / 2 + 6, white);
    }
    fit(cv, statuses[state.status] || (station ? 'Pulsa para escuchar' : ''), x + w / 2, y + h - 123, 14, w - 36, muted, center);
    const barWidth = (w - 64) / (64 * 3), gap = barWidth * 1.4, total = 64 * barWidth + 63 * gap;
    ui.levels.forEach((level, i) => {
        const size = playing ? level * 40 : 0;
        cv.roundRect(x + (w - total) / 2 + i * (barWidth + gap), y + h - 97 - size / 2, barWidth, Math.max(1.4, size), 1, accent);
    });
    const buttons = controls(w, h);
    for (const type of Object.keys(buttons)) {
        const button = buttons[type], cx = x + button.x + button.w / 2, cy = y + button.y + button.h / 2;
        const active = type === 'list' || (type === 'favorite' || type === 'play' ? station : ui.rows().length);
        cv.roundRect(x + button.x, y + button.y, button.w, button.h, 7, active ? '#274e64' : '#172d3d');
        if (type === 'list') cv.text('Emisoras', cx, cy + 6, 16, white, center);
        else if (type === 'favorite') icon(cv, 'favorites', cx, cy, station && ui.favorite(station) ? gold : muted);
        else icon(cv, type === 'play' && (playing || connecting) ? 'pause' : type, cx, cy, active ? white : muted);
    }
    fit(cv, state.message, x + w / 2, y + h - 62, 12, w - 38, muted, center);
}
module.exports = { drawRadio };
