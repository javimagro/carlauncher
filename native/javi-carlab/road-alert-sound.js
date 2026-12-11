'use strict';
const fs = require('fs');
const path = require('path');
const { isolatedAudio } = require('./assistant-audio');

// Both original cues are PCM16 mono at 24 kHz. The shared player requests
// ordinary BMW media focus and drains the confirmed sink before releasing it.
function createChime(options, launch) {
    const cache = {};
    let audio, done, epoch = 0, deadline;
    function finish(result) {
        epoch++;
        clearTimeout(deadline);
        const old = audio, settled = done;
        audio = done = null;
        if (old) old.close();
        if (settled && result) settled(result);
    }
    function play(warning, complete) {
        if (!options || !options.playback || done || typeof complete !== 'function') return false;
        const name = warning ? 'radar_speed_warning.wav' : 'radar_bell.wav', token = epoch;
        done = complete;
        deadline = setTimeout(() => finish('timeout'), 4500);
        function send(error, wav) {
            if (token !== epoch) return;
            if (error || wav.length < 44 || wav.length > 96044 || wav.toString('ascii', 36, 40) !== 'data' ||
                wav.readUInt32LE(24) !== 24000 || wav.readUInt16LE(22) !== 1 || wav.readUInt16LE(34) !== 16) {
                finish('waveform'); return;
            }
            cache[name] = wav;
            try {
                audio = (launch || isolatedAudio)({ ffmpeg: options.ffmpeg,
                    playback: Object.assign({}, options.playback, { drain: true }) }, event => {
                    if (token !== epoch) return;
                    if (event.failed || event.type === 'audio-error') finish('output');
                    else if (event.finished) finish('delivered');
                });
                audio.pcm(wav.slice(44).toString('base64'));
                if (token === epoch) audio.finish();
            } catch (_) { finish('worker'); }
        }
        if (cache[name]) send(null, cache[name]);
        else fs.readFile(path.join(__dirname, name), send);
        return true;
    }
    return { play, stop() { finish(); } };
}
module.exports = { createChime };
