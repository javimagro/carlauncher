'use strict';

const fs = require('fs');
const { matching } = require('./assistant-tools');
const { contains } = require('./drivehub-state');
const { dropImage } = require('./vendor/kit_record');
const { loadCatalog, readLogo } = require('./radio-catalog');
const { createRadioPlayer } = require('./radio-player');
const { createRadioGuide } = require('./radio-guide');

const filters = ['favorites', 'popular', 'music', 'sports'];
const backFocus = -2;
const visibleRows = 5;

function playerLayout(w, h) {
    const logoSize = h >= 550 ? 214 : 194;
    const logo = { x: (w - logoSize) / 2, y: 66, w: logoSize, h: logoSize };
    const nameY = logo.y + logo.h + 52;
    return {
        logo, nameY,
        favorite: { x: w - 63, y: nameY - 34, w: 44, h: 44 }
    };
}

function listLayout(w, h, rowCount) {
    const filterTop = 51, filterHeight = 50;
    const rowsStart = filterTop + filterHeight + 13, rowsEnd = h - 35;
    const rowStep = Math.floor((rowsEnd - rowsStart) / visibleRows);
    const listHeight = Math.min(visibleRows, rowCount) * rowStep;
    const rowTop = Math.round((rowsStart + rowsEnd - listHeight) / 2);
    const back = { x: 12, y: 2, w: 46, h: 35 };
    return { filterWidth: (w - 47) / 4, filterTop, filterHeight, rowTop, rowStep, rowsStart, rowsEnd, back };
}

