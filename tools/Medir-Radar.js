'use strict';

// Windows or Linux, including Node 8. Uses only the catalogue shipped with the app.
const fs = require('fs'), path = require('path');
const runtime = path.resolve(process.argv[2] || path.join(__dirname, '..'), 'native/javi-carlab');
const { openCatalog } = require(path.join(runtime, 'road-alert-catalog'));
const { detect } = require(path.join(runtime, 'road-alert-detector'));
const file = path.join(runtime, 'road-alerts.dat'), realRead = fs.readSync;
const route = [
    [40.4388797, -3.71027884, 93], [40.439, -3.709, 90], [40.4399, -3.700, 90], [40.4401, -3.701, 85],
    [40.441, -3.702, 94], [40.4399, -3.711, 93], [40.4397, -3.710, 93], [40.4402, -3.710, 90]
];
function elapsed(start) { const t = process.hrtime(start); return t[0] * 1000 + t[1] / 1e6; }
const time = [];
let reads = 0, bytes = 0, hits = 0, checksum = 0, measuring = false;
fs.readSync = function () {
    const n = realRead.apply(this, arguments);
    if (measuring) { reads++; bytes += n; }
    return n;
};
const db = openCatalog(file), start = process.cpuUsage();
try {
    for (let i = 0; i < 260; i++) {
        const [latitude, longitude, bearing] = route[i % route.length];
        measuring = i >= 20;
        const t = process.hrtime();
        const region = db.region(latitude, longitude);
        const hit = detect(region, { latitude, longitude }, bearing);
        if (!measuring) continue;
        time.push(elapsed(t));
        checksum += region.roads.length + region.monitored.size;
        if (hit) { hits++; checksum += Math.round(hit.metres); }
    }
} finally { db.close(); fs.readSync = realRead; }
const cpu = process.cpuUsage(start);
time.sort((a, b) => a - b);
const at = p => +time[Math.ceil(p * time.length) - 1].toFixed(3);
console.log(JSON.stringify({ node: process.version, platform: process.platform, fixes: time.length, hits, checksum, reads, bytes,
    p50: at(.5), p95: at(.95), max: at(1), cpu, memory: process.memoryUsage() }));
