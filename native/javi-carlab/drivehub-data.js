'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { EventEmitter } = require('events');
const { URL } = require('url');
const download = require('./drivehub-network.js');
const sax = require('./vendor/sax.js');
const { makeImage, dropImage } = require('./vendor/kit_record.js');
const { createWeather } = require('./weather-location.js');
const { newsPhotoSize } = require('./drivehub-state.js');

const feeds = [
    ['EL PAÍS', 'https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/portada'],
    ['Xataka', 'https://feeds.weblogssl.com/xataka2'],
    ['Motorpasión', 'https://www.motorpasion.com/index.xml']
];
const newsInterval = 15 * 60 * 1000;
const retryInterval = 2 * 60 * 1000;
const mockEnergy = [
    { label: 'Ahora', soc: 64, range: 248 },
    { label: 'En la parada', soc: 19, range: 74 },
    { label: 'Tras recarga', soc: 80, range: 310 },
    { label: 'En destino', soc: 24, range: 93 }
];

function weatherKind(code, day = 1) {
    if (code >= 95) return 'storm';
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
    if (code >= 51) return 'rain';
    if (code >= 45) return 'fog';
    if (code >= 2) return 'cloudy';
    return day ? 'sunny' : 'night';
}

function weatherIcon(code, day = 1) {
    if (code === 0) return day ? 'clear_day' : 'clear_night';
    if (code === 1 || code === 2) return day ? 'partly_cloudy_day' : 'partly_cloudy_night';
    return weatherKind(code, day);
}

function weatherUrl(location) {
    const query = [
        'latitude=' + location.latitude, 'longitude=' + location.longitude, 'timezone=auto', 'forecast_days=7',
        'current=temperature_2m,apparent_temperature,weather_code,precipitation,wind_speed_10m,wind_direction_10m,is_day',
        'hourly=temperature_2m,precipitation_probability,weather_code,is_day,precipitation',
        'daily=temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_sum,weather_code'
    ];
    return 'https://api.open-meteo.com/v1/forecast?' + query.join('&');
}

function parseWeather(data, name) {
    const { current, hourly, daily } = data;
    const series = (group, fields, limit) => group && fields.every(field =>
        Array.isArray(group[field]) && group[field].length >= limit);
    if (!current || typeof current.time !== 'string' ||
        !['temperature_2m', 'apparent_temperature', 'weather_code', 'is_day', 'precipitation',
            'wind_speed_10m', 'wind_direction_10m'].every(field => Number.isFinite(current[field])) ||
        !series(hourly, ['time', 'temperature_2m', 'precipitation', 'precipitation_probability', 'weather_code', 'is_day'], 4) ||
        !series(daily, ['time', 'temperature_2m_max', 'temperature_2m_min', 'precipitation_sum',
            'sunrise', 'sunset', 'weather_code'], 3)) throw new Error('Pronóstico incompleto');
    const time = (value) => String(value || '').slice(11, 16);
    const hour = hourly.time.findIndex((value) => value.slice(0, 13) === current.time.slice(0, 13));
    if (hour < 0) throw new Error('Pronóstico sin hora actual');
    const days = ['Dom.', 'Lun.', 'Mar.', 'Mié.', 'Jue.', 'Vie.', 'Sáb.'];
    const dateLabel = (value) => value.slice(8) + '/' + value.slice(5, 7);
    const dayLabel = (value) => days[new Date(value + 'T12:00:00Z').getUTCDay()];
    const forecastDays = daily.time.slice(0, 3).map((value, i) => ({
        label: dayLabel(value), date: dateLabel(value), icon: weatherIcon(daily.weather_code[i]),
        high: daily.temperature_2m_max[i], low: daily.temperature_2m_min[i]
    }));
    const forecastHours = hourly.time.slice(hour + 1, hour + 4).map((value, i) => {
        const index = hour + 1 + i;
        return { time: time(value), temp: hourly.temperature_2m[index], probability: hourly.precipitation_probability[index],
            icon: weatherIcon(hourly.weather_code[index], hourly.is_day[index]),
            kind: weatherKind(hourly.weather_code[index], hourly.is_day[index]) };
    });
    if (forecastHours.length !== 3 || !Number.isFinite(hourly.precipitation_probability[hour]) ||
        !forecastHours.every((entry, i) => /^\d{2}:\d{2}$/.test(entry.time) && Number.isFinite(entry.temp) &&
            Number.isFinite(entry.probability) && Number.isFinite(hourly.weather_code[hour + 1 + i]) &&
            Number.isFinite(hourly.is_day[hour + 1 + i])) ||
        !forecastDays.every((entry, i) => entry.label && Number.isFinite(entry.high) && Number.isFinite(entry.low) &&
            Number.isFinite(daily.weather_code[i]))) throw new Error('Pronóstico incompleto');
    const hourlyRain = {}, dailyProbability = {};
    hourly.time.forEach((value, i) => {
        const date = value.slice(0, 10);
        if (!hourlyRain[date]) hourlyRain[date] = [];
        hourlyRain[date].push({ label: time(value).slice(0, 2), mm: hourly.precipitation[i] });
        const probability = hourly.precipitation_probability[i];
        if (Number.isFinite(probability) && probability >= 0 && probability <= 100)
            dailyProbability[date] = Math.max(dailyProbability[date] || 0, probability);
    });
    forecastDays.forEach((entry, i) => { entry.probability = dailyProbability[daily.time[i]]; });
    return {
        cockpitIcon: weatherIcon(current.weather_code, current.is_day),
        name, temp: current.temperature_2m, feels: current.apparent_temperature, rain: current.precipitation,
        wind: current.wind_speed_10m, direction: current.wind_direction_10m,
        probability: hourly.precipitation_probability[hour], kind: weatherKind(current.weather_code, current.is_day),
        high: daily.temperature_2m_max[0], low: daily.temperature_2m_min[0],
        sunrise: time(daily.sunrise[0]), sunset: time(daily.sunset[0]),
        hours: forecastHours, days: forecastDays,
        dailyRain: daily.time.map((value, i) => ({
            label: dayLabel(value), date: dateLabel(value), mm: daily.precipitation_sum[i], hours: hourlyRain[value] || []
        }))
    };
}

