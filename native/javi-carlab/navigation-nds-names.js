'use strict';

const path = require('path');
const { tileId, tileOrigin, tileParents, bmdGroup } = require('./cockpit-nds-tiles');
const { placeReferences } = require('./navigation-nds-road-references');

const maxRegions = 3;
const maxNames = 17408;
const maxRankTiles = 128;
const rankBatchSize = 32;
const sectorDegrees = 180 / 512;
const scale = 360 / 0x100000000;

function signedUnaligned(blob, at) {
    return (blob.readUInt32BE(at) << 6) | (blob[at + 4] >>> 2);
}

function placeOffset(blob) {
    // The branch with two administrative references ends in a nibble-aligned
    // collection header. The UTF-8 bytes themselves still start on a byte.
    const header = blob[14];
    if (header === 0x40 && blob[1] === 9) return blob[24] === 0xf0 && blob[25] === 0x30 ? 27 : 0;
    let at = header === 0x24 ? 19 : header === 0x60 && blob[1] === 9 ? 28 : 0;
    if (!at) return 0;
    // Multi-name records have a count before the canonical local name.
    if (blob[at] !== 3 && (blob[at] & 1)) at++;
    return blob[at] === 3 && blob[at + 1] === 0 ? at + 3 : 0;
}

function placeAlias(blob, lengthAt, end, name) {
    // The verified two-name layout stores the collection count before its first entry.
    if (blob[lengthAt - 4] !== 5 || blob[lengthAt - 3] !== 3 || blob[lengthAt - 2] !== 0) return;
    let languageAt;
    if (blob[end] === 1 && blob[end + 1] === 0x80) languageAt = end + 2;
    else if (blob[end] === 0xc1 && blob[end + 1] === 0 && blob[end + 2] === 0) languageAt = end + 3;
    if (!languageAt || !blob[languageAt] || blob[languageAt] >= 64 ||
        !blob[languageAt + 1] || languageAt + 2 + blob[languageAt + 1] !== blob.length - 1) return;
    const alias = blob.toString('utf8', languageAt + 2, blob.length - 1).trim();
    if (alias && alias !== name && alias.length <= 72 && !/[\u0000-\u001f\u007f\ufffd]/.test(alias)) return alias;
}

function neighbourhoodOffset(blob) {
    if (blob[14] !== 0 || !blob[17] || !blob[18]) return 0;
    const end = blob.length - 1;
    let at = 19 + blob[18];
    if (blob[15] === 0x30 && blob[16] === 0) return at === end ? 18 : 0;
    if (blob[16] !== 0x30 || blob[15] !== 0x50 && blob[15] !== 0x70) return 0;
    const entries = blob[15] === 0x50 ? 1 : 2;
    // Validate the name collection but keep the canonical text used by BMW.
    for (let i = 0; i < entries; i++) {
        if (at + 5 >= end || blob[at + 2] !== 0 || !blob[at + 3] || !blob[at + 4]) return 0;
        const tag = blob.readUInt16BE(at);
        if (i ? tag !== 0x4100 && tag !== 0x40c0 : tag !== 0xc100 && tag !== 0xc0c0) return 0;
        at += 5 + blob[at + 4];
    }
    return at === end ? 18 : 0;
}

