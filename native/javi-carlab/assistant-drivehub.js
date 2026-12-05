'use strict';

const { matching } = require('./assistant-tools');
const { cards } = require('./drivehub-state');
function createCommands(context) {
    const { panel, radio, tdt, navigation, data, vehicle, weather, comfort, preconditioning } = context;
    return async (name, args, alive) => {
        if (!alive()) return { status: 'cancelled' };
        if (name === 'set_radio_station') return radio.playNamed(args.station, alive);
        if (name === 'list_radio_stations') return { status: 'ok', stations: radio.allStations().slice(0, 120).map((s) => s.name) };
        if (name === 'set_radio_category') {
            radio.state.filters = args.category === 'all' ? [] : [args.category]; radio.state.index = radio.state.top = 0;
            radio.open(); panel.selectCard(1); return { status: 'shown', category: args.category };
        }
        if (name === 'set_radio_favorite') {
            const found = matching(radio.allStations(), args.station);
            if (found.length !== 1) return { status: found.length ? 'selection_required' : 'not_found', candidates: found.slice(0, 8).map((s) => s.name) };
            if (radio.favorite(found[0]) !== args.enabled) radio.toggleFavorite(found[0]);
            return { status: 'updated', scope: 'Favoritos locales de BMWLauncher', station: found[0].name };
        }
        if (name === 'list_tv_channels' || name === 'play_tv_channel') {
            const status = await tdt.prepareChannels(alive);
            if (!alive()) return { status: 'cancelled' };
            if (status !== 'ready') return { status, message: 'El catálogo TDT todavía no está disponible. Vuelve a intentarlo.' };
            if (name === 'list_tv_channels') return { status: 'ok', channels: tdt.state.channels.slice(0, 100).map((s) => s.name) };
            const candidates = matching(tdt.state.channels, args.channel);
            if (candidates.length !== 1) return { status: candidates.length ? 'selection_required' : 'not_found', candidates: candidates.slice(0, 8).map((s) => s.name) };
            panel.selectCard(cards.findIndex((c) => c.id === 'tdtworld'));
            tdt.playNamed(candidates[0].id); return { status: 'requested', channel: candidates[0].name };
        }
        if (name === 'show_drivehub_card') {
            const i = cards.findIndex((c) => c.id === args.card);
            if (i < 0) return { status: 'error' };
            panel.selectCard(i); return { status: 'shown', card: args.card };
        }
        if (name === 'get_vehicle_status') return { status: 'ok', readings: vehicle(), units: { soc: '%', range: 'km', outside: '°C', batteryTemperature: '°C', speed: 'km/h', power: 'kW' } };
        if (name === 'get_vehicle_comfort') {
            const readings = comfort();
            const available = Object.keys(readings.climate).length || Object.keys(readings.windowMovement).length ||
                Object.keys(readings.windowPosition).length || typeof readings.steeringWheelHeating === 'boolean' ||
                typeof readings.ambientLightingOn === 'boolean';
            return { status: available ? 'ok' : 'unavailable', readings };
        }
        if (name === 'set_hv_preconditioning') return preconditioning.setEnabled(args.enabled, Date.now());
        if (name === 'set_guidance_voice') return navigation.setGuidanceSetting('voiceGuidanceEnabled', args.enabled);
        if (name === 'set_guidance_display') return navigation.setGuidanceSetting(args.setting, args.enabled);
        if (name === 'get_current_location') return { status: vehicle().location ? 'ok' : 'unavailable', position: vehicle().location || null };
        if (name === 'get_navigation_status') {
            const n = navigation.state.nav || {}, c = navigation.state.controls || {};
            const destination = n.state === 'active' && (n.destinations || []).find((d) => d.final);
            return { status: n.state || 'unavailable', routeStatus: n.routeStatus, destinations: n.destinations, destinationsKnown: n.destinationsKnown,
                remaining: destination ? { distanceMetres: destination.metres, durationSeconds: destination.seconds } : null,
                arrivalChargePercent: n.state === 'active' && n.energy ? n.energy.destinationSoc : null,
                nextInstruction: n.state === 'active' ? n.instruction || null : null,
                search: { status: c.status, query: c.query, results: (c.results || []).slice(0, 8).map((r) => ({ name: r.name, distanceMetres: r.metres })) } };
        }
        if (name === 'find_chargers') return navigation.assistantSearch('', true);
        if (name === 'navigate_to' || name === 'search_pois') return navigation.assistantSearch(args.destination || args.query, false);
        if (name === 'get_weather_forecast') return { status: data.weatherStatus, forecast: weather() };
        if (name === 'search_drivehub_news') {
            const candidates = matching((data.news || []).map((a, index) => ({ name: a.title, index, article: a })), args.query);
            if (!candidates.length) return { status: 'not_found', message: 'No hay coincidencias en las noticias descargadas' };
            panel.selectCard(3); panel.setArticleCount(data.news.length, candidates[0].index);
            return { status: 'shown', articles: candidates.slice(0, 5).map((a) => ({ title: a.article.title, summary: a.article.summary, url: a.article.url })) };
        }
        if (name === 'get_bmwlauncher_settings') {
            const n = navigation.state.nav;
            return { status: 'ok', theme: navigation.state.theme, navigation: navigation.state.preferences,
                guidance: n && n.presentation && n.presentation.options };
        }
        if (name === 'set_bmwlauncher_setting') { navigation.setTheme(args.theme); return { status: 'updated', theme: navigation.state.theme }; }
        if (name === 'set_route_preference' || name === 'set_arrival_charge') {
            const key = name === 'set_arrival_charge' ? 'arrival' : args.option;
            const value = name === 'set_arrival_charge' ? args.percent : args.enabled;
            if (!navigation.setRoutePreference(key, value)) return { status: 'unavailable' };
            return { status: 'updated', preference: key, value, scope: 'Próximos cálculos de BMWLauncher' };
        }
        return { status: 'unavailable' };
    };
}
module.exports = { createCommands };