function createRadioUI(options, invalidate) {
    options = options || {};
    invalidate = invalidate || (() => {});
    const state = { mode: 'playing', filters: [], index: 0, top: 0, filterFocus: -1, station: null, status: 'idle',
        message: '', loading: true, catalogError: false };
    const player = options.radioPlayer || createRadioPlayer(options.radioPlayback);
    const guide = createRadioGuide(options.radioGuide, invalidate);
    const favorites = new Map(), images = new Map(), failedImages = new Set();
    let stations = [], cache, filterKey, visible = false, allowed = false, requested = false;
    let closed = false, closing, generation = 0, assistant, preferencesTouched = false;
    let candidate, currentImages = [], saving = false, lastAnimation = 0, lastMinute, imageEpoch = 0;
    const levels = Array(64).fill(.025), targets = levels.slice();
    let random = 0x51f15eed, tick = 0;

    function allStations() { return stations; }
    function favorite(s) { return favorites.has(s.id) ? favorites.get(s.id) : !!s.favorite; }
    function rows() {
        const key = state.filters.join(',');
        if (cache && filterKey === key) return cache;
        filterKey = key;
        cache = state.filters.includes('favorites') ? stations.filter(favorite) : state.filters.length ?
            stations.filter(s => s.groups.some(group => state.filters.includes(group))) : stations;
        return cache;
    }
    function clamp() {
        const length = rows().length;
        state.index = Math.max(0, Math.min(state.index, length - 1));
        state.top = Math.max(0, Math.min(state.top, length - visibleRows, state.index));
        if (state.index >= state.top + visibleRows) state.top = state.index - visibleRows + 1;
    }

    function visibleStations() { return rows().slice(state.top, state.top + visibleRows); }

    const readPreferences = !options.radioFile ? Promise.resolve({}) : new Promise(resolve => {
        fs.stat(options.radioFile, (err, info) => {
            if (err || info.size > 128 * 1024) { resolve({}); return; }
            fs.readFile(options.radioFile, 'utf8', (error, raw) => {
                if (!error) {
                    try {
                        const pref = JSON.parse(raw);
                        if (pref && pref.version === 1) { resolve(pref); return; }
                    } catch (_) { /* Ignore incomplete preferences. */ }
                }
                resolve({});
            });
        });
    });
    let writing = Promise.resolve();
    function save() {
        if (!options.radioFile || saving) return;
        saving = true;
        writing = writing.then(() => ready).then(() => new Promise(resolve => {
            saving = false;
            const temporary = options.radioFile + '.tmp';
            const snapshot = JSON.stringify({ version: 1, filters: state.filters,
                favorites: Array.from(favorites.entries()), last: state.station && state.station.id });
            function done(error) {
                if (error && !closed) { state.message = 'No se pudieron guardar las preferencias'; invalidate(); }
                resolve();
            }
            fs.writeFile(temporary, snapshot, { mode: 0o600 }, error => {
                if (error) done(error);
                else fs.rename(temporary, options.radioFile, done);
            });
        }));
    }
    const ready = Promise.all([Promise.resolve().then(options.radioCatalog || loadCatalog), readPreferences]).then(([catalog, pref]) => {
        if (closed) return;
        stations = catalog;
        const ids = new Set(stations.map(s => s.id));
        if (Array.isArray(pref.favorites)) pref.favorites.forEach(pair => {
            if (Array.isArray(pair) && ids.has(pair[0]) && typeof pair[1] === 'boolean' && !favorites.has(pair[0]))
                favorites.set(pair[0], pair[1]);
        });
        if (!preferencesTouched && Array.isArray(pref.filters))
            state.filters = filters.filter(filter => pref.filters.includes(filter));
        state.station = stations.find(s => s.id === pref.last) || stations[0] || null;
        requested = !!state.station && (requested ||
            options.autoStartRadio === true && (!options.mayAutoStartRadio || options.mayAutoStartRadio()));
        state.loading = false;
        cache = null; clamp(); syncPlayback(); invalidate();
    }, () => {
        if (closed) return;
        state.loading = false; state.catalogError = true; invalidate();
    });

    function toggleFavorite(s) {
        if (closed || !s) return;
        const value = !favorite(s);
        favorites.set(s.id, value);
        state.message = value ? 'Añadida a favoritos' : 'Quitada de favoritos';
        cache = null; clamp(); save(); invalidate();
    }

    function setFilters(next) {
        preferencesTouched = true;
        state.filters = next;
        state.index = state.top = 0;
        state.message = '';
        save(); invalidate();
    }
    function filter(index) {
        const name = filters[index], current = state.filters;
        if (!name || closed) return;
        if (name === 'favorites') setFilters(current.includes(name) ? [] : [name]);
        else if (current.includes('favorites')) setFilters([name]);
        else setFilters(current.includes(name) ? current.filter(item => item !== name) : current.concat(name));
    }

    function endAssistant(result) {
        if (!assistant) return;
        const previous = assistant;
        assistant = null;
        clearTimeout(previous.timer);
        previous.resolve(result);
    }
    function stop(status) {
        generation++;
        player.stop();
        levels.fill(.025);
        state.status = status;
        invalidate();
    }
    function syncPlayback() {
        if (closed || !allowed || !requested || !state.station ||
            ['playing', 'connecting', 'reconnecting'].includes(state.status)) return;
        const id = ++generation, station = state.station;
        state.status = 'connecting'; invalidate();
        player.play(station, status => {
            if (closed || id !== generation) return;
            if (assistant && !assistant.alive()) {
                requested = false;
                endAssistant({ status: 'cancelled' });
                stop('paused'); return;
            }
            state.status = status;
            if (status === 'playing') {
                endAssistant({ status: 'confirmed', station: station.name });
            } else if (status !== 'connecting' && status !== 'reconnecting') {
                requested = false;
                levels.fill(.025);
                endAssistant({ status: 'error', message: 'No se pudo reproducir ' + station.name });
            } else levels.fill(.025);
            invalidate();
        });
    }
    function tune(s) {
        if (!s || !allowed || closed) return;
        if (options.requestRadioPlayback) options.requestRadioPlayback();
        stop('idle');
        state.station = s;
        state.mode = 'playing';
        state.message = '';
        requested = true;
        save(); syncPlayback();
    }
    function togglePlayback() {
        if (!state.station || !allowed || closed) return;
        endAssistant({ status: 'cancelled' });
        if (requested) { requested = false; stop('paused'); }
        else resumePlayback();
    }

    function resumePlayback(reconnect) {
        if (closed) return;
        if (options.requestRadioPlayback) options.requestRadioPlayback();
        if (reconnect && requested) stop('paused');
        state.message = '';
        requested = true;
        syncPlayback();
    }

    function yieldPlayback() {
        if (!requested) return;
        requested = false;
        endAssistant({ status: 'cancelled' });
        stop('paused');
    }

    function adjacent(delta) {
        const list = rows();
        if (!list.length) return;
        const index = Math.max(0, list.indexOf(state.station));
        return list[((index + delta) % list.length + list.length) % list.length];
    }
    function skip(delta) {
        endAssistant({ status: 'cancelled' });
        tune(adjacent(delta));
    }

    function open(afterToast) {
        if (closed || state.mode === 'list') return;
        if (afterToast !== true && options.deferPanelOpening && options.deferPanelOpening(() => open(true))) return;
        state.index = Math.max(0, rows().indexOf(state.station));
        state.message = '';
        state.filterFocus = -1;
        state.mode = 'list'; clamp(); invalidate();
    }
    function back() {
        if (state.mode !== 'list') return false;
        state.message = '';
        state.mode = 'playing'; invalidate(); return true;
    }
    function rotate(delta) {
        if (state.mode !== 'list') return false;
        if (state.filterFocus === backFocus) {
            if (delta > 0) state.filterFocus = 0;
        } else if (state.filterFocus >= 0) {
            const next = state.filterFocus + delta;
            state.filterFocus = next < 0 ? backFocus : Math.min(filters.length - 1, next);
        }
        else { state.index += delta; clamp(); } invalidate(); return true;
    }
    function tilt(delta) {
        if (state.mode !== 'list') return;
        if (state.filterFocus === backFocus) {
            if (delta > 0) state.filterFocus = 0;
        } else if (state.filterFocus >= 0) {
            if (delta > 0) state.filterFocus = -1;
            else state.filterFocus = backFocus;
        } else if (delta < 0 && state.index === 0) state.filterFocus = 0;
        else { state.index += delta; clamp(); }
        invalidate();
    }
    function select(s) {
        endAssistant({ status: 'cancelled' });
        if (s && s === state.station && state.status === 'playing') back();
        else tune(s);
    }

    function updateImage() {
        if (!options.photo || candidate) return;
        const station = currentImages.find(s => (s.logo || s.logoUrl) && !images.has(s.id) && !failedImages.has(s.id));
        if (!station) return;
        candidate = station;
        const epoch = imageEpoch;
        const current = () => !closed && visible && epoch === imageEpoch && currentImages.includes(station);
        const get = station.logo ? () => readLogo(station.logo) : options.get;
        if (!get) { failedImages.add(station.id); candidate = null; return; }
        options.photo(station.logoUrl || 'https://radio.invalid/' + station.id, get, 144, 144, true, current).then(img => {
            if (!current()) { dropImage(img); return; }
            images.set(station.id, img);
            if (images.size > 16) {
                const key = images.keys().next().value;
                dropImage(images.get(key)); images.delete(key);
            }
            invalidate();
        }, error => {
            if (current() && error && error.code !== 'IMAGE_CANCELLED') failedImages.add(station.id);
        }).then(() => { candidate = null; });
    }

    function update(now, onCard, canPlay = onCard) {
        if (closed) return;
        if (visible && !onCard) imageEpoch++;
        visible = onCard;
        if (allowed !== canPlay) {
            allowed = canPlay;
            if (!allowed) {
                if (assistant) { requested = false; endAssistant({ status: 'cancelled' }); }
                if (requested || ['playing', 'connecting', 'reconnecting'].includes(state.status)) stop('paused');
            } else syncPlayback();
        }
        if (assistant && !assistant.alive()) {
            requested = false; endAssistant({ status: 'cancelled' }); stop('paused');
        }
        guide.update(now, visible && !!state.station);
        currentImages = !visible ? [] : state.mode === 'list' ? visibleStations() : [state.station].filter(Boolean);
        if (!visible) return;
        updateImage();
        const minute = Math.floor(now / 60000);
        if (minute !== lastMinute) { lastMinute = minute; invalidate(); }
        if (state.mode !== 'playing' || state.status !== 'playing' || now - lastAnimation < 50) return;
        lastAnimation = now;
        if (++tick % 2 === 0) targets.forEach((_, i) => {
            random ^= random << 13; random ^= random >>> 17; random ^= random << 5;
            const unit = (random & 0x7fffffff) / 0x7fffffff;
            targets[i] = .025 + .975 * Math.pow(unit, 3) * (1 - i / 64 * .2);
        });
        levels.forEach((value, i) => { levels[i] = value + (targets[i] - value) * .46; });
        invalidate();
    }

    return { state, rows, visibleStations, favorite, levels, stationImage: s => s && images.get(s.id),
        programme: guide.programme, update, open, back, rotate, tilt, filter, setFilters, toggleFavorite, allStations, adjacent, skip, togglePlayback,
        resumePlayback, yieldPlayback, wantsPlayback: () => requested || state.loading && options.autoStartRadio === true,
        playNamed(name, alive) {
            if (closed || !alive() || !allowed || !stations.length)
                return Promise.resolve({ status: 'unavailable', message: 'Radio IP no disponible' });
            if (assistant) return Promise.resolve({ status: 'busy' });
            const candidates = matching(stations, name);
            if (candidates.length !== 1) return Promise.resolve({ status: candidates.length ? 'selection_required' : 'not_found',
                candidates: candidates.slice(0, 8).map(s => s.name) });
            const station = candidates[0];
            if (station === state.station && state.status === 'playing') return Promise.resolve({ status: 'confirmed', station: station.name });
            return new Promise(resolve => {
                assistant = { resolve, alive, timer: setTimeout(() => {
                    endAssistant({ status: 'timeout', message: 'La emisión sigue sin estar disponible' });
                    requested = false; stop('stream-error');
                }, 18000) };
                tune(station);
            });
        },
        press(long) {
            if (state.mode === 'list') {
                if (state.filterFocus === backFocus) {
                    if (!long) back();
                    return;
                }
                if (state.filterFocus >= 0) {
                    if (!long) filter(state.filterFocus);
                    return;
                }
                if (long) toggleFavorite(rows()[state.index]);
                else select(rows()[state.index]);
            } else if (long) togglePlayback();
            else open();
        },
        touch(x, y, w, h, swipe) {
            state.filterFocus = -1;
            if (swipe) { rotate(swipe); return; }
            if (state.mode === 'list') {
                const stations = rows();
                const layout = listLayout(w, h, stations.length), step = layout.filterWidth + 5;
                const index = Math.floor((x - 16) / step);
                if (index >= 0 && index < filters.length && y >= layout.filterTop && y < layout.filterTop + layout.filterHeight &&
                    (x - 16) % step < layout.filterWidth) { filter(index); return; }
                if (contains(layout.back, x, y)) { back(); return; }
                const at = y - layout.rowTop, row = Math.floor(at / layout.rowStep);
                if (x >= 16 && x < w - 16 && row >= 0 && row < visibleRows) {
                    const station = stations[state.top + row];
                    if (!station) return;
                    state.index = state.top + row;
                    if (station && x >= w - 68) toggleFavorite(station);
                    else select(station);
                }
            } else {
                const layout = playerLayout(w, h);
                if (contains(layout.favorite, x, y)) toggleFavorite(state.station);
                else if (contains(layout.logo, x, y)) togglePlayback();
                else open();
            }
        },
        close() {
            if (closed) return closing;
            closed = true; generation++;
            endAssistant({ status: 'cancelled' });
            guide.update(0, false);
            images.forEach(dropImage); images.clear();
            closing = Promise.all([player.stop(), writing]);
            return closing;
        }
    };
}

module.exports = { createRadioUI, filters, backFocus, playerLayout, listLayout };
