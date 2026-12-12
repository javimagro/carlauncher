'use strict';

const { weatherPlace } = require('./weather-location');

const { cards, map, energyBar, viewport, dailyChart, weatherForecast, weatherForecastTab, newsPhotoSize, forecastPosition, height } = require('./drivehub-state.js');
const { layout: tdtLayout, playerOverlay, visibleChannels } = require('./tdtworld.js');
const { vehicleReadings, journeyReading, staleSample, thermalStatus, tripSummary } = require('./vehicle-readings.js');
const { bmwBox, bmwRadarBounds, drawBmwRadar } = require('./road-alert-view');
const { drawNavigation } = require('./navigation-view.js');
const { palettes: navigationPalettes } = require('./navigation-panels');
const { drawPreconditioning } = require('./preconditioning-ui');
const { drawRadio } = require('./radio-view.js');
const { drawAA, drawHomeButton, drawSettings, drawMenu, layout: aaLayout } = require('./aa-view');
const background = '#080b0e';
const primary = '#f2f7fb';
const secondary = '#a9b8c7';
const amber = '#ffa327';
const turquoise = '#36d5ca';
const centered = { align: 'center' };
const { waitingForVideo } = require('./tdtworld.js');
const right = { align: 'right' };
const bold = { font: 'bold' };
const number = (value, decimals = 0) => Number.isFinite(value)
    ? String(Number(value.toFixed(decimals))).replace('.', ',') : '–';
const temperature = (value) => number(value) + '°';
const diagnosticRows = [
    ['Batería del cuadro', 'statusChargeOfBatteryHybrid', 'displayChargingConditionHighVoltageStorage'],
    ['Batería LSC', 'displayConditionHybrid', 'displayChargingconditionHighvoltageStorage'],
    ['Autonomía del cuadro', 'displayRangeElectricVehicle', 'displayRangeElectricVehicle'],
    ['Autonomía LSC · unidad · validez', 'dataRangeDisplay', 'dataRangeDisplayElectric',
        'unitRangeDisplay', 'fadeoutRangeDisplayElectric'],
    ['Consumo medio BC1 · BC2 · unidad', 'statusConsumptionAverageElectricVehicle',
        'consumptionAverageElectricVehicleBC1', 'consumptionAverageElectricVehicleBC2',
        'unitOfMeasurementConsumptionElectricVehicleBC'],
    ['Segmento bruto · distancia · duración', 'driveSegment', 'bcBeTripDistanceKm', 'bcBeDurationDrive'],
    ['Segmento bruto · consumo · velocidad media', 'driveSegment', 'bcBeConsElectricVisible', 'bcBeSpeedAvgDrive'],
    ['Inicio de viaje · distancia · consumo medio', 'bcDataAll', 'trip'],
    ['Última carga · distancia · consumo medio', 'bcDataAll', 'charge'],
    ['Individual · distancia · consumo medio', 'bcDataAll', 'individual'],
    ['Desde fábrica · distancia · consumo medio', 'bcDataAll', 'factory'],
    ['Altura GPS · válida · fijación', 'rawPositionData', 'position.height.rawLengthMeter', 'position.heightValid', 'fixType'],
    ['Temperatura batería HV', 'statusBatteryTemperature', 'actualValueTemperatureHighVoltageStorage'],
    ['Temperatura exterior', 'ExteriorTemperature', 'temperatureExterior'],
    ['Precalentamiento HV · VWM', 'statusPredictiveThermalManagement', 'preconditioningActive', 'statusVWM'],
    ['Consumo instantáneo BMW', 'bcDataAll', 'current'],
    ['Batería HV · potencia · tensión · corriente', 'batteryPowerHv'],
    ['Potencia relativa de tracción', 'displayPowerDrive', 'quotaImmediateElectricEngineDriveRecuperation'],
    ['Energía disponible · máxima', 'highVoltageStorageInfoToExternal',
        'energyDischargeHighVoltageStoragePresentDynamic', 'energyDischargeHighVoltageStorageMaximalDynamic'],
    ['Energía disponible · capacidad útil (SME)', 'batteryEnergyHv'],
    ['Estado térmico para carga rápida', 'statusHighVoltageBattery', 'thermalStatusHighVoltageBatteryForFastCharging'],
    ['Android Auto · vídeo', 'isVideoStreaming', 'value'],
    ['Velocidad del coche', 'statusCarSpeed2', 'speedVehicleCentreOfGravity'],
    ['Cockpit · Cluster renderer', null, 'cockpitStatus'],
    ['Pantalla central · Renderer', null, 'climateRenderer'],
    ['Mando · captura exclusiva', null, 'controllerStatus'],
    ['TDT · fotogramas / cola / pausas', null, 'playbackStats']
];
const diagnosticEnums = {
    KILOMETER: 'km', MEILEN: 'mi',
    REICHWEITENINFORMATIONEN_EINBLENDEN: 'visible',
    VERBRAUCH_IN_KWH__S__100KM: 'kWh/100 km',
    VERBRAUCH_IN_WH__S__KM: 'Wh/km',
    SIGNAL_UNBEFUELLT: 'Sin dato'
};

function fit(cv, text, x, y, size, max, color, opts) {
    let value = String(text);
    if (cv.textWidth(value, size, opts) > max) {
        while (value.length && cv.textWidth(value + '…', size, opts) > max) value = value.slice(0, -1);
        value += '…';
    }
    cv.text(value, x, y, size, color, opts);
}

function wrap(cv, text, size, lineWidth, opts) {
    const result = [];
    let line = '';
    for (const word of text.split(/\s+/)) {
        const candidate = line ? line + ' ' + word : word;
        if (line && cv.textWidth(candidate, size, opts) > lineWidth(result.length)) {
            result.push(line);
            line = word;
        } else line = candidate;
    }
    if (line) result.push(line);
    return result;
}

function wallpaper(cv, x, w, y, h, focused, overPhoto) {
    const origin = viewport.x;
    const scale = viewport.w / 100;
    if (!overPhoto) cv.fillRect(x, y, w, h, '#0a1018');
    const light = overPhoto ? [101, 151, 183, 45] : focused ? '#334f63' : '#172535';
    const dark = '#101a26';
    for (const [a, b, strong] of [[-40, -10, true], [0, 10, false], [20, 55, true],
        [60, 65, false], [70, 95, true], [100, 110, false], [120, 150, true]]) {
        if (overPhoto && !strong) continue;
        cv.quad([[origin + a * scale, y], [origin + b * scale, y],
            [origin + (b + 50) * scale, y + h], [origin + (a + 50) * scale, y + h]], strong ? light : dark);
    }
}

function diagnosticValue(value) {
    if (Number.isFinite(value)) return number(value, 2);
    if (typeof value === 'boolean') return value ? 'Sí' : 'No';
    if (typeof value === 'string') return Object.prototype.hasOwnProperty.call(diagnosticEnums, value)
        ? diagnosticEnums[value] : value;
    return '–';
}

function withUnit(value, unit, decimals = 0) {
    return Number.isFinite(value) ? number(value, decimals) + unit : 'Sin dato válido';
}

function liveValue(value, unit, decimals = 0) {
    return Number.isFinite(value) ? number(value, decimals) + ' ' + unit : '–';
}

