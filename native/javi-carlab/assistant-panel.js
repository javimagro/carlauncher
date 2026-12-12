'use strict';

const { providers, validKey } = require('./assistant-config');
const voicesPerPage = 5;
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
    else if (name === 'voices-up') s.assistantVoiceOffset = Math.max(0, (s.assistantVoiceOffset || 0) - voicesPerPage);
    else if (name === 'voices-down') {
        const last = Math.max(0, providers[a.config.provider].voices.length - voicesPerPage);
        s.assistantVoiceOffset = Math.min(last, (s.assistantVoiceOffset || 0) + voicesPerPage);
    }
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
    const { ui, x, y, w, h, p, text, wrap, button, tabs, keyboardSurface, cv } = surface, s = ui.state, a = ui.assistant.state;
    const busy = a.loading || a.saving, provider = providers[a.config.provider];
    if (s.panel === 'assistant-settings') {
        const configured = a.config.configured[a.config.provider], left = x + 28;
        tabs(['openai', 'gemini'].map(id => ['assistant:provider:' + id, providers[id].label, id === a.config.provider, busy]),
            left - 8, y + 68, w - 40);
        text('Clave API', left, y + 159, 17, p.secondary);
        button('assistant:key', configured ? 'Sustituir clave' : 'Introducir clave', left - 17, y + 167, w - 176, 50,
            { option: 'start', next: true, disabled: busy });
        button('assistant:remove', s.confirmKeyRemoval ? 'Confirmar' : 'Borrar', x + w - 142, y + 167, 114, 50,
            { size: 18, disabled: busy || !configured });
        text('Voz del asistente · generada por IA', left, y + 247, 17, p.secondary);
        button('assistant:voice', a.config.voices[a.config.provider], left - 17, y + 255, w - 176, 50,
            { option: 'start', next: true, disabled: busy });
        button('assistant:preview', 'Oír voz', x + w - 142, y + 255, 114, 50,
            { size: 18, disabled: busy || a.busy || !configured });
        const feedback = a.config.error || (a.busy ? 'Preparando la muestra de voz…' : '');
        if (feedback) wrap(feedback, left, y + 341, w - 56, 18, a.config.error ? p.danger : p.secondary, 2);
    } else if (s.panel === 'assistant-voices') {
        const offset = s.assistantVoiceOffset || 0, page = provider.voices.slice(offset, offset + voicesPerPage);
        const actionsHeight = 48, actionsY = y + h - actionsHeight - 18;
        const listTop = y + 63, listHeight = actionsY - listTop - 16;
        const rowLeft = x + 20, rowWidth = w - 40, rowGap = 9;
        const rowHeight = Math.floor((listHeight - 22 - (voicesPerPage - 1) * rowGap) / voicesPerPage);
        cv.strokeRoundRect(x + 11, listTop, w - 22, listHeight, 11, 1, p.line);
        page.forEach((voice, i) => {
            const selected = voice === a.config.voices[a.config.provider];
            const rowTop = listTop + 11 + i * (rowHeight + rowGap);
            if (selected) cv.strokeRoundRect(rowLeft, rowTop, rowWidth, rowHeight, 9, 3, p.accent);
            button('assistant:voice:' + voice, voice, rowLeft, rowTop, rowWidth, rowHeight,
                { option: 'start', primary: selected, disabled: busy });
        });
        button('assistant:voices-up', 'Anterior', rowLeft, actionsY, 150, actionsHeight,
            { size: 18, disabled: !offset });
        button('assistant:voices-down', 'Siguiente', x + w - 170, actionsY, 150, actionsHeight,
            { size: 18, disabled: offset + voicesPerPage >= provider.voices.length });
    } else if (s.panel === 'assistant-edit') {
        const edit = s.assistantEditor;
        if (!edit) return;
        cv.roundRect(x + 20, y + 76, w - 199, 48, 10, p.ground);
        cv.strokeRoundRect(x + 20, y + 76, w - 199, 48, 10, 1, p.line);
        if (edit.draft) {
            for (let i = 0; i < 8; i++) cv.circle(x + 38 + i * 12, y + 100, 3.2, p.text);
        } else text('Introduce la clave', x + 34, y + 108, 22, p.secondary, w - 220);
        button('assistant:save', edit.saving ? 'Guardando…' : 'Guardar', x + w - 168, y + 76, 148, 48,
            { primary: true, disabled: busy || edit.saving || !validKey(edit.draft, a.config.provider) });
        if (edit.error) text(edit.error, x + 20, y + 150, 17, p.danger, w - 40);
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
