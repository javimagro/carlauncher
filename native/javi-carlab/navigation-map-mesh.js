'use strict';

const { world } = require('./navigation-map');
const { degrees } = require('./navigation-nds-mesh');
const { pack } = require('./vendor/kit_record');
const earthCircumference = 40075017;
const meshColors = new WeakMap();
const meshRoofs = new WeakMap();

function prepareMesh(points, indices, neighbours) {
    const origin = points[0];
    const metresPerUnit = earthCircumference / 0x100000000;
    const eastUnit = metresPerUnit * Math.cos(origin[1] * degrees * Math.PI / 180);
    const coordinates = points.map(([east, north, centimetres]) => ({
        mercator: world({ longitude: east * degrees, latitude: north * degrees }, 0),
        elevation: centimetres / 100
    }));
    const faces = [];
    for (let i = 0; i < indices.length; i += 3) {
        const [a, b, c] = [points[indices[i]], points[indices[i + 1]], points[indices[i + 2]]];
        const ux = (b[0] - a[0]) * eastUnit, uy = (b[1] - a[1]) * metresPerUnit, uz = (b[2] - a[2]) / 100;
        const vx = (c[0] - a[0]) * eastUnit, vy = (c[1] - a[1]) * metresPerUnit, vz = (c[2] - a[2]) / 100;
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const length = Math.hypot(nx, ny, nz);
        if (!length) continue;
        const upward = Math.abs(nz) / length;
        const light = upward * 0.76 + (-nx * 0.46 + ny * 0.42) / length;
        faces.push({ a: indices[i], b: indices[i + 1], c: indices[i + 2], light, roof: upward > .72 });
        if (neighbours) {
            for (const point of [a, b, c]) {
                const key = point.join(',');
                let normal = neighbours.get(key);
                if (!normal) { normal = [0, 0, 0]; neighbours.set(key, normal); }
                normal[0] += nx; normal[1] += ny; normal[2] += nz;
            }
        }
    }
    return { points: coordinates, faces };
}

function prepareRelief(records) {
    const neighbours = new Map();
    const meshes = records.map(({ points, indices }) => prepareMesh(points, indices, neighbours));
    for (let i = 0; i < records.length; i++) {
        const mesh = meshes[i];
        for (let vertex = 0; vertex < records[i].points.length; vertex++) {
            const normal = neighbours.get(records[i].points[vertex].join(','));
            if (!normal) continue;
            const [x, y, z] = normal, length = Math.hypot(x, y, z);
            if (length) mesh.points[vertex].contrast = (-x * 0.46 + y * 0.42 + z * 0.76) / length - 0.76;
        }
    }
    return meshes;
}

function faceColor(face, palette, colors) {
    const roof = face.roof;
    const cache = roof ? colors.roof : colors.wall;
    const shade = Math.round(face.light * palette.contrast);
    let color = cache.get(shade);
    if (color === undefined) {
        const surface = roof ? palette.roof : palette.wall;
        color = pack(surface.map(channel => Math.max(0, Math.min(255, channel + shade))).concat(255));
        cache.set(shade, color);
    }
    return color;
}

function roofGeometry(mesh) {
    let roof = meshRoofs.get(mesh);
    if (!roof) {
        const faces = [], vertices = new Set();
        for (const face of mesh.faces) {
            if (!face.roof) continue;
            faces.push(face);
            vertices.add(face.a).add(face.b).add(face.c);
        }
        roof = { faces, vertices: Array.from(vertices) };
        meshRoofs.set(mesh, roof);
    }
    return roof;
}

