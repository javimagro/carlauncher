'use strict';

const { geo, world } = require('./navigation-map');
const { mapOrientation } = require('./cockpit-free-map');
const { roadReferences } = require('./navigation-nds-road-references');
const levels = [11, 13, 15];
const ferryOnlyLayout = 0x4a;
const roadClasses = ['highway', 'highway', 'arterial', 'arterial', 'collector', 'local', 'service', 'service'];
// Values 1 and 2 allow travel opposite to and along the stored geometry.
const roadDirections = [0, -1, 1, 0];

function oneWayDirection(attributes) { return roadDirections[attributes >>> 7 & 3]; }

function roadClass(attributes, mainMap) {
    if (attributes === undefined) return 'linked';
    // Both BMD and routing use this ferry attribute independently of rank.
    if (mainMap && (attributes & 0x1fff) === 0x01c0) return 'ferry';
    const rank = attributes >>> 13;
    if (mainMap && rank === 2) return 'trunk';
    return mainMap && rank === 7 ? 'minorAccess' : roadClasses[rank] || 'linked';
}
const auxiliaryLines = { 5: 'rail', 16: 'watercourse', 18: 'canalLine' };

function tileId(level, x, y) {
    let id = Math.pow(2, level + 16) | 0;
    for (let bit = 0; bit <= level; bit++) {
        id |= ((x >>> bit) & 1) << (bit * 2);
        if (bit < level) id |= ((y >>> bit) & 1) << (bit * 2 + 1);
    }
    return id;
}

function tileOrigin(id) {
    const level = 15 - Math.clz32(id);
    let x = 0, y = 0;
    for (let bit = 0; bit <= level; bit++) {
        x |= ((id >>> (bit * 2)) & 1) << bit;
        if (bit < level) y |= ((id >>> (bit * 2 + 1)) & 1) << bit;
    }
    const range = Math.pow(2, level);
    if (x >= range) x -= range * 2;
    if (y >= range / 2) y -= range;
    return { level, x, y };
}

function tileParents(id, floor = 9) {
    const { level, x, y } = tileOrigin(id);
    const keys = [id];
    for (let parent = level - 2; parent >= floor; parent -= 2) {
        const scale = Math.pow(2, level - parent);
        keys.push(tileId(parent, Math.floor(x / scale), Math.floor(y / scale)));
    }
    return keys;
}

function point(level, x, y, east, north) {
    const units = 180 / Math.pow(2, level);
    return { longitude: (x + 0.5 + east / 4096) * units,
        latitude: (y + 0.5 + north / 4096) * units };
}

function mapDetailLevel(zoom, previous) {
    const margin = 0.18;
    if (zoom >= 15.1 + (previous === 15 ? -margin : previous === undefined ? 0 : margin)) return 15;
    if (zoom >= 13.8 + (previous >= 13 ? -margin : previous === undefined ? 0 : margin)) return 13;
    return 11;
}

function tileWindow(position, previous, w, h, zoom, orientation = mapOrientation(w, h), level = mapDetailLevel(zoom)) {
    const [cx, cy] = world(position, zoom);
    const period = 256 * Math.pow(2, zoom);
    let aheadX = 0, aheadY = 0;
    if (previous && position.at > previous.at && position.at - previous.at <= 5000) {
        const [px, py] = world(previous, zoom);
        const factor = 8000 / (position.at - previous.at);
        const east = ((cx - px + 1.5 * period) % period) - period / 2;
        aheadX = Math.max(-w / 2, Math.min(w / 2, east * factor));
        aheadY = Math.max(-h / 2, Math.min(h / 2, (cy - py) * factor));
    }
    const { x, y, cos, sin } = orientation;
    const offsetX = (w / 2 - x) * cos - (h / 2 - y) * sin;
    const offsetY = (w / 2 - x) * sin + (h / 2 - y) * cos;
    const halfX = (w * Math.abs(cos) + h * Math.abs(sin)) / 2;
    const halfY = (w * Math.abs(sin) + h * Math.abs(cos)) / 2;
    const west = cx + offsetX - halfX * 1.34 + Math.min(aheadX, 0);
    const east = cx + offsetX + halfX * 1.34 + Math.max(aheadX, 0);
    const north = geo(cx, cy + offsetY - halfY * 1.34 + Math.min(aheadY, 0), zoom).latitude;
    const south = geo(cx, cy + offsetY + halfY * 1.34 + Math.max(aheadY, 0), zoom).latitude;
    const visibleNorth = geo(cx, cy + offsetY - halfY, zoom).latitude;
    const visibleSouth = geo(cx, cy + offsetY + halfY, zoom).latitude;
    let desired = level, keys;
    do {
        const range = Math.pow(2, desired);
        const tileWest = Math.floor((west / period * 360 - 180) * range / 180);
        const tileEast = Math.floor((east / period * 360 - 180) * range / 180);
        const tileSouth = Math.floor(south * range / 180), tileNorth = Math.floor(north * range / 180);
        const firstX = Math.floor(((cx + offsetX - halfX) / period * 360 - 180) * range / 180);
        const lastX = Math.floor(((cx + offsetX + halfX) / period * 360 - 180) * range / 180);
        const firstY = Math.floor(visibleSouth * range / 180), lastY = Math.floor(visibleNorth * range / 180);
        // The prefetch border can be trimmed independently of the visible map.
        if ((lastX - firstX + 1) * (lastY - firstY + 1) <= 64 || desired <= 11) {
            keys = [];
            for (let y = tileSouth; y <= tileNorth; y++) {
                for (let x = tileWest; x <= tileEast; x++) {
                    const wrapped = ((x + range) % (2 * range) + 2 * range) % (2 * range) - range;
                    const center = point(desired, wrapped, y, 0, 0);
                    const [tx, ty] = world(center, zoom);
                    const shown = x >= firstX && x <= lastX && y >= firstY && y <= lastY;
                    const targetX = shown ? cx : cx + aheadX * 0.6, targetY = shown ? cy : cy + aheadY * 0.6;
                    const dx = ((tx - targetX + 1.5 * period) % period) - period / 2;
                    keys.push([tileId(desired, wrapped, y), shown ? 0 : 1, Math.hypot(dx, ty - targetY)]);
                }
            }
        } else desired -= 2;
    } while (!keys);
    return keys.sort((a, b) => a[1] - b[1] || a[2] - b[2]).slice(0, 64).map(key => key[0]);
}

