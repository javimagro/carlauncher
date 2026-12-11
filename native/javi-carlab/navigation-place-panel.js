'use strict';

const layout = require('./navigation-layout');
const { preconditioningButton } = require('./drivehub-state');
const { icon } = require('./navigation-icons');
const { Canvas } = require('./vendor/kit_canvas');
const { makeImage } = require('./vendor/kit_record');

const colors = {
    day: { panel: [244, 248, 250, 250], card: '#E5EBEF', rule: '#CCD4DC', ink: '#18242F',
        secondary: '#475969', accent: '#2268AA', action: '#AFE1EA', actionInk: '#115962', track: '#AEBBC7', thumb: '#576B7C' },
    night: { panel: [32, 42, 51, 249], card: '#26323B', rule: '#45535E', ink: '#F2F6F9',
        secondary: '#BFCCD6', accent: '#9CCFFF', action: '#26414A', actionInk: '#C4EDF2', track: '#45545E', thumb: '#B5C4D0' }
};
const days = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const star = Array.from({ length: 10 }, (_, i) => {
    const angle = (i / 5 - .5) * Math.PI, radius = i % 2 ? 3.8 : 9;
    return [Math.cos(angle) * radius, Math.sin(angle) * radius];
});
const inRange = (value, limit) => Math.max(0, Math.min(value || 0, limit));
let scheduleArt;
function makeScheduleArt() {
    const ramp = Buffer.alloc(256 * 4);
    for (let i = 0; i < 256; i++) {
        ramp[i * 4] = Math.round(17 - 9 * i / 255);
        ramp[i * 4 + 1] = Math.round(43 + 69 * i / 255);
        ramp[i * 4 + 2] = Math.round(57 + 64 * i / 255);
        ramp[i * 4 + 3] = 255;
    }
    const label = new Canvas(118, 34);
    label.text('HORARIO', 59, 26, 23, '#FFFFFF', { align: 'center', font: 'bold' });
    const data = Buffer.alloc(label.w * label.h * 4);
    for (let y = 0; y < label.h; y++) {
        for (let x = 0; x < label.w; x++) {
            const from = (y * label.w + x) * 4;
            const to = ((label.w - x - 1) * label.h + y) * 4;
            data.set(label.d.subarray(from, from + 4), to);
        }
    }
    return { background: makeImage(256, 1, ramp), title: makeImage(label.h, label.w, data) };
}

function wordsOnLines(cv, value, width, size, maximum) {
    const words = String(value).trim().split(/\s+/);
    const lines = [];
    let line = '';
    for (const word of words) {
        const candidate = line ? line + ' ' + word : word;
        if (line && cv.textWidth(candidate, size) > width) {
            lines.push(line);
            line = word;
        } else line = candidate;
    }
    if (line) lines.push(line);
    if (lines.length > maximum) {
        lines.length = maximum;
        lines[maximum - 1] += '…';
    }
    return lines;
}

