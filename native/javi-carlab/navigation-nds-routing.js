'use strict';

const { tileOrigin, roadClass, oneWayDirection } = require('./cockpit-nds-tiles');
const { routingReferences, routingLevels } = require('./navigation-nds-road-references');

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
    const kind = roadClass(word, true);
    if (kind === 'ferry') return { kind, points };
    const flags = word & 48;
    const road = { kind, points, structure: flags === 16 ? 'bridge' : flags === 32 ? 'tunnel' : undefined };
    if (references && id !== undefined) {
        road.nameId = references.names.get(id) || undefined;
        road.numberId = references.numbers.get(id) || undefined;
    }
    return road;
}

function neighbouringTiles(data) {
    if (!data) return [];
    const reader = bits(data), count = reader.var15(), tiles = [];
    for (let i = 0; i < count; i++) tiles.push(reader.read(32) >>> 0);
    reader.end();
    return tiles;
}

// Border fragments already contain their clipped endpoints and every bend.
// Read them in the tile they occupy, even when the parent link lives elsewhere.
function borderRoads(reader, palette, coordinate, references, neighbours, budget) {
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
        const foreign = reader.read(1);
        const neighbour = foreign ? neighbours[reader.var15()] : undefined;
        const link = reader.read(15);
        reader.var15();
        if (reader.read(1)) reader.read(8);
        if (usable && edge && distinct) {
            const road = makeRoad(word, points, foreign ? undefined : link, references);
            if (neighbour >= 0x20000000 && neighbour < 0x40000000) road.nameOwner = [neighbour, link];
            roads.push(road);
        }
    }
    reader.end();
    return roads;
}

function decodeRoutingRoads(id, topology, auxiliary, nameLayer, levelLayer) {
    const { level, x, y } = tileOrigin(id), result = [];
    if (level !== 13) throw Error('NDS routing level');
    const raw = groups(topology);
    if (!raw.has(0x080)) return result;
    const palette = readPalette(raw.get(0x200) || Buffer.from([0]));
    const words = attributes(raw.get(0x080), palette);
    const { local: reader, border } = shapeGroups(auxiliary, words.length);
    const ids = reader && denseIds(raw.get(0x008), words.length);
    const ends = reader && localEnds(raw.get(0x100));
    let references, levels;
    if (nameLayer && nameLayer.length) {
        try { references = routingReferences(nameLayer, bits); }
        catch (_) { /* The street geometry is independent of its labels. */ }
    }
    if (ids && levelLayer && levelLayer.length) {
        try { levels = routingLevels(levelLayer, bits, ids); }
        catch (_) { /* Optional, independent of geometry and names. */ }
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
            const road = makeRoad(words[i], points, ids[i], references), marks = levels && levels.get(ids[i]);
            // Only local shapes have both directed endpoints verified against the base link.
            const oneWay = road.kind !== 'ferry' && oneWayDirection(words[i]);
            if (oneWay) road.oneWay = oneWay;
            if (oneWay && (words[i] >>> 9 & 15) === 2) road.loopCandidate = true;
            if (marks && road.kind !== 'ferry') {
                const local = Array.from(marks.points).filter(([index]) => index > 0 && index + 1 < points.length);
                if (local.length) road.levelPoints = local;
                const ranges = marks.ranges.filter(([, end]) => end < points.length);
                if (ranges.length) road.levelRanges = ranges;
            }
            result.push(road);
        }
    }
    if (reader) reader.end();
    let neighbours;
    try { neighbours = neighbouringTiles(raw.get(0x001)); }
    catch (_) { neighbours = []; }
    try { return result.concat(borderRoads(border, palette, coordinate, references, neighbours, maximumPoints - vertices)); }
    catch (_) { /* A damaged border group does not replace the complete local links. */ }
    return result;
}

// Equirectangular distances are sufficient over the local 2 km routing tiles.
const metresPerDegree = 111320;
const cellSize = 32;
// Across valid latitudes there are fewer than 2^20 rows of 32 m cells.
const cellStride = 0x100000;
const duplicateDistance = 2.2;
const parallelCosineSquared = Math.pow(Math.cos(18 * Math.PI / 180), 2);
const loopTolerance = 4.5;
const loopCellSize = 160;