function formatDiagnostic(signal, fields, keys, vehicle) {
    switch (signal) {
    case 'statusCarSpeed2': return withUnit(vehicle.speed, ' km/h', 1);
    case 'statusChargeOfBatteryHybrid': return withUnit(vehicle.soc, ' %', 1);
    case 'displayRangeElectricVehicle': return withUnit(vehicle.range, ' km');
    case 'ExteriorTemperature': return withUnit(vehicle.outside, ' °C', 1);
    case 'statusBatteryTemperature': return withUnit(vehicle.batteryTemperature, ' °C');
    case 'statusHighVoltageBattery': return thermalStatus(fields.thermalStatusHighVoltageBatteryForFastCharging) || 'Sin dato válido';
    case 'batteryPowerHv': return [withUnit(fields.kw, ' kW', 1), withUnit(fields.volts, ' V', 1),
        withUnit(fields.amps, ' A', 1)].join('  ·  ');
    case 'batteryEnergyHv': {
        const energy = vehicle.batteryEnergy;
        return energy ? [energy.availableWh, energy.capacityWh].map((wh) => withUnit(wh / 1000, ' kWh', 2)).join('  ·  ')
            : 'Sin dato válido';
    }
    case 'bcDataAll': {
        if (keys[0] === 'current') {
            const reading = vehicle.currentConsumption;
            return reading ? liveValue(reading.value, reading.unit, 1) : 'Sin dato válido';
        }
        const { distance, distanceUnit, average, averageUnit } = journeyReading(fields, keys[0]);
        return liveValue(distance, distanceUnit, 1) + '  ·  ' + liveValue(average, averageUnit, 1);
    }
    case 'statusConsumptionAverageElectricVehicle': {
        const unit = fields.unitOfMeasurementConsumptionElectricVehicleBC;
        if (unit !== 1 && unit !== 'VERBRAUCH_IN_KWH__S__100KM') break;
        const values = keys.slice(0, 2).map((key) => {
            const raw = fields[key];
            return Number.isInteger(raw) && raw >= 0 && raw < 4095 ? (raw / 10).toFixed(1).replace('.', ',') : '–';
        });
        return values.join('  ·  ') + ' kWh/100 km';
    }
    }
    return keys.map((key) => diagnosticValue(fields[key])).join('  ·  ');
}

function diagnosticError(record) {
    const fields = record.fields;
    if ((record.signal === 'batteryPowerHv' || record.signal === 'batteryEnergyHv') && fields && record.phase === 'getter') {
        const stage = fields.stage === 'voltage' ? 'Tensión' : fields.stage === 'current' ? 'Corriente' : 'Energía';
        const code = Number.isInteger(fields.code) && fields.code >= 0 && fields.code <= 255 ? fields.code : undefined;
        const tasu = { 2: 'TASU sin conexión (2)', 3: 'TASU agotó la espera (3)', 4: 'TASU desactivado (4)',
            7: 'TASU rechazó temporalmente la consulta (7)' };
        const reasons = {
            timeout: 'TASU sin evento de respuesta', unmatched: 'sin respuesta válida del SME',
            'request-timeout': 'TASU no confirmó la consulta', 'pending-timeout': 'SME dejó la consulta pendiente',
            format: 'respuesta corta', request: 'fallo de consulta TASU', late: 'muestra tardía', 'invalid-value': 'valor fuera de rango',
            tasu: code === undefined ? 'rechazo TASU' : tasu[code] || 'TASU ' + code,
            uds: code === undefined ? 'rechazo UDS' : 'UDS 0x' + code.toString(16).toUpperCase().padStart(2, '0')
        };
        return stage + ' · ' + (reasons[fields.failure] || 'error de lectura');
    }
    const phases = { proxy: 'servicio', getter: 'lectura', subscribe: 'suscripción' };
    return 'Error de ' + (phases[record.phase] || 'lectura');
}

const diagnosticFirstRow = 72, diagnosticRow = 63, diagnosticCount = Math.ceil(diagnosticRows.length / 2);
const diagnosticPage = Math.floor((map.h - diagnosticFirstRow - 13) / diagnosticRow);
const diagnosticMaxOffset = Math.max(0, diagnosticCount - diagnosticPage);
function clampDiagnosticOffset(offset) {
    return Math.max(0, Math.min(diagnosticMaxOffset, offset || 0));
}
function diagnostics(cv, records, vehicle, now, system) {
    const margin = 23, rowHeight = diagnosticRow - 5;
    const column = (map.w - 2 * margin - 10) / 2;
    const offset = clampDiagnosticOffset(system.diagnosticOffset);
    cv.text('LECTURAS DEL COCHE', map.x + 24, map.y + 31, 22, primary, bold);
    cv.text('Valores del coche para comparar con el cuadro', map.x + 24, map.y + 55, 14, secondary);
    if (diagnosticMaxOffset) {
        const track = diagnosticPage * diagnosticRow - 5, scrollX = map.x + map.w - 13;
        const thumb = track * diagnosticPage / diagnosticCount;
        cv.roundRect(scrollX, map.y + diagnosticFirstRow, 4, track, 2, '#253748');
        cv.roundRect(scrollX, map.y + diagnosticFirstRow + offset * (track - thumb) / diagnosticMaxOffset, 4, thumb, 2, '#6BABE8');
    }
    diagnosticRows.slice(offset * 2, (offset + diagnosticPage) * 2).forEach(([label, signal, ...keys], index) => {
        const x = map.x + margin + index % 2 * (column + 10);
        const y = map.y + diagnosticFirstRow + Math.floor(index / 2) * diagnosticRow;
        const record = records && records.get(signal);
        const fields = record && record.fields;
        const stale = record && record.status === 'sample' && staleSample(record, now);
        let title = label;
        let value = !signal ? (system[keys[0]] || 'No disponible') : !records ? 'Esperando conexión…' : 'Sin muestra';
        if (!signal && keys[0] === 'playbackStats') {
            const stats = system.playbackStats;
            value = stats ? stats.presented + ' / ' + stats.queued + ' / ' + stats.underruns + ' · máx. ' + stats.maxGapMs + ' ms' : 'Sin reproducción';
        }
        if (!signal && keys[0] === 'cockpitStatus') {
            const selection = records && records.get('statusKombiSelection');
            const content = selection && selection.status === 'sample' && !staleSample(selection, now) &&
                selection.fields && selection.fields.statusActivationInstrumentPackContent;
            if (Number.isInteger(content) && content >= 0 && content < 65535) title += ' · BMW ' + content;
        }
        let color = secondary;
        if (!signal) {
            color = primary;
        } else if (stale) {
            value = 'Sin actualizar';
            color = amber;
        } else if (fields && record.status === 'sample') {
            value = formatDiagnostic(signal, fields, keys, vehicle);
            color = primary;
        } else if (record && record.status === 'error') {
            value = diagnosticError(record);
            color = amber;
        }
        cv.roundRect(x, y, column, rowHeight, 5, '#192734');
        fit(cv, title, x + 12, y + 21, 17, column - 84, secondary);
        if (fields && record.status === 'sample' && Number.isFinite(record.sampledAt)) {
            const seconds = Math.max(0, Math.floor((now - record.sampledAt) / 1000));
            const age = seconds < 60 ? seconds + ' s' : Math.floor(seconds / 60) + ' min';
            cv.text(age, x + column - 12, y + 21, 13, secondary, right);
        }
        fit(cv, value, x + 12, y + 47, 21, column - 24, color);
    });
}

function tripDuration(seconds) {
    if (!Number.isFinite(seconds)) return '–';
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor(seconds % 3600 / 60);
    return hours ? hours + ' h ' + String(minutes).padStart(2, '0') + ' m' : minutes + ' m';
}

