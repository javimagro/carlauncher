'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const net = require('node:net');
const { observe } = require('../../apps/javi_carlauncher/controller');
const { consume } = require('../../native/javi-carlab/controller-input');
const flush = () => new Promise(resolve => setImmediate(resolve));

test('FrontCCU retries once and closes the replacement subscriptions exactly once', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let attempts = 0, subscriptions = 0, unsubscribed = 0, shutdown = 0;
    const attribute = {
        subscribe() { return ++subscriptions; },
        getValue() {},
        unsubscribe() { unsubscribed++; }
    };
    const observer = observe({ buildTypedProxy() {
        if (++attempts === 1) throw Error('unavailable');
        return { init() {}, waitUntilAvailable() {}, shutdown() { shutdown++; },
            statusRotaryEncoderState: attribute, statusPushButtonsState: attribute };
    } });
    t.after(() => observer.close());
    await flush();
    t.mock.timers.tick(1000);
    await flush();
    assert.deepEqual([attempts, subscriptions], [2, 2]);
    await observer.close();
    assert.deepEqual([unsubscribed, shutdown], [2, 1]);
    t.mock.timers.tick(10000);
    assert.equal(attempts, 2);
});

test('closing FrontCCU disposes the proxy while its availability wait is still pending', async () => {
    let shutdown = 0;
    const observer = observe({ buildTypedProxy() {
        return { init() {}, waitUntilAvailable() { return new Promise(() => {}); }, shutdown() { shutdown++; } };
    } });
    await flush();
    await observer.close();
    assert.equal(shutdown, 1);
});

for (const back of ['rechaza la suscripción', 'tarda en suscribirse']) {
    test(`FrontCCU conserva la primera lectura y el giro si Atrás ${back}`, async t => {
        t.mock.timers.enable({ apis: ['setTimeout'] });
        const samples = [], released = [];
        const peer = new EventEmitter();
        peer.write = consume(sample => samples.push(sample));
        peer.destroy = () => { peer.destroyed = true; peer.emit('close'); };
        t.mock.method(net, 'createConnection', () => peer);
        let attempts = 0, update, finishBack;
        const observer = observe({ buildTypedProxy() {
            attempts++;
            return { init() {}, waitUntilAvailable() {},
                statusRotaryEncoderState: {
                    subscribe(receive) { update = receive; return 'rotary'; },
                    getValue() { return { frontRotaryEncoderOperation: 10 }; },
                    unsubscribe(token) { released.push(token); }
                },
                statusPushButtonsState: {
                    subscribe() {
                        if (back === 'rechaza la suscripción') return Promise.reject(new Error('unavailable'));
                        return new Promise(resolve => { finishBack = resolve; });
                    },
                    unsubscribe(token) { released.push(token); }
                }
            };
        } });
        t.after(() => observer.close());
        await flush();
        t.mock.timers.tick(10000);
        await flush();
        // The socket may only become usable after OAP ownership is assigned.
        observer.show(true);
        peer.emit('connect');
        await flush();
        update({ frontRotaryEncoderOperation: 11 });
        assert.deepEqual(samples[0], { rotarySubscribed: true });
        assert.deepEqual(samples.filter(sample => Number.isInteger(sample.knob)).map(sample => sample.knob), [10, 11]);
        assert.equal(attempts, 1);
        await observer.close();
        if (finishBack) { finishBack('back'); await flush(); }
        assert.deepEqual(released, finishBack ? ['rotary', 'back'] : ['rotary']);
    });
}

test('FrontCCU retries a rejected Back subscription without replacing the rotary proxy', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const events = [], released = [];
    const peer = new EventEmitter();
    peer.write = consume(value => events.push(value));
    peer.destroy = () => { peer.destroyed = true; peer.emit('close'); };
    t.mock.method(net, 'createConnection', () => peer);
    let attempts = 0, retries = 0, press, rejectedPress, rotate;
    const steering = { subscribe() { return 'wheel'; }, getValue() {}, unsubscribe() {} };
    const observer = observe({
        buildTypedProxy() {
            attempts++;
            return { init() {}, waitUntilAvailable() {},
                statusRotaryEncoderState: {
                    subscribe(notify) { rotate = notify; return 'rotary'; },
                    getValue() { return { frontRotaryEncoderOperation: 10 }; },
                    unsubscribe(token) { released.push(token); }
                },
                statusPushButtonsState: {
                    subscribe(notify) {
                        if (++retries === 1) {
                            rejectedPress = notify;
                            return Promise.reject(new Error('not ready'));
                        }
                        press = notify; return 'back';
                    },
                    getValue() {},
                    unsubscribe(token) { released.push(token); }
                }
            };
        },
        buildAndInitTypedProxy() { return { statusSearchSwitch1: steering }; }
    });
    t.after(() => observer.close());
    observer.show(true);
    peer.emit('connect');
    await flush();
    observer.show(false);
    t.mock.timers.tick(10000);
    await flush();
    assert.equal(retries, 1);
    peer.destroyed = false;
    observer.show(true);
    peer.emit('connect');
    t.mock.timers.tick(1000);
    await flush();
    assert.equal(retries, 2);
    rejectedPress({ frontOperationButton7: 2 });
    assert.deepEqual(events.filter(value => value.back), []);
    press({ frontOperationButton7: 1 });
    press({ frontOperationButton7: 2 });
    rotate({ frontRotaryEncoderOperation: 11 });
    assert.deepEqual(events.filter(value => value.back), [{ back: true }]);
    assert.equal(events.at(-1).knob, 11);
    assert.equal(attempts, 1);
    await observer.close();
    assert.deepEqual(released, ['rotary', 'back']);
});

