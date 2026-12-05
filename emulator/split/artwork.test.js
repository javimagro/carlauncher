'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter, once } = require('node:events');
const { PassThrough } = require('node:stream');
const { gzipSync } = require('node:zlib');
const { loadArtwork } = require('../../native/javi-carlab/drivehub-data');
const { imageById } = require('../../native/javi-carlab/vendor/kit_record');
const { createCockpit } = require('../../native/javi-carlab/cockpit');
const { bands, telemetry } = require('../../native/javi-carlab/cockpit-view');

function intercept(t, name) {
    const reads = [], original = fs.createReadStream;
    t.mock.method(fs, 'createReadStream', function(file, options) {
        if (path.basename(file) !== name) return original.call(this, file, options);
        const input = new PassThrough();
        input.pipe = function(inflate) {
            reads.push({ input, inflate });
            return PassThrough.prototype.pipe.call(this, inflate);
        };
        return input;
    });
    return reads;
}

function packed(index, pixels) {
    const header = Buffer.from(JSON.stringify(index)), size = Buffer.alloc(4);
    size.writeUInt32LE(header.length);
    return gzipSync(Buffer.concat([size, header, pixels]));
}

test('optional artwork opens off the first frame and rejects incomplete headers and stale completions', async t => {
    const reads = intercept(t, 'test.rgba.gz');
    let ready = 0;
    const access = () => loadArtwork('test.rgba.gz', () => { ready++; });
    const initial = imageById.size;
    const art = access();
    assert.equal(reads.length, 0);
    assert.equal(art('icon'), null);
    const good = packed({ icon: [1, 1, 0] }, Buffer.from([12, 34, 56, 255]));
    const completed = once(reads[0].inflate, 'end');
    reads[0].input.end(good);
    await completed;
    assert.equal(ready, 1);
    assert.equal(imageById.size, initial, 'images are registered only on use');
    assert.deepEqual([...art('icon').data], [12, 34, 56, 255]);
    assert.equal(art('icon'), art('icon'));
    art.close();
    assert.equal(imageById.size, initial);
    assert.equal(art('icon'), null);

    const cancelled = access(); cancelled('icon');
    const closing = once(reads[1].input, 'close');
    reads[1].input.write(good.subarray(0, 4)); cancelled.close();
    await closing;
    assert(reads[1].inflate.destroyed);
    const invalid = access(); invalid('icon');
    const rejected = once(reads[2].inflate, 'close');
    reads[2].input.end(packed({ icon: [4096, 2, 0] }, Buffer.alloc(1)));
    await rejected;
    assert.equal(invalid('icon'), null);
    const truncated = access(); truncated('icon');
    const short = once(reads[3].inflate, 'end');
    reads[3].input.end(packed({ icon: [2, 2, 0] }, Buffer.alloc(4)));
    await short;
    assert.equal(truncated('icon'), null);
    const missing = access(); missing('icon');
    const absent = once(reads[4].inflate, 'close');
    reads[4].input.destroy(Object.assign(new Error('missing'), { code: 'ENOENT' }));
    await absent;
    assert.equal(missing('icon'), null);
    [cancelled, invalid, truncated, missing].forEach(item => item.close());
    assert.equal(ready, 1);
    assert.equal(imageById.size, initial);
});

test('a real central session draws the battery reading before the optional icon arrives and then repaints it', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: 10000 });
    const createSession = require('../../native/javi-carlab/drivehub-session');
    const reads = intercept(t, 'drivehub-art.rgba.gz');
    const frames = [], gpu = new EventEmitter();
    const pixel = Buffer.from([48, 204, 63, 255]);
    Object.assign(gpu, { place() {}, claim() {}, show() {}, close() {}, frame(cv) {
        frames.push(Array.from(cv.images || []).some(id => imageById.get(id).data.equals(pixel)));
    } });
    const session = createSession(gpu, { useOap: true, area: () => ({ scale: 1 }), fixture: { news: [] } });
    t.after(() => session.close());
    session.telemetry([{ signal: 'statusChargeOfBatteryHybrid', status: 'sample', sampledAt: 10000,
        freshForMs: 4000, fields: { displayChargingConditionHighVoltageStorage: 100 } }]);
    gpu.emit('ready', {}, { touch: true }); session.show(true); gpu.emit('state', { onScreen: true });
    t.mock.timers.tick(40);
    assert(frames.length && frames.every(hasIcon => !hasIcon));
    const complete = once(reads[0].inflate, 'end');
    reads[0].input.end(packed({ 'battery-mid': [1, 1, 0] }, pixel)); await complete;
    t.mock.timers.tick(40);
    assert.equal(frames.at(-1), true);
});

test('the parked cockpit defers its new weather icon and repaints only that band when shown', async t => {
    const reads = intercept(t, 'cockpit-weather.rgba.gz');
    let client;
    const updates = [];
    class Renderer extends EventEmitter {
        connect() {
            client = this; this.ready = true; this.backend = 'id8'; this.targets = 'widget:2240x896'; this.emit('ready');
        }
        image() { return 1; }
        pixels(layer, rects, bytes) { updates.push({ rects, bytes: Buffer.from(bytes) }); }
        close() {}
    }
    const widget = createCockpit(Renderer);
    t.after(() => widget.close());
    const readings = { trip: {} }, weather = { cockpitIcon: 'clear_day', temp: 21, name: '', probability: 0 };
    widget.update(readings, 1000, weather);
    assert.equal(updates.length, 1);
    client.emit('target', 'widget', 'parked');
    const completed = once(reads[0].inflate, 'end');
    reads[0].input.end(packed({ clear_day: [1, 1, 0] }, Buffer.from([210, 185, 22, 255])));
    await completed;
    widget.update(readings, 2000, weather);
    assert.equal(updates.length, 1);
    client.emit('layer', 1, 'shown');
    widget.update(readings, 3000, weather);
    widget.update(readings, 4000, weather);
    assert.equal(updates.length, 2);
    const [y, h] = bands[0], w = telemetry.w;
    assert.deepEqual(updates[1].rects, [{ x: 0, y, w, h }]);
    assert(!updates[1].bytes.equals(updates[0].bytes.subarray(y * w * 4, (y + h) * w * 4)));
});
