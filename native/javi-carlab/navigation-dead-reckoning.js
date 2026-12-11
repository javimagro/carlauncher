'use strict';

const { angleDelta } = require('./navigation-map');
const earthRadius = 6371000, radians = Math.PI / 180;
const maxSampleAge = 6000, maxStep = 3000, maxLoss = 90000, maxDistance = 2500;
const fresh = (at, now) => Number.isFinite(at) && now >= at && now - at < maxSampleAge;

function createDeadReckoning() {
    let fixAt, origin, stepAt, previousHeading, east, north, travelled;
    function reset() { fixAt = origin = stepAt = previousHeading = undefined; }
    return {
        reset,
        update(vehicle, now, clock = now) {
            const { location, heading, speed, direction } = vehicle;
            const sampledAt = Number.isFinite(vehicle.positionSampledAt) ? vehicle.positionSampledAt : now;
            if (location && sampledAt <= now && (fixAt === undefined || sampledAt > fixAt)) {
                fixAt = sampledAt;
                origin = location;
                east = north = travelled = 0;
                stepAt = clock; previousHeading = heading;
                return;
            }
            if (!origin) return;
            const elapsed = clock - stepAt;
            stepAt = clock;
            const valid = elapsed >= 0 && elapsed <= maxStep && now >= fixAt && now - fixAt <= maxLoss &&
                Number.isFinite(heading) && fresh(vehicle.headingSampledAt, now) &&
                Number.isFinite(speed) && speed >= 0 && speed <= 300 && fresh(vehicle.speedSampledAt, now);
            if (!valid) { origin = undefined; return; }
            const kmh = speed > .5 && direction !== 0 ? speed : 0;
            const metres = kmh * elapsed / 3600;
            travelled += metres;
            if (travelled > maxDistance) { origin = undefined; return; }
            const bearing = Number.isFinite(previousHeading) ? previousHeading + angleDelta(previousHeading, heading) / 2 : heading;
            if (elapsed) previousHeading = heading;
            if (metres) {
                const signed = direction === -1 ? -metres : metres;
                east += signed * Math.sin(bearing * radians);
                north += signed * Math.cos(bearing * radians);
            }
            if (location) return;
            const latitude = origin.latitude + north / earthRadius / radians;
            const convergence = Math.cos(origin.latitude * radians);
            if (Math.abs(latitude) >= 85 || convergence <= 0) { origin = undefined; return; }
            const longitude = (origin.longitude + east / (earthRadius * convergence * radians) + 540) % 360 - 180;
            return { point: { latitude, longitude }, moving: kmh > 0 };
        }
    };
}

module.exports = { createDeadReckoning };
