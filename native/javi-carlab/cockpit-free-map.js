'use strict';

const { world, clipSegment } = require('./navigation-map');
const { Canvas } = require('./vendor/kit_canvas');
const { makeImage } = require('./vendor/kit_record');

// CarLauncher at 788be1ca. The units are km/h and Web Mercator zoom levels.
// Keep the scale in town and limit how far the BMW vector map zooms out.
const speedZoom = [[10, 16.5], [35, 14.5], [70, 13.9], [100, 13.4], [130, 13]];
const speedDeadband = 3;
const roadStyle = {
    local: { color: '#86a8be', width: 1.35, minZoom: 14 },
    road: { color: '#668ea7', width: 1.25, minZoom: 0 },
    linked: { color: '#a6c6db', width: 1.7, minZoom: 0 },
    arterial: { color: '#a6c6db', width: 1.7, minZoom: 12 },
    highway: { color: '#c3dcec', width: 2, minZoom: 0 }
};

function createVehicleIcon() {
    // CarLauncher ic_cockpit_vehicle.xml, cockpit_palette.xml and dimens_cockpit.xml at 788be1ca.
    const icon = new Canvas(48, 48);
    const scale = icon.w / 28;
    const points = [[14, 2], [25, 25], [14, 20], [3, 25]].map(([x, y]) => [x * scale, y * scale]);
    icon.triangle([points[0], points[1], points[2]], '#ff9c32');
    icon.triangle([points[0], points[2], points[3]], '#ff9c32');
    icon.polyline(points.concat([points[0]]), 1.4 * scale, '#28150a');
    return makeImage(icon.w, icon.h, icon.d);
}

let vehicleIcon;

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
    let lastAt, closerSince, acceptedSpeed;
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
            // Hold the speed used for zoom across small changes around the
            // last accepted reading. A stop still selects the close range.
            if (acceptedSpeed === undefined || Math.abs(speed - acceptedSpeed) > speedDeadband ||
                (speed <= speedZoom[0][0] && acceptedSpeed > speedZoom[0][0])) acceptedSpeed = speed;
            const target = zoomForSpeed(acceptedSpeed);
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

function mapOrientation(w, h, bearing) {
    const radians = (bearing || 0) * Math.PI / 180;
    return { x: w / 2, y: h * (bearing === undefined ? 0.5 : 0.68),
        cos: Math.cos(radians), sin: Math.sin(radians) };
}

function createCourse() {
    let origin, bearing;
    return {
        update(position, speed) {
            if (!origin || position.at - origin.at > 12000 || !(speed >= 5)) {
                origin = position;
                return bearing;
            }
            const [x0, y0] = world(origin, 0), [x, y] = world(position, 0);
            const east = (x - x0 + 384) % 256 - 128, south = y - y0;
            const metres = Math.hypot(east, south) * (40075017 / 256) * Math.cos(position.latitude * Math.PI / 180);
            if (metres < 8) return bearing;
            const elapsed = position.at - origin.at;
            origin = position;
            if (elapsed < 1 || metres * 3600 / elapsed > 350) return bearing;
            bearing = Math.round(Math.atan2(east, -south) * 90 / Math.PI) * 2;
            return bearing;
        },
        reset() { origin = bearing = undefined; }
    };
}

function mapProjection(area, position, zoom, orientation) {
    const scale = Math.pow(2, zoom), edge = 256 * scale;
    const [centreX, centreY] = world(position, 0);
    const { cos, sin } = orientation;
    const x = area.x + orientation.x, y = area.y + orientation.y;
    const offsetX = area.w / 2 - orientation.x, offsetY = area.h / 2 - orientation.y;
    const centreDx = (offsetX * cos - offsetY * sin) / scale;
    const centreDy = (offsetX * sin + offsetY * cos) / scale;
    const extentX = (area.w * Math.abs(cos) + area.h * Math.abs(sin)) / (2 * scale);
    const extentY = (area.w * Math.abs(sin) + area.h * Math.abs(cos)) / (2 * scale);
    function overlaps(bounds) {
        if (!bounds) return true;
        const [left, top, right, bottom] = bounds;
        if (bottom < centreY + centreDy - extentY || top > centreY + centreDy + extentY) return false;
        if (right - left > 128) return true; // A path may straddle the antimeridian.
        const west = (left - centreX + 384) % 256 - 128;
        return west <= centreDx + extentX && west + (right - left) >= centreDx - extentX;
    }
    function screen(point) {
        const [px, py] = point.mercator || world(point, 0);
        let dx = (px - centreX) * scale;
        if (dx > edge / 2) dx -= edge;
        else if (dx < -edge / 2) dx += edge;
        const dy = (py - centreY) * scale;
        return [x + dx * cos + dy * sin, y - dx * sin + dy * cos];
    }
    return { x, y, screen, overlaps };
}

function drawMapRoads(cv, area, zoom, projection, roads, styles) {
    const { screen, overlaps, ground, segment } = projection;
    const inBounds = p => p[0] >= area.x && p[0] <= area.x + area.w && p[1] >= area.y && p[1] <= area.y + area.h;
    let visibleRoads = false;
    for (const kind of Object.keys(styles)) {
        const style = styles[kind];
        if (zoom < style.minZoom) continue;
        const fills = style.edge ? [] : null;
        for (const road of roads) {
            if (road.kind !== kind || road.points.length < 2 || !overlaps(road.bounds)) continue;
            let previous = (ground || screen)(road.points[0]);
            for (let i = 1; i < road.points.length; i++) {
                const next = (ground || screen)(road.points[i]);
                const line = segment ? segment(previous, next) : [previous, next];
                const visible = line && (inBounds(line[0]) && inBounds(line[1]) ? line : clipSegment(line[0], line[1], area));
                if (visible) {
                    const [a, b] = visible;
                    if (fills) {
                        cv.line(a[0], a[1], b[0], b[1], style.width + 1.5, style.edge);
                        fills.push(visible);
                    } else cv.line(a[0], a[1], b[0], b[1], style.width, style.color);
                    visibleRoads = true;
                }
                previous = next;
            }
        }
        // Fill the joins together so the outlines don't cut across streets
        // at bends and intersections of the same network.
        if (fills) for (const [a, b] of fills) cv.line(a[0], a[1], b[0], b[1], style.width, style.color);
    }
    return visibleRoads;
}

function drawFreeMap(cv, area, position, zoom, roads, orientation = mapOrientation(area.w, area.h), fallbacks = []) {
    if (!position || !Array.isArray(roads)) return -1;
    const projection = mapProjection(area, position, zoom, orientation);
    const { x, y } = projection;
    const drawRoads = candidates => drawMapRoads(cv, area, zoom, projection, candidates, roadStyle);
    let drawn = drawRoads(roads) ? 0 : -1;
    for (let i = 0; drawn < 0 && i < fallbacks.length; i++) {
        if (drawRoads(fallbacks[i]())) drawn = i + 1;
    }
    if (!vehicleIcon) vehicleIcon = createVehicleIcon();
    cv.image(vehicleIcon, x - vehicleIcon.w / 2, y - vehicleIcon.h / 2, vehicleIcon.w, vehicleIcon.h);
    return drawn;
}

module.exports = { createFreeMapCamera, createCourse, drawFreeMap, drawMapRoads, mapOrientation, mapProjection };
