'use strict';

const { mix, rgba } = require('./vendor/kit_canvas.js');
const mapGround = '#102839';
// ID8 widget pixels. Preserve the map projection within the wide composition.
const powerOffset = 40;
const batteryOffset = 41;
const composition = { x: 400, y: 143, w: 1320, h: 672 };
const mapHeight = composition.h - 10;
const mapViewportWidth = 1025;
const readingsShiftLeft = 200;
const weatherBleed = 26;
const mapArea = { x: composition.x, y: composition.y, w: mapViewportWidth - readingsShiftLeft, h: mapHeight };
const telemetry = { x: mapArea.x + mapArea.w - weatherBleed, y: 185, w: composition.w - mapArea.w + weatherBleed, h: 620 };
const readableWidth = 355 + weatherBleed;
const batteryBandEnd = 366 + batteryOffset;
const bands = [[0, 250], [250, batteryBandEnd - 250], [batteryBandEnd, telemetry.h - batteryBandEnd]];
// CarLauncher sizes its typography against the full composition, independently
// of the map crop. This renderer draws directly in the 2240 × 896 widget.
const widgetHeight = 896;
const size = (fraction) => Math.round(widgetHeight * fraction);
const textSize = (fraction) => size(fraction * .87);
const weatherTempSize = textSize(.102);
const scaleLeft = 6 + weatherBleed;
const scaleRight = readableWidth - 10;
const readingsX = (scaleLeft + scaleRight) / 2;
const scaleWidth = scaleRight - scaleLeft;
const weatherArtX = 114;
const weatherArtWidth = 225;
const weatherTextX = 251 + weatherBleed;
const rainColumnStart = Math.ceil(weatherArtX + weatherArtWidth / 2) + 8;
const foreground = '#f2f5f7';
const blue = '#79c9ec';
const green = '#7bd88f';
const yellow = '#f2cf6c';
const orange = '#ffa45b';
const red = '#ff6b73';
const preconditioningIconWidth = 41;
const centered = { align: 'center', font: 'cockpit-condensed' };
const bold = { align: 'center', font: 'cockpit-condensed-medium' };
const rainText = { font: 'cockpit-condensed' };
const groundRgb = rgba(mapGround).slice(0, 3);
const background = [0, 55, 108, 136, 136, 115, 66, 8, 0].map(alpha => groundRgb.concat(alpha));
const powerGround = rgba('#234359').slice(0, 3).concat(Math.round(255 * 0.7));
const text = (value, decimals = 0) => Number.isFinite(value)
    ? value.toFixed(decimals).replace('.', ',') : '–';

function fitText(cv, label, x, y, fontSize, color, opts, maximumWidth) {
    const fitted = Math.min(fontSize, fontSize * maximumWidth / cv.textWidth(label, fontSize, opts));
    cv.text(label, x, y, fitted, color, opts);
}

function preconditioningIcon(cv, x, y, color = blue, scale = 1) {
    const bodyWidth = (preconditioningIconWidth - 4) * scale;
    cv.strokeRoundRect(x, y, bodyWidth, 24 * scale, 3 * scale, 2 * scale, color);
    cv.fillRect(x + bodyWidth, y + 8 * scale, 4 * scale, 8 * scale, color);
    fanIcon(cv, x + 18 * scale, y + 12 * scale, color, scale);
}

function fanIcon(cv, cx, cy, color, scale) {
    const blade = [[-0.5, -2], [-3.7, -5.1], [-2.9, -8.1], [2.2, -7.2]];
    for (let i = 0; i < 3; i++) {
        const angle = i * 2 * Math.PI / 3;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        cv.quad(blade.map(([dx, dy]) => [cx + (dx * cos - dy * sin) * scale, cy + (dx * sin + dy * cos) * scale]), color);
    }
    cv.circle(cx, cy, 2.1 * scale, color);
}

