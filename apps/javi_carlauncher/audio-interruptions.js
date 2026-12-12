'use strict';

// 036.010.004. Query the AudioManager's current source IDs, not the
// unrelated SOME/IP instance IDs of the TTS sources.
const command = 'org.genivi.am.commandinterface.CommandControl';
const telephony = 'de.bmw.infotainment.connectivity.telephony.ConnectivityAggregator';
const mediaSource = 'de.bmw.infotainment.entertainment.mediasource.MediaSource';
const outputs = new Set(['SpeechNavigationTTSSource', 'Navigation', 'ITS_Navi_General',
    'ITS_Navi_Prioritized', 'CarplayNavigation']);
const projectionGuidance = new Set(['AndroidAutoGuidance']);
const projectionVoice = new Set(['AndroidAutoVoice']);
const projectionMedia = new Set(['AndroidAutoMedia']);
const sampleSources = new Set(['OAPGenericMedia']);
const radioTypes = new Set([1, 2, 4, 'TUNER_FM', 'TUNER_PRESETS', 'TUNER_RADIO']);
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
    const clock = Date.now, expiry = 3000, readTimeout = 3000;
    let closed = false, navIds, projectedGuidanceIds, projectedVoiceIds, projectedMediaIds, sampleIds;
    let sourceTypes, sourcesAt = -Infinity;
    const states = { call: { at: 0, value: null }, navigation: { at: 0, value: null },
        radio: { at: 0, value: null } };
    const cleanup = new Set();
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
            projectionSpeech: speech ? speech.projectionSpeech : null,
            projectionMedia: speech ? speech.projectionMedia : null };
        const radio = recent('radio');
        if (typeof radio === 'boolean') {
            report.builtinRadio = radio;
            report.builtinRadioAt = states.radio.at;
        }
        if (speech && typeof speech.sampleRoute === 'boolean') {
            report.sampleRoute = speech.sampleRoute;
            report.sampleRouteAt = states.navigation.at;
        }
        emit(report);
    }

    async function watch(service, field, key, read, map, retry) {
        const proxy = await builders.buildAndInitTypedProxy(service, '1', { timeoutMs: 3000 });
        function dispose() {
            const fn = proxy.shutdown || proxy.dispose;
            if (!fn) return Promise.resolve(false);
            return Promise.resolve().then(() => fn.call(proxy)).then(() => true, () => false);
        }
        if (closed) { await dispose(); return; }
        if (key === 'navigation') {
            namesAt = -Infinity;
            navIds = projectedGuidanceIds = projectedVoiceIds = projectedMediaIds = sampleIds = null;
        } else if (key === 'radio') {
            sourceTypes = null;
            sourcesAt = -Infinity;
            record('radio', null);
            publish();
        }
        const attribute = proxy[field];
        let timer, deadline, revision = 0, reading = false, subscription, stopping;
        const active = () => !closed && !stopping;
        function stop(replacing) {
            if (stopping) return stopping;
            clearInterval(timer);
            clearTimeout(deadline);
            const unsubscribed = subscription === undefined ? Promise.resolve() :
                safe(() => attribute.unsubscribe(subscription));
            // Retire the proxy even if a pending read or unsubscribe never replies.
            const release = dispose().then(retired => retired || replacing ? retired : unsubscribed.then(() => false));
            stopping = release.then(retired => { cleanup.delete(stop); return retired; });
            return stopping;
        }
        cleanup.add(stop);
        function observe(value) {
            const mapped = map(value);
            // MediaSource can report an ID before it appears in the catalogue.
            // Keep a fresh non-tuner baseline without extending its lifetime.
            // An unknown ID must still cancel a pending tuner selection.
            if (key !== 'radio' || mapped !== null || states.radio.value !== false) record(key, mapped);
        }
        function notify(value) {
            if (!active()) return;
            revision++;
            observe(value); publish();
        }
        async function poll() {
            if (!active() || reading) return;
            reading = true;
            const initial = revision;
            deadline = setTimeout(() => stop(true).then(retired => { if (retired) retry(); }), readTimeout);
            try {
                const value = await read(proxy, active);
                if (active() && revision === initial) observe(value);
            } catch (_) {
                // Keep fresh subscription samples when a periodic read fails.
            } finally {
                clearTimeout(deadline);
                reading = false;
                if (active()) publish();
            }
        }
        timer = setInterval(poll, key === 'navigation' ? 350 : 1000);
        poll();
        if (attribute && attribute.subscribe) {
            const id = await safe(() => attribute.subscribe(notify));
            if (id !== undefined) {
                if (active()) subscription = id;
                else await safe(() => attribute.unsubscribe(id));
            }
        }
    }

    let namesAt = -Infinity;
    function navigation(proxy, active) {
        const now = clock();
        const discover = now - namesAt > (navIds && projectedGuidanceIds && projectedMediaIds ? 30000 : 4000) ?
            proxy.getListMainSources({}).then(result => {
                if (!active()) return;
                namesAt = now;
                navIds = navigationSources(result);
                projectedGuidanceIds = navigationSources(result, projectionGuidance);
                projectedVoiceIds = navigationSources(result, projectionVoice);
                projectedMediaIds = navigationSources(result, projectionMedia);
                sampleIds = navigationSources(result, sampleSources);
            }) :
            Promise.resolve();
        return discover.then(() => active() ? proxy.getListMainConnections({}) : null).then(result => ok(result) ? result.listConnections : null);
    }
    function speechState(list) {
        let projectionSpeech = navigationState(list, projectedGuidanceIds);
        if (projectedVoiceIds) {
            const voice = navigationState(list, projectedVoiceIds);
            if (voice === true || (voice === null && projectionSpeech === false)) projectionSpeech = voice;
        }
        const sampleRoute = sampleIds && Array.isArray(list) && list.every(row => row && Number.isInteger(row.sourceID))
            ? list.some(row => sampleIds.has(row.sourceID)) : null;
        return { navigation: navigationState(list, navIds), projectionSpeech,
            projectionMedia: navigationState(list, projectedMediaIds), sampleRoute };
    }
    async function readSource(proxy, active) {
        const id = await proxy.activeSourceId.getValue();
        if (!active()) return null;
        const now = clock();
        const age = now - sourcesAt;
        if (age >= 30000 || (age >= 2000 && (!sourceTypes || !sourceTypes.has(id)))) {
            const listed = await proxy.sources.getValue();
            if (!active()) return null;
            sourceTypes = Array.isArray(listed) && listed.length <= 64 ? new Map(listed.filter(row =>
                row && typeof row.sourceId === 'string' && row.sourceId.length <= 200 &&
                (typeof row.playerType === 'string' || Number.isInteger(row.playerType)))
                .map(row => [row.sourceId, radioTypes.has(row.playerType)])) : null;
            sourcesAt = now;
        }
        return id;
    }
    function radioSelected(id) {
        return sourceTypes && sourceTypes.has(id) ? sourceTypes.get(id) : null;
    }

    function start(create) {
        let timer;
        function retry() {
            if (!closed) timer = setTimeout(attempt, 2000);
        }
        function attempt() {
            if (!closed) create(retry).catch(retry);
        }
        cleanup.add(() => clearTimeout(timer));
        attempt();
    }

    const heartbeat = setInterval(publish, 750);
    start(retry => watch(telephony, 'aggregatedCallState', 'call', proxy => proxy.aggregatedCallState.getValue(), callState, retry));
    start(retry => watch(command, 'listOfMainConnections', 'navigation', navigation, speechState, retry));
    start(retry => watch(mediaSource, 'activeSourceId', 'radio', readSource, radioSelected, retry));
    return {
        close() {
            if (closed) return Promise.resolve();
            closed = true;
            clearInterval(heartbeat);
            const closing = Promise.all(Array.from(cleanup, stop => stop()));
            cleanup.clear();
            return closing;
        }
    };
}

module.exports = { observeInterruptions, callState, navigationSources, navigationState };
