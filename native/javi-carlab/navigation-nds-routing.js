'use strict';

const { tileOrigin } = require('./cockpit-nds-tiles');
const { routingReferences } = require('./navigation-nds-road-references');

const classes = ['highway', 'highway', 'arterial', 'arterial', 'collector', 'local', 'service', 'service'];
const maximumPoints = 24000;

function bits(buffer) {
    let cursor = 0;
    const limit = buffer.length * 8;
    const read = size => {
        if (cursor + size > limit) throw Error('NDS routing size');
        let value = 0;
        while (size) {
            const offset = cursor & 7, count = Math.min(size, 8 - offset);
            value = (value << count) | ((buffer[cursor >>> 3] >>> (8 - offset - count)) & ((1 << count) - 1));
            cursor += count;
            size -= count;
        }
        return value;
    };
    return {
        read,
        signed(size) { const shift = 32 - size; return (read(size) << shift) >> shift; },
        var15() { const n = read(8); return n < 128 ? n : ((n & 127) << 8) | read(8); },
        skipVar29() { if (read(8) & 128 && read(8) & 128 && read(8) & 128) read(8); },
        bytePosition: () => Math.ceil(cursor / 8),
        align() { read((8 - (cursor & 7)) & 7); },
        end() { if (limit - cursor >= 8 || read(limit - cursor)) throw Error('NDS routing padding'); }
    };
}

function offsets(blob, start, count, trailing = 0) {
    const end = start + count * 4 + trailing;
    if (blob.length < end) throw Error('NDS routing header');
    let previous = end - 1;
    const result = [];
    for (let i = 0; i < count; i++) {
        const offset = blob.readUInt32BE(start + i * 4);
        if (offset <= previous || offset >= blob.length || (!i && offset !== end))
            throw Error('NDS routing offsets');
        result.push(offset);
        previous = offset;
    }
    return result.concat(blob.length);
}

function groups(blob) {
    if (blob.length < 2 || blob[1] & 63) throw Error('NDS topology header');
    const flags = blob.readUInt16BE(0) >>> 6;
    const keys = [];
    for (let key = 512; key; key >>= 1) if (flags & key) keys.push(key);
    const spans = offsets(blob, 2, keys.length);
    return new Map(keys.map((key, index) => [key, blob.slice(spans[index], spans[index + 1])]));
}

function readPalette(paletteData) {
    const palette = bits(paletteData);
    const words = new Uint32Array(palette.var15());
    for (let i = 0; i < words.length; i++) {
        words[i] = palette.read(17);
        palette.read(7);
    }
    palette.end();
    return words;
}

function attribute(reader, palette) {
    if (reader.read(1)) {
        const word = reader.read(17);
        reader.read(7);
        return word;
    }
    const index = reader.var15();
    if (index >= palette.length) throw Error('NDS routing palette');
    return palette[index];
}

function attributes(data, palette) {
    const links = bits(data);
    const values = new Uint32Array(links.read(16));
    if (values.length > 32768) throw Error('NDS routing link count');
    for (let i = 0; i < values.length; i++) {
        // The variable-length value preceding the fixed attributes is not used for drawing.
        links.skipVar29();
        values[i] = attribute(links, palette);
        if (!links.read(8)) throw Error('NDS routing link attribute');
        links.read(12);
    }
    links.end();
    return values;
}

function denseIds(data, count) {
    const ids = new Uint16Array(count);
    if (!data) return ids.map((_, index) => index);
    const ranges = bits(data), size = ranges.read(16);
    let next = 0, last = -1;
    for (let i = 0; i < size; i++) {
        const first = ranges.read(16), end = ranges.read(16);
        if (first <= last || end < first || end >= 32768 || next + end - first >= count)
            throw Error('NDS routing ID ranges');
        for (let id = first; id <= end; id++) ids[next++] = id;
        last = end;
    }
    if (next !== count) throw Error('NDS routing ID count');
    ranges.end();
    return ids;
}

function localEnds(data) {
    const nodes = bits(data), count = nodes.read(16), ends = new Map();
    for (let index = 0; index < count; index++) {
        const east = nodes.signed(13), north = nodes.signed(13), degree = nodes.read(8);
        if (!degree || degree > 16) throw Error('NDS routing node degree');
        for (let i = 0; i < degree; i++) {
            const external = nodes.read(1);
            if (external) nodes.var15();
            const key = nodes.read(16);
            if (!external) {
                if (ends.has(key)) throw Error('NDS routing repeated endpoint');
                ends.set(key, [east, north]);
            }
        }
    }
    nodes.end();
    return ends;
}

