'use strict';

// Coordinates in the geometry bodies are signed offsets from the NDS origin.
const degrees = 360 / 0x100000000;
const maxVertices = 30000;
const maxTriangles = 24000;

function readRecords(data) {
    const records = new Map();
    let offset = 0;
    while (offset < data.length) {
        if (offset + 8 > data.length) throw Error('NDS geometry header');
        const id = data.readUInt32LE(offset);
        const size = data.readUInt32LE(offset + 4);
        offset += 8;
        if (!size || offset + size > data.length || records.has(id)) throw Error('NDS geometry payload');
        records.set(id, data.slice(offset, offset + size));
        offset += size;
    }
    return records;
}

function bitReader(blob) {
    let cursor = 0;
    const limit = blob.length * 8;
    function skip(bits) {
        if (bits < 0 || cursor + bits > limit) throw Error('NDS geometry size');
        cursor += bits;
    }
    function read(bits) {
        if (bits > 32 || bits < 0 || cursor + bits > limit) throw Error('NDS geometry field');
        let value = 0;
        while (bits) {
            const remaining = 8 - (cursor % 8);
            const take = Math.min(bits, remaining);
            value = (value << take) | ((blob[cursor >>> 3] >>> (remaining - take)) & ((1 << take) - 1));
            cursor += take;
            bits -= take;
        }
        return value >>> 0;
    }
    function signed(bits) {
        return (read(bits) << (32 - bits)) >> (32 - bits);
    }
    function var15() {
        const n = read(8);
        return n < 128 ? n : ((n & 127) << 8) | read(8);
    }
    function var32() {
        let n = 0;
        for (let i = 0; i < 3; i++) {
            const byte = read(8);
            n = n * 128 + (byte & 127);
            if (byte < 128) return n;
        }
        return n * 256 + read(8);
    }
    return {
        read, signed, skip, var15, var32,
        align() { skip((8 - cursor % 8) % 8); },
        finish() {
            if (limit - cursor >= 8 || read(limit - cursor)) throw Error('NDS geometry padding');
        }
    };
}

function skipTextureDescriptor(bits) {
    const flags = bits.read(6);
    if (flags & 32) { bits.var32(); bits.var32(); }
    if (flags & 16) { bits.var32(); bits.skip(8); }
    if (flags & 3) {
        bits.var32();
        if (bits.read(1)) bits.var15();
    }
}

function skipAttributes(bits) {
    const count = bits.var15();
    for (let i = 0; i < count; i++) {
        const key = bits.read(16);
        switch (key) {
            case 248:
                bits.skip(8);
                break;
            case 249: {
                const count = bits.read(5);
                for (let j = 0; j < count; j++) if (bits.read(8) & 64) bits.skip(8);
                break;
            }
            case 243:
                if (bits.read(1)) bits.skip(16);
                if (bits.read(1)) bits.skip(16);
                bits.skip(32);
                break;
            default:
                throw Error('NDS object attribute');
        }
    }
}

function readReferences(bits) {
    let count = 0;
    for (let i = 0; i < 4; i++) count += bits.read(1);
    const references = [];
    for (let i = 0; i < count; i++) {
        references.push({ body: bits.read(32), first: bits.read(32), count: bits.read(16) });
    }
    return references;
}

function decodeSpatialTree(blob) {
    const bits = bitReader(blob);
    const count = bits.read(16), leaves = [];
    if (count > 2048) throw Error('NDS spatial nodes');
    for (let i = 0; i < count; i++) {
        const east = bits.signed(32), north = bits.signed(32), altitude = bits.signed(32);
        const width = bits.read(5) + 1;
        const ax = bits.signed(width), ay = bits.signed(width);
        const bx = bits.signed(width), by = bits.signed(width);
        const az = bits.signed(width), bz = bits.signed(width);
        const level = bits.signed(4), type = bits.read(2);
        if (bits.read(1)) skipAttributes(bits);
        if (type === 0) {
            const references = readReferences(bits);
            bits.skip(8);
            if (level !== -1) continue;
            const dx = Math.abs(ax) + Math.abs(bx), dy = Math.abs(ay) + Math.abs(by);
            const bounds = [east - dx, north - dy, east + dx, north + dy];
            leaves.push({ bounds, lowest: altitude + Math.min(0, az, bz),
                highest: altitude + Math.max(0, az, bz), references });
        } else {
            if (type === 1) { bits.skip(32); bits.skip(bits.read(8) * 8); }
            else if (type !== 2) throw Error('NDS spatial node type');
            bits.skip(6);
            if (bits.read(1)) readReferences(bits);
            if (level !== -8) bits.skip(8);
        }
    }
    bits.finish();
    return leaves;
}

function decodeBody(blob) {
    const bits = bitReader(blob);
    const xyBits = bits.read(5) + 1, zBits = bits.read(5) + 1;
    const modes = bits.read(16);
    if (modes) throw Error('NDS body mode');
    const origin = [bits.signed(32), bits.signed(32), bits.signed(32)];
    const groupCount = bits.read(32);
    if (groupCount > 128) throw Error('NDS geometry groups');
    let vertices = 0, triangles = 0;
    const groups = [];
    for (let group = 0; group < groupCount; group++) {
        bits.skip(zBits - 1);
        if (bits.read(8) !== 1) throw Error('NDS geometry primitive');
        const material = bits.read(2);
        const texture = bits.read(1), secondaryTexture = bits.read(1), normals = bits.read(1);
        const vertexCount = bits.read(16), normalCount = normals ? bits.read(16) : 0;
        const colorCount = material === 2 ? bits.read(16) : 0;
        const uvCount = texture ? bits.read(16) : 0, secondaryCount = secondaryTexture ? bits.read(16) : 0;
        vertices += vertexCount;
        if (material === 3 || !vertexCount || vertices > maxVertices) throw Error('NDS geometry vertices');
        const points = [];
        for (let i = 0; i < vertexCount; i++) {
            points.push([origin[0] + bits.signed(xyBits), origin[1] + bits.signed(xyBits),
                origin[2] + bits.signed(zBits)]);
        }
        bits.skip(normalCount * 16);
        for (let i = 0; i < colorCount; i++) bits.var32();
        bits.skip((uvCount + secondaryCount) * 32);
        const subsets = bits.read(16), indices = [];
        const indexBits = Math.max(1, 32 - Math.clz32(vertexCount - 1));
        for (let part = 0; part < subsets; part++) {
            if (material === 1) bits.var32();
            if (bits.read(1)) skipAttributes(bits);
            const count = bits.var15();
            triangles += count;
            if (triangles > maxTriangles) throw Error('NDS geometry triangles');
            for (let i = 0; i < count * 3; i++) {
                const index = bits.read(indexBits);
                if (index >= vertexCount) throw Error('NDS geometry index');
                indices.push(index);
            }
            if (texture) skipTextureDescriptor(bits);
            if (secondaryTexture) skipTextureDescriptor(bits);
        }
        groups.push({ points, indices });
    }
    bits.finish();
    return groups;
}

module.exports = { bitReader, readRecords, decodeBody, decodeSpatialTree, degrees, skipAttributes, skipTextureDescriptor };