function decodeNames(buffer, landmarks) {
    const sectors = new Map();
    let at = 0, count = 0;
    while (at < buffer.length) {
        if (at + 8 > buffer.length || ++count > maxNames) throw Error('NDS names header');
        const id = buffer.readUInt32LE(at), size = buffer.readUInt32LE(at + 4);
        at += 8;
        if (!id || size < 21 || size > 512 || at + size > buffer.length) throw Error('NDS name length');
        const blob = buffer.slice(at, at + size);
        at += size;
        if (blob[blob.length - 1] !== 0) continue;
        const type = blob.readUInt16BE(0), place = type === 9 || type === 10;
        let lengthAt, parent;
        if (place) {
            lengthAt = placeOffset(blob);
            parent = blob.readUInt32BE(15) >>> 2;
            if (!lengthAt || !blob[lengthAt - 1] || !parent || parent === id) continue;
        } else if (type === 21) {
            lengthAt = neighbourhoodOffset(blob);
            if (!lengthAt) continue;
        } else {
            // The verified landmark layout has just one UTF-8 entry.
            if (type !== 14 || blob[14] !== 0 || blob[15] !== 48 || blob[16] !== 0 ||
                !blob[17] || blob[18] !== blob.length - 20) continue;
            lengthAt = 18;
        }
        const end = lengthAt + 1 + blob[lengthAt];
        if (!blob[lengthAt] || end >= blob.length) continue;
        const longitude = signedUnaligned(blob, 2) * scale, latitude = signedUnaligned(blob, 6) * scale;
        if (Math.abs(latitude) > 85 || Math.abs(longitude) > 180) continue;
        const name = blob.toString('utf8', lengthAt + 1, end).trim();
        if (!name || name.length > 72 || /[\u0000-\u001f\u007f\ufffd]/.test(name)) continue;
        const key = tileId(9, Math.floor(longitude / sectorDegrees), Math.floor(latitude / sectorDegrees));
        let list = sectors.get(key);
        if (!list) sectors.set(key, list = []);
        const item = { name, latitude, longitude };
        if (place) {
            Object.assign(item, { kind: type === 9 ? 'municipality' : 'settlement', id, parent });
            const alias = placeAlias(blob, lengthAt, end, name);
            if (alias) item.alternateName = alias;
        } else if (type === 21) Object.assign(item, { kind: 'neighbourhood', id });
        else if (landmarks) { item.id = id; landmarks.set(id, name); }
        list.push(item);
    }
    return sectors;
}

function readPlaceRankTiles(buffer, requested) {
    const found = new Map(requested.map(key => [key, []]));
    let at = 0;
    while (at < buffer.length) {
        if (at + 8 > buffer.length) throw Error('NDS place rank header');
        const key = buffer.readInt32LE(at), size = buffer.readUInt32LE(at + 4);
        at += 8;
        if (!found.has(key) || !size || at + size > buffer.length) throw Error('NDS place rank tile');
        const blob = buffer.slice(at, at + size);
        at += size;
        try { found.set(key, placeReferences(blob, bmdGroup(blob, 2), bmdGroup(blob, 1))); }
        catch (_) { /* A missing rank leaves the usual local name available. */ }
    }
    return found;
}

async function rankedPlaces(run, file, keys, cache, current) {
    const ranks = new Map(), missing = [];
    for (const key of keys) {
        if (!cache.has(key)) missing.push(key);
        else {
            const ids = cache.get(key);
            cache.delete(key);
            cache.set(key, ids);
        }
    }
    for (let at = 0; at < missing.length && current(); at += rankBatchSize) {
        const batch = missing.slice(at, at + rankBatchSize);
        try {
            const bytes = await run(['tiles', file].concat(batch.map(String)), 3500);
            for (const [key, ids] of readPlaceRankTiles(bytes, batch)) cache.set(key, ids);
        } catch (_) { /* Retry failed reads on a later map selection. */ }
    }
    for (const key of keys) {
        const level = tileOrigin(key).level;
        for (const [id, population] of cache.get(key) || []) {
            const previous = ranks.get(id);
            if (!previous) ranks.set(id, { level, population });
            else {
                previous.level = Math.min(previous.level, level);
                if (previous.population === undefined) previous.population = population;
                else if (population !== undefined && population !== previous.population) previous.population = null;
            }
        }
    }
    while (cache.size > maxRankTiles) cache.delete(cache.keys().next().value);
    return ranks;
}

