'use strict';

const { stringify } = require('querystring');
const { URL } = require('url');
const urlForm = values => stringify(values, undefined, undefined, { encodeURIComponent: value =>
    encodeURIComponent(value).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase()).replace(/%20/g, '+') });
const { distance } = require('./navigation-model');
const { valid, text, matchesName } = require('./navigation-poi-osm');

// Public web response layout observed in the Carlinkit research. Keep these
// parameters here so a change in Google's web client leaves BMW details intact.
const searchProto = "!1s{QUERY}!4m8!1m3!1d25229.167291701906!2d{LNG}!3d{LAT}!3m2!1i1024!2i768!4f13.1!7i20!10b1!12m52!1m5!18b1!30b1!31m1!1b1!34e1!2m4!5m1!6e2!20e3!39b1!6m25!32i1!49b1!63m0!66b1!85b1!114b1!149b1!206b1!209b1!212b1!216b1!222b1!223b1!232b1!234b1!235b1!244b1!246b1!250b1!253b1!260b1!266b1!273b1!281b1!291m0!10b1!12b1!13b1!14b1!16b1!17m1!3e1!20m3!5e2!6b1!14b1!46m1!1b0!96b1!99b1!19m4!2m3!1i360!2i120!4i8!20m57!2m2!1i203!2i100!3m2!2i4!5b1!6m6!1m2!1i86!2i86!1m2!1i408!2i240!7m33!1m3!1e1!2b0!3e3!1m3!1e2!2b1!3e2!1m3!1e2!2b0!3e3!1m3!1e8!2b0!3e3!1m3!1e10!2b0!3e3!1m3!1e10!2b1!3e2!1m3!1e10!2b0!3e4!1m3!1e9!2b1!3e2!2b1!9b0!15m8!1m7!1m2!1m1!1e2!2m2!1i195!2i195!3i20!15i9937!24m107!1m25!13m9!2b1!3b1!4b1!6i1!8b1!9b1!14b1!20b1!25b1!18m14!3b1!4b1!5b1!6b1!13b1!14b1!17b1!21b1!22b1!32b1!33m1!1b1!34b1!36e2!10m1!8e3!11m1!3e1!17b1!20m2!1e3!1e6!24b1!25b1!26b1!27b1!29b1!30m1!2b1!36b1!37b1!39m3!2m2!2i1!3i1!43b1!52b1!54m1!1b1!55b1!56m1!1b1!61m2!1m1!1e1!65m5!3m4!1m3!1m2!1i224!2i298!72m22!1m8!2b1!5b1!7b1!12m4!1b1!2b1!4m1!1e1!4b1!8m10!1m6!4m1!1e1!4m1!1e3!4m1!1e4!3sother_user_google_review_posts__and__hotel_and_vr_partner_review_posts!6m1!1e1!9b1!89b1!90m2!1m1!1e2!98m3!1b1!2b1!3b1!103b1!113b1!114m3!1b1!2m1!1b1!117b1!122m1!1b1!126b1!127b1!128m1!1b0!26m4!2m3!1i80!2i92!4i8!30m28!1m6!1m2!1i0!2i0!2m2!1i530!2i768!1m6!1m2!1i974!2i0!2m2!1i1024!2i768!1m6!1m2!1i0!2i0!2m2!1i1024!2i20!1m6!1m2!1i0!2i748!2m2!1i1024!2i768!34m19!2b1!3b1!4b1!6b1!8m6!1b1!3b1!4b1!5b1!6b1!7b1!9b1!12b1!14b1!20b1!23b1!25b1!26b1!31b1!37m1!1e81!42b1!49m10!3b1!6m2!1b1!2b1!7m2!1e3!2b1!8b1!9b1!10e2!50m3!2e2!3m1!3b1!61b1!67m5!7b1!10b1!14b1!15m1!1b0!69i782!77b1";
const galleryProto = "[2,null,[\"{FID}\",null,null,null,null,null,null,null,0],null,[null,[1200,1000],[null,{COUNT},null,null,1],null,null,null,[[[1,0,3],[2,1,2],[2,0,3],[8,0,3],[10,0,3],[10,1,2],[10,0,4],[9,1,2]],1],null,0],null,null,null,null,null,null,null,null,null,null,[null,1,null,1]]";
const endpoint = 'https://www.google.com';
const fidPattern = /^0x[0-9a-f]{1,16}:0x[0-9a-f]{1,16}$/i;
const at = (value, ...keys) => keys.reduce((row, key) => Array.isArray(row) ? row[key] : undefined, value);
const rows = (items, max) => Array.isArray(items) ? items.slice(0, max) : [];
const jsonText = bytes => String(bytes).replace(/^\s*\)\]\}'(?:\r?\n)?/, '').trim();

