'use strict';

const { providers, validKey } = require('./assistant-config');
function action(ui, id, show, invalidate) {
    const s = ui.state, assistant = ui.assistant;
    if (!assistant || id.indexOf('assistant:') !== 0) return false;
    const name = id.slice(10), a = assistant.state;
    if (name !== 'remove') s.confirmKeyRemoval = false;
    if (name === 'settings') show('assistant-settings');
    else if (name === 'provider') assistant.configure({ provider: a.config.provider === 'openai' ? 'gemini' : 'openai' });
    else if (name === 'voice') { s.assistantVoiceOffset = 0; show('assistant-voices'); }
    else if (name.indexOf('voice:') === 0) { assistant.configure({ voice: name.slice(6) }); s.stack.pop(); s.panel = 'assistant-settings'; s.focus = -1; }
    else if (name === 'voices-up') s.assistantVoiceOffset = Math.max(0, (s.assistantVoiceOffset || 0) - 4);
    else if (name === 'voices-down') s.assistantVoiceOffset = Math.min(providers[a.config.provider].voices.length - 4, (s.assistantVoiceOffset || 0) + 4);
    else if (name === 'preview') assistant.previewVoice();
    else if (name === 'key') {
        s.assistantEditor = { draft: '', numbers: false, caps: true };
        show('assistant-edit');
    } else if (name === 'remove') {
        if (s.confirmKeyRemoval) { s.confirmKeyRemoval = false; assistant.configure({ key: '' }); }
        else s.confirmKeyRemoval = true;
    } else if (s.assistantEditor) {
        const edit = s.assistantEditor;
        if (edit.saving) return true;
        edit.error = '';
        if (name === 'erase') edit.draft = edit.draft.slice(0, -1);
        else if (name === 'clear') edit.draft = '';
        else if (name === 'numbers') edit.numbers = !edit.numbers;
        else if (name === 'caps') edit.caps = !edit.caps;
        else if (name.indexOf('char:') === 0 && edit.draft.length < 2048) edit.draft += name.slice(5);
        else if (name === 'save') {
            if (!validKey(edit.draft, a.config.provider)) { edit.error = 'La clave está incompleta o contiene caracteres no válidos'; return true; }
            function complete(ok) {
                if (s.assistantEditor !== edit) return;
                edit.saving = false;
                if (ok) {
                    edit.draft = ''; s.assistantEditor = null;
                    if (s.panel === 'assistant-edit') {
                        s.stack.pop(); s.panel = 'assistant-settings'; s.focus = -1;
                    } else s.stack = s.stack.filter((entry) => entry.panel !== 'assistant-edit');
                } else edit.error = a.message || 'No se pudo completar. Puedes volver a intentarlo.';
                if (invalidate) invalidate();
            }
            edit.saving = true;
            Promise.resolve(assistant.configure({ key: edit.draft })).then(complete, () => complete(false));
        }
    }
    return true;
}
function draw(surface) {
    const { ui, x, y, w, p, text, wrap, button } = surface, s = ui.state, a = ui.assistant.state;
    const busy = a.loading || a.saving, provider = providers[a.config.provider];
    if (s.panel === 'assistant-settings') {
        const configured = a.config.configured[a.config.provider], left = x + 28;
        text('Proveedor y modelo', left, y + 95, 17, p.secondary);
        button('assistant:provider', provider.label + ' · ' + provider.model, left - 17, y + 103, w - 39, 50,
            { option: 'start', disabled: busy });
        text('Clave API', left, y + 188, 17, p.secondary);
        button('assistant:key', configured ? 'Sustituir clave' : 'Introducir clave', left - 17, y + 196, w - 176, 50,
            { option: 'start', next: true, disabled: busy });
        button('assistant:remove', s.confirmKeyRemoval ? 'Confirmar' : 'Borrar', x + w - 142, y + 196, 114, 50,
            { option: true, size: 18, disabled: busy || !configured });
        text('Voz del asistente · generada por IA', left, y + 281, 17, p.secondary);
        button('assistant:voice', a.config.voices[a.config.provider], left - 17, y + 289, w - 176, 50,
            { option: 'start', next: true, disabled: busy });
        button('assistant:preview', 'Oír voz', x + w - 142, y + 289, 114, 50,
            { option: true, size: 18, disabled: busy || a.busy || !configured });
        const feedback = a.config.error || (a.busy ? 'Preparando la muestra de voz…' : '');
        if (feedback) wrap(feedback, left, y + 375, w - 56, 18, a.config.error ? p.danger : p.secondary, 2);
    } else if (s.panel === 'assistant-voices') {
        const offset = s.assistantVoiceOffset || 0;
        text(provider.label, x + 28, y + 95, 17, p.secondary);
        provider.voices.slice(offset, offset + 4).forEach((voice, i) => {
            const selected = voice === a.config.voices[a.config.provider];
            button('assistant:voice:' + voice, voice, x + 11, y + 106 + i * 57, w - 39, 48,
                { option: 'start', primary: selected, disabled: busy });
            if (selected) text('Seleccionada', x + w - 144, y + 136 + i * 57, 16, p.secondary);
        });
        button('assistant:voices-up', 'Anterior', x + 20, y + 354, 150, 48,
            { option: true, size: 18, disabled: !offset });
        button('assistant:voices-down', 'Siguiente', x + w - 170, y + 354, 150, 48,
            { option: true, size: 18, disabled: offset + 4 >= provider.voices.length });
    } else if (s.panel === 'assistant-edit') {
        const edit = s.assistantEditor;
        if (!edit) return;
        text(edit.error || 'Se guarda solo en este dispositivo', x + 20, y + 87, 18, edit.error ? p.danger : p.secondary, w - 40);
        text(edit.draft ? '********' : 'Introduce la clave', x + 20, y + 124, 22, p.text, w - 45);
        const rows = edit.numbers ? ['1234567890-_', '@.:/+=!?(),', '[]{}#%&*;'] : ['qwertyuiop', 'asdfghjklñ', 'zxcvbnm'];
        const kw = (w - 40) / Math.max.apply(null, rows.map(row => row.length));
        rows.forEach((row, i) => {
            const letters = (edit.caps ? row.toUpperCase() : row).split('');
            letters.forEach((letter, j) => button('assistant:char:' + letter, letter, x + 20 + j * kw, y + 147 + i * 53, kw - 5, 46));
        });
        const actionWidth = (w - 64) / 4;
        [['assistant:caps', edit.caps ? 'abc' : 'ABC'], ['assistant:numbers', edit.numbers ? 'Letras' : '123'],
            ['assistant:erase', 'Borrar'], ['assistant:clear', 'Vaciar']].forEach(([id, label], index) =>
            button(id, label, x + 20 + index * (actionWidth + 8), y + 309, actionWidth, 44, { option: true }));
        button('assistant:save', edit.saving ? 'Guardando…' : 'Guardar clave', x + 20, y + 365, w - 40, 50,
            { option: true, primary: true, disabled: busy || edit.saving || !validKey(edit.draft, a.config.provider) });
    }
}

