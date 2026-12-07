'use strict';

const stateEvent = 0x4d520102;

function climateClient(RenderClient) {
    return class extends RenderClient {
        _event(type, payload) {
            if (type !== stateEvent) return super._event(type, payload);
            if (payload.length < 12) return;
            // Both climate builds append flags for the
            // launcher layer. The official frame and all other events use
            // the installed renderer client's own decoder.
            if (payload.length === 16 && payload.readUInt32LE(0) === 1 &&
                payload.readUInt32LE(4) <= 1 && payload.readUInt32LE(8) <= 1 && payload.readUInt32LE(12) <= 3) {
                const flags = payload.readUInt32LE(12);
                if (flags & 2) this.emit('native-climate-touch');
                this.emit('state', { mode: 'layer', onScreen: !!payload.readUInt32LE(4),
                    front: !!payload.readUInt32LE(8), covered: !!(flags & 1) });
                return;
            }
            return super._event(type, payload);
        }
    };
}

module.exports = { climateClient };
