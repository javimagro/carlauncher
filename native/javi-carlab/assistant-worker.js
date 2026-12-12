'use strict';

// The only process that holds a cloud connection. Credentials arrive over IPC, never argv.
const WebSocket = require('./vendor/ws');
const protocol = require('./assistant-protocol');
const { validKey, providers } = require('./assistant-config');
const { validArguments } = require('./assistant-tools');
function start(config, emit, dependencies) {
    dependencies = dependencies || {};
    if (!config || !Object.prototype.hasOwnProperty.call(providers, config.provider) || !validKey(config.key, config.provider) || !providers[config.provider].voices.includes(config.voice)) throw new Error('CONFIG');
    const connect = protocol.connection(config), WS = dependencies.WebSocket || WebSocket;
    const socket = new WS(connect.url, { headers: connect.headers, lookup: dependencies.lookup,
        handshakeTimeout: 12000, maxPayload: 256 * 1024, perMessageDeflate: false, followRedirects: false });
    let ended = false, ready = false, phase = 'idle', responseEnded = false, hadTools = false, count = 0, idle, timeout;
    const openaiLive = config.live && config.provider === 'openai';
    let lastResponseId, openaiResponseId = null, discardingGeminiTurn = false;
    const pending = new Map(), seen = new Set();
    function close() {
        if (ended) return; ended = true; clearTimeout(idle); clearTimeout(timeout); pending.clear();
        socket.terminate();
    }
    function fail(code, retryAfter) { if (!ended) { emit({ type: 'error', code, retryAfter }); close(); } }
    function touch() { clearTimeout(idle); idle = setTimeout(() => fail('IDLE_TIMEOUT'), 120000); }
    function send(event) {
        if (ended || socket.readyState !== WS.OPEN) return false;
        if (socket.bufferedAmount > 256 * 1024) { fail('NETWORK_BACKPRESSURE'); return false; }
        try { socket.send(JSON.stringify(event), (error) => { if (error) fail('NETWORK'); }); return true; }
        catch (_) { fail('NETWORK'); return false; }
    }
    function complete() {
        if (phase !== 'waiting' || !responseEnded || pending.size) return;
        responseEnded = false;
        if (config.provider === 'openai' && hadTools) { hadTools = false; send({ type: 'response.create' }); }
        else { phase = config.live ? 'listening' : 'idle'; hadTools = false; count = 0; emit({ type: 'turn' }); }
    }
    function interrupt(event) {
        pending.clear(); responseEnded = hadTools = false; count = 0;
        phase = event.type === 'speech-start' ? 'recording' : 'listening';
        emit(event);
    }
    socket.on('open', () => send(protocol.setup(config)));
    socket.on('error', (error) => {
        const code = error.code || '';
        if (/^(?:ENOTFOUND|ENODATA|EAI_AGAIN|ESERVFAIL)$/.test(code)) fail('DNS');
        else if (/^(?:ERR_TLS_|CERT_|UNABLE_TO_|SELF_SIGNED_|DEPTH_ZERO_)/.test(code)) fail('TLS');
        else if (/^UPLINK/.test(code)) fail('UPLINK');
        else fail('NETWORK');
    });
    socket.on('unexpected-response', (_, response) => {
        const code = response.statusCode;
        const header = response.headers && response.headers['retry-after'];
        const retryAfter = typeof header === 'string' && /^\d{1,9}$/.test(header) ? Number(header) * 1000 :
            typeof header === 'string' && header.length <= 60 ? Date.parse(header) - Date.now() : undefined;
        response.resume();
        fail(code === 401 || code === 403 ? 'AUTH' : code === 429 ? 'QUOTA' : 'HTTP_' + code,
            Number.isFinite(retryAfter) && retryAfter >= 0 ? retryAfter : undefined);
    });
    socket.on('close', () => fail('DISCONNECTED'));
    socket.on('message', (bytes) => {
        if (ended) return;
        let message; try { message = JSON.parse(String(bytes)); } catch (_) { fail('PROTOCOL'); return; }
        touch();
        for (const event of protocol.events(config.provider, message)) {
            if (ended) break;
            if (event.type === 'response-start') {
                if (openaiLive && phase === 'waiting') openaiResponseId = event.responseId;
                continue;
            }
            if (openaiLive && typeof event.responseId === 'string' && event.responseId !== openaiResponseId) continue;
            if (event.type === 'error') { fail(event.code); break; }
            if (event.type === 'ready') {
                if (!ready) { ready = true; clearTimeout(timeout); emit(event); }
                continue;
            }
            if (phase === 'idle') continue;
            if (event.type === 'input-activity') {
                if (config.live) emit(event);
                continue;
            }
            if (config.live) {
                if (event.type === 'speech-start') {
                    if (openaiLive) openaiResponseId = null;
                    if (phase !== 'recording') interrupt(event);
                    continue;
                }
                if (event.type === 'speech-end') { phase = 'waiting'; emit(event); continue; }
                if (event.type === 'interrupt') {
                    if (config.provider === 'gemini') {
                        if (!discardingGeminiTurn && phase !== 'recording') interrupt(event);
                        discardingGeminiTurn = !event.turnComplete;
                    }
                    continue;
                }
                // The completion marker still belongs to the interrupted turn.
                if (discardingGeminiTurn && event.type !== 'input') {
                    if (event.type === 'turn') discardingGeminiTurn = false;
                    continue;
                }
                if (config.provider === 'gemini' && phase === 'listening' &&
                    (event.type === 'audio' || event.type === 'tool' || event.type === 'text')) phase = 'waiting';
            }
            if (phase !== 'waiting' && event.type !== 'input' && event.type !== 'interrupt') continue;
            if (event.type === 'tool') {
                if (typeof event.id !== 'string' || event.id.length > 200 || !event.id) { fail('PROTOCOL'); break; }
                if (seen.has(event.id)) continue;
                if (++count > 32 || seen.size >= 128) { fail('TOOL_LIMIT'); break; }
                seen.add(event.id); pending.set(event.id, event.name); hadTools = true;
                if (!validArguments(event.name, event.args)) result(event.id, { status: 'error', message: 'Herramienta o argumentos no válidos' });
                else emit(event);
            } else if (event.type === 'turn') {
                if (typeof event.responseId === 'string') {
                    if (lastResponseId === event.responseId) continue;
                    lastResponseId = event.responseId;
                    if (openaiLive) openaiResponseId = null;
                }
                responseEnded = true; complete();
            } else if (event.type === 'cancel') {
                if (!Array.isArray(event.ids)) { fail('PROTOCOL'); break; }
                const ids = event.ids.filter(id => pending.delete(id));
                if (ids.length) emit({ type: 'cancel', ids });
                complete();
            } else if (event.type === 'audio') {
                if (config.audio && typeof event.data === 'string' && event.data.length <= 192000) emit(event);
            } else if (event.type === 'text' || event.type === 'input') {
                if (typeof event.text === 'string') emit({ type: event.type, text: event.text.slice(0, 4000) });
            } else emit(event);
        }
    });
    function result(id, value) {
        if (ended || !pending.has(id)) return;
        const name = pending.get(id); pending.delete(id);
        protocol.toolResult(config.provider, id, name, value).forEach(send); complete();
    }
    timeout = setTimeout(() => fail('SETUP_TIMEOUT'), 15000); touch();
    return { close, result,
        beginAudio() {
            if (!config.live || !ready || ended || phase !== 'idle') return false;
            phase = 'listening'; touch();
            return true;
        },
        text(value) {
            if (config.live || !ready || ended || phase !== 'idle' || typeof value !== 'string' || !value.trim() || value.length > 1000) return false;
            phase = 'waiting'; count = 0; touch(); return protocol.textInput(config.provider, value).every(send);
        },
        audio(bytes) {
            if (!config.live || !ready || ended || phase === 'idle' || !bytes || bytes.length > 48000) return;
            touch();
            const base64 = bytes.toString('base64');
            send(config.provider === 'openai' ? { type: 'input_audio_buffer.append', audio: base64 } :
                { realtimeInput: { audio: { data: base64, mimeType: 'audio/pcm;rate=24000' } } });
        },
        truncate(item, index, audioMs) {
            if (!config.live || config.provider !== 'openai' || !ready || ended ||
                typeof item !== 'string' || !item || item.length > 200 ||
                !Number.isInteger(index) || index < 0 || !Number.isInteger(audioMs) || audioMs < 0) return;
            send({ type: 'conversation.item.truncate', item_id: item, content_index: index, audio_end_ms: audioMs });
        }
    };
}
if (require.main === module) {
    let session, outgoing = 0;
    const emit = (message) => {
        if (!process.connected) return;
        if (++outgoing > 32) { if (session) session.close(); process.exit(1); return; }
        process.send(message, () => { outgoing--; });
    };
    process.on('message', (m) => {
        try {
            if (m.op === 'start' && !session) session = start(m.config, emit, { lookup: m.uplink ? require('./drivehub-network').lookupForUplink() : undefined });
            else if (m.op === 'text' && session) session.text(m.text);
            else if (m.op === 'result' && session) session.result(m.id, m.result);
            else if (m.op === 'listen' && session) session.beginAudio();
            else if (m.op === 'pcm' && session && typeof m.data === 'string' && m.data.length <= 64000) session.audio(Buffer.from(m.data, 'base64'));
            else if (m.op === 'truncate' && session) session.truncate(m.item, m.index, m.audioMs);
            else if (m.op === 'close') { if (session) session.close(); process.exit(0); }
        } catch (_) { emit({ type: 'error', code: 'WORKER' }); if (session) session.close(); process.exitCode = 1; }
    });
    process.on('disconnect', () => { if (session) session.close(); process.exit(0); });
}
module.exports = { start };