function tileCorners(id) {
    const { level, x, y } = tileOrigin(id);
    return [[-2048, 2048], [2048, 2048], [-2048, -2048], [2048, -2048]]
        .map(([east, north]) => point(level, x, y, east, north));
}

function bmdGroup(blob, flag) {
    const groups = [0x40, 8, 0x20, 4, 0x10, 2, 1].filter(flag => (blob[0] >>> 1) & flag);
    const index = groups.indexOf(flag);
    if (index < 0) return;
    const header = 1 + groups.length * 4;
    if (blob.length < header) throw Error('BMD header');
    let start = header, end = blob.length;
    for (let i = 0; i < groups.length; i++) {
        const offset = blob.readUInt32BE(1 + i * 4);
        if (offset < start || offset > blob.length) throw Error('BMD offsets');
        if (i === index) end = offset;
        start = offset;
    }
    let cursor = end * 8;
    const limit = (index + 1 < groups.length ? blob.readUInt32BE(5 + index * 4) : blob.length) * 8;
    function read(count) {
        if (cursor + count > limit) throw Error('BMD size');
        let value = 0;
        while (count > 0) {
            const bits = Math.min(count, 8 - (cursor % 8));
            const shift = 8 - (cursor % 8) - bits;
            value = (value << bits) | ((blob[cursor >>> 3] >>> shift) & ((1 << bits) - 1));
            cursor += bits;
            count -= bits;
        }
        return value;
    }
    function signed(bits) {
        const value = read(bits);
        return (value << (32 - bits)) >> (32 - bits);
    }
    function var15() {
        const byte = read(8);
        return byte & 128 ? ((byte & 127) << 8) | read(8) : byte;
    }
    function count() {
        let value = read(4);
        if (!value) { value = read(8); if (value === 255) value = read(16); }
        return value;
    }
    return { read, signed, var15, count, limit: limit / 8, bytePosition: () => Math.ceil(cursor / 8), skip(bits) {
        if (cursor + bits > limit) throw Error('BMD size');
        cursor += bits;
    },
        end() { if (limit - cursor >= 8 || read(limit - cursor)) throw Error('BMD padding'); } };
}

function decodeRoads(blob, id, maxVertices = 24000, mainMap = false) {
    const { level, x, y } = tileOrigin(id);
    if (!(levels.includes(level) || mainMap && (level === 7 || level === 9)) || !blob.length) return [];

    const group = bmdGroup(blob, 0x20);
    if (!group) return [];
    const { read, signed, var15 } = group;
    const references = new Uint32Array(var15());
    for (let i = 0; i < references.length; i++) references[i] = read(17);
    const paths = [], ordinals = mainMap ? [] : null, layers = read(8);
    let vertices = 0, ordinal = 0;
    for (let layer = 0; layer < layers; layer++) {
        const type = read(8), lines = read(16);
        for (let line = 0; line < lines; line++) {
            const feature = ordinal++;
            if (read(1)) read(8);
            let kind = mainMap ? auxiliaryLines[type] : 'road', structure, oneWay;
            if (type === 1) {
                const attributes = read(1) ? read(17) : references[var15()];
                // The BMD road hierarchy occupies the high bits of the same
                // attribute word in both the palette and the inline form.
                kind = roadClass(attributes, mainMap);
                if (mainMap && attributes !== undefined && kind !== 'ferry') {
                    const flags = attributes & 0x30;
                    if (flags === 0x10) structure = 'bridge';
                    else if (flags === 0x20) structure = 'tunnel';
                    oneWay = oneWayDirection(attributes);
                }
            }
            const count = group.count();
            vertices += count;
            if (!count || count > 2048 || vertices > maxVertices) throw Error('BMD vertices');
            let east = signed(13), north = signed(13);
            const bits = read(4) + 1;
            if (!kind) {
                // Unclassified linear layers still occupy a feature ordinal.
                // Consume their geometry without presenting it as a street.
                group.skip((count - 1) * bits * 2);
                continue;
            }
            const coordinates = [];

            for (let i = 0; i < count; i++) {
                if (i) { east += signed(bits); north += signed(bits); }
                if (Math.abs(east) > 2048 || Math.abs(north) > 2048) throw Error('BMD coordinates');
                coordinates.push(point(level, x, y, east, north));
            }
            if (coordinates.length > 1) {
                const path = { kind, points: coordinates };
                if (structure) path.structure = structure;
                if (oneWay) path.oneWay = oneWay;
                paths.push(path);
                if (ordinals) ordinals.push(type === 1 || type === 16 || type === 18 ? feature : -1);
            }
        }
    }
    group.end();
    if (ordinals) {
        try {
            const { names, numbers } = roadReferences(blob, bmdGroup(blob, 4), bmdGroup(blob, 1), ordinal);
            ordinals.forEach((ordinal, i) => {
                const nameId = names.get(ordinal);
                if (nameId) paths[i].nameId = nameId;
                const numberId = numbers.get(ordinal);
                if (numberId && !['ferry', 'watercourse', 'canalLine'].includes(paths[i].kind)) paths[i].numberId = numberId;
            });
        } catch (_) { /* Optional labels must not invalidate street geometry. */ }
    }
    return paths;
}