function shapeGroups(aux, count) {
    if (!aux.length || aux[0] & 63) throw Error('NDS geometry header');
    const flags = aux[0] >>> 6, groups = 2 + (flags & 1) + (flags >>> 1);
    const spans = offsets(aux, 1, groups, 2);
    if (aux.readUInt16BE(spans[0] - 2) !== count) throw Error('NDS geometry link count');
    return { local: flags & 1 ? bits(aux.slice(spans[1], spans[2])) : undefined,
        border: bits(aux.slice(spans[spans.length - 2])) };
}

function shapeLength(reader) {
    let count = reader.read(4);
    if (!count) { count = reader.read(8); if (count === 255) count = reader.read(16); }
    return count;
}

function makeRoad(word, points, id, references) {
    const flags = word & 48;
    const road = { kind: classes[word >>> 13], points, structure: flags === 16 ? 'bridge' : flags === 32 ? 'tunnel' : undefined };
    if (references && id !== undefined) {
        road.nameId = references.names.get(id) || undefined;
        road.numberId = references.numbers.get(id) || undefined;
    }
    return road;
}

// Border fragments already contain their clipped endpoints and every bend.
// Read them in the tile they occupy, even when the parent link lives elsewhere.
function borderRoads(reader, palette, coordinate, references, budget) {
    const count = reader.read(16), roads = [];
    if (count > 32768) throw Error('NDS routing border count');
    for (let i = 0; i < count; i++) {
        reader.skipVar29();
        const word = attribute(reader, palette), size = shapeLength(reader);
        if (!size || (budget -= size) < 0) throw Error('NDS routing border points');
        let east = reader.signed(13), north = reader.signed(13);
        const width = reader.read(4) + 1, points = [];
        let edge = false, usable = true, distinct = false;
        for (let j = 0; j < size; j++) {
            if (j) {
                const dx = reader.signed(width), dy = reader.signed(width);
                east += dx; north += dy;
                distinct = distinct || dx !== 0 || dy !== 0;
            }
            const bound = Math.max(Math.abs(east), Math.abs(north));
            edge = edge || bound === 2048 && (j === 0 || j === size - 1);
            usable = usable && bound <= 2048;
            points.push(coordinate(east, north));
        }
        const neighbour = reader.read(1);
        if (neighbour) reader.var15();
        const link = reader.read(15);
        reader.var15();
        if (reader.read(1)) reader.read(8);
        if (usable && edge && distinct) roads.push(makeRoad(word, points, neighbour ? undefined : link, references));
    }
    reader.end();
    return roads;
}

function decodeRoutingRoads(id, topology, auxiliary, nameLayer) {
    const { level, x, y } = tileOrigin(id), result = [];
    if (level !== 13) throw Error('NDS routing level');
    const raw = groups(topology);
    if (!raw.has(0x080)) return result;
    const palette = readPalette(raw.get(0x200) || Buffer.from([0]));
    const words = attributes(raw.get(0x080), palette);
    const { local: reader, border } = shapeGroups(auxiliary, words.length);
    const ids = reader && denseIds(raw.get(0x008), words.length);
    const ends = reader && localEnds(raw.get(0x100));
    let references;
    if (nameLayer && nameLayer.length) {
        try { references = routingReferences(nameLayer, bits); }
        catch (_) { /* The street geometry is independent of its labels. */ }
    }
    const span = 180 / 8192;
    const coordinate = (east, north) => ({ longitude: (x + .5 + east / 4096) * span,
        latitude: (y + .5 + north / 4096) * span });
    let vertices = 0;
    for (let i = 0; reader && i < words.length; i++) {
        const type = reader.read(2);
        if (type === 3) throw Error('NDS geometry type');
        const start = ends.get(ids[i] | 32768), end = ends.get(ids[i]);
        const draw = type !== 2 && start && end;
        const points = draw ? [coordinate(start[0], start[1])] : [];
        if (type === 1) {
            const count = shapeLength(reader);
            if (!count || (vertices += count) > maximumPoints) throw Error('NDS geometry point count');
            const width = reader.read(4) + 1;
            let east = 0, north = 0;
            for (let point = 0; point < count; point++) {
                east += reader.signed(width);
                north += reader.signed(width);
                if (east < -32768 || east > 32767 || north < -32768 || north > 32767)
                    throw Error('NDS geometry delta range');
                if (draw) points.push(coordinate(start[0] + east, start[1] + north));
            }
        }
        if (type !== 2 && reader.read(1)) reader.read(8);
        if (draw && (points.length > 1 || start[0] !== end[0] || start[1] !== end[1])) {
            points.push(coordinate(end[0], end[1]));
            result.push(makeRoad(words[i], points, ids[i], references));
        }
    }
    if (reader) reader.end();
    try { return result.concat(borderRoads(border, palette, coordinate, references, maximumPoints - vertices)); }
    catch (_) { /* A damaged border group does not replace the complete local links. */ }
    return result;
}

