'use strict';
const fs = require('fs');

// The service's private runtime directory lives in RAM. Keep the recent
// interval across retunes, and publish a complete snapshot on every rename.
function createTrace(file, log) {
    const rows = [];
    let writing = false, dirty = false, warned = false;
    function flush() {
        if (writing || !dirty) return;
        writing = true; dirty = false;
        fs.writeFile(file + '.next', rows.join('\n') + '\n', { mode: 0o600 }, err => {
            if (err) done(err);
            else fs.rename(file + '.next', file, done);
        });
    }
    function done(err) {
        writing = false;
        if (err && !warned) log.warn('TDTWorld: diagnóstico: ' + err.code);
        warned = !!err;
        flush();
    }
    return (session, stats, aaUnderlay) => {
        // stats is assembled by tdt-player/tdt-audio exclusively from counters,
        // bounded classifications and ALSA codes. No sources or process argv.
        rows.push(JSON.stringify({ session, aaUnderlay, stats }));
        if (rows.length > 120) rows.shift();
        dirty = true;
        flush();
    };
}

module.exports = { createTrace };
