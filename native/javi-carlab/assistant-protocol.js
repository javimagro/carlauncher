'use strict';

const { providers } = require('./assistant-config');
const { tools, instructions } = require('./assistant-tools');
function connection(config) {
    if (config.provider === 'openai') return { url: 'wss://api.openai.com/v1/realtime?model=' + providers.openai.model,
        headers: { Authorization: 'Bearer ' + config.key } };
    return { url: 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=' + encodeURIComponent(config.key), headers: {} };
}
function setup(config) {
    if (config.provider === 'openai') return { type: 'session.update', session: {
        type: 'realtime', model: providers.openai.model, instructions, tools, tool_choice: 'auto',
        output_modalities: [config.audio ? 'audio' : 'text'],
        audio: { input: { format: { type: 'audio/pcm', rate: 24000 }, turn_detection: config.live ? {
            type: 'server_vad', silence_duration_ms: 750, create_response: true, interrupt_response: true
        } : null },
            output: { format: { type: 'audio/pcm', rate: 24000 }, voice: config.voice } }
    } };
    return { setup: { model: 'models/' + providers.gemini.model,
        generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: config.voice } } } },
        systemInstruction: { parts: [{ text: instructions }] }, outputAudioTranscription: {}, inputAudioTranscription: {},
        realtimeInputConfig: config.live
            ? { automaticActivityDetection: { silenceDurationMs: 750 }, activityHandling: 'START_OF_ACTIVITY_INTERRUPTS' }
            : { automaticActivityDetection: { disabled: true } },
        tools: [{ functionDeclarations: tools.map((t) => ({ name: t.name, description: t.description,
            parameters: { type: 'object', properties: t.parameters.properties, required: t.parameters.required } })) }] } };
}
function textInput(provider, text) {
    return provider === 'openai' ? [{ type: 'conversation.item.create', item: { type: 'message', role: 'user', content: [{ type: 'input_text', text }] } }, { type: 'response.create' }] :
        [{ clientContent: { turns: [{ role: 'user', parts: [{ text }] }], turnComplete: true } }];
}
function toolResult(provider, id, name, result) {
    return provider === 'openai' ? [{ type: 'conversation.item.create', item: { type: 'function_call_output', call_id: id, output: JSON.stringify(result) } }] :
        [{ toolResponse: { functionResponses: [{ id, name, response: result }] } }];
}
function providerError(error, fallback) {
    const code = error && error.code, type = error && (error.type || error.status);
    if (code === 'credit_balance_exhausted') return 'CREDIT_BALANCE';
    if (code === 429 || type === 'insufficient_quota' || type === 'RESOURCE_EXHAUSTED' || code === 'rate_limit_exceeded') return 'QUOTA';
    const apiKeyInvalid = Array.isArray(error && error.details) && error.details.some((detail) => detail && detail.reason === 'API_KEY_INVALID');
    if (code === 401 || code === 403 || code === 'invalid_api_key' || type === 'UNAUTHENTICATED' || type === 'PERMISSION_DENIED' || apiKeyInvalid) return 'AUTH';
    if (code === 'model_not_found' || type === 'NOT_FOUND') return 'MODEL';
    return fallback;
}

function events(provider, message) {
    const out = [];
    if (!message || typeof message !== 'object' || Array.isArray(message)) return [{ type: 'error', code: 'PROTOCOL' }];
    if (message.error) return [{ type: 'error', code: providerError(message.error, 'PROVIDER_ERROR') }];
    if (provider === 'openai') {
        if (message.type === 'session.updated') out.push({ type: 'ready' });
        if (message.type === 'input_audio_buffer.speech_started') out.push({ type: 'speech-start' });
        if (message.type === 'input_audio_buffer.speech_stopped') out.push({ type: 'speech-end' });
        if (message.type === 'response.created' && message.response && typeof message.response.id === 'string')
            out.push({ type: 'response-start', responseId: message.response.id });
        const responseId = message.response_id;
        if (['response.output_text.delta', 'response.output_audio_transcript.delta'].includes(message.type))
            out.push({ type: 'text', text: message.delta, responseId });
        if (message.type === 'response.output_audio.delta')
            out.push({ type: 'audio', data: message.delta, rate: 24000, item: message.item_id, index: message.content_index, responseId });
        if (message.type === 'response.function_call_arguments.done') {
            let args; try { args = JSON.parse(message.arguments); } catch (_) { args = null; }
            out.push({ type: 'tool', id: message.call_id, name: message.name, args, responseId });
        }
        if (message.type === 'response.done') {
            const response = message.response;
            const id = response && response.id;
            if (response && response.status === 'failed') out.push({ type: 'error',
                code: providerError(response.status_details && response.status_details.error, 'RESPONSE_FAILED'), responseId: id });
            else if (response && response.status === 'cancelled') out.push({ type: 'interrupt', responseId: id });
            else out.push({ type: 'turn', responseId: id });
        }
    } else {
        if (message.setupComplete || message.setup_complete) out.push({ type: 'ready' });
        if (message.voiceActivity && message.voiceActivity.type === 'ACTIVITY_START') out.push({ type: 'speech-start' });
        if (message.voiceActivity && message.voiceActivity.type === 'ACTIVITY_END') out.push({ type: 'speech-end' });
        const content = message.serverContent || {};
        const interim = content.interimInputTranscription;
        if (interim && typeof interim.text === 'string' && interim.text.trim()) out.push({ type: 'input-activity' });
        if (content.interrupted) return out.concat({ type: 'interrupt', turnComplete: content.turnComplete === true });
        if (content.outputTranscription && content.outputTranscription.text) out.push({ type: 'text', text: content.outputTranscription.text });
        if (content.inputTranscription && content.inputTranscription.text) out.push({ type: 'input', text: content.inputTranscription.text });
        const parts = content.modelTurn && content.modelTurn.parts || [];
        if (!Array.isArray(parts)) return [{ type: 'error', code: 'PROTOCOL' }];
        parts.slice(0, 32).forEach((p) => {
            if (p && p.inlineData && /^audio\/pcm(;rate=24000)?$/.test(p.inlineData.mimeType)) out.push({ type: 'audio', data: p.inlineData.data, rate: 24000 });
            // Audio transcription is canonical; model text may duplicate it or contain internal reasoning.
        });
        const calls = message.toolCall && message.toolCall.functionCalls || [];
        if (!Array.isArray(calls)) return [{ type: 'error', code: 'PROTOCOL' }];
        if (calls.length > 8) return [{ type: 'error', code: 'TOOL_LIMIT' }];
        if (calls.some(c => !c || typeof c !== 'object')) return [{ type: 'error', code: 'PROTOCOL' }];
        calls.forEach((c) => out.push({ type: 'tool', id: c.id, name: c.name, args: c.args }));
        if (message.toolCallCancellation) out.push({ type: 'cancel', ids: message.toolCallCancellation.ids || [] });
        if (content.turnComplete) out.push({ type: 'turn' });
        if (message.goAway) out.push({ type: 'error', code: 'SESSION_EXPIRED' });
    }
    return out;
}
module.exports = { connection, setup, textInput, toolResult, events };
