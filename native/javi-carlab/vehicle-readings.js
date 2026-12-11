'use strict';

const distanceUnits = { 1: 'km', 2: 'mi', KILOMETERS: 'km', MILES: 'mi' };
const consumptionUnits = { 1: 'kWh/100 km', 5: 'kWh/100 mi', KWH: 'kWh/100 km', KWH_100MI: 'kWh/100 mi' };
const thermalNames = [
    'NO_THERMAL_LIMITATIONS', 'THERMAL_LIMITATIONS_COLD', 'CONDITIONAL_THERMAL_LIMITATIONS_COLD',
    'THERMAL_LIMITATIONS_HOT', 'CONDITIONAL_THERMAL_LIMITATIONS_HOT'
];
const thermalLabels = [
    'Sin limitaciones', 'Limitación por frío', 'Limitación condicional por frío',
    'Limitación por calor', 'Limitación condicional por calor'
];
const valid = (raw, max) => Number.isInteger(raw) && raw >= 0 && raw <= max;

function staleSample(record, now) {
    return Number.isFinite(record.sampledAt) && (now < record.sampledAt ||
        Number.isFinite(record.freshForMs) && now - record.sampledAt >= record.freshForMs);
}

function freshFields(records, signal, now) {
    const record = records && records.get(signal);
    return record && record.status === 'sample' && !staleSample(record, now) && record.fields || {};
}

function thermalStatus(value) {
    const index = Number.isInteger(value) ? value : thermalNames.indexOf(value);
    return thermalLabels[index];
}

function currentConsumption(fields) {
    const unit = consumptionUnits[fields['bcUnits.currentConsumptionElectric']];
    const raw = fields['active.consumptionElectricCurrentDigit'];
    if (unit && valid(raw, 0xfffffffc)) return { value: (raw - 65535) / 10, unit };
}

function journeyReading(fields, period) {
    const distanceUnit = distanceUnits[fields['bcUnits.tachoDigital']];
    const averageUnit = consumptionUnits[fields['bcUnits.averageConsumptionElectric']];
    const distance = fields[period + '.counterDistance'];
    const average = fields[period + '.consumptionElectricAverageDigit'];
    const speed = fields[period + '.speedAverage'];
    const duration = ['day', 'hour', 'minute', 'second'].map((part) => fields[period + '.dateTimeTrip.' + part]);
    const [d, h, m, s] = duration;
    return {
        distanceUnit, averageUnit,
        distance: distanceUnit && valid(distance, 0xfffffffc) ? distance / 10 : undefined,
        average: averageUnit && valid(average, 0xfffffffc) ? (average - 65535) / 10 : undefined,
        speed: distanceUnit && valid(speed, 0xfffc) ? speed / 10 : undefined,
        duration: valid(d, 0xfffe) && valid(h, 23) && valid(m, 59) && valid(s, 59) ?
            d * 86400 + h * 3600 + m * 60 + s : undefined
    };
}

function positionTime(fields, receivedAt) {
    if (!Number.isFinite(receivedAt) || fields['utcDateTime.date.invalid'] !== false ||
        fields['utcDateTime.time.invalid'] !== false) return receivedAt;
    const [year, month, day] = ['year', 'month', 'day'].map(name => fields['utcDateTime.date.' + name]);
    const [hour, minute, seconds] = ['hour', 'minute', 'seconds'].map(name => fields['utcDateTime.time.' + name]);
    if (!valid(year, 9999) || year < 2000 || !valid(month, 12) || month < 1 || !valid(day, 31) || day < 1 ||
        !valid(hour, 23) || !valid(minute, 59) || !valid(seconds, 59)) return receivedAt;
    const utc = Date.UTC(year, month - 1, day, hour, minute, seconds);
    if (new Date(utc).getUTCDate() !== day || utc > receivedAt + 2000) return receivedAt;
    return Math.min(receivedAt, utc);
}

