'use strict';
const { Recorder } = require('./vendor/kit_record');
const { clipSegment } = require('./navigation-map');
const { map } = require('./drivehub-state');

function createRouteLayer() {
    let lastRoute, lastKey, recording;
    function clear() { lastRoute = lastKey = recording = undefined; }
    return { clear, draw(cv, route, camera, projection, box, night) {
        const vp = camera.viewport || map;
        const key = [camera.latitude, camera.longitude, camera.zoom, camera.bearing, camera.perspective,
            vp.x, vp.y, vp.w, vp.h, box.x, box.y, box.w, box.h, night].join(',');
        if (lastRoute !== route || lastKey !== key) {
            recording = recording || new Recorder(cv.w, cv.h);
            recording.reset();
            let previous = projection.ground(route[0]);
            for (let i = 1; i < route.length; i++) {
                const next = projection.ground(route[i]), line = projection.segment(previous, next);
                previous = next;
                const visible = line && clipSegment(line[0], line[1], box);
                if (!visible) continue;
                const [a, b] = visible;
                recording.line(a[0], a[1], b[0], b[1], 11, night ? '#143A5C' : '#FFFFFF');
                recording.line(a[0], a[1], b[0], b[1], 6, night ? '#74C0FF' : '#2375CD');
            }
            lastRoute = route; lastKey = key;
        }
        cv.append(recording);
    } };
}
module.exports = { createRouteLayer };