function altitudePoints(heights, width, point) {
    if (heights.length <= width) return heights.map(point);
    const count = Math.floor(width / 2);
    const points = [point(heights[0], 0)];
    const last = heights.length - 1;
    // Keep the highest and lowest readings in each small screen interval.
    for (let i = 0; i < count; i++) {
        const from = 1 + Math.floor(i * (last - 1) / count);
        const to = 1 + Math.floor((i + 1) * (last - 1) / count);
        let low = from, high = from;
        for (let j = from + 1; j < to; j++) {
            if (heights[j] < heights[low]) low = j;
            if (heights[j] > heights[high]) high = j;
        }
        const first = Math.min(low, high), second = Math.max(low, high);
        points.push(point(heights[first], first));
        if (first !== second) points.push(point(heights[second], second));
    }
    points.push(point(heights[last], last));
    return points;
}

const altitudeGeometry = new WeakMap();
function graphPoints(history, left, top, width, bottom) {
    const revision = history.revision;
    const cached = revision !== undefined && altitudeGeometry.get(history);
    if (cached && cached.revision === revision && cached.left === left && cached.top === top &&
        cached.width === width && cached.bottom === bottom) return cached.points;

    const heights = history.values;
    const low = Math.min(...heights);
    const high = Math.max(...heights);
    const padding = Math.max(10, high - low) * 0.15;
    const points = altitudePoints(heights, width, (value, index) => [
        left + width * (heights.length === 1 ? 0.5 : index / (heights.length - 1)),
        bottom - (value - low + padding) / (high - low + 2 * padding) * (bottom - top)
    ]);
    if (revision !== undefined) altitudeGeometry.set(history, { revision, left, top, width, bottom, points });
    return points;
}

function trip(cv, x, y, w, h, current, history) {
    const metrics = [
        ['Consumo medio', liveValue(current.average, current.averageUnit, 1)],
        ['Consumo medio total', liveValue(current.historicalAverage, current.historicalUnit, 1)],
        ['Distancia recorrida', liveValue(current.distance, current.distanceUnit, 1)],
        ['Velocidad media', liveValue(current.speed, current.speedUnit + '/h')],
        ['Energía consumida', Number.isFinite(current.energy) ? liveValue(current.energy, 'kWh', 1) + ' aprox.' : '–'],
        ['Duración', tripDuration(current.duration)]
    ];
    const left = x + 29;
    const col = (w - 65) / 2;
    const box = (bx, by, bw, bh, fill) => {
        cv.roundRect(bx, by, bw, bh, 9, fill);
        cv.strokeRoundRect(bx, by, bw, bh, 9, 1, [117, 155, 178, 55]);
    };
    metrics.forEach(([label, value], index) => {
        const bx = left + (index % 2) * (col + 5);
        const by = y + 53 + Math.floor(index / 2) * 69;
        box(bx, by, col, 64, index === 1 ? [18, 46, 61, 175] : [21, 38, 52, 130]);
        cv.text(label, bx + col / 2, by + 24, 16, secondary, centered);
        fit(cv, value, bx + col / 2, by + 52, 21, col - 12, primary, { align: 'center', font: 'bold' });
    });

    const chartTop = y + 264;
    const graphBottom = y + h - 91;
    box(left, chartTop, w - 60, graphBottom + 5 - chartTop, [21, 38, 52, 142]);
    cv.text('Altura', x + w / 2, chartTop + 22, 16, secondary, centered);
    cv.text(liveValue(current.altitude, 'm'), x + w - 39, chartTop + 22, 21, primary, right);
    if (history && history.values.length) {
        const graphTop = chartTop + 28;
        const graphLeft = left + 8;
        const graphWidth = w - 76;
        const points = graphPoints(history, graphLeft, graphTop, graphWidth, graphBottom);
        const fill = history.values.length === 1 ? [[graphLeft, graphBottom], points[0], [graphLeft + graphWidth, graphBottom]] : points;
        cv.fillUnder(fill, graphBottom, [85, 217, 255, 153], graphTop);
        cv.polyline(points, 3, '#55d9ff');
    }
    for (const [index, label, value, max] of [[0, 'Exterior', current.outside, 50], [1, 'Batería HV', current.batteryTemperature, 70]]) {
        const center = left + col * (index + 0.5) + index * 5;
        const barY = y + h - 26;
        cv.text(label, center, y + h - 60, 13, secondary, centered);
        cv.text(liveValue(value, '°C'), center, y + h - 41, 17, primary, centered);
        cv.rampRect(center - 69, barY, 138, 8, 4,
            ['#64bfe7', '#64bfe7', '#3ad674', '#3ad674', '#ffce43', '#ff515d', '#ff515d']);
        if (Number.isFinite(value)) {
            const marker = center - 69 + 138 * Math.max(0, Math.min(1, value / max));
            cv.line(marker, barY - 3, marker, barY + 11, 2, primary);
        }
    }
}

// Visible bounds of the cockpit artwork at alpha >= 32, measured in the packaged atlas.
const weatherIconBounds = {
    clear_day: [6, 10, 134, 138], partly_cloudy_day: [10, 24, 141, 123], cloudy: [9, 32, 141, 98],
    rain: [14, 22, 141, 124], storm: [5, 3, 132, 146], snow: [10, 27, 131, 122], fog: [13, 31, 144, 90],
    clear_night: [13, 6, 122, 121], partly_cloudy_night: [17, 6, 130, 110]
};
const weatherNames = {
    clear_day: 'Despejado', clear_night: 'Despejado', partly_cloudy_day: 'Parcialmente nuboso',
    partly_cloudy_night: 'Parcialmente nuboso', sunny: 'Despejado', night: 'Despejado',
    cloudy: 'Nublado', rain: 'Lluvia', storm: 'Tormenta', snow: 'Nieve', fog: 'Niebla'
};
const rainPercent = value => Number.isFinite(value) ? number(value) + ' %' : '–';

function conditionIcon(cv, art, x, y, size, icon, kind) {
    // Older cached forecasts only have the background kind.
    const name = icon || (kind === 'sunny' ? 'clear_day' : kind === 'night' ? 'clear_night' : kind);
    const asset = art('cockpit-weather:' + name);
    if (!asset) return;
    const [left, top, width, height] = weatherIconBounds[name] || [0, 0, asset.w, asset.h];
    const scale = size / Math.max(width, height);
    cv.image(asset, x - (left + width / 2) * scale, y - (top + height / 2) * scale,
        asset.w * scale, asset.h * scale);
}

function sunTime(cv, centerX, y, time, rise, width) {
    const label = (rise ? 'Salida ' : 'Puesta ') + (time || '–');
    const size = 17, textW = Math.min(cv.textWidth(label, size), width - 32);
    const x = centerX - (textW + 32) / 2 + 11, sun = '#F8BE55';
    cv.arc(x, y + 3, 5, 6.8, 180, 360, sun);
    cv.line(x - 11, y + 4, x + 11, y + 4, 1.6, sun);
    cv.line(x, y - 10, x, y - 7, 1.6, sun);
    cv.line(x - 8, y - 6, x - 6, y - 4, 1.6, sun);
    cv.line(x + 6, y - 4, x + 8, y - 6, 1.6, sun);
    const direction = rise ? 1 : -1;
    cv.polyline([[x - 3, y + 9 + direction * 2], [x, y + 9 - direction * 2],
        [x + 3, y + 9 + direction * 2]], 1.5, sun);
    fit(cv, label, x + 21, y + 5, size, width - 32, secondary);
}

function hourlyWeather(cv, art, left, top, width, hours) {
    const step = width / 3;
    const temperatures = hours.map(hour => hour.temp).filter(Number.isFinite);
    const min = Math.min(...temperatures), max = Math.max(...temperatures);
    const middle = (max + min) / 2, span = Math.max(3, max - min);
    let previous;
    hours.forEach((hour, index) => {
        const x = left + (index + .5) * step;
        cv.text(hour.time, x, top + 23, 19, secondary, centered);
        conditionIcon(cv, art, x, top + 77, 70, hour.icon, hour.kind);
        cv.text(temperature(hour.temp), x, top + 138, 25, primary, centered);
        cv.text(rainPercent(hour.probability), x, top + 202, 19, turquoise, centered);
        if (!Number.isFinite(hour.temp)) { previous = undefined; return; }
        const y = top + 167 - 29 * (hour.temp - middle) / span;
        if (previous) cv.line(previous[0], previous[1], x, y, 2, turquoise);
        cv.circle(x, y, 4, turquoise);
        previous = [x, y];
    });
}