function endpoint(point) { return point.latitude + ':' + point.longitude; }

// Use the attribute as a search hint. A link on its own is not a roundabout.
function directedLoops(roads) {
    const outgoing = new Map(), incoming = new Map();
    for (const road of roads) {
        if (!road.loopCandidate || road.structure) continue;
        const ends = road.oneWay === 1 ? [0, road.points.length - 1] : [road.points.length - 1, 0];
        const start = endpoint(road.points[ends[0]]), finish = endpoint(road.points[ends[1]]);
        outgoing.set(start, outgoing.has(start) ? null : { road, finish });
        incoming.set(finish, (incoming.get(finish) || 0) + 1);
    }
    const loops = [], seen = new Set();
    for (const start of outgoing.keys()) {
        const ring = [];
        let end = start;
        while (!seen.has(end) && ring.length < 24 && incoming.get(end) === 1) {
            seen.add(end);
            const edge = outgoing.get(end);
            if (!edge) break;
            ring.push(edge.road);
            end = edge.finish;
        }
        if (ring.length && end === start && ring.every(road => road.kind === ring[0].kind)) loops.push(ring);
    }
    return loops;
}

function loopBounds(lines, scale, open = false) {
    let left = Infinity, bottom = Infinity, right = -Infinity, top = -Infinity;
    let vertices = 0;
    for (const line of lines) {
        vertices += line.points.length;
        if (vertices > 128) return undefined;
        for (const point of line.points) {
            const x = point.longitude * scale, y = point.latitude * metresPerDegree;
            left = Math.min(left, x); right = Math.max(right, x);
            bottom = Math.min(bottom, y); top = Math.max(top, y);
        }
    }
    return (open || vertices >= 5 && right - left >= 8 && top - bottom >= 8) &&
        right - left <= 140 && top - bottom <= 140 ?
        [left, bottom, right, top] : undefined;
}

function loopSegments(lines, scale, origin) {
    const segments = [];
    for (const line of lines) {
        let x, y;
        for (const point of line.points) {
            const nextX = point.longitude * scale - origin[0], nextY = point.latitude * metresPerDegree - origin[1];
            if (x !== undefined && (x !== nextX || y !== nextY))
                segments.push([x, y, nextX - x, nextY - y]);
            x = nextX; y = nextY;
        }
    }
    return segments;
}

function followsLoop(source, target, tolerance) {
    return source.every(([x, y, dx, dy]) => [0, 0.5, 1].every(fraction => target.some(([tx, ty, du, dv]) => {
        const east = x + dx * fraction - tx, north = y + dy * fraction - ty;
        const t = Math.max(0, Math.min(1, (east * du + north * dv) / (du * du + dv * dv)));
        const u = east - t * du, v = north - t * dv;
        return u * u + v * v <= tolerance * tolerance;
    })));
}