const terrainTypes = { 0x34: 'urban', 0x97: 'water', 0x9f: 'land' };
const landCoverTypes = { 0x51: 'park', 0x82: 'woodland' };
const detailedTerrainTypes = {
    0x4a: 'airfield', 0x4b: 'runway', 0x52: 'protected',
    0x59: 'recreation', 0x95: 'canal', 0x99: 'coastalWater'
};
const mainTerrainTypes = {
    0x06: 'commercialArea', 0x38: 'industrialCommercial', 0x3a: 'square', 0x3b: 'gardenSquare',
    0x40: 'parkingArea', 0x53: 'cemetery', 0x54: 'recreation', 0x56: 'amusementPark', 0x59: 'golfCourse', 0x61: 'animalPark',
    0x88: 'beach', 0x96: 'riverSurface', 0xb1: 'education', 0xb3: 'healthcare'
};
const buildingTerrainTypes = new Map([
    [0x01, 'buildingFootprint'], [0x03, 'commercialFootprint'], [0x05, 'commercialFootprint'],
    [0xb2, 'healthcareFootprint'], [0x11, 'terminalFootprint'],
    [0x1a, 'landmarkFootprint'], [0xb6, 'landmarkFootprint']
]);
const buildingTerrainKinds = Array.from(new Set(buildingTerrainTypes.values()));
const detailedTerrainKinds = new Set(Object.values(detailedTerrainTypes).concat(Object.values(mainTerrainTypes)));

function decodeTerrain(blob, id, landCover, mainMap = false, roads = []) {
    const { level, x, y } = tileOrigin(id);
    if (!(level === 9 || mainMap && level === 7 || levels.includes(level)) || !blob.length) return [];
    const group = bmdGroup(blob, 0x40);
    if (!group) {
        // BMW stores open-water tiles as a line group with ferry legs and no land strips.
        if (mainMap && (level === 9 || level === 11) && blob[0] === ferryOnlyLayout &&
            roads.length && roads.every(line => line.kind === 'ferry'))
            return [{ kind: 'sea', points: tileCorners(id) }];
        return [];
    }
    const { read, signed } = group;
    const meshes = [], layers = read(8);
    let vertices = 0;
    for (let layer = 0; layer < layers; layer++) {
        const type = read(8), length = read(16);
        const cover = landCover ? landCoverTypes[type] || (mainMap && mainTerrainTypes[type]) ||
            detailedTerrainTypes[type] : undefined;
        const building = mainMap && level === 15 && buildingTerrainTypes.get(type);
        const kind = building || terrainTypes[type] || cover;
        for (let mesh = 0; mesh < length; mesh++) {
            if (read(1)) read(8);
            const count = group.count();
            vertices += count;
            if (!count || vertices > 24000) throw Error('BMD vertices');
            let east = signed(13), north = signed(13);
            const bits = read(4) + 1;
            read(2);
            if (!kind) {
                group.skip((count - 1) * (2 * bits + 2));
                continue;
            }
            let strip = [];
            for (let i = 0; i < count; i++) {
                let flags = 0;
                if (i) { east += signed(bits); north += signed(bits); flags = read(2); }
                if (Math.abs(east) > 2048 || Math.abs(north) > 2048) throw Error('BMD coordinates');
                strip.push(point(level, x, y, east, north));
                if (strip.length >= 3 && (flags & 1 || i + 1 === count)) {
                    meshes.push({ kind, points: strip });
                    strip = [];
                }
            }
        }
    }
    group.end();
    return meshes;
}

module.exports = { tileId, tileOrigin, tileParents, tileWindow, tileCorners, mapDetailLevel, decodeRoads, decodeTerrain, bmdGroup, roadClass, oneWayDirection,
    buildingTerrainKinds, detailedTerrainKinds, terrainPacketBudget: 36000 };
