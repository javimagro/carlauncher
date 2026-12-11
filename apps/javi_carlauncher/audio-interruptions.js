'use strict';

// 036.010.004. Query the AudioManager's current source IDs, not the
// unrelated SOME/IP instance IDs of the TTS sources.
const command = 'org.genivi.am.commandinterface.CommandControl';
const telephony = 'de.bmw.infotainment.connectivity.telephony.ConnectivityAggregator';
const outputs = new Set(['SpeechNavigationTTSSource', 'Navigation', 'ITS_Navi_General',
    'ITS_Navi_Prioritized', 'CarplayNavigation']);
const projectionGuidance = new Set(['AndroidAutoGuidance']);
const projectionVoice = new Set(['AndroidAutoVoice']);
const sampleSources = new Set(['OAPGenericMedia']);
const connecting = new Set([1, 2, 3, 'CS_CONNECTING', 'CS_CONNECTED', 'CS_DISCONNECTING']);
const inactive = new Set([4, 5, 'CS_DISCONNECTED', 'CS_SUSPENDED']);
const activeCalls = new Set([1, 2, 3, 4, 'INCOMING', 'ACTIVE', 'DIALING', 'HELD']);
const ok = result => result && (result.amError === 'E_OK' || result.amError === 0);
const safe = task => Promise.resolve().then(task).catch(() => undefined);

function callState(value) {
    return activeCalls.has(value) ? true : value === 0 || value === 'DISCONNECTED' ? false : null;
}

function navigationSources(result, names = outputs) {
    if (!ok(result) || !Array.isArray(result.listMainSources)) return null;
    const ids = new Set(result.listMainSources.filter(row => row && typeof row.name === 'string' && names.has(row.name.trim()) &&
        Number.isInteger(row.sourceID)).map(row => row.sourceID));
    return ids.size ? ids : null;
}

function navigationState(list, ids) {
    if (!ids || !Array.isArray(list)) return null;
    let unknown = false;
    for (const row of list) {
        if (!row || !Number.isInteger(row.sourceID) ||
            (!Number.isInteger(row.connectionState) && typeof row.connectionState !== 'string')) return null;
        if (!ids.has(row.sourceID)) continue;
        if (connecting.has(row.connectionState)) return true;
        if (!inactive.has(row.connectionState)) unknown = true;
    }
    return unknown ? null : false;
}

function observeInterruptions(builders, emit) {
    const clock = Date.now, expiry = 3000;
    let closed = false, navIds, projectedGuidanceIds, projectedVoiceIds, sampleIds;
    const states = { call: { at: 0, value: null }, navigation: { at: 0, value: null } };
    const cleanup = [];
    function record(key, value) { states[key] = { value, at: clock() }; }
    function publish() {
        if (closed) return;
        const now = clock();
        function recent(key) {
            const sample = states[key];
            return now - sample.at < expiry ? sample.value : null;
        }
        const speech = recent('navigation');
        const report = { state: 'interruptions', call: recent('call'),
            navigation: speech ? speech.navigation : null,
            projectionSpeech: speech ? speech.projectionSpeech : null };
        if (speech && typeof speech.sampleRoute === 'boolean') {
            report.sampleRoute = speech.sampleRoute;
            report.sampleRouteAt = states.navigation.at;
        }
        emit(report);
    }

    async function watch(service, field, key, read, map) {
        const proxy = await builders.buildAndInitTypedProxy(service, '1', { timeoutMs: 3000 });
        const dispose = () => {
            const fn = proxy.shutdown || proxy.dispose;
            if (fn) return safe(() => fn.call(proxy));
        };
        if (closed) { await dispose(); return; }
        const attribute = proxy[field];
        let timer, revision = 0, reading = false, subscription;
        cleanup.push(async () => {
            clearInterval(timer);
            if (subscription !== undefined) await safe(() => attribute.unsubscribe(subscription));
            await dispose();
        });
        function notify(value) {
            if (closed) return;
            revision++;
            record(key, map(value)); publish();
        }
        async function poll() {
            if (closed || reading) return;
            reading = true;
            const initial = revision;
            try {
                const value = await read(proxy);
                if (!closed && revision === initial) record(key, map(value));
            } catch (_) {
                // Keep fresh subscription samples when a periodic read fails.
            } finally { reading = false; publish(); }
        }
        timer = setInterval(poll, key === 'navigation' ? 350 : 1000);
        poll();
        if (attribute && attribute.subscribe) {
            const id = await safe(() => attribute.subscribe(notify));
            if (id !== undefined) {
                if (closed) await safe(() => attribute.unsubscribe(id));
                else subscription = id;
            }
        }
    }

    let namesAt = 0;
    function navigation(proxy) {
        const now = clock();
        const discover = now - namesAt > (navIds && projectedGuidanceIds ? 30000 : 4000) ?
            proxy.getListMainSources({}).then(result => {
                namesAt = now;
                navIds = navigationSources(result);
                projectedGuidanceIds = navigationSources(result, projectionGuidance);
                projectedVoiceIds = navigationSources(result, projectionVoice);
                sampleIds = navigationSources(result, sampleSources);
            }) :
            Promise.resolve();
        return discover.then(() => proxy.getListMainConnections({})).then(result => ok(result) ? result.listConnections : null);
    }
    function speechState(list) {
        let projectionSpeech = navigationState(list, projectedGuidanceIds);
        if (projectedVoiceIds) {
            const voice = navigationState(list, projectedVoiceIds);
            if (voice === true || (voice === null && projectionSpeech === false)) projectionSpeech = voice;
        }
        const sampleRoute = sampleIds && Array.isArray(list) && list.every(row => row && Number.isInteger(row.sourceID))
            ? list.some(row => sampleIds.has(row.sourceID)) : null;
        return { navigation: navigationState(list, navIds), projectionSpeech, sampleRoute };
    }

    function start(create) {
        let retry;
        function attempt() {
            if (closed) return;
            create().catch(() => {
                if (!closed) retry = setTimeout(attempt, 2000);
            });
        }
        cleanup.push(() => clearTimeout(retry));
        attempt();
    }

    const heartbeat = setInterval(publish, 750);
    start(() => watch(telephony, 'aggregatedCallState', 'call', proxy => proxy.aggregatedCallState.getValue(), callState));
    start(() => watch(command, 'listOfMainConnections', 'navigation', navigation, speechState));
    return {
        close() {
            if (closed) return Promise.resolve();
            closed = true;
            clearInterval(heartbeat);
            return Promise.all(cleanup.splice(0).map(close => close()));
        }
    };
}

module.exports = { observeInterruptions, callState, navigationSources, navigationState };
