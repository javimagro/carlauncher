'use strict';

const { project, clipSegment } = require('../../native/javi-carlab/navigation-map');

// CarLauncher at 788be1ca. The units are km/h and Web Mercator zoom levels.
const speedZoom = [[10, 16.5], [35, 13.5], [70, 12.6], [100, 11.9], [130, 11.1]];
const roadStyle = {
    local: { color: '#aeb4ba', width: 1.25, minZoom: 14 },
    arterial: { color: '#b7bdc3', width: 2, minZoom: 12 },
    highway: { color: '#c0c6cc', width: 2.8, minZoom: 0 }
};

function zoomForSpeed(speed) {
    for (let i = 0; i < speedZoom.length; i++) {
        const [upper, far] = speedZoom[i];
        if (speed <= upper) {
            if (!i) return far;
            const [lower, near] = speedZoom[i - 1];
            return near + (far - near) * (speed - lower) / (upper - lower);
        }
    }
    return speedZoom[speedZoom.length - 1][1];
}

function createFreeMapCamera() {
    let zoom = 13.5;
    let lastAt, closerSince;
    return {
        update(speed, at) {
            if (!Number.isFinite(at) || at < 0 || (lastAt !== undefined && at <= lastAt)) return zoom;
            const first = lastAt === undefined;
            const elapsed = first ? 0 : Math.min(1000, at - lastAt);
            lastAt = at;
            if (!Number.isFinite(speed) || speed < 0 || speed > 350) {
                closerSince = undefined;
                return zoom;
            }
            const target = zoomForSpeed(speed);
            if (first) return (zoom = target);
            if (Math.abs(target - zoom) < 0.08) {
                closerSince = undefined;
                return zoom;
            }
            if (target > zoom) {
                if (closerSince === undefined) closerSince = at;
                if (at - closerSince < 4000) return zoom;
            } else {
                closerSince = undefined;
            }
            const step = 0.3 * elapsed / 1000;
            zoom += Math.min(step, Math.max(-step, target - zoom));
            return zoom;
        }
    };
}

function drawFreeMap(cv, area, position, zoom, roads) {
    cv.roundRect(area.x, area.y, area.w, area.h, 12, '#202a32');
    if (!position || !Array.isArray(roads)) return;
    const camera = { latitude: position.latitude, longitude: position.longitude, viewport: area, zoom };
    for (const kind of Object.keys(roadStyle)) {
        const style = roadStyle[kind];
        if (zoom < style.minZoom) continue;
        for (const road of roads) {
            if (road.kind !== kind || road.points.length < 2) continue;
            let previous = project(road.points[0], camera);
            for (let i = 1; i < road.points.length; i++) {
                const next = project(road.points[i], camera);
                const visible = clipSegment(previous, next, area);
                if (visible) cv.line(visible[0][0], visible[0][1], visible[1][0], visible[1][1], style.width, style.color);
                previous = next;
            }
        }
    }
    const [x, y] = project(position, camera);
    cv.circle(x, y, 16, '#15212a');
    cv.circle(x, y, 11, '#f2f5f7');
    cv.circle(x, y, 8, '#64b9ed');
}

module.exports = { createFreeMapCamera, drawFreeMap };
