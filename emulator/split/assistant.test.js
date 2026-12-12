'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs/promises');
const os = require('node:os'), path = require('node:path');
const { createConfig } = require('../../native/javi-carlab/assistant-config');
const { createAssistant } = require('../../native/javi-carlab/assistant');
const { createCommands } = require('../../native/javi-carlab/assistant-drivehub');
const { matching, validArguments } = require('../../native/javi-carlab/assistant-tools');
const protocol = require('../../native/javi-carlab/assistant-protocol');
const { start } = require('../../native/javi-carlab/assistant-worker');
const WS = require('../../native/javi-carlab/vendor/ws');
const fakeKey = 'test_credential_not_valid_at_any_provider';
const settle = () => new Promise(setImmediate);
const until = async (condition) => { const deadline = Date.now() + 2000; while (!condition() && Date.now() < deadline) await new Promise((r) => setTimeout(r, 5)); assert(condition()); };

test('private credentials survive restart, never occur in snapshots or ciphertext, and concurrent settings preserve keys', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'bmw-assistant-config-'));
    try {
        const directory = path.join(root, 'private'), config = createConfig(directory); await config.ready;
        await Promise.all([config.update({ key: fakeKey }), config.update({ voice: 'cedar' })]);
        const content = await fs.readFile(path.join(directory, 'settings.enc'));
        assert(!content.includes(Buffer.from(fakeKey))); assert(!JSON.stringify(config.snapshot()).includes(fakeKey));
        const restored = createConfig(directory); await restored.ready;
        assert.equal(restored.credentials().key, fakeKey); assert.equal(restored.snapshot().voices.openai, 'cedar');
        await restored.update({ key: '' }); assert.equal(restored.snapshot().configured.openai, false);
        await assert.rejects(restored.update({ key: 'invalid\nkey' }));
    } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('the map microphone keeps one live conversation through long speech, interruption and silence', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let time = 0, drainId, interrupted;
    function advance(ms) { time += ms; t.mock.timers.tick(ms); }
    const config = createConfig(); await config.update({ key: fakeKey });
    const { createNavigationUI } = require('../../native/javi-carlab/navigation-ui');
    let receive, audioEvent;
    const sent = [], calls = [];
    const assistant = createAssistant({ config, assistantNow: () => time, assistantAudio: { capture: {}, playback: {} },
        assistantConnect(credentials, callback) {
            assert.equal(credentials.audio, true); receive = callback;
            return { send(event) { sent.push(event); }, close() { calls.push('close'); } };
        }, assistantAudioFactory(options, callback) {
            audioEvent = callback;
            return { listen() { calls.push('listen'); callback({ type: 'capture-ready' }); }, pcm() { calls.push('pcm'); },
                finish(id) { drainId = id; calls.push('finish'); }, interrupt(id) { interrupted = id; calls.push('interrupt'); }, close() {} };
        } }, async () => ({}));
    const ui = createNavigationUI({}, () => {});
    t.after(() => { ui.close(); assistant.close(); });
    await assistant.ready; assistant.setVisible(true); ui.assistant = assistant;
    ui.activate('assistant');
    assert.equal(ui.state.panel, 'none'); assert.equal(assistant.state.indicator, 'connecting');
    receive({ type: 'ready' }); assert.equal(assistant.state.indicator, 'listening');
    receive({ type: 'speech-start' });
    for (let i = 0; i < 9; i++) {
        advance(4000); audioEvent({ type: 'capture', data: 'AAAA', speaking: false });
    }
    assert.equal(assistant.state.indicator, 'listening');
    assert.equal(sent.filter(event => event.op === 'pcm').length, 9);
    assert.equal(sent.filter(event => event.op === 'listen').length, 1);
    receive({ type: 'speech-end' }); assert.equal(assistant.state.indicator, 'processing');
    receive({ type: 'audio', data: Buffer.alloc(2400).toString('base64'), item: 'i1', index: 0 });
    assert.equal(assistant.state.indicator, 'speaking');
    audioEvent({ type: 'capture', data: 'AAAA' }); assert.equal(sent[sent.length - 1].op, 'pcm');
    receive({ type: 'turn' }); const oldDrain = drainId;
    receive({ type: 'speech-start' });
    assert.equal(assistant.state.indicator, 'listening');
    audioEvent({ type: 'audio-interrupted', id: interrupted, playedMs: 21 });
    assert.deepEqual(sent[sent.length - 1], { op: 'truncate', item: 'i1', index: 0, audioMs: 21 });
    audioEvent({ type: 'audio-status', finished: true, id: oldDrain });
    receive({ type: 'speech-end' });
    receive({ type: 'audio', data: 'AAAA' }); receive({ type: 'turn' });
    assert.equal(assistant.state.indicator, 'speaking');
    audioEvent({ type: 'audio-status', finished: true, id: drainId });
    assert.equal(assistant.state.indicator, 'listening');
    advance(9999); assert.equal(assistant.state.indicator, 'listening');
    advance(1); assert.equal(assistant.state.indicator, '');
    audioEvent({ type: 'capture', data: 'AAAA', speaking: true });
    receive({ type: 'audio', data: 'AAAA' });
    assert.deepEqual(calls, ['listen', 'pcm', 'finish', 'interrupt', 'pcm', 'finish', 'close']);
    ui.activate('assistant'); receive({ type: 'ready' });
    assert.equal(assistant.state.indicator, 'listening');
    ui.activate('assistant'); assert.equal(assistant.state.indicator, '');
    ui.activate('assistant:settings'); ui.activate('assistant:preview');
    assert.equal(ui.state.panel, 'assistant-settings');
    receive({ type: 'ready' }); assert.equal(sent[sent.length - 1].op, 'text');
    receive(protocol.events('openai', { error: { code: 'credit_balance_exhausted', message: fakeKey } })[0]);
    assert.equal(ui.state.panel, 'assistant-settings');
    assert.match(assistant.state.message, /saldo de la API agotado/i);
    assert(!assistant.state.message.includes(fakeKey));
    await assistant.configure({ voice: 'cedar' }); assert.equal(assistant.state.message, '');
});

for (const provider of ['openai', 'gemini']) {
    test(provider + ' closes after ten seconds without detected speech even with microphone data', async t => {
        t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 });
        const config = createConfig();
        await config.update({ provider, key: fakeKey });
        let receive, microphone, shutdowns = 0, forwarded = 0;
        const assistant = createAssistant({ config, assistantNow: Date.now, assistantAudio: { capture: {}, playback: {} },
            assistantConnect(credentials, emit) {
                receive = emit;
                return { send(message) { if (message.op === 'pcm') forwarded++; }, close() { shutdowns++; } };
            },
            assistantAudioFactory(options, emit) { microphone = emit; return { listen() { emit({ type: 'capture-ready' }); }, close() {} }; }
        }, () => {});
        t.after(() => assistant.close());
        await assistant.ready;
        assistant.setVisible(true);
        assert(assistant.toggleVoice());
        receive({ type: 'ready' });
        for (let i = 0; i < 9; i++) {
            t.mock.timers.tick(1000);
            microphone({ type: 'capture', data: 'AQEB', speaking: true });
        }
        assert.equal(forwarded, 9);
        assert.equal(assistant.state.indicator, 'listening');
        t.mock.timers.tick(1000);
        assert.equal(shutdowns, 1);
        assert.equal(assistant.state.status, 'idle');
    });
}

