'use strict';
const { Recorder } = require('./vendor/kit_record');
const { clipSegment, world } = require('./navigation-map');
const { map } = require('./drivehub-state');

function createRouteLayer() {
    let lastRoute, lastKey, recording, points;
    function clear() { lastRoute = lastKey = recording = points = undefined; }
    return { clear, draw(cv, route, camera, projection, box, night) {
        const vp = camera.viewport || map;
        const key = [camera.latitude, camera.longitude, camera.zoom, camera.bearing, camera.perspective, camera.pitch, camera.streetView,
            vp.x, vp.y, vp.w, vp.h, box.x, box.y, box.w, box.h, night].join(',');
        if (lastRoute !== route) {
            points = new Float64Array(route.length * 2);
            for (let i = 0; i < route.length; i++) {
                const [x, y] = route[i].mercator || world(route[i], 0);
                points[i * 2] = x; points[i * 2 + 1] = y;
            }
            lastRoute = route; lastKey = undefined;
        }
        if (lastKey !== key) {
            recording = recording || new Recorder(cv.w, cv.h);
            recording.reset();
            const visibleSegments = [];
            let previous = projection.groundWorld(points[0], points[1]), next = [0, 0];
            for (let i = 2; i < points.length; i += 2) {
                projection.groundWorld(points[i], points[i + 1], next);
                const line = projection.segment(previous, next), reused = previous;
                previous = next; next = reused;
                const visible = line && clipSegment(line[0], line[1], box);
                if (!visible) continue;
                visibleSegments.push(visible);
            }
            // Draw the whole outline first so the next short segment cannot cover the blue stroke.
            for (const [a, b] of visibleSegments)
                recording.line(a[0], a[1], b[0], b[1], 11, night ? '#143A5C' : '#FFFFFF');
            for (const [a, b] of visibleSegments)
                recording.line(a[0], a[1], b[0], b[1], 6, night ? '#74C0FF' : '#2375CD');
            lastKey = key;
        }
        cv.append(recording);
    } };
}
module.exports = { createRouteLayer };
