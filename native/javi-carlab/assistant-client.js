'use strict';

const path = require('path'), child = require('child_process');
function connect(config, event, network, dependencies) {
    dependencies = dependencies || {};
    let worker, closed = false, timeout, outbound = 0;
    function close() {
        if (closed) return; closed = true; clearTimeout(timeout);
        if (!worker || worker.exitCode != null || worker.signalCode != null) return;
        const force = setTimeout(() => { if (worker.exitCode == null && worker.signalCode == null) worker.kill('SIGKILL'); }, 500);
        force.unref(); worker.once('exit', () => clearTimeout(force));
        worker.kill();
    }
    function fail(code) {
        if (closed) return;
        close(); event({ type: 'error', code });
    }
    Promise.resolve().then(() => network ? network() : {}).then((access) => {
        if (closed) return;
        worker = (dependencies.fork || child.fork)(path.join(__dirname, 'assistant-worker.js'), [],
            Object.assign({ silent: true }, Number.isInteger(access.uid) ? { uid: access.uid, gid: access.uid } : {}));
        worker.stdout.resume(); worker.stderr.resume(); // Never relay raw network errors or provider payloads to logs.
        worker.on('error', () => fail('WORKER'));
        worker.on('exit', () => fail('DISCONNECTED'));
        worker.on('message', (message) => { if (!closed) { if (message.type === 'ready') clearTimeout(timeout); event(message); } });
        worker.send({ op: 'start', config, uplink: !!access.uplink }, err => { if (err) fail('NETWORK'); });
    }).catch(error => fail(/^UPLINK/.test(error && error.code) ? 'UPLINK' : 'NETWORK'));
    timeout = setTimeout(() => fail('SETUP_TIMEOUT'), 22000);
    return { close, send(message) {
        if (closed || !worker || !worker.connected) return false;
        if (outbound >= 24) { fail('NETWORK_BACKPRESSURE'); return false; }
        outbound++;
        worker.send(message, err => {
            outbound--;
            if (err) fail('NETWORK');
        });
        return true;
    } };
}
module.exports = { connect };