test('Gemini interim transcription keeps one interrupted conversation open until ten seconds of silence', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 });
    const config = createConfig();
    await config.update({ provider: 'gemini', key: fakeKey });
    let receive, microphone, shutdowns = 0, connections = 0;
    const assistant = createAssistant({ config, assistantNow: Date.now, assistantAudio: { capture: {}, playback: {} },
        assistantConnect(credentials, emit) {
            connections++;
            receive = emit;
            return { send() {}, close() { shutdowns++; } };
        }, assistantAudioFactory(options, emit) {
            microphone = emit;
            return { listen() { emit({ type: 'capture-ready' }); }, close() {} };
        }
    }, () => {});
    t.after(() => assistant.close());
    await assistant.ready;
    assistant.setVisible(true);
    assert(assistant.toggleVoice());
    receive({ type: 'ready' });
    receive({ type: 'interrupt' });
    for (let part = 0; part < 9; part++) {
        t.mock.timers.tick(4000);
        microphone({ type: 'capture', data: 'AAAA' });
        protocol.events('gemini', { serverContent: { interimInputTranscription: { text: 'fragmento ' + part } } }).forEach(receive);
    }
    assert.equal(connections, 1);
    assert.equal(assistant.state.indicator, 'listening');
    assert.equal(shutdowns, 0);
    t.mock.timers.tick(9999);
    protocol.events('gemini', { serverContent: { interimInputTranscription: { text: ' ' } } }).forEach(receive);
    microphone({ type: 'capture', data: 'AAAA' });
    assert.equal(assistant.state.indicator, 'listening');
    t.mock.timers.tick(1);
    assert.equal(shutdowns, 1);
    assert.equal(assistant.state.status, 'idle');
});

test('a failed voice output preserves microphone and text, then the next turn can play again', async t => {
    const config = createConfig();
    await config.update({ key: fakeKey });
    let receive, microphone, shutdowns = 0, resets = 0;
    const commands = [], playback = [];
    const assistant = createAssistant({ config, assistantAudio: { capture: {}, playback: {} },
        assistantConnect(credentials, emit) {
            receive = emit;
            return { send(message) { commands.push(message.op); }, close() { shutdowns++; } };
        }, assistantAudioFactory(options, emit) {
            microphone = emit;
            return { listen() { emit({ type: 'capture-ready' }); }, pcm(data) { playback.push(data); },
                finish() {}, interrupt() {}, resetOutput() { resets++; }, close() {} };
        }
    }, () => {});
    t.after(() => assistant.close());
    await assistant.ready;
    assistant.setVisible(true);
    assert(assistant.toggleVoice());
    receive({ type: 'ready' });
    receive({ type: 'speech-end' });
    receive({ type: 'audio', data: 'AAAA' });
    microphone({ type: 'audio-status', failed: true, message: 'Salida de voz no disponible' });
    receive({ type: 'audio', data: 'AQEB' });
    receive({ type: 'text', text: 'Primera respuesta' });
    microphone({ type: 'capture', data: 'AAAA' });
    assert.equal(shutdowns, 0);
    assert.deepEqual(commands, ['listen', 'pcm']);
    assert.deepEqual(playback, ['AAAA']);
    assert.equal(assistant.state.answer, 'Primera respuesta');
    assert.match(assistant.state.message, /salida de voz/i);
    receive({ type: 'turn' });
    assert.equal(resets, 1);
    assert.equal(assistant.state.indicator, 'listening');
    receive({ type: 'speech-end' });
    receive({ type: 'audio', data: 'AgIC' });
    assert.deepEqual(playback, ['AAAA', 'AgIC']);
    receive({ type: 'speech-start' });
    microphone({ type: 'audio-status', failed: true, message: 'Salida de voz no disponible' });
    assert.equal(shutdowns, 0, 'a late playback failure during the interruption keeps the microphone active');
    assert.equal(resets, 2);
    assert.match(assistant.state.message, /salida de voz/i);
    microphone({ type: 'capture-end', samples: 480 });
    assert.equal(shutdowns, 1);
    assert.match(assistant.state.message, /micrófono/i);
});

test('a new conversation waits for microphone release and a call cancels the pending capture', async t => {
    const config = createConfig();
    await config.update({ key: fakeKey });
    let receive, captures = 0;
    const sent = [], releases = [];
    const assistant = createAssistant({ config, assistantAudio: { capture: {}, playback: {} },
        assistantConnect(credentials, emit) {
            receive = emit;
            return { send(message) { sent.push(message.op); }, close() {} };
        },
        assistantAudioFactory(options, emit) {
            return {
                listen() { captures++; emit({ type: 'capture-ready' }); },
                close() { return new Promise(resolve => releases.push(resolve)); }
            };
        }
    }, () => {});
    t.after(() => {
        assistant.close();
        releases.forEach(release => release());
    });
    await assistant.ready;
    assistant.setVisible(true);
    function open() {
        receive = undefined;
        assert(assistant.toggleVoice());
        if (receive) receive({ type: 'ready' });
    }
    open();
    assert.equal(captures, 1);
    assert.equal(assistant.toggleVoice(), false);
    open();
    assert.equal(assistant.state.indicator, 'connecting');
    assert.equal(captures, 1);
    assert.deepEqual(sent, ['listen']);

    releases[0]();
    await settle();
    receive({ type: 'ready' });
    assert.equal(assistant.state.indicator, 'listening');
    assert.equal(captures, 2);
    assert.deepEqual(sent, ['listen', 'listen']);

    assert.equal(assistant.toggleVoice(), false);
    open();
    assistant.setAudioBlocked(true);
    releases[1]();
    await settle();
    assert.equal(captures, 2, 'the waiting session must not reopen the mic during a call');
    assert.equal(assistant.state.busy, false);
    assistant.setAudioBlocked(false);
    open();
    assert.equal(captures, 3, 'a new press is required after the call');
});

test('capture failure, timeout and a call before the first samples make no provider connection', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 });
    const config = createConfig();
    await config.update({ key: fakeKey });
    let input, receive, connections = 0, closedCapture = 0;
    const sent = [];
    const assistant = createAssistant({ config, assistantNow: Date.now, assistantAudio: { capture: {}, playback: {} },
        assistantAudioFactory(options, emit) {
            input = emit;
            return { listen() {}, close() { closedCapture++; } };
        }, assistantConnect(credentials, emit) {
            connections++;
            receive = emit;
            return { send(message) { sent.push(message.op); }, close() {} };
        }
    }, () => {});
    t.after(() => assistant.close());
    await assistant.ready;
    assistant.setVisible(true);

    assert(assistant.toggleVoice());
    input({ type: 'capture-end', samples: 0 });
    assert.match(assistant.state.message, /no se pudo recibir el micrófono/i);
    assert(assistant.toggleVoice());
    t.mock.timers.tick(5000);
    assert.equal(assistant.state.busy, false);
    assert(assistant.toggleVoice());
    assistant.setAudioBlocked(true);
    input({ type: 'capture-ready' });
    assert.equal(connections, 0);
    assert.equal(closedCapture, 3);

    assistant.setAudioBlocked(false);
    assert(assistant.toggleVoice());
    input({ type: 'capture-ready' });
    input({ type: 'capture-ready' });
    input({ type: 'capture', data: 'AAAA' });
    assert.equal(connections, 1);
    assert.deepEqual(sent, []);
    receive({ type: 'ready' });
    input({ type: 'capture', data: 'AAAA' });
    assert.deepEqual(sent, ['listen', 'pcm']);
});

