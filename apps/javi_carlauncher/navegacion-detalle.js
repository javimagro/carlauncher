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

// Only the documented image field, never an arbitrary website in the POI record.
function detailFields(detail) {
    const pictures = [];
    for (const row of detail && Array.isArray(detail.details) ? detail.details.slice(0, 64) : []) {
        if (!row || row.isDisplayable !== true || ![3, 'PICTURE_URL'].includes(row.key) || !row.value) continue;
        const url = row.value.stringValue;
        if (typeof url === 'string' && url.length <= 2048 &&
            /^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}(?:\/[^\s\\]*)?$/i.test(url) &&
            !pictures.includes(url) && pictures.length < 4) pictures.push(url);
    }
    return { details: displayDetails(detail), phone: clean(detail && detail.telefonNumber), pictures };
}
function poiId(p) {
    if (!p || !Number.isInteger(p.sourceId) || p.sourceId < 0 || p.sourceId > 0xffff) return undefined;
    const raw = typeof p.id === 'number' && Number.isSafeInteger(p.id) ? String(p.id) : p.id;
    if (typeof raw !== 'string' || !/^\d{1,20}$/.test(raw)) return undefined;
    const id = raw.replace(/^0+/, '');
    if (!id || id.length === 20 && id > '18446744073709551615') return undefined;
    return { id, sourceId: p.sourceId };
}

// One BMW detail session for the displayed POI. The initial getPOIDetail
// remains useful when the optional update service has no data.
function createDetailWatch() {
    const timeoutMs = 3000;
    let active, dismissed, closing = Promise.resolve();
    let overdue = 0;
    // Some SDK subscriptions have no timeout argument. Keep their eventual
    // handles tied to this proxy, even if the displayed POI has changed.
    function bounded(call, releaseLate) {
        return new Promise(resolve => {
            let expired = false;
            const timer = setTimeout(() => { expired = true; overdue++; resolve(); }, timeoutMs);
            Promise.resolve().then(call).then(value => {
                if (!expired) { clearTimeout(timer); resolve(value); return; }
                return releaseLate && releaseLate(value);
            }, () => {
                if (!expired) { clearTimeout(timer); resolve(); }
            }).then(() => { if (expired) overdue--; }, () => { if (expired) overdue--; });
        });
    }
    function close() {
        const old = active;
        if (!old) return closing;
        active = null;
        clearTimeout(old.timer);
        closing = old.opened.then(async () => {
            await Promise.all([
                old.registered && bounded(() => old.p.unregisterPoiDetail({ sessionID: old.id, poiID: old.poi }, timeoutMs)),
                old.subscription !== undefined && bounded(() => old.p.poiDetailUpdated.unsubscribe(old.subscription))
            ]);
            if (old.id !== undefined) await bounded(() => old.p.deletePOIDetailSession({ sessionID: old.id }, timeoutMs));
        });
        return closing;
    }
    function open(p, poi, request, changed) {
        if (dismissed === request) return;
        const previous = close(), owner = { p, poi, request };
        active = owner;
        owner.opened = previous.then(async () => {
            if (active !== owner || overdue) return;
            const created = result => result && [0, 'NO_ERROR'].includes(result.NoMorePOISearchSessionsError) &&
                Number.isInteger(result.sessionID);
            const result = await bounded(() => p.createPOIDetailSession(timeoutMs), late => {
                if (created(late)) return bounded(() => p.deletePOIDetailSession({ sessionID: late.sessionID }, timeoutMs));
            });
            if (!created(result)) return;
            owner.id = result.sessionID;
            if (active !== owner) return;
            owner.subscription = await bounded(() => p.poiDetailUpdated.subscribe(event => {
                if (active !== owner || !event || !Array.isArray(event.poiDetailList)) return;
                const group = event.poiDetailList.slice(0, 64).find(item => item && item.handle === owner.id);
                if (!group || !Array.isArray(group.poiDetail)) return;
                const item = group.poiDetail.slice(0, 64).find(row => row && row.poiID &&
                    row.poiID.id === poi.id && row.poiID.sourceId === poi.sourceId);
                if (item && item.detail) changed(item.detail);
            }), id => id !== undefined && bounded(() => p.poiDetailUpdated.unsubscribe(id)));
            if (active !== owner || owner.subscription === undefined) return;
            const args = { sessionID: owner.id, poiID: poi };
            const ack = await bounded(() => p.registerPoiDetail(args, timeoutMs), late =>
                late && [0, 'NO_ERROR'].includes(late.POIDetailError) && bounded(() => p.unregisterPoiDetail(args, timeoutMs)));
            owner.registered = !!ack && [0, 'NO_ERROR'].includes(ack.POIDetailError);
        }).catch(() => {}).then(() => {
            if (active === owner && !owner.registered) close();
        });
        owner.timer = setTimeout(() => { if (active === owner) close(); }, 60000);
        if (owner.timer.unref) owner.timer.unref();
    }
    function dismiss(request, currentRequest) {
        // Guidance preferences can advance the command counter without changing
        // the selected POI. A delayed dismissal for an older selection stays inert.
        if (request !== currentRequest && (!active || request < active.request || request > currentRequest)) return closing;
        dismissed = request;
        return close();
    }
    return { open, close, dismiss };
}
module.exports = { clean, displayDetails, detailFields, poiId, createDetailWatch };