function createMapNameSource(run) {
    const members = new Map();
    let product;
    async function read(keys, files, version, current = () => true, regionalPlaces = false, localRanks) {
        if (product !== version) { members.clear(); product = version; }
        const wanted = new Map();
        let overview = false;
        for (const id of keys) {
            const { level, x, y } = tileOrigin(id);
            const sectorScale = Math.pow(2, 9 - level);
            const firstX = Math.floor(x * sectorScale), firstY = Math.floor(y * sectorScale);
            // The name index is at level 9, including names within a level 7 tile.
            const span = level === 7 ? 4 : 1;
            overview = overview || level === 7;
            const area = { unit: sectorDegrees * sectorScale, x, y };
            for (let dy = 0; dy < span; dy++) {
                for (let dx = 0; dx < span; dx++) {
                    const sector = tileId(9, firstX + dx, firstY + dy);
                    if (!wanted.has(sector)) wanted.set(sector, []);
                    wanted.get(sector).push(area);
                }
            }
        }
        const names = new Map();
        for (const file of Array.from(files).slice(0, maxRegions)) {
            if (!current()) return [];
            const now = Date.now();
            let entry = members.get(file);
            if (!entry || entry.retry && entry.retry < now) {
                const landmarks = new Map();
                try {
                    const bytes = await run(['map-names-with-neighbourhoods', file], 3500).catch(error => {
                        if (error.code !== 1) throw error;
                        return run(['map-names', file], 3500);
                    });
                    entry = { sectors: decodeNames(bytes, landmarks), landmarks, ranks: new Map() };
                }
                catch (_) { entry = { retry: now + 60000 }; }
                if (product !== version) return [];
            }
            members.delete(file);
            members.set(file, entry);
            if (members.size > maxRegions) members.delete(members.keys().next().value);
            if (!entry.sectors) continue;
            const parents = new Set();
            for (const sector of wanted.keys()) {
                if (!entry.sectors.has(sector)) continue;
                // Level 9 ranks only become visible past the regional overview.
                const rank = overview ? tileParents(sector, 7)[1] : sector;
                for (const key of tileParents(rank, 3)) parents.add(key);
            }
            const ranks = await rankedPlaces(run, file, parents, entry.ranks, current);
            if (product !== version || !current()) return [];
            const region = path.basename(file);
            for (const [sector, areas] of wanted) {
                for (const item of entry.sectors.get(sector) || []) {
                    if (!areas.some(({ unit, x, y }) => Math.floor(item.longitude / unit) === x &&
                        Math.floor(item.latitude / unit) === y)) continue;
                    const rank = item.kind === 'municipality' ? ranks.get(item.id) : undefined;
                    const neighbourhood = item.kind === 'neighbourhood';
                    const placeLevel = neighbourhood ? localRanks && localRanks.get(region + ':' + item.id) : rank && rank.level;
                    const populationClass = rank && Number.isInteger(rank.population) ? rank.population : undefined;
                    if (regionalPlaces && (neighbourhood || placeLevel === undefined)) continue;
                    const key = (item.kind || '') + ':' + item.name + ':' +
                        Math.round(item.latitude * 10000) + ':' + Math.round(item.longitude * 10000);
                    const known = names.get(key);
                    if (known && known.placeLevel !== undefined && (placeLevel === undefined || known.placeLevel < placeLevel ||
                        known.placeLevel === placeLevel && (known.populationClass !== undefined || populationClass === undefined))) continue;
                    names.set(key, item.kind ? Object.assign({ region, placeLevel, populationClass }, item) :
                        { name: item.name, latitude: item.latitude, longitude: item.longitude, nameKey: region + ':' + item.id });
                }
            }
        }
        return Array.from(names.values());
    }
    read.landmarks = (keys, version) => {
        if (version !== product || !keys.length) return [];
        const byMember = new Map(Array.from(members, ([file, entry]) => [path.basename(file), entry.landmarks]));
        const resolved = [];
        for (const key of keys) {
            const split = key.lastIndexOf(':'), names = byMember.get(key.slice(0, split));
            const name = names && names.get(Number(key.slice(split + 1)));
            if (name) resolved.push([key, name]);
        }
        return resolved;
    };
    return read;
}

function roadText(blob) {
    if (blob.length < 24 || blob.length > 512 || blob.readUInt16BE(0) !== 11 || blob[blob.length - 1] !== 0) return;
    let text;
    // The metadata preceding the text varies with the referenced links.
    for (let at = 14; at < blob.length - 4; at++) {
        const first = blob[at], second = blob[at + 1], language = blob[at + 2], length = blob[at + 3];
        const multi = first === 0x50 && second === 0x30;
        if (!multi && !(second === 0 && (first === 3 || first === 0x30))) continue;
        if (!language || language >= 64 || !length || length > 96) continue;
        const end = at + 4 + length;
        if (multi) {
            if (blob[end] !== 1 || blob[end + 1] !== 0x80 || !blob[end + 2] || !blob[end + 3] ||
                end + 4 + blob[end + 3] !== blob.length - 1) continue;
        } else if (end !== blob.length - 1) continue;
        const candidate = blob.toString('utf8', at + 4, end).trim();
        if (!candidate || candidate.length > 72 || /[\u0000-\u001f\u007f\ufffd]/.test(candidate)) continue;
        if (text && candidate !== text) return;
        text = candidate;
    }
    return text;
}

