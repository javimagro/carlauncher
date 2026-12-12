import { createGfx } from '/gfx/mgu-gfx.js';

const stage = document.getElementById('stage');
const status = document.getElementById('status');
const home = document.documentElement.hasAttribute('data-drivehub');
const layers = new Map();
let sending = Promise.resolve();
let pointer;
let pressed = false;
let hold;

const reopen = document.getElementById('reopen');
if (home) {
    reopen.addEventListener('click', async () => {
        const response = await fetch('/open', { method: 'POST' });
        if (!response.ok) status.textContent = 'El simulador no está preparado';
        else stage.focus();
    });
    fetch('/open', { method: 'POST' }).catch(() => {});
}

function send(input) {
    sending = sending.then(async () => {
        const response = await fetch('/input', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input)
        });
        if (!response.ok) throw new Error('Entrada rechazada');
    }).catch((error) => { status.textContent = error.message; });
}

function touch(event, phase) {
    const r = stage.getBoundingClientRect();
    const { width, height } = layers.get('launcher').canvas;
    send({ phase, x: (event.clientX - r.left) * width / r.width, y: (event.clientY - r.top) * height / r.height });
}

try {
    for (const name of ['panel', 'launcher']) {
        const canvas = document.getElementById(name);
        layers.set(name, { canvas, gfx: await createGfx(canvas) });
    }
    const source = new EventSource('/frames');
    source.onmessage = ({ data }) => {
        const { layer, reset, data: encoded } = JSON.parse(data);
        const { canvas, gfx } = layers.get(layer);
        if (reset) gfx.reset();
        const bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
        if (gfx.feed(bytes) < 0) {
            status.textContent = gfx.stats().error;
            return;
        }
        const info = gfx.stats();
        canvas.dataset.visible = String(info.visible);
        canvas.dataset.frames = info.frames;
        if (home && layer === 'launcher') {
            reopen.hidden = !!info.visible;
            if (!info.visible) status.textContent = 'BMWLauncher cerrado';
        }
        if (layers.get('launcher').canvas.dataset.visible === 'true') {
            const panel = layers.get('panel').gfx.stats();
            status.textContent = home ? 'Simulador conectado'
                : panel.visible ? `Dos procesos visibles · Radio en ${panel.place.w} × ${panel.place.h}` : 'CarLauncher visible · Radio cerrada';
        }
    };
    source.onerror = () => { status.textContent = 'Reconectando con el simulador local…'; };
} catch (error) {
    status.textContent = error.message;
    throw error;
}

stage.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || pointer !== undefined) return;
    stage.focus({ preventScroll: true });
    stage.setPointerCapture(event.pointerId);
    pointer = event.pointerId;
    touch(event, 1);
});
stage.addEventListener('pointermove', (event) => {
    if (home && pointer === event.pointerId) touch(event, 2);
});
for (const [name, phase] of [['pointerup', 3], ['pointercancel', 0], ['lostpointercapture', 0]]) {
    stage.addEventListener(name, (event) => {
        if (pointer !== event.pointerId) return;
        pointer = undefined;
        touch(event, phase);
    });
}
stage.addEventListener('wheel', (event) => {
    if (!event.deltaY) return;
    event.preventDefault();
    send({ turn: Math.sign(event.deltaY), press: pressed });
}, { passive: false });
stage.addEventListener('keydown', (event) => {
    const tilts = { ArrowUp: 1, ArrowRight: 4, ArrowDown: 7, ArrowLeft: 10 };
    if (home && (event.key === 'Escape' || event.key === 'Backspace')) {
        event.preventDefault();
        if (!event.repeat) send({ back: true });
    } else if (event.key === 'Enter') {
        event.preventDefault();
        if (pressed) return;
        pressed = true;
        send({ turn: 0, press: pressed });
        if (home) hold = setTimeout(() => {
            pressed = 2;
            send({ turn: 0, press: pressed });
        }, 650);
    } else if (home && Object.hasOwn(tilts, event.key)) {
        event.preventDefault();
        if (event.repeat) return;
        send({ turn: 0, press: pressed, tilt: tilts[event.key] });
        send({ turn: 0, press: pressed, tilt: 0 });
    } else if (Object.hasOwn(tilts, event.key)) {
        event.preventDefault();
        send({ turn: event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? -1 : 1, press: pressed });
    }
});
function release() {
    if (!pressed) return;
    clearTimeout(hold);
    pressed = false;
    send({ turn: 0, press: false });
}
stage.addEventListener('keyup', (event) => { if (event.key === 'Enter') release(); });
stage.addEventListener('blur', release);