function plain(value) {
    return String(value || '').replace(/<[^>]*>/g, ' ').replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (_, entity) => {
        if (entity[0] !== '#') return sax.ENTITIES[entity] || ' ';
        const code = entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
        return code <= 0x10ffff ? String.fromCodePoint(code) : '';
    }).replace(/\s+/g, ' ').trim();
}

function limitText(text, max) {
    if (text.length <= max) return text;
    const cut = text.slice(0, max - 1);
    const word = cut.lastIndexOf(' ');
    return (word > 0 ? cut.slice(0, word) : cut) + '…';
}

function parseFeed(xml, source) {
    const articles = [];
    const stack = [];
    let article;
    let description = '';
    const parser = sax.parser(true, { trim: false });
    parser.onopentag = ({ name, attributes }) => {
        name = name.toLowerCase();
        stack.push(name);
        if (name === 'item' || name === 'entry') {
            article = { source, title: '', summary: '', image: '', url: '', date: '' };
            description = '';
        }
        if (!article) return;
        if ((name === 'media:content' || name === 'media:thumbnail' || name === 'enclosure')
            && (!attributes.type || attributes.type.startsWith('image/')) && attributes.url && !article.image) {
            article.image = attributes.url;
        }
        if (name === 'link' && attributes.href && (!attributes.rel || attributes.rel === 'alternate')) article.url = attributes.href;
    };
    parser.ontext = parser.oncdata = (value) => {
        if (!article) return;
        const parent = stack[stack.length - 2];
        if (parent !== 'item' && parent !== 'entry') return;
        switch (stack[stack.length - 1]) {
            case 'title': article.title += value; break;
            case 'description': case 'summary': description += value; break;
            case 'content:encoded': case 'content': article.summary += value; break;
            case 'link': article.url += value; break;
            case 'pubdate': case 'published': case 'updated': article.date += value; break;
        }
    };
    parser.onclosetag = (name) => {
        stack.pop();
        if (!article || !/^(item|entry)$/i.test(name)) return;
        const html = description || article.summary;
        if (!article.image) {
            const embedded = /[<]img\b[^>]*\bsrc\s*=\s*["']([^"']+)/i.exec(description + article.summary);
            if (embedded) article.image = plain(embedded[1]);
        }
        article.title = limitText(plain(article.title), 280);
        article.summary = limitText(plain(html), 850);
        article.date = Date.parse(article.date) || 0;
        article.url = article.url.trim();
        if (article.title && article.url) articles.push(article);
        article = undefined;
    };
    parser.write(xml).close();
    return articles;
}

async function loadNews(get = download, owner) {
    const results = await Promise.all(feeds.map(async ([source, url]) => {
        try {
            const limit = 2 * 1024 * 1024;
            const bytes = await download.owned(get, url, limit, owner);
            return { articles: owner && owner.cancelled ? [] : parseFeed(bytes.toString('utf8'), source) };
        }
        catch (error) { return { articles: [], error }; }
    }));
    const seen = new Set();
    const articles = [].concat(...results.map((result) => result.articles)).sort((a, b) => b.date - a.date).filter((article) => {
        const key = article.title.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '');
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    }).slice(0, 20);
    if (!articles.length) {
        const failure = results.find((result) => result.error && result.error.code);
        throw failure ? failure.error : new Error('Fuentes de noticias no disponibles');
    }
    return articles;
}