test('missing wrapping key or corrupted ciphertext never silently overwrites existing credentials', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'bmw-assistant-corrupt-'));
    try {
        const config = createConfig(root); await config.ready; await config.update({ key: fakeKey });
        const before = await fs.readFile(path.join(root, 'settings.enc'));
        await fs.unlink(path.join(root, 'device.key'));
        const broken = createConfig(root); await broken.ready; assert(broken.snapshot().error);
        await assert.rejects(broken.update({ key: fakeKey }));
        assert.deepEqual(await fs.readFile(path.join(root, 'settings.enc')), before);
    } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('the assistant waits for the native sample to release before opening the microphone', async t => {
    const config = createConfig();
    await config.update({ key: fakeKey });
    let receive, release, captures = 0;
    const sample = {
        engaged: () => true,
        whenReleased(callback) { release = callback; return () => { release = undefined; }; }
    };
    const assistant = createAssistant({ config, tdtPlayback: { nativeAudio: sample }, assistantAudio: { capture: {}, playback: {} },
        assistantConnect(credentials, emit) { receive = emit; return { send() {}, close() {} }; },
        assistantAudioFactory(options, emit) { return { listen() { captures++; emit({ type: 'capture-ready' }); }, close() {} }; }
    }, () => {});
    t.after(() => assistant.close());
    await assistant.ready;
    assistant.setVisible(true);
    assert(assistant.toggleVoice());
    assert.equal(receive, undefined);
    assert.equal(captures, 0);
    assert(release);
    release();
    receive({ type: 'ready' });
    assert.equal(captures, 1);
    assert.equal(assistant.state.indicator, 'listening');
    assistant.toggleVoice();
    assert(assistant.toggleVoice());
    assistant.setAudioBlocked(true);
    assert.equal(release, undefined);
    assert.equal(captures, 1);
});

test('a written turn keeps media muted until its voice drains or is interrupted', async t => {
    const config = createConfig();
    await config.update({ key: fakeKey });
    const completions = [];
    let receive, reportAudio;
    const assistant = createAssistant({ config, assistantAudio: { playback: {} },
        assistantConnect(credentials, emit) {
            receive = emit;
            return { send() {}, close() {} };
        },
        assistantAudioFactory(options, emit) {
            reportAudio = emit;
            return { pcm() {}, finish() { completions.push('drain'); }, close() { completions.push('close'); } };
        }
    }, () => {});
    t.after(() => assistant.close());
    await assistant.ready;
    assistant.setVisible(true);
    assert(assistant.submit(' lee el tiempo '));
    receive({ type: 'ready' });
    receive({ type: 'audio', data: 'AAAA' });
    receive({ type: 'turn' });
    assert(assistant.state.busy);
    assert.deepEqual(completions, ['drain']);
    reportAudio({ type: 'audio-status', finished: true });
    assert.equal(assistant.state.busy, false);

    assert(assistant.submit('otra consulta'));
    receive({ type: 'audio', data: 'AAAA' });
    receive({ type: 'turn' });
    assert(assistant.state.busy);
    assistant.setAudioBlocked(true);
    assert.equal(assistant.state.busy, false);
    assert.deepEqual(completions, ['drain', 'close', 'drain', 'close']);
});

test('tool allowlist rejects arbitrary actions and matching preserves ambiguous station names', () => {
    assert(validArguments('set_radio_station', { station: 'Onda Cero' }));
    assert(!validArguments('shell', { command: 'x' }));
    assert(!validArguments('set_radio_station', { station: 'Onda Cero', command: 'x' }));
    assert(!validArguments('set_bmwlauncher_setting', { theme: 'secret' }));
    assert(validArguments('set_arrival_charge', { percent: 15 }));
    for (const percent of [0, 51, 15.5, '15']) assert(!validArguments('set_arrival_charge', { percent }));
    assert(!validArguments('set_route_preference', { option: 'ferries', enabled: false }));
    assert(!validArguments('set_guidance_display', { setting: 'voiceGuidanceEnabled', enabled: false }));
    assert(!validArguments('set_hv_preconditioning', { enabled: true, zone: 'habitación' }));
    assert(!validArguments('move_window', { position: 100 }));
    assert.equal(matching([{ name: 'Radio Nacional' }, { name: 'Radio Nacional Clásica' }], 'radio').length, 2);
    assert.deepEqual(matching([{ name: 'Clásica' }], 'clasica'), [{ name: 'Clásica' }]);
});

test('assistant settings keep voice and API controls while voice searches preserve active guidance', async (t) => {
    const { createNavigationUI } = require('../../native/javi-carlab/navigation-ui');
    const { controls } = require('../../native/javi-carlab/navigation-panels');
    const { Recorder } = require('../../emulator/split/software-renderer');
    const sent = [];
    let connected = false;
    const ui = createNavigationUI({ navigationCommand(cmd) { if (connected) sent.push(cmd); return connected; } }, () => {});
    const assistant = createAssistant({}, async () => ({}));
    const commands = createCommands({ navigation: ui });
    t.after(() => { assistant.close(); ui.close(); });
    await assistant.ready; assistant.setVisible(true); ui.assistant = assistant;
    const nav = { state: 'active', theme: 'night', destinations: [{ final: true, metres: 2100, seconds: 300 }],
        instruction: { kind: 'intersection', direction: 'LEFT', road: 'Ejemplo', metres: 100 }, points: [], energy: { destinationSoc: 28 } };
    ui.update(nav, {}, true);
    controls(new Recorder(1960, 520), ui, nav);
    assert(!ui.state.buttons.some(b => b.id === 'assistant:open-text'));
    const settings = require('../../native/javi-carlab/navigation-layout');
    for (const id of ['settings', 'assistant:settings']) {
        if (id === 'assistant:settings') {
            const row = settings.settingsItems.find(item => item.ids && item.ids.includes(id));
            ui.state.settingsOffset = settings.settingsScroll(ui.state, row.top);
        }
        controls(new Recorder(1960, 520), ui, nav);
        const button = ui.state.buttons.find(b => b.id === id);
        assert(button);
        for (const phase of ['down', 'up']) ui.touch(phase, button.x + button.w / 2, button.y + button.h / 2);
    }
    assert.equal(ui.state.panel, 'assistant-settings');
    controls(new Recorder(1960, 520), ui, nav);
    assert(!ui.state.buttons.some(b => b.id === 'assistant:open-text' || b.id === 'assistant:write'));
    for (const id of ['assistant:key', 'assistant:voice', 'assistant:preview']) assert(ui.state.buttons.some(b => b.id === id));
    ui.activate('assistant:voice');
    const drawVoices = () => {
        controls(new Recorder(1960, 520), ui, nav);
        return ui.state.buttons.filter(b => b.id.startsWith('assistant:voice:'));
    };
    const first = drawVoices();
    assert.equal(first.length, 5);
    const next = ui.state.buttons.find(b => b.id === 'assistant:voices-down');
    const bounds = settings.panel(ui.state);
    assert.equal(bounds.y + bounds.h - (next.y + next.h), 18);
    assert(first[first.length - 1].y + first[first.length - 1].h < next.y);
    for (const phase of ['down', 'up']) ui.touch(phase, next.x + next.w / 2, next.y + next.h / 2);
    const second = drawVoices();
    assert.equal(second.length, 5);
    assert(second.every(row => !first.some(previous => previous.id === row.id)));
    assert(ui.state.buttons.find(b => b.id === 'assistant:voices-down').disabled);
    const previous = ui.state.buttons.find(b => b.id === 'assistant:voices-up');
    for (const phase of ['down', 'up']) ui.touch(phase, previous.x + previous.w / 2, previous.y + previous.h / 2);
    assert.deepEqual(drawVoices().map(row => row.id), first.map(row => row.id));
    ui.activate('back');
    assert.equal((await commands('navigate_to', { destination: 'Avenida de la Paz' }, () => true)).status, 'unavailable');
    assert.equal(ui.state.panel, 'assistant-settings');
    assert.deepEqual(ui.state.recent, []);
    connected = true;
    assert.equal((await commands('navigate_to', { destination: 'Avenida de la Paz' }, () => true)).status, 'requested');
    assert.deepEqual(sent.map(c => [c.action, c.query]), [['search', 'Avenida de la Paz']]);
    assert.equal(ui.state.panel, 'search');
    assert.equal(ui.state.pending, true);
    assert.equal((await commands('find_chargers', {}, () => true)).status, 'busy');
    assert.equal(ui.state.nav, nav);
    const status = await commands('get_navigation_status', {}, () => true);
    assert.deepEqual(status.remaining, { distanceMetres: 2100, durationSeconds: 300 });
    assert.equal(status.arrivalChargePercent, 28);
    ui.update(Object.assign({}, nav, { controls: { request: sent[0].request, status: 'results', results: [] } }), {}, true);
    ui.activate('back');
    assert.equal(ui.state.panel, 'assistant-settings');
    assert.equal((await commands('find_chargers', {}, () => true)).status, 'requested');
    assert.deepEqual(sent.map(c => c.action), ['search', 'chargers']);
    assert.equal(ui.state.searchKind, 'chargers');
});

