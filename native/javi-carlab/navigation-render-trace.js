'use strict';

function microseconds() {
    const time = process.hrtime();
    return time[0] * 1000000 + Math.floor(time[1] / 1000);
}

function createNavigationRenderTrace(report, now = microseconds) {
    let frames = [];

    function flush() {
        if (!frames.length) return;
        const batch = frames;
        frames = [];
        report(batch);
    }

    function complete(frame, built, result, bytes) {
        const submitted = now();
        // A socket write can queue the frame and return false. Keep the
        // client's response separate from native reception and presentation.
        frames.push([frame.started, frame.mapUs, built, submitted, bytes, result === true ? 1 : result === false ? 0 : null]);
        if (frames.length >= 64 || submitted - frames[0][0] >= 1000000) flush();
    }

    return { now, complete, flush };
}

module.exports = { createNavigationRenderTrace };
