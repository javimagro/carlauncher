'use strict';

const { providers, validKey } = require('./assistant-config');
function action(ui, id, show, invalidate) {
    const s = ui.state, assistant = ui.assistant;
    if (!assistant || id.indexOf('assistant:') !== 0) return false;
    const name = id.slice(10), a = assistant.state;
    if (name !== 'remove') s.confirmKeyRemoval = false;
    if (name === 'settings') show('assistant-settings');
    else if (name.indexOf('provider:') === 0) {
        const provider = name.slice('provider:'.length);
        if (providers[provider] && provider !== a.config.provider) assistant.configure({ provider });
    }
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
    const { ui, x, y, w, p, text, wrap, button, tabs, keyboardSurface, cv } = surface, s = ui.state, a = ui.assistant.state;
    const busy = a.loading || a.saving, provider = providers[a.config.provider];
    if (s.panel === 'assistant-settings') {
        tabs(['openai', 'gemini'].map(id => ['assistant:provider:' + id, providers[id].label, id === a.config.provider, busy]),
            x + 20, y + 68, w - 40);
        text(provider.model, x + 20, y + 144, 18, p.secondary, w - 40);
        text('Clave API', x + 20, y + 177, 18, p.secondary);
        button('assistant:key', a.config.configured[a.config.provider] ? 'Configurada · sustituir' : 'Introducir clave', x + 20, y + 188, w - 164, 48, { disabled: busy });
        button('assistant:remove', s.confirmKeyRemoval ? 'Confirmar' : 'Borrar', x + w - 132, y + 188, 112, 48, { disabled: busy || !a.config.configured[a.config.provider] });
        text('Voz del asistente · generada por IA', x + 20, y + 263, 18, p.secondary);
        button('assistant:voice', a.config.voices[a.config.provider], x + 20, y + 274, w - 208, 48, { disabled: busy });
        button('assistant:preview', 'Oír voz', x + w - 176, y + 274, 156, 48, { disabled: busy || a.busy || !a.config.configured[a.config.provider] });
        const feedback = a.config.error || (a.busy ? 'Preparando la muestra de voz…' : '');
        if (feedback) wrap(feedback, x + 20, y + 377, w - 40, 18, a.config.error ? p.danger : p.secondary, 2);
    } else if (s.panel === 'assistant-voices') {
        const offset = s.assistantVoiceOffset || 0;
        text(provider.label + ' · elige una voz', x + 20, y + 88, 20, p.secondary);
        provider.voices.slice(offset, offset + 4).forEach((voice, i) => button('assistant:voice:' + voice, voice,
            x + 20, y + 108 + i * 58, w - 40, 48, { primary: voice === a.config.voices[a.config.provider], disabled: busy }));
        button('assistant:voices-up', 'Anterior', x + 20, y + 353, 200, 48, { disabled: !offset });
        button('assistant:voices-down', 'Siguiente', x + w - 220, y + 353, 200, 48, { disabled: offset + 4 >= provider.voices.length });
    } else if (s.panel === 'assistant-edit') {
        const edit = s.assistantEditor;
        if (!edit) return;
        text(provider.label, x + 20, y + 86, 18, p.secondary, w - 40);
        cv.roundRect(x + 20, y + 96, w - 199, 48, 10, p.ground);
        cv.strokeRoundRect(x + 20, y + 96, w - 199, 48, 10, 1, p.line);
        if (edit.draft) {
            for (let i = 0; i < 8; i++) cv.circle(x + 38 + i * 12, y + 120, 3.2, p.text);
        } else text('Introduce la clave', x + 34, y + 128, 22, p.secondary, w - 220);
        button('assistant:save', edit.saving ? 'Guardando…' : 'Guardar', x + w - 168, y + 96, 148, 48,
            { primary: true, disabled: busy || edit.saving || !validKey(edit.draft, a.config.provider) });
        text(edit.error || 'Se guarda en este dispositivo.', x + 20, y + 170, 17, edit.error ? p.danger : p.secondary, w - 40);
        const rows = edit.numbers ? ['1234567890-_', '@.:/+=!?(),', '[]{}#%&*;'] : ['qwertyuiop', 'asdfghjklñ', 'zxcvbnm'];
        const actions = [['assistant:caps', edit.caps ? 'abc' : 'ABC', 1], ['assistant:numbers', edit.numbers ? 'Letras' : '123', 1],
            ['assistant:clear', 'Vaciar', 1], ['assistant:erase', 'Borrar', 1]];
        keyboardSurface(edit.caps ? rows.map(row => row.toUpperCase()) : rows, actions, 'assistant:char:', edit.saving);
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
