'use strict';

const fs = require('fs');
const { tripSummary, distanceReset } = require('./vehicle-readings');

const sampleInterval = 10000;
const maxSamples = 6000;
// A finite JS number and its JSON separator take at most 27 characters.
const maxSnapshotSize = maxSamples * 27 + 4096;
const bootFile = '/proc/sys/kernel/random/boot_id';

function read(file) {
    return new Promise(resolve => fs.readFile(file, 'utf8', (err, value) => resolve(err ? '' : value)));
}

function readSnapshot(file) {
    return new Promise(resolve => {
        fs.open(file, 'r', (error, fd) => {
            if (error) return resolve('');
            const bytes = Buffer.alloc(maxSnapshotSize + 1);
            let offset = 0;
            function readMore() {
                fs.read(fd, bytes, offset, bytes.length - offset, offset, (err, count) => {
                    if (err || count === 0 || offset + count === bytes.length) {
                        fs.close(fd, () => resolve(!err && count === 0 ? bytes.toString('utf8', 0, offset) : ''));
                    } else {
                        offset += count;
                        readMore();
                    }
                });
            }
            readMore();
        });
    });
}

function createTripHistory(file, boot = () => read(bootFile), onError = error =>
    console.warn('BMWLauncher: no se pudo guardar el trayecto (' + (error.code || 'IO') + ')')) {
    const values = [];
    let revision = 0;
    let bootId, duration, lastAt, saved, latest, lastWriteAt;
    let pending = false, writing, closing, closed = false, restoring = !!file;
    const ready = file ? Promise.all([boot(), readSnapshot(file)]).then(([id, raw]) => {
        bootId = id.trim();
        if (!bootId || raw.length > maxSnapshotSize) return;
        const state = JSON.parse(raw);
        if (state && state.boot === bootId && Number.isFinite(state.duration) && state.duration >= 0 &&
            Number.isFinite(state.at) && Array.isArray(state.values) && state.values.length <= maxSamples &&
            state.values.every(Number.isFinite)) saved = state;
    }).catch(() => {}).then(() => { restoring = false; }) : Promise.resolve();

    function persist(now) {
        if (!bootId || !Number.isFinite(duration)) return;
        lastWriteAt = now;
        pending = true;
        if (writing) return;
        const tmp = file + '.tmp';
        function write() {
            pending = false;
            const bytes = JSON.stringify({ boot: bootId, duration, at: lastAt === undefined ? lastWriteAt : lastAt, values,
                latest });
            return new Promise(resolve => {
                function done(error) {
                    if (!error) return resolve();
                    onError(error);
                    fs.unlink(tmp, () => resolve());
                }
                fs.writeFile(tmp, bytes, { mode: 0o600 }, error => {
                    if (error) done(error);
                    else fs.rename(tmp, file, done);
                });
            }).then(() => pending ? write() : undefined);
        }
        writing = write().then(() => { writing = undefined; });
    }

    return {
        ready,
        values,
        get revision() { return revision; },
        sample(vehicle, now) {
            if (closed || restoring) return;
            const summary = tripSummary(vehicle);
            const current = summary.duration;
            if (saved && !Number.isFinite(current)) return;
            let changed = false;
            if (Number.isFinite(current)) {
                if (saved) {
                    if (now >= saved.at && current >= saved.duration && !distanceReset(saved.latest && saved.latest.summary, summary)) {
                        values.splice(0, values.length, ...saved.values);
                        revision++;
                        lastAt = saved.at;
                        changed = true;
                    }
                    saved = undefined;
                }
                if (duration === undefined) changed = true;
                else if (current < duration || distanceReset(latest && latest.summary, summary)) {
                    values.length = 0;
                    revision++;
                    lastAt = undefined;
                    changed = true;
                }
                duration = current;
                const at = Number.isFinite(vehicle.journeySampledAt) ? Math.min(now, vehicle.journeySampledAt) : now;
                latest = { at, summary };
                if (lastWriteAt === undefined || now < lastWriteAt || now - lastWriteAt >= sampleInterval) changed = true;
            }
            const altitude = vehicle.altitude;
            if (Number.isFinite(altitude) && (!values.length || now < lastAt || now - lastAt >= sampleInterval)) {
                if (values.length === maxSamples) values.shift();
                values.push(altitude);
                revision++;
                lastAt = now;
                changed = true;
            }
            if (changed) persist(now);
        },
        close() {
            if (closing) return closing;
            closed = true;
            if (latest) persist(Math.max(lastWriteAt || 0, latest.at));
            closing = writing || Promise.resolve();
            return closing;
        }
    };
}

module.exports = { createTripHistory };
