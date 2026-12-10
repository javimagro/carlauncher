'use strict';

const { world } = require('./navigation-map');
const { degrees } = require('./navigation-nds-mesh');
const { prepareRelief } = require('./navigation-map-mesh');
const { maxReliefTiles, maxReliefVertices, maxReliefFaces } = require('./navigation-nds-relief');

// Keep exact BMW coordinates as deltas from each tile's first vertex and
// compute shared normals over the whole selected window before encoding.
const magic = 0x31544d44; // DMT1
const headerBytes = 24, pointBytes = 16, faceBytes = 6;

function packReliefMeshes(records) {
    return prepareRelief(records).map((mesh, i) => {
        const { points } = records[i], { faces } = mesh;
        const [originEast, originNorth] = points[0];
        const buffer = Buffer.allocUnsafe(headerBytes + points.length * pointBytes + faces.length * faceBytes);
        buffer.writeUInt32LE(magic, 0);
        buffer.writeUInt16LE(points.length, 4);
        buffer.writeUInt16LE(faces.length, 6);
        buffer.writeDoubleLE(originEast, 8);
        buffer.writeDoubleLE(originNorth, 16);
        let cursor = headerBytes;
        for (let j = 0; j < points.length; j++, cursor += pointBytes) {
            buffer.writeInt32LE(points[j][0] - originEast, cursor);
            buffer.writeInt32LE(points[j][1] - originNorth, cursor + 4);
            buffer.writeDoubleLE(mesh.points[j].contrast || 0, cursor + 8);
        }
        for (const { a, b, c } of faces) {
            buffer.writeUInt16LE(a, cursor);
            buffer.writeUInt16LE(b, cursor + 2);
            buffer.writeUInt16LE(c, cursor + 4);
            cursor += faceBytes;
        }
        return buffer.toString('base64');
    });
}

function unpackReliefMeshes(packets) {
    if (packets.length > maxReliefTiles) return null;
    const meshes = [];
    let facesLeft = maxReliefFaces;
    for (const encoded of packets) {
        const limit = headerBytes + maxReliefVertices * pointBytes + facesLeft * faceBytes;
        if (typeof encoded !== 'string' || encoded.length > Math.ceil(limit / 3) * 4) return null;
        const buffer = Buffer.from(encoded, 'base64');
        if (buffer.length < headerBytes || buffer.readUInt32LE(0) !== magic) return null;
        const pointCount = buffer.readUInt16LE(4), faceCount = buffer.readUInt16LE(6);
        if (pointCount < 3 || pointCount > maxReliefVertices || !faceCount || faceCount > facesLeft ||
            buffer.length !== headerBytes + pointCount * pointBytes + faceCount * faceBytes) return null;
        facesLeft -= faceCount;
        const originEast = buffer.readDoubleLE(8), originNorth = buffer.readDoubleLE(16);
        if (!Number.isInteger(originEast) || !Number.isInteger(originNorth)) return null;
        const points = [], faces = [];
        let cursor = headerBytes;
        for (let i = 0; i < pointCount; i++, cursor += pointBytes) {
            const east = originEast + buffer.readInt32LE(cursor), north = originNorth + buffer.readInt32LE(cursor + 4);
            const contrast = buffer.readDoubleLE(cursor + 8);
            if (Math.abs(east) > 0x80000000 || Math.abs(north) > 0x40000000 || !Number.isFinite(contrast)) return null;
            points.push({ mercator: world({ longitude: east * degrees, latitude: north * degrees }, 0), contrast });
        }
        for (let i = 0; i < faceCount; i++, cursor += faceBytes) {
            const a = buffer.readUInt16LE(cursor), b = buffer.readUInt16LE(cursor + 2), c = buffer.readUInt16LE(cursor + 4);
            if (a >= pointCount || b >= pointCount || c >= pointCount) return null;
            faces.push({ a, b, c });
        }
        meshes.push({ points, faces });
    }
    return meshes;
}

module.exports = { packReliefMeshes, unpackReliefMeshes };
