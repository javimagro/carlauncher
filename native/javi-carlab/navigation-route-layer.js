'use strict';
const { Recorder } = require('./vendor/kit_record');
const { cameraKey, clipSegment } = require('./navigation-map');
const { routeStyle } = require('./map-style');
const { routeCoordinates, motorwayExitArrow } = require('./navigation-route-position');

const segmentsPerRange = 64;
function routeRanges(points) {
    const ranges = [];
    for (let start = 0; start + 2 < points.length; start += segmentsPerRange * 2) {
        const end = Math.min(points.length - 2, start + segmentsPerRange * 2);
        let west = points[start], east = west, north = points[start + 1], south = north;
        for (let i = start + 2; i <= end; i += 2) {
            west = Math.min(west, points[i]); east = Math.max(east, points[i]);
            north = Math.min(north, points[i + 1]); south = Math.max(south, points[i + 1]);
        }
        ranges.push({ start, end, west, east, north, south });
    }
    return ranges;
}

function visibleRange(range, bounds) {
    const margin = 1e-8;
    if (range.south < bounds.north - margin || range.north > bounds.south + margin) return false;
    const start = range.west - bounds.centre, end = range.east - bounds.centre;
    // Projection wraps each vertex onto the camera's half of the world. A
    // range spanning that seam must still run through the segment clipper.
    if (start <= -128 + margin && end >= -128 - margin || start <= 128 + margin && end >= 128 - margin) return true;
    const wrapping = start < -128 ? 256 : start >= 128 ? -256 : 0;
    return range.west + wrapping <= bounds.east + margin && range.east + wrapping >= bounds.west - margin;
}

function drawStroke(cv, [a, b], width, color, scales) {
    if (!scales) { cv.line(a[0], a[1], b[0], b[1], width, color); return; }
    const [startScale, endScale] = scales, start = width * startScale, end = width * endScale;
    if (Math.abs(start - end) < .5) {
        cv.line(a[0], a[1], b[0], b[1], (start + end) / 2, color);
        return;
    }
    // A long section can cross most of the view. Taper along its projected
    // axis and use round joins so consecutive segments keep a solid stroke.
    const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
    const nx = -dy / (length * 2), ny = dx / (length * 2);
    cv.quad([[a[0] + nx * start, a[1] + ny * start], [a[0] - nx * start, a[1] - ny * start],
        [b[0] - nx * end, b[1] - ny * end], [b[0] + nx * end, b[1] + ny * end]], color);
    cv.circle(a[0], a[1], start / 2, color);
    cv.circle(b[0], b[1], end / 2, color);
}

