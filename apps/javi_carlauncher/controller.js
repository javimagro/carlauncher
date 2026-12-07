'use strict';

const net = require('net');
const endpoint = '/run/javi-carlab/controller.sock';
const input = 'de.bmw.infotainment.controlelements.FrontCCU';
const rotarySubscribed = Buffer.from([0xff, 0xff, 0xfe, 4]);
const steering = 'de.bmw.infotainment.controlelements.SteeringWheelPushButton';
const directions = {
    NORD_KURZ_GEDRUECKT: 1, NORD_LANG_GEDRUECKT: 2,
    OST_KURZ_GEDRUECKT: 4, OST_LANG_GEDRUECKT: 5,
    SUED_KURZ_GEDRUECKT: 7, SUED_LANG_GEDRUECKT: 8,
    WEST_KURZ_GEDRUECKT: 10, WEST_LANG_GEDRUECKT: 11
};
const directionCodes = new Set(Object.values(directions));

function sample(value) {
    if (!value) return null;
    const knob = value.frontRotaryEncoderOperation;
    if (!Number.isInteger(knob) || knob < 0 || knob >= 0xffff) return null;
    const button = value.frontRotaryEncoderPushButton;
    const direction = value.frontRotaryEncoderDeflection;
    const press = [2, 'DREHGEBER_LANG_GEDRUECKT'].includes(button) ? 2
        : [1, 'DREHGEBER_KURZ_GEDRUECKT'].includes(button) ? 1 : 0;
    const tilt = directionCodes.has(direction) ? direction : directions[direction] || 0;
    const frame = Buffer.from([0, 0, press, tilt]);
    frame.writeUInt16BE(knob, 0);
    return frame;
}

function steeringInput(write) {
    let previous;
    return (value, initial) => {
        const button = value && value.operationPushButtonAudioAutomaticTuningSteeringWheel;
        let direction;
        if ([1, 'SUCHLAUF_ABWAERTS_MENUE_SKIP_LINKS'].includes(button)) direction = -1;
        else if ([2, 'SUCHLAUF_AUFWAERTS_MENUE_SKIP_RECHTS'].includes(button)) direction = 1;
        else if ([0, 'KEINE_AKTION'].includes(button)) direction = 0;
        else return;
        if (!initial && previous !== undefined && direction && direction !== previous) {
            write(Buffer.from([0xff, 0xff, 0xfe, direction < 0 ? 1 : 2]));
        }
        previous = direction;
    };
}

function backInput(write) {
    let down;
    return (value, initial) => {
        // Hmi8 maps the seventh FrontCCU field to KEY_BACK.
        const button = value && value.frontOperationButton7;
        const pressed = [1, 2, 'TASTE_KURZ_GEDRUECKT', 'TASTE_LANG_GEDRUECKT'].includes(button);
        if (!pressed && ![0, 4, 'KEINE_BETAETIGUNG', 'TASTE_BERUEHRT__S__ANGENAEHERT__VORHALT'].includes(button)) return;
        if (!initial && pressed && down !== true) write(Buffer.from([0xff, 0xff, 0xfe, 3]));
        down = pressed;
    };
}

