'use strict';

// Google Maps on the measured MAIN profile. Sample the same regions at the new panel sizes.
const width = 1168;
const height = 580;
const arrowInk = [[-10, 0], [-3, 0], [8, 0], [-6, -6], [-6, 6], [-2, -10], [-2, 10]];
const arrowSpace = [[8, -9], [8, 8], [0, 8], [-11, -7]];
const closeInk = [[-8, -8], [8, 8], [-8, 8], [8, -8], [0, 0]];
const closeSpace = [[0, -9], [0, 9], [-9, 0], [9, 0]];

function shade(value, dark) { return dark ? 255 - value : value; }

function glyph(frame, x, y, ink, space, dark) {
    for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
            if (!space.every(([px, py]) => shade(frame(x + dx + px, y + dy + py), dark) >= 182)) continue;
            if (ink.filter(([px, py]) => shade(frame(x + dx + px, y + dy + py), dark) < 132).length >= ink.length - 1) return true;
        }
    }
    return false;
}

function divider(frame, y, left, right, dark) {
    const step = Math.floor((right - left) / 22);
    let count = 0, matched = 0;
    for (let x = left; x <= right; x += step) {
        const above = shade(frame(x, y - 4), dark);
        const below = shade(frame(x, y + 4), dark);
        const line = shade(frame(x, y), dark);
        if (above >= 185 && Math.abs(above - below) <= 9 && above - line >= 9 && above - line <= 45) matched++;
        count++;
    }
    return matched / count >= 0.80;
}

function searchRows(frame, dark) {
    // Dividers are thin and recur as the list scrolls. The keyboard may share one
    // divider and the same back arrow, so require three evenly spaced dividers.
    let lastY = -1000, gap = 0, run = 0;
    for (let y = 131; y <= 471; y++) {
        if (y - lastY < 5 || !divider(frame, y, 240, 1100, dark)) continue;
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
    const w = geometry.width, h = geometry.height;
    const reference = w === width && h === height;
    const scaled = (w === 1038 && (h === 512 || h === 564)) || (w === 1152 && h === 568) ||
        (w === 1072 && h === 528) || (w === 1026 && h === 558) ||
        (w === 1022 && h === 504) || (w === 920 && h === 500) ||
        (w === 966 && h === 476) || (w === 912 && h === 496) ||
        (w === 948 && h === 468) || (w === 840 && h === 456) || (w === 938 && h === 462) || (w === 984 && h === 534);
    if ((!reference && !scaled) || frame.length < w * h) return false;
    const pixel = reference ? (x, y) => frame[y * width + x] :
        (x, y) => frame[Math.floor((y + 0.5) * h / height) * w + Math.floor((x + 0.5) * w / width)];
    return [false, true].some(dark => {
        if (glyph(pixel, 54, 58, arrowInk, arrowSpace, dark) && searchRows(pixel, dark)) return true;
        return glyph(pixel, 123, 54, arrowInk, arrowSpace, dark) &&
            glyph(pixel, 491, 54, closeInk, closeSpace, dark) &&
            [88, 89, 90, 91].some(y => divider(pixel, y, 102, 497, dark)) &&
            [174, 175, 176, 177].some(y => divider(pixel, y, 102, 497, dark));
    });
}

function createListDetector(notify, schedule = setTimeout, cancel = clearTimeout) {
    let candidate, open = false;
    function setOpen(value) {
        if (open !== value) { open = value; notify(value); }
    }
    function reset() {
        if (candidate !== undefined) cancel(candidate);
        candidate = undefined;
        setOpen(false);
    }
    return {
        frame(bytes, geometry) {
            // Confirm the current picture even when Maps leaves it static.
            if (!listInFrame(bytes, geometry)) return reset();
            if (open) return;
            if (candidate !== undefined) {
                cancel(candidate);
                candidate = undefined;
                setOpen(true);
            } else {
                candidate = schedule(() => { candidate = undefined; setOpen(true); }, 180);
            }
        },
        reset
    };
}

module.exports = { createListDetector, listInFrame };
