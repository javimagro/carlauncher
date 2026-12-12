'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { decodePlace, reviews } = require('../../native/javi-carlab/navigation-poi-google');
const { lookupOsm, stationFacts } = require('../../native/javi-carlab/navigation-poi-osm');
const { createPoiEnrichment, detailForDisplay } = require('../../native/javi-carlab/navigation-poi');
const turn = () => new Promise(resolve => setImmediate(resolve));
const site = { name: 'Hotel Las Palmeras Balneario Resort', latitude: 39.47001, longitude: -0.481 };

function at(root, path, value) {
    const tail = path.pop();
    const row = path.reduce((parent, key) => parent[key] || (parent[key] = []), root);
    row[tail] = value;
}
function googlePlace(name, latitude, longitude, fid) {
    const node = [];
    at(node, [9, 2], latitude); at(node, [9, 3], longitude);
    at(node, [10], fid); at(node, [11], name); at(node, [78], 'place-id');
    at(node, [39], 'Paseo de prueba 4'); at(node, [178, 0, 0], '960000000');
    at(node, [4, 7], 4.5); at(node, [4, 8], 37);
    at(node, [7, 0], '/url?q=https%3A%2F%2Fhotel.example%2F'); at(node, [13], ['Hotel balneario']);
    at(node, [203, 0], [['Lunes', null, null, [['10:00–22:00']]]]);
    at(node, [72, 0, 0, 6, 0], 'https://lh3.googleusercontent.com/p/test=w100');
    at(node, [72, 0, 1, 6, 0], 'https://photos.invalid/p/test');
    return node;
}
test('Google joins an unambiguous place by name and distance and bounds media to the image host', () => {
    const direct = googlePlace('Hotel Balneario Las Palmeras', 39.47010, -0.48080, '0x1:0x11');
    const distant = googlePlace('Hotel Balneario Las Palmeras', 39.473, -0.48, '0x1:0x12');
    const root = [];
    at(root, [0, 1, 0, 14], direct); at(root, [64], [[null, direct], [null, distant]]);
    const place = decodePlace(")]}'\n" + JSON.stringify(root), site);
    assert.deepEqual(place.pictures, ['https://lh3.googleusercontent.com/p/test=w640-h360-k-no']);
    assert.equal(place.phone, '960000000');
    assert.equal(place.category, 'Hotel balneario');
    assert.equal(place.website, 'https://hotel.example/');
    assert.deepEqual(place.hours, ['Lunes · 10:00–22:00']);
    assert.match(place.rating, /37 reseñas/);
    const copy = googlePlace('Hotel Balneario Las Palmeras', 39.47010, -0.481, '0x1:0x13');
    root[64].push([null, copy]);
    assert.equal(decodePlace(JSON.stringify(root), site), null);
});
test('Google reviews require text, author and a valid rating', () => {
    const response = [];
    at(response, [2, 0, 0, 1, 4, 5, 0], 'Visitante');
    at(response, [2, 0, 0, 2, 0, 0], 4);
    at(response, [2, 0, 0, 2, 15, 0, 0], 'Una reseña de prueba.');
    at(response, [2, 1, 0, 2, 0, 0], 5);
    assert.deepEqual(reviews(response), [{ author: 'Visitante', rating: 4, body: 'Una reseña de prueba.' }]);
});
test('Overpass matches the BMW candidates and reads only individual connector power and explicit tariffs', async () => {
    const point = { ...site, name: 'Cargador de prueba' };
    const nearby = { type: 'node', id: 11, lat: point.latitude, lon: point.longitude, tags: {
        amenity: 'charging_station', name: point.name, 'socket:type2_combo': '20',
        'socket:type2_combo:output': '125000 W; 250 kW', 'socket:chademo': '0',
        'socket:chademo:output': '500 kW', 'charging_station:output': '5000 kW',
        charge: '0.49 EUR/kWh', capacity: '20', opening_hours: '24/7'
    } };
    const other = { ...point, name: 'Otro cargador', latitude: 39.48 };
    const matched = await lookupOsm([point, other], (url, limit, timeout, owner, body) => {
        assert.match(url, /\/api\/interpreter$/);
        assert.match(new URLSearchParams(body).get('data'), /around:100,39\.47001,-0\.48100.*around:100,39\.48000,-0\.48100/);
        return Promise.resolve(Buffer.from(JSON.stringify({ elements: [nearby] })));
    }, {});
    assert.deepEqual(matched, [{ kw: 250, price: '0.49 EUR/kWh', hours: '24/7' }, null]);
    assert.deepEqual(stationFacts({ 'charging_station:output': '500 kW', capacity: '20', fee: 'yes' }),
        { kw: undefined, price: '', hours: '' });
});
test('an aborted details lookup cannot enrich the next place, which keeps original BMW contacts and availability', async t => {
    const tasks = [];
    const engine = createPoiEnrichment(() => {}, () => {}, {
        google(point, request, owner, publish) { tasks.push({ owner, publish }); },
        osm: async () => [{ kw: 250, price: '0.49 EUR/kWh' }]
    });
    t.after(() => engine.clear());
    engine.updateDetail(1, site);
    await turn();
    const next = { ...site, name: 'Cargador de prueba', latitude: 39.48, type: 'charger' };
    engine.updateDetail(2, next);
    assert.equal(tasks[0].owner.cancelled, true);
    tasks[0].publish({ phone: 'teléfono de otra ficha' });
    await turn();
    let data = engine.updateDetail(2, next);
    assert.equal(data.google, undefined);
    tasks[1].publish({ address: 'Dirección Google', phone: 'Teléfono Google', hours: ['Martes · 24 horas'],
        reviews: [{ author: 'Visitante', rating: 4, body: 'Texto' }] });
    data = engine.updateDetail(2, next);
    const address = { optionPOILocation: { textDescription: { textDescriptorList: { FULL_ADDRESS: { orthography: 'Calle BMW 12' } } } } };
    const shown = detailForDisplay({ phone: 'Teléfono BMW', address, details: ['Disponibilidad · 3/20', 'Horario · 24/7'] }, next, data);
    assert.equal(shown.phone, 'Teléfono BMW');
    assert.equal(shown.address, address);
    assert(shown.details.includes('Calle BMW 12'));
    assert(shown.details.includes('Disponibilidad · 3/20'));
    assert(shown.details.includes('Potencia por conector · 250 kW · OSM'));
    assert(shown.details.includes('Tarifa OSM · 0.49 EUR/kWh'));
    assert(!shown.details.some(line => /Google|Sin dato/.test(line)));
    assert.equal(shown.reviews[0].body, 'Texto');
    assert.deepEqual(shown.placeInfo.contact, [
        { title: 'Dirección', value: 'Calle BMW 12' }, { title: 'Teléfono', value: 'Teléfono BMW' }
    ]);
    assert.deepEqual(shown.placeInfo.hours, [{ value: 'Horario · 24/7' }]);
    const contacts = detailForDisplay({ details: ['Teléfono · 960000000', 'Dirección · Calle BMW 12'] }, next, data);
    assert.equal(contacts.phone, undefined);
    assert(!contacts.details.some(line => /Dirección Google/.test(line)));
});