function dailyWeather(cv, art, left, top, width, days) {
    const lows = days.map(day => day.low).filter(Number.isFinite);
    const highs = days.map(day => day.high).filter(Number.isFinite);
    const low = Math.min(...lows), high = Math.max(...highs);
    const range = high - low, trackWidth = width * .23;
    const dayNames = ['Hoy', 'Mañana', 'Pasado mañana'];
    days.forEach((day, index) => {
        const y = top + 37 + index * 67;
        if (index) cv.line(left, y - 34, left + width, y - 34, 1, '#1A3649');
        const label = dayNames[index];
        if (index < 2) fit(cv, label, left + 4, y + 5, 18, width * .21, primary);
        else {
            cv.text('Pasado', left + 4, y - 1, 18, primary);
            cv.text('mañana', left + 4, y + 18, 18, primary);
        }
        conditionIcon(cv, art, left + width * .28, y, 52, day.icon, day.kind);
        cv.text(rainPercent(day.probability), left + width * .45, y + 6, 17, turquoise, centered);
        const track = left + width * .64;
        fit(cv, temperature(day.low), track - 10, y + 6, 18, 37, secondary, right);
        fit(cv, temperature(day.high), left + width - 2, y + 6, 18, 42, primary, right);
        cv.roundRect(track, y - 4, trackWidth, 8, 4, '#254357');
        if (Number.isFinite(day.low) && Number.isFinite(day.high) && day.high >= day.low) {
            const start = range ? (day.low - low) / range * (trackWidth - 4) : (trackWidth - 4) / 2;
            const size = range ? (day.high - day.low) / range * (trackWidth - 4) : 0;
            cv.roundRect(track + start, y - 4, size + 4, 8, 4, turquoise);
        }
    });
}

function weatherSummary(cv, x, y, w, h, data, art, state, now) {
    const currentX = x + w * .28, title = weatherNames[data.cockpitIcon] || weatherNames[data.kind] || '–';
    const iconX = x + w * .73;
    fit(cv, temperature(data.temp), currentX, y + 113, 73, w * .46, primary, centered);
    fit(cv, 'Máx. ' + temperature(data.high) + ' · Mín. ' + temperature(data.low),
        currentX, y + 144, 17, w * .47, secondary, centered);
    conditionIcon(cv, art, iconX, y + 112, 147, data.cockpitIcon, data.kind);
    fit(cv, title, iconX, y + 207, 21, w * .47, primary, centered);

    const rain = rainPercent(data.probability) + ' · ' + number(data.rain, 1) + ' mm';
    const wind = number(data.wind) + ' km/h · ' + number(data.direction) + '°';
    const size = 17, rainY = y + 171, windY = y + 201;
    const valueW = Math.min(w * .47 - 30, Math.max(cv.textWidth(rain, size), cv.textWidth(wind, size)));
    const left = currentX - (valueW + 28) / 2, markX = left + 9;
    cv.polyline([[markX, rainY - 10], [markX - 6, rainY - 1], [markX - 6, rainY + 3],
        [markX - 3, rainY + 7], [markX + 3, rainY + 7], [markX + 6, rainY + 3],
        [markX + 6, rainY - 1], [markX, rainY - 10]], 1.7, turquoise);
    cv.polyline([[markX + 9, windY - 9], [markX + 3, windY + 8], [markX, windY + 1],
        [markX - 8, windY - 2], [markX + 9, windY - 9]], 1.7, turquoise);
    fit(cv, rain, left + 28, rainY + 6, size, valueW, primary);
    fit(cv, wind, left + 28, windY + 6, size, valueW, primary);

    sunTime(cv, x + w * .29, y + h - 26, data.sunrise, true, w * .44);
    sunTime(cv, x + w * .71, y + h - 26, data.sunset, false, w * .44);
    const tab = weatherForecastTab, tabX = x + tab.x, tabY = y + tab.y;
    const centerX = tabX + tab.w / 2, centerY = tabY + tab.h / 2;
    cv.roundRect(tabX, tabY, tab.w, tab.h, 11, state.weatherForecastFocused ? '#185667' : '#103847');
    cv.strokeRoundRect(tabX, tabY, tab.w, tab.h, 11, state.weatherForecastFocused ? 2 : 1,
        state.weatherForecastFocused ? '#A3F4FF' : '#2B6678');
    cv.polyline([[centerX - 3, centerY - 7], [centerX + 4, centerY], [centerX - 3, centerY + 7]], 2.2, primary);
    if (state.weatherForecastFocused) cv.text(state.weatherForecastDays ? 'Horas' : '3 días', centerX, centerY + 27, 11, primary, centered);

    const { w: rowWidth, h: rowHeight } = weatherForecast;
    const rowLeft = x + weatherForecast.x, top = y + weatherForecast.y;
    const offset = forecastPosition(state, now) * rowHeight;
    if (offset > 0 && offset < rowHeight) {
        const clipLeft = Math.max(rowLeft, viewport.x);
        const clipRight = Math.min(rowLeft + rowWidth, viewport.x + viewport.w);
        if (clipRight <= clipLeft) return;
        cv.noclip();
        cv.clip(clipLeft, top, clipRight - clipLeft, rowHeight);
    }
    const daily = data.days || [], hourly = data.hours || [];
    if (!daily.length && offset > 0 || !hourly.length && offset < rowHeight)
        cv.text('Pendiente de actualización', rowLeft + rowWidth / 2, top + 105, 18, secondary, centered);
    if (offset > 0) dailyWeather(cv, art, rowLeft, top + offset - rowHeight, rowWidth, daily);
    if (offset < rowHeight) hourlyWeather(cv, art, rowLeft, top + offset, rowWidth, hourly);
}

function rainChart(cv, x, y, w, h, series, hourly, selected = -1) {
    const left = x + 19;
    const bottom = y + h - 15;
    const usable = w - 21;
    const max = Math.max(1, Math.ceil(Math.max(...series.map((item) => item.mm || 0))));
    cv.text('mm', x, y - 5, 8, secondary);
    for (const fraction of [0, 0.5, 1]) {
        const at = bottom - (bottom - y) * fraction;
        cv.line(left, at, left + usable, at, 0.8, '#405468');
        cv.text(number(max * fraction, 1), x, at + 3, 8, secondary);
    }
    const step = usable / Math.max(1, series.length);
    series.forEach((item, index) => {
        const at = left + step * (index + 0.5);
        const rise = (item.mm || 0) / max * (bottom - y);
        if (rise > 0) {
            cv.gradientRect(at - step * 0.26, bottom - rise, step * 0.52, rise,
                [[0, index === selected ? '#8ef4ff' : '#37d6ec'], [1, '#17627e']]);
            if (!hourly || rise >= 6) cv.text(number(item.mm, 1), at, bottom - rise - 3, 8, primary, centered);
        }
        if (!hourly || index % 3 === 0) cv.text(item.label, at, bottom + 11, 8,
            index === selected ? primary : secondary, centered);
    });
}

