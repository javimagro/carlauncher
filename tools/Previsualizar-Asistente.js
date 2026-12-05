'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { Recorder, play } = require('../emulator/split/software-renderer');
const { Canvas } = require('../native/javi-carlab/vendor/kit_canvas');
const { drawHome } = require('../native/javi-carlab/drivehub-view');
const { height, width, viewport } = require('../native/javi-carlab/drivehub-state');
const layout = require('../native/javi-carlab/navigation-layout');
const { createNavigationUI } = require('../native/javi-carlab/navigation-ui');
const { createAssistant } = require('../native/javi-carlab/assistant');
const output = path.resolve('dist/assistant-preview', height === 572 ? 'tall' : '.'); fs.mkdirSync(output, { recursive: true });
async function main() {
    const ui = createNavigationUI({}, () => {}), assistant = createAssistant({}, async () => ({}));
    await assistant.ready; ui.assistant = assistant;
    await new Promise((resolve) => require('../native/javi-carlab/navigation-icons').preload(resolve));
    try {
        const nav = { state: 'active', points: [], destinations: [], segments: [], theme: 'night',
            instruction: { kind: 'intersection', direction: 'LEFT', road: 'Avenida de la Paz', metres: 320 } };
        const data = { navigationUi: ui, navigation: nav, telemetry: [], diagnostics: false, home: 'ready',
            energy: [{ label: 'Ahora' }, { label: 'En la parada' }, { label: 'Tras recarga' }, { label: 'En destino' }] };
        const references = {};
        const scenarios = ['settings', 'assistant-settings', 'assistant', 'assistant-edit', 'assistant-voices', 'assistant-save-error', 'assistant-saving', 'map-active'];
        for (const theme of ['day', 'night']) for (const panel of scenarios) {
            const active = panel === 'map-active';
            const shownPanel = active ? 'none' : panel.indexOf('assistant-sav') === 0 ? 'assistant-edit' : panel;
            Object.assign(ui.state, { panel: shownPanel, theme, nav });
            nav.theme = theme;
            ui.state.assistantEditor = { kind: 'key', draft: 'fake_value_for_masking_only', caps: true, numbers: false };
            if (panel === 'assistant-save-error') ui.state.assistantEditor.error = 'No se pudo guardar. Puedes volver a intentarlo.';
            if (panel === 'assistant-saving') ui.state.assistantEditor.saving = true;
            assistant.state.input = 'Pon Onda Cero'; assistant.state.answer = 'La radio BMW ha confirmado Onda Cero.'; assistant.state.message = '';
            assistant.state.config.configured.openai = true;
            const cv = new Recorder(width, height), canvas = new Canvas(width, height);
            drawHome(cv, { selected: 0, article: 0 }, 0, data, {}, 1000); play(cv.words(), canvas);
            const reference = references[theme];
            if (!reference) references[theme] = new Uint8Array(canvas.d);
            else {
                const bounds = active ? layout.eta() : layout.panel(ui.state);
                for (let y = 0; y < height; y++) {
                    // The ETA card's shadow extends 10 pixels below its bounds.
                    const start = y >= bounds.y + bounds.h + (active ? 10 : 0) ? y * width : y * width + viewport.x;
                    const end = (y + 1) * width;
                    assert.equal(Buffer.compare(canvas.d.subarray(start * 4, end * 4), reference.subarray(start * 4, end * 4)), 0,
                        panel + ' ' + theme + ' · fila ' + y);
                }
            }
            fs.writeFileSync(path.join(output, theme + '-' + panel + '.png'), canvas.png(6));
        }
        console.log('16 capturas simuladas; DriveHub y franja inferior sin cambios. Clave enmascarada. ' + output);
    } finally { ui.close(); assistant.close(); }
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