function matchingRoadLoops(bmd, routing, latitude) {
    const scale = metresPerDegree * Math.cos(latitude * Math.PI / 180);
    const loops = directedLoops(routing).map(roads => ({ roads, bounds: loopBounds(roads, scale) }))
        .filter(loop => loop.bounds);
    if (!loops.length) return [];
    const candidates = new Map(), byEnds = new Map(), matches = new Map();
    const cell = (x, y) => x * cellStride + y;
    for (const loop of loops) {
        const [left, bottom, right, top] = loop.bounds;
        const endX = Math.floor((right + loopTolerance) / loopCellSize), endY = Math.floor((top + loopTolerance) / loopCellSize);
        for (let x = Math.floor((left - loopTolerance) / loopCellSize); x <= endX; x++)
            for (let y = Math.floor((bottom - loopTolerance) / loopCellSize); y <= endY; y++) {
                const key = cell(x, y);
                if (!candidates.has(key)) candidates.set(key, []);
                candidates.get(key).push(loop);
            }
    }
    for (const [id, roads] of bmd) for (const road of roads) {
        if (road.structure) continue;
        const point = road.points[0], x = point.longitude * scale, y = point.latitude * metresPerDegree;
        const nearby = candidates.get(cell(Math.floor(x / loopCellSize), Math.floor(y / loopCellSize)));
        if (!nearby || !nearby.some(loop => loop.roads[0].kind === road.kind && x >= loop.bounds[0] - loopTolerance &&
            x <= loop.bounds[2] + loopTolerance && y >= loop.bounds[1] - loopTolerance && y <= loop.bounds[3] + loopTolerance)) continue;
        if (!loopBounds([road], scale, true)) continue;
        const start = endpoint(point), finish = endpoint(road.points[road.points.length - 1]);
        const key = id + ':' + road.kind + ':' + (start < finish ? start + ':' + finish : finish + ':' + start);
        if (!byEnds.has(key)) byEnds.set(key, []);
        const pair = byEnds.get(key);
        if (pair.length < 3) pair.push({ road, closed: start === finish, nearby });
    }
    for (const entries of byEnds.values()) {
        if (!(entries.length === 2 && !entries[0].closed || entries.length === 1 && entries[0].closed)) continue;
        const base = entries.map(entry => entry.road), bounds = loopBounds(base, scale);
        if (!bounds) continue;
        const eligible = entries[0].nearby.filter(({ roads, bounds: fine }) => {
            if (roads[0].kind !== base[0].kind || !bounds.every((value, i) => Math.abs(value - fine[i]) <= loopTolerance))
                return false;
            const coarse = loopSegments(base, scale, fine), precise = loopSegments(roads, scale, fine);
            return followsLoop(coarse, precise, loopTolerance) && followsLoop(precise, coarse, loopTolerance);
        });
        for (const { roads } of eligible) {
            matches.set(roads, eligible.length === 1 && !matches.has(roads) ? base : null);
        }
    }
    return Array.from(matches, ([roads, base]) => base && { roads, base }).filter(Boolean);
}