function weatherRain(cv, x, y, w, h, data, selected, art) {
    const day = data.dailyRain[selected] || data.dailyRain[0];
    cv.fillRect(x + 10, y + 46, w - 20, h - 54, [9, 22, 35, 240]);
    conditionIcon(cv, art, x + 37, y + 71, 41, 'rain');
    cv.text('Precipitación prevista', x + 65, y + 77, 16, primary);
    cv.text(day ? day.label + ' ' + day.date + ' · por horas' : 'Por horas', x + 17, y + 121, 12, primary);
    rainChart(cv, x + 17, y + 141, w - 36, 131, day ? day.hours : [], true);
    cv.text('Próximos 7 días', x + 17, y + dailyChart.y - 8, 12, primary);
    rainChart(cv, x + dailyChart.x - 19, y + dailyChart.y + 10,
        dailyChart.w + 21, dailyChart.h - 10, data.dailyRain, false, selected);
}

function timeAgo(date, now) {
    const minutes = Math.max(0, Math.floor((now - date) / 60000));
    if (minutes < 1) return 'Ahora';
    if (minutes < 60) return 'Hace ' + minutes + ' min';
    if (minutes < 1440) return 'Hace ' + Math.floor(minutes / 60) + ' h';
    return 'Hace ' + Math.floor(minutes / 1440) + ' d';
}

function newsPhoto(cv, x, y, w, h, loading, now) {
    cv.card(x, y, w, h, 12, [[0, '#1b3346'], [1, '#0a1521']]);
    cv.strokeRoundRect(x, y, w, h, 12, 1, '#365267');
    const center = x + w / 2, middle = y + h / 2;
    cv.strokeRoundRect(center - 24, middle - 42, 48, 34, 5, 2, '#7799ae');
    cv.circle(center + 11, middle - 32, 3, '#8bd6d2');
    cv.line(center - 18, middle - 14, center - 7, middle - 26, 2, '#7799ae');
    cv.line(center - 7, middle - 26, center + 4, middle - 14, 2, '#7799ae');
    cv.line(center + 4, middle - 14, center + 10, middle - 21, 2, '#7799ae');
    cv.line(center + 10, middle - 21, center + 18, middle - 14, 2, '#7799ae');
    cv.text(loading ? 'Cargando imagen…' : 'Imagen no disponible', center, middle + 22, 15, primary, centered);
    if (loading) {
        const step = Math.floor(now / 240) % 3;
        for (let i = 0; i < 3; i++) cv.circle(center + (i - 1) * 13, middle + 40, 2.5, i === step ? '#8bd6d2' : '#426278');
    }
}

function news(cv, x, y, w, h, data, index, now) {
    const items = data.news || [];
    const item = items[index];
    if (!item) return empty(cv, x, y, w, h, data.newsStatus, 'Cargando noticias…', 'Noticias no disponibles', data.newsDetail);
    const margin = 30, gap = 30, left = x + margin;
    const showPhoto = data.photo || item.image || data.photoStatus === 'loading';
    const photoWidth = Math.round((w - 2 * margin - gap) * .5);
    const photoHeight = Math.round(photoWidth * newsPhotoSize.height / newsPhotoSize.width);
    const photoX = x + w - margin - photoWidth;
    const top = y + Math.round((h + 36 - photoHeight) / 2);
    if (data.photo) cv.image(data.photo, photoX, top, photoWidth, photoHeight, 14);
    else if (showPhoto) newsPhoto(cv, photoX, top, photoWidth, photoHeight, data.photoStatus === 'loading', now);

    const column = showPhoto ? photoX - left - gap : Math.min(w - 2 * margin, 720);
    const date = item.date > 0 ? ' · ' + timeAgo(item.date, now) : '';
    const source = (item.source || '').toLocaleUpperCase('es-ES');
    const sourceMax = column - cv.textWidth(date, 17) - 6;
    fit(cv, source, left, top + 18, 19, sourceMax, turquoise, bold);
    if (date) cv.text(date, left + Math.min(sourceMax, cv.textWidth(source, 19, bold)), top + 18, 17, secondary);

    const headings = wrap(cv, item.title, 32, () => column, bold);
    const headlineRows = Math.min(5, headings.length);
    headings.slice(0, headlineRows).forEach((line, row) => fit(cv,
        row === headlineRows - 1 && headings.length > headlineRows ? line + '…' : line,
        left, top + 61 + row * 36, 32, column, primary, bold));
    const summaryStart = top + 61 + (headlineRows - 1) * 36 + 34;
    const lines = wrap(cv, item.summary || '', 20, () => column);
    const max = Math.min(lines.length, Math.floor((y + h - 33 - summaryStart) / 25) + 1);
    lines.slice(0, max).forEach((line, row) => fit(cv, row === max - 1 && max < lines.length ? line + '…' : line,
        left, summaryStart + row * 25, 20, column, secondary));
}

function programmeTimes(tdt, item) {
    if (!item) return ['–', '–'];
    return item.startLabel ? [item.startLabel, item.endLabel] : [tdt.time(item.start), tdt.time(item.end)];
}

function programmeProgress(item, now) {
    if (!item) return 0;
    const progress = item.progress === undefined ? (now - item.start) / (item.end - item.start) : item.progress;
    return Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0;
}

function drawTdtOverlay(cv, tdt, channel, programme, x, bottom, w, now) {
    const { height, logoSize, posterWidth } = playerOverlay;
    const y = bottom - height, logoWidth = 124, logoX = x + (logoWidth - logoSize) / 2;
    const textX = x + logoWidth + 12, posterX = x + w - posterWidth, endX = posterX - 12;
    const textWidth = endX - textX, white = '#FFFFFF';
    cv.roundRect(x, y, w, height, 8, [7, 17, 30, 192]);
    cv.rampRect(x, y, logoWidth, height, 0, ['#5F6976', '#699D9D']);
    const logoY = y + (height - logoSize) / 2;
    cv.roundRect(logoX, logoY, logoSize, logoSize, 8, '#1B4D89');
    const logo = tdt.logo(channel);
    if (logo) cv.image(logo, logoX, logoY, logoSize, logoSize, 8);
    else cv.text(channel.badge || channel.name.slice(0, 2).toUpperCase(), x + logoWidth / 2, y + height / 2 + 8, 22, white, { align: 'center', font: 'bold' });
    fit(cv, programme ? programme.title : channel.name, textX, y + 31, 19, textWidth, white, bold);
    const trackY = y + 45, progress = programmeProgress(programme, now);
    cv.roundRect(textX, trackY, textWidth, 5, 2, [93, 113, 138, 51]);
    if (progress > 0) cv.roundRect(textX, trackY, textWidth * progress, 5, 2, '#49C5B6');
    const [start, end] = programme ? programmeTimes(tdt, programme) : ['--:--', '--:--'];
    const playback = tdt.state.playback;
    const status = waitingForVideo(playback) ? '' : {
        playing: 'En directo', 'native-recording': 'Preparando canal…', 'native-waiting': 'Preparando canal…'
    }[playback] || 'Sin emisión';
    const elapsed = programme && Number.isFinite(programme.start) && Number.isFinite(programme.end)
        ? Math.floor((programme.end - programme.start) * progress / 60000) : null;
    const info = status === 'En directo' && elapsed !== null ? status + ' · ' + elapsed + ' min emitidos' : status;
    cv.text(start, textX, y + 72, 13, white, bold);
    cv.text(end, endX, y + 72, 13, white, { align: 'right', font: 'bold' });
    if (info) fit(cv, info, (textX + endX) / 2, y + 72, 13, textWidth - 98, white, { align: 'center', font: 'bold' });
    if (programme && programme.description) {
        const lines = wrap(cv, programme.description.slice(0, 700), 12, () => textWidth);
        lines.slice(0, 2).forEach((line, row) => fit(cv, row === 1 && lines.length > 2 ? line + '…' : line,
            textX, y + 95 + row * 14, 12, textWidth, white));
    }
    if (tdt.state.art) cv.image(tdt.state.art, posterX, y, posterWidth, height);
    else {
        cv.gradientRect(posterX, y, posterWidth, height, [[0, '#1D3148'], [0.5, '#102235'], [1, '#07111E']]);
        cv.strokeRoundRect(posterX, y, posterWidth, height, 0, 1, '#172638');
    }
}

