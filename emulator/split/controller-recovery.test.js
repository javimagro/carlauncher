'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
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
