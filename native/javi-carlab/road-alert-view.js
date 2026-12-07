'use strict';

const { map } = require('./drivehub-state');
const { reveal } = require('./panel-motion');
const layout = require('./navigation-layout');
const gap = 8, full = { w: 378, h: 72 }, compact = { w: 184, h: 58 };
const labels = { fixed_speed_camera: 'Radar fijo', red_light_camera: 'Radar de semáforo', average_speed_camera: 'Radar de tramo' };

function intersects(a, b) {
    return a.x < b.x + b.w + gap && a.x + a.w + gap > b.x &&
        a.y < b.y + b.h + gap && a.y + a.h + gap > b.y;
}

// Prefer the left-hand stack under the maneuver. Every other candidate starts at
// an actual panel edge; opening a drawer can move the alert into the remaining map.
function bmwBox(ui) {
    if (!ui) return null;
    const s = ui.state, panel = layout.panel(s);
    const drawer = s.panel !== 'none';
    const buttons = (s.buttons || []).filter(b => !drawer || b.x < panel.x || b.y < panel.y ||
        b.x + b.w > panel.x + panel.w || b.y + b.h > panel.y + panel.h);
    const occupied = (s.roadAlertObstacles || []).concat(buttons);
    if (drawer) occupied.push(panel);
    const xs = Array.from(new Set([panel.x].concat(occupied.map(b => b.x + b.w + gap)))).sort((a, b) => a - b);
    const ys = Array.from(new Set([panel.y].concat(occupied.map(b => b.y + b.h + gap)))).sort((a, b) => a - b);
    for (const size of [full, compact]) {
        for (const x of xs) {
            if (x < panel.x || x + size.w + gap > map.x + map.w) continue;
            for (const y of ys) {
                if (y < panel.y || y + size.h + gap > map.y + map.h) continue;
                const box = { x, y, w: size.w, h: size.h };
                if (!occupied.some(b => intersects(box, b))) return box;
            }
        }
    }
    return null;
}

// AA exposes the video rectangle including phone-owned UI, not the bounds of
// individual widgets. Use existing margins first. Reserve space only for a full frame.
function projectionLayout(area, picture) {
    const top = picture.y - area.y, side = picture.x - area.x;
    if (side >= compact.w + 2 * gap) {
        const size = side >= full.w + 2 * gap ? full : compact;
        return { content: area, sign: { x: area.x + gap, y: picture.y + gap, w: size.w, h: size.h } };
    }
    const sign = { x: Math.max(area.x + gap, picture.x + gap), y: area.y + gap, w: full.w, h: full.h };
    if (area.w < sign.w + gap * 2 || area.h < sign.h + gap * 2) return { content: area };
    if (top >= full.h + 2 * gap) {
        sign.y = picture.y - gap - sign.h;
        return { content: area, sign };
    }
    const reserve = full.h + 2 * gap;
    return { content: { x: area.x, y: area.y + reserve, w: area.w, h: area.h - reserve }, sign };
}

function pictogram(cv, kind, x, y) {
    const ink = '#FFF8F8';
    if (kind === 'red_light_camera') {
        cv.strokeRoundRect(x - 8, y - 17, 16, 33, 6, 2, ink);
        for (const dy of [-10, 0, 10]) cv.circle(x, y + dy, 3, ink);
    } else if (kind === 'average_speed_camera') {
        for (const dx of [-9, 9]) {
            cv.strokeRoundRect(x + dx - 5, y - 13, 10, 8, 2, 2, ink);
            cv.line(x + dx, y - 5, x + dx, y + 10, 2, ink);
        }
        cv.line(x - 10, y + 8, x + 10, y + 8, 2, ink);
    } else {
        cv.strokeRoundRect(x - 15, y - 12, 26, 18, 4, 2, ink);
        cv.circle(x - 4, y - 3, 5, ink); cv.circle(x - 4, y - 3, 3, '#942032');
        cv.polyline([[x + 11, y - 7], [x + 17, y - 10], [x + 17, y + 3], [x + 11, y]], 2, ink);
        cv.line(x - 2, y + 6, x - 2, y + 15, 2, ink);
        cv.line(x - 9, y + 15, x + 5, y + 15, 2, ink);
    }
}
function drawSign(cv, alert, box, night) {
    if (!box) return;
    const { x, y, w, h } = box, small = w === compact.w, mid = y + h / 2;
    const label = labels[alert.kind] || 'Radar', limit = Number.isFinite(alert.limit) && alert.limit > 0;
    const white = '#FFF8F8', textX = x + (small ? 10 : 54);
    cv.roundRect(x + 2, y + 3, w, h, 11, [0, 0, 0, 85]);
    cv.card(x, y, w, h, 11, [[0, alert.speeding ? '#C72427' : night ? '#922333' : '#AC2937'], [1, '#761426']]);
    if (!small) pictogram(cv, alert.kind, x + 27, mid);
    const textWidth = small ? w - 19 - (limit ? 52 : 0) : w - 168;
    const font = { font: 'bold' }, titleSize = small ? 17 : 24;
    cv.text(label, textX, mid - 2, Math.min(titleSize, titleSize * textWidth / cv.textWidth(label, titleSize, font)), white, font);
    cv.text('A ' + alert.metres + ' m', textX, mid + (small ? 18 : 23), small ? 16 : 21, white);
    let cx = x + w - (small ? 28 : 33);
    const r = small ? 21 : 27;
    const centre = { align: 'center', font: 'bold' };
    if (limit) {
        cv.circle(cx, mid, r, '#FFFFFF'); cv.circle(cx, mid, r - 2, '#C72427'); cv.circle(cx, mid, r - 6, '#FFFFFF');
        cv.text(String(alert.limit), cx, mid + (small ? 6 : 8), small ? 18 : 23, '#17212C', centre);
        cx -= 58;
    }
    if (!small && Number.isFinite(alert.speed)) {
        cv.circle(cx, mid, 24, '#142231'); cv.circle(cx, mid, 22, '#FFFFFF');
        cv.text(String(alert.speed), cx, mid + 4, 20, alert.speeding ? '#B21929' : '#17212C', centre);
        cv.text('km/h', cx, mid + 16, 10, '#17212C', { align: 'center' });
    }
}

function createAlertMotion() {
    const animation = reveal(230);
    let shown;
    return {
        update(alert, now, blocked) {
            if (blocked) { this.reset(); return null; }
            if (alert) shown = alert;
            const fraction = animation.update(!!alert, now);
            if (!fraction && !alert && !animation.moving()) shown = undefined;
            return shown ? { alert: shown, fraction } : null;
        },
        moving: animation.moving,
        reset() { shown = undefined; animation.reset(); }
    };
}

function drawSlidingSign(cv, alert, box, night, fraction = 1) {
    if (!box || fraction <= 0) return;
    if (fraction >= 1) { drawSign(cv, alert, box, night); return; }
    cv.clip(box.x, box.y, box.w + 3, box.h + 4);
    drawSign(cv, alert, Object.assign({}, box, { y: box.y - (1 - fraction) * (box.h + 4) }), night);
    cv.noclip();
}

module.exports = { bmwBox, projectionLayout, drawSign, drawSlidingSign, createAlertMotion };
