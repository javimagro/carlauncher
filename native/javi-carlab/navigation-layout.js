'use strict';

const { map } = require('./drivehub-state');
const searchWidth = 420;
const searchHeight = 52, destinationsTop = 58, destinationRow = 57, destinationsPadding = 10, maneuverHeight = 88;
const toolbarLeft = map.x + 12, toolbarTop = map.y + 8;
// Carlinkit panel proportions, adapted to the 1038 x 468 logical map surface.
// Drawing, touch and camera padding share these bounds.
function panel(state) {
    const wide = state.keyboard || state.panel === 'detail', assistant = state.panel.indexOf('assistant') === 0;
    return { x: map.x + 78, y: map.y + 10,
        w: wide ? 744 : assistant ? 558 : state.panel === 'route' ? 380 : state.panel === 'suggestions' ? 440 : 420,
        h: map.h - 38 };
}
const settingRow = 40;
const powerAction = 'minimum-power:';
const minimumPowers = [0, 11, 22, 50, 100, 150, 200];
const powerRows = [minimumPowers.slice(0, 4), minimumPowers.slice(4)].map(row => row.map(kw => powerAction + kw));
let settingsHeight = 0;
const settingsItems = [
    { title: 'Navegación' },
    { title: 'Añadir paradas de carga', ids: ['pref:charging'] },
    { title: 'Utilizar peajes', ids: ['pref:tolls'] },
    { title: 'Utilizar autopistas', ids: ['pref:motorways'] },
    { title: 'Tema', ids: ['theme'] },
    { title: 'Mínimo al destino', ids: ['arrival-down', 'arrival-up'] },
    { title: 'Filtros de cargadores', gap: 20 },
    { title: 'Potencia mínima', caption: true, height: 30 },
    ...powerRows.map(ids => ({ ids, power: true, height: 48 })),
    { title: 'Puntos de interés', gap: 20 },
    { title: 'Cargadores', ids: ['pref:poi-charger'] },
    { title: 'Aparcamientos', ids: ['pref:poi-parking'] },
    { title: 'Gasolineras', ids: ['pref:poi-fuel'] },
    { title: 'Otros puntos de BMW', ids: ['pref:poi-poi'] },
    { title: 'Asistente', ids: ['assistant:settings'], gap: 20 }
].map(item => {
    const top = settingsHeight + (item.gap || 0), height = item.height || settingRow;
    settingsHeight = top + height;
    return Object.assign(item, { top, height });
});
function settingsBounds(state) {
    const { x, y, w, h } = panel(state);
    return { x: x + 12, y: y + 61, w: w - 24, h: h - 73 };
}
function settingsScroll(state, offset) {
    return Math.max(0, Math.min(settingsHeight - settingsBounds(state).h, offset || 0));
}
function viewport(state) {
    const box = panel(state), inset = state.panel !== 'none' && !state.keyboard ? box.x + box.w + 18 : map.x + 78;
    return { x: inset, y: map.y + 64, w: map.x + map.w - 20 - inset, h: map.h - 112 };
}
function keyboardBounds() {
    const x = map.x + 78, h = 244;
    return { x, y: map.y + map.h - h - 12, w: map.x + map.w - x - 12, h };
}
function eta() {
    const h = 150;
    return { x: toolbarLeft + 3.6, y: map.y + map.h - 16 - h, w: 334, h };
}
function etaTraffic(radar, vehicle) {
    const card = eta(), box = { x: card.x + card.w - 121, y: card.y - 99, w: 228, h: 122 };
    const overlaps = other => other && other.x < box.x + box.w + 6 && other.x + other.w + 6 > box.x &&
        other.y < box.y + box.h + 12 && other.y + other.h > box.y;
    if (overlaps(radar)) {
        box.x = radar.x + radar.w + 12;
        if (overlaps(vehicle)) box.x = Math.min(map.x + map.w - box.w - 12, vehicle.x + vehicle.w + 12);
    }
    return box;
}
function toolbar(guiding) {
    const buttons = 6, room = eta().y - toolbarTop - 8;
    const compact = guiding && buttons * 62 - 2 > room;
    const step = compact ? Math.min(55, Math.floor(room / buttons)) : 62;
    return { x: toolbarLeft + (compact ? 3 : 0), y: toolbarTop, size: step - (compact ? 1 : 2),
        step, inset: compact ? .6 : 3.6 };
}
function upperStack(state, nav) {
    const { x, y } = panel(state), count = nav.state !== 'active' ? (state.quickDestinations || []).length : 0;
    const h = nav.state === 'active' && nav.instruction ? maneuverHeight :
        count ? destinationsTop + count * destinationRow + destinationsPadding : searchHeight;
    return { x, y, w: searchWidth, h };
}
function pageSize(state) { return state.panel === 'route' ? 3 : state.panel === 'search' && state.searchKind === 'chargers' ? 2 : 4; }
function listBounds(state) {
    const b = panel(state);
    return { x: b.x + 12, y: b.y + 68, w: b.w - 32, h: b.h - 92 };
}
function visibleResults(state) {
    const list = state.controls && state.controls.results || [];
    const offset = Math.max(0, Math.min(state.offset, Math.max(0, list.length - pageSize(state))));
    return list.slice(offset, offset + pageSize(state)).map((item, i) => Object.assign({ number: offset + i + 1 }, item));
}
module.exports = { panel, viewport, keyboardBounds, eta, etaTraffic, toolbar, upperStack, pageSize, listBounds, visibleResults, searchWidth,
    searchHeight, destinationsTop, destinationRow, destinationsPadding, maneuverHeight,
    settingsItems, settingsBounds, settingsScroll, settingsHeight, minimumPowers, powerAction, powerRows };
