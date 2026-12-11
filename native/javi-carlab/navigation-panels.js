'use strict';

const { offset } = require('./panel-motion');

const { mix } = require('./vendor/kit_canvas');

const { map } = require('./drivehub-state');
const layout = require('./navigation-layout');
const scene = require('./navigation-scene');
const { pagesForPlace } = require('./navigation-poi');
const { poiGroupState } = require('./map-style');
const { icon } = require('./navigation-icons');
const assistantPanel = require('./assistant-panel');
const trafficLabels = { blocked: ['Corte', 'en ruta'], heavy: ['Tráfico', 'intenso'], slow: ['Tráfico', 'lento'],
    delay: ['Demora', 'en ruta'], queue: ['Retención', 'en ruta'], jam: ['Atasco', 'en ruta'], free: ['Tráfico', 'fluido'] };
const trafficContour = [
    [0, .51], [.015, .35], [.061, .22], [.129, .125], [.226, .068], [.337, .041],
    [.472, .022], [.612, .021], [.733, .041], [.84, .09], [.917, .168], [.969, .275],
    [.994, .41], [1, .541], [.977, .684], [.924, .811], [.843, .91], [.735, .969],
    [.613, .989], [.481, .979], [.353, .963], [.234, .939], [.133, .892], [.061, .798],
    [.016, .666]
];
const palettes = {
    day: { ground: '#E8EEF5', surface: '#F5F7FA', control: '#E6EDF5', card: '#F1F4F8', text: '#182A3E', secondary: '#506278', line: '#BDCBDC', accent: '#7F9FC6', selected: '#B9CEE8', primaryText: '#183D68', eta: '#426E1E', good: '#27623D', warn: '#885800', danger: '#A82E37' },
    night: { ground: '#101B2B', surface: '#1B2A3D', control: '#23354A', card: '#162437', text: '#F4F7FB', secondary: '#C7D4E1', line: '#3D5067', accent: '#8DC8FF', selected: '#245B86', primaryText: '#F4F7FB', eta: '#C9E59B', good: '#9ED4AE', warn: '#F6C57A', danger: '#FFADB6' }
};
const shorten = (s, n) => String(s || '').length > n ? String(s).slice(0, n - 1) + '…' : String(s || '');
const distance = (v) => Number.isFinite(v) ? (v / 1000).toFixed(1).replace('.', ',') + ' km' : '— km';
function duration(seconds) {
    if (!Number.isFinite(seconds)) return '— min';
    const n = Math.ceil(seconds / 60);
    return n >= 60 ? Math.floor(n / 60) + ' h y ' + n % 60 + ' min' : n + ' min';
}
function trafficBadge(cv, traffic) {
    const label = traffic && trafficLabels[traffic.detail || traffic.status];
    if (!label) return;
    const delay = traffic.delaySeconds ? '+' + duration(traffic.delaySeconds) : '';
    const { x, y, w, h } = layout.etaTraffic(), amber = '#FFCF76';
    function shape(spread, offset, colorAt) {
        const centre = [x + w / 2, y + h / 2 + offset], mid = colorAt(.5);
        const pts = trafficContour.map(([u, v]) => [x - spread + (w + 2 * spread) * u,
            y + offset - spread + (h + 2 * spread) * v]);
        const inks = trafficContour.map(p => colorAt(p[1]));
        for (let i = 0; i < pts.length; i++) {
            const j = (i + 1) % pts.length;
            cv.triangle([centre, pts[i], pts[j]], mid, inks[i], inks[j]);
        }
    }
    for (const [spread, offset, alpha] of [[6, 6, 10], [5, 5, 12], [4, 4, 14], [3, 4, 17], [2, 3, 21], [0, 2, 24]]) {
        const shadow = [11, 24, 43, alpha];
        shape(spread, offset, () => shadow);
    }
    shape(0, 0, t => mix('#223C58', '#101E34', t));
    const cx = x + 30, cy = y + (delay ? 36 : 41);
    if (traffic.status === 'free') {
        cv.polyline([[cx - 9, cy], [cx - 3, cy + 6], [cx + 11, cy - 8]], 3, '#A6DFC0');
    } else {
        cv.triangle([[cx, cy - 14], [cx - 15, cy + 12], [cx + 15, cy + 12]], amber);
        cv.line(cx, cy - 5, cx, cy + 2, 2.5, '#1A2C44');
        cv.circle(cx, cy + 6, 1.5, '#1A2C44');
    }
    const left = x + 55, title = y + (delay ? 23 : 36), bold = { font: 'bold' };
    cv.text(label[0], left, title, 16, '#F5F8FF', bold);
    cv.text(label[1], left, title + 16, 15, '#F5F8FF');
    if (delay) {
        const width = w - 38;
        const size = Math.min(24, 24 * width / cv.textWidth(delay, 24, bold));
        const delayX = Math.min(left, x + w - 18 - cv.textWidth(delay, size, bold));
        cv.text(delay, delayX, y + 66, size, amber, bold);
    }
}
function searchMessage(data, busy, chargers, parking) {
    if (data.status === 'error') {
        if (data.error === 'BMW_CHARGER_CATEGORY') return 'BMW no ha facilitado la categoría de cargadores';
        if (data.error === 'BMW_PARKING_CATEGORY') return 'BMW no ha facilitado la categoría de aparcamientos';
        if (/INVALID_POSITION|BAD_LOCATION/.test(data.error)) return 'BMW no dispone de una posición válida para buscar';
        if (data.error === 'BMW_SEARCH_TIMEOUT') return 'BMW no ha enviado resultados';
        if (data.error === 'BMW_LIST_NOT_RECEIVED') return 'BMW encontró lugares, pero no se recibió la lista';
        if (data.error === 'BMW_LIST_DESTROYED') return 'BMW ha cerrado la lista de resultados';
        return 'No se ha podido completar la búsqueda en BMW';
    }
    if (busy || data.status === 'loading') return ({ session: 'Conectando con la búsqueda de BMW…', location: 'Obteniendo la posición del coche…',
        configuration: 'Preparando la búsqueda en BMW…', categories: 'Consultando las categorías de BMW…', view: 'Abriendo la lista de resultados…', results: 'Esperando los resultados de BMW…' })[data.searchPhase] || 'Buscando en BMW Maps…';
    return chargers ? 'No se han encontrado cargadores en la zona' :
        parking ? 'No se han encontrado aparcamientos en la zona' : 'No se ha encontrado ningún destino';
}
function searchVisible(state, nav) {
    return state.panel === 'none' && (nav.state !== 'active' || !nav.instruction);
}
function controls(cv, ui, nav, now = Date.now(), part) {
    const s = ui.state, data = s.controls || {}, p = palettes[s.theme === 'auto' ? nav.theme === 'day' ? 'day' : 'night' : s.theme];
    const busy = s.pending || data.busy, b = layout.panel(s), x = b.x, y = b.y, w = b.w, h = b.h;
    const day = p === palettes.day;
    s.buttons = [];
    function raised(xx, yy, width, height, radius, color) {
        cv.roundRect(xx + 1, yy + 3, width, height, radius, [0, 0, 0, day ? 35 : 74]);
        cv.card(xx, yy, width, height, radius, [
            [0, mix(color, day ? '#FFFFFF' : p.accent, day ? .44 : .15)],
            [1, mix(color, day ? p.accent : '#081420', day ? .17 : .27)]
        ]);
    }
    function text(value, xx, yy, size, color, max, bold) {
        let label = String(value || ''); const opts = bold ? { font: 'bold' } : {};
        if (max) while (label.length > 1 && cv.textWidth(label, size, opts) > max) label = label.replace(/…$/, '').slice(0, -1) + '…';
        cv.text(label, xx, yy, size, color || p.text, opts);
    }
    function wrap(value, xx, yy, width, size, color, lines) {
        const words = String(value || '').split(' '); let line = '', n = 0;
        while (words.length && n < (lines || 3)) {
            const next = words[0];
            if (line && cv.textWidth(line + ' ' + next, size) > width) { text(line, xx, yy + n++ * (size + 7), size, color, width); line = ''; }
            else { line += (line ? ' ' : '') + words.shift(); }
        }
        if (line) text(line + (words.length ? '…' : ''), xx, yy + n * (size + 7), size, color, width);
    }
    function focusDot(xx, yy) {
        cv.circle(xx, yy, 3.5, day ? p.primaryText : p.accent);
    }
    function button(id, label, xx, yy, ww, hh, opts) {
        opts = opts || {};
        s.buttons.push({ id, x: xx, y: yy, w: ww, h: hh, disabled: !!opts.disabled });
        if (opts.option) {
            const start = opts.option === 'start';
            const size = opts.size || 20, center = yy + hh / 2;
            const focused = !opts.disabled && s.focus === id;
            const emphasized = focused || opts.primary;
            const ink = opts.disabled ? mix(p.secondary, p.surface, .35) : emphasized ? (day ? p.primaryText : p.accent) : p.text;
            if (start) {
                if (focused) focusDot(xx + 5, center);
                text(label, xx + 17, center + size * .35, size, ink, ww - (opts.next ? 45 : 24), emphasized);
                if (opts.next) icon(cv, 'next', xx + ww - 12, center, ink, p.surface, .8);
            } else {
                const mid = xx + ww / 2;
                cv.text(label, mid, center + size * .35, size, ink, { align: 'center', font: emphasized ? 'bold' : undefined });
                if (focused) focusDot(mid, yy + 4);
                if (opts.primary) cv.roundRect(mid - 8, yy + hh - 3, 16, 2, 1, ink);
            }
            return;
        }
        const surface = opts.circle ? (day ? '#FFFFFF' : p.control) : opts.field ? p.surface : opts.card ? p.card : opts.primary ? p.selected : opts.flat ? p.surface : p.control;
        const inset = opts.circleInset || 0;
        const radius = opts.circle ? hh / 2 - inset : 10;
        if (opts.field) {
            const shade = day ? '#97AAC1' : '#09121E';
            cv.card(xx, yy, ww, hh, radius, [
                [0, mix(surface, shade, .55)],
                [.24, mix(surface, shade, .18)],
                [1, mix(surface, day ? '#FFFFFF' : p.accent, day ? .55 : .08)]
            ]);
            cv.strokeRoundRect(xx, yy, ww, hh, radius, 1, p.line);
        } else if (opts.flat || opts.disabled) cv.roundRect(xx + inset, yy + inset, ww - 2 * inset, hh - 2 * inset, radius, surface);
        else raised(xx + inset, yy + inset, ww - 2 * inset, hh - 2 * inset, radius, surface);
        if (opts.card) cv.strokeRoundRect(xx, yy, ww, hh, 10, 1, p.line);
        if (s.focus === id) cv.strokeRoundRect(xx + inset, yy + inset, ww - 2 * inset, hh - 2 * inset, radius, 3, p.accent);
        const ink = opts.disabled ? p.secondary : opts.primary ? p.primaryText : p.text;
        if (opts.icon) icon(cv, opts.icon, xx + ww / 2, yy + hh / 2, ink, surface, opts.scale || 1);
        else {
            const size = opts.size || 20;
            let name = String(label); while (cv.textWidth(name, size) > ww - 16 && name.length > 1) name = name.replace(/…$/, '').slice(0, -1) + '…';
            cv.text(name, xx + ww / 2, yy + hh / 2 + size * .35, size, ink, { align: 'center' });
        }
    }
    function row(id, title, yy, glyph, sub, disabled) {
        button(id, '', x + 12, yy, w - 24, 54, { flat: true, disabled });
        if (glyph) icon(cv, glyph, x + 34, yy + 27, p.text, p.surface, .85);
        text(title, x + (glyph ? 60 : 20), yy + (sub ? 24 : 34), 20, p.text, w - 104);
        if (sub) text(sub, x + 60, yy + 45, 15, p.secondary, w - 104);
        icon(cv, 'next', x + w - 30, yy + 27, p.secondary, p.surface, .8);
    }
    function headerButton(id, glyph, xx, yy, size, scale = 1) {
        button(id, '', xx, yy, size, size, { circle: true, flat: true, icon: glyph, scale: scale * .9 });
    }
    function header(title) {
        const right = x + w;
        raised(x, y, w, h, 13, p.surface);
        headerButton('back', 'back', x + 10, y + 8, 46);
        text(title, x + 68, y + 39, 22, p.text, right - x - 130, true);
        headerButton('close', 'close', right - 56, y + 8, 46);
    }
    function destinationRows(suggestions, width) {
        if (!suggestions.length) return;
        raised(x, y + layout.destinationsTop, width, suggestions.length * layout.destinationRow + layout.destinationsPadding, 12, p.surface);
        suggestions.forEach((suggestion, i) => {
            const yy = y + layout.destinationsTop + 5 + i * layout.destinationRow, hasDistance = Number.isFinite(suggestion.metres);
            button('suggestion:' + i, '', x + 5, yy, width - 10, 53, { card: true, disabled: busy });
            icon(cv, 'destination', x + 30, yy + 26, p.secondary, p.card, .8);
            text(suggestion.name, x + 54, yy + 33, 20, p.text, width - (hasDistance ? 163 : 71), true);
            if (hasDistance) cv.text(distance(suggestion.metres), x + width - 17, yy + 33, 16, p.secondary, { align: 'right' });
        });
    }
    function paging(length, count) {
        s.offset = Math.max(0, Math.min(s.offset, Math.max(0, length - count)));
        if (length > count) {
            const top = y + 70, track = h - 132, thumb = Math.max(28, track * count / length);
            cv.roundRect(x + w - 10, top, 4, track, 2, p.line);
            cv.roundRect(x + w - 10, top + (track - thumb) * s.offset / (length - count), 4, thumb, 2, p.accent);
        }
        text(length ? (s.offset + 1) + '–' + Math.min(length, s.offset + count) + ' de ' + length : '', x + 18, y + h - 20, 16, p.secondary);
        if (length > count) {
            button('page-up', '', x + w - 110, y + h - 49, 44, 44, { icon: 'page-up', disabled: !s.offset });
            button('page-down', '', x + w - 60, y + h - 49, 44, 44, { icon: 'page-down', disabled: s.offset + count >= length });
        }
    }
    function list() {
        const chargers = s.searchKind === 'chargers', parking = s.searchKind === 'parking', results = layout.searchResults(s), count = layout.pageSize(s);
        const filter = s.chargeSearch;
        paging(results.length, count);
        if (results.length && filter && filter.pending)
            text('Comprobando más cargadores en OSM…', x + 121, y + h - 20, 15, p.secondary, w - 252);
        if (!results.length) {
            icon(cv, chargers ? 'chargers' : parking ? 'parking' : 'search', x + w / 2, y + 133, p.secondary, p.surface, 1.4);
            const limit = filter && filter.threshold + ' kW';
            const message = filter && filter.hasCandidates && !busy ?
                filter.pending ? 'Comprobando la potencia en OpenStreetMap…' :
                    filter.unavailable ? 'No se ha podido completar la comprobación de potencia en OSM' :
                        'OSM no confirma ningún cargador por encima de ' + limit :
                searchMessage(data, busy, chargers, parking);
            wrap(message, x + 28, y + 190, w - 56, 21, p.secondary);
            return;
        }
        results.slice(s.offset, s.offset + count).forEach((item, i) => {
            const yy = y + 68 + i * (chargers ? 156 : 78), hh = chargers ? 146 : 70;
            button('result:' + item.id, '', x + 12, yy, w - 32, hh, { card: true, disabled: busy });
            cv.circle(x + 34, yy + 26, 13, p.selected);
            cv.text(String(s.offset + i + 1), x + 34, yy + 32, 18, p.primaryText, { align: 'center' });
            text(item.name, x + 57, yy + 32, 21, p.text, w - 104, true);
            icon(cv, 'next', x + w - 38, yy + 28, p.secondary, p.surface, .8);
            text(distance(item.metres) + ' · línea recta', x + 24, yy + 62, 17, p.secondary, w - 62);
            if (chargers) {
                cv.line(x + 24, yy + 75, x + w - 38, yy + 75, 1, p.line);
                const lines = item.details || [];
                if (lines.length) lines.slice(0, 2).forEach((line, k) => text(line, x + 24, yy + 102 + k * 26, 18, p.text, w - 64));
                else text(item.positionState === 'pending' ? 'Consultando la ficha BMW…' : 'Sin información adicional de BMW',
                    x + 24, yy + 111, 17, p.secondary, w - 64);
            }
        });
    }
    function keyboard() {
        const { searchWidth } = layout;
        button('query', '', x, y, searchWidth, 52, { field: true });
        icon(cv, 'search', x + 27, y + 26, p.secondary, p.surface, .86);
        headerButton('back', 'back', x + searchWidth + 8, y + 3, 46);
        headerButton('close', 'close', x + searchWidth + 62, y + 3, 46);
        const textWidth = searchWidth - 68, size = 23;
        let first = 0;
        while (first < s.cursor && cv.textWidth(s.query.slice(first, s.cursor), size) > textWidth - 4) first++;
        cv.clip(x + 53, y + 4, textWidth, 44);
        text(s.query.slice(first) || 'Dirección, ciudad o lugar',
            x + 53, y + 33, size, s.query ? p.text : p.secondary);
        const caret = x + 53 + cv.textWidth(s.query.slice(first, s.cursor), size);
        cv.line(caret, y + 13, caret, y + 39, 2, p.accent);
        cv.noclip();

        const rows = s.keyboardNumbers ? ['1234567890', '-/.,:;()@&', 'ÁÉÍÓÚÜÑ?!'] : ['QWERTYUIOP', 'ASDFGHJKLÑ', 'ZXCVBNM'];
        const actions = [
            ['numbers', s.keyboardNumbers ? 'ABC' : '123', 2],
            ['clear', 'Vaciar', 2],
            ['cursor-left', '', 1, { icon: 'back', scale: .8 }],
            ['cursor-right', '', 1, { icon: 'next', scale: .8 }],
            ['key: ', 'Espacio', 6],
            ['erase', 'Borrar', 2],
            ['keyboard-done', 'Listo', 2, { primary: true, disabled: busy || !s.query.trim() }]
        ];
        keyboardSurface(rows, actions, 'key:');
    }
    function keyboardSurface(rows, actions, prefix, disabled) {
        const keys = layout.keyboardBounds(), gap = 8, margin = 12, keyHeight = 48;
        raised(keys.x, keys.y, keys.w, keys.h, 12, p.surface);
        const columns = Math.max.apply(null, rows.map(row => row.length));
        const width = (keys.w - 2 * margin - (columns - 1) * gap) / columns;
        rows.forEach((letters, row) => {
            const start = keys.x + (keys.w - letters.length * (width + gap) + gap) / 2;
            letters.split('').forEach((key, col) => button(prefix + key, key, start + col * (width + gap),
                keys.y + margin + row * (keyHeight + gap), width, keyHeight, { disabled }));
        });
        const units = actions.reduce((total, action) => total + action[2], 0);
        const unit = (keys.w - 2 * margin - (actions.length - 1) * gap) / units;
        let left = keys.x + margin;
        for (const [id, label, units, opts] of actions) {
            button(id, label, left, keys.y + keys.h - margin - keyHeight, units * unit, keyHeight,
                Object.assign({ disabled }, opts));
            left += units * unit + gap;
        }
    }
    function tabs(items, xx, yy, ww) {
        cv.roundRect(xx, yy, ww, 48, 12, p.ground);
        const width = (ww - 10) / items.length;
        items.forEach(([id, label, selected, disabled], i) => button(id, label, xx + 4 + i * (width + 2), yy + 4, width, 40,
            { primary: selected, flat: !selected, size: 19, disabled }));
    }
    function savedDestinations() {
        const favorites = s.savedTab === 'favorites', entries = favorites ? s.favorites : s.recent;
        const left = x + 12, full = w - 24, rowWidth = entries.length > 4 ? full - 8 : full;
        tabs([['saved-recent', 'Recientes', !favorites], ['saved-favorites', 'Favoritos', favorites]], left, y + 67, full);
        paging(entries.length, 4);
        const glyph = favorites ? 'save-destination' : 'search';
        entries.slice(s.offset, s.offset + 4).forEach((entry, i) => {
            const id = (favorites ? 'favorite:' : 'history:') + (s.offset + i), yy = y + 129 + i * 59;
            button(id, '', left, yy, rowWidth, 51, { card: true });
            cv.roundRect(left + 9, yy + 8, 35, 35, 9, p.ground);
            icon(cv, glyph, left + 26.5, yy + 25.5, p.primaryText, p.ground, .68);
            text(favorites ? entry.name : entry, left + 55, yy + 32, 21, p.text, rowWidth - 94, true);
            icon(cv, 'next', left + rowWidth - 19, yy + 25.5, p.secondary, p.card, .75);
        });
        if (!entries.length) {
            icon(cv, glyph, left + 20, y + 153, p.secondary, p.surface, .95);
            wrap(favorites ? 'Guarda un destino desde su ficha.' : 'Aquí aparecerán tus búsquedas recientes.',
                left + 50, y + 160, full - 68, 20, p.secondary);
        }
    }
    function detail() {
        const selected = s.placeDetail || data.selected || {}, charger = selected.type === 'charger';
        text(charger ? 'Estación de carga' : 'Información del lugar', x + 20, y + 94, 18, p.secondary);
        wrap(selected.name, x + 20, y + 128, 450, 28, p.text, 2);
        const actionX = x + w - 234;
        button(s.addingStop ? 'add-stop' : 'route', s.addingStop ? 'Añadir a la ruta' : 'Cómo llegar', actionX, y + 76, 214, 54, { primary: true, disabled: busy || !selected.address });
        const saved = selected.address && s.favorites.some((f) => JSON.stringify(f.address) === JSON.stringify(selected.address));
        button('save-destination', saved ? 'Quitar de favoritos' : 'Guardar favorito', actionX, y + 140, 214, 50, { disabled: !selected.address, size: 19 });
        if (!s.addingStop) button('add-stop', 'Añadir parada', actionX, y + 200, 214, 50, { disabled: busy || !(data.stops || []).length });
        cv.line(x + 20, y + 184, actionX - 24, y + 184, 1, p.line);
        const pages = pagesForPlace(selected, 3);
        const page = Math.min(s.detailPage || 0, pages.length - 1);
        text(pages[page].review ? 'Reseñas' : 'Información', x + 20, y + 218, 21, p.text, 440, true);
        if (pages.length > 1) button('detail-page', 'Detalles ' + (page + 1) + '/' + pages.length, actionX,
            y + (s.picture !== undefined ? 402 : 291), 214, 44, { size: 18 });
        if (s.picture !== undefined) {
            cv.image(s.picture, actionX, y + 255, 214, 120);
            if (selected.pictures && selected.pictures.length > 1) button('place-photo',
                'Foto ' + (s.pictureIndex + 1) + '/' + selected.pictures.length, actionX + 108, y + 333, 106, 42, { size: 17 });
        } else if (selected.pictures && selected.pictures.length > 1) {
            button('place-photo', 'Cambiar foto', actionX, y + 349, 214, 44, { size: 18 });
        }
        const pageContent = pages[page], factsWidth = actionX - x - 45;
        if (pageContent.review) showReview(pageContent.review, x + 20, y + 248, factsWidth, 3);
        else if (pageContent.facts.length) pageContent.facts.forEach((v, i) => text(v, x + 20, y + 248 + i * 26, 18, p.secondary, factsWidth));
        else text('Sin información adicional de BMW', x + 20, y + 248, 18, p.secondary);
        if (s.picture !== undefined && (selected.googlePictures || []).includes((selected.pictures || [])[s.pictureIndex]))
            text('Google Maps', actionX, y + 392, 14, p.secondary);
        if (selected.phone) text('Teléfono: ' + selected.phone, x + 20, y + 352, 19, p.text, factsWidth);
        if (Number.isFinite(selected.latitude)) text(selected.latitude.toFixed(5) + ', ' + selected.longitude.toFixed(5), x + 20, y + 380, 17, p.secondary);
        if ((selected.reviews || []).length) button('detail-reviews', 'Reseñas', x + 317, y + 374, 135, 44, { size: 18 });
    }
    function route() {
        const active = !data.plan && nav.state === 'active' && !scene.switching(s);
        const final = active && (nav.destinations || []).find(d => d.final);
        const segments = nav.segments || [];
        const stops = data.plan ? data.stops || [] : active && segments.length ? segments : scene.stops(s);
        const plan = data.plan || final || {};
        const arrival = active && nav.energy && nav.energy.source === 'bmw' ? nav.energy.destinationSoc : null;
        if (s.routePage === 'battery') {
            text('Batería mínima al llegar', x + 20, y + 85, 22, p.text, w - 40);
            cv.text(s.preferences.arrival + '%', x + w / 2, y + 151, 54, p.text, { align: 'center' });
            button('arrival-down', '−', x + 64, y + 173, 96, 50); button('arrival-up', '+', x + w - 160, y + 173, 96, 50);
            text('Potencia mínima', x + 20, y + 253, 19, p.text, w - 40);
            layout.powerRows.forEach((ids, i) => powerOptions(ids, x + 20, y + 267 + i * 48, w - 40));
            button('recalculate', 'Aplicar', x + 20, y + h - 64, w - 40, 50, { primary: true, disabled: busy || !stops.length });
        } else {
            const itinerary = scene.itinerary(s);
            const chargeMessages = { planning: 'Buscando cargadores en la ruta…', ready: 'Parada de carga propuesta',
                safe: 'No hace falta parar a cargar', unavailable: 'Plan de carga no disponible', 'no-stop': 'Sin cargador compatible verificado' };
            const msg = chargeMessages[plan.chargeStatus] || (busy && !active ? 'Calculando ruta…' : '');
            const count = 3;
            s.offset = Math.max(0, Math.min(s.offset, Math.max(0, itinerary.length - count)));
            button('route-page:stops', duration(plan.seconds) + ' · ' + distance(plan.metres), x + 12, y + 62, w - 24, 43, { flat: true });
            text(msg || (Number.isFinite(arrival) ? 'Batería al llegar: ' + arrival + ' %' : ''), x + 20, y + 124, 17,
                ['unavailable', 'no-stop'].includes(plan.chargeStatus) ? p.warn : p.secondary, w - 40);
            for (const [i, k] of itinerary.slice(s.offset, s.offset + count).entries()) {
                const yy = y + 134 + i * 58;
                if (i < Math.min(count - 1, itinerary.length - s.offset - 1)) cv.line(x + 33, yy + 28, x + 33, yy + 72, 2, p.line);
                button(k.action, '', x + 12, yy, w - 24, 52, { primary: s.routeFocus === k.action, flat: s.routeFocus !== k.action,
                    disabled: !Number.isFinite(k.latitude) });
                if (k.kind === 'origin') { cv.circle(x + 33, yy + 25, 8, p.accent); cv.circle(x + 33, yy + 25, 4, p.surface); }
                else icon(cv, k.kind === 'charge' ? 'chargers' : 'destination', x + 33, yy + 25, k.kind === 'destination' ? p.danger : p.text, p.surface, .72);
                text(k.name, x + 55, yy + 21, 20, p.text, w - 75, true);
                const label = { origin: 'Origen', charge: 'Parada de carga', destination: 'Destino', number: 'Parada intermedia' }[k.kind];
                const soc = Number.isFinite(k.arrivalSoc) ? k.arrivalSoc : k.kind === 'destination' ? arrival : null;
                text(k.completed ? 'Parada completada' : [Number.isFinite(soc) ? 'Llegada ' + soc + ' %' : label,
                    Number.isFinite(k.chargeSeconds) && duration(k.chargeSeconds)].filter(Boolean).join(' · '), x + 55, yy + 42, 16, p.secondary, w - 75);
            }
            if (s.routeFocus && !s.pointCard) {
                const v = layout.viewport(s);
                button('fit', 'Ver ruta', v.x + v.w - 118, v.y + v.h - 40, 108, 40, { size: 17 });
            }
            button('route-page:battery', s.preferences.arrival + ' % mín.', x + 14, y + h - 112, 137, 42, { size: 17 });
            if (itinerary.length > count) {
                button('page-up', '', x + w - 106, y + h - 112, 42, 42, { icon: 'page-up', disabled: !s.offset });
                button('page-down', '', x + w - 58, y + h - 112, 42, 42, { icon: 'page-down', disabled: s.offset + count >= itinerary.length });
            }
            button('add-stop-search', 'Añadir parada', x + 14, y + h - 62, 160, 50, { disabled: busy || !stops.length });
            if (active) button('center', 'Seguir guiado', x + 184, y + h - 62, w - 198, 50, { primary: true });
            else button('start', plan.replacement ? 'Cambiar parada' : 'Iniciar', x + 184, y + h - 62, w - 198, 50,
                { primary: true, disabled: busy || !data.plan || data.status !== 'preview' });
        }
    }
    function showReview(review, left, top, wide, lines) {
        text(review.author + ' · ' + review.rating + '/5 · Google Maps', left, top, 17, p.secondary, wide, true);
        wrap(review.body, left, top + 25, wide, 18, p.text, lines);
    }
    function routePoint() {
        const card = s.pointCard, point = card.point, d = s.placeDetail || card.detail || {};
        const left = x + 20, wide = w - 40, top = y + 71;
        const photo = s.picture !== undefined;
        const label = { origin: 'Origen del trayecto', charge: 'Estación de carga', destination: 'Destino', number: 'Parada intermedia' };
        const facts = (d.details && d.details.length ? d.details : point.details || []).slice();
        if (d.phone) facts.push('Teléfono · ' + d.phone);
        if (Number.isFinite(point.powerKw) && !facts.some(fact => /\bkw\b/i.test(fact))) facts.unshift('Potencia · ' + point.powerKw + ' kW');
        const pages = pagesForPlace(Object.assign({}, d, { details: facts }), 4);
        const page = Math.min(card.page, pages.length - 1);
        card.pages = pages.length;
        card.reviewPage = pages.findIndex(item => item.review);
        wrap(point.name, left, top + 23, wide, 24, p.text, 2);
        text(point.categoryLabel || label[point.kind], left, top + 76, 18, p.secondary, wide);
        if (pages[page].review) showReview(pages[page].review, left, top + 104, wide, 3);
        else if (pages[page].facts.length) {
            pages[page].facts.forEach((value, i) =>
                text(value, left, top + 104 + 24 * i, 18, p.text, wide));
        } else {
            const status = card.request && !card.detail || d.status === 'loading' ? 'Consultando detalles en BMW…' :
                d.status === 'unavailable' ? 'BMW no ha facilitado más detalles' :
                    point.poiId ? 'Sin información adicional de BMW' : point.latitude.toFixed(5) + ', ' + point.longitude.toFixed(5);
            text(status, left, top + 104, 18, p.secondary, wide);
        }
        if (photo) {
            cv.image(s.picture, left + 52, top + 188, 236, 94);
            if ((d.googlePictures || []).includes((d.pictures || [])[s.pictureIndex]))
                text('Google Maps', left + 58, top + 294, 13, p.secondary);
        }
        if (pages.length > 1) button('point-page', 'Detalles ' + (page + 1) + '/' + pages.length, left, y + h - 63, 135, 44, { size: 17 });
        if (card.reviewPage >= 0) button('point-reviews', 'Reseñas', left + 140, y + h - 63, 83, 44, { size: 16 });
        if (d.pictures && d.pictures.length > 1) button('place-photo', 'Foto ' + (s.pictureIndex + 1) + '/' + d.pictures.length,
            left + wide - 115, y + h - 63, 115, 44, { size: 17 });
    }
    function powerOptions(ids, left, top, width, prefix = '') {
        const gap = 8, keyWidth = (width - 3 * gap) / 4;
        ids.forEach((id, i) => {
            const kw = Number(id.slice(layout.powerAction.length)), xx = left + i * (keyWidth + gap);
            const selected = kw === s.preferences.minPower;
            button(id, kw ? prefix + kw + ' kW' : 'Todos', xx, top, keyWidth, 40,
                { primary: selected, option: !!prefix, size: prefix ? 16 : 17 });
            if (selected) cv.strokeRoundRect(xx + 2, top + 2, keyWidth - 4, 36, 8, 2, p.primaryText);
        });
    }
    function settings() {
        const bounds = layout.settingsBounds(s), offset = layout.settingsScroll(s, s.settingsOffset);
        const left = bounds.x + 14, right = bounds.x + bounds.w - 14, bottom = bounds.y + bounds.h;
        const buttonsBefore = s.buttons.length;
        if (part !== 'panel') cv.clip(bounds.x, bounds.y, bounds.w, bounds.h);
        layout.settingsItems.forEach(item => {
            const { title, ids, height } = item, top = bounds.y + item.top - offset;
            if (top + height <= bounds.y || top >= bottom ||
                part === 'panel' && (top < bounds.y || top + height > bottom)) return;
            if (!ids) {
                text(title, left, top + 22, 20, p.text, right - left, true);
                return;
            }
            if (item.power) {
                powerOptions(ids, bounds.x, top + 1, bounds.w, '> ');
                return;
            }
            const id = ids[0], centerY = top + height / 2, baseline = centerY + 6;
            const focused = ids.includes(s.focus);
            if (id === 'assistant:settings') {
                button(id, title, bounds.x, top, bounds.w - 8, height,
                    { option: 'start', size: 18, next: true, disabled: !ui.assistant });
                return;
            }
            if (item.group || id.startsWith('pref:')) {
                const trackWidth = 54, trackHeight = 28, trackX = right - trackWidth;
                const trackY = centerY - trackHeight / 2, min = trackX + 14, max = right - 14;
                const status = item.group ? poiGroupState(item.group, s.preferences) :
                    s.preferences[id.slice(5)] ? 'on' : 'off';
                const drag = s.preferenceDrag && s.preferenceDrag.id === id;
                const thumb = drag ? Math.max(min, Math.min(max, drag.x)) :
                    status === 'on' ? max : status === 'mixed' ? (min + max) / 2 : min;
                const track = status === 'on' ? p.accent : p.line;
                s.buttons.push({ id, x: bounds.x, y: top, w: bounds.w, h: height, disabled: false, toggle: true });
                if (focused) focusDot(bounds.x + 4, centerY);
                text(title, left, baseline, 18, p.text, trackX - left - 12, focused);
                cv.roundRect(trackX, trackY, trackWidth, trackHeight, 14, track);
                cv.circle(thumb, centerY, 9.5, status === 'on' ? '#FFFFFF' : p.secondary);
                if (status === 'mixed' && !drag) cv.line(thumb - 4, centerY, thumb + 4, centerY, 2, p.surface);
                return;
            }
            text(title, left, baseline, 18, p.text, right - left - 146);
            if (id === 'arrival-down') {
                button(id, '−', right - 126, centerY - 17, 36, 34, { option: true });
                cv.text(s.preferences.arrival + '%', right - 64, baseline, 18, p.text, { align: 'center' });
                button('arrival-up', '+', right - 36, centerY - 17, 36, 34, { option: true });
                return;
            }
            const theme = { auto: 'Automático', day: 'Diurno', night: 'Nocturno' }[s.theme];
            button(id, theme, right - 130, centerY - 17, 130, 34, { option: true, size: 17 });
        });
        if (part !== 'panel') cv.noclip();
        s.buttons = s.buttons.slice(0, buttonsBefore).concat(s.buttons.slice(buttonsBefore)
            .filter(b => b.y >= bounds.y && b.y + b.h <= bottom));
        const total = layout.settingsHeight;
        if (total > bounds.h) {
            const thumb = bounds.h * bounds.h / total;
            cv.roundRect(x + w - 9, bounds.y, 3, bounds.h, 1.5, p.line);
            cv.roundRect(x + w - 9, bounds.y + offset * (bounds.h - thumb) / (total - bounds.h), 3, thumb, 1.5, p.accent);
        }
    }
    function etaPanel() {
        const { x: start, y: top, w: width, h: height } = layout.eta();
        const radius = 15, left = start + 19, right = start + width - 12;
        const divider = day ? [78, 105, 142, 62] : [161, 185, 218, 66];
        const green = day ? '#13751D' : p.eta;
        cv.roundRect(start - 4, top + 1, width + 8, height + 8, radius + 4, [12, 27, 47, day ? 10 : 24]);
        cv.roundRect(start - 2, top + 1, width + 4, height + 5, radius + 2, [12, 27, 47, day ? 18 : 34]);
        cv.roundRect(start, top + 2, width, height + 1, radius, [12, 27, 47, day ? 22 : 52]);
        cv.card(start, top, width, height, radius, day ?
            [[0, '#FAFCFF'], [.12, '#F1F5FC'], [.78, '#EEF2FA'], [1, '#E2E9F4']] :
            [[0, '#283C53'], [.12, '#213247'], [.78, '#213247'], [1, '#192A3F']]);
        const final = (nav.destinations || []).find((d) => d.final);
        const seconds = final && final.seconds, metres = final && final.metres;
        const soc = nav.energy && nav.energy.source === 'bmw' ? nav.energy.destinationSoc : null;
        const remaining = duration(seconds);
        const remainingWidth = (nav.traffic ? layout.etaTrafficBounds().x - 12 : right) - left;
        const remainingSize = Math.min(31, 31 * remainingWidth / cv.textWidth(remaining, 31));
        text(remaining, left, top + 34, remainingSize, green);
        const arrival = Number.isFinite(seconds) ? new Date((nav.at || now) + seconds * 1000) : null;
        const clock = arrival ? ('0' + arrival.getHours()).slice(-2) + ':' + ('0' + arrival.getMinutes()).slice(-2) : '—:—';
        const hasSoc = Number.isFinite(soc);
        const fields = [
            ['Llegada', clock],
            ['Distancia', (Number.isFinite(metres) ? Math.round(metres / 1000) : '—') + ' km'],
            ['Batería', hasSoc ? soc + ' %' : '—']
        ];
        const columnWidth = (right - left) / 3, valueY = top + 89, size = 23;
        fields.forEach(([label, value], i) => {
            const edge = left + i * columnWidth, xx = edge + (i ? 8 : 0);
            if (i) cv.fillRect(edge, top + 52, 1, 39, divider);
            text(label, xx, top + 64, 16, p.secondary);
            const battery = i === 2 && hasSoc;
            const iconSpace = battery ? 30 : 0;
            const max = edge + columnWidth - xx - 6 - iconSpace;
            const fontSize = Math.min(size, size * max / cv.textWidth(value, size));
            if (battery) {
                const by = valueY - 15;
                cv.strokeRoundRect(xx, by, 23, 14, 3, 2, green);
                cv.roundRect(xx + 23, by + 4, 3, 6, 1, green);
                const fill = 17 * soc / 100;
                if (fill > 0) cv.roundRect(xx + 3, by + 3, fill, 8, Math.min(1.5, fill / 2), day ? '#69B629' : green);
            }
            text(value, xx + iconSpace, valueY, fontSize, p.text);
        });
        const dividerY = top + 100, actionCenterY = (dividerY + 1 + top + height) / 2;
        cv.fillRect(left, dividerY, right - left, 1, divider);
        const gap = 10, ww = (right - left - 2 * gap) / 3, yy = top + 96, hh = 46;
        [['stop', 'close'], ['add-stop-search', 'circle-plus'], ['route-panel', 'info']].forEach(([id, glyph], i) => {
            const xx = left + i * (ww + gap), disabled = id !== 'stop' && !!busy;
            s.buttons.push({ id, x: xx, y: yy, w: ww, h: hh, disabled });
            if (i) cv.fillRect(xx - gap / 2, actionCenterY - 12.5, 1, 25, divider);
            if (!disabled && s.focus === id) cv.roundRect(xx, actionCenterY - 18, ww, 36, 9, p.selected);
            icon(cv, glyph, xx + ww / 2, actionCenterY, disabled ? p.secondary : i ? p.text : p.danger, p.card, 38 / 36);
        });
        trafficBadge(cv, nav.traffic);
    }
    // Separate circles, in reference order; unavailable BMW features stay disabled.
    const ready = ui.tiles.status().ready;
    const voice = typeof s.voiceGuidance === 'boolean' ? s.voiceGuidance : nav.presentation && nav.presentation.options.voiceGuidanceEnabled;
    const showSearch = searchVisible(s, nav);
    if (part !== 'panel') {
        const orientationIcon = { perspective: 'camera-triangle', heading: 'center', north: 'camera-north' }[s.orientation];
        const toolbar = [['settings', 'settings'], ['audio', voice === false ? 'audio-muted' : 'audio'],
            ['chargers', 'chargers'], ['recent', 'recent'], ['orientation', orientationIcon], ['assistant', 'assistant']];
        const { x: toolbarX, y: toolbarY, size: buttonSize, step, inset } = layout.toolbar(nav.state === 'active');
        toolbar.forEach((a, i) =>
            button(a[0], '', toolbarX, toolbarY + i * step, buttonSize, buttonSize,
                { circle: true, circleInset: inset, icon: a[1], scale: .79 * Math.min(1, buttonSize / 54),
                disabled: a[0] === 'audio' && (typeof voice !== 'boolean' || busy || typeof s.voiceGuidance === 'boolean') ||
                    a[0] === 'assistant' && !ui.assistant }));
    }
    if (part === 'toolbar') return p;
    if (s.panel === 'none') {
        if (ui.assistant) assistantPanel.drawIndicator(cv, ui.assistant.state, map.x + map.w - 116, map.y + map.h / 2 - 22, now, p);
        if (showSearch) {
            const { searchWidth } = layout;
            const voiceWidth = 54, micX = x + searchWidth - voiceWidth;
            button('search', '', x, y, searchWidth, layout.searchHeight, { field: true });
            s.buttons[s.buttons.length - 1].w -= voiceWidth;
            icon(cv, 'search', x + 27, y + 26, p.secondary, p.surface, .86);
            text('Buscar destino o lugar', x + 53, y + 33, 23, p.text);
            s.buttons.push({ id: 'search-voice', x: micX, y, w: voiceWidth, h: layout.searchHeight, disabled: !ui.assistant });
            icon(cv, 'assistant', micX + voiceWidth / 2, y + 26, ui.assistant ? p.text : p.secondary, p.surface, .9);
            if (nav.state !== 'active') destinationRows(s.quickDestinations, searchWidth);
        }
        if (ready && ui.canRecenter()) {
            const box = layout.recenter(s, nav);
            button('center', 'Centrar', box.x, box.y, box.w, box.h, { size: 19 });
        }
        if (nav.state === 'active') {
            const turn = nav.instruction;
            if (turn) {
                const labels = { LEFT: 'Gira a la izquierda', RIGHT: 'Gira a la derecha', STRAIGHT_ON: 'Continúa recto', SLIGHT_LEFT: 'Mantente a la izquierda', SLIGHT_RIGHT: 'Mantente a la derecha', HARD_LEFT: 'Giro cerrado a la izquierda', HARD_RIGHT: 'Giro cerrado a la derecha',
                    UTURN_LEFT: 'Cambio de sentido a la izquierda', UTURN_RIGHT: 'Cambio de sentido a la derecha' };
                const width = layout.searchWidth;
                cv.roundRect(x, y, width, layout.maneuverHeight, 12, '#008A92');
                const exitHint = { SLIGHT_LEFT: 'Toma la salida a la izquierda', SLIGHT_RIGHT: 'Toma la salida a la derecha' };
                const heading = turn.kind === 'destinationManeuver' ? (turn.charging ? 'Llegada al cargador' : 'Llegada al destino') :
                    turn.kind === 'roundabout' ? 'Rotonda · salida ' + (turn.exit || '—') :
                    turn.highwayExit ? exitHint[turn.direction] || 'Toma la salida' : labels[turn.direction] || 'Continúa por la ruta';
                text(heading, x + 18, y + 34, 23, '#FFFFFF', width - 36, true);
                const status = { AVAILABLE: 'Disponible', SCARCE: 'Disponibilidad limitada', UNAVAILABLE: 'Sin disponibilidad' };
                const plugs = { TYPE1: 'Tipo 1', TYPE2: 'Tipo 2', COMBO1: 'CCS1', COMBO2: 'CCS2', GBT_AC: 'GB/T AC', GBT_DC: 'GB/T DC', CHADEMO: 'CHAdeMO' };
                const chargingLine = turn.charging && [status[turn.charging.availability]].concat(turn.charging.plugs.map(v => plugs[v])).filter(Boolean).join(' · ');
                const remaining = turn.metres == null ? '' : turn.metres < 1000 ? turn.metres + ' m' : distance(turn.metres);
                const right = x + width - 18;
                const reserve = remaining ? cv.textWidth(remaining, 20) + 12 : 0;
                text(chargingLine || turn.road, x + 18, y + 65, 20, '#FFFFFF', width - 36 - reserve);
                if (remaining) cv.text(remaining, right, y + 65, 20, '#FFFFFF', { align: 'right' });
            }
            etaPanel();
        }
    } else if (s.panel === 'suggestions') {
        button('query', 'Buscar destino o lugar', x, y, w - 54, 52, { field: true });
        destinationRows(s.suggestions, w);
        headerButton('close', 'close', x + w - 52, y, 52, .86);
    } else if (s.panel === 'search' && s.keyboard) {
        keyboard();
    } else {
        const searchTitle = { chargers: 'Estaciones de carga', parking: 'Aparcamientos' }[s.searchKind];
        const titles = { search: searchTitle || s.query || 'Resultados', detail: 'Información del lugar', route: s.routePage === 'battery' ? 'Batería al llegar' : 'Itinerario', settings: 'Ajustes de navegación', recent: 'Destinos guardados', stop: 'Finalizar navegación' };
        Object.assign(titles, { settings: 'Ajustes', 'assistant-settings': 'Configurar asistente', 'assistant-edit': 'Clave API', 'assistant-voices': 'Voces del asistente' });
        if (s.pointCard && (s.panel === 'route' || s.panel === 'map-place')) {
            raised(x, y, w, h, 12, p.surface);
            headerButton('point-back', 'back', x + 10, y + 8, 48);
            text('Información del lugar', x + 69, y + 39, 23, p.text, w - 91, true);
            routePoint();
            return p;
        }
        header(titles[s.panel] || 'Navegación');
        if (s.panel === 'search') list();
        else if (s.panel === 'detail') detail();
        else if (s.panel === 'route') route();
        else if (s.panel === 'settings') settings();
        else if (s.panel.indexOf('assistant') === 0 && ui.assistant)
            assistantPanel.draw({ ui, x, y, w, p, text, wrap, button, tabs, keyboardSurface, cv });
        else if (s.panel === 'recent') savedDestinations();
        else if (s.panel === 'stop') {
            wrap('¿Finalizar el guiado de BMW Maps?', x + 24, y + 132, w - 48, 25, p.text);
            button('confirm-stop', 'Finalizar ruta', x + 24, y + 232, w - 48, 54, { primary: true, disabled: busy });
            button('back', 'Continuar', x + 24, y + 298, w - 48, 54);
        }
    }
    return p;
}
function paintControls(cv, ui, nav, now) {
    const s = ui.state;
    const detail = s.panel === 'detail' || s.panel === 'route' && !!s.pointCard;
    const slide = s.panel === 'settings' || s.panel === 'search' && ['chargers', 'parking'].includes(s.searchKind);
    const variant = s.panel === 'search' ? s.searchKind + ':' + s.keyboard :
        s.panel === 'route' ? detail ? 'point' : s.routePage : s.panel === 'none' ? nav.state === 'active' : '';
    const key = s.panel + ':' + variant;
    const transition = ui.drawerMotion && ui.drawerMotion.update({
        key, detail, slide, state: Object.assign({}, s, { pointCard: s.pointCard && Object.assign({}, s.pointCard) }), nav
    }, now);
    if (ui.prunePictures) ui.prunePictures();
    if (!transition) return controls(cv, ui, nav, now);
    const { previous, t } = transition;
    controls(cv, ui, nav, now, 'toolbar');
    const toolbar = s.buttons;
    const left = layout.panel(s).x - 3;
    const surface = (state) => state.panel === 'none' ? map : { x: left, y: map.y, w: map.x + map.w - left, h: map.h };
    function layer(owner, source, alpha, dx) {
        if (alpha <= 0) return;
        const clip = surface(owner.state);
        cv.clip(clip.x, clip.y, clip.w, clip.h);
        cv.alpha(alpha);
        controls(offset(cv, dx, 0), owner, source, now, 'panel');
        cv.alpha(1);
        cv.noclip();
    }
    const outgoingSlides = previous.detail || previous.slide && !detail;
    const incomingSlides = detail || slide && !previous.detail;
    const wasSearchVisible = searchVisible(previous.state, previous.nav);
    const isSearchVisible = searchVisible(s, nav);
    let outgoing = t, incoming = t;
    if (wasSearchVisible !== isSearchVisible) {
        const boundary = wasSearchVisible ? .4 : .6;
        outgoing = Math.min(1, t / boundary);
        incoming = Math.max(0, (t - boundary) / (1 - boundary));
    }
    layer(Object.assign({}, ui, { state: previous.state }), previous.nav, 1 - outgoing, outgoingSlides ? -118 * outgoing : 0);
    const dx = incomingSlides ? -118 * (1 - incoming) : 0;
    s.buttons = [];
    layer(ui, nav, incoming, dx);
    const clip = surface(s);
    s.buttons = toolbar.concat(s.buttons.map(b => Object.assign({}, b, { x: b.x + dx }))
        .filter(b => b.x >= clip.x && b.x + b.w <= clip.x + clip.w));
}
module.exports = { controls, paintControls, palettes, shorten, searchMessage, distance, duration };