test('the voice icon reports an unavailable mic without leaving the map or opening a text panel', async (t) => {
    const { createNavigationUI } = require('../../native/javi-carlab/navigation-ui');
    const notices = [];
    const ui = createNavigationUI({ notify: (...notice) => notices.push(notice) }, () => {});
    const assistant = createAssistant({ assistantConnect() { assert.fail('cloud session without a microphone'); } }, async () => ({}));
    t.after(() => { assistant.close(); ui.close(); });
    await assistant.ready; assistant.setVisible(true); ui.assistant = assistant;
    ui.activate('assistant');
    assert.equal(ui.state.panel, 'none');
    assert.deepEqual(notices, [[assistant.state.message, 'warning']]);
    assert.match(assistant.state.message, /micrófono del coche/i);
});

test('assistant uses typed guidance and HV actions, and persists route preferences without recalculating', async (t) => {
    const { createNavigationUI } = require('../../native/javi-carlab/navigation-ui');
    const { createPreconditioningUI } = require('../../native/javi-carlab/preconditioning-ui');
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'bmw-assistant-route-'));
    const navigationFile = path.join(root, 'navigation.json');
    const sent = [], thermal = [];
    const ui = createNavigationUI({ navigationFile, navigationCommand(cmd) { sent.push(cmd); return true; } }, () => {});
    t.after(async () => { ui.close(); await fs.rm(root, { recursive: true, force: true }); });
    const hv = createPreconditioningUI(cmd => { thermal.push(cmd); return true; }, () => {});
    const commands = createCommands({ navigation: ui, preconditioning: hv });
    const nav = { state: 'active', points: [], presentation: { options: { voiceGuidanceEnabled: true, guidingPopupsEnabled: true } } };
    ui.update(nav, {}, true);
    assert.equal((await commands('set_route_preference', { option: 'tolls', enabled: false }, () => true)).status, 'updated');
    assert.equal((await commands('set_arrival_charge', { percent: 25 }, () => true)).status, 'updated');
    assert.deepEqual(sent, []);
    assert.equal(ui.state.preferences.tolls, false);
    await until(() => require('node:fs').existsSync(navigationFile) &&
        JSON.parse(require('node:fs').readFileSync(navigationFile)).preferences.arrival === 25);
    assert.equal((await commands('set_guidance_voice', { enabled: false }, () => true)).status, 'requested');
    assert.equal(sent[0].action, 'guidance-setting');
    assert.equal(sent[0].setting, 'voiceGuidanceEnabled');
    assert.equal((await commands('set_guidance_display', { setting: 'guidingPopupsEnabled', enabled: false }, () => true)).status, 'busy');
    ui.update(Object.assign({}, nav, { controls: { request: sent[0].request, status: 'idle' } }), {}, true);
    assert.equal((await commands('set_guidance_display', { setting: 'guidingPopupsEnabled', enabled: false }, () => true)).status, 'requested');
    assert.equal(sent[1].setting, 'guidingPopupsEnabled');
    assert.equal((await commands('set_hv_preconditioning', { enabled: true }, () => true)).status, 'unavailable');
    hv.receive({ available: true, active: false, mode: 0, pending: false, requestId: null, result: null, restriction: 0 }, Date.now());
    assert.equal((await commands('set_hv_preconditioning', { enabled: true }, () => true)).status, 'requested');
    assert.equal((await commands('set_hv_preconditioning', { enabled: true }, () => true)).status, 'busy');
    assert.equal((await commands('set_hv_preconditioning', { enabled: false }, () => false)).status, 'cancelled');
    assert.equal(thermal.length, 1);
    assert.equal(thermal[0].enabled, true);
});

test('assistant invalidates queued tool calls and late responses when hidden; reconnection never replays actions', async () => {
    const config = createConfig(); await config.ready; await config.update({ key: fakeKey });
    const connections = [], executed = []; let release;
    const a = createAssistant({ config, assistantConnect(c, receive) { const peer = { config: c, receive, sent: [], closed: false,
        send(m) { this.sent.push(m); return true; }, close() { this.closed = true; } }; connections.push(peer); return peer; } },
        async (name, args) => { executed.push(args.station); if (args.station === 'one') await new Promise((r) => { release = r; }); return { status: 'confirmed' }; });
    await a.ready; a.setVisible(true); assert(a.submit('Pon una emisora')); connections[0].receive({ type: 'ready' });
    connections[0].receive({ type: 'tool', id: '1', name: 'set_radio_station', args: { station: 'one' } });
    connections[0].receive({ type: 'tool', id: '2', name: 'set_radio_station', args: { station: 'two' } });
    await settle(); a.setVisible(false); release(); await settle();
    assert.deepEqual(executed, ['one']); assert(connections[0].closed);
    connections[0].receive({ type: 'text', text: 'late' }); assert.equal(a.state.answer, '');
    a.setVisible(true); a.submit('Nueva petición'); connections[1].receive({ type: 'ready' });
    assert.equal(connections[1].sent.length, 1); assert.equal(connections[1].sent[0].text, 'Nueva petición'); a.close();
});

