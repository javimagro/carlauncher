'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { listeners } = require('./tdt-browser-audio');

function response() {
    return Object.assign(new EventEmitter(), {
        received: [], writableLength: 0, destroyed: false,
        writeHead(status, headers) { this.status = status; this.headers = headers; return this; },
        flushHeaders() {},
        write(bytes) { this.received.push(bytes); return this.writableLength === 0; },
        destroy() { this.destroyed = true; this.emit('close'); },
        end() { this.emit('close'); }
    });
}

test('TDT preview streams live MP3 only to connected tabs, without replay on reconnect', () => {
    const audio = listeners();
    const first = response(), second = response();
    const bytes = Buffer.from([0xff, 0xfb]);
    audio.connect(first);
    assert.equal(first.status, 200);
    assert.equal(first.headers['Content-Type'], 'audio/mpeg');
    audio.publish({ type: 'input', bytes });
    audio.publish({ type: 'tdt-mp3', bytes: 'not binary' });
    audio.publish({ type: 'tdt-mp3', bytes });
    assert.deepEqual(first.received, [bytes]);
    first.end();
    audio.connect(second);
    assert.deepEqual(second.received, []);
    audio.publish({ type: 'tdt-mp3', bytes });
    assert.deepEqual(first.received, [bytes]);
    assert.deepEqual(second.received, [bytes]);
});

test('TDT preview releases slow listeners and keeps the remaining tabs playing', () => {
    const audio = listeners();
    const tabs = Array.from({ length: 4 }, response);
    tabs.forEach(tab => audio.connect(tab));
    const extra = response();
    audio.connect(extra);
    assert.equal(extra.status, 503);
    const bytes = Buffer.from([1, 2, 3]);
    const slow = tabs[0];
    slow.writableLength = 128;
    audio.publish({ type: 'tdt-mp3', bytes });
    assert.equal(slow.destroyed, false);
    slow.writableLength = 65537;
    audio.publish({ type: 'tdt-mp3', bytes });
    assert.equal(slow.destroyed, true);
    const replacement = response();
    audio.connect(replacement);
    assert.equal(replacement.status, 200);
    audio.publish({ type: 'tdt-mp3', bytes });
    assert.equal(slow.received.length, 2);
    assert.equal(extra.received.length, 0);
    assert.equal(replacement.received.length, 1);
    for (const active of tabs.slice(1)) assert.equal(active.received.length, 3);
});