function drawMapMeshes(cv, area, projection, meshes, baseHeight, palette, roofOnly = false, change) {
    const visible = [];
    let colors = meshColors.get(palette);
    if (!colors) {
        colors = { roof: new Map(), wall: new Map() };
        meshColors.set(palette, colors);
    }
    const left = area.x, right = left + area.w, top = area.y, bottom = top + area.h;
    function append(a, b, c, face, fading) {
        if (Math.max(a[0], b[0], c[0]) < left || Math.min(a[0], b[0], c[0]) > right ||
            Math.max(a[1], b[1], c[1]) < top || Math.min(a[1], b[1], c[1]) > bottom) return;
        // Degenerate projected faces and subpixel triangles add no detail.
        if (Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) < 0.5) return;
        visible.push({ a, b, c, color: faceColor(face, palette, colors), distance: a[2] + b[2] + c[2], fading });
    }
    for (const mesh of meshes) {
        const fading = change && change.meshes.has(mesh);
        const roof = roofOnly && roofGeometry(mesh), faces = roof ? roof.faces : mesh.faces;
        if (!faces.length) continue;
        const screenPoints = roof ? new Array(mesh.points.length) :
            mesh.points.map(point => projection.elevated(point, point.elevation - baseHeight));
        if (roof) for (const index of roof.vertices) screenPoints[index] = projection.elevated(mesh.points[index], 0);
        let cameraPoints;
        const atDepth = index => {
            const point = mesh.points[index];
            return cameraPoints[index] || (cameraPoints[index] = projection.elevated(point, roofOnly ? 0 : point.elevation - baseHeight, true));
        };
        for (const face of faces) {
            const a = screenPoints[face.a], b = screenPoints[face.b], c = screenPoints[face.c];
            if (a && b && c) append(a, b, c, face, fading);
            else if (a || b || c) {
                if (!cameraPoints) cameraPoints = new Array(mesh.points.length);
                const clipped = projection.clipElevation(atDepth(face.a), atDepth(face.b), atDepth(face.c));
                for (let i = 2; i < clipped.length; i++) append(clipped[0], clipped[i - 1], clipped[i], face, fading);
            }
        }
    }
    visible.sort((a, b) => a.distance - b.distance);
    if (change) change.setOpacity = cv.animatableSolidTriangles(visible);
    else cv.solidTriangles(visible);
    return visible.length;
}

function drawMapRelief(cv, area, projection, meshes, colors) {
    const right = area.x + area.w, bottom = area.y + area.h;
    const near = projection.near;
    function screen(point) {
        const [x, y] = projection.display(point), contrast = point[2];
        const color = contrast < 0 ? colors.shade : colors.light;
        const opacity = Math.min(105, Math.round(Math.abs(contrast) * 245));
        return [x, y, [color[0], color[1], color[2], opacity]];
    }
    for (const mesh of meshes) {
        const ground = mesh.points.map(point => {
            const [x, y] = projection.ground(point);
            return [x, y, point.contrast || 0];
        });
        const projected = new Array(ground.length);
        const vertex = index => projected[index] || (projected[index] = screen(ground[index]));
        for (const face of mesh.faces) {
            const a = ground[face.a], b = ground[face.b], c = ground[face.c];
            if (Math.max(Math.abs(a[2]), Math.abs(b[2]), Math.abs(c[2])) < 0.02) continue;
            const behindA = a[1] > near, behindB = b[1] > near, behindC = c[1] > near;
            if (behindA && behindB && behindC) continue;
            // Adjacent faces reuse the same screen vertex and colour. Faces
            // crossing the near plane still interpolate their clipped vertices.
            const shape = behindA || behindB || behindC ?
                projection.clipTriangle([a, b, c], screen) : [vertex(face.a), vertex(face.b), vertex(face.c)];
            if (!shape.length || shape.every(p => p[0] < area.x) || shape.every(p => p[0] > right) ||
                shape.every(p => p[1] < area.y) || shape.every(p => p[1] > bottom)) continue;
            cv.triangle(shape, shape[0][2], shape[1][2], shape[2][2]);
            if (shape.length === 4) cv.triangle(shape.slice(1), shape[1][2], shape[2][2], shape[3][2]);
        }
    }
}

module.exports = { prepareMesh, prepareRelief, drawMapMeshes, drawMapRelief };