function createRouteLayer() {
    let lastRoute, lastKey, recording, points, ranges, routePixels;
    let arrowRoute, arrowKey, arrow;
    function clear() {
        lastRoute = lastKey = recording = points = ranges = routePixels = undefined;
        arrowRoute = arrowKey = arrow = undefined;
    }
    function drawExit(cv, route, at, turn, camera, projection, night) {
        if (!at || !Number.isFinite(at.latitude) || !Number.isFinite(at.longitude) ||
            !turn || !turn.highwayExit || !turn.exitLinks ||
            !Number.isFinite(turn.metres) || turn.metres < 0 || turn.metres > 350 || camera.zoom < 14) return;
        const key = JSON.stringify([at.latitude.toFixed(5), at.longitude.toFixed(5), turn.metres, turn.exitLinks, turn.exitPoint]);
        if (route !== arrowRoute || key !== arrowKey) {
            arrowRoute = route;
            arrowKey = key;
            arrow = motorwayExitArrow(route, at, turn);
        }
        if (!arrow) return;
        const anchor = projection.screen(arrow.anchor), from = projection.screen(arrow.before), to = projection.screen(arrow.after);
        if (!anchor || !from || !to) return;
        const [x, y] = anchor;
        const stepX = to[0] - from[0], stepY = to[1] - from[1], length = Math.hypot(stepX, stepY);
        const start = projection.screen(arrow.spanStart) || from, end = projection.screen(arrow.spanEnd) || to;
        const room = Math.min(Math.hypot(x - start[0], y - start[1]), Math.hypot(end[0] - x, end[1] - y));
        const style = routeStyle(camera.zoom, night);
        const width = style.width * (camera.perspective ? Math.min(1, projection.strokeScale(y)) : 1);
        if (length < 1 || room < 6.5 || width < 5) return;
        const dx = stepX / length, dy = stepY / length;
        const half = width * .58, depth = width * .62;
        const tailX = x - dx * depth, tailY = y - dy * depth;
        const tipX = x + dx * depth, tipY = y + dy * depth;
        const left = [tailX - dy * half, tailY + dx * half], right = [tailX + dy * half, tailY - dx * half];
        cv.line(left[0], left[1], tipX, tipY, 4, style.arrowEdge);
        cv.line(right[0], right[1], tipX, tipY, 4, style.arrowEdge);
        cv.line(left[0], left[1], tipX, tipY, 2.4, style.arrow);
        cv.line(right[0], right[1], tipX, tipY, 2.4, style.arrow);
    }
    return { clear, drawExit, draw(cv, route, camera, projection, box, night) {
        const key = cameraKey(camera, box) + ',' + night;
        if (lastRoute !== route) {
            points = routeCoordinates(route);
            ranges = routeRanges(points);
            lastRoute = route; lastKey = undefined;
        }
        if (lastKey !== key) {
            recording = recording || new Recorder(cv.w, cv.h);
            recording.reset();
            const { ink, edge, width, outer } = routeStyle(camera.zoom, night);
            // The caller clips the painted pixels. Cull the centreline only
            // after allowing for the full outline and its antialiased edge.
            const margin = outer / 2 + 1;
            const strokeBox = { x: box.x - margin, y: box.y - margin, w: box.w + 2 * margin, h: box.h + 2 * margin };
            const visibleSegments = [];
            const bounds = ranges.length > 1 && projection.groundBounds && projection.groundBounds(strokeBox);
            let previous = [0, 0], next = [0, 0], lastEnd = -1;
            for (const range of ranges) {
                if (bounds && !visibleRange(range, bounds)) continue;
                if (range.start !== lastEnd) projection.groundWorld(points[range.start], points[range.start + 1], previous);
                for (let i = range.start + 2; i <= range.end; i += 2) {
                    projection.groundWorld(points[i], points[i + 1], next);
                    const line = projection.segment(previous, next), reused = previous;
                    previous = next; next = reused;
                    const visible = line && clipSegment(line[0], line[1], strokeBox);
                    if (visible) visibleSegments.push(visible);
                }
                lastEnd = range.end;
            }
            // Draw the whole outline first so the next short segment cannot cover the blue stroke.
            const scales = camera.perspective && visibleSegments.map(([a, b]) =>
                [Math.min(1, projection.strokeScale(a[1])), Math.min(1, projection.strokeScale(b[1]))]);
            visibleSegments.forEach((line, i) => drawStroke(recording, line, outer, edge, scales && scales[i]));
            visibleSegments.forEach((line, i) => drawStroke(recording, line, width, ink, scales && scales[i]));
            // Round outward to half pixels so contiguous straight pieces can
            // share label obstacles without hiding a wider part of the stroke.
            const segmentPadding = scales ? scales.map(([a, b]) => Math.ceil(outer * Math.max(a, b)) / 2) : undefined;
            const hasCentreline = visibleSegments.some(([a, b]) => !!clipSegment(a, b, box));
            routePixels = { segments: visibleSegments, padding: outer / 2, segmentPadding, hasCentreline };
            lastKey = key;
        }
        cv.append(recording);
        return routePixels;
    } };
}
module.exports = { createRouteLayer };
