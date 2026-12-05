'use strict';
const { openCatalog } = require('./road-alert-catalog');
const { detect, routeSections } = require('./road-alert-detector');
const { routeGeometry } = require('./navigation-model');

if (require.main === module) {
    let catalog, route;
    process.on('message', m => {
        try {
            if (!catalog) catalog = openCatalog(require('path').join(__dirname, 'road-alerts.dat'));
            if (m.route !== undefined)
                route = m.route ? routeSections(routeGeometry(m.route.encoded, m.route.destination)) : null;
            const alert = detect(catalog.region(m.position.latitude, m.position.longitude), m.position, m.heading, route);
            if (process.connected) process.send({ seq: m.seq, alert });
        } catch (_) {
            if (process.connected) process.send({ seq: m.seq, error: true });
        }
    });
    process.on('disconnect', () => { if (catalog) catalog.close(); });
}
