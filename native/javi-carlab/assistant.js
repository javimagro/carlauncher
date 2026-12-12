'use strict';

const { createConfig } = require('./assistant-config');
const { connect } = require('./assistant-client');
const { validArguments } = require('./assistant-tools');
const { isolatedAudio } = require('./assistant-audio');
const errors = { AUTH: 'API key rechazada o sin permiso para el modelo. Revísala en Ajustes.', QUOTA: 'El proveedor indica cuota agotada o demasiadas peticiones.',
    CREDIT_BALANCE: 'Saldo de la API agotado. Revisa la facturación del proveedor.',
    MODEL: 'El modelo seleccionado no está disponible para esta clave.',
    PROVIDER_ERROR: 'El proveedor ha rechazado la petición.', RESPONSE_FAILED: 'El proveedor no ha podido generar la respuesta.',
    DNS: 'No se pudo resolver el servidor del asistente. Comprueba el DNS.',
    TLS: 'No se ha podido verificar la conexión segura con el proveedor.',
    UPLINK: 'La conexión de la MGU a internet no está disponible. Revisa mgu-uplink.',
    WORKER: 'No se ha podido iniciar el proceso de conexión del asistente.',
    PROTOCOL: 'El proveedor ha devuelto una respuesta incompatible.',
    NO_CAPTURE: 'El micrófono del coche no está disponible para BMWLauncher.',
    AUDIO_OUTPUT: 'Salida de voz no disponible en este entorno.',
    AUDIO_WORKER: 'Se ha cerrado el audio del asistente. Vuelve a pulsar para reintentar.',
    SETUP_TIMEOUT: 'El asistente no ha respondido. Comprueba la conexión.', NETWORK: 'Sin conexión para el asistente.',
    NETWORK_OR_AUTH: 'No se pudo conectar. Revisa internet y la API key.', CONFIG: 'Configura primero la API key.',
    DISCONNECTED: 'La conexión del asistente se ha cerrado.', IDLE_TIMEOUT: 'Sesión cerrada por inactividad.',
    NETWORK_BACKPRESSURE: 'La conexión no puede seguir el ritmo. Puedes volver a intentarlo.',
    TOOL_LIMIT: 'La petición requiere demasiadas acciones. Prueba a dividirla.',
    MICROPHONE: 'No se pudo recibir el micrófono. Vuelve a pulsar para reintentar.' };
