'use strict';

const stateEvent = 0x4d520102;

function climateClient(RenderClient) {
    return class extends RenderClient {
        _event(type, payload) {
            if (type !== stateEvent) return super._event(type, payload);
            if (payload.length < 12) return;
            // Both climate builds append a single coverage flag for the
            // launcher layer. The official frame and all other events use
            // the installed renderer client's own decoder.
            if (payload.length === 16 && payload.readUInt32LE(0) === 1 && payload.readUInt32LE(12) <= 1) {
                this.emit('state', { mode: 'layer', onScreen: !!payload.readUInt32LE(4),
                    front: !!payload.readUInt32LE(8), covered: !!payload.readUInt32LE(12) });
                return;
            }
            return super._event(type, payload);
        }
    };
}

module.exports = { climateClient };
