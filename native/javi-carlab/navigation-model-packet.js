'use strict';

const { prepareMesh } = require('./navigation-map-mesh');

// Little-endian header with point and face counts. Each point stores Mercator
// XY and centimetres above the model origin; each face stores its indices, light and roof flag.
const magic = 0x31574d42; // BMW1
const headerBytes = 8, pointBytes = 20, faceBytes = 15;
const maxModelPoints = 7200, maxModelFaces = 4400;

function packModelMeshes(records) {
    const packets = [];
    for (const { points, indices } of records) {
        const unique = [], ids = new Map(), remap = new Uint16Array(points.length);
        for (let i = 0; i < points.length; i++) {
            const point = points[i], key = point.join(',');
            let index = ids.get(key);
            if (index === undefined) {
                index = unique.length;
                unique.push(point);
                ids.set(key, index);
            }
            remap[i] = index;
        }
        const { points: projected, faces } = prepareMesh(unique, indices.map(index => remap[index]));
        if (!faces.length) continue;
        const buffer = Buffer.allocUnsafe(headerBytes + projected.length * pointBytes + faces.length * faceBytes);
        buffer.writeUInt32LE(magic, 0);
        buffer.writeUInt16LE(projected.length, 4);
        buffer.writeUInt16LE(faces.length, 6);
        let cursor = headerBytes;
        for (let i = 0; i < projected.length; i++, cursor += pointBytes) {
            const [x, y] = projected[i].mercator;
            buffer.writeDoubleLE(x, cursor);
            buffer.writeDoubleLE(y, cursor + 8);
            buffer.writeUInt32LE(unique[i][2], cursor + 16);
        }
        for (const { a, b, c, light, roof } of faces) {
            buffer.writeUInt16LE(a, cursor);
            buffer.writeUInt16LE(b, cursor + 2);
            buffer.writeUInt16LE(c, cursor + 4);
            buffer.writeDoubleLE(light, cursor + 6);
            buffer[cursor + 14] = roof ? 1 : 0;
            cursor += faceBytes;
        }
        packets.push(buffer.toString('base64'));
    }
    return packets;
}

function unpackModelMeshes(records, previousPackets, previousMeshes) {
    // Older model workers use the raw records, including simulator fixtures.
    if (records.length && typeof records[0] !== 'string') {
        let pointsLeft = maxModelPoints, facesLeft = maxModelFaces;
        for (const model of records) {
            if (!model || !Array.isArray(model.points) || !model.points.length || !Array.isArray(model.indices) ||
                model.indices.length % 3 || (pointsLeft -= model.points.length) < 0 ||
                (facesLeft -= model.indices.length / 3) < 0) return null;
        }
        try { return records.map(({ points, indices }) => prepareMesh(points, indices)); }
        catch (_) { return null; }
    }
    const result = [], retained = new Map();
    if (previousPackets) {
        for (let i = 0; i < previousPackets.length; i++) {
            if (typeof previousPackets[i] === 'string') retained.set(previousPackets[i], previousMeshes[i]);
        }
    }
    let pointsLeft = maxModelPoints, facesLeft = maxModelFaces;
    for (const encoded of records) {
        const maxBytes = headerBytes + pointsLeft * pointBytes + facesLeft * faceBytes;
        if (typeof encoded !== 'string' || encoded.length > Math.ceil(maxBytes / 3) * 4) return null;
        const previous = retained.get(encoded);
        if (previous) {
            pointsLeft -= previous.points.length;
            facesLeft -= previous.faces.length;
            if (pointsLeft < 0 || facesLeft < 0) return null;
            result.push(previous);
            continue;
        }
        const buffer = Buffer.from(encoded, 'base64');
        if (buffer.length < headerBytes || buffer.readUInt32LE(0) !== magic) return null;
        const pointCount = buffer.readUInt16LE(4), faceCount = buffer.readUInt16LE(6);
        if (!pointCount || !faceCount || pointCount > pointsLeft || faceCount > facesLeft ||
            buffer.length !== headerBytes + pointCount * pointBytes + faceCount * faceBytes) return null;
        pointsLeft -= pointCount; facesLeft -= faceCount;
        const points = [], faces = [];
        let cursor = headerBytes;
        for (let i = 0; i < pointCount; i++, cursor += pointBytes) {
            const x = buffer.readDoubleLE(cursor), y = buffer.readDoubleLE(cursor + 8);
            if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
            points.push({ mercator: [x, y], elevation: buffer.readUInt32LE(cursor + 16) / 100 });
        }
        for (let i = 0; i < faceCount; i++, cursor += faceBytes) {
            const a = buffer.readUInt16LE(cursor), b = buffer.readUInt16LE(cursor + 2), c = buffer.readUInt16LE(cursor + 4);
            const light = buffer.readDoubleLE(cursor + 6), roof = buffer[cursor + 14];
            if (a >= pointCount || b >= pointCount || c >= pointCount || !Number.isFinite(light) || roof > 1) return null;
            faces.push({ a, b, c, light, roof: roof === 1 });
        }
        result.push({ points, faces });
    }
    return result;
}

module.exports = { packModelMeshes, unpackModelMeshes };
