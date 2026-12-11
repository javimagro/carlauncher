'use strict';

const { EventEmitter } = require('events');
const { lookupGoogle } = require('./navigation-poi-google');
const { valid, text, lookupOsm } = require('./navigation-poi-osm');

function owner() {
    const value = new EventEmitter();
    value.cancel = () => {
        value.cancelled = true;
        value.emit('cancel');
    };
    return value;
}
const pointKey = p => [text(p.name), p.latitude.toFixed(5), p.longitude.toFixed(5)].join(':');
const isCharger = p => p && (p.charging || p.kind === 'charge' || p.type === 'charger' || p.category === 13000);

function createPoiEnrichment(request, changed, options = {}) {
    const google = options.google || lookupGoogle, osm = options.osm || lookupOsm;
    const now = options.now || Date.now;
    const stations = new Map(), places = new Map();
    let card, search;
    if (!request) return { updateDetail() {}, updateSearch() {}, clear() {} };
    function remember(cache, key, value, ttl) {
        cache.delete(key);
        cache.set(key, { value, expires: now() + ttl });
        if (cache.size > 96) cache.delete(cache.keys().next().value);
    }
    function cached(cache, key) {
        const entry = cache.get(key);
        return entry && entry.expires > now() ? entry : undefined;
    }
    function releaseCard() {
        const old = card;
        card = undefined;
        if (old) old.owner.cancel();
    }
    function releaseSearch() {
        const old = search;
        search = undefined;
        if (old) { clearTimeout(old.timer); old.owner.cancel(); }
    }
    function updateDetail(id, point) {
        const key = id && valid(point) && text(point.name) ? pointKey(point) : undefined;
        if (!key) { releaseCard(); return; }
        if (card && card.id === id && card.key === key) return card.data;
        releaseCard();
        const active = card = { id, key, owner: owner(), data: {} };
        const current = () => card === active;
        const publish = patch => {
            if (!current()) return;
            active.data = Object.assign({}, active.data, patch);
            changed();
        };
        function stationForPlace() {
            if (active.stationStarted) return;
            active.stationStarted = true;
            const station = cached(stations, key);
            if (station) { publish({ osm: station.value }); return; }
            Promise.resolve().then(() => {
                if (current()) return osm([point], request, active.owner);
            }).then(result => {
                if (!current() || !result) return;
                remember(stations, key, result[0], result[0] ? 15 * 60000 : 60000);
                publish({ osm: result[0] });
            }).catch(() => {});
        }
        const previous = cached(places, key);
        if (previous) active.data.google = previous.value;
        else Promise.resolve().then(() => {
            if (!current()) return;
            return google(point, request, active.owner, patch => {
                if (!current()) return;
                publish({ google: Object.assign({}, active.data.google, patch) });
                if (patch.charger) stationForPlace();
            });
        }).then(() => {
            if (current() && active.data.google) remember(places, key, active.data.google, 5 * 60000);
        }).catch(() => {});
        if (isCharger(point) || previous && previous.value.charger) stationForPlace();
        return active.data;
    }
    function updateSearch(id, threshold, rows, bmwPending) {
        if (!id || !threshold) { releaseSearch(); return; }
        if (!search || search.id !== id) {
            releaseSearch();
            search = { id, owner: owner(), checked: new Set(), stations: new Map(), rounds: 0 };
        }
        const active = search;
        active.rows = rows;
        const candidates = rows.filter(valid).map(row => [pointKey(row), row]);
        for (const [key] of candidates) {
            const station = cached(stations, key);
            if (station) active.stations.set(key, station.value);
        }
        const pending = active.inFlight || candidates.some(([key]) => !active.checked.has(key) && !active.stations.has(key));
        const locating = rows.some(row => row.positionState === 'pending');
        if (pending && !active.inFlight && !active.timer && active.rounds < 2) {
            // BMW resolves coordinates incrementally. Give it time to assemble
            // the list, with one extra batch available for slow candidates.
            active.timer = setTimeout(() => querySearch(active), locating || bmwPending ? 3500 : 0);
        }
        const results = candidates.filter(([key]) => {
            const station = active.stations.get(key);
            return station && station.kw > threshold;
        }).map(([key, row]) => {
            const station = active.stations.get(key);
            const details = [station.kw + ' kW · OpenStreetMap'].concat(row.details || []);
            return Object.assign({}, row, { details });
        });
        return { results, threshold, pending: !!(locating && active.rounds < 2 || pending && (active.inFlight || active.rounds < 2)),
            unavailable: !!active.failed || !!(pending && !active.inFlight && active.rounds >= 2),
            hasCandidates: rows.length > 0 };
    }
    function querySearch(active) {
        active.timer = undefined;
        if (search !== active) return;
        const batch = new Map();
        for (const row of active.rows.filter(valid)) {
            const key = pointKey(row);
            if (!active.stations.has(key) && !active.checked.has(key)) batch.set(key, row);
        }
        if (!batch.size) return;
        const keys = Array.from(batch.keys());
        active.rounds++;
        active.inFlight = true;
        keys.forEach(key => active.checked.add(key));
        Promise.resolve().then(() => {
            if (search === active) return osm(Array.from(batch.values()), request, active.owner);
        }).then(response => {
            if (search !== active || !response) return;
            keys.forEach((key, index) => {
                const station = response[index];
                active.stations.set(key, station);
                remember(stations, key, station, station ? 15 * 60000 : 60000);
            });
        }).catch(() => { if (search === active) active.failed = true; }).then(() => {
            if (search !== active) return;
            active.inFlight = false;
            changed();
        });
        changed();
    }
    return { updateDetail, updateSearch, clear() { releaseCard(); releaseSearch(); } };
}