function tdtChannels(cv, tdt, l, left, top, first, focus, now) {
    tdt.state.channels.slice(first, first + visibleChannels).forEach((channel, index) => {
        const at = top + index * l.rowHeight, middle = at + (l.rowHeight - 4) / 2;
        const selected = first + index === focus;
        const info = tdt.program(channel, now, false);
        const [start, end] = programmeTimes(tdt, info);
        const progress = programmeProgress(info, now);
        cv.card(left, at, l.listWidth, l.rowHeight - 4, 7, selected
            ? [[0, '#19374e'], [1, '#112940']] : [[0, '#132638'], [1, '#0e1b2a']]);
        if (selected) cv.strokeRoundRect(left, at, l.listWidth, l.rowHeight - 4, 7, 1.5, '#6a8aa4');
        const logoSize = 36, logoTop = middle - logoSize / 2;
        cv.roundRect(left + 8, logoTop, logoSize, logoSize, 4, channel.color || '#214969');
        const logo = tdt.logo(channel);
        if (logo) cv.image(logo, left + 8, logoTop, logoSize, logoSize, 4);
        else cv.text(channel.badge || channel.name.slice(0, 2).toUpperCase(), left + 26, middle + 5, 15, primary,
            { align: 'center', font: 'bold' });
        const textX = left + 54, endX = left + l.listWidth - 11, textW = endX - textX;
        fit(cv, channel.name, textX, middle - 7, 20, textW, primary, bold);
        cv.roundRect(textX, middle, textW, 3, 1, '#223549');
        if (progress > 0) cv.roundRect(textX, middle, textW * progress, 3, 1, '#49c5b6');
        cv.text(start, textX, middle + 19, 13, primary);
        cv.text(end, endX, middle + 19, 13, primary, right);
        const timeMargin = Math.max(cv.textWidth(start, 13), cv.textWidth(end, 13)) + 11;
        fit(cv, info ? info.title : 'Sin EPG', (textX + endX) / 2, middle + 19, 14, textW - 2 * timeMargin, secondary, centered);
    });
}

function drawTdtConnection(cv, x, y, w, h, status, now) {
    const p = navigationPalettes.night;
    const width = Math.min(398, w - 36), height = 104;
    const center = x + w / 2;
    const left = center - width / 2, top = y + (h - height) / 2;
    const label = {
        loading: 'Abriendo la emisión…',
        buffering: 'Cargando vídeo…',
        reconnecting: 'Reconectando con la emisión…'
    }[status];
    cv.roundRect(left, top, width, height, 12, '#000000');
    cv.strokeRoundRect(left, top, width, height, 12, 1, p.line);
    cv.text(label, center, top + 44, 22, p.text, { align: 'center', font: 'bold' });
    const trackX = left + 30, trackW = width - 60, trackY = top + 72, segment = trackW * 0.30;
    const position = (1 - Math.cos((now % 2200) / 2200 * 2 * Math.PI)) / 2;
    cv.roundRect(trackX, trackY, trackW, 6, 3, p.control);
    cv.roundRect(trackX + (trackW - segment) * position, trackY, segment, 6, 3, p.accent);
}

function tdtworld(cv, x, y, w, h, tdt, focused, clipLeft, clipRight, now) {
    const { state } = tdt;
    const playing = state.mode === 'player';
    const l = tdtLayout(w, h, playing);
    const left = x + l.left;
    const top = y + l.top;
    const detailX = x + l.detailX;
    const detailRight = playing ? x + w - l.left : detailX + l.detailWidth;
    const item = tdt.selected();
    if (!playing) {
        const action = state.mode === 'browse' ? 'Configuración' : 'Volver';
        cv.roundRect(x + l.actionX, y + 7, l.actionWidth, 23, 5, '#173043');
        cv.text(action, x + l.actionX + l.actionWidth / 2, y + 23, 13, primary, centered);
    }
    if (!playing && state.status === 'cached') cv.text('Catálogo sin conexión', left, y + 23, 13, secondary);
    cv.fillRect(left, top, w - l.left * 2, l.body, '#07111e');

    if (state.mode === 'settings') {
        tdt.settings().forEach(({ label, value }, index) => {
            const row = y + l.settingsTop + index * l.settingsRow;
            cv.roundRect(x + l.settingsX, row, w - 2 * l.settingsX, l.settingsRow - 5, 6,
                state.option === index ? '#183751' : '#0e1b2a');
            cv.text(label, x + l.settingsX + 14, row + 29, 18, primary);
            cv.text(value + '  ›', x + w - l.settingsX - 14, row + 29, 17, turquoise, right);
        });
        return;
    }
    if (playing) {
        const showInfo = item && tdt.overlayVisible(now);
        const listOpen = state.playerChoice !== undefined;
        const playerLeft = listOpen ? detailX : left;
        const playerWidth = detailRight - playerLeft;
        const surface = tdt.video();
        if (surface) {
            const pictureLeft = Math.max(left, clipLeft), pictureRight = Math.min(detailRight, clipRight);
            if (pictureRight > pictureLeft) {
                const aspect = surface.image ? surface.image.w / surface.image.h : 16 / 9;
                const width = Math.max(w - l.left * 2, l.body * aspect);
                const height = width / aspect;
                const pictureX = x + (w - width) / 2, pictureY = top + (l.body - height) / 2;
                cv.clip(pictureLeft, top, pictureRight - pictureLeft, l.body);
                if (surface.image) cv.image(surface.image, pictureX, pictureY, width, height);
                else cv.video(surface.id, pictureX, pictureY, width, height);
                cv.clip(clipLeft, y, clipRight - clipLeft, h);
            }
        }
        const message = {
            error: 'No se ha podido reproducir la emisión',
            unavailable: 'Reproductor no disponible en este equipo', 'no-source': 'Canal sin emisión directa compatible',
            'native-recording': 'Preparando prueba BMW de 30 s…', 'native-waiting': 'Esperando al reproductor BMW…',
            'native-ended': 'Prueba BMW terminada · pulsa para repetir'
        }[state.playback];
        if (message) {
            const detail = state.playback === 'error' && state.playbackDiagnostic;
            fit(cv, message, playerLeft + playerWidth / 2, top + l.body / 2, 20, playerWidth - 24, primary, centered);
            if (detail) fit(cv, detail, playerLeft + playerWidth / 2, top + l.body / 2 + 24, 15, playerWidth - 24, secondary, centered);
        }
        const audioError = {
            'audio-unavailable': 'Audio no disponible', 'audio-alsa': 'Audio · ALSA no disponible',
            'audio-focus-wait': 'Audio · conectando con BMW', 'audio-focus-lost': 'Audio · otra fuente activa',
            'audio-focus-read': 'Audio · BMW no responde',
            'audio-focus-error': 'Audio · foco BMW no disponible',
            'audio-open': 'Audio · no se abre la salida', 'audio-format': 'Audio · formato no admitido',
            'audio-timeout': 'Audio · la salida no arranca', 'audio-stall': 'Audio · ALSA sin avance',
            'audio-pipe': 'Audio · el auxiliar no responde',
            'audio-write': 'Audio · error de escritura',
            'audio-native-sample': 'Prueba BMW · muestra de 30 s'
        }[state.audioStatus];
        if (surface && audioError) {
            const code = /^\w+=(-?\d{1,4})$/.exec(state.audioDiagnostic || '');
            const label = code ? audioError + ' (' + code[1] + ')' : audioError;
            const badgeWidth = cv.textWidth(label, 13) + 24;
            const badgeRight = x + w - (showInfo ? 99 : 18);
            cv.roundRect(badgeRight - badgeWidth, top + 8, badgeWidth, 24, 5, [7, 17, 30, 220]);
            cv.text(label, badgeRight - badgeWidth / 2, top + 24, 13, primary, centered);
        }
        if (showInfo) {
            cv.roundRect(x + w - 86, top + 8, 68, 34, 8, [0, 0, 0, 204]);
            cv.text(tdt.time(now), x + w - 52, top + 31, 18, '#FFFFFF', { align: 'center', font: 'bold' });
            drawTdtOverlay(cv, tdt, item, tdt.program(item, now, false), playerLeft, top + l.body, playerWidth, now);
        }
        if (listOpen) {
            cv.fillRect(left, top, l.detailX - l.left, l.body, '#07111e');
            tdtChannels(cv, tdt, l, left, top, tdt.playerStart(), state.playerChoice, now);
        }
        if (waitingForVideo(state.playback)) drawTdtConnection(cv, playerLeft, top, playerWidth, l.body, state.playback, now);
        return;
    }

    tdtChannels(cv, tdt, l, left, top, state.firstChannel, focused ? state.channel : -1, now);
    if (!item) {
        const status = { loading: 'Cargando canales…', offline: 'No se ha podido descargar el catálogo' }[state.status];
        cv.text(status || 'No hay canales en esta lista', x + w / 2, top + l.body / 2, 20, primary, centered);
        return;
    }
    const programme = tdt.program(item, now, true);
    const detailLeft = Math.max(detailX, clipLeft);
    const visibleRight = Math.min(detailRight, clipRight);
    if (visibleRight <= detailLeft) return;
    cv.noclip();
    cv.clip(detailLeft, top, visibleRight - detailLeft, l.body);
    if (state.art && programme) {
        const imageWidth = Math.max(l.detailWidth, l.body * state.art.w / state.art.h);
        const imageHeight = imageWidth * state.art.h / state.art.w;
        cv.image(state.art, detailX + (l.detailWidth - imageWidth) / 2, top + (l.body - imageHeight) / 2, imageWidth, imageHeight);
        cv.fillRect(detailX, top, l.detailWidth, l.body, [7, 17, 30, 80]);
    }
    cv.gradientRect(detailX, top, l.detailWidth, 88, [[0, [7, 17, 30, 220]], [1, [7, 17, 30, 0]]]);
    const textX = detailX + 15;
    const title = programme ? programme.title : item.name;
    fit(cv, title, textX, top + 27, 23, l.detailWidth - 30, primary, bold);
    const status = state.guideStatus === 'loading' ? 'Cargando programación…' : 'Sin programación disponible';
    const meta = programme ? programmeTimes(tdt, programme).join(' – ') + '  ·  ' + item.name : status;
    fit(cv, meta, textX, top + 49, 13, l.detailWidth - 30, '#c0d6e9');
    if (programme && programme.description) {
        const descriptionWidth = Math.round(l.detailWidth * 0.62);
        const lines = wrap(cv, programme.description.slice(0, 1900), 16, () => descriptionWidth - 20).slice(0, 14);
        cv.roundRect(textX, top + 69, descriptionWidth, lines.length * 21 + 15, 7, [7, 17, 30, 185]);
        lines.forEach((line, row) => fit(cv, line, textX + 10, top + 93 + row * 21, 16, descriptionWidth - 20, primary));
    }
    cv.noclip();
}