test('duplicate tool IDs execute once and unknown commands return an error without running', async () => {
    const config = createConfig(); await config.ready; await config.update({ key: fakeKey });
    let receive, calls = 0; const sent = [];
    const a = createAssistant({ config, assistantConnect(c, cb) { receive = cb; return { send: (m) => sent.push(m), close() {} }; } }, async () => { calls++; return { status: 'ok' }; });
    await a.ready; a.setVisible(true); a.submit('Muestra la radio'); receive({ type: 'ready' });
    const event = { type: 'tool', id: 'same', name: 'show_drivehub_card', args: { card: 'radio' } }; receive(event); receive(event);
    receive({ type: 'tool', id: 'wrong', name: 'change_vehicle', args: {} });
    await settle(); assert.equal(calls, 1); assert.equal(sent.filter((m) => m.op === 'result').length, 2); a.close();
});

test('DriveHub tools use IP radio, current readings and downloaded news, without changing card to tune', async () => {
    const selected = [], tuned = [], data = { news: [{ title: 'El tiempo en Madrid', summary: 'Texto', url: 'https://example.test/a' }] };
    const commands = createCommands({ panel: { selectCard(i) { selected.push(i); }, setArticleCount() {} },
        radio: { allStations: () => [], playNamed: async (name) => { tuned.push(name); return { status: 'confirmed' }; } },
        tdt: { state: { channels: [] } }, navigation: { state: { theme: 'night' } }, data,
        vehicle: () => ({ soc: 91, batteryTemperature: 19 }), weather: () => undefined });
    assert.equal((await commands('set_radio_station', { station: 'Onda Cero' }, () => true)).status, 'confirmed');
    assert.deepEqual(tuned, ['Onda Cero']); assert.deepEqual(selected, []);
    const result = await commands('get_vehicle_status', {}, () => true); assert.equal(result.readings.soc, 91); assert.equal(result.units.batteryTemperature, '°C');
    assert.equal((await commands('search_drivehub_news', { query: 'Madrid' }, () => true)).status, 'shown'); assert.deepEqual(selected, [3]);
});

test('repeated requests during Retry-After do not open new paid sessions', async () => {
    const config = createConfig(); await config.ready; await config.update({ key: fakeKey });
    let time = 100000, attempts = 0, receive;
    const a = createAssistant({ config, assistantNow: () => time, assistantConnect(c, cb) {
        attempts++; receive = cb;
        return { send() { return true; }, close() {} };
    } }, async () => assert.fail('cloud fixture must not run a tool'));
    try {
        await a.ready;
        a.setVisible(true);
        assert(a.submit('Muéstrame el tiempo'));
        receive({ type: 'error', code: 'QUOTA', retryAfter: 45000 });
        for (let i = 0; i < 10; i++) assert(!a.submit('Muéstrame el tiempo'));
        assert.equal(attempts, 1);
        assert.match(a.state.message, /45 s/);
        time += 45000;
        assert.equal(attempts, 1, 'no automatic replay when the delay expires');
        assert(a.submit('Muéstrame el tiempo')); assert.equal(attempts, 2);
    } finally { a.close(); }
});

test('the assistant IPC queue stops at 24 unacknowledged sends and closes once', async () => {
    const { connect } = require('../../native/javi-carlab/assistant-client');
    const { EventEmitter } = require('node:events');
    const peer = new EventEmitter(), callbacks = [], events = [];
    let killed = 0;
    Object.assign(peer, { connected: true, stdout: { resume() {} }, stderr: { resume() {} },
        send(message, ack) { if (message.op === 'start') ack(); else callbacks.push(ack); },
        kill() { killed++; this.signalCode = 'SIGTERM'; this.emit('exit'); } });
    const connection = connect({}, ev => events.push(ev), null, { fork: () => peer });
    try {
        await settle();
        for (let i = 0; i < 24; i++) assert(connection.send({ op: 'pcm', data: 'AA==' }));
        assert.equal(connection.send({ op: 'pcm', data: 'AA==' }), false);
        assert.equal(callbacks.length, 24);
        callbacks.forEach(cb => cb(new Error('closed')));
        assert.deepEqual(events, [{ type: 'error', code: 'NETWORK_BACKPRESSURE' }]);
        assert.equal(killed, 1);
    } finally { connection.close(); }
});

test('unexpected provider values fail as protocol errors without throwing', () => {
    for (const value of [null, [], 1]) {
        assert.deepEqual(protocol.events('openai', value), [{ type: 'error', code: 'PROTOCOL' }]);
    }
    for (const value of [{ toolCall: { functionCalls: [null] } }, { serverContent: { modelTurn: { parts: {} } } }]) {
        assert.deepEqual(protocol.events('gemini', value), [{ type: 'error', code: 'PROTOCOL' }]);
    }
});

test('provider protocols carry voices, text and audio separately, and do not label connection as audible sound', () => {
    const c = { provider: 'openai', voice: 'cedar', audio: true, key: fakeKey };
    assert.equal(protocol.setup(c).session.audio.output.voice, 'cedar');
    assert.deepEqual(protocol.setup(Object.assign({}, c, { audio: false })).session.output_modalities, ['text']);
    assert.equal(protocol.setup({ provider: 'gemini', voice: 'Kore' }).setup.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, 'Kore');
    assert.equal(protocol.events('openai', { type: 'response.function_call_arguments.done', call_id: '1', name: 'x', arguments: '{' })[0].args, null);
    assert.equal(protocol.events('gemini', { toolCall: { functionCalls: [{ id: '2', name: 'get_vehicle_status', args: {} }] } })[0].name, 'get_vehicle_status');
    const openAiTools = protocol.setup(c).session.tools;
    const geminiTools = protocol.setup({ provider: 'gemini', voice: 'Kore' }).setup.tools[0].functionDeclarations;
    for (const name of ['get_vehicle_comfort', 'find_chargers', 'set_arrival_charge', 'set_guidance_display', 'set_hv_preconditioning']) {
        assert(openAiTools.some(t => t.name === name));
        assert(geminiTools.some(t => t.name === name));
    }
});

test('real WebSocket transport completes OpenAI tool round only after response.done and rejects duplicates', async () => {
    const server = new WS.Server({ port: 0, host: '127.0.0.1' }); await new Promise((r) => server.on('listening', r));
    const messages = [], events = []; let peer;
    server.on('connection', (socket) => { peer = socket; socket.on('message', (b) => messages.push(JSON.parse(String(b)))); });
    class LocalSocket extends WS { constructor(_url, options) { super('ws://127.0.0.1:' + server.address().port, Object.assign({}, options, { headers: {} })); } }
    const session = start({ provider: 'openai', voice: 'marin', key: fakeKey }, (e) => events.push(e), { WebSocket: LocalSocket });
    try {
        await until(() => messages.length === 1); peer.send(JSON.stringify({ type: 'session.updated' })); await until(() => events.length === 1);
        session.text('Pon Onda Cero'); await until(() => messages.length === 3);
        const call = { type: 'response.function_call_arguments.done', call_id: 'a', name: 'set_radio_station', arguments: JSON.stringify({ station: 'Onda Cero' }) };
        peer.send(JSON.stringify(call)); peer.send(JSON.stringify(call)); await until(() => events.some((e) => e.type === 'tool'));
        session.result('a', { status: 'confirmed' }); await until(() => messages.length === 4);
        assert.equal(messages.filter((m) => m.type === 'response.create').length, 1);
        const roundDone = JSON.stringify({ type: 'response.done', response: { status: 'completed', id: 'tool-round' } });
        peer.send(roundDone); await until(() => messages.length === 5);
        peer.send(roundDone);
        assert.equal(messages[4].type, 'response.create'); assert.equal(events.filter((e) => e.type === 'tool').length, 1);
        peer.send(JSON.stringify({ type: 'response.output_text.delta', delta: 'Emisora confirmada' }));
        peer.send(JSON.stringify({ type: 'response.done', response: { status: 'completed', id: 'final-round' } }));
        await until(() => events.some((e) => e.type === 'turn'));
        assert(events.some(e => e.text === 'Emisora confirmada'));
    } finally { session.close(); if (peer) peer.terminate(); await new Promise((r) => server.close(r)); }
});