test('FrontCCU retries the initial rotary read while visible without a physical button event', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const readings = [];
    const peer = new EventEmitter();
    peer.write = consume(value => { if (!value.rotarySubscribed) readings.push(value.knob); });
    peer.destroy = () => { peer.destroyed = true; peer.emit('close'); };
    t.mock.method(net, 'createConnection', () => peer);
    let reads = 0;
    const back = { subscribe() { return 'back'; }, getValue() {}, unsubscribe() {} };
    const observer = observe({
        buildTypedProxy() {
            return { init() {}, waitUntilAvailable() {}, statusPushButtonsState: back,
                statusRotaryEncoderState: {
                    subscribe(notify) { notify({ frontRotaryEncoderOperation: 0xffff }); return 'rotary'; },
                    getValue() {
                        if (++reads === 1) throw new Error('not ready');
                        return { frontRotaryEncoderOperation: reads < 3 ? 0xffff : 10 };
                    },
                    unsubscribe() {}
                }
            };
        },
        buildAndInitTypedProxy() { return { statusSearchSwitch1: back }; }
    });
    t.after(() => observer.close());
    observer.show(true);
    peer.emit('connect');
    await flush();
    assert.deepEqual(readings, []);
    t.mock.timers.tick(500);
    await flush();
    assert.deepEqual(readings, []);
    t.mock.timers.tick(500);
    await flush();
    assert.deepEqual(readings, [10]);
    t.mock.timers.tick(10000);
    await flush();
    assert.equal(reads, 3);
});

test('FrontCCU pauses the startup read timeout while hidden and ignores data from a replaced proxy', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const readings = [];
    t.mock.method(net, 'createConnection', () => {
        const peer = new EventEmitter();
        peer.write = consume(value => { if (!value.rotarySubscribed) readings.push(value.knob); });
        peer.destroy = () => { peer.destroyed = true; peer.emit('close'); };
        return peer;
    });
    let attempts = 0, closed = 0, reads = 0, lateRead, finishShutdown;
    const back = { subscribe() { return 'back'; }, getValue() {}, unsubscribe() {} };
    const observer = observe({
        buildTypedProxy() {
            const generation = ++attempts;
            return { init() {}, waitUntilAvailable() {},
                shutdown() {
                    closed++;
                    if (generation === 1) return new Promise(resolve => { finishShutdown = resolve; });
                },
                statusPushButtonsState: back,
                statusRotaryEncoderState: {
                    subscribe() { return 'rotary'; },
                    getValue() {
                        reads++;
                        if (generation === 1) return new Promise(resolve => { lateRead = resolve; });
                        return { frontRotaryEncoderOperation: 12 };
                    },
                    unsubscribe() {}
                }
            };
        },
        buildAndInitTypedProxy() { return { statusSearchSwitch1: back }; }
    });
    t.after(() => observer.close());
    observer.show(true);
    await flush();
    observer.show(false);
    t.mock.timers.tick(10000);
    await flush();
    assert.deepEqual([attempts, reads, closed], [1, 1, 0]);
    observer.show(true);
    t.mock.timers.tick(2500);
    await flush();
    t.mock.timers.tick(2000);
    await flush();
    assert.deepEqual([attempts, reads, closed], [1, 1, 1]);
    finishShutdown();
    await flush();
    t.mock.timers.tick(1000);
    await flush();
    lateRead({ frontRotaryEncoderOperation: 11 });
    await flush();
    assert.deepEqual([attempts, reads, closed], [2, 2, 1]);
    assert.deepEqual(readings, [12]);
});

test('the input stream accepts the same frames when coalesced or split across reads', () => {
    const encoding = Buffer.alloc(260);
    for (let at = 0; at < encoding.length; at += 4) encoding.writeUInt16BE(at / 4, at);
    const all = [], split = [];
    assert(consume(value => all.push(value))(encoding));
    const read = consume(value => split.push(value));
    for (let at = 0; at < encoding.length; at += 11) assert(read(encoding.subarray(at, at + 11)));
    assert.equal(all.length, 65);
    assert.deepEqual(split, all);
});