const indicatorStyles = {
    connecting: ['Conectando…', '#8B79D1', '#C9B9FF'],
    processing: ['Preparando respuesta…', '#8B79D1', '#C9B9FF'],
    listening: ['Escuchando…', '#F28C28', '#FFB15B'],
    speaking: ['Respondiendo…', '#258CCF', '#65C6E9']
};
function drawIndicator(cv, state, x, y, now, palette) {
    const style = indicatorStyles[state.indicator];
    if (!style) return;
    const phase = now / 750, wave = (Math.sin(phase * Math.PI) + 1) / 2;
    cv.circle(x, y, 38, palette.control);
    if (state.indicator === 'connecting') {
        cv.circle(x, y, 19, palette.line);
        cv.circle(x, y, 16, palette.control);
        cv.circle(x + Math.cos(phase * Math.PI) * 17.5, y + Math.sin(phase * Math.PI) * 17.5, 5, style[2]);
        cv.circle(x, y, 6, style[1]);
    } else {
        const width = 26 + wave * 22, offset = (wave - .5) * 18;
        cv.roundRect(x + offset - width / 2, y - width * .36, width, width * .72, width / 2, style[1]);
        cv.circle(x - offset, y, 7 + (1 - wave) * 7, style[2]);
    }
    cv.roundRect(x - 94, y + 47, 188, 28, 7, palette.surface);
    cv.text(style[0], x, y + 66, 15, palette.text, { align: 'center' });
}
module.exports = { action, draw, drawIndicator };
