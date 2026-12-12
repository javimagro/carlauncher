'use strict';

const { map } = require('./drivehub-state');
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const maximumStrokeScale = 1.35;
const angleDelta = (from, to) => ((to - from + 180) % 360 + 360) % 360 - 180;
function world(point, zoom) {
    const scale = 256 * Math.pow(2, zoom), lat = clamp(point.latitude, -85.05112878, 85.05112878) * Math.PI / 180;
    return [(point.longitude + 180) / 360 * scale, (1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2 * scale];
}
function geo(x, y, zoom) {
    const scale = 256 * Math.pow(2, zoom);
    return { longitude: ((x / scale * 360) % 360 + 360) % 360 - 180,
        latitude: Math.atan(Math.sinh(Math.PI * (1 - 2 * clamp(y / scale, 0, 1)))) * 180 / Math.PI };
}
// Ground position on the display clock. A new sample starts from the
// currently visible pose, including when it interrupts a move.
function createPositionMotion() {
    let target, start, from, to, duration, lastSample;
    function advance(now) {
        if (!from) return target;
        const t = clamp((now - start) / duration, 0, 1);
        if (t >= 1) { from = undefined; return target; }
        return geo(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, 0);
    }
    function reset() { target = from = lastSample = undefined; }
    return {
        advance, reset, moving: () => !!from,
        accept(point, sampledAt, now, speed, animate, visualAt = now, estimated) {
            if (!point || !Number.isFinite(sampledAt) || sampledAt > now || sampledAt <= lastSample) return;
            const gap = sampledAt - lastSample;
            lastSample = sampledAt;
            const old = estimated || advance(visualAt);
            if (!estimated && target && point.latitude === target.latitude && point.longitude === target.longitude) return;
            if (animate && old && (estimated || gap > 0 && gap <= 2500)) {
                from = world(old, 0);
                to = world(point, 0);
                const dx = (to[0] - from[0] + 384) % 256 - 128;
                const metres = Math.hypot(dx, to[1] - from[1]) * (40075017 / 256) * Math.cos(point.latitude * Math.PI / 180);
                if (!estimated && speed >= 0 && speed <= 0.5 && metres <= 5) { from = undefined; return; }
                to[0] = from[0] + dx;
                duration = estimated ? 650 : Math.max(160, Math.min(1000, gap));
                start = visualAt;
            } else from = undefined;
            target = point;
        }
    };
}
// Calibrated against the scale and framing of the native map at rest.
const streetPitch = 71;
function cameraKey(camera, box) {
    const vp = camera.viewport || map;
    return [camera.latitude, camera.longitude, camera.zoom, camera.bearing, camera.perspective, camera.pitch, camera.streetView,
        vp.x, vp.y, vp.w, vp.h, box.x, box.y, box.w, box.h].join(',');
}

function cameraProjection(camera) {
    const box = camera.viewport || map;
    const zoom = camera.zoom, scale = Math.pow(2, zoom), size = 256 * scale;
    const [cx, cy] = world(camera, zoom), wrap = size * 1.5, halfSize = size / 2, twoWorlds = size * 2;
    const pitch = camera.perspective ? (camera.pitch === undefined ? 66 : camera.pitch) : 0;
    const boxX = box.x + box.w / 2, boxY = box.y + box.h / 2;
    const blend = camera.streetView ? pitch / streetPitch : 0;
    const x = boxX + (map.x + map.w / 2 - boxX) * blend;
    const y = camera.streetView ? boxY + (map.y + map.h * 0.765 - boxY) * blend : boxY + box.h * 0.17 * pitch / 66;
    const tilt = pitch * Math.PI / 180;
    const focalLength = map.h * (camera.streetView ? 3.8 : 2);
    const vertical = Math.cos(tilt), sinTilt = Math.sin(tilt), depth = sinTilt / focalLength;
    const heightDepth = vertical / focalLength;
    const pixelsPerMetre = size / (40075017 * Math.cos(camera.latitude * Math.PI / 180));
    const nearDepth = 0.9;
    // Clip the ground geometry before the perspective divide, including
    // coarse coastal meshes whose vertices can extend behind the camera.
    const near = depth ? nearDepth / depth : Infinity;
    const heading = (camera.bearing || 0) * Math.PI / 180;
    const cos = Math.cos(heading), sin = Math.sin(heading);
    function groundWorld(px, py, result = [0, 0], screen) {
        const wrapped = px * scale - cx + wrap;
        // Nearby geometry needs one exact subtraction. Keep the general
        // remainder for positions that cross an edge of the wrapped world.
        const dx = (wrapped >= size && wrapped < twoWorlds ? wrapped - size : wrapped % size) - halfSize;
        const dy = py * scale - cy;
        result[0] = dx * cos + dy * sin;
        result[1] = dy * cos - dx * sin;
        if (screen && !(result[1] > near)) displayInto(result, screen);
        return result;
    }
    function groundInto(point, result, screen) {
        const position = point.mercator || world(point, 0);
        return groundWorld(position[0], position[1], result, screen);
    }
    function ground(point) {
        return groundInto(point);
    }
    function displayInto(point, result) {
        const across = point[0], down = point[1];
        const weight = 1 - down * depth;
        result[0] = x + across / weight;
        result[1] = y + down * vertical / weight;
        return result;
    }
    function display(point) {
        return displayInto(point, [0, 0]);
    }
    function toWorld([sx, sy]) {
        const down = (sy - y) / (vertical + (sy - y) * depth);
        const across = (sx - x) * (1 - down * depth);
        return [cx + across * cos - down * sin, cy + across * sin + down * cos];
    }
    function groundBounds(rect) {
        const right = rect.x + rect.w, bottom = rect.y + rect.h;
        // A rectangle containing the horizon has no finite ground bounds.
        if (Math.min(vertical + (rect.y - y) * depth, vertical + (bottom - y) * depth) <= 1e-8) return null;
        const corners = [[rect.x, rect.y], [right, rect.y], [right, bottom], [rect.x, bottom]].map(toWorld);
        const xs = corners.map(point => point[0] / scale), ys = corners.map(point => point[1] / scale);
        return { west: Math.min(...xs), east: Math.max(...xs), north: Math.min(...ys), south: Math.max(...ys), centre: cx / scale };
    }
    // On the ground plane, inverse depth varies linearly with screen height.
    // Keep distant streets readable and bound the stroke near the camera.
    function strokeScale(screenY, minimum = 0.55) {
        return clamp(1 + (screenY - y) * depth / vertical, minimum, maximumStrokeScale);
    }
    function areaScale([px, py]) {
        if (!depth) return scale * scale;
        const down = groundWorld(px, py)[1], weight = Math.max(0.1, 1 - down * depth);
        // The determinant of the screen projection on the ground plane.
        return scale * scale * vertical / (weight * weight * weight);
    }
    function displayElevation(vertex) {
        const [across, height, distance] = vertex, weight = 1 - distance;
        return [x + across / weight, y + height / weight, distance];
    }
    function elevated(point, metres, cameraSpace = false) {
        const [across, down] = ground(point);
        const up = metres * pixelsPerMetre;
        const distance = down * depth + up * heightDepth;
        if (cameraSpace) return [across, down * vertical - up * sinTilt, distance];
        if (distance > nearDepth) return null;
        const weight = 1 - distance;
        return [x + across / weight, y + (down * vertical - up * sinTilt) / weight, distance];
    }
    function clipElevation(a, b, c) {
        // Clip the homogeneous face before dividing by perspective depth.
        const polygon = [];
        let previous = c;
        for (const point of [a, b, c]) {
            const inside = point[2] <= nearDepth;
            if ((previous[2] <= nearDepth) !== inside) {
                const t = (nearDepth - previous[2]) / (point[2] - previous[2]);
                polygon.push(displayElevation([previous[0] + (point[0] - previous[0]) * t,
                    previous[1] + (point[1] - previous[1]) * t, nearDepth]));
            }
            if (inside) polygon.push(displayElevation(point));
            previous = point;
        }
        return polygon;
    }
    function screen(point) {
        const g = ground(point);
        return g[1] > near ? null : display(g);
    }
    function atNear(a, b) {
        const weight = (near - a[1]) / (b[1] - a[1]);
        const point = [a[0] + (b[0] - a[0]) * weight, near];
        if (a.length > 2) point.push(a[2] + (b[2] - a[2]) * weight);
        return point;
    }
    function segment(a, b) {
        if (a[1] > near && b[1] > near) return null;
        return [display(a[1] > near ? atNear(a, b) : a), display(b[1] > near ? atNear(b, a) : b)];
    }
    function clipTriangle(points, projectVertex = display) {
        const polygon = [];
        for (let i = 0; i < 3; i++) {
            const a = points[(i + 2) % 3], b = points[i];
            if ((a[1] > near) !== (b[1] > near)) polygon.push(atNear(a, b));
            if (b[1] <= near) polygon.push(b);
        }
        return (polygon.length === 4 ? [polygon[0], polygon[1], polygon[3], polygon[2]] : polygon).map(projectVertex);
    }
    return { ground, groundInto, groundWorld, groundBounds, near, display, displayInto, toWorld,
        screen, segment, clipTriangle, scale, strokeScale, areaScale, elevated, clipElevation };
}
function project(point, camera) {
    return cameraProjection(camera).screen(point);
}
function clipSegment(a, b, box) {
    // Liang-Barsky: keep software previews and GPU coordinates bounded at street zoom.
    let low = 0, high = 1;
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const p = [-dx, dx, -dy, dy], q = [a[0] - box.x, box.x + box.w - a[0], a[1] - box.y, box.y + box.h - a[1]];
    for (let i = 0; i < 4; i++) {
        if (!p[i]) { if (q[i] < 0) return null; continue; }
        const r = q[i] / p[i];
        if (p[i] < 0) low = Math.max(low, r); else high = Math.min(high, r);
        if (low > high) return null;
    }
    return [[a[0] + low * dx, a[1] + low * dy], [a[0] + high * dx, a[1] + high * dy]];
}
function fit(points, viewport) {
    points = points.filter((p) => p && Number.isFinite(p.latitude) && Math.abs(p.latitude) <= 90 &&
        Number.isFinite(p.longitude) && Math.abs(p.longitude) <= 180);
    if (!points.length) return null;
    const box = viewport || { x: map.x + 110, y: map.y + 105, w: map.w - 220, h: map.h - 210 };
    const anchor = world(points[0], 0)[0];
    const xy = points.map((p) => { const q = world(p, 0); q[0] = anchor + ((q[0] - anchor + 384) % 256 - 128); return q; });
    const xs = xy.map((p) => p[0]), ys = xy.map((p) => p[1]);
    const l = Math.min.apply(null, xs), r = Math.max.apply(null, xs), t = Math.min.apply(null, ys), b = Math.max.apply(null, ys);
    return Object.assign(geo((l + r) / 2, (t + b) / 2, 0), {
        zoom: points.length === 1 ? 16 : clamp(Math.floor(Math.log2(Math.min((box.w - 64) / Math.max(r - l, 0.0001), (box.h - 64) / Math.max(b - t, 0.0001)))), 1, 18),
        viewport: viewport || map });
}
// Sessions without a local NDS source have no cartography capability.
function createMap() {
    return {
        update() {},
        draw() {},
        status() {
            return { source: 'bmw-local', ready: false, loading: false,
                code: 'BMW_MAP_INSTANCE_UNAVAILABLE',
                issue: 'Mapa BMW no disponible',
                detail: 'No hay una fuente de cartografía BMW disponible',
                palette: 'unavailable', profile: null, mapVersion: null };
        },
        close() {}
    };
}
module.exports = { world, geo, project, fit, createMap, clipSegment, cameraKey, cameraProjection, angleDelta, createPositionMotion, streetPitch, maximumStrokeScale };
