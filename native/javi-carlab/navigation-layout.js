'use strict';

const { map } = require('./drivehub-state');
const { poiGroups } = require('./map-style');
const searchWidth = 420;
const searchHeight = 52, destinationsTop = 58, destinationRow = 57, destinationsPadding = 10, maneuverHeight = 88;
const toolbarLeft = map.x + 12, toolbarTop = map.y + 8, toolbarInset = 5.1;
// Carlinkit panel proportions, adapted to the 1038 x 468 logical map surface.
// Drawing, touch and camera padding share these bounds.
function isPlacePanel(state) {
    return state.panel === 'detail' || state.panel === 'map-place' || state.panel === 'route' && !!state.pointCard;
}
const placeHeader = 54;
function panel(state) {
    const place = isPlacePanel(state), assistant = state.panel.indexOf('assistant') === 0;
    const y = map.y + 10;
    return { x: map.x + 78, y,
        w: place ? map.w - 92 : state.keyboard ? 744 : assistant ? 558 : state.panel === 'route' ? 380 : state.panel === 'suggestions' ? 440 : 420,
        h: state.panel === 'assistant-edit' ? Math.min(190, keyboardBounds().y - y - 12) : map.h - 38 };
}
const settingRow = 50;
const powerAction = 'minimum-power:', poiGroupAction = 'poi-group:';
const minimumPowers = [0, 11, 22, 50, 100, 150, 200];
const powerRows = [minimumPowers.slice(0, 4), minimumPowers.slice(4)].map(row => row.map(kw => powerAction + kw));
let settingsHeight = 0;
const settingsItems = [
    { title: 'Navegación', height: 30 },
    { title: 'Añadir paradas de carga', ids: ['pref:charging'] },
    { title: 'Utilizar peajes', ids: ['pref:tolls'] },
    { title: 'Utilizar autopistas', ids: ['pref:motorways'] },
    { title: 'Tema', ids: ['theme'] },
    { title: 'Mínimo al destino', ids: ['arrival-down', 'arrival-up'] },
    { title: 'Filtros de cargadores', gap: 24, height: 32 },
    ...powerRows.map(ids => ({ ids, power: true, height: 42 })),
    { title: 'Asistente', ids: ['assistant:settings'], gap: 24 },
    { title: 'Puntos de interés', gap: 24, height: 32 },
    ...poiGroups.map(group => ({ title: group.title, ids: [poiGroupAction + group.id], group }))
].map(item => {
    const gap = item.gap === undefined ? (item.ids ? 9 : 0) : item.gap;
    const top = settingsHeight + gap, height = item.height || settingRow;
    settingsHeight = top + height;
    return Object.assign(item, { top, height });
});
function settingsBounds(state) {
    const { x, y, w, h } = panel(state);
    return { x: x + 16, y: y + 64, w: w - 38, h: h - 80 };
}
function settingsScroll(state, offset) {
    return Math.max(0, Math.min(settingsHeight - settingsBounds(state).h, offset || 0));
}
function placeBody(state) {
    const b = panel(state);
    return { x: b.x + 17, y: b.y + placeHeader, w: b.w - 42, h: b.h - placeHeader - 10 };
}
function placePhoto(state) {
    const body = placeBody(state), actionsW = Math.round(body.w * .175);
    return { w: body.w - actionsW - 13, h: Math.round(panel(state).h * .31), actionsW };
}
function viewport(state) {
    const box = panel(state), inset = state.panel !== 'none' && !state.keyboard && !isPlacePanel(state) ? box.x + box.w + 18 : map.x + 78;
    return { x: inset, y: map.y + 64, w: map.x + map.w - 20 - inset, h: map.h - 112 };
}
function keyboardBounds() {
    const x = map.x + 78, h = 244;
    return { x, y: map.y + map.h - h - 12, w: map.x + map.w - x - 12, h };
}
function eta() {
    const h = 150;
    return { x: toolbarLeft + toolbarInset, y: map.y + map.h - 16 - h, w: 334, h };
}
function etaTraffic() {
    const card = eta();
    return { x: card.x + card.w - 94, y: card.y - 46, w: 158, h: 81 };
}
function etaTrafficBounds() {
    const badge = etaTraffic();
    return { x: badge.x - 6, y: badge.y, w: badge.w + 12, h: badge.h + 12 };
}
function recenter(state, nav) {
    const view = viewport(state), right = view.x + view.w;
    const guiding = nav.state === 'active', arrival = eta();
    const left = guiding ? arrival.x + arrival.w : view.x;
    const x = guiding && state.follow && nav.currentRoad ? right - 140 : (left + right) / 2 - 70;
    return { x, y: map.y + map.h - 62, w: 140, h: 44 };
}
function toolbar(guiding) {
    const buttons = 6, room = eta().y - toolbarTop - 8;
    const compact = guiding && buttons * 62 - 2 > room;
    const step = compact ? Math.min(55, Math.floor(room / buttons)) : 62;
    const align = compact ? 3 : 0;
    return { x: toolbarLeft + align, y: toolbarTop, size: step - (compact ? 1 : 2),
        step, inset: toolbarInset - align };
}
function upperStack(state, nav) {
    const { x, y } = panel(state), count = nav.state !== 'active' ? (state.quickDestinations || []).length : 0;
    const h = nav.state === 'active' && nav.instruction ? maneuverHeight :
        count ? destinationsTop + count * destinationRow + destinationsPadding : searchHeight;
    return { x, y, w: searchWidth, h };
}
function mapOverlays(state, nav = state.nav || {}) {
    const overlays = [];
    if (state.panel === 'none') {
        overlays.push(upperStack(state, nav));
        if (nav.state === 'active') {
            overlays.push(eta());
            if (nav.traffic) overlays.push(etaTrafficBounds());
        }
    }
    if (state.keyboard) overlays.push(keyboardBounds());
    return overlays;
}
function pageSize(state) { return state.panel === 'route' ? 3 : state.panel === 'search' && state.searchKind === 'chargers' ? 2 : 4; }
function listBounds(state) {
    const b = panel(state);
    return { x: b.x + 12, y: b.y + 68, w: b.w - 32, h: b.h - 92 };
}
function searchResults(state) {
    return state.chargeSearch ? state.chargeSearch.results : state.controls && state.controls.results || [];
}
function visibleResults(state) {
    const list = searchResults(state);
    const offset = Math.max(0, Math.min(state.offset, Math.max(0, list.length - pageSize(state))));
    return list.slice(offset, offset + pageSize(state)).map((item, i) => Object.assign({ number: offset + i + 1 }, item));
}
module.exports = { panel, isPlacePanel, placeBody, placePhoto, placeHeader, viewport, keyboardBounds, eta, etaTraffic, etaTrafficBounds, recenter, mapOverlays, toolbar, upperStack, pageSize, listBounds, searchResults, visibleResults, searchWidth,
    searchHeight, destinationsTop, destinationRow, destinationsPadding, maneuverHeight,
    settingsItems, settingsBounds, settingsScroll, settingsHeight, minimumPowers, powerAction, powerRows, poiGroupAction };
