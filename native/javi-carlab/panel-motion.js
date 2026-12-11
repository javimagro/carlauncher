'use strict';

// Animate in the placement's logical coordinates, including software previews.
function offset(cv, dx, dy) {
    if (!dx && !dy) return cv;
    const points = (list) => list.map(([x, y]) => [x + dx, y + dy]);
    return new Proxy(cv, {
        get(target, name) {
            const draw = target[name];
            if (typeof draw !== 'function') return draw;
            switch (name) {
            case 'text': case 'image': case 'video':
                return (value, x, y, ...rest) => draw.call(target, value, x + dx, y + dy, ...rest);
            case 'polyline': case 'triangle': case 'quad': case 'triangleStrip':
                return (vertices, ...rest) => draw.call(target, points(vertices), ...rest);
            case 'line':
                return (x, y, ex, ey, ...rest) => draw.call(target, x + dx, y + dy, ex + dx, ey + dy, ...rest);
            case 'arc': case 'card': case 'circle': case 'fillRect': case 'roundRect': case 'strokeRoundRect':
                return (x, y, ...rest) => draw.call(target, x + dx, y + dy, ...rest);
            default: return draw.bind(target);
            }
        }
    });
}
const ease = t => t * t * (3 - 2 * t);
const progress = (at, now, duration) => Math.max(0, Math.min(1, (now - at) / duration));
function reveal(duration) {
    let desired = false, from = 0, at, running = false;
    function value(now) {
        if (!running) return Number(desired);
        const t = progress(at, now, duration);
        if (t >= 1) running = false;
        return from + (Number(desired) - from) * ease(t);
    }
    return {
        update(visible, now) {
            if (visible !== desired) { from = value(now); at = now; desired = visible; running = true; }
            return value(now);
        },
        moving: () => running,
        reset() { desired = false; from = 0; at = undefined; running = false; }
    };
}

function panels(duration) {
    let current, previous, at;
    return {
        update(next, now) {
            if (current && current.key !== next.key) {
                const reverse = previous && previous.key === next.key;
                at = reverse ? now - (1 - progress(at, now, duration)) * duration : now;
                previous = current;
            }
            current = next;
            if (!previous) return null;
            const t = progress(at, now, duration);
            if (t >= 1) { previous = undefined; return null; }
            return { previous, t: ease(t) };
        },
        moving: () => !!previous,
        holds: picture => [current, previous].some(frame => frame && (frame.state.picture === picture ||
            Object.values(frame.state.placePictures || {}).includes(picture))),
        reset() { current = previous = at = undefined; }
    };
}

module.exports = { offset, reveal, panels };