function battery(cv, value, preconditioning) {
    const known = Number.isFinite(value);
    const tint = !known ? '#8da3b5' : value < 10 || value > 50 ? red :
        value < 25 || (value > 40 && value <= 45) ? yellow : value > 45 ? orange : green;
    const label = text(value) + ' °C';
    const fanGap = 10, temperatureGap = 24;
    const batteryWidth = 54, fanWidth = 38, rowCenterY = 287 + batteryOffset;
    const preconditioningSpace = preconditioning === true ? fanWidth + fanGap : 0;
    const iconWidth = preconditioningSpace + batteryWidth + temperatureGap;
    const maxLabelWidth = scaleWidth - iconWidth;
    const preferredSize = textSize(.072);
    const fontSize = Math.min(preferredSize, preferredSize * maxLabelWidth / cv.textWidth(label, preferredSize, bold));
    const labelWidth = cv.textWidth(label, fontSize, bold);
    const rowWidth = iconWidth + labelWidth;
    const left = readingsX - rowWidth / 2;
    const iconX = left + preconditioningSpace;
    const labelX = iconX + batteryWidth + temperatureGap;
    if (preconditioning === true) fanIcon(cv, left + fanWidth / 2, rowCenterY, blue, 2.3);
    const batteryTop = rowCenterY - 15;
    cv.strokeRoundRect(iconX, batteryTop, batteryWidth, 34, 4, 3, foreground);
    for (const terminal of [10, batteryWidth - 10]) {
        cv.fillRect(iconX + terminal - 3, batteryTop - 5, 6, 4, foreground);
        cv.line(iconX + terminal - 4, rowCenterY + 2, iconX + terminal + 4, rowCenterY + 2, 2, foreground);
    }
    cv.line(iconX + 10, rowCenterY - 2, iconX + 10, rowCenterY + 6, 2, foreground);
    cv.text(label, labelX + labelWidth / 2, rowCenterY + fontSize * .36, fontSize, tint, bold);

    const stops = [[0, red], [10, yellow], [25, green], [40, green], [45, yellow], [50, orange], [70, red]];
    const gaugeY = 347 + batteryOffset;
    const point = (t) => [scaleLeft + scaleWidth * t, gaugeY - 33 * Math.pow(t, 7)];
    for (let i = 0; i < 70; i++) {
        const upper = stops.findIndex(([temp]) => temp > i);
        const [start, from] = stops[upper - 1];
        const [end, to] = stops[upper];
        const color = known ? mix(from, to, (i - start) / (end - start)) : '#354c62';
        const [x0, y0] = point(i / 70), [x1, y1] = point((i + 1) / 70);
        const widening = Math.max(0, (i / 70 - .60) / .40);
        cv.line(x0, y0, x1, y1, 6 + 14 * widening ** 2, color);
    }
    if (known) {
        const [start] = point(25 / 70), [end] = point(40 / 70);
        cv.strokeRoundRect(start, gaugeY - 1, end - start, 8, 2, 1, '#57ab78');
        const [x, y] = point(Math.min(70, Math.max(0, value)) / 70);
        cv.line(x, y - 13, x, y + 13, 3, foreground);
    }
}

function rain(cv, left, top, width) {
    const cloud = [[7, 16], [5, 15], [4.6, 13], [5.2, 11.1], [6.6, 10.1],
        [6.9, 7.7], [8.7, 5.8], [11, 5], [13.4, 5.8], [15.6, 4.6],
        [18.3, 4.7], [20.4, 6], [21.6, 7.7], [21.8, 9.5], [24, 10.7],
        [24.9, 12.7], [24.1, 14.8], [21.5, 16], [7, 16]];
    const scale = width / 30;
    for (const path of [cloud, [[8, 20], [5, 25]], [[14, 20], [11, 25]], [[20, 20], [17, 25]]]) {
        for (let i = 1; i < path.length; i++) {
            const [x0, y0] = path[i - 1], [x1, y1] = path[i];
            cv.line(left + x0 * scale, top + y0 * scale, left + x1 * scale, top + y1 * scale, 2.3, blue);
        }
    }
}

function drawCockpitBackground(cv) {
    cv.clear([0, 0, 0, 0]);
    const leftInset = 40 + weatherBleed;
    cv.rampRect(leftInset + 2, 2, telemetry.w - leftInset - 4, telemetry.h - 4, 20, background);
    // The cockpit caches this surface. Feather the opacity at the joins
    // between weather, battery and power before drawing any readings.
    const stride = cv.w * 4;
    const horizontalOpacity = Array.from({ length: cv.w }, (_, x) => 0.24 + 0.76 * Math.max(0, Math.min(1, (x - weatherBleed) / 245)));
    for (let y = 0; y < cv.h; y++) {
        const batteryBlend = Math.max(0, Math.min(1, (y - 168) / 44));
        const powerBlend = Math.max(0, Math.min(1, (y - 332) / 58));
        const opacity = 0.62 + 0.10 * batteryBlend + 0.28 * powerBlend;
        const start = y * stride;
        for (let x = 0; x < cv.w; x++) {
            const alpha = start + x * 4 + 3;
            cv.d[alpha] = Math.round(cv.d[alpha] * opacity * horizontalOpacity[x]);
        }
    }
    // The power block has a 70% scrim of its own instead of stacking it on the common tint.
    cv.d.fill(0, (420 + powerOffset) * stride);
    cv.roundRect(scaleLeft - 4, 420 + powerOffset, scaleWidth + 8, 144, 14, powerGround);
}

