'use strict';

function featureRanks(ranges, total) {
    const rank = new Map(), count = ranges.read(16);
    let next = 0, prior = -1;
    for (let i = 0; i < count; i++) {
        const first = ranges.read(16), last = ranges.read(16);
        if (first <= prior || first > last || next + last - first >= (total === undefined ? 32768 : total))
            throw Error('BMD feature range');
        for (let key = first; key <= last; key++) rank.set(key, next++);
        prior = last;
    }
    ranges.end();
    if (total !== undefined && next !== total) throw Error('BMD feature rank count');
    return rank;
}

function readReferences(blob, start, end, rank, references) {
    const mode = blob[start] >>> 6;
    if (mode > 1 || start + 2 > end) return;
    let count = (blob[start] << 2 | blob[start + 1] >>> 6) & 255, at = start + 2;
    if (count & 128) {
        if (at >= end) throw Error('BMD name count');
        count = (count & 127) * 256 + ((blob[start + 1] << 2 | blob[at++] >>> 6) & 255);
    }
    for (let i = 0; i < count; i++) {
        let size = mode ? blob[at++] : 1;
        if (mode && size & 128) size = (size & 127) * 256 + blob[at++];
        const valueAt = at + size * 2;
        if (!size || valueAt + 4 > end) throw Error('BMD name references');
        const name = blob.readUInt32BE(valueAt);
        for (; at < valueAt; at += 2) {
            const ordinal = rank.get(blob.readUInt16BE(at));
            if (ordinal === undefined || !name) continue;
            const old = references.get(ordinal);
            if (old === undefined || old === name) references.set(ordinal, name);
            else references.set(ordinal, 0);
        }
        at += 4;
    }
    if (at !== end) throw Error('BMD name block size');
}

function readPopulation(blob, start, end, rank, populations) {
    if (start + 2 > end || blob[start] >>> 6 !== 2) throw Error('BMD population encoding');
    let count = (blob[start] << 2 | blob[start + 1] >>> 6) & 255;
    let cursor = start * 8 + 10;
    if (count & 128) {
        if (start + 3 > end) throw Error('BMD population count');
        count = (count & 127) * 256 + ((blob[start + 1] << 2 | blob[start + 2] >>> 6) & 255);
        cursor += 8;
    }
    const limit = end * 8;
    for (let id = 0; id < count; id++) {
        if (cursor >= limit) throw Error('BMD population size');
        const present = blob[cursor >>> 3] & (128 >>> (cursor & 7));
        cursor++;
        if (!present) continue;
        // A present entry starts on the next byte boundary and uses its high nibble.
        const at = (cursor + 7) >>> 3, ordinal = rank.get(id);
        if (at >= end || ordinal === undefined) throw Error('BMD population point');
        const alignment = (8 - (cursor & 7)) & 7;
        if (alignment && (blob[at - 1] & ((1 << alignment) - 1))) throw Error('BMD population alignment');
        const value = blob[at] >>> 4;
        if (value <= 5) {
            const previous = populations.get(ordinal);
            populations.set(ordinal, previous === undefined || previous === value ? value : null);
        }
        cursor = at * 8 + 4;
    }
    const padding = limit - cursor;
    if (padding >= 8 || padding && (blob[end - 1] & ((1 << padding) - 1))) throw Error('BMD population padding');
}

function bmdReferenceBlocks(attributes, targetType) {
    const count = attributes.var15();
    if (!count || count > 128) return [];
    const blocks = [];
    let prior = 0;
    for (let i = 0; i < count; i++) {
        const types = attributes.read(8);
        const first = types ? attributes.read(16) : 0;
        if (types > 1) attributes.skip((types - 1) * 16);
        const target = attributes.read(4), offset = attributes.read(32) >>> 0;
        if (offset <= prior || offset >= attributes.limit) throw Error('BMD attribute offset');
        const field = types === 1 && target === targetType &&
            (first === 0x96 ? 'names' : targetType === 8 && first === 0x90 ? 'numbers' :
                targetType === 9 && first === 0xac ? 'populations' : undefined);
        blocks.push({ field, offset });
        prior = offset;
    }
    if (blocks[0].offset !== attributes.bytePosition()) throw Error('BMD attribute directory');
    return blocks;
}

function bmdReferences(blob, ranges, attributes, total, target) {
    const result = { names: new Map(), numbers: new Map() };
    if (target === 9) result.populations = new Map();
    if (!ranges || !attributes) return result;
    const blocks = bmdReferenceBlocks(attributes, target);
    if (!blocks.some(block => block.field)) return result;
    const rank = featureRanks(ranges, total);
    const malformed = new Set();
    blocks.forEach(({ field, offset }, i) => {
        if (!field || malformed.has(field)) return;
        try {
            const end = blocks[i + 1] ? blocks[i + 1].offset : attributes.limit;
            if (field === 'populations') readPopulation(blob, offset, end, rank, result.populations);
            else readReferences(blob, offset, end, rank, result[field]);
        } catch (_) {
            result[field].clear();
            malformed.add(field);
        }
    });
    return result;
}

