'use strict';

const sources = ['radio', 'tv', 'assistant', 'radar'];

function createAudioPolicy(publish) {
    const state = { visible: false, callOverlay: false, call: null, navigation: null,
        assistant: false, projected: false, projectionSpeech: null, projectionMedia: null, guiding: false, nativeSample: false,
        programme: 'radio' };
    let last;

    function snapshot() {
        const call = state.callOverlay || state.call === true;
        const voice = state.navigation === true || state.projectionSpeech === true;
        const projectionAudio = state.projected && state.projectionMedia === true;
        const foreground = state.visible && !call && !state.nativeSample && !projectionAudio;
        return {
            output: foreground,
            programme: state.programme,
            navigation: voice,
            media: foreground && !state.assistant ? (voice ? 0.25 : 1) : 0,
            assistant: foreground && !voice,
            // A native speech channel that we cannot observe must not be
            // inferred from a route or a visible turn instruction.
            radar: foreground && !state.projected && !state.assistant && !voice &&
                (state.navigation !== null || !state.guiding)
        };
    }

    return {
        update(values) {
            Object.assign(state, values);
            const next = snapshot();
            if (!last || Object.keys(next).some(key => next[key] !== last[key])) {
                last = next;
                publish(next);
            }
            return next;
        },
        snapshot
    };
}

module.exports = { createAudioPolicy, sources };
