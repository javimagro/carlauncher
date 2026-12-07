'use strict';

// These are BMW preferences, not a second maneuver renderer or a HUD takeover.
const settings = [
    ['junction3dViewInKombiEnabled', 'Cruces 3D en el cuadro'],
    ['visualizationInKombiNonNaviEnabled', 'Guiado con otros contenidos del cuadro'],
    ['additionalInformationEnabled', 'Información adicional de navegación'],
    ['guidingPopupsEnabled', 'Avisos de maniobra BMW'],
    ['signboardPopupsEnabled', 'Carteles de dirección BMW']
];
const types = { NONE: 'Sin maniobra', HIGH_GUIDING: 'Maniobra', JUNCTION_VIEW: 'Cruce 3D', CITY_HIGHWAY_MAP: 'Mapa de cruce/autovía',
    SIGN_POST_INFO: 'Cartel de dirección', SAPA: 'Vista de guiado BMW', TUNNEL: 'Túnel', SCREENSHOT: 'Imagen BMW', NOTIFY: 'Aviso BMW' };
function validate(value) {
    if (value === undefined) return true; // Compatible with the previous OAP.
    if (!value || typeof value.available !== 'boolean' || !value.options || !value.hud || !Array.isArray(value.views) || value.views.length > 16) return false;
    if (!settings.every((s) => value.options[s[0]] === null || typeof value.options[s[0]] === 'boolean')) return false;
    if (value.options.voiceGuidanceEnabled !== undefined && ![true, false, null].includes(value.options.voiceGuidanceEnabled)) return false;
    if (![true, false, null].includes(value.hud.ready) || ![true, false, null].includes(value.hud.mapSelected) ||
        value.hud.layout !== null && (typeof value.hud.layout !== 'string' || value.hud.layout.length > 64)) return false;
    return value.views.every((v) => v && typeof v.id === 'string' && v.id.length <= 128 && ['IC', 'HUD'].includes(v.target) &&
        (v.type === null || Object.prototype.hasOwnProperty.call(types, v.type)) && typeof v.preview === 'boolean' && typeof v.consistent === 'boolean');
}
function settingError(code) {
    const errors = { BMW_GUIDANCE_SETTING_REJECTED: 'BMW no ha confirmado el cambio. Conserva su ajuste actual.',
        BMW_GUIDANCE_SETTING_UNAVAILABLE: 'Este ajuste no está disponible en BMW.' };
    return errors[code] || 'No se pudo confirmar el ajuste. Revisa la conexión.';
}
module.exports = { settings, types, validate, settingError };