function vehicleReadings(records, now) {
    const field = (signal) => freshFields(records, signal, now);
    const battery = field('statusChargeOfBatteryHybrid').displayChargingConditionHighVoltageStorage;
    const range = field('displayRangeElectricVehicle').displayRangeElectricVehicle;
    const outside = field('ExteriorTemperature').temperatureExterior;
    const batteryTemperature = field('statusBatteryTemperature').actualValueTemperatureHighVoltageStorage;
    const speed = field('statusCarSpeed2').speedVehicleCentreOfGravity;
    const speedRecord = records && records.get('statusCarSpeed2');
    const navigationLocation = field('currentLocation');
    const headingRecord = records && records.get('currentLocation');
    const angle = navigationLocation.heading;
    const heading = navigationLocation.coordinatesValid === true && Number.isFinite(angle) && angle >= -180 && angle <= 360 ?
        (angle + 360) % 360 : undefined;
    const motion = field('drivingDirection').drivingDirectionConfirmed;
    const direction = [0, 'FAHRZEUG_STEHT'].includes(motion) ? 0 : [2, 'FAHRZEUG_FAEHRT_RUECKWAERTS'].includes(motion) ? -1 :
        [1, 'FAHRZEUG_FAEHRT_VORWAERTS'].includes(motion) ? 1 : undefined;
    const position = field('rawPositionData');
    const positionRecord = records && records.get('rawPositionData');
    const positionSampledAt = positionTime(position, positionRecord && positionRecord.sampledAt);
    const hasRecentPosition = !Number.isFinite(positionSampledAt) || now >= positionSampledAt && now - positionSampledAt <= 12000;
    const lat = position['position.latitude'];
    const lon = position['position.longitude'];
    const journey = field('bcDataAll');
    const journeyRecord = records && records.get('bcDataAll');
    const energy = field('batteryEnergyHv');
    const power = field('batteryPowerHv').kw;
    const preconditioning = field('statusPredictiveThermalManagement').preconditioningActive;
    return {
        soc: valid(battery, 200) ? battery / 2 : undefined,
        range: valid(range, 4094) ? range : undefined,
        outside: valid(outside, 254) ? outside / 2 - 40 : undefined,
        batteryTemperature: valid(batteryTemperature, 254) ? batteryTemperature - 50 : undefined,
        preconditioning: typeof preconditioning === 'boolean' ? preconditioning : undefined,
        speed: valid(speed, 0xfffe) ? speed / 64 : undefined,
        speedSampledAt: speedRecord && speedRecord.sampledAt,
        heading, headingSampledAt: headingRecord && headingRecord.sampledAt, direction,
        altitude: position['position.heightValid'] === true ? position['position.height.rawLengthMeter'] : undefined,
        location: hasRecentPosition && position.fixType !== 0 && position.fixType !== 'NO_FIX' &&
            position['position.coordinatesValid'] === true && Number.isFinite(lat) && Math.abs(lat) <= 90 &&
            Number.isFinite(lon) && Math.abs(lon) <= 180 ? { latitude: lat, longitude: lon } : undefined,
        positionSampledAt,
        power: Number.isFinite(power) ? power : undefined,
        batteryEnergy: energy.capacityWh > 0 && valid(energy.capacityWh, 200000) && valid(energy.availableWh, energy.capacityWh)
            ? { availableWh: energy.availableWh, capacityWh: energy.capacityWh } : undefined,
        currentConsumption: currentConsumption(journey),
        journeySampledAt: journeyRecord && journeyRecord.sampledAt,
        trip: journeyReading(journey, 'trip'),
        factory: journeyReading(journey, 'factory')
    };
}

function comfortReadings(records, now) {
    function fresh(signal) {
        const row = records && records.get(signal);
        if (!row || !Number.isFinite(row.sampledAt) || row.sampledAt > now ||
            !Number.isFinite(row.freshForMs) || row.freshForMs <= 0) return {};
        return freshFields(records, signal, now);
    }
    const system = fresh('statusClimateSystemOn'), ac = fresh('statusAirCondAC'), temperature = fresh('statusTemperature');
    const heatedSeats = fresh('statusSeatClimateHeating'), wheel = fresh('heatingState'), windows = fresh('windowStatus');
    const climate = {}, windowMovement = {}, windowPosition = {};
    const bool = (value) => typeof value === 'boolean' ? value : undefined;
    const movement = ['NO_MOVEMENT', 'CLOSING', 'OPENING'];
    const zones = { ALL_ZONES: 'all', DRIVER: 'driver', PASSENGER: 'passenger', DRIVER_2ND_TIER: 'rearDriver',
        PASSENGER_2ND_TIER: 'rearPassenger', DRIVER_3RD_TIER: 'thirdRowDriver', PASSENGER_3RD_TIER: 'thirdRowPassenger' };
    for (const zone of Object.keys(zones)) {
        const target = temperature[zone];
        const readings = { systemOn: bool(system[zone]), acButtonOn: bool(ac[zone]),
            targetCelsius: Number.isFinite(target) && target >= 10 && target <= 40 ? target : undefined,
            seatHeatingLevel: valid(heatedSeats[zone], 3) ? heatedSeats[zone] : undefined };
        if (Object.values(readings).some(value => value !== undefined)) climate[zones[zone]] = readings;
    }
    const windowSources = [
        ['DRIVER', 'driver', 'DRD', 'DRD'], ['PASSENGER', 'passenger', 'PSD', 'PSD'],
        ['DRIVERREAR', 'rearDriver', 'DVDR', 'DRDR'], ['PASSENGERREAR', 'rearPassenger', 'PSDR', 'PSDR']
    ];
    const positions = ['FENSTER_GESCHLOSSEN', 'ZWISCHENSTELLUNG', 'FENSTER_OFFEN'];
    for (const [seat, label, signal, field] of windowSources) {
        const raw = windows[seat], state = Number.isInteger(raw) ? movement[raw] : raw;
        if (movement.includes(state)) windowMovement[label] = state;
        const reported = fresh('statusWindowsRoofMaster' + signal)['statusPositionWindowRegulator' + field];
        const index = Number.isInteger(reported) ? reported : positions.indexOf(reported);
        if (valid(index, 2)) windowPosition[label] = ['closed', 'partly_open', 'open'][index];
    }
    const wheelHeating = wheel.functionalityCoded === true && wheel.availability === true ? bool(wheel.heating) : undefined;
    return { climate, steeringWheelHeating: wheelHeating, windowMovement, windowPosition,
        ambientLightingOn: bool(fresh('ambientLightActive').value) };
}

