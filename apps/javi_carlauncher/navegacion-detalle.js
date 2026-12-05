'use strict';

const clean = (s) => typeof s === 'string' ? s.replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, 140) : '';
function displayDetails(detail) {
    const lines = [];
    function add(value) {
        const line = clean(value).trim();
        if (line && !lines.includes(line) && lines.length < 12) lines.push(line);
    }
    function attribute(value) {
        if (!value || lines.length >= 12) return;
        const kind = Object.keys(value)[0], a = value[kind];
        if (!a || !a.name) return;
        let text;
        if (kind === 'freeTextAttribute') text = clean(a.defaultText);
        if (kind === 'boolAttribute' && typeof a.defaultValue === 'boolean') text = a.defaultValue ? 'Sí' : 'No';
        if (['integerAttribute', 'doubleAttribute'].includes(kind) && Number.isFinite(a.defaultValue)) text = String(a.defaultValue);
        if (kind === 'singleChoiceListAttribute' && Array.isArray(a.optionNames) && Number.isInteger(a.defaultSelection))
            text = clean(a.optionNames[a.defaultSelection]);
        if (kind === 'multipleChoiceListAttribute' && Array.isArray(a.options))
            text = a.options.slice(0, 32).filter(o => o && o.defaultSelection === true).map(o => clean(o.optionName)).filter(Boolean).join(', ');
        if (kind === 'priceAttribute' && a.price && Number.isFinite(a.price.value) && /^[A-Z]{3}$/.test(a.price.currencyCode))
            text = a.price.value + ' ' + a.price.currencyCode;
        if (text) add(clean(a.name) + ' · ' + text);
    }
    const rows = detail && Array.isArray(detail.details) ? detail.details.slice(0, 64) : [];
    for (const r of rows) {
        if (!r || r.isDisplayable !== true || !r.value || lines.length === 12) continue;
        if (r.value.attributeValue) attribute(r.value.attributeValue);
        const group = r.value.attributeList;
        if (group && Array.isArray(group.attributeValues)) group.attributeValues.slice(0, 32).forEach(attribute);
    }
    for (const r of rows) {
        if (r && r.isDisplayable === true && r.value && ![2, 3, 'URL', 'PICTURE_URL'].includes(r.key)) add(r.value.stringValue);
    }
    return lines;
}

// One BMW detail session for the displayed POI. The initial getPOIDetail
// remains useful when the optional update service has no data.
function createDetailWatch() {
    let active, dismissed, closing = Promise.resolve();
    function close(request) {
        if (request !== undefined) dismissed = request;
        const old = active;
        if (!old || request !== undefined && old.request !== request) return closing;
        active = null;
        clearTimeout(old.timer);
        async function release(fn) { try { await fn(); } catch (_) {} }
        closing = old.opened.then(async () => {
            if (old.registered) await release(() => old.p.unregisterPoiDetail({ sessionID: old.id, poiID: old.poi }));
            if (old.subscription !== undefined) await release(() => old.p.poiDetailUpdated.unsubscribe(old.subscription));
            if (old.id !== undefined) await release(() => old.p.deletePOIDetailSession({ sessionID: old.id }));
        });
        return closing;
    }
    function open(p, poi, request, changed) {
        if (dismissed === request) return;
        const previous = close(), owner = { p, poi, request };
        active = owner;
        owner.opened = previous.then(async () => {
            if (active !== owner) return;
            const result = await p.createPOIDetailSession();
            if (!result || ![0, 'NO_ERROR'].includes(result.NoMorePOISearchSessionsError) || !Number.isInteger(result.sessionID)) return;
            owner.id = result.sessionID;
            if (active !== owner) return;
            owner.subscription = await p.poiDetailUpdated.subscribe(event => {
                if (active !== owner || !event || !Array.isArray(event.poiDetailList)) return;
                const group = event.poiDetailList.slice(0, 64).find(item => item && item.handle === owner.id);
                if (!group || !Array.isArray(group.poiDetail)) return;
                const item = group.poiDetail.slice(0, 64).find(row => row && row.poiID &&
                    row.poiID.id === poi.id && row.poiID.sourceId === poi.sourceId);
                if (item && item.detail) changed(item.detail);
            });
            if (active !== owner) return;
            const ack = await p.registerPoiDetail({ sessionID: owner.id, poiID: poi });
            owner.registered = !!ack && [0, 'NO_ERROR'].includes(ack.POIDetailError);
        }).catch(() => {}).then(() => {
            if (active === owner && !owner.registered) close();
        });
        owner.timer = setTimeout(() => close(request), 60000);
        if (owner.timer.unref) owner.timer.unref();
    }
    return { open, close };
}
module.exports = { clean, displayDetails, createDetailWatch };