function loadArtwork(file = 'drivehub-art.rgba.gz', onReady) {
    const source = path.resolve(__dirname, file);
    let raw, start, entries, cancel, weatherArtwork;
    let weatherEnabled = file === 'drivehub-art.rgba.gz';
    const headerLimit = 64 * 1024, pixelLimit = 12 * 1024 * 1024;
    function readIndex(bytes) {
        start = 4 + bytes.readUInt32LE(0);
        if (start > bytes.length || start > headerLimit) return;
        let index;
        try { index = JSON.parse(bytes.toString('utf8', 4, start)); } catch (_) { return; }
        if (!index || typeof index !== 'object' || Array.isArray(index)) return;
        let size = start;
        for (const key of Object.keys(index)) {
            const item = index[key];
            if (!Array.isArray(item) || item.length !== 3 || !item.every(Number.isSafeInteger)) return;
            const [w, h, offset] = item;
            if (w < 1 || w > 1024 || h < 1 || h > 1024 || offset < 0) return;
            size = Math.max(size, start + offset + w * h * 4);
        }
        if (size <= pixelLimit) return { index, size };
    }
    function openAsync() {
        // The installed main and cockpit atlases expand to 7.6 MiB and 0.82 MiB.
        const input = fs.createReadStream(source, { end: 4 * 1024 * 1024 });
        const inflate = zlib.createGunzip({ chunkSize: 65536 });
        let prefix = Buffer.alloc(0), pixels, directory, length = 0;
        cancel = () => {
            cancel = null;
            prefix = pixels = directory = null;
            input.destroy();
            inflate.destroy();
        };
        function failed() { if (cancel) cancel(); }
        input.on('error', failed);
        inflate.on('error', failed);
        inflate.on('data', chunk => {
            if (!cancel) return;
            if (!pixels) {
                prefix = prefix.length ? Buffer.concat([prefix, chunk]) : chunk;
                if (prefix.length < 4) return;
                const header = 4 + prefix.readUInt32LE(0);
                if (header > headerLimit) { failed(); return; }
                if (prefix.length < header) return;
                directory = readIndex(prefix);
                if (!directory) { failed(); return; }
                pixels = Buffer.allocUnsafe(directory.size);
                chunk = prefix;
                prefix = null;
            }
            if (length + chunk.length > pixels.length) { failed(); return; }
            chunk.copy(pixels, length);
            length += chunk.length;
        });
        inflate.on('end', () => {
            if (!cancel) return;
            cancel = null;
            if (!pixels || pixels.length !== length) return;
            raw = pixels;
            entries = directory.index;
            onReady();
        });
        input.pipe(inflate);
    }
    let waiting = !!onReady;
    if (!waiting) {
        try {
            const bytes = zlib.gunzipSync(fs.readFileSync(source)), directory = readIndex(bytes);
            if (directory && directory.size === bytes.length) { raw = bytes; entries = directory.index; }
        } catch (_) { /* Optional artwork. */ }
    }
    function artwork(name) {
        if (weatherEnabled && name.startsWith('cockpit-weather:')) {
            if (!weatherArtwork) weatherArtwork = loadArtwork('cockpit-weather.rgba.gz', onReady);
            return weatherArtwork(name.slice('cockpit-weather:'.length));
        }
        if (waiting) { waiting = false; openAsync(); }
        const entry = entries && Object.prototype.hasOwnProperty.call(entries, name) && entries[name];
        if (!entry) return null;
        if (!entry.image) {
            const [w, h, offset] = entry;
            entry.image = makeImage(w, h, raw.subarray(start + offset, start + offset + w * h * 4));
        }
        return entry.image;
    }
    artwork.close = () => {
        weatherEnabled = waiting = false;
        if (weatherArtwork) { weatherArtwork.close(); weatherArtwork = null; }
        if (cancel) cancel();
        if (entries) Object.keys(entries).forEach(key => { if (entries[key].image) dropImage(entries[key].image); });
        entries = raw = null;
    };
    return artwork;
}