function roadReferences(blob, ranges, attributes, total) {
    if (!total || total > 32768) return { names: new Map(), numbers: new Map() };
    return bmdReferences(blob, ranges, attributes, total, 8);
}

function placeReferences(blob, ranges, attributes) {
    // Target 9 names use point IDs from group 0x02, independent of line IDs.
    const { names, populations } = bmdReferences(blob, ranges, attributes, undefined, 9);
    const places = new Map();
    for (const [ordinal, id] of names) {
        if (!id) continue;
        const value = populations.get(ordinal), previous = places.get(id);
        if (previous === undefined) places.set(id, value);
        else if (value !== undefined && value !== previous) places.set(id, null);
    }
    return places;
}

function routingAttributeBlocks(blob, bits) {
    const directory = bits(blob);
    if (directory.read(1)) {
        const neighbours = directory.var15();
        for (let i = 0; i < neighbours; i++) directory.read(32);
    }
    const count = directory.var15(), blocks = [];
    if (count > 128) throw Error('NDS routing attribute count');
    let prior = 0;
    for (let i = 0; i < count; i++) {
        const types = directory.read(8);
        const first = types ? directory.read(16) : 0;
        const second = types > 1 ? directory.read(16) : 0;
        for (let j = 2; j < types; j++) directory.read(16);
        const target = directory.read(4), offset = directory.read(32) >>> 0;
        if (offset <= prior || offset >= blob.length) throw Error('NDS routing attribute offset');
        blocks.push({ types, first, second, target, offset });
        prior = offset;
    }
    if (blocks.length && blocks[0].offset !== directory.bytePosition())
        throw Error('NDS routing attribute directory');
    return blocks.map((block, i) => Object.assign(block, { end: blocks[i + 1] ? blocks[i + 1].offset : blob.length }));
}

function routingReferences(blob, bits) {
    const names = new Map(), numbers = new Map();
    for (const { types, first, second, target, offset, end } of routingAttributeBlocks(blob, bits)) {
        const field = target === 2 && (types === 1 || types === 2 && second === 0x99) &&
            (first === 0x96 ? names : first === 0x90 ? numbers : undefined);
        if (!field) continue;
        const body = bits(blob.slice(offset, end));
        const mode = body.read(2);
        if (mode > 1) continue;
        const size = body.var15(), references = [];
        for (let j = 0; j < size; j++) {
            body.align();
            const links = mode ? body.var15() : 1;
            if (!links || links > 32768 - references.length) throw Error('NDS routing name links');
            body.align();
            const ids = [];
            for (let k = 0; k < links; k++) ids.push(body.read(15));
            body.align();
            const name = body.read(32) >>> 0;
            for (const id of ids) references.push([id, name]);
        }
        body.end();
        for (const [id, name] of references) {
            if (!name) continue;
            const old = field.get(id);
            field.set(id, old === undefined || old === name ? name : 0);
        }
    }
    return { names, numbers };
}

function levelPosition(body) {
    let index = body.read(4);
    if (index === 15) {
        index = body.read(8);
        if (index === 255) index = body.read(16);
    }
    return index;
}

function routingLevels(blob, bits, ids) {
    const levels = new Map(), known = new Set(ids);
    const size = ids.length ? ids[ids.length - 1] + 1 : 0;
    for (const { types, first, second, target, offset, end } of routingAttributeBlocks(blob, bits)) {
        if (types !== 2 || first !== 0x85 || second !== 0 || target !== 2) continue;
        const body = bits(blob.slice(offset, end));
        if (body.read(2) !== 2 || body.var15() !== size) throw Error('NDS road level group');
        for (let id = 0; id < size; id++) {
            if (!body.read(1)) continue;
            if (!known.has(id)) throw Error('NDS road level link');
            const count = body.read(1) ? body.read(8) : 1;
            body.align();
            let marks = levels.get(id);
            for (let i = 0; i < count; i++) {
                const level = body.signed(8), start = levelPosition(body), end = levelPosition(body);
                if (start > end || level !== -8 && level !== 0 && level !== 8) continue;
                if (!marks) levels.set(id, marks = { points: new Map(), ranges: [] });
                if (start < end) marks.ranges.push([start, end, level]);
                else {
                    const previous = marks.points.get(start);
                    marks.points.set(start, previous === undefined || previous === level ? level : null);
                }
            }
        }
        body.end();
    }
    return levels;
}

module.exports = { roadReferences, placeReferences, routingReferences, routingLevels };
