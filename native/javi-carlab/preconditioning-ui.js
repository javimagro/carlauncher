'use strict';

const { preconditioningButton: box } = require('./drivehub-state');
const { preconditioningIcon } = require('./cockpit-view');
const { palettes } = require('./navigation-panels');
const { valid } = require('./preconditioning-model');
const reasons = ['Sin restricciones', 'Autonomía insuficiente', 'El coche está cargando',
    'Autonomía restante insuficiente', 'Autonomía crítica', 'Modo de máxima eficiencia activo'];
const failures = {
    permission: 'BMWLauncher no tiene permiso para cambiar el precalentamiento.',
    'no-response': 'El control de batería BMW no respondió a la orden.',
    service: 'Se perdió la conexión con el control de batería BMW.',
    rejected: 'BMW rechazó la orden de precalentamiento sin indicar el motivo.'
};
function createPreconditioningUI(send, changed, notify = () => {}) {
    let frame, at = 0, sequence = 0, request;
    const prefix = 'hv-' + Date.now().toString(36) + '-';
    function state(now) {
        const available = frame && now - at < 5000 && frame.available && frame.active !== null && frame.mode !== null;
        if (request && now - request.at > 16000) {
            request = null;
            notify('BMWLauncher no ha recibido respuesta del control de precalentamiento.', 'warning', now);
        }
        return { available: !!available, selected: !!(available && (frame.active || frame.mode === 1 || frame.mode === 3)),
            pending: !!request || !!(frame && now - at < 5000 && frame.pending) };
    }
    function setEnabled(enabled, now) {
        const current = state(now);
        if (typeof enabled !== 'boolean') return { status: 'invalid' };
        if (current.pending) return { status: 'busy' };
        if (!current.available) {
            notify('Esperando el estado de preacondicionamiento de BMW', 'info', now);
            return { status: 'unavailable' };
        }
        if (enabled === current.selected) return { status: 'unchanged', selected: current.selected, active: frame.active };
        const command = { id: prefix + (++sequence), op: 'precondition', enabled };
        if (!send || !send(command)) {
            notify('Sin conexión con el control de batería BMW', 'warning', now);
            return { status: 'unavailable' };
        }
        request = { id: command.id, enabled, at: now };
        notify(enabled ? 'Solicitando preacondicionamiento HV…' : 'Desactivando preacondicionamiento HV…', 'info', now);
        return { status: 'requested', enabled };
    }
    return { state,
        receive(value, now) {
            frame = valid(value) ? value : null; at = now;
            if (request && frame && frame.requestId === request.id && frame.result && !frame.pending) {
                const enabled = request.enabled; request = null;
                const outcome = frame.result === 'error' && enabled && frame.restriction > 0 ? 'restricted' : frame.result;
                const labels = { confirmed: enabled ? 'Preacondicionamiento HV solicitado a BMW' : 'Preacondicionamiento HV desactivado',
                    restricted: 'Precalentamiento bloqueado por BMW · ' + (reasons[frame.restriction] || 'Restricción sin identificar'),
                    unavailable: 'BMW no ha enviado un estado válido de la batería para cambiar el precalentamiento.',
                    error: failures[frame.failure] || 'La orden de precalentamiento ha fallado y BMW no ha comunicado la causa.',
                    timeout: 'BMW no ha confirmado el precalentamiento. Comprueba su estado en el menú Carga.' };
                notify(labels[outcome], outcome === 'error' && frame.failure !== 'no-response' ? 'error' :
                    outcome === 'confirmed' ? 'info' : 'warning', now);
            }
            changed();
        },
        setEnabled,
        toggle(now) { setEnabled(!state(now).selected, now); },
        reset() { request = null; frame = null; changed(); }
    };
}
function drawPreconditioning(cv, ui, now) {
    const s = ui ? ui.state(now) : { available: false };
    const p = palettes.night;
    const ink = s.pending ? p.warn : s.selected ? p.accent : s.available ? p.text : p.secondary;
    cv.roundRect(box.x, box.y, box.w, box.h, 8, p.control);
    preconditioningIcon(cv, box.x + 10, box.y + 14, ink, 0.68);
    if (s.pending || s.selected) cv.roundRect(box.x + 20, box.y + 35, 8, 2, 1, ink);
}
module.exports = { createPreconditioningUI, drawPreconditioning };