test('radio assistant awaits playback and does not invent stations', async () => {
    const { createRadioUI } = require('../../native/javi-carlab/radio-ui');
    const station = { id: 'onda-cero', name: 'Onda Cero', groups: ['popular'], streams: ['https://radio.example/live'] };
    let changed;
    const radio = createRadioUI({ radioCatalog: () => [station], radioPlayer: {
        play(s, callback) { assert.equal(s, station); changed = callback; },
        stop() {}
    } });
    try {
        await new Promise(resolve => setImmediate(resolve));
        radio.update(Date.now(), true);
        let done = false;
        const job = radio.playNamed('Onda Cero', () => true).then(result => { done = true; return result; });
        changed('reconnecting');
        await Promise.resolve();
        assert(!done);
        changed('playing');
        assert.equal((await job).status, 'confirmed');
        assert.equal((await radio.playNamed('Inventada', () => true)).status, 'not_found');
    } finally { await radio.close(); }
});

test('settings key editor masks secrets and saving/back never restores its draft', async () => {
    const { createNavigationUI } = require('../../native/javi-carlab/navigation-ui');
    const { controls } = require('../../native/javi-carlab/navigation-panels');
    const { Recorder } = require('./software-renderer');
    const config = createConfig(), a = createAssistant({ config }, async () => ({})), ui = createNavigationUI({}, () => {});
    await a.ready; ui.assistant = a;
    try {
        ui.activate('settings'); ui.activate('assistant:settings'); ui.activate('assistant:key');
        for (const letter of fakeKey) ui.activate('assistant:char:' + letter);
        assert.equal(ui.state.assistantEditor.draft, fakeKey);
        const cv = new Recorder(1960, 520), labels = [], dots = [];
        cv.text = (s) => labels.push(s);
        const circle = cv.circle.bind(cv);
        cv.circle = (x, y, radius, color) => { if (radius === 3.2) dots.push(x); return circle(x, y, radius, color); };
        controls(cv, ui, { theme: 'night', state: 'inactive' });
        assert(!labels.some((s) => s.includes(fakeKey))); assert.equal(dots.length, 8);
        assert(!labels.some(label => label.includes('este dispositivo')));
        const layout = require('../../native/javi-carlab/navigation-layout');
        const panel = layout.panel(ui.state), keyboard = layout.keyboardBounds();
        const keys = ui.state.buttons.filter(b => b.id.startsWith('assistant:char:'));
        assert(panel.y + panel.h < keyboard.y && keys.length > 0);
        assert(keys.every(b => b.y >= keyboard.y && b.y + b.h <= keyboard.y + keyboard.h));
        ui.activate('assistant:save'); await until(() => !a.state.saving);
        assert.equal(ui.state.assistantEditor, null); assert.equal(a.state.config.configured.openai, true);
        ui.activate('assistant:provider:gemini'); await until(() => !a.state.saving);
        assert.equal(a.state.config.provider, 'gemini');
        labels.length = 0;
        controls(cv, ui, { theme: 'night', state: 'inactive' });
        assert(labels.includes('OpenAI') && labels.includes('Gemini'));
        assert(labels.includes('Introducir clave'));
        ui.activate('assistant:provider:openai'); await until(() => !a.state.saving);
        assert.equal(a.state.config.provider, 'openai');
        assert.equal(a.state.config.configured.openai, true);
        ui.activate('back'); assert.notEqual(ui.state.panel, 'assistant-edit');
    } finally { ui.close(); a.close(); }
});

test('Gemini WebSocket setup, transcription and tool responses use the expected wire contract', async () => {
    const server = new WS.Server({ port: 0, host: '127.0.0.1' }); await new Promise((r) => server.on('listening', r));
    let peer; const messages = [], events = [];
    server.on('connection', (s) => { peer = s; s.on('message', (b) => messages.push(JSON.parse(String(b)))); });
    class LocalSocket extends WS { constructor() { super('ws://127.0.0.1:' + server.address().port); } }
    const session = start({ provider: 'gemini', voice: 'Kore', key: fakeKey, audio: true }, (e) => events.push(e), { WebSocket: LocalSocket });
    try {
        await until(() => messages.length === 1); assert.equal(messages[0].setup.model, 'models/gemini-4-live');
        assert.equal(messages[0].setup.generationConfig.thinkingConfig, undefined);
        assert.equal(messages[0].setup.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, 'Kore');
        peer.send(JSON.stringify({ setupComplete: {} })); await until(() => events.length === 1);
        session.text('Muéstrame el tiempo'); await until(() => messages.length === 2);
        peer.send(JSON.stringify({ toolCall: { functionCalls: [{ id: 'g1', name: 'show_drivehub_card', args: { card: 'weather' } }] } }));
        await until(() => events.some((e) => e.type === 'tool'));
        peer.send(JSON.stringify({ serverContent: { turnComplete: true, outputTranscription: { text: 'Aquí tienes el tiempo.' } } }));
        await until(() => events.some(e => e.text === 'Aquí tienes el tiempo.'));
        assert.equal(events.filter(e => e.type === 'turn').length, 0);
        assert.equal(session.text('Otra petición'), false);
        session.result('g1', { status: 'shown' });
        await until(() => messages.length === 3); assert.equal(messages[2].toolResponse.functionResponses[0].response.status, 'shown');
        await until(() => events.some((e) => e.type === 'turn'));
        assert.equal(events.filter(e => e.type === 'turn').length, 1);
        assert(session.text('Siguiente consulta'));
        await until(() => messages.length === 4);
        const pcm = Buffer.from([1, 0, 2, 0]);
        peer.send(JSON.stringify({ serverContent: { modelTurn: { parts: [
            { inlineData: { mimeType: 'audio/pcm;rate=24000', data: pcm.toString('base64') } }
        ] }, turnComplete: true } }));
        await until(() => events.some(e => e.type === 'audio'));
        assert.equal(events.find(e => e.type === 'audio').data, pcm.toString('base64'));
    } finally { session.close(); if (peer) peer.terminate(); await new Promise((r) => server.close(r)); }
});

