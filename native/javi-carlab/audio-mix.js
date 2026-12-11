'use strict';

const { sources } = require('./audio-policy');

const frameBytes = 4;
const block = 3840; // 20 ms of PCM16LE stereo at 48 kHz.
const outputGain = 1.30;
const peak = 32767, knee = 24576;
const peakSlope = (peak - knee) / (peak * outputGain - knee);
const limit = { radio: 8 * block, tv: 8 * block, assistant: 45 * block, radar: 12 * block };

function createQueue(name) {
    let chunks = [], bytes = 0, offset = 0;
    function clear() { chunks = []; bytes = offset = 0; }
    function skip(length, output) {
        let written = 0;
        while (length > 0) {
            const head = chunks[0], count = Math.min(head.length - offset, length);
            if (output) head.copy(output, written, offset, offset + count);
            bytes -= count;
            length -= count;
            written += count;
            offset += count;
            if (offset === head.length) { chunks.shift(); offset = 0; }
        }
        return written;
    }
    return {
        clear,
        size: () => bytes,
        push(chunk) {
            if (chunk.length > limit[name] * 2) return false;
            chunks.push(chunk); bytes += chunk.length;
            if (bytes <= limit[name]) return true;
            if (name === 'assistant' || name === 'radar') return false;
            // Keep the most recent complete stereo frames of live media.
            skip(Math.ceil((bytes - limit[name]) / frameBytes) * frameBytes);
            return true;
        },
        take(output) {
            return skip(Math.min(block, bytes - bytes % frameBytes), output);
        }
    };
}

function createMix() {
    const queues = new Map(), buffers = new Map();
    for (const name of sources) {
        queues.set(name, createQueue(name));
        buffers.set(name, Buffer.alloc(block));
    }
    let policy = { output: false, media: 0, assistant: false, radar: false };
    let gain = 0, snapshot = {};
    function allowed(name) {
        if (name === 'radar' || name === 'assistant') return policy.output && policy[name];
        return policy.output && policy.media > 0;
    }
    function render() {
        if (!policy.output) return null;
        const voice = queues.get('assistant'), radar = queues.get('radar');
        const foreground = voice.size() >= frameBytes && allowed('assistant') ? 'assistant' :
            radar.size() >= frameBytes && allowed('radar') ? 'radar' : null;
        const media = queues.get('tv').size() >= frameBytes ? 'tv' : 'radio';
        const mediaBuffer = buffers.get(media), foregroundBuffer = buffers.get(foreground);
        const mediaBytes = allowed(media) ? queues.get(media).take(mediaBuffer) : 0;
        const voiceBytes = foreground ? queues.get(foreground).take(foregroundBuffer) : 0;
        // A retiring source may still produce PCM briefly after a card change.
        queues.get(media === 'tv' ? 'radio' : 'tv').clear();
        if (!mediaBytes && !voiceBytes) return null;
        const out = Buffer.alloc(block);
        const target = foreground === 'assistant' ? 0 : foreground === 'radar' ? Math.min(policy.media, 0.25) : policy.media;
        // Attack within one block, release more gently. Calls and microphone
        // close the gate immediately and discard all queued entertainment.
        if (target < gain) gain = target;
        const step = (target - gain) / (block / 2 * 5);
        const foregroundGain = foreground === 'radar' && mediaBytes ? 0.75 : 1;
        for (let i = 0; i < block; i += 2) {
            gain += step;
            const sample = (i < mediaBytes ? mediaBuffer.readInt16LE(i) * gain : 0) +
                (i < voiceBytes ? foregroundBuffer.readInt16LE(i) * foregroundGain : 0);
            const boosted = sample * outputGain;
            const magnitude = Math.abs(boosted);
            // Preserve gain through ordinary levels and compress the highest
            // peaks into PCM headroom without changing the mix proportions.
            const limited = magnitude > knee ?
                Math.sign(boosted) * Math.min(peak, knee + (magnitude - knee) * peakSlope) : boosted;
            out.writeInt16LE(Math.round(limited), i);
        }
        snapshot = { media, mediaFrames: mediaBytes / frameBytes, foreground, target };
        return out;
    }
    return {
        update(state) {
            policy = state;
            for (const [name, queue] of queues) if (!allowed(name)) queue.clear();
            if (!policy.output || policy.media === 0) gain = 0;
        },
        push(name, chunk) { return !allowed(name) || queues.get(name).push(chunk); },
        remove(name) { queues.get(name).clear(); },
        size(name) { return queues.get(name).size(); },
        render,
        snapshot: () => snapshot
    };
}

module.exports = { createMix, block };