function observe(builders) {
    let socket;
    let visible = false;
    let retry;
    let latest;
    let stopped = false;
    let wheel, wheelClosing = Promise.resolve();

    function send(frame) {
        if (visible && socket && !socket.connecting && !socket.destroyed && !socket.bufferSize) socket.write(frame);
    }

    function connect() {
        if (stopped || !visible || socket) return;
        const peer = net.createConnection(endpoint);
        socket = peer;
        peer.on('error', () => {});
        peer.on('connect', () => {
            if (front && front.rotarySubscribed && !front.cancelled) peer.write(rotarySubscribed);
            if (latest) peer.write(latest);
        });
        peer.on('close', () => {
            if (peer !== socket) return;
            socket = undefined;
            if (visible && !stopped) retry = setTimeout(connect, 1000);
        });
    }

    function receive(value) {
        const frame = sample(value);
        if (!frame || stopped) return false;
        latest = frame;
        send(frame);
        return true;
    }

    let front, frontRetry, closing;
    let frontDelay = 1000;

    function disposeProxy(proxy) {
        return Promise.resolve().then(() => {
            if (typeof proxy.shutdown === 'function') return proxy.shutdown();
            if (typeof proxy.dispose === 'function') return proxy.dispose();
        }).catch(() => {});
    }

    function releaseFront(job) {
        if (job.closing) return job.closing;
        clearTimeout(job.deadline);
        clearTimeout(job.readTimer);
        clearTimeout(job.backTimer);
        job.cancelled = true;
        if (!job.proxy) return Promise.resolve();
        const proxy = job.proxy;
        job.proxy = undefined;
        job.closing = Promise.all(job.subscriptions.splice(0).map(([attribute, token]) =>
            Promise.resolve().then(() => attribute.unsubscribe(token)).catch(() => {})))
            .then(() => disposeProxy(proxy));
        return job.closing;
    }

    async function watch(job, name, report, readTimedOut) {
        const attribute = job.proxy[name];
        let sampled = false, reading = false, accepting = true;
        function publish(value, initial) {
            if (!accepting || job.cancelled || report(value, initial) === false) return;
            sampled = true;
            if (readTimedOut) clearTimeout(job.readTimer);
        }
        function read() {
            if (job.cancelled || sampled || (readTimedOut && !visible)) return;
            // A getter that never replies retires this proxy. Keep at most
            // one request in flight, including across a hide and reopen.
            if (readTimedOut) job.readTimer = setTimeout(readTimedOut, 2500);
            if (reading) return;
            reading = true;
            Promise.resolve().then(() => {
                if (!job.cancelled && !sampled) return attribute.getValue();
            }).then(value => {
                if (!sampled) publish(value, true);
            }).catch(() => {}).then(() => {
                reading = false;
                if (readTimedOut) {
                    clearTimeout(job.readTimer);
                    if (!job.cancelled && !sampled && visible) job.readTimer = setTimeout(read, 500);
                }
            });
        }
        let token;
        try { token = await attribute.subscribe(value => publish(value, false)); }
        catch (error) { accepting = false; throw error; }
        if (job.cancelled) {
            await attribute.unsubscribe(token);
            return;
        }
        job.subscriptions.push([attribute, token]);
        if (readTimedOut) {
            job.readRotary = read;
            job.rotarySubscribed = true;
            send(rotarySubscribed);
        }
        read();
    }

    function watchBack(job) {
        let delay = 1000;
        const report = backInput(send);
        function attempt() {
            job.retryBack = undefined;
            if (job.cancelled) return;
            watch(job, 'statusPushButtonsState', report).catch(() => {
                if (job.cancelled) return;
                if (delay === 1000) console.warn('BMWLauncher: Back FrontCCU no disponible');
                const wait = delay;
                delay = Math.min(delay * 2, 10000);
                job.retryBack = () => { job.backTimer = setTimeout(attempt, wait); };
                if (visible) job.retryBack();
            });
        }
        attempt();
    }

    function connectFront() {
        if (stopped || front) return;
        const job = { subscriptions: [], cancelled: false };
        front = job;

        function failed() {
            if (front !== job || job.cancelled) return;
            console.warn('BMWLauncher: FrontCCU no disponible');
            latest = undefined;
            // The motor must release the exclusive lease as soon as the
            // subscribed proxy is lost. Reconnect after a new subscription.
            clearTimeout(retry);
            if (socket) { const peer = socket; socket = undefined; peer.destroy(); }
            releaseFront(job).then(() => {
                front = undefined;
                if (stopped) return;
                frontRetry = setTimeout(connectFront, frontDelay);
                frontDelay = Math.min(frontDelay * 2, 10000);
            });
        }

        job.deadline = setTimeout(failed, 8000);
        Promise.resolve().then(async () => {
            const proxy = await builders.buildTypedProxy(input, '1');
            if (job.cancelled) return disposeProxy(proxy);
            job.proxy = proxy;
            await proxy.init();
            if (job.cancelled) return;
            await proxy.waitUntilAvailable();
            if (job.cancelled) return;
            // Back shares the proxy but can recover without interrupting rotary input.
            const rotary = watch(job, 'statusRotaryEncoderState', receive, failed);
            watchBack(job);
            await rotary;
            clearTimeout(job.deadline);
            if (!job.cancelled) { frontDelay = 1000; connect(); }
        }).catch(failed);
    }
    connectFront();

    async function connectWheel(job) {
        if (job !== wheel) return;
        job.proxy = await builders.buildAndInitTypedProxy(steering, '1', { timeoutMs: 8000 });
        if (job !== wheel) return;
        job.attribute = job.proxy.statusSearchSwitch1;
        const readSkip = steeringInput(send);
        let notified = false;
        job.subscription = await job.attribute.subscribe((value) => {
            notified = true;
            if (job === wheel) readSkip(value);
        });
        if (job === wheel && !notified) {
            Promise.resolve().then(() => job.attribute.getValue()).then((value) => {
                if (job === wheel && !notified) readSkip(value, true);
            }).catch(() => {});
        }
    }

    function showWheel(on) {
        if (on === Boolean(wheel)) return;
        if (on) {
            const job = {};
            wheel = job;
            job.done = wheelClosing.then(() => connectWheel(job)).catch(() => {
                if (job === wheel) console.warn('BMWLauncher: anterior/siguiente del volante no disponible');
            });
            return;
        }
        const job = wheel;
        wheel = undefined;
        wheelClosing = job.done.then(async () => {
            if (job.subscription !== undefined) {
                await Promise.resolve().then(() => job.attribute.unsubscribe(job.subscription)).catch(() => {});
            }
            if (!job.proxy) return;
            if (typeof job.proxy.shutdown === 'function') await job.proxy.shutdown();
            else if (typeof job.proxy.dispose === 'function') await job.proxy.dispose();
        }).catch(() => {});
    }

    return {
        show(on) {
            const entering = on && !visible;
            visible = on;
            showWheel(on && !stopped);
            clearTimeout(retry);
            if (on) {
                connect();
                if (entering && front) {
                    if (front.readRotary) front.readRotary();
                    if (front.retryBack) front.retryBack();
                }
            } else {
                if (front) {
                    clearTimeout(front.readTimer);
                    clearTimeout(front.backTimer);
                }
                if (socket) { socket.destroy(); socket = undefined; }
            }
        },
        close() {
            if (closing) return closing;
            stopped = true;
            this.show(false);
            clearTimeout(frontRetry);
            closing = Promise.all([front && releaseFront(front), wheelClosing]);
            return closing;
        }
    };
}

module.exports = { observe, sample, steeringInput, backInput };
