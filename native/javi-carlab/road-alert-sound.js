'use strict';
const fs = require('fs');
const path = require('path');
const { isolatedAudio } = require('./assistant-audio');

// Both original cues are PCM16 mono at 24 kHz. The shared player requests
// ordinary BMW media focus and drains the confirmed sink before releasing it.
function createChime(options, launch) {
    const cache = {};
    let audio, epoch = 0, pending = false, finishTimer, deadline, ready = false, finishing = false;
    function stop() {
        epoch++;
        clearTimeout(finishTimer); clearTimeout(deadline);
        const old = audio;
        audio = null; pending = ready = finishing = false;
        if (old) old.close();
    }
    function play(warning) {
        if (!options || !options.playback || pending || finishing || (audio && !ready)) return false;
        const name = warning ? 'radar_speed_warning.wav' : 'radar_bell.wav', token = epoch;
        pending = true;
        function send(error, wav) {
            if (token !== epoch) return;
            pending = false;
            if (error || wav.length < 44 || wav.length > 96044 || wav.toString('ascii', 36, 40) !== 'data' ||
                wav.readUInt32LE(24) !== 24000 || wav.readUInt16LE(22) !== 1 || wav.readUInt16LE(34) !== 16) return;
            cache[name] = wav;
            if (!audio) {
                try {
                    audio = (launch || isolatedAudio)({ ffmpeg: options.ffmpeg,
                        playback: Object.assign({}, options.playback, { drain: true }) }, event => {
                        if (token !== epoch) return;
                        if (event.failed || event.finished || event.type === 'audio-error') stop();
                        else if (event.type === 'audio-status' && event.ready) ready = true;
                    });
                } catch (_) { stop(); return; }
            }
            audio.pcm(wav.slice(44).toString('base64'));
            clearTimeout(finishTimer); clearTimeout(deadline);
            finishTimer = setTimeout(() => {
                if (audio) { finishing = true; audio.finish(); }
            }, warning ? 1400 : 20);
            deadline = setTimeout(stop, 4500);
        }
        if (cache[name]) send(null, cache[name]);
        else fs.readFile(path.join(__dirname, name), send);
        return true;
    }
    return { play, stop };
}
module.exports = { createChime };