function empty(cv, x, y, w, h, status, loading, offline, detail) {
    cv.text(status === 'offline' ? offline : loading, x + w / 2, y + h / 2, 17, primary, centered);
    if (status === 'offline' && detail) fit(cv, detail, x + w / 2, y + h / 2 + 24, 13, w - 36, secondary, centered);
}

function drawCard(cv, card, x, selected, data, state, art, now, vehicle) {
    const { y, h } = viewport;
    const w = card.w;
    const clipLeft = Math.max(x, viewport.x);
    const clipRight = Math.min(x + w, viewport.x + viewport.w);
    if (clipRight <= clipLeft) return;
    cv.clip(clipLeft, y, clipRight - clipLeft, h);
    if (card.id === 'tdtworld' && data.tdt && data.tdt.state.mode === 'player') {
        tdtworld(cv, x, y, w, h, data.tdt, selected, clipLeft, clipRight, now);
        cv.noclip();
        return;
    }
    if (['weather', 'radio', 'news'].includes(card.id)) cv.roundRect(x, y, w, h, 10, '#081C2C');
    else wallpaper(cv, x, w, y, h, selected, false);
    cv.strokeRoundRect(x + 1, y + 1, w - 2, h - 2, 9, 1.6, selected ? '#7793a8' : '#3e4b56');
    cv.gradientRect(x + 1, y + 12, 2, h - 24, [[0, [122, 169, 203, 36]], [0.56, '#cfe9fa'], [1, [122, 169, 203, 10]]]);
    cv.gradientRect(x + w - 3, y + 12, 2, h - 24, [[0, [122, 169, 203, 36]], [0.56, '#cfe9fa'], [1, [122, 169, 203, 10]]]);
    let title = card.title;
    const journey = card.id === 'trip' && (data.tripSummary || tripSummary(vehicle));
    if (journey && journey.stale) title += ' · Última lectura';
    if (card.id === 'weather' && data.weather) {
        const place = weatherPlace(data.weather);
        if (place) title += ' - ' + place;
    }
    const oldForecast = card.id === 'weather' && data.weather && ['offline', 'stale'].includes(data.weatherStatus);
    if (oldForecast) {
        const inset = 16, badgeWidth = 122, badgeX = x + w - inset - badgeWidth;
        fit(cv, title, x + inset, y + 25, 19, badgeX - x - inset - 10, primary, { spacing: 2 });
        cv.roundRect(badgeX, y + 7, badgeWidth, 23, 5, '#263D53');
        cv.text('Sin actualizar', badgeX + badgeWidth / 2, y + 24, 14, '#F1F7FD', { align: 'center' });
    } else fit(cv, title, x + w / 2, y + 25, 19, w - 35, primary, { align: 'center', spacing: 2 });
    if (card.id === 'news' && data.news && data.news.length) {
        cv.text((state.article + 1) + ' / ' + data.news.length, x + w - 30, y + 25, 17, secondary, right);
    }
    cv.rampRect(x + 8, y + 35, w - 16, 2, 0, ['#17383e', '#239696', '#17383e']);

    if (journey) trip(cv, x, y, w, h, journey, data.altitudeHistory);
    if (card.id === 'radio') drawRadio(cv, x, y, w, h, data.radio, now);
    if (card.id === 'weather') {
        if (!data.weather) empty(cv, x, y, w, h, data.weatherStatus,
            data.weatherStatus === 'location' ? 'Esperando posición del coche…' : 'Cargando el tiempo…',
            'El tiempo no está disponible', data.weatherDetail);
        else if (state.weatherPage === 'rain') weatherRain(cv, x, y, w, h, data.weather, state.weatherDay, art);
        else weatherSummary(cv, x, y, w, h, data.weather, art, state, now);
    }
    if (card.id === 'news') news(cv, x, y, w, h, data, state.article, now);
    if (card.id === 'tdtworld' && data.tdt) tdtworld(cv, x, y, w, h, data.tdt, selected, clipLeft, clipRight, now);
    const freshness = data[card.id + 'Status'];
    if (card.id !== 'weather' && freshness === 'offline' && data[card.id]) cv.text('Sin conexión', x + w - 9, y + h - 6, 9, primary, right);
    cv.noclip();
}

