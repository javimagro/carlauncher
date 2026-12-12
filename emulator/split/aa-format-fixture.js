'use strict';
const assert = require('assert').strict, EventEmitter = require('events');
const { createFormat } = require('../../native/javi-carlab/aa-format');
const turn = () => new Promise(resolve => setImmediate(resolve));
function fakeClock() {
    let time = 0, next = 0;
    const tasks = new Map();
    const schedule = (fn, ms, period) => { const id = ++next; tasks.set(id, { fn, at: time + ms, period }); return id; };
    return {
        now: () => time, set: value => { time = value; },
        setTimeout: (fn, ms) => schedule(fn, ms, 0), clearTimeout: id => tasks.delete(id),
        setInterval: (fn, ms) => schedule(fn, ms, ms), clearInterval: id => tasks.delete(id),
        async advance(ms) {
            const end = time + ms;
            for (let n = 0; n < 2000; n++) {
                let chosen;
                tasks.forEach((value, id) => { if (value.at <= end && (!chosen || value.at < chosen.value.at)) chosen = { id, value }; });
                if (!chosen) { time = end; await turn(); return; }
                time = Math.max(time, chosen.value.at);
                if (chosen.value.period) chosen.value.at = time + chosen.value.period; else tasks.delete(chosen.id);
                chosen.value.fn(); await turn();
            }
            throw Error('timer loop');
        },
        pending: () => tasks.size
    };
}
function proc(pid, starttime) {
    const fields = ['S'].concat(Array(18).fill('0'), [String(starttime)], Array(25).fill('0'));
    return pid + ' (aapd) ' + fields.join(' ');
}
function fixture(options) {
    options = options || {};
    const clock = options.clock || fakeClock(), commands = [], errors = [], sockets = [], pathStats = [];
    const state = { phase: options.phase || 'ready', epoch: options.epoch === undefined ? 7 : options.epoch,
        writes: options.writes === undefined ? 1 : options.writes, baseline: options.phase === 'off' ? 0 : 1,
        insets: options.insets || [248, 248, 0, 0], dirty: 0, uncertain: 0, starttime: '100',
        generation: options.generation === undefined ? 1 : options.generation, updateSeq: options.updateSeq || 0, setStartedNs: '0' };
    let client, connected = 0, gets = 0;
    const stat = (file) => {
        const isSocket = /\/control$/.test(file);
        return { uid: file === '/tmp' ? 0 : options.uid === undefined ? 13006 : options.uid, gid: file === '/tmp' ? 0 : 13006,
            mode: file === '/tmp' ? 0o41777 : isSocket ? 0o140600 : 0o40700, dev: 1,
            ino: file === '/tmp' ? 1 : isSocket ? 30 : /\/77-100$/.test(file) ? 20 : 10,
            isSocket: () => isSocket, isDirectory: () => !isSocket };
    };
    const fs = {
        readFile(file, encoding, done) { Promise.resolve().then(() => done(null, proc(77, state.starttime))); },
        lstat(file, done) { pathStats.push(file); Promise.resolve().then(() => done(null, stat(file))); }
    };
    const status = result => ({ v: options.version === undefined ? 3 : options.version,
        marker: options.marker || 'javi-aa-format/1.0.10', rearm: 1, leaseMs: 1000, ackMs: 2000,
        generation: state.generation, updateSeq: state.updateSeq, setStartedNs: state.setStartedNs,
        starttime: options.statusStarttime || '100', result, pid: 77, epoch: state.epoch, phase: state.phase, writes: state.writes,
        baseline: state.baseline, insets: state.insets.slice(), dirty: state.dirty, uncertain: state.uncertain,
        updates: 0, ignored: 0, faults: 0, config: 0, source: 'selected-insets', sourceFlags: 2015, uiFlags: 9, themePresent: 1, theme: 0 });
    function send(result) {
        const socket = sockets[0];
        if (socket && !socket.destroyed) socket.emit('data', Buffer.from(JSON.stringify(status(result)) + '\n'));
    }
    function record(command) {
        commands.push(command);
        if (options.trace) options.trace(command);
    }
    function connect(file) {
        assert.strictEqual(file, '/tmp/bmwlauncher-aa-margins-13006/77-100/control'); connected++;
        const socket = new EventEmitter(); socket.destroyed = false; sockets.push(socket);
        socket.write = (line, callback) => {
            record(line.trim());
            if (!options.hangWrite) Promise.resolve().then(() => callback());
            if (options.silent) return true;
            Promise.resolve().then(() => {
                if (socket.destroyed) return;
                const fields = line.trim().split(' '), kind = fields[0];
                if (kind === 'GET') {
                    gets++;
                    if (options.delayedInitialGets && gets <= 2) {
                        const saved = JSON.stringify(status('ok')) + '\n';
                        clock.setTimeout(() => { if (!socket.destroyed) socket.emit('data', Buffer.from(saved)); }, gets === 1 ? 300 : 250);
                    } else send('ok');
                }
                else if (kind === 'SET') {
                    assert.strictEqual(line, 'SET ' + state.epoch + ' ' + (options.displayHeight === 520 ? 'normal' : 'alto') + '\n');
                    state.phase = 'applying'; state.dirty = 1;
                    state.setStartedNs = options.setStartedNs || '12345678901234567'; send('accepted');
                    if (!options.noActive) clock.setTimeout(() => { if (state.phase === 'applying') {
                        state.phase = 'active'; state.updateSeq++; send('state');
                    } }, 20);
                } else if (kind === 'REARM') {
                    assert.equal(fields.length, 4);
                    if (options.rearmSequenceRace) state.updateSeq++;
                    if (options.rearmRejected || fields[1] !== String(state.epoch) || fields[2] !== String(state.generation) ||
                        fields[3] !== String(state.updateSeq)) { send('rejected'); return; }
                    assert.equal(state.phase, 'done'); assert.equal(state.dirty, 0); assert.equal(state.uncertain, 0);
                    state.phase = 'ready'; state.generation++; state.setStartedNs = '0'; send('accepted');
                } else if (kind === 'FUEL') send(options.rejectFuel ? 'rejected' : 'accepted');
                else if (kind === 'LEASE') send('accepted');
                else if (kind === 'RESTORE') {
                    assert.strictEqual(line, 'RESTORE ' + state.epoch + '\n');
                    state.phase = 'restoring'; send('accepted');
                    if (!options.noRestore) clock.setTimeout(() => { state.phase = 'done'; state.dirty = 0; state.updateSeq++; send('state'); }, 100);
                } else throw Error('unexpected command');
            });
            return !options.hangWrite;
        };
        socket.end = text => { record(text.trim()); socket.destroy(); };
        socket.destroy = () => { if (!socket.destroyed) { socket.destroyed = true; Promise.resolve().then(() => socket.emit('close')); } };
        Promise.resolve().then(() => { if (!socket.destroyed) { socket.emit('connect'); send('hello'); } });
        return socket;
    }
    client = createFormat(Object.assign({ fs, connect, getuid: () => 0,
        displayHeight: options.displayHeight === undefined ? 572 : options.displayHeight, onError(code) { errors.push(code); if (options.onError) options.onError(code); } }, clock));
    const acquiring = () => { const pending = client.acquire({ pid: 77, starttime: '100' }); pending.catch(() => {}); return pending; };
    async function active() { const pending = acquiring(); await turn(); await clock.advance(options.phase === 'done' ? 270 : 20); return pending; }
    return { client, clock, state, commands, errors, sockets, send, acquiring, active, pathStats, connected: () => connected };
}

module.exports = { fixture, proc };
