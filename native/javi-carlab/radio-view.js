'use strict';

const { filters, backFocus, playerLayout, listLayout } = require('./radio-ui');
const white = '#f2f7fb', muted = '#a9b8c7', accent = '#3ed8c2', gold = '#ffa327';
const center = { align: 'center' }, bold = { font: 'bold' };
const centerBold = { align: 'center', font: 'bold' };
const category = { popular: 'Populares', music: 'Musicales', sports: 'Deportes' };
function fit(cv, value, x, y, size, width, color, align) {
    const text = String(value || '');
    let s = text;
    if (cv.textWidth(s, size, align) > width) {
        while (s.length && cv.textWidth(s + '…', size, align) > width) s = s.slice(0, -1);
        s += '…';
    }
    if (s) cv.text(s, x, y, size, color, align);
}
function icon(cv, type, x, y, color) {
    const line = (p) => cv.polyline(p.map((v) => [x + v[0], y + v[1]]), 2.5, color);
    if (type === 'favorites') {
        line([[0, 9], [-11, -1], [-11, -7], [-7, -10], [-2, -10], [0, -6], [2, -10], [7, -10], [11, -7], [11, -1], [0, 9]]);
    } else if (type === 'back') {
        line([[1, -8], [-8, 0], [1, 8]]); line([[-8, 0], [10, 0]]);
    } else if (type === 'audio') {
        line([[-8, -4], [-4, -4], [2, -9], [2, 9], [-4, 4], [-8, 4], [-8, -4]]);
        line([[6, -4], [8, 0], [6, 4]]); line([[9, -8], [12, 0], [9, 8]]);
    } else if (type === 'pause') {
        line([[-4, -9], [-4, 9]]); line([[4, -9], [4, 9]]);
    } else if (type === 'popular') {
        const p = []; for (let i = 0; i <= 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 5 : 12; p.push([Math.cos(a) * r, Math.sin(a) * r]); } line(p);
    } else if (type === 'music') {
        line([[-5, 6], [-5, -9], [9, -12], [9, 3]]); cv.circle(x - 8, y + 7, 4, color); cv.circle(x + 6, y + 4, 4, color);
    } else if (type === 'sports') {
        const p = []; for (let i = 0; i <= 16; i++) p.push([11 * Math.cos(i * Math.PI / 8), 11 * Math.sin(i * Math.PI / 8)]);
        line(p); line([[0, -5], [5, -1], [3, 5], [-3, 5], [-5, -1], [0, -5]]);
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
    offline: 'Sin conexión · Toca el logo', interrupted: 'Audio interrumpido · Toca el logo',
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

function drawList(cv, x, y, w, h, ui) {
    const state = ui.state, rows = ui.rows();
    const layout = listLayout(w, h, rows.length), bw = layout.filterWidth;
    const back = layout.back;
    if (state.filterFocus === backFocus) cv.strokeRoundRect(x + back.x, y + back.y + 2, back.w, back.h - 6, 6, 2, '#A3F4FF');
    icon(cv, 'back', x + back.x + back.w / 2, y + back.y + back.h / 2 - 1, white);
    const filterY = y + layout.filterTop, filterHeight = layout.filterHeight;
    filters.forEach((type, i) => {
        const left = x + 16 + i * (bw + 5), on = state.filters.includes(type);
        cv.roundRect(left, filterY, bw, filterHeight, 7, on ? '#185667' : '#102C3D');
        cv.strokeRoundRect(left, filterY, bw, filterHeight, 7, 1, on ? '#378294' : '#285367');
        if (state.filterFocus === i) cv.strokeRoundRect(left + 2, filterY + 2, bw - 4, filterHeight - 4, 6, 2, '#A3F4FF');
        icon(cv, type, left + bw / 2, filterY + filterHeight / 2, type === 'favorites' && on ? gold : white);
    });
    ui.visibleStations().forEach((station, i) => {
        const at = y + layout.rowTop + i * layout.rowStep, middle = at + layout.rowStep / 2;
        const focused = state.filterFocus === -1 && state.index === state.top + i;
        const active = state.station === station;
        const logoSize = Math.min(54, layout.rowStep - 12), textX = x + 38 + logoSize;
        const label = station.groups.map(group => category[group]).filter(Boolean).join(' · ') || station.description;
        if (active) cv.roundRect(x + 16, at + 3, w - 32, layout.rowStep - 6, 8, '#114653');
        if (focused) cv.strokeRoundRect(x + 16, at + 3, w - 32, layout.rowStep - 6, 8, 2, '#A3F4FF');
        if (i) cv.line(x + 20, at, x + w - 20, at, 1, '#295064');
        logo(cv, ui, station, x + 24, middle - logoSize / 2, logoSize);
        fit(cv, station.name, textX, middle + (label ? -2 : 7), 23, x + w - 72 - textX, white, bold);
        if (label) fit(cv, label, textX, middle + 19, 16, x + w - 72 - textX, muted);
        icon(cv, 'favorites', x + w - 43, middle, ui.favorite(station) ? gold : muted);
    });
    if (!rows.length) {
        const label = state.loading ? 'Cargando emisoras…' : state.catalogError ? 'Catálogo no disponible' :
            state.filters.includes('favorites') ? 'Sin emisoras favoritas' : 'No hay emisoras en este filtro';
        fit(cv, label, x + w / 2, y + layout.rowTop + 6, 20, w - 36, white, center);
    }
    if (state.message) fit(cv, state.message, x + w / 2, y + h - 13, 15, w - 36, muted, center);
}

function drawRadio(cv, x, y, w, h, ui, now) {
    if (!ui) return;
    if (ui.state.mode === 'list') { drawList(cv, x, y, w, h, ui); return; }
    const state = ui.state, station = state.station, programme = ui.programme(station, now);
    const playing = state.status === 'playing';
    const layout = playerLayout(w, h), favorite = station && ui.favorite(station);
    const artwork = layout.logo;
    logo(cv, ui, station, x + artwork.x, y + artwork.y, artwork.w);
    if (state.status === 'paused') {
        const cy = y + artwork.y + artwork.h / 2;
        cv.circle(x + w / 2, cy, 24, '#173447');
        icon(cv, 'pause', x + w / 2, cy, white);
    }
    const nameY = y + layout.nameY;
    fit(cv, station ? station.name : state.loading ? 'Cargando emisoras…' : 'Catálogo no disponible',
        x + w / 2, nameY, station ? 34 : 24, w - (station ? 134 : 48), white, centerBold);
    if (station) {
        const button = layout.favorite;
        icon(cv, 'favorites', x + button.x + button.w / 2, y + button.y + button.h / 2, favorite ? gold : muted);
        fit(cv, programme ? programme.name : 'Programación no disponible',
            x + w / 2, nameY + 31, 19, w - 44, muted, center);
        if (programme) progress(cv, programme, now, x + 28, nameY + 59, w - 56, 14);
    }
    const status = statuses[state.status] || (station ? 'Toca el logo para escuchar' : '');
    const statusY = y + h - 82;
    if (state.status === 'audio-error') {
        cv.roundRect(x + 20, statusY - 25, w - 40, 39, 8, '#102C3D');
        cv.strokeRoundRect(x + 20, statusY - 25, w - 40, 39, 8, 1, '#285367');
        icon(cv, 'audio', x + 41, statusY - 6, muted);
        fit(cv, status, x + 64, statusY, 18, w - 90, white);
    } else {
        fit(cv, status, x + w / 2, statusY, 18, w - 40, muted, center);
    }
    if (playing) {
        const barWidth = (w - 64) / (64 * 3), gap = barWidth * 1.4, total = 64 * barWidth + 63 * gap;
        ui.levels.forEach((level, i) => {
            const size = Math.max(1.4, level * 46);
            cv.roundRect(x + (w - total) / 2 + i * (barWidth + gap), y + h - 44 - size / 2, barWidth, size, 1, accent);
        });
    }
    if (state.message) fit(cv, state.message, x + w / 2, y + h - 16, 15, w - 38, muted, center);
}
module.exports = { drawRadio };