function energyPanels(readings, navigation) {
    const active = navigation && navigation.state === 'active';
    const stop = active && Array.isArray(navigation.destinations) && navigation.destinations.some((d) => d.charging && !d.final);
    return readings.filter((_, index) => index === 0 || (active && (index === 3 || stop)));
}

function energy(cv, readings, art, vehicle, navigation, reserved = 0) {
    const { x, y, w, h } = energyBar;
    cv.roundRect(x, y, w, h, 8, '#05080b');
    const available = w - reserved;
    const currentWidth = 262;
    const column = (available - currentWidth) / 3;
    const textSize = reserved ? 22 : 18;
    const baseline = y + h / 2 + 8;
    const prediction = navigation && navigation.state === 'active' && navigation.energy;
    const values = readings.map((r, i) => i === 0 ? r : Object.assign({}, r, {
        soc: prediction && prediction.source === 'bmw' ? prediction[['', 'stopSoc', 'chargedSoc', 'destinationSoc'][i]] : undefined,
        range: undefined
    }));
    energyPanels(values, navigation).forEach(({ label, soc, range }, index) => {
        const left = x + (index ? currentWidth + (index - 1) * column : 0) + 9;
        const end = left + (index ? column : currentWidth) - 16;
        if (!index && vehicle) ({ soc, range } = vehicle);
        const band = soc < 20 ? 'low' : soc < 70 ? 'mid' : 'high';
        if (index && reserved) {
            cv.line(left - 9, y + 5, left - 9, y + h - 5, 1, '#33434e');
            cv.text(label, left, y + 16, 14, secondary);
            if (Number.isFinite(soc)) {
                cv.image(art('battery-' + band), left, y + 22, 25, 16);
            }
            cv.text(Number.isFinite(soc) ? number(soc, 1) + '%' : '–', left + 32, y + 38, 19, primary, bold);
            return;
        }
        const socX = index ? end - 62 : left + 44;
        const batteryX = index ? socX - 24 : left - 3;
        if (index) {
            cv.line(left - 9, y + 5, left - 9, y + h - 5, 1, '#33434e');
            fit(cv, label, left, baseline, textSize, batteryX - left - 3, secondary);
        }
        if (Number.isFinite(soc)) {
            const iconHeight = index ? 14 : 24;
            cv.image(art('battery-' + band), batteryX, y + (h - iconHeight) / 2, index ? 22 : 44, iconHeight);
        }
        fit(cv, Number.isFinite(soc) ? number(soc, 1) + '%' : '–', socX, baseline, textSize, index ? 61 : 73, primary, bold);
        if (index) {
            cv.text('–', end, baseline, textSize, primary, Object.assign({}, bold, right));
        } else {
            if (Number.isFinite(range)) cv.image(art('range'), left + 118, y + (h - 24) / 2, 22, 24);
            fit(cv, Number.isFinite(range) ? range + ' km' : '–', left + 144, baseline, textSize, end - left - 144, primary, bold);
        }
    });
}

function drawToast(cv, { message, severity }) {
    const p = navigationPalettes.night;
    const ink = severity === 'error' ? '#FF717A' : severity === 'warning' ? '#FFD166' : p.accent;
    const width = 508, size = 22, leading = 29, inset = 32, textPadding = 88;
    const textWidth = width - 2 * textPadding;
    const maxLines = 5;
    const lines = wrap(cv, message, size, () => textWidth, bold).slice(0, maxLines + 1);
    if (lines.length > maxLines) {
        lines.length = maxLines;
        lines[maxLines - 1] += '…';
    }
    const boxHeight = 84 + (lines.length - 1) * leading;
    const x = Math.round(map.x + (map.w - width) / 2);
    const y = Math.round((height - boxHeight) / 2);
    const iconX = x + inset + 17, iconY = y + boxHeight / 2;
    cv.roundRect(x, y, width, boxHeight, 12, '#000000');
    cv.strokeRoundRect(x, y, width, boxHeight, 12, 1, p.line);
    cv.circle(iconX, iconY, 17, ink);
    cv.circle(iconX, iconY, 15, '#000000');
    cv.circle(iconX, iconY - 6, 1.8, ink);
    cv.roundRect(iconX - 1.5, iconY - 1, 3, 10, 1.5, ink);
    const textCenter = x + width / 2;
    lines.forEach((line, index) => fit(cv, line, textCenter, y + 49 + leading * index,
        size, textWidth, p.text, { align: 'center', font: 'bold' }));
}

function drawHome(cv, state, scroll, data, art, now, currentVehicle, currentRecords, trace) {
    cv.clear(background);
    cv.roundRect(map.x, map.y, map.w, map.h, 10, '#121c25');
    cv.strokeRoundRect(map.x + 1, map.y + 1, map.w - 2, map.h - 2, 10, 1, '#263641');
    const records = currentRecords || data.telemetry && new Map(data.telemetry.map((row) => [row.signal, row]));
    const vehicle = currentVehicle || vehicleReadings(records, now);
    const theme = data.navigationUi && data.navigationUi.state.theme;
    const night = data.diagnostics || (theme === 'auto' || !theme ? !data.navigation || data.navigation.theme !== 'day' : theme !== 'day');
    const aaVisible = !data.diagnostics && data.aaUi && data.aaUi.state.source === 'aa';
    const menuOpen = !!(data.aaUi && data.aaUi.state.menu);
    const menuFraction = data.menuMotion ? data.menuMotion.update(menuOpen, now) : Number(menuOpen);
    const blocked = data.diagnostics || aaVisible || menuOpen || menuFraction > 0 || !!(data.toast && now < data.toast.until);
    const radar = data.radarMotion ? data.radarMotion.update(data.roadAlert, now, blocked) :
        !blocked && data.roadAlert && { alert: data.roadAlert, fraction: 1 };
    const alert = radar && radar.alert;
    if (data.diagnostics) diagnostics(cv, records, vehicle, now, data);
    else if (aaVisible) drawAA(cv, data.aaUi, night, now);
    else {
        const start = trace && trace.now();
        const sign = alert && bmwBox(data.navigationUi, data.navigation);
        drawNavigation(cv, data.navigation, vehicle, data.mapZoom, now, data.navigationUi, sign && bmwRadarBounds(sign));
        if (trace) trace.mapUs = trace.now() - start;
        if (sign) drawBmwRadar(cv, alert, sign, night, radar.fraction);
    }
    cards.forEach((card, index) => drawCard(cv, card, viewport.x + card.x - scroll,
        state.selected === index, data, state, art, now, vehicle));
    const currentEnergy = data.diagnostics || records || data.navigationUi ? data.vehicleDisplay || vehicle : undefined;
    energy(cv, data.energy, art, currentEnergy, data.navigation, data.aaUi || data.preconditioning ? aaLayout.energyInset : 0);
    drawHomeButton(cv, data.home);
    if (data.aaUi || data.preconditioning) drawPreconditioning(cv, data.preconditioning, now);
    drawSettings(cv, data.aaUi);
    drawMenu(cv, data.aaUi, menuFraction);
    if (data.toast && now < data.toast.until) {
        const { fadeAt, until } = data.toast;
        if (fadeAt === undefined) drawToast(cv, data.toast);
        else {
            const t = Math.max(0, (now - fadeAt) / (until - fadeAt));
            cv.alpha(1 - t * t * (3 - 2 * t));
            drawToast(cv, data.toast);
            cv.alpha(1);
        }
    }
    return vehicle;
}

module.exports = { clampDiagnosticOffset, diagnosticFirstRow, diagnosticRow, drawHome, energyPanels };
