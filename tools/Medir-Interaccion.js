'use strict';

// Local CPU benchmark, compatible with the installed Node 8 runtime. No network/car.
const { createNavigationUI } = require('../native/javi-carlab/navigation-ui');
const { createRadioUI } = require('../native/javi-carlab/radio-ui');
const elapsed = (t) => { const d = process.hrtime(t); return d[0] * 1000 + d[1] / 1e6; };
function measure(fn) {
    for (let i = 0; i < 30; i++) fn();
    const times = [];
    for (let i = 0; i < 300; i++) { const t = process.hrtime(); fn(); times.push(elapsed(t)); }
    times.sort((a, b) => a - b);
    return { p50: times[150], p95: times[285], max: times[299] };
}
async function run() {
    const stations = Array.from({ length: 1500 }, (_, i) => ({
        id: String(i), name: 'Station ' + i, groups: ['music'], favorite: i % 2 === 0
    }));
    const ui = createNavigationUI({}, () => {}), radio = createRadioUI({ radioCatalog: () => stations });
    try {
        while (radio.state.loading) await new Promise(resolve => setImmediate(resolve));
        const points = Array.from({ length: 12000 }, (_, i) => ({ latitude: 40 + i / 100000, longitude: -3 + i / 100000 }));
        const nav = { state: 'active', points, destinations: [], segments: [], route: { key: '1:1' },
            controls: { request: 0, status: 'preview', busy: false, plan: { key: '1:1' }, stops: [] } };
        ui.state.panel = 'route';
        radio.setFilters(['favorites']);
        console.log(JSON.stringify({ node: process.version, platform: process.platform, routePoints: points.length,
            navigationMs: measure(() => ui.update(nav, { location: points[0] }, true)), stations: stations.length,
            radioFavoritesMs: measure(() => radio.rows()) }, null, 2));
    } finally { ui.close(); await radio.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