function tripSummary(vehicle) {
    const { trip, factory } = vehicle;
    const compatible = (trip.distanceUnit === 'km' && trip.averageUnit === 'kWh/100 km') ||
        (trip.distanceUnit === 'mi' && trip.averageUnit === 'kWh/100 mi');
    return { distance: trip.distance, distanceUnit: trip.distanceUnit, duration: trip.duration,
        speed: trip.speed, speedUnit: trip.speedUnit || trip.distanceUnit, average: trip.average, averageUnit: trip.averageUnit,
        historicalAverage: factory && factory.average, historicalUnit: factory && factory.averageUnit,
        altitude: vehicle.altitude, outside: vehicle.outside, batteryTemperature: vehicle.batteryTemperature,
        energy: compatible && Number.isFinite(trip.distance) && Number.isFinite(trip.average) ?
            Math.max(0, trip.average * trip.distance / 100) : undefined };
}

function distanceReset(previous, current) {
    return previous && previous.distanceUnit === current.distanceUnit &&
        Number.isFinite(previous.distance) && Number.isFinite(current.distance) && current.distance < previous.distance;
}

const displaySignals = {
    soc: 'statusChargeOfBatteryHybrid', range: 'displayRangeElectricVehicle', outside: 'ExteriorTemperature',
    batteryTemperature: 'statusBatteryTemperature', power: 'batteryPowerHv', altitude: 'rawPositionData'
};
const tripValues = ['distance', 'duration', 'speed', 'average', 'historicalAverage', 'energy', 'altitude', 'outside', 'batteryTemperature'];

function createVehicleDisplay() {
    const last = {};
    const lastSample = new Map();
    let trip = {}, factory, energy;

    function accept(records, signal, now) {
        const record = records && records.get(signal);
        if (!record || record.status !== 'sample' || staleSample(record, now)) return false;
        const at = Number.isFinite(record.sampledAt) ? record.sampledAt : now;
        if (at > now || at < lastSample.get(signal)) return false;
        lastSample.set(signal, at);
        return true;
    }

    function rememberTrip(current) {
        if (distanceReset(trip, current) || (Number.isFinite(current.duration) && current.duration < trip.duration)) {
            trip = {};
            energy = undefined;
        }
        const next = Object.assign({}, trip);
        if (Number.isFinite(current.duration)) next.duration = current.duration;
        if (Number.isFinite(current.distance)) {
            next.distance = current.distance;
            next.distanceUnit = current.distanceUnit;
        }
        if (Number.isFinite(current.speed)) {
            next.speed = current.speed;
            next.speedUnit = current.distanceUnit;
        }
        if (Number.isFinite(current.average)) {
            next.average = current.average;
            next.averageUnit = current.averageUnit;
        }
        trip = next;
    }

    function readings(vehicle) {
        return Object.assign({}, vehicle, last, { trip, factory });
    }

    return {
        update(vehicle, records, now) {
            for (const key of Object.keys(displaySignals)) {
                if (accept(records, displaySignals[key], now) && Number.isFinite(vehicle[key])) last[key] = vehicle[key];
            }
            if (!accept(records, 'bcDataAll', now)) return;
            rememberTrip(vehicle.trip);
            if (Number.isFinite(vehicle.factory.average)) factory = vehicle.factory;
            const currentEnergy = tripSummary(vehicle).energy;
            if (Number.isFinite(currentEnergy)) energy = currentEnergy;
        },
        readings,
        summary(vehicle) {
            const retained = tripSummary(readings(vehicle));
            retained.energy = energy;
            const live = tripSummary(vehicle);
            retained.stale = tripValues.some(key => Number.isFinite(retained[key]) && retained[key] !== live[key]);
            return retained;
        }
    };
}

module.exports = { vehicleReadings, comfortReadings, journeyReading, staleSample, thermalStatus, tripSummary, distanceReset, createVehicleDisplay };