for (const provider of ['openai', 'gemini']) {
    test(provider + ' live streams through a response and restarts the turn after speech interrupts', async () => {
        const server = new WS.Server({ port: 0, host: '127.0.0.1' });
        await new Promise(resolve => server.on('listening', resolve));
        const sent = [], received = [];
        let peer;
        server.on('connection', socket => {
            peer = socket;
            peer.on('message', data => sent.push(JSON.parse(String(data))));
        });
        class LocalSocket extends WS { constructor() { super('ws://127.0.0.1:' + server.address().port); } }
        const openai = provider === 'openai';
        const bytes = Buffer.alloc(480, 1);
        const pcm = bytes.toString('base64');
        const session = start({ provider, voice: openai ? 'cedar' : 'Kore', key: fakeKey, audio: true, live: true },
            event => received.push(event), { WebSocket: LocalSocket });
        const send = value => peer.send(JSON.stringify(value));
        const speech = (started) => send(openai ? { type: 'input_audio_buffer.speech_' + (started ? 'started' : 'stopped') }
            : { voiceActivity: { type: started ? 'ACTIVITY_START' : 'ACTIVITY_END' } });
        const response = id => { if (openai) send({ type: 'response.created', response: { id } }); };
        const audio = (id, data = pcm) => send(openai ? { type: 'response.output_audio.delta', response_id: id,
            item_id: 'a1', content_index: 0, delta: data }
            : { serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data } }] } } });
        try {
            await until(() => sent.length === 1);
            if (openai) assert.equal(sent[0].session.audio.input.turn_detection.interrupt_response, true);
            else assert.equal(sent[0].setup.realtimeInputConfig.activityHandling, 'START_OF_ACTIVITY_INTERRUPTS');
            send(openai ? { type: 'session.updated' } : { setupComplete: {} });
            await until(() => received.length === 1);
            assert(session.beginAudio());
            session.audio(bytes);
            speech(true); speech(false); response('r1'); audio('r1');
            await until(() => received.some(e => e.type === 'audio'));
            session.audio(bytes);
            await until(() => sent.length === 3);
            sent.slice(1).forEach(message => assert.equal(openai ? message.audio : message.realtimeInput.audio.data, pcm));

            speech(true);
            if (!openai) send({ serverContent: { interrupted: true, turnComplete: true } });
            const stale = Buffer.alloc(480, 2).toString('base64');
            audio('r1', stale);
            speech(false);
            if (openai) {
                audio('r1', stale);
                send({ type: 'response.done', response: { status: 'cancelled', id: 'r1' } });
            }
            response('r2');
            if (openai) {
                audio('r1', stale);
                send({ type: 'response.output_audio_transcript.delta', response_id: 'r1', delta: 'cancelled' });
            }
            audio('r2');
            send(openai ? { type: 'response.done', response: { status: 'completed', id: 'r2' } }
                : { serverContent: { turnComplete: true } });
            await until(() => received.some(e => e.type === 'turn'));
            assert.deepEqual(received.map(event => event.type),
                ['ready', 'speech-start', 'speech-end', 'audio', 'speech-start', 'speech-end', 'audio', 'turn']);
            assert.deepEqual(received.filter(event => event.type === 'audio').map(event => event.data), [pcm, pcm]);
            if (openai) {
                session.truncate('a1', 0, 10);
                await until(() => sent.length === 4);
                assert.deepEqual(sent[3], { type: 'conversation.item.truncate', item_id: 'a1', content_index: 0, audio_end_ms: 10 });
            }
        } finally { session.close(); if (peer) peer.terminate(); await new Promise(resolve => server.close(resolve)); }
    });
}

test('Gemini suppresses the interrupted turn until its final marker while input continues', async () => {
    const server = new WS.Server({ port: 0, host: '127.0.0.1' });
    await new Promise(resolve => server.on('listening', resolve));
    const sent = [], received = [];
    let peer;
    server.on('connection', socket => {
        peer = socket;
        peer.on('message', data => sent.push(JSON.parse(String(data))));
    });
    class LocalSocket extends WS { constructor() { super('ws://127.0.0.1:' + server.address().port); } }
    const session = start({ provider: 'gemini', voice: 'Kore', key: fakeKey, audio: true, live: true },
        event => received.push(event), { WebSocket: LocalSocket });
    const send = value => peer.send(JSON.stringify(value));
    function audio(data) {
        send({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data } }] } } });
    }
    const original = Buffer.alloc(480, 1).toString('base64');
    const interrupted = Buffer.alloc(480, 2).toString('base64');
    const fresh = Buffer.alloc(480, 3).toString('base64');
    try {
        await until(() => sent.length === 1);
        send({ setupComplete: {} });
        await until(() => received.length === 1);
        assert(session.beginAudio());
        audio(original);
        await until(() => received.some(event => event.type === 'audio'));
        send({ serverContent: { interrupted: true } });
        await until(() => received.some(event => event.type === 'interrupt'));
        session.audio(Buffer.alloc(480));
        await until(() => sent.length === 2);
        audio(interrupted);
        send({ serverContent: { interimInputTranscription: { text: 'sigo hablando' } } });
        send({ voiceActivity: { type: 'ACTIVITY_END' } });
        send({ serverContent: { turnComplete: true } });
        audio(fresh);
        send({ serverContent: { turnComplete: true } });
        await until(() => received.some(event => event.data === fresh) && received.at(-1).type === 'turn');
        assert.deepEqual(received.map(event => event.type),
            ['ready', 'audio', 'interrupt', 'input-activity', 'speech-end', 'audio', 'turn']);
        assert.deepEqual(received.find(event => event.type === 'input-activity'), { type: 'input-activity' });
        assert.deepEqual(received.filter(event => event.type === 'audio').map(event => event.data), [original, fresh]);

        audio(original);
        await until(() => received.filter(event => event.data === original).length === 2);
        send({ serverContent: { interrupted: true, turnComplete: true } });
        audio(fresh);
        send({ serverContent: { turnComplete: true } });
        await until(() => received.filter(event => event.data === fresh).length === 2 && received.at(-1).type === 'turn');
        assert.deepEqual(received.slice(-4).map(event => event.type), ['audio', 'interrupt', 'audio', 'turn']);
    } finally { session.close(); if (peer) peer.terminate(); await new Promise(resolve => server.close(resolve)); }
});

test('live voice stops on hiding and an unavailable MGU microphone never opens a cloud session', async () => {
    const config = createConfig(); await config.ready; await config.update({ key: fakeKey });
    let receives, audioEvents, peers = 0, audioClosed = 0; const sent = [];
    const options = { config, assistantConnect(c, cb) { receives = cb; peers++; return { send(m) { sent.push(m); return true; }, close() {} }; } };
    const unavailable = createAssistant(options, async () => ({})); await unavailable.ready; unavailable.setVisible(true);
    assert.equal(unavailable.listen(), false); assert.equal(peers, 0);
    assert.match(unavailable.state.message, /micrófono.*BMWLauncher/i);
    assert.match(unavailable.state.message, /no está disponible/);
    assert(!unavailable.state.message.startsWith('OpenAI'));
    assert.equal(unavailable.toggleVoice(), false); assert.equal(peers, 0); unavailable.close();
    const a = createAssistant(Object.assign({}, options, { assistantAudio: { capture: { command: 'fixture' }, playback: {} },
        assistantAudioFactory(o, cb) { audioEvents = cb; return { listen() { cb({ type: 'capture-ready' }); }, pcm() {}, finish() {}, close() { audioClosed++; } }; } }), async () => ({}));
    await a.ready; a.setVisible(true); assert(a.listen()); receives({ type: 'ready' }); assert.equal(a.state.status, 'listening');
    audioEvents({ type: 'capture', data: 'AA==' }); assert.equal(sent[sent.length - 1].op, 'pcm');
    receives({ type: 'speech-end' }); assert.equal(a.state.status, 'thinking');
    a.setVisible(false); assert.equal(audioClosed, 1); a.close();
});

