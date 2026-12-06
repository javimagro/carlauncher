'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { listInFrame, createListDetector } = require('../../native/javi-carlab/aa-lists');
const { createDriveHub, cards } = require('../../native/javi-carlab/drivehub-state');

const geometry = { width: 1168, height: 580 };
function screen() { return Buffer.alloc(geometry.width * geometry.height, 235); }
function pixel(frame, x, y) { frame[y * geometry.width + x] = 48; }
function arrow(frame, x, y) {
    for (let i = 0; i < 24; i++) pixel(frame, x - 12 + i, y);
    for (let i = 0; i <= 12; i++) {
        pixel(frame, x - 12 + i, y - i);
        pixel(frame, x - 12 + i, y + i);
    }
}
function divider(frame, left, right, y) { frame.fill(210, y * geometry.width + left, y * geometry.width + right); }
function searchResults() {
    const frame = screen();
    arrow(frame, 54, 58);
    for (const y of [190, 282, 374, 466]) divider(frame, 225, 1136, y);
    return frame;
}

test('recognizes the measured Maps list structure but rejects the keyboard, map and unknown profiles', () => {
    const keyboard = screen();
    arrow(keyboard, 54, 58);
    divider(keyboard, 225, 1136, 190);
    const sideList = screen();
    arrow(sideList, 123, 54);
    for (let i = -10; i <= 10; i++) {
        pixel(sideList, 491 + i, 54 + i); pixel(sideList, 491 + i, 54 - i);
    }
    divider(sideList, 98, 507, 90); divider(sideList, 98, 507, 175);
    assert.equal(listInFrame(searchResults(), geometry), true);
    assert.equal(listInFrame(sideList, geometry), true);
    assert.equal(listInFrame(keyboard, geometry), false);
    assert.equal(listInFrame(screen(), geometry), false);
    assert.equal(listInFrame(sideList, { ...geometry, width: 1296 }), false);
});

test('samples the list and the keyboard at both panel sizes', () => {
    for (const [width, height] of [[1038, 512], [1038, 564], [1152, 568], [1072, 528], [1026, 558], [1022, 504], [920, 500], [966, 476], [912, 496], [948, 468], [840, 456], [938, 462], [984, 534]]) {
        const picture = rows => {
            const image = Buffer.alloc(width * height, 235);
            const xAt = x => Math.floor((x + 0.5) * width / geometry.width);
            const yAt = y => Math.floor((y + 0.5) * height / geometry.height);
            for (let i = 0; i <= 12; i++) {
                image[yAt(58) * width + xAt(42 + i)] = 48;
                image[yAt(58) * width + xAt(54 + i)] = 48;
                image[yAt(58 - i) * width + xAt(42 + i)] = 48;
                image[yAt(58 + i) * width + xAt(42 + i)] = 48;
            }
            for (const y of rows) image.fill(210, yAt(y) * width + xAt(225), yAt(y) * width + xAt(1136));
            return image;
        };
        assert.equal(listInFrame(picture([190, 282, 374, 466]), { width, height }), true);
        assert.equal(listInFrame(picture([190]), { width, height }), false);
    }
});

test('list focus confirms a second frame and is withdrawn on change or reset', () => {
    const states = [], detector = createListDetector(open => states.push(open));
    const list = searchResults(), map = screen();
    const frame = bytes => detector.frame(bytes, geometry);
    frame(list); frame(map); frame(list);
    assert.deepEqual(states, []);
    frame(list); frame(list); frame(map); frame(map);
    assert.deepEqual(states, [true, false]);
    frame(list); frame(list);
    detector.reset(); detector.reset();
    assert.deepEqual(states, [true, false, true, false]);
});

test('a static dark list gets the knob while a superseded candidate cannot take it', () => {
    const states = [];
    let confirm;
    const detector = createListDetector(open => states.push(open),
        callback => { confirm = callback; return 1; }, () => { confirm = undefined; });
    const dark = searchResults().map(value => 255 - value);
    assert.equal(listInFrame(dark, geometry), true);
    detector.frame(dark, geometry);
    detector.frame(screen(), geometry);
    assert.equal(confirm, undefined);
    detector.frame(dark, geometry);
    confirm();
    assert.deepEqual(states, [true]);
    detector.reset();
    assert.deepEqual(states, [true, false]);
});

test('DriveHub consumes the deflections and resumes detents without replaying the AA central press', () => {
    const movements = [], presses = [];
    const tdt = { rotate: delta => movements.push(delta), press: long => presses.push(long), tilt: delta => movements.push(delta) };
    const hub = createDriveHub(() => {}, Date.now, tdt);
    hub.selectCard(cards.findIndex(card => card.id === 'tdtworld'));
    const front = (knob, press, tilt, aa) => hub.controller({ knob, press, tilt }, aa);
    front(50, 0, 0, false);
    front(55, 1, 0, true);
    front(55, 2, 1, true);
    front(55, 2, 0, false);
    front(55, 0, 0, false);
    assert.deepEqual(movements, [-1]);
    assert.deepEqual(presses, []);
    front(56, 1, 0, false);
    front(56, 0, 0, false);
    assert.deepEqual(movements, [-1, 1]);
    assert.deepEqual(presses, [false]);
});
