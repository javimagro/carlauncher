'use strict';

const { distance } = require('./navigation-model');
const { stringify } = require('querystring');

const valid = point => point && Number.isFinite(point.latitude) && Math.abs(point.latitude) <= 90 &&
    Number.isFinite(point.longitude) && Math.abs(point.longitude) <= 180;
const nameKey = name => typeof name === 'string' ? name.toLowerCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\u0370-\uffff]+/g, ' ').trim() : '';

function text(value, limit = 140) {
    return typeof value === 'string' ? value.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, limit) : '';
}

function matchesName(first, second, nearby) {
    const a = nameKey(first), b = nameKey(second);
    if (!a || !b) return false;
    if (a === b) return true;
    const shorter = a.length < b.length ? a : b, longer = a.length < b.length ? b : a;
    if (!nearby) return false;
    if (shorter.includes(' ') && longer.startsWith(shorter + ' ')) return true;
    const tokens = Array.from(new Set(shorter.split(' '))), others = new Set(longer.split(' '));
    return tokens.length >= 4 && others.size - tokens.length <= 1 && tokens.every(token => others.has(token));
}

function power(value) {
    if (typeof value !== 'string') return undefined;
    const values = value.split(';');
    if (values.length > 12) return undefined;
    let highest = 0;
    for (const part of values) {
        const match = /^\s*(\d{1,6}(?:[.,]\d{1,3})?)\s*(kW|W|MW)\s*$/i.exec(part);
        if (!match) continue;
        const watts = { w: 0.001, kw: 1, mw: 1000 };
        const kw = Number(match[1].replace(',', '.')) * watts[match[2].toLowerCase()];
        if (kw > 0 && kw <= 10000) highest = Math.max(highest, kw);
    }
    return highest || undefined;
}

function stationFacts(tags) {
    const powers = Object.keys(tags).filter(key => /^socket:[a-z0-9_]+:output$/.test(key))
        .filter(key => !/^(?:no|0)$/i.test(tags[key.slice(0, -7)]))
        .map(key => power(tags[key])).filter(Number.isFinite);
    return {
        kw: powers.length ? Math.max.apply(null, powers) : undefined,
        price: text(tags.charge) || (tags.fee === 'no' ? 'Gratuita según OSM' : ''),
        hours: text(tags.opening_hours)
    };
}

function findStation(elements, point) {
    const close = [];
    for (const element of elements) {
        if (!element || !element.tags || element.tags.amenity !== 'charging_station') continue;
        const pos = element.center || element;
        const station = { latitude: pos.lat, longitude: pos.lon };
        if (!valid(station)) continue;
        const metres = distance(point, station);
        if (metres > 100) continue;
        const t = element.tags;
        const named = [t.name, t.brand, t.operator].some(name => matchesName(point.name, name, metres <= 55));
        close.push({ metres, named, tags: t });
    }
    const named = close.filter(candidate => candidate.named);
    if (named.length === 1) return stationFacts(named[0].tags);
    // Geometry alone is usable only for a single unnamed station very close to the BMW point.
    if (!named.length && close.length === 1 && close[0].metres <= 25 && !close[0].tags.name)
        return stationFacts(close[0].tags);
    return null;
}

function lookupOsm(points, request, owner) {
    const locations = points.map(point => point.latitude.toFixed(5) + ',' + point.longitude.toFixed(5));
    const clauses = Array.from(new Set(locations)).map(coords =>
        'nwr(around:100,' + coords + ')["amenity"="charging_station"];');
    const data = '[out:json][timeout:8];(' + clauses.join('') + ');out body center 256;';
    return request('https://overpass.openstreetmap.fr/api/interpreter', 768 * 1024, 16000, owner, stringify({ data })).then(bytes => {
        if (owner.cancelled) return [];
        const response = JSON.parse(String(bytes));
        if (!Array.isArray(response.elements) || response.remark || response.elements.length >= 256)
            throw new Error('OSM_RESPONSE');
        return points.map(point => findStation(response.elements, point));
    });
}

module.exports = { valid, text, matchesName, lookupOsm, findStation, stationFacts };