function roadNumberText(blob) {
    if (blob.length < 24 || blob.readUInt16BE(0) !== 11 || blob[blob.length - 1] !== 0) return;
    // The verified ROAD_NUMBER records carry a literal prefix and digit body
    // starting three bits into the byte. A regional prefix can include a second
    // component (RM-D, CS-V-), independent of any suffix after the digits.
    const start = Math.max(12, blob.length - 28), data = Buffer.allocUnsafe(blob.length - start);
    for (let i = start; i < blob.length; i++) data[i - start] = (blob[i] << 3) | (blob[i + 1] >>> 5);
    let number;
    for (let at = 3; at < data.length - 6; at++) {
        const flags = data[at - 3], length = data[at], end = at + length + 1;
        const layout = flags & ~2;
        if ((layout !== 0x0c && layout !== 0xb4) || data[at - 2] !== 0 || length < 2 || length > 6) continue;
        const prefix = data.toString('latin1', at + 1, end);
        if (!/^[A-Za-z0-9]{1,5}-(?:[A-Z]-?)?$/.test(prefix)) continue;
        const digits = data[end], afterBody = end + 1 + digits;
        if (digits < 1 || digits > 5 || afterBody > data.length - 2) continue;
        const body = data.toString('latin1', end + 1, afterBody);
        if (!/^\d{1,5}$/.test(body)) continue;
        const hasSuffix = (flags & 2) !== 0;
        const size = hasSuffix ? data[afterBody] : 0;
        const afterNumber = afterBody + (hasSuffix ? 1 + size : 0);
        if (afterNumber !== data.length - 2 || data[afterNumber] || data[afterNumber + 1]) continue;
        const suffix = hasSuffix ? data.toString('latin1', afterBody + 1, afterNumber) : '';
        if (hasSuffix && !/^(?:[A-Za-z]|-[A-Za-z0-9])$/.test(suffix)) continue;
        const candidate = prefix + body + suffix;
        if (number && number !== candidate) return;
        number = candidate;
    }
    return number;
}

function readRoadNameReply(buffer, requested) {
    const names = new Map();
    let at = 0;
    while (at < buffer.length) {
        if (at + 8 > buffer.length) throw Error('NDS road name header');
        const id = buffer.readUInt32LE(at), size = buffer.readUInt32LE(at + 4);
        at += 8;
        if (!requested.has(id) || size < 24 || size > 512 || at + size > buffer.length) throw Error('NDS road name records');
        const record = buffer.subarray(at, at + size);
        names.set(id, roadText(record) || roadNumberText(record));
        at += size;
    }
    return names;
}

function createRoadNameSource(run) {
    const cache = new Map();
    let product;
    return async function read(keys, members, version) {
        if (product !== version) { cache.clear(); product = version; }
        const wanted = new Map(), resolved = new Map();
        for (const key of keys) {
            if (cache.has(key)) {
                const value = cache.get(key);
                cache.delete(key);
                cache.set(key, value);
                if (value) resolved.set(key, value);
                continue;
            }
            const split = key.indexOf(':'), file = members.get(key.slice(0, split)), id = Number(key.slice(split + 1));
            if (!file || !Number.isInteger(id) || id < 1 || id > 0xffffffff) continue;
            if (!wanted.has(file)) wanted.set(file, []);
            wanted.get(file).push([key, id]);
        }
        for (const [file, entries] of wanted) {
            for (let at = 0; at < entries.length; at += 72) {
                const batch = entries.slice(at, at + 72), ids = batch.map(item => item[1]);
                let names;
                try { names = readRoadNameReply(await run(['road-names', file].concat(ids.map(String))), new Set(ids)); }
                catch (_) { continue; }
                if (product !== version) return [];
                for (const [key, id] of batch) {
                    const value = names.get(id);
                    if (value) resolved.set(key, value);
                    cache.set(key, value);
                }
                while (cache.size > 2048) cache.delete(cache.keys().next().value);
            }
        }
        return Array.from(resolved);
    };
}

module.exports = { createMapNameSource, createRoadNameSource, decodeNames, roadText, roadNumberText };