function drawPlacePanel(cv, state, place, navTheme, busy, clipBody) {
    const b = layout.panel(state), body = layout.placeBody(state);
    const theme = state.theme === 'auto' ? navTheme : state.theme;
    const c = theme === 'day' ? colors.day : colors.night;
    const dark = theme !== 'day';
    const card = state.pointCard, point = card ? card.point : place;
    const info = place.placeInfo || {}, contact = info.contact || [];
    const photos = place.pictures || [], reviews = place.reviews || [];
    const x = body.x, width = body.w, right = x + width;
    const blocks = [];
    const photo = layout.placePhoto(state);
    const actions = [];
    const hasDestination = !card && !!place.address;
    if (!card) {
        actions.push([state.addingStop ? 'add-stop' : 'route', state.addingStop ? 'Añadir parada' : 'Ir', 'route', busy || !hasDestination]);
        const saved = hasDestination && state.favorites.some(favorite => JSON.stringify(favorite.address) === JSON.stringify(place.address));
        actions.push(['save-destination', saved ? 'Guardado' : 'Guardar', 'recent', !hasDestination]);
    }
    if (info.website) actions.push(['place-website', 'Web', 'website']);
    const category = info.category || point.categoryLabel ||
        ({ origin: 'Origen del trayecto', number: 'Parada intermedia', destination: 'Destino', charger: 'Estación de carga de vehículos eléctricos' })[point.kind || point.type] || 'Lugar';
    const photoArea = !card || info.charger || !!(photos.length || point.ambient || point.poiId || actions.length);
    let next = 42 + (photoArea ? photo.h + 14 : 0);

    function text(value, tx, ty, size, ink, max, options = {}) {
        let label = String(value);
        if (max && cv.textWidth(label, size, options) > max) {
            label = label.replace(/…$/, '');
            while (label.length > 1 && cv.textWidth(label + '…', size, options) > max) label = label.slice(0, -1);
            label += '…';
        }
        cv.text(label, tx, ty, size, ink || c.ink, options);
    }
    function block(id, height, paint) {
        blocks.push({ id, top: next, height, paint });
        next += height + 12;
    }
    function heading(title, ty) {
        text(title, x + 15, ty, 19, c.ink, width - 30, { font: 'bold' });
        cv.line(x + 15, ty + 7, x + 15 + Math.min(cv.textWidth(title, 19, { font: 'bold' }), width - 30), ty + 7, 1, c.rule);
    }
    function grid(rows, id, headingText) {
        if (!rows.length) return;
        const values = rows.map(row => ({ title: row.title, lines: wordsOnLines(cv, row.value, width - 32, 20, 4) }));
        const height = 14 + (headingText ? 27 : 0) + values.reduce((sum, row) => sum + (row.title ? 29 : 0) + row.lines.length * 25 + 11, 0);
        block(id, height, (top) => {
            cv.roundRect(x, top, width, height, 12, c.card);
            let ty = top + 23;
            if (headingText) { heading(headingText, ty); ty += 29; }
            for (const row of values) {
                if (row.title) { heading(row.title, ty); ty += 28; }
                for (const line of row.lines) { text(line, x + 15, ty, 20, c.ink, width - 32); ty += 25; }
                ty += 11;
            }
        });
    }
    grid(contact, 'contact');
    const hours = (info.hours || []).slice();
    const dayIndex = row => (days.indexOf((row.day || '').toLowerCase()) + 6) % 7;
    if (hours.every(row => row.day && days.includes(row.day.toLowerCase()))) hours.sort((a, b) => dayIndex(a) - dayIndex(b));
    if (hours.length) {
        const height = 26 + hours.length * 35, divider = x + 132;
        block('hours', height, top => {
            if (!scheduleArt) scheduleArt = makeScheduleArt();
            cv.image(scheduleArt.background, x, top, width, height, 12);
            cv.line(divider, top + 1, divider, top + height - 1, 1, '#54818A');
            if (height >= 138) cv.image(scheduleArt.title, x + 49, top + (height - 118) / 2, 34, 118);
            else text('HORARIO', x + 66, top + height / 2 + 7, 21, '#FFFFFF', 120, { align: 'center', font: 'bold' });
            const today = days[new Date().getDay()];
            hours.forEach((row, i) => {
                const y = top + 13 + i * 35, label = row.day && row.day.toUpperCase();
                const current = row.day && row.day.toLowerCase() === today;
                if (current) cv.fillRect(divider + 10, y, width - 155, 35, '#226575');
                if (i < hours.length - 1) cv.line(divider + 10, y + 34, right - 12, y + 34, 1, '#4D7B84');
                if (label) text(label, divider + 22, y + 24, 18, current ? '#A0FCF3' : '#E5F4F7', 150, { font: 'bold' });
                text(row.value, right - 21, y + 24, 18, '#FFFFFF', width - (label ? 312 : 167), { align: 'right', font: 'bold' });
            });
        });
    }
    grid((info.payment || []).map(value => ({ value })), 'payment', 'Formas de pago');
    const charge = info.charge || [];
    if (info.charger && (charge.length || Number.isFinite(point.powerKw))) {
        const power = Number.isFinite(info.powerKw) ? info.powerKw : point.powerKw;
        const lines = charge.filter(line => !Number.isFinite(power) || !/\bkW\b/i.test(line));
        const values = Number.isFinite(power) ? [power + ' kW', ...lines] : lines;
        const height = 45 + values.length * 34;
        block('charging', height, top => {
            cv.roundRect(x, top, width, height, 12, c.card);
            heading('Carga eléctrica', top + 24);
            values.forEach((value, i) => {
                const ty = top + 43 + i * 34;
                if (!i && Number.isFinite(power)) icon(cv, 'chargers', x + 29, ty + 12, c.secondary, c.card, .68);
                text(value, x + (i || !Number.isFinite(power) ? 15 : 53), ty + 18, 19, c.ink, width - 92);
                if (!i && info.powerKw === power) text('OpenStreetMap', right - 16, ty + 18, 15, c.secondary, 150, { align: 'right' });
            });
        });
    }
    grid((info.extra || []).map(value => ({ value })), 'facts', 'Información del lugar');
    if (photos.length > 1) {
        const radius = 9, tile = (width - 44) / photos.length;
        const height = 45 + Math.max(50, Math.round(tile * photo.h / photo.w));
        block('gallery', height, top => {
            cv.roundRect(x, top, width, height, 12, c.card);
            heading('Fotografías', top + 24);
            photos.forEach((url, i) => {
                const px = x + 13 + i * (tile + 4), py = top + 35, h = height - 45, active = i === state.pictureIndex;
                const thumbnail = state.placePictures && state.placePictures[url];
                if (thumbnail) cv.image(thumbnail, px, py, tile, h, radius);
                else {
                    cv.roundRect(px, py, tile, h, radius, c.panel);
                    text('Foto ' + (i + 1), px + tile / 2, py + h / 2 + 5, 15, c.secondary, tile - 8, { align: 'center' });
                }
                region('place-photo:' + i, px, py, tile, h);
                if (active || state.focus === 'place-photo:' + i) cv.strokeRoundRect(px, py, tile, h, radius, 2, c.accent);
            });
        });
    }
    if (reviews.length) {
        const meta = Math.min(190, width / 4.5);
        const formatted = reviews.map(review => ({ review, lines: wordsOnLines(cv, review.body, width - meta - 48, 18, 8) }));
        const height = 44 + formatted.reduce((sum, row) => sum + Math.max(62, row.lines.length * 23 + 18), 0);
        block('reviews', height, top => {
            cv.roundRect(x, top, width, height, 12, c.card);
            heading('Reseñas', top + 24);
            text('Google Maps', right - 15, top + 24, 15, c.secondary, 125, { align: 'right' });
            let cursor = top + 40;
            formatted.forEach(({ review, lines }, i) => {
                const rowHeight = Math.max(62, lines.length * 23 + 18);
                text(review.author, x + 15, cursor + 21, 17, c.ink, meta - 15, { font: 'bold' });
                text(review.rating + '/5', x + 15, cursor + 45, 16, c.secondary, meta - 15);
                cv.line(x + meta, cursor + 4, x + meta, cursor + rowHeight - 8, 1, c.rule);
                lines.forEach((line, k) => text(line, x + meta + 17, cursor + 21 + k * 23, 18, c.ink, width - meta - 38));
                if (i < formatted.length - 1) cv.line(x + 15, cursor + rowHeight - 1, right - 15, cursor + rowHeight - 1, 1, c.rule);
                cursor += rowHeight;
            });
        });
    }
    if (info.website) grid([{ value: info.website }], 'website', 'Web');
    const stops = state.controls && state.controls.stops;
    if (!card && !state.addingStop && stops && stops.length) {
        block('stop', 48, top => action('add-stop', 'Añadir parada', 'destination', x, top, photo.actionsW + 60, 44, busy));
    }
    if (card && blocks.length === 0 && !photos.length && Number.isFinite(point.latitude)) {
        const label = card.request && !card.detail ? 'Consultando detalles en BMW…' :
            point.latitude.toFixed(5) + ', ' + point.longitude.toFixed(5);
        grid([{ value: label }], 'point');
    }

    state.placeScrollMax = Math.max(0, next - body.h);
    const scroll = state.placeOffset = inRange(state.placeOffset, state.placeScrollMax);
    const top = body.y - scroll, bottom = body.y + body.h;
    const gallery = blocks.find(item => item.id === 'gallery');
    state.placeGalleryVisible = !!(gallery && top + gallery.top < bottom && top + gallery.top + gallery.height > body.y);
    const website = blocks.find(item => item.id === 'website');
    state.placeWebsiteOffset = website && website.top;

    function region(id, rx, ry, rw, rh, disabled) {
        const start = Math.max(ry, body.y), end = Math.min(ry + rh, bottom);
        if (end - start >= Math.min(32, rh)) state.buttons.push({ id, x: rx, y: start, w: rw, h: end - start, disabled: !!disabled });
    }
    function action(id, label, glyph, ax, ay, aw, ah, disabled) {
        const ink = disabled ? c.secondary : c.actionInk;
        const surface = disabled ? c.card : c.action;
        cv.roundRect(ax, ay, aw, ah, 9, surface);
        if (state.focus === id) cv.strokeRoundRect(ax, ay, aw, ah, 9, 2, c.accent);
        icon(cv, glyph, ax + 22, ay + ah / 2, ink, surface, .74);
        text(label, ax + 26 + (aw - 26) / 2, ay + ah / 2 + 6, 18, ink, aw - 38, { align: 'center', font: 'bold' });
        region(id, ax, ay, aw, ah, disabled);
    }
    function headerControl(id, glyph, cx) {
        const cy = b.y + layout.placeHeader / 2, size = 44;
        if (state.focus === id) cv.roundRect(cx - size / 2, cy - size / 2, size, size, 9, c.action);
        icon(cv, glyph, cx, cy, c.ink, c.panel, .88);
        state.buttons.push({ id, x: cx - size / 2, y: cy - size / 2, w: size, h: size });
    }

    cv.roundRect(b.x + 2, b.y + 3, b.w, b.h, 12, [0, 0, 0, dark ? 70 : 36]);
    cv.roundRect(b.x, b.y, b.w, b.h, 12, c.panel);
    cv.strokeRoundRect(b.x, b.y, b.w, b.h, 12, 1, c.rule);
    const titleX = b.x + 52, titleY = b.y + 35, closeX = Math.min(b.x + b.w - 33, preconditioningButton.x - 34);
    const rating = info.rating;
    let titleRight = closeX - 27;
    if (rating) {
        const ratingWidth = cv.textWidth(rating, 21, { font: 'bold' });
        text(rating, titleRight, titleY, 21, c.ink, 174, { align: 'right', font: 'bold' });
        const sx = titleRight - ratingWidth - 14, sy = titleY - 7;
        for (let i = 0; i < star.length; i++) {
            const a = star[i], v = star[(i + 1) % star.length];
            cv.triangle([[sx, sy], [sx + a[0], sy + a[1]], [sx + v[0], sy + v[1]]], '#E7A417');
        }
        titleRight = sx - 20;
    }
    text(point.name || 'Lugar', titleX, titleY, 26, c.ink, titleRight - titleX);
    headerControl(card ? 'point-back' : 'back', 'back', b.x + 27);
    headerControl(card ? 'point-close' : 'close', 'close', closeX);
    cv.line(b.x + 1, body.y - 1, b.x + b.w - 1, body.y - 1, 1, c.rule);
    const endClip = clipBody(body);
    if (scroll < 38) text(category, x, top + 29, 19, c.accent, width);
    if (photoArea && top + 42 + photo.h > body.y) {
        const y = top + 42, heroW = actions.length ? photo.w : width;
        cv.roundRect(x, y, heroW, photo.h, 10, c.card);
        if (state.picture !== undefined) cv.image(state.picture, x, y, heroW, photo.h, 10);
        else {
            icon(cv, info.charger ? 'chargers' : 'destination', x + heroW / 2, y + photo.h / 2 - 7, c.secondary, c.card, 1.12);
            text(photos.length ? state.pictureFailed ? 'Foto no disponible' : 'Cargando foto…' : 'Sin fotos disponibles',
                x + heroW / 2, y + photo.h / 2 + 25, 16, c.secondary, heroW - 20, { align: 'center' });
        }
        if (photos.length > 1) region('place-photo', x, y, heroW, photo.h);
        if (state.focus === 'place-photo') cv.strokeRoundRect(x, y, heroW, photo.h, 10, 2, c.accent);
        if (state.picture !== undefined && (place.googlePictures || []).includes(photos[state.pictureIndex])) {
            cv.roundRect(x + 7, y + photo.h - 24, 88, 18, 4, [17, 26, 34, 195]);
            text('Google Maps', x + 12, y + photo.h - 11, 12, '#FFFFFF');
        }
        if (actions.length) {
            const spacing = 12, actionH = Math.min(48, Math.floor((photo.h - spacing * (actions.length - 1)) / actions.length));
            const offset = (photo.h - actionH * actions.length - spacing * (actions.length - 1)) / 2;
            actions.forEach(([id, label, glyph, disabled], i) =>
                action(id, label, glyph, right - photo.actionsW, y + offset + i * (actionH + spacing), photo.actionsW, actionH, disabled));
        }
    }
    for (const section of blocks) {
        const y = top + section.top;
        if (y < bottom && y + section.height > body.y) section.paint(y);
    }
    endClip();
    if (state.placeScrollMax) {
        const trackY = body.y + 5, trackH = body.h - 10;
        const handle = Math.max(36, trackH * body.h / next);
        cv.roundRect(right + 10, trackY, 5, trackH, 2, c.track);
        cv.roundRect(right + 10, trackY + (trackH - handle) * scroll / state.placeScrollMax, 5, handle, 2, c.thumb);
    }
}
module.exports = { drawPlacePanel };