async function loadPhoto(url, get, w = 528, h = 297, contain = false, current = () => true) {
    const address = new URL(url);
    if (address.hostname === 'imagenes.elpais.com' && address.pathname.startsWith('/resizer/v2/')) {
        address.searchParams.set('width', '640');
    }
    const bytes = await get(address.href, 3 * 1024 * 1024);
    if (!current()) throw Object.assign(new Error('IMAGE_CANCELLED'), { code: 'IMAGE_CANCELLED' });
    return makeImage(w, h, await require('./photo-worker.js')(bytes, w, h, contain));
}

function readCache(file, limit = 256 * 1024, current = () => true) {
    return new Promise(resolve => {
        const chunks = [];
        let length = 0;
        const input = fs.createReadStream(file, { end: limit });
        input.on('error', () => resolve(null));
        input.on('data', chunk => { length += chunk.length; chunks.push(chunk); });
        input.on('end', () => {
            if (length > limit || !current()) return resolve(null);
            try { resolve(JSON.parse(Buffer.concat(chunks, length).toString('utf8'))); }
            catch (_) { resolve(null); }
        });
    });
}

function networkDetail(code) {
    if (code === 'UPLINK_OFFLINE') return 'Conexión de la Store no disponible';
    if (code === 'UPLINK_APP') return 'Acceso a internet de BMWLauncher pendiente';
    if (/^(?:UPLINK_DNS|ENOTFOUND|ENODATA|ESERVFAIL|EREFUSED|EAI_AGAIN|ETIMEOUT)$/.test(code)) return 'Fallo de DNS';
    if (/^(?:ERR_TLS_|CERT_|UNABLE_TO_|SELF_SIGNED_|DEPTH_ZERO_)/.test(code)) return 'Fallo al verificar la conexión segura';
    if (/^HTTP_\d{3}$/.test(code)) return 'El servidor devolvió ' + code.slice(5);
    if (/^(?:ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|ECONNRESET|ECONNREFUSED)$/.test(code)) return 'Sin respuesta del servidor';
    if (code === 'UPLINK_WORKER' || code === 'EACCES' || code === 'ENOENT') return 'Conexión de BMWLauncher no disponible';
    return 'Fuente temporalmente no disponible';
}