function uncoveredRoads(bmd, routing, latitude) {
    if (!bmd.length || !routing.length) return routing;
    const longitudeScale = metresPerDegree * Math.cos(latitude * Math.PI / 180);
    let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
    for (const road of routing) for (const point of road.points) {
        west = Math.min(west, point.longitude);
        east = Math.max(east, point.longitude);
        south = Math.min(south, point.latitude);
        north = Math.max(north, point.latitude);
    }
    // A sample stays inside the bounds of its road. Pad before rounding
    // and keep the neighbouring cells searched by present().
    const rounding = 1e-6;
    const minX = (Math.floor((west * longitudeScale - rounding) / cellSize) - 1) * cellSize;
    const maxX = (Math.floor((east * longitudeScale + rounding) / cellSize) + 2) * cellSize;
    const minY = (Math.floor((south * metresPerDegree - rounding) / cellSize) - 1) * cellSize;
    const maxY = (Math.floor((north * metresPerDegree + rounding) / cellSize) + 2) * cellSize;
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
    const cellKey = (x, y) => x * cellStride + y;
    for (const road of bmd) {
        if (road.kind === 'rail' || road.kind === 'watercourse' || road.kind === 'canalLine' ||
            road.kind === 'road' || road.kind === 'ferry') continue;
        segments(road, (x, y, dx, dy, length2) => {
            const endX = x + dx, endY = y + dy;
            if (Math.max(x, endX) < minX - rounding || Math.min(x, endX) >= maxX + rounding ||
                Math.max(y, endY) < minY - rounding || Math.min(y, endY) >= maxY + rounding) return false;
            const steps = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / cellSize);
            if (steps > 512) return false;
            const segment = { x, y, dx, dy, length2, structure: road.structure };
            let last;
            for (let i = 0; i <= steps; i++) {
                const baseX = x + dx * i / steps, baseY = y + dy * i / steps;
                if (baseX < minX || baseX >= maxX || baseY < minY || baseY >= maxY) continue;
                const key = cellKey(Math.floor(baseX / cellSize), Math.floor(baseY / cellSize));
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

function readRoutingReply(buffer, requested, withLevels = false, damaged) {
    const tiles = new Map(), seen = new Set();
    const lengths = withLevels ? 12 : 8;
    let at = 0;
    while (at < buffer.length) {
        if (buffer.length - at < 8 + lengths) throw Error('NDS routing reply header');
        const key = buffer.readUInt32LE(at), size = buffer.readUInt32LE(at + 4);
        const topology = buffer.readUInt32LE(at + 8);
        const auxiliary = buffer.readUInt32LE(at + 12);
        const nameLength = withLevels ? buffer.readUInt32LE(at + 16) : size - lengths - topology - auxiliary;
        at += 8 + lengths;
        const geometry = at + topology, names = geometry + auxiliary, levels = names + nameLength, end = at + size - lengths;
        if (!requested.has(key) || seen.has(key) || topology <= 2 || auxiliary <= 2 || nameLength < 0 ||
            levels > end || end > buffer.length)
            throw Error('NDS routing reply size');
        seen.add(key);
        try {
            tiles.set(key, decodeRoutingRoads(key, buffer.slice(at, geometry), buffer.slice(geometry, names),
                buffer.slice(names, levels), withLevels && buffer.slice(levels, end)));
        }
        catch (_) { if (damaged) damaged.add(key); }
        at = end;
    }
    return tiles;
}

function readNameReferences(buffer, requested) {
    const found = new Map(), seen = new Set();
    let at = 0;
    while (at < buffer.length) {
        if (at + 8 > buffer.length) throw Error('NDS routing names header');
        const id = buffer.readUInt32LE(at), size = buffer.readUInt32LE(at + 4);
        at += 8;
        if (!requested.has(id) || seen.has(id) || size <= 1 || size > 512 * 1024 || at + size > buffer.length)
            throw Error('NDS routing names size');
        seen.add(id);
        try { found.set(id, routingReferences(buffer.slice(at, at + size), bits)); }
        catch (_) { /* Other owner tiles in the reply may still have usable names. */ }
        at += size;
    }
    return found;
}

function createRoutingNameSource(run) {
    const cache = new Map();
    let product;
    return async function read(aliases, members, version, current = () => true) {
        if (product !== version) { cache.clear(); product = version; }
        const owners = new Map(), pending = new Map(), results = new Map();
        for (const alias of aliases) {
            const [region, tileId, linkId] = alias.split(':');
            const file = members.get(region), tile = Number(tileId), link = Number(linkId), key = region + ':' + tile;
            if (!file || !Number.isInteger(tile) || tile < 0x20000000 || tile >= 0x40000000 ||
                !Number.isInteger(link) || link < 0 || link >= 32768) continue;
            if (!owners.has(key)) {
                if (owners.size === 4) continue;
                owners.set(key, []);
                if (cache.has(key)) {
                    const refs = cache.get(key);
                    cache.delete(key);
                    cache.set(key, refs);
                    results.set(key, refs);
                } else {
                    if (!pending.has(file)) pending.set(file, new Map());
                    pending.get(file).set(tile, key);
                }
            }
            owners.get(key).push({ alias, region, link });
        }
        for (const [file, tiles] of pending) {
            if (!current()) return [];
            let reply;
            try {
                const ids = new Set(tiles.keys());
                reply = readNameReferences(await run(['routing-name-refs', file].concat(Array.from(ids, String)), 850), ids);
            } catch (_) { continue; }
            if (product !== version || !current()) return [];
            for (const [tile, key] of tiles) {
                const refs = reply.get(tile);
                results.set(key, refs);
                cache.set(key, refs);
            }
            while (cache.size > 8) cache.delete(cache.keys().next().value);
        }
        const found = [];
        for (const [key, entries] of owners) {
            const refs = results.get(key);
            if (!refs) continue;
            for (const { alias, region, link } of entries) {
                const name = refs.names.get(link), shield = refs.numbers.get(link);
                if (name || shield) found.push([alias, [name ? region + ':' + name : '', shield ? region + ':' + shield : '']]);
            }
        }
        return found;
    };
}

module.exports = { decodeRoutingRoads, uncoveredRoads, matchingRoadLoops, readRoutingReply, createRoutingNameSource };
