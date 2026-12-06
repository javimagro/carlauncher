'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createPhotoLoader } = require('../../native/javi-carlab/photo-loader');
const flush = () => new Promise(setImmediate);

test('leaving an image cancels its download and yields the queue to the next visible card', async t => {
    const loader = createPhotoLoader();
    t.after(() => loader.close());
    let visible = true, started = 0, cancelled = 0;
    const first = loader.load('https://example.test/article.jpg', (url, limit, timeout, owner) => {
        started++;
        return new Promise((resolve, reject) => {
            if (owner) owner.once('cancel', () => { cancelled++; reject(new Error('IMAGE_CANCELLED')); });
        });
    }, 48, 48, false, () => visible);
    first.catch(() => {});
    await flush();
    assert.equal(started, 1);
    visible = false;
    const next = loader.load('https://example.test/channel.jpg', () => Promise.reject(new Error('NEXT_DOWNLOAD')), 48, 48);
    next.catch(() => {});
    assert.equal(cancelled, 1);
    await assert.rejects(first, /IMAGE_CANCELLED/);
    await assert.rejects(next, /NEXT_DOWNLOAD/);
});

test('a cancelled decoder releases its slot only after its process closes', async t => {
    const child = require('node:child_process'), { EventEmitter } = require('node:events');
    const children = [];
    t.mock.method(child, 'spawn', () => {
        const worker = new EventEmitter();
        worker.stdin = Object.assign(new EventEmitter(), { end() {} });
        worker.stdout = new EventEmitter();
        worker.kill = () => { worker.terminated = true; };
        children.push(worker);
        return worker;
    });
    const loader = createPhotoLoader();
    t.after(() => loader.close());
    let visible = true;
    const get = async () => Buffer.from('synthetic image');
    const first = loader.load('https://example.test/first', get, 1, 1, true, () => visible);
    first.catch(() => {});
    await flush();
    assert.equal(children.length, 1);
    visible = false;
    const next = loader.load('https://example.test/next', get, 1, 1);
    next.catch(() => {});
    await flush();
    assert(children[0].terminated); assert.equal(children.length, 1);
    children[0].emit('close', null);
    await assert.rejects(first, /IMAGE_CANCELLED/);
    await flush();
    assert.equal(children.length, 2);
    children[1].stdout.emit('data', Buffer.from([8, 9, 10, 255]));
    children[1].emit('close', 0);
    const image = await next;
    assert.equal(image.w, 1);
    require('../../native/javi-carlab/vendor/kit_record').dropImage(image);
});
