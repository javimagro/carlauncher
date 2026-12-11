'use strict';

const { map } = require('./drivehub-state');
const { reveal } = require('./panel-motion');
const layout = require('./navigation-layout');
const gap = 8;
const bmwFull = { height: 106, diameter: 68, extraRight: 21, extraBottom: 21, signGap: 82 };
const bmwCompact = { width: 184, height: 132, diameter: 48, extraRight: 16, extraBottom: 14, signGap: 61 };
const bmwStyle = box => box.w < 300 ? bmwCompact : bmwFull;
const labels = { fixed_speed_camera: 'Radar fijo', red_light_camera: 'Radar de semáforo', average_speed_camera: 'Radar de tramo' };

// Anchor to the controls. Camera movement and changes in map content cannot move the sign.
function bmwBox(ui, nav) {
    if (!ui) return null;
    const s = ui.state;
    if (s.panel === 'none') {
        const top = layout.upperStack(s, nav || s.nav || {});
        return { x: top.x, y: top.y + top.h + gap, w: top.w, h: bmwFull.height };
    }
    const panel = layout.panel(s), x = panel.x + panel.w + gap;
    const free = map.x + map.w - x - gap;
    const wide = free >= 300 + bmwFull.extraRight + 5;
    const style = wide ? bmwFull : bmwCompact;
    const w = Math.min(wide ? layout.searchWidth : bmwCompact.width, free - style.extraRight - 5);
    return w >= 165 ? { x, y: panel.y, w, h: style.height } : null;
}

function bmwRadarBounds(box) {
    const style = bmwStyle(box);
    return { x: box.x - 4, y: box.y - 2, w: box.w + style.extraRight + 9, h: box.h + style.extraBottom + 11 };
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
function drawBmwRadar(cv, alert, box, night, fraction = 1) {
    if (!box || fraction <= 0) return;
    const style = bmwStyle(box), small = style === bmwCompact;
    const { x, w, h } = box, { diameter, extraRight, extraBottom, signGap } = style;
    const bounds = bmwRadarBounds(box), y = box.y - (1 - fraction) * (bounds.h + 2);
    if (fraction < 1) cv.clip(bounds.x, bounds.y, bounds.w, bounds.h);
    const radius = 16, r = diameter / 2;
    for (const [spread, offset, alpha] of [[4, 4, 25], [2, 4, 30], [0, 3, 42]])
        cv.roundRect(x - spread, y + offset - spread, w + 2 * spread, h + 2 * spread,
            radius + spread, [14, 17, 26, alpha]);
    cv.card(x, y, w, h, radius, [[0, alert.speeding ? '#A63747' : night ? '#852D42' : '#9A3547'], [1, '#602133']]);
    cv.strokeRoundRect(x, y, w, h, radius, 1, [255, 242, 245, 40]);

    const currentX = x + w + extraRight - r, currentY = y + h + extraBottom - r;
    const limitX = currentX - signGap, limitY = y + (small ? 96 : h / 2);
    const textX = x + (small ? 52 : 75), titleSize = small ? 20 : 29;
    const textWidth = small ? w - 61 : limitX - r - textX - 18;
    const label = labels[alert.kind] || 'Radar', white = '#FFF8F9', bold = { font: 'bold' };
    pictogram(cv, alert.kind, x + (small ? 26 : 34), y + (small ? 36 : h / 2));
    cv.text(label, textX, y + (small ? 32 : 46),
        Math.min(titleSize, titleSize * textWidth / cv.textWidth(label, titleSize, bold)), white, bold);
    cv.text('a ' + alert.metres + ' m', textX, y + (small ? 57 : 78), small ? 18 : 24, '#F2DDE3');

    const centre = { align: 'center', font: 'bold' };
    if (Number.isFinite(alert.limit) && alert.limit > 0) {
        cv.circle(limitX, limitY, r, '#FFFFFF');
        cv.circle(limitX, limitY, r - 2, '#C72433');
        cv.circle(limitX, limitY, r - (small ? 6 : 8), '#FFFFFF');
        const label = String(alert.limit), size = small ? 24 : 34;
        const font = Math.min(size, size * (diameter - (small ? 15 : 19)) / cv.textWidth(label, size, centre));
        cv.text(label, limitX, limitY + font * .34, font, '#202B3A', centre);
    }
    if (Number.isFinite(alert.speed)) {
        for (const [spread, offset, alpha] of [[5, 4, 25], [3, 5, 34], [1, 3, 46]])
            cv.circle(currentX, currentY + offset, r + spread, [16, 25, 40, alpha]);
        cv.circle(currentX, currentY, r, '#14243A');
        cv.circle(currentX, currentY, r - (small ? 2 : 3), '#FFF8ED');
        const label = String(alert.speed), size = small ? 24 : 34;
        const font = Math.min(size, size * (diameter - 12) / cv.textWidth(label, size, centre));
        cv.text(label, currentX, currentY + (small ? 3 : 5), font, alert.speeding ? '#A02034' : '#17263C', centre);
        cv.text('km/h', currentX, currentY + (small ? 16 : 22), small ? 10 : 13,
            '#374963', { align: 'center', font: 'bold' });
    }
    if (fraction < 1) cv.noclip();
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

module.exports = { bmwBox, bmwRadarBounds, drawBmwRadar, createAlertMotion };