function addressLabel(address) {
    if (typeof address === 'string') return text(address);
    const place = address && (address.optionPOILocation || address.optionLocation || address.contactLocation || address);
    const descriptors = place && place.textDescription && place.textDescription.textDescriptorList || {};
    const full = descriptors.FULL_ADDRESS;
    return text(full && full.orthography || place && (place.displayAddress || place.streetAddress));
}

function detailForDisplay(base = {}, point, extra = {}) {
    const google = extra.google || {}, osm = extra.osm || {};
    const details = (base.details && base.details.length ? base.details : point && point.details || []).slice(0, 12);
    const charger = isCharger(point || base) || google.charger;
    const power = Number.isFinite(osm.kw) ? 'Potencia por conector · ' + osm.kw + ' kW · OSM' : '';
    const price = osm.price && 'Tarifa OSM · ' + osm.price;
    const availability = charger && !details.some(line => /\b(?:disponibilidad|plazas libres|available|verfügbar|libres)\b/i.test(line)) ?
        'Plazas libres en directo · Sin dato' : '';
    const nativeAddressLine = details.some(line => /^(?:direcci[oó]n|address|anschrift|adresse)\s*[·:]/i.test(line));
    const nativePhoneLine = details.some(line => /^(?:tel[eé]fono|phone|telefon|t[eé]l[eé]phone)\s*[·:]/i.test(line));
    const address = addressLabel(base.address || point && point.address) ||
        (!nativeAddressLine && google.address && google.address + ' · Google Maps');
    const hours = details.some(line => /^(?:horario|horas|opening |öffnungszeit)/i.test(line)) ? [] :
        google.hours && google.hours.length ? google.hours.map(line => line + ' · Google Maps') :
            osm.hours ? ['Horario OSM · ' + osm.hours] : [];
    const phone = base.phone || point && point.phone || (!nativePhoneLine ? google.phone : undefined);
    const nativeAddress = details.find(line => /^(?:direcci[oó]n|address|anschrift|adresse)\s*[·:]/i.test(line));
    const nativePhone = details.find(line => /^(?:tel[eé]fono|phone|telefon|t[eé]l[eé]phone)\s*[·:]/i.test(line));
    const nativeHours = details.filter(line => /^(?:horario|horas|opening |öffnungszeit)/i.test(line));
    const payment = details.filter(line => /^(?:formas? de pago|m[eé]todos? de pago|payment)/i.test(line));
    const charge = charger ? details.filter(line => /\b(?:kW|libres|available|ocupad[oa]s?|disponibilidad|conectores?|CCS|tarifa|recarga)\b/i.test(line)) : [];
    const originals = base.pictures || [], pictures = Array.from(new Set(originals.concat(google.pictures || []))).slice(0, 6);
    return Object.assign({}, base, {
        phone,
        placeInfo: {
            contact: [
                { title: 'Dirección', value: addressLabel(base.address || point && point.address) ||
                    (nativeAddress && nativeAddress.split(/[·:]/).slice(1).join(':').trim()) || google.address },
                { title: 'Teléfono', value: phone || (nativePhone && nativePhone.split(/[·:]/).slice(1).join(':').trim()) }
            ].filter(item => item.value),
            hours: nativeHours.length ? nativeHours.map(value => ({ value })) : (hours.length && (google.hours || []).length ?
                google.hours.map(line => { const parts = line.split(' · '); return { day: parts[0], value: parts.slice(1).join(' · ') }; }) :
                osm.hours ? [{ value: osm.hours + ' · OpenStreetMap' }] : []),
            payment, powerKw: osm.kw, charger,
            charge: [power, ...charge, availability, price].filter(Boolean),
            rating: google.ratingValue && google.ratingValue + ' (' + google.ratingCount + ')',
            category: charger ? 'Estación de carga de vehículos eléctricos' : google.category,
            website: google.website,
            extra: details.filter(line => line !== nativeAddress && line !== nativePhone &&
                !nativeHours.includes(line) && !payment.includes(line) && !charge.includes(line))
        },
        pictures, googlePictures: google.pictures || [],
        details: Array.from(new Set([power, price].concat(details, [availability, address, google.rating && 'Google Maps · ' + google.rating], hours).filter(Boolean))),
        reviews: google.reviews || []
    });
}
module.exports = { createPoiEnrichment, detailForDisplay };
