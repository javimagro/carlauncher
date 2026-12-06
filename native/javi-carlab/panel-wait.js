'use strict';

const { loadArtwork } = require('./drivehub-data');
const titleStyle = { align: 'center', font: 'bold' };
const cycleMs = 4000;
const pulseDurationMs = 2300;
const artwork = loadArtwork('aa-logo.rgba.gz');
const glintDirections = [28, 141, 259].map(degrees => {
    const angle = degrees * Math.PI / 180;
    return [Math.cos(angle), Math.sin(angle)];
});

function connectionAnimationActive(elapsed) {
    return elapsed !== undefined && elapsed % cycleMs < pulseDurationMs;
}

const clamp = (n) => Math.min(1, Math.max(0, n));
const easeOut = (p) => 1 - Math.pow(1 - p, 3);

function drawPanelWait(cv, box, elapsed, title, drawIcon) {
    const phase = elapsed === undefined ? pulseDurationMs : elapsed % cycleMs;
    const diameter = Math.min(276, box.h * 0.57, box.w * 0.7);
    const preferred = Math.min(38, box.h * 0.08);
    const font = Math.min(preferred, preferred * (box.w - 32) / cv.textWidth(title, preferred, titleStyle));
    const gap = 28;
    const x = box.x + box.w / 2;
    const y = box.y + (box.h - gap - font) / 2;
    const glint = Math.sin(Math.PI * clamp(phase / 1150));
    const glow = artwork('glow');
    cv.alpha(0.42 + 0.58 * glint);
    if (glow) cv.image(glow, x - diameter / 2, y - diameter / 2, diameter, diameter);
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
    const logo = !drawIcon && artwork('android-auto');
    const h = diameter * 0.44 * (0.9 + 0.1 * arrival);
    cv.alpha(0.56 + 0.44 * arrival);
    if (drawIcon) drawIcon(cv, x, y, h);
    else if (logo) {
        const w = h * logo.w / logo.h;
        cv.image(logo, x - w / 2, y - h / 2, w, h);
    }
    cv.alpha(1);
    cv.text(title, x, y + diameter / 2 + gap + font * 0.82, font, '#D5DFEB', titleStyle);
}
module.exports = { drawPanelWait, connectionAnimationActive };