test('settings are reachable by touch and the knob can select voices without exposing a key', async () => {
    const { createNavigationUI } = require('../../native/javi-carlab/navigation-ui');
    const { controls } = require('../../native/javi-carlab/navigation-panels');
    const { Recorder } = require('./software-renderer');
    const a = createAssistant({}, async () => ({})), ui = createNavigationUI({}, () => {}); await a.ready; ui.assistant = a;
    const nav = { state: 'inactive', points: [], theme: 'night' };
    try {
        ui.update(nav, {}, true); ui.activate('settings');
        const layout = require('../../native/javi-carlab/navigation-layout');
        const box = layout.settingsBounds(ui.state), swipeX = box.x + 35;
        const row = layout.settingsItems.find(item => item.ids && item.ids.includes('assistant:settings'));
        const startY = box.y + box.h - 18;
        const endY = startY - layout.settingsScroll(ui.state, row.top - 8) / 2;
        for (let swipe = 0; swipe < 2; swipe++) {
            ui.touch('down', swipeX, startY); ui.touch('move', swipeX, endY); ui.touch('up', swipeX, endY);
        }
        controls(new Recorder(1960, 520), ui, nav);
        let button = ui.state.buttons.find((b) => b.id === 'assistant:settings'); assert(button && !button.disabled);
        ui.touch('down', button.x + 8, button.y + 8); ui.touch('up', button.x + 8, button.y + 8);
        assert.equal(ui.state.panel, 'assistant-settings'); ui.activate('assistant:voice'); controls(new Recorder(1960, 520), ui, nav);
        ui.state.focus = 'assistant:voice:marin'; ui.controller({ knob: 10, press: 0, tilt: 0 }); ui.controller({ knob: 11, press: 0, tilt: 0 });
        assert.equal(ui.state.focus, 'assistant:voice:cedar'); ui.controller({ knob: 11, press: 1, tilt: 0 }); ui.controller({ knob: 11, press: 0, tilt: 0 });
        await until(() => !a.state.saving); assert.equal(a.state.config.voices.openai, 'cedar');
    } finally { ui.close(); a.close(); }
});

test('private import rejects Android ciphertext and imports explicit plaintext only outside the project', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'bmw-assistant-import-'));
    const { main } = require('../../tools/Importar-Asistente');
    try {
        const source = path.join(root, 'export.json'), destination = path.join(root, 'private');
        const geminiKey = 'AQ.' + fakeKey;
        await fs.writeFile(source, JSON.stringify({ provider: 'gemini', keys: { gemini: geminiKey }, voices: { gemini: 'Kore' } }));
        await main(source, destination); const config = createConfig(destination); await config.ready; assert.equal(config.credentials().key, geminiKey);
        await fs.writeFile(source, JSON.stringify({ keys: { openai: geminiKey } })); await assert.rejects(main(source, destination));
        await fs.writeFile(source, JSON.stringify({ keys: { openai: 'base64/encrypted==' } })); await assert.rejects(main(source, destination));
        await assert.rejects(main(source, path.resolve('assistant-private')));
    } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('closing audio reaps a converter and microphone that ignore graceful termination', async () => {
    const { EventEmitter } = require('node:events'), { PassThrough } = require('node:stream');
    const { createAudio } = require('../../native/javi-carlab/assistant-audio');
    const peers = [], events = [];
    function spawn() {
        const peer = new EventEmitter(); peer.exitCode = null;
        peer.stdin = new PassThrough(); peer.stdout = new PassThrough(); peer.stderr = new PassThrough(); peer.signals = [];
        peer.kill = (signal) => { peer.signals.push(signal || 'SIGTERM'); if (signal === 'SIGKILL') { peer.exitCode = 1; peer.emit('close', 1); } };
        peers.push(peer); return peer;
    }
    const audio = createAudio({ ffmpeg: 'fixture', playback: { command: 'fixture', args: [] }, capture: { command: 'fixture', args: [] } },
        (e) => events.push(e), { spawn });
    audio.pcm(Buffer.alloc(4800).toString('base64')); audio.listen(); audio.close();
    await until(() => peers.every((p) => p.exitCode !== null));
    assert.equal(peers.length, 2); assert(peers.every((p) => p.signals.includes('SIGKILL')));
    assert(!events.some((e) => e.type === 'capture-end'));
});

test('resetting the voice output after an error reopens its converter without replacing the microphone', t => {
    const { EventEmitter } = require('node:events'), { PassThrough } = require('node:stream');
    const { createAudio } = require('../../native/javi-carlab/assistant-audio');
    const peers = [], events = [];
    function spawn(command) {
        const peer = Object.assign(new EventEmitter(), { command, exitCode: null,
            stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough() });
        peer.kill = () => { peer.exitCode = 0; setImmediate(() => peer.emit('close', 0)); };
        peers.push(peer);
        return peer;
    }
    const audio = createAudio({ ffmpeg: 'converter', playback: { command: 'output', args: [] },
        capture: { command: 'capture', args: [] } }, event => events.push(event), { spawn });
    t.after(() => audio.close());
    audio.listen();
    peers[0].stdout.write(Buffer.alloc(480));
    audio.pcm('AAAA');
    peers[1].emit('error', new Error('test output failure'));
    assert(events.some(event => event.type === 'audio-status' && event.failed));
    audio.pcm('AQEB');
    assert.deepEqual(peers.map(peer => peer.command), ['capture', 'converter']);
    peers[0].stdout.write(Buffer.alloc(480));
    assert.equal(events.filter(event => event.type === 'capture').length, 2);
    audio.resetOutput();
    audio.pcm('AgIC');
    assert.deepEqual(peers.map(peer => peer.command), ['capture', 'converter', 'converter']);
    assert.deepEqual(peers[2].stdin.read(), Buffer.from('AgIC', 'base64'));
    assert.equal(peers[0].exitCode, null);
    assert(!events.some(event => event.type === 'capture-end'));
});

test('assistant waits for BMW media focus before opening PCM and releases it when stopped', async () => {
    const { EventEmitter } = require('node:events'), { PassThrough } = require('node:stream');
    const { createAudio } = require('../../native/javi-carlab/assistant-audio');
    const peers = [], events = []; let allowFocus, released = 0;
    function spawn(command) {
        const peer = new EventEmitter(); peer.command = command; peer.exitCode = null;
        peer.stdin = new PassThrough(); peer.stdout = new PassThrough(); peer.stderr = new PassThrough();
        peer.kill = () => { peer.exitCode = 0; peer.emit('close', 0); };
        peers.push(peer); return peer;
    }
    const audio = createAudio({ ffmpeg: 'converter', playback: { command: 'output', args: [], handshake: true, bmwFocus: true,
        createFocus: () => ({ start: () => new Promise((resolve) => { allowFocus = resolve; }), close: () => { released++; } }) } },
        (event) => events.push(event), { spawn });
    try {
        audio.pcm(Buffer.alloc(4800).toString('base64'));
        peers[0].stdout.write(Buffer.alloc(3840));
        assert.deepEqual(peers.map((p) => p.command), ['converter']);
        assert.equal(events.some((e) => e.failed), false);
        allowFocus(); await settle();
        assert.deepEqual(peers.map((p) => p.command), ['converter', 'output']);
        peers[1].stdout.write('ready\n');
        assert.equal(events.some((e) => e.failed), false);
        audio.close(); assert.equal(released, 1);
    } finally { audio.close(); }
});