function drawCockpitGround(cv) {
    cv.clear([0, 0, 0, 0]);
    cv.fillRect(0, 0, cv.w, cv.h, mapGround);
    const join = mapViewportWidth - mapArea.w + weatherBleed;
    for (let y = 0; y < cv.h; y++) {
        const bottom = Math.min(1, (cv.h - 1 - y) / 15);
        const top = Math.min(1, y / 12);
        for (let x = 0; x < cv.w; x++) {
            const t = Math.max(0, (x - readableWidth) / (cv.w - readableWidth - 1));
            const away = Math.max(0, Math.min(1, (x - join / 2) / (join / 2)));
            cv.d[(y * cv.w + x) * 4 + 3] =
                Math.round(255 * (1 - t * t * (3 - 2 * t)) * (1 - away * (1 - top)) * bottom * bottom * (3 - 2 * bottom));
        }
    }
}

function drawCockpit(cv, readings, weather, art) {
    const weatherWidth = 2 * (scaleRight - weatherTextX);
    if (weather) {
        if (weather.name) fitText(cv, weather.name.toUpperCase(), readingsX, 37,
            textSize(.048), foreground, centered, scaleWidth);
        const icon = art(weather.icon);
        if (icon) {
            const scale = Math.min(weatherArtWidth / icon.w, 210 / icon.h);
            const clouds = weather.icon === 'cloudy' || weather.icon === 'partly_cloudy_day' || weather.icon === 'partly_cloudy_night';
            const artWidth = icon.w * scale, artHeight = icon.h * scale * (clouds ? .85 : 1);
            cv.image(icon, weatherArtX - artWidth / 2, 142 - artHeight / 2, artWidth, artHeight);
        }
        fitText(cv, text(weather.temp) + '°', weatherTextX, 137, weatherTempSize, foreground, centered, weatherWidth);
        const probability = text(weather.probability) + '%';
        const iconWidth = 52, gap = 8, preferred = textSize(.06);
        const labelWidth = scaleRight - rainColumnStart - iconWidth - gap;
        const rainSize = Math.min(preferred, preferred * labelWidth / cv.textWidth(probability, preferred, rainText));
        const rainWidth = iconWidth + gap + cv.textWidth(probability, rainSize, rainText);
        const rainLeft = Math.max(rainColumnStart, Math.min(weatherTextX - rainWidth / 2, scaleRight - rainWidth));
        rain(cv, rainLeft, 164, iconWidth);
        cv.text(probability, rainLeft + iconWidth + gap, 203, rainSize, blue, rainText);
    } else {
        fitText(cv, '– °C', weatherTextX, 137, weatherTempSize, '#8da3b5', centered, weatherWidth);
    }
    battery(cv, readings.batteryTemperature, readings.preconditioning);
    const power = Math.abs(readings.power) < 0.05 ? 0 : readings.power;
    const powerColor = !Number.isFinite(power) ? foreground : power < 0 ? '#70c5f1' :
        power >= 80 ? '#e65059' : power >= 30 ? yellow : green;
    const powerText = text(power, Math.abs(power) < 10 ? 1 : 0).replace(/,0$/, '');
    fitText(cv, powerText + ' kW', readingsX, 488 + powerOffset, textSize(.0731), powerColor, bold, scaleWidth);
    cv.line(scaleLeft, 510 + powerOffset, scaleRight, 510 + powerOffset, size(.006), '#4b9de0');
    const unit = readings.trip.averageUnit || 'kWh/100 km';
    const average = text(readings.trip.average, 1) + ' ' + unit;
    fitText(cv, average, readingsX, 554 + powerOffset, textSize(.0561), '#ffffff', centered, scaleWidth);
}

module.exports = { mapGround, drawCockpitBackground, drawCockpitGround, drawCockpit, preconditioningIcon,
    composition, mapArea, mapViewportWidth, telemetry, bands };