function createAssistant(options, execute, invalidate) {
    options = options || {}; invalidate = invalidate || (() => {});
    const config = options.config || createConfig(options.assistantDirectory);
    const state = { status: 'idle', message: '', input: '', answer: '', config: config.snapshot(), busy: false, loading: true,
        audio: 'Micrófono y salida de voz pendientes de validar en la MGU', saving: false };
    let client, audio, audioToken, generation = 0, active = false, closed = false, pendingText, turnTimer, cancelSampleWait, queue = Promise.resolve();
    let outputFailed = false, outputPending = false, voiceSession = false, speechAt = 0, silenceTimer, captureRelease;
    let voiceCredentials, providerListening = false;
    let outputItem, interruptionId = 0, outputId = 0, drainId, userSpeaking = false;
    const interruptedItems = new Map();
    const seen = new Set(), requests = new Map(), retryAt = Object.create(null);
    const now = options.assistantNow || (() => { const t = process.hrtime(); return t[0] * 1000 + t[1] / 1e6; });
    function refresh() { state.config = config.snapshot(); invalidate(); }
    function inform(message, severity) {
        state.message = message;
        if (options.notify) options.notify(message, severity);
        invalidate();
    }
    config.ready.then(() => { state.loading = false; refresh(); });
    function stopAudio() {
        outputPending = false; outputItem = null; drainId = undefined; interruptedItems.clear();
        audioToken = null;
        const released = audio && audio.close();
        audio = null;
        if (voiceSession && released && typeof released.then === 'function') {
            captureRelease = released;
            released.then(() => { if (captureRelease === released) captureRelease = null; });
        }
    }
    function finishOutput() {
        outputPending = false; outputItem = null; drainId = undefined;
        if (state.status !== 'ready') return;
        clearTimeout(turnTimer);
        state.busy = voiceSession;
        if (voiceSession) waitForSpeech();
    }
    function resetFailedPlayback() {
        if (!outputFailed || !audio) return;
        audio.resetOutput();
        outputFailed = false;
    }
    function checkSilence() {
        if (!voiceSession || state.status !== 'listening') return;
        const remaining = 10000 - (now() - speechAt);
        if (remaining <= 0) { stop(); return; }
        silenceTimer = setTimeout(checkSilence, Math.ceil(remaining));
    }
    function waitForSpeech() {
        clearTimeout(turnTimer); clearTimeout(silenceTimer);
        state.status = 'listening'; state.indicator = 'listening'; state.busy = true;
        speechAt = now(); checkSilence();
    }
    function waitForResponse() {
        userSpeaking = false;
        clearTimeout(silenceTimer); clearTimeout(turnTimer);
        state.status = 'thinking'; state.indicator = 'processing';
        turnTimer = setTimeout(() => fail('SETUP_TIMEOUT'), 90000);
    }
    function interruptSpeech() {
        requests.clear();
        resetFailedPlayback();
        if (audio && outputPending) {
            const id = ++interruptionId;
            if (outputItem) interruptedItems.set(id, outputItem);
            outputItem = null; outputPending = false; drainId = undefined;
            audio.interrupt(id);
        }
        state.input = 'Petición por voz'; state.answer = '';
        waitForSpeech();
    }
    function stop() {
        generation++; clearTimeout(turnTimer); clearTimeout(silenceTimer); if (client) client.close(); client = null; pendingText = null;
        if (cancelSampleWait) { cancelSampleWait(); cancelSampleWait = undefined; }
        stopAudio();
        outputFailed = false; voiceSession = false; providerListening = false; voiceCredentials = undefined;
        userSpeaking = false; speechAt = 0;
        state.indicator = '';
        state.busy = false; if (state.status !== 'error') state.status = 'idle'; seen.clear(); requests.clear(); queue = Promise.resolve(); invalidate();
    }
    function fail(code, retryAfter) {
        if (code === 'QUOTA' || code === 'CREDIT_BALANCE') {
            const delay = Number.isFinite(retryAfter) ? Math.max(15000, retryAfter) : 60000;
            retryAt[state.config.provider] = now() + delay;
        }
        const provider = state.config.provider === 'gemini' ? 'Gemini' : 'OpenAI';
        const localAudio = ['NO_CAPTURE', 'AUDIO_OUTPUT', 'AUDIO_WORKER', 'MICROPHONE'].includes(code);
        const http = /^HTTP_(\d{3})$/.exec(code || '');
        state.status = 'error';
        const severity = localAudio || ['CONFIG', 'NETWORK', 'SETUP_TIMEOUT', 'DISCONNECTED', 'IDLE_TIMEOUT'].includes(code)
            ? 'warning' : 'error';
        inform((localAudio ? '' : provider + ' · ') +
            (errors[code] || (http ? 'El servidor devolvió HTTP ' + http[1] + '.' : 'La sesión no se ha podido completar.')), severity);
        stop();
    }
    function mayConnect(provider) {
        const remaining = Math.ceil((retryAt[provider] - now()) / 1000);
        if (!(remaining > 0)) return true;
        inform('Espera ' + remaining + ' s antes de volver a contactar con el proveedor.', 'warning');
        return false;
    }
    function sendText(text) {
        outputFailed = false;
        stopAudio();
        state.input = text; state.answer = ''; state.message = ''; state.busy = true; state.status = 'thinking';
        clearTimeout(turnTimer); turnTimer = setTimeout(() => fail('SETUP_TIMEOUT'), 90000);
        client.send({ op: 'text', text }); invalidate();
    }
    function afterSampleRelease(epoch, begin) {
        const sample = options.tdtPlayback && options.tdtPlayback.nativeAudio;
        if (!sample || !sample.engaged()) { begin(); return; }
        state.busy = true;
        turnTimer = setTimeout(() => fail('AUDIO_OUTPUT'), 6000);
        cancelSampleWait = sample.whenReleased(() => {
            cancelSampleWait = undefined;
            if (epoch === generation && active && !closed) begin();
        });
        invalidate();
    }
    function startReady(epoch) {
        if (voiceSession) {
            if (audioBlocked || providerListening || !audio || !client) return;
            waitForSpeech();
            invalidate();
            if (epoch === generation && client && audio) {
                client.send({ op: 'listen' });
                providerListening = true;
            }
            return;
        }
        afterSampleRelease(epoch, () => {
            state.status = 'ready';
            if (pendingText) { const text = pendingText; pendingText = null; sendText(text); }
        });
    }
    function receive(event, epoch) {
        if (closed || !active || epoch !== generation) return;
        if (event.type === 'input-activity') {
            if (voiceSession && state.status === 'listening') speechAt = now();
            return;
        }
        if (event.type === 'error') { fail(event.code, event.retryAfter); return; }
        if (event.type === 'interrupt' && !voiceSession) { stop(); inform('Respuesta interrumpida. Puedes hacer otra petición.'); return; }
        if (voiceSession && (event.type === 'interrupt' || event.type === 'speech-start')) {
            userSpeaking = event.type === 'speech-start';
            interruptSpeech();
        } else if (voiceSession && event.type === 'speech-end') waitForResponse();
        else if (event.type === 'ready') startReady(epoch);
        else if (event.type === 'text') state.answer = (state.answer + event.text).slice(-8000);
        else if (event.type === 'input') state.input = ((state.input === 'Petición por voz' ? '' : state.input) + event.text).slice(-1000);
        else if (event.type === 'turn') {
            clearTimeout(turnTimer);
            if (voiceSession) resetFailedPlayback();
            state.busy = outputPending || voiceSession;
            state.status = 'ready';
            if (outputPending) {
                turnTimer = setTimeout(() => fail('AUDIO_OUTPUT'), 12000);
                drainId = voiceSession ? ++outputId : undefined;
                audio.finish(drainId);
            } else if (voiceSession) waitForSpeech();
        }
        else if (event.type === 'audio') {
            ensureAudio();
            if (audio && !outputFailed) {
                outputPending = true;
                if (voiceSession) {
                    if (state.status === 'listening') waitForResponse();
                    state.indicator = 'speaking';
                    if (typeof event.item === 'string' && Number.isInteger(event.index) && (!outputItem || outputItem.item !== event.item || outputItem.index !== event.index)) {
                        outputItem = { item: event.item, index: event.index, received: 0 };
                    }
                    if (outputItem) outputItem.received += Buffer.byteLength(event.data, 'base64') / 48;
                }
                audio.pcm(event.data);
            }
        }
        else if (event.type === 'cancel') event.ids.forEach(id => requests.delete(id));
        else if (event.type === 'tool') {
            if (!state.busy || seen.has(event.id)) return;
            if (voiceSession && state.status === 'listening') waitForResponse();
            if (seen.size >= 128) { fail('TOOL_LIMIT'); return; }
            seen.add(event.id);
            const request = {};
            requests.set(event.id, request);
            const alive = () => !closed && active && epoch === generation && requests.get(event.id) === request;
            queue = queue.then(async () => {
                if (!alive()) return;
                let result;
                try { result = validArguments(event.name, event.args) ? await execute(event.name, event.args, alive) : { status: 'error', message: 'Argumentos no válidos' }; }
                catch (_) { result = { status: 'error', message: 'La acción no se pudo completar' }; }
                if (alive() && client) {
                    if (Buffer.byteLength(JSON.stringify(result || {})) > 24000) result = { status: 'error', message: 'Resultado demasiado grande. Concreta la petición.' };
                    requests.delete(event.id);
                    client.send({ op: 'result', id: event.id, result: result || { status: 'unavailable' } });
                }
            });
        }
        invalidate();
    }
    function ensureAudio() {
        if (audioBlocked) { outputFailed = true; return; }
        if (audio || outputFailed || !options.assistantAudio) return;
        const epoch = generation, token = {}; audioToken = token;
        audio = (options.assistantAudioFactory || isolatedAudio)(options.assistantAudio, (event) => {
            if (epoch !== generation || token !== audioToken || !active || closed) return;
            if (event.type === 'capture-ready') {
                if (voiceSession && voiceCredentials) {
                    const credentials = voiceCredentials;
                    voiceCredentials = undefined;
                    clearTimeout(turnTimer);
                    open(credentials, epoch);
                }
                return;
            }
            if (event.type === 'capture') {
                if (!client || !voiceSession || !providerListening) return;
                client.send({ op: 'pcm', data: event.data });
                if (state.status === 'listening' && userSpeaking) speechAt = now();
                return;
            }
            if (event.type === 'capture-end') { if (voiceSession) fail('MICROPHONE'); return; }
            if (event.type === 'audio-interrupted') {
                const item = interruptedItems.get(event.id);
                interruptedItems.delete(event.id);
                if (client && item) client.send({ op: 'truncate', item: item.item, index: item.index,
                    audioMs: Math.floor(Math.min(item.received, event.playedMs)) });
                return;
            } else if (event.type === 'audio-error' || event.type === 'audio-status' && event.failed) {
                state.audio = '';
                if (event.type === 'audio-error' && voiceSession) { fail('AUDIO_WORKER'); return; }
                outputFailed = true;
                const nextTurn = state.status === 'ready' || state.status === 'listening';
                if (!voiceSession) stopAudio();
                finishOutput();
                if (voiceSession && nextTurn) resetFailedPlayback();
                else if (voiceSession) state.indicator = 'processing';
                inform(event.message || errors.AUDIO_OUTPUT, 'warning');
                return;
            } else if (event.type === 'audio-status') {
                state.audio = event.message;
                if (event.finished && outputPending && event.id === drainId) finishOutput();
            }
            invalidate();
        });
    }
    function startCapture(epoch, credentials) {
        if (epoch !== generation || !active || closed || !voiceSession) return;
        if (audioBlocked) { stop(); return; }
        if (captureRelease) {
            captureRelease.then(() => startCapture(epoch, credentials));
            return;
        }
        outputFailed = false;
        ensureAudio(); if (!audio) { fail('MICROPHONE'); return; }
        state.input = 'Petición por voz'; state.answer = ''; state.message = '';
        voiceCredentials = credentials;
        clearTimeout(turnTimer);
        turnTimer = setTimeout(() => fail('MICROPHONE'), 5000);
        audio.listen();
    }
    function open(credentials, epoch) {
        client = (options.assistantConnect || connect)(Object.assign({}, credentials, { audio: !!(options.assistantAudio && options.assistantAudio.playback), live: voiceSession }), (event) => receive(event, epoch), options.assistantNetwork);
    }
    let audioBlocked = false;
    return { state, ready: config.ready,
        setAudioBlocked(blocked) {
            if (audioBlocked === blocked) return;
            audioBlocked = blocked;
            if (blocked && voiceSession) stop();
            else if (blocked && audio) {
                stopAudio();
                finishOutput();
                outputFailed = true;
            }
        },
        setVisible(value) { if (active && !value) stop(); active = value; },
        toggleVoice() {
            if (voiceSession) { stop(); state.message = ''; invalidate(); return false; }
            if (closed || !active || state.loading || audioBlocked) return false;
            if (!options.assistantAudio || !options.assistantAudio.capture) { fail('NO_CAPTURE'); return false; }
            const credentials = config.credentials();
            if (!credentials.key) { fail('CONFIG'); return false; }
            if (!options.assistantAudio.playback) { fail('AUDIO_OUTPUT'); return false; }
            if (!mayConnect(credentials.provider)) return false;
            stop();
            voiceSession = true;
            state.indicator = 'connecting';
            state.status = 'connecting'; state.busy = true; state.message = '';
            const epoch = generation;
            invalidate();
            if (epoch === generation) afterSampleRelease(epoch, () => startCapture(epoch, credentials));
            return true;
        },
        previewVoice() {
            if (audioBlocked) return false;
            if (!options.assistantAudio || !options.assistantAudio.playback) {
                fail('AUDIO_OUTPUT');
                return false;
            }
            return this.submit('Di únicamente: Hola, soy tu asistente BMWLauncher. Esta es mi voz generada por inteligencia artificial.');
        },
        submit(text) {
            if (closed || !active || state.loading || state.busy || typeof text !== 'string' || !text.trim()) return false;
            text = text.trim().slice(0, 1000);
            const credentials = config.credentials();
            if (!credentials.key) { fail('CONFIG'); return false; }
            if (!mayConnect(credentials.provider)) return false;
            if (client && state.status === 'ready') { pendingText = text; startReady(generation); return true; }
            stop(); const epoch = generation; state.status = 'connecting'; state.busy = true; state.message = ''; pendingText = text;
            open(credentials, epoch);
            invalidate(); return true;
        },
        listen() { return this.toggleVoice(); },
        async configure(patch) {
            if (state.saving || closed) return false;
            stop(); state.saving = true; invalidate();
            try {
                await config.update(patch);
                if (patch.key !== undefined) delete retryAt[config.snapshot().provider];
                state.message = ''; refresh(); return true;
            }
            catch (_) { inform('No se pudo guardar. Revisa el valor y el almacenamiento privado.', 'error'); return false; }
            finally { state.saving = false; invalidate(); }
        },
        stop,
        close() { closed = true; active = false; stop(); }
    };
}
module.exports = { createAssistant };
