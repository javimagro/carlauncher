'use strict';

const { world } = require('./navigation-map');
const { distance } = require('./navigation-model');

const worldCircumference = 40075017;
const projectedRoutes = new WeakMap();

// The navigation model replaces the route array when its geometry changes.
function routeCoordinates(route) {
    let points = projectedRoutes.get(route);
    if (!points) {
        points = new Float64Array(route.length * 2);
        for (let i = 0; i < route.length; i++) {
            const [x, y] = route[i].mercator || world(route[i], 0);
            points[i * 2] = x; points[i * 2 + 1] = y;
        }
        projectedRoutes.set(route, points);
    }
    return points;
}

function separateRouteVisits(route, earlier, later) {
    let metres = 0;
    for (let i = earlier.index; i <= later.index; i++) {
        const begin = i === earlier.index ? earlier.fraction : 0, end = i === later.index ? later.fraction : 1;
        metres += (end - begin) * distance(route[i - 1], route[i]);
        if (metres > 20) return true;
    }
    return false;
}

function routeProgress(route, at, tolerance = 30) {
    if (!at || route.length < 2) return;
    const coordinates = routeCoordinates(route), [x, y] = world(at, 0);
    const metresPerPixel = worldCircumference * Math.cos(at.latitude * Math.PI / 180) / 256;
    const radius = tolerance / metresPerPixel, radiusSquared = radius * radius, nearby = [];
    const localX = px => (px - x + 384) % 256 - 128;
    let best;
    let ax = localX(coordinates[0]), ay = coordinates[1] - y;
    for (let offset = 2; offset < coordinates.length; offset += 2) {
        const bx = localX(coordinates[offset]), by = coordinates[offset + 1] - y;
        if (Math.abs(ax - bx) <= 128 &&
            Math.min(ax, bx) <= radius && Math.max(ax, bx) >= -radius &&
            Math.min(ay, by) <= radius && Math.max(ay, by) >= -radius) {
            const dx = bx - ax, dy = by - ay, square = dx * dx + dy * dy;
            if (square) {
                const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / square));
                const ex = ax + t * dx, ey = ay + t * dy, errorSquared = ex * ex + ey * ey;
                if (errorSquared <= radiusSquared) {
                    const match = { index: offset / 2, fraction: t, errorSquared };
                    if (!best || errorSquared < best.errorSquared) best = match;
                    nearby.push(match);
                }
            }
        }
        ax = bx; ay = by;
    }
    if (!best) return;
    // Dense samples on the same road are one match. A separate visit at a
    // similar distance from the GPS fix would put the labels on the wrong leg.
    const similarError = Math.sqrt(best.errorSquared) + 4 / metresPerPixel;
    const similar = nearby.filter(match => match.errorSquared <= similarError * similarError);
    if (separateRouteVisits(route, similar[0], best) ||
        separateRouteVisits(route, best, similar[similar.length - 1])) return;
    return best;
}

function between(from, to, fraction) {
    const longitude = ((to.longitude - from.longitude + 540) % 360) - 180;
    return { latitude: from.latitude + fraction * (to.latitude - from.latitude),
        longitude: ((from.longitude + fraction * longitude + 540) % 360) - 180 };
}

function routeSection(route, progress, begin, end) {
    const points = [];
    let travelled = 0, start = progress.fraction;
    for (let i = progress.index; i < route.length && travelled < end; i++) {
        const from = route[i - 1], to = route[i], length = distance(from, to);
        const finish = travelled + (1 - start) * length;
        if (length && finish > begin) {
            const first = start + Math.max(0, begin - travelled) / length;
            if (!points.length) points.push(first ? between(from, to, first) : from);
            points.push(finish > end ? between(from, to, start + (end - travelled) / length) : to);
        }
        travelled = finish;
        start = 0;
    }
    return points;
}

function metresAlong(route, progress, point, limit, tolerance = 8) {
    const match = routeProgress(route, point, tolerance);
    if (!match || match.index < progress.index ||
        match.index === progress.index && match.fraction < progress.fraction) return;
    let metres = 0;
    for (let i = progress.index; i <= match.index; i++) {
        const start = i === progress.index ? progress.fraction : 0;
        const end = i === match.index ? match.fraction : 1;
        metres += (end - start) * distance(route[i - 1], route[i]);
        if (metres > limit) return;
    }
    return metres;
}

function metresToJunction(route, progress, point, reported) {
    const metres = metresAlong(route, progress, point, reported + 45);
    if (metres >= reported - 45) return metres;
}

function metresToRoundaboutExit(route, progress, link, reported) {
    // The link can be stored against the direction of travel. Use the first
    // endpoint visited by the active route, provided it also visits the other.
    const from = metresAlong(route, progress, link.from, reported + 800);
    if (from === undefined) return;
    const to = metresAlong(route, progress, link.to, reported + 800);
    if (to === undefined || Math.abs(to - from) < 9) return;
    const first = Math.min(from, to);
    if (first >= reported - 45 && first <= reported + 350) return first;
}

function routeSamples(route, progress, offsets) {
    const points = [];
    let travelled = 0, start = progress.fraction;
    for (let i = progress.index; i < route.length && points.length < offsets.length; i++) {
        const from = route[i - 1], to = route[i], length = distance(from, to);
        const finish = travelled + (1 - start) * length;
        while (length && points.length < offsets.length && offsets[points.length] <= finish) {
            points.push(between(from, to, start + (offsets[points.length] - travelled) / length));
        }
        travelled = finish;
        start = 0;
    }
    return points;
}

function motorwayExitArrow(route, at, turn) {
    const outgoing = (turn.exitLinks || []).filter(link => link.outgoing === true);
    if (outgoing.length !== 1) return;
    const link = outgoing[0], progress = routeProgress(route, at);
    if (!progress || turn.exitPoint && Math.min(distance(turn.exitPoint, link.from), distance(turn.exitPoint, link.to)) > 12) return;
    const limit = turn.metres + 350;
    const from = metresAlong(route, progress, link.from, limit, 6);
    const to = metresAlong(route, progress, link.to, limit, 6);
    if (from === undefined || to === undefined) return;
    const start = Math.min(from, to), end = Math.max(from, to);
    if (Math.abs(start - turn.metres) > 45 || end - start < 18) return;

    // Measure along the curve so the arrow does not depend on export sampling.
    const begin = start + Math.min(42, (end - start) / 4), finish = Math.min(end - 4, start + 140);
    const centre = (begin + finish) / 2, headingSpan = Math.min(7, (finish - begin) / 4);
    const [spanStart, before, anchor, after, spanEnd] = routeSamples(route, progress,
        [begin, centre - headingSpan, centre, centre + headingSpan, finish]);
    if (spanEnd) return { spanStart, before, anchor, after, spanEnd };
}

module.exports = { routeCoordinates, routeProgress, between, routeSection, metresToJunction, metresToRoundaboutExit, motorwayExitArrow };
