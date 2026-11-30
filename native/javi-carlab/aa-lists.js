'use strict';

// Google Maps on the measured MAIN profile. Other layouts retain DriveHub input.
const width = 1168;
const height = 580;
const arrowInk = [[-10, 0], [-3, 0], [8, 0], [-6, -6], [-6, 6], [-2, -10], [-2, 10]];
const arrowSpace = [[8, -9], [8, 8], [0, 8], [-11, -7]];
const closeInk = [[-8, -8], [8, 8], [-8, 8], [8, -8], [0, 0]];
const closeSpace = [[0, -9], [0, 9], [-9, 0], [9, 0]];

function glyph(frame, x, y, ink, space) {
    for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
            const base = (y + dy) * width + x + dx;
            if (!space.every(([px, py]) => frame[base + py * width + px] >= 182)) continue;
            if (ink.filter(([px, py]) => frame[base + py * width + px] < 132).length >= ink.length - 1) return true;
        }
    }
    return false;
}

function divider(frame, y, left, right) {
    const middle = y * width;
    const step = Math.floor((right - left) / 22);
    let count = 0, matched = 0;
    for (let x = left; x <= right; x += step) {
        const above = frame[middle + x - 4 * width];
        const below = frame[middle + x + 4 * width];
        const line = frame[middle + x];
        if (above >= 185 && Math.abs(above - below) <= 9 && above - line >= 9 && above - line <= 45) matched++;
        count++;
    }
    return matched / count >= 0.80;
}

function searchRows(frame) {
    // Dividers are thin and recur as the list scrolls. The keyboard may share one
    // divider and the same back arrow, so require three evenly spaced dividers.
    let lastY = -1000, gap = 0, run = 0;
    for (let y = 131; y <= 471; y++) {
        if (y - lastY < 5 || !divider(frame, y, 240, 1100)) continue;
        const nextGap = y - lastY;
        if (nextGap < 68 || nextGap > 133) run = 1;
        else run = Math.abs(nextGap - gap) <= 14 ? run + 1 : 2;
        if (run >= 3) return true;
        lastY = y;
        gap = nextGap;
    }
    return false;
}

function listInFrame(frame, geometry) {
    if (geometry.width !== width || geometry.height !== height || frame.length < width * height) return false;
    if (glyph(frame, 54, 58, arrowInk, arrowSpace) && searchRows(frame)) return true;
    return glyph(frame, 123, 54, arrowInk, arrowSpace) &&
        glyph(frame, 491, 54, closeInk, closeSpace) &&
        [88, 89, 90, 91].some(y => divider(frame, y, 102, 497)) &&
        [174, 175, 176, 177].some(y => divider(frame, y, 102, 497));
}

function createListDetector(notify) {
    let candidate = false, open = false;
    return {
        frame(bytes, geometry) {
            // Evaluate published frames so a transition never precedes the video.
            const detected = listInFrame(bytes, geometry);
            if (open !== detected && (!detected || candidate)) {
                open = detected;
                notify(open);
            }
            candidate = detected;
        },
        reset() {
            candidate = false;
            if (open) { open = false; notify(false); }
        }
    };
}

module.exports = { createListDetector, listInFrame };
