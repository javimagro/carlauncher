'use strict';

const { createPlayer } = require('./aa-player');
const now = () => { const t = process.hrtime(); return t[0] * 1000 + t[1] / 1000000; };
let player, session, format, armed = false, parentLease = now(), closing = false;
const send = message => { if (!closing && process.connected) process.send(message, () => {}); };
function close(preserveFrame) {
    if (closing) return;
    closing = true; clearInterval(watch);
    // Start both withdrawals immediately and wait for both, even if one fails.
    const video = player ? player.stop(preserveFrame === true).then(() => null, error => error.message) : null;
    const restored = format ? format.close().then(value => value.restoration, () => 'unconfirmed') : 'not-required';
    Promise.all([video, restored]).then(results => {
        const restoration = results[1];
        const error = restoration === 'unconfirmed' ? 'format-restoration-unconfirmed' : results[0];
        const ok = !error;
        const exit = () => process.exit(ok ? 0 : 1);
        if (process.connected) process.send({ type: 'closed', ok, error, restoration }, exit);
        else exit();
    });
}
function playback(message) {
    if (message.type === 'status') {
        if (message.status === 'armed') armed = true;
        if (message.status === 'error' || message.status === 'recovery-needed') {
            armed = false;
            if (format) format.close().catch(() => {});
        }
    }
    send(message);
}
function formatError(code) {
    if (closing || !armed) return;
    send({ type: 'status', status: 'error', detail: { code } });
    close();
}
async function acquireFormat(displayHeight) {
    if (!armed || format) return;
    try {
        format = require('./aa-format').createFormat({ displayHeight, onError: formatError });
        await format.acquire(session);
        if (closing || !armed) return;
        const profile = await format.geometryProfile(session);
        if (armed) send({ type: 'format-profile', profile });
    } catch (error) { formatError(error.code || error.message || 'format-owner'); }
}
function parentAlive() {
    if (now() - parentLease <= 1500) return true;
    send({ type: 'status', status: 'error', detail: { code: 'worker-parent-timeout' } });
    close();
    return false;
}
const watch = setInterval(parentAlive, 250);
process.on('message', message => {
    if (closing || !message) return;
    if (!parentAlive()) return;
    if (message.type === 'lease') {
        parentLease = now();
        if (armed && format && message.fuel) format.reportFuel(message.fuel);
    } else if (message.type === 'stop') close(message.preserveFrame === true);
    else if ((message.type === 'arm' || message.type === 'start') && !player) {
        parentLease = now(); session = message.session;
        player = createPlayer(Object.assign({}, message.options, { supervised: true }), playback);
        if (message.type === 'start') player.start(session);
        else player.arm(session);
    } else if (message.type === 'acquire-format') {
        acquireFormat(message.displayHeight);
    } else if (message.type === 'configure' && player) {
        try {
            if (!player.configure(message.profile)) throw new Error('playback-configured');
        } catch (error) {
            send({ type: 'status', status: 'error', detail: { code: error.message } }); close();
        }
    }
});
process.once('disconnect', close);
process.once('SIGTERM', close);
process.once('SIGINT', close);
process.once('uncaughtException', () => { send({ type: 'status', status: 'error', detail: { code: 'worker' } }); close(); });
