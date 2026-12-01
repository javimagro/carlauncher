'use strict';

const { mix } = require('./vendor/kit_canvas.js');
// ID8 widget pixels. Let the maps extend into the normal layout's margins,
// and keep all readings in the intersection with the narrower M layout.
const composition = { x: 400, y: 143, w: 1130, h: 622 };
const mapArea = { x: composition.x, y: composition.y, w: Math.round(composition.w * .69), h: composition.h };
const telemetry = { x: mapArea.x + mapArea.w, y: 185, w: composition.w - mapArea.w, h: 515 };
const bands = [[0, 226], [226, 130], [356, 159]];
const size = (fraction) => Math.round(composition.h * fraction);
const weatherArtX = Math.round(telemetry.w * .25);
const weatherTextX = Math.round(telemetry.w * .70);
const readingsX = telemetry.w / 2;
const foreground = '#f2f5f7';
const blue = '#79c9ec';
const green = '#7bd88f';
const yellow = '#f2cf6c';
const orange = '#ffa45b';
const red = '#ff6b73';
const preconditioningIconWidth = 41;
const centered = { align: 'center' };
const bold = { align: 'center', font: 'bold' };
const text = (value, decimals = 0) => Number.isFinite(value)
    ? value.toFixed(decimals).replace('.', ',') : '–';

function centeredText(cv, label, x, y, fontSize, color, opts, maximumWidth) {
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
    const fontSize = size(.082), labelWidth = cv.textWidth(label, fontSize, bold);
    const markerWidth = cv.textWidth('HV', 17), iconGap = 10;
    const batteryWidth = 42, fanWidth = 34, rowCenterY = 267;
    const preconditioningSpace = preconditioning === true ? fanWidth + iconGap : 0;
    const rowWidth = preconditioningSpace + batteryWidth + 2 * iconGap + labelWidth + markerWidth;
    const left = readingsX - rowWidth / 2;
    const iconX = left + preconditioningSpace;
    const labelX = iconX + batteryWidth + iconGap;
    if (preconditioning === true) fanIcon(cv, left + fanWidth / 2, rowCenterY, blue, 2.0);
    const batteryTop = rowCenterY - 10;
    cv.strokeRoundRect(iconX, batteryTop, batteryWidth, 25, 3, 2, foreground);
    for (const terminal of [8, batteryWidth - 8]) {
        cv.fillRect(iconX + terminal - 3, batteryTop - 5, 6, 4, foreground);
        cv.line(iconX + terminal - 4, rowCenterY + 2, iconX + terminal + 4, rowCenterY + 2, 2, foreground);
    }
    cv.line(iconX + 8, rowCenterY - 2, iconX + 8, rowCenterY + 6, 2, foreground);
    cv.text(label, labelX + labelWidth / 2, 284, fontSize, tint, bold);
    cv.text('HV', labelX + labelWidth + iconGap, 284, 17, '#a9c4dc');

    const stops = [[0, red], [10, yellow], [25, green], [40, green], [45, yellow], [50, orange], [70, red]];
    const gaugeWidth = telemetry.w - 28;
    const point = (t) => [readingsX + gaugeWidth * (t - .5), 325 - 39 * Math.pow(t, 7)];
    for (let i = 0; i < 70; i++) {
        const upper = stops.findIndex(([temp]) => temp > i);
        const [start, from] = stops[upper - 1];
        const [end, to] = stops[upper];
        const color = known ? mix(from, to, (i - start) / (end - start)) : '#354c62';
        const [x0, y0] = point(i / 70), [x1, y1] = point((i + 1) / 70);
        cv.line(x0, y0, x1, y1, 4 + 16 * Math.pow(i / 70, 5), color);
    }
    cv.text('0°', point(0)[0], 347, 14, '#a9c4dc', centered);
    cv.text('70°', point(1)[0], 335, 14, '#a9c4dc', centered);
    if (known) {
        const [start] = point(25 / 70), [end] = point(40 / 70);
        cv.strokeRoundRect(start, 324, end - start, 8, 2, 1, '#57ab78');
        const [x, y] = point(Math.min(70, Math.max(0, value)) / 70);
        cv.line(x, y - 10, x, y + 10, 2, foreground);
    }
}