// Equirectangular distances are sufficient over the local 2 km routing tiles.
const metresPerDegree = 111320;
const cellSize = 32;
const duplicateDistance = 2.2;
const parallelCosineSquared = Math.pow(Math.cos(18 * Math.PI / 180), 2);

function uncoveredRoads(bmd, routing, latitude) {
    if (!bmd.length || !routing.length) return routing;
    const longitudeScale = metresPerDegree * Math.cos(latitude * Math.PI / 180);
    const cells = new Map();
    const segments = (road, visit) => {
        let previous = road.points[0];
        for (let i = 1; i < road.points.length; i++) {
            const point = road.points[i];
            const x = previous.longitude * longitudeScale, y = previous.latitude * metresPerDegree;
            const dx = (point.longitude - previous.longitude) * longitudeScale;
            const dy = (point.latitude - previous.latitude) * metresPerDegree;
            previous = point;
            const length2 = dx * dx + dy * dy;
            if (length2 && visit(x, y, dx, dy, length2)) return true;
        }
        return false;
    };
    const cellKey = (x, y) => x + ':' + y;
    for (const road of bmd) {
        if (road.kind === 'rail' || road.kind === 'watercourse' || road.kind === 'road') continue;
        segments(road, (x, y, dx, dy, length2) => {
            const segment = { x, y, dx, dy, length2, structure: road.structure };
            const steps = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / cellSize);
            if (steps > 512) return false;
            let last;
            for (let i = 0; i <= steps; i++) {
                const key = cellKey(Math.floor((x + dx * i / steps) / cellSize),
                    Math.floor((y + dy * i / steps) / cellSize));
                if (key === last) continue;
                let values = cells.get(key);
                if (!values) { values = []; cells.set(key, values); }
                values.push(segment);
                last = key;
            }
            return false;
        });
    }

    function present(x, y, dx, dy, length2, structure) {
        const col = Math.floor(x / cellSize), row = Math.floor(y / cellSize);
        for (let cy = row - 1; cy <= row + 1; cy++) for (let cx = col - 1; cx <= col + 1; cx++) {
            const candidates = cells.get(cellKey(cx, cy));
            if (!candidates) continue;
            for (const base of candidates) {
                if (structure !== base.structure) continue;
                const dot = dx * base.dx + dy * base.dy;
                if (dot * dot < parallelCosineSquared * length2 * base.length2) continue;
                const east = x - base.x, north = y - base.y;
                const t = Math.max(0, Math.min(1, (east * base.dx + north * base.dy) / base.length2));
                const offsetX = east - t * base.dx, offsetY = north - t * base.dy;
                if (offsetX * offsetX + offsetY * offsetY <= duplicateDistance * duplicateDistance) return true;
            }
        }
        return false;
    }

    return routing.filter(road => segments(road, (x, y, dx, dy, length2) => {
        const count = Math.min(256, Math.ceil(Math.sqrt(length2) / 8));
        for (let i = 0; i < count; i++) {
            const fraction = (i + 0.5) / count;
            if (!present(x + dx * fraction, y + dy * fraction, dx, dy, length2, road.structure)) return true;
        }
        return false;
    }));
}

function readRoutingReply(buffer, requested) {
    const tiles = new Map(), seen = new Set();
    let at = 0;
    while (at < buffer.length) {
        if (buffer.length - at < 16) throw Error('NDS routing reply header');
        const key = buffer.readUInt32LE(at), size = buffer.readUInt32LE(at + 4);
        const topology = buffer.readUInt32LE(at + 8);
        const auxiliary = buffer.readUInt32LE(at + 12);
        at += 16;
        const geometry = at + topology, names = geometry + auxiliary, end = at + size - 8;
        if (!requested.has(key) || seen.has(key) || topology <= 2 || auxiliary <= 2 || names > end || end > buffer.length)
            throw Error('NDS routing reply size');
        seen.add(key);
        try {
            tiles.set(key, decodeRoutingRoads(key, buffer.slice(at, geometry), buffer.slice(geometry, names), buffer.slice(names, end)));
        }
        catch (_) { /* Another tile in the reply may still have valid geometry. */ }
        at = end;
    }
    return tiles;
}

module.exports = { decodeRoutingRoads, uncoveredRoads, readRoutingReply };