function createData({ cacheFile, fixture, get = download, photo = loadPhoto, now: clock = Date.now }, changed) {
    const cache = {};
    let restoring = !!cacheFile && !fixture, deferred, writing, saveAgain = false, newsJob;
    const data = { energy: mockEnergy,
        weather: fixture ? fixture.weather : undefined,
        news: fixture ? fixture.news : undefined,
        weatherStatus: fixture ? 'ready' : 'location', newsStatus: 'loading', photo: null, photoStatus: 'unavailable' };
    let nextNews = 0;
    let photoUrl;
    let photoRequest = 0;
    let closed = false;
    const weather = createWeather({ get, parse: parseWeather, url: weatherUrl, now: clock,
        store(item) { cache.weather = item; save(); }
    }, (value, status, at) => {
        data.weather = value; data.weatherStatus = status; data.weatherUpdatedAt = at;
        data.weatherDetail = status === 'offline' ? 'No se pudo actualizar el pronóstico' : '';
        changed('weather');
    });

    function save() {
        if (!cacheFile) return;
        if (writing) { saveAgain = true; return; }
        saveAgain = false;
        const tmp = cacheFile + '.tmp';
        const snapshot = JSON.stringify(cache);
        writing = new Promise(resolve => fs.writeFile(tmp, snapshot, { mode: 0o600 }, err => {
            if (err) resolve(); else fs.rename(tmp, cacheFile, resolve);
        })).then(() => {
            writing = undefined;
            if (saveAgain) { save(); return writing; }
        });
    }

    function cancelNews() {
        if (!newsJob) return;
        newsJob.cancelled = true;
        newsJob.emit('cancel');
        newsJob = undefined;
    }

    function refresh(now, location, newsVisible = true, weatherVisible = newsVisible) {
        if (fixture || closed) return;
        if (restoring) { deferred = [location, newsVisible, weatherVisible]; return; }
        weather.update(location, now, weatherVisible);
        if (!newsVisible) { cancelNews(); return; }
        if (newsJob || now < nextNews) return;
        const job = new EventEmitter();
        newsJob = job;
        loadNews(get, job).then(value => {
            if (newsJob !== job) return;
            newsJob = undefined;
            cache.news = { at: clock(), value };
            data.news = value;
            data.newsStatus = 'ready';
            data.newsDetail = '';
            nextNews = cache.news.at + newsInterval;
            save();
            changed('news');
        }, err => {
            if (newsJob !== job) return;
            newsJob = undefined;
            const code = String(err.code || '');
            data.newsStatus = 'offline';
            data.newsDetail = networkDetail(code);
            nextNews = clock() + retryInterval;
            changed('news');
        });
    }

    const ready = restoring ? readCache(cacheFile, undefined, () => !closed).then(saved => {
        restoring = false;
        if (closed) return;
        if (saved) {
            const item = saved.news, now = clock();
            if (item && Number.isFinite(item.at) && item.at <= now && Array.isArray(item.value) && item.value.length <= 20 &&
                item.value.every(row => row && ['title', 'summary', 'url', 'source'].every(k => typeof row[k] === 'string'))) {
                data.news = item.value;
                data.newsStatus = 'ready';
                cache.news = item;
                nextNews = item.at + newsInterval;
                changed('news');
            }
            cache.weather = saved.weather;
            weather.restore(saved.weather);
        }
        if (deferred) refresh(clock(), deferred[0], deferred[1], deferred[2]);
        deferred = undefined;
    }) : Promise.resolve();

    return {
        data, ready, refresh,
        weatherSnapshot: weather.snapshot,
        suspend(keepWeather) {
            cancelNews();
            if (deferred) { deferred[1] = false; deferred[2] = !!keepWeather; }
            if (!keepWeather) weather.suspend();
            if (data.photoStatus === 'loading') { photoRequest++; photoUrl = undefined; data.photoStatus = 'unavailable'; }
        },
        showPhoto(url) {
            if (closed || (fixture && !fixture.newsPhoto) || url === photoUrl) return;
            photoUrl = url;
            const request = ++photoRequest;
            if (data.photo) { dropImage(data.photo); data.photo = null; }
            data.photoStatus = url ? 'loading' : 'unavailable';
            if (!url) return;
            photo(url, fixture ? fixture.newsPhoto : get, newsPhotoSize.width, newsPhotoSize.height, false,
                () => !closed && request === photoRequest).then((image) => {
                if (closed || request !== photoRequest) { dropImage(image); return; }
                data.photo = image;
                data.photoStatus = 'ready';
                changed('photo');
            }).catch(() => {
                if (closed || request !== photoRequest) return;
                data.photoStatus = 'unavailable';
                changed('photo');
            });
        },
        close() {
            closed = true;
            cancelNews();
            weather.close();
            if (data.photo) { dropImage(data.photo); data.photo = null; }
            return writing || ready;
        }
    };
}

module.exports = { createData, readCache, loadArtwork, loadNews, loadPhoto, parseFeed, parseWeather, weatherUrl, networkDetail };