function rain(cv, left, top) {
    const cloud = [[7, 16], [5, 15], [4.6, 13], [5.2, 11.1], [6.6, 10.1],
        [6.9, 7.7], [8.7, 5.8], [11, 5], [13.4, 5.8], [15.6, 4.6],
        [18.3, 4.7], [20.4, 6], [21.6, 7.7], [21.8, 9.5], [24, 10.7],
        [24.9, 12.7], [24.1, 14.8], [21.5, 16], [7, 16]];
    const scale = size(.075) / 30;
    for (const path of [cloud, [[8, 20], [5, 25]], [[14, 20], [11, 25]], [[20, 20], [17, 25]]]) {
        for (let i = 1; i < path.length; i++) {
            const [x0, y0] = path[i - 1], [x1, y1] = path[i];
            cv.line(left + x0 * scale, top + y0 * scale, left + x1 * scale, top + y1 * scale, 2.3, blue);
        }
    }
}

function drawCockpit(cv, readings, weather, art) {
    cv.clear([0, 0, 0, 0]);
    const weatherWidth = (telemetry.w - weatherTextX - 6) * 2;
    centeredText(cv, 'UBICACIÓN ACTUAL', weatherTextX, 47, size(.048), foreground, centered, weatherWidth);
    if (weather) {
        const icon = art(weather.icon);
        if (icon) {
            const scale = Math.min(171 / icon.w, 167 / icon.h);
            const clouds = weather.icon === 'cloudy' || weather.icon === 'partly_cloudy_day' || weather.icon === 'partly_cloudy_night';
            const artWidth = icon.w * scale, artHeight = icon.h * scale * (clouds ? .85 : 1);
            cv.image(icon, weatherArtX - artWidth / 2, 123 - artHeight / 2, artWidth, artHeight);
        }
        centeredText(cv, text(weather.temp) + '°', weatherTextX, 145, size(.135), foreground, centered, weatherWidth);
        const probability = text(weather.probability) + '%';
        const iconWidth = size(.075), gap = size(.018), rainSize = size(.06);
        const rainWidth = iconWidth + gap + cv.textWidth(probability, rainSize);
        const rainLeft = Math.min(weatherTextX - rainWidth / 2, telemetry.w - rainWidth - 6);
        rain(cv, rainLeft, 167);
        cv.text(probability, rainLeft + iconWidth + gap, 201, rainSize, blue);
    } else {
        centeredText(cv, '– °C', weatherTextX, 145, size(.135), '#8da3b5', centered, weatherWidth);
    }
    battery(cv, readings.batteryTemperature, readings.preconditioning);
    const power = Math.abs(readings.power) < 0.05 ? 0 : readings.power;
    const powerColor = !Number.isFinite(power) ? foreground : power < 0 ? '#70c5f1' :
        power >= 80 ? '#e65059' : power >= 30 ? yellow : green;
    const powerText = text(power, Math.abs(power) < 10 ? 1 : 0).replace(/,0$/, '');
    const powerWidth = telemetry.w - 24;
    centeredText(cv, powerText + ' kW', readingsX, 408, size(.086), powerColor, bold, powerWidth);
    cv.line(readingsX - powerWidth / 2, 444, readingsX + powerWidth / 2, 444, 3, '#4b9de0');
    const unit = readings.trip.averageUnit || 'kWh/100 km';
    const average = text(readings.trip.average, 1) + ' ' + unit;
    centeredText(cv, average, readingsX, 501, size(.066), '#ffffff', centered, powerWidth);
}

module.exports = { drawCockpit, preconditioningIcon, composition, mapArea, telemetry, bands };