function images(items) {
    const urls = rows(items, 16).map(entry => at(entry, 6, 0)).filter(url =>
        typeof url === 'string' && url.length <= 2048 &&
        /^https:\/\/lh3\.googleusercontent\.com\/(?:p|grass-cs|gps-cs-s)\/[a-z0-9_=-]+$/i.test(url))
        .map(url => url.split('=')[0] + '=w640-h360-k-no');
    return Array.from(new Set(urls)).slice(0, 3);
}
function website(value) {
    try {
        const target = typeof value === 'string' && value.startsWith('/url?') ?
            new URL(value, endpoint).searchParams.get('q') : value;
        const url = new URL(target);
        return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password ? url.href.slice(0, 180) : '';
    } catch (_) { return ''; }
}
function decodePlace(bytes, point) {
    const root = JSON.parse(jsonText(bytes));
    const candidates = [at(root, 0, 1, 0, 14)].concat(rows(at(root, 64), 100).map(row => at(row, 1)));
    const matches = new Map();
    for (const candidate of candidates) {
        const name = at(candidate, 11), fid = at(candidate, 10), placeId = at(candidate, 78);
        const position = { latitude: at(candidate, 9, 2), longitude: at(candidate, 9, 3) };
        if (typeof fid !== 'string' || !fidPattern.test(fid) || typeof placeId !== 'string' || !placeId || !valid(position)) continue;
        const metres = distance(point, position);
        if (metres > 80 || !matchesName(point.name, name, metres <= 40)) continue;
        if (!matches.has(fid)) matches.set(fid, candidate);
    }
    if (matches.size !== 1) return null;
    const node = matches.values().next().value;
    const days = rows(at(node, 203, 0) || at(node, 118, 0, 3, 0), 7).map(day => {
        const hours = rows(at(day, 3), 4).map(range => text(at(range, 0), 60)).filter(Boolean);
        const label = text(at(day, 0), 20);
        return label && hours.length ? label + ' · ' + hours.join(', ') : '';
    }).filter(Boolean);
    const rating = at(node, 4, 7), count = at(node, 4, 8);
    const types = rows(at(node, 13), 12);
    const primary = text(types[0], 82);
    const labels = [['electric_vehicle_charging_station', 'Estación de carga de vehículos eléctricos'],
        ['restaurant', 'Restaurante'], ['hotel', 'Hotel'], ['cafe', 'Cafetería'], ['gas_station', 'Gasolinera'], ['parking', 'Aparcamiento']];
    const category = labels.find(item => types.includes(item[0]));
    const hasRating = Number.isFinite(rating) && rating > 0 && rating <= 5 && Number.isSafeInteger(count) && count > 0;
    return {
        fid: at(node, 10), address: text(at(node, 39)),
        charger: types.includes('electric_vehicle_charging_station'),
        category: category && category[1] || (primary && !/^[a-z0-9_]+$/.test(primary) ? primary : undefined), website: website(at(node, 7, 0)),
        ratingValue: hasRating ? rating.toFixed(1).replace('.', ',') : undefined, ratingCount: hasRating ? count : undefined,
        phone: text(at(node, 178, 0, 0), 40), hours: days,
        pictures: images(at(node, 72, 0)),
        rating: hasRating ?
            rating.toFixed(1).replace('.', ',') + '/5 · ' + count + ' reseñas' : ''
    };
}
function decodeBatch(bytes, id) {
    // Each observed wrb.fr frame is a JSON line. JSON strings carry escaped
    // newlines, so line boundaries remain valid for multilingual review text.
    for (const line of jsonText(bytes).split(/\r?\n/, 24)) {
        if (!line.startsWith('[[')) continue;
        const envelope = JSON.parse(line);
        const frame = envelope.find(row => at(row, 0) === 'wrb.fr' && at(row, 1) === id && typeof at(row, 2) === 'string');
        if (frame) return JSON.parse(frame[2]);
    }
    return [];
}
function reviews(root) {
    return rows(at(root, 2), 5).map(row => ({
        author: text(at(row, 0, 1, 4, 5, 0), 65),
        rating: at(row, 0, 2, 0, 0),
        body: text(at(row, 0, 2, 15, 0, 0), 340)
    })).filter(review => review.author && review.body && Number.isInteger(review.rating) &&
        review.rating >= 1 && review.rating <= 5).slice(0, 3);
}
function requestBatch(id, payload, request, owner) {
    const query = stringify({ rpcids: id, 'source-path': '/maps', hl: 'es', _reqid: 100001, rt: 'c' });
    const data = stringify({ 'f.req': JSON.stringify([[[id, JSON.stringify(payload), null, 'generic']]]) });
    return request(endpoint + '/maps/_/MapsWizUi/data/batchexecute?' + query, 768 * 1024, 11000, owner, data)
        .then(bytes => owner.cancelled ? [] : decodeBatch(bytes, id));
}
function lookupGoogle(point, request, owner, publish) {
    const name = text(point.name).replace(/!/g, ' ');
    const pb = searchProto.replace('{LAT}', point.latitude.toFixed(6)).replace('{LNG}', point.longitude.toFixed(6))
        .replace('{QUERY}', () => name);
    const url = endpoint + '/search?' + urlForm({ tbm: 'map', hl: 'es', gl: 'es', q: name, pb });
    return request(url, 2 * 1024 * 1024, 13000, owner).then(bytes => {
        if (owner.cancelled) return;
        const place = decodePlace(bytes, point);
        if (!place) return;
        const fid = place.fid;
        publish(place);
        const reviewProto = [[[fid], null, null, null, null, [null, null, null, [[1], [3]]]], [5, ''],
            null, null, [null, null, null, null, null, null, 81], null, null,
            [null, 1, 1, null, 1, null, 1, null, null, null, null, [1, 1, null, [[1]]]], null, null,
            [3, 1, null, null, null, [2]], null, [1]];
        const result = requestBatch('qv9Egd', reviewProto, request, owner).then(data => {
            if (!owner.cancelled) publish({ reviews: reviews(data) });
        }).catch(() => {});
        const gallery = JSON.parse(galleryProto.replace('{FID}', fid).replace('{COUNT}', '3'));
        const photos = requestBatch('hspqX', gallery, request, owner).then(data => {
            if (owner.cancelled) return;
            const pictures = images(at(data, 0));
            if (pictures.length) publish({ pictures: Array.from(new Set(place.pictures.concat(pictures))).slice(0, 3) });
        }).catch(() => {});
        return Promise.all([result, photos]);
    });
}

module.exports = { lookupGoogle, decodePlace, decodeBatch, reviews };
