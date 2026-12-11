'use strict';

const { execFile } = require('child_process');
const { EventEmitter } = require('events');
const { StringDecoder } = require('string_decoder');
const zlib = require('zlib');
const sax = require('./vendor/sax');

const url = 'https://www.ondachannels.com/epg/RADIO.xml.gz';
const compressedLimit = 3 * 1024 * 1024;
const expandedLimit = 20 * 1024 * 1024;
const hour = 3600000;

function timestamp(text) {
    const m = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)\s*([+-]\d\d)(\d\d)$/.exec(text || '');
    if (!m) return NaN;
    return Date.parse(m[1] + '-' + m[2] + '-' + m[3] + 'T' + m[4] + ':' + m[5] + ':' + m[6] + m[7] + ':' + m[8]);
}

function guideParser(now) {
    const parser = sax.parser(true);
    const channels = Object.create(null);
    let entry, depth = 0, titleDepth = 0, count = 0;
    parser.onopentag = (tag) => {
        depth++;
        if (depth === 2 && tag.name === 'programme') entry = {
            channel: tag.attributes.channel, start: timestamp(tag.attributes.start),
            end: timestamp(tag.attributes.stop), name: ''
        };
        else if (entry && depth === 3 && tag.name === 'title' && !entry.name) titleDepth = depth;
    };
    parser.ontext = parser.oncdata = (text) => {
        if (entry && titleDepth) entry.name = (entry.name + text).slice(0, 150);
    };
    parser.onclosetag = () => {
        if (titleDepth === depth) titleDepth = 0;
        if (entry && depth === 2) {
            if (count < 6000 && entry.channel && entry.channel.length <= 120 && entry.name.trim() &&
                entry.start >= now - 12 * hour && entry.start < now + 30 * hour &&
                (!Number.isFinite(entry.end) || (entry.end > entry.start && entry.end > now))) {
                if (!channels[entry.channel]) channels[entry.channel] = [];
                channels[entry.channel].push({ start: entry.start, end: entry.end, name: entry.name.trim() });
                count++;
            }
            entry = undefined;
        }
        depth--;
    };
    return {
        write(text) { parser.write(text); },
        finish() {
            parser.close();
            for (const items of Object.values(channels)) {
                items.sort((a, b) => a.start - b.start);
                items.forEach((item, i) => {
                    if (Number.isFinite(item.end)) return;
                    const next = items[i + 1];
                    item.end = next ? Math.min(next.start, item.start + 12 * hour) :
                        Math.max(item.start + 2 * hour, Math.min(item.start + 12 * hour, now + 15 * 60000));
                });
            }
            return channels;
        }
    };
}

function decode(bytes, owner) {
    return new Promise((resolve, reject) => {
        if (owner.cancelled) { reject(new Error('CANCELLED')); return; }
        const child = execFile(process.execPath, [__filename], { maxBuffer: 2 * 1024 * 1024, timeout: 8000 },
            (error, stdout) => {
                owner.removeListener('cancel', cancel);
                if (error) return reject(error);
                try { resolve(JSON.parse(stdout)); }
                catch (badGuide) { reject(badGuide); }
            });
        function cancel() { child.kill(); }
        owner.once('cancel', cancel);
        child.stdin.on('error', () => {});
        child.stdin.end(bytes);
    });
}

function createRadioGuide(get, invalidate) {
    let owner, next = 0, channels = {};
    return {
        update(now, visible) {
            if (!visible && owner) {
                const previous = owner;
                owner = null;
                previous.cancelled = true;
                previous.emit('cancel');
            }
            if (!get || !visible || owner || now < next) return;
            const job = owner = new EventEmitter();
            Promise.resolve().then(() => get(url, compressedLimit, 20000, job)).then(bytes => decode(bytes, job))
                .then(value => {
                    if (owner !== job) return;
                    channels = value; next = Date.now() + 30 * 60000;
                    invalidate();
                }, () => {
                    if (owner === job) next = Date.now() + 60000;
                }).then(() => { if (owner === job) owner = null; });
        },
        programme(station, now) {
            const items = station && station.epg && Object.prototype.hasOwnProperty.call(channels, station.epg) && channels[station.epg];
            return items && items.find(item => item.start <= now && now < item.end);
        }
    };
}

if (require.main === module) {
    const parser = guideParser(Date.now());
    const utf8 = new StringDecoder('utf8');
    const gunzip = zlib.createGunzip();
    let size = 0;
    function fail() { process.exit(1); }
    gunzip.on('data', bytes => {
        size += bytes.length;
        if (size > expandedLimit) return fail();
        try { parser.write(utf8.write(bytes)); }
        catch (_) { fail(); }
    });
    gunzip.on('error', fail);
    gunzip.on('end', () => {
        try {
            parser.write(utf8.end());
            process.stdout.write(JSON.stringify(parser.finish()));
        } catch (_) { fail(); }
    });
    process.stdin.pipe(gunzip);
}

module.exports = { createRadioGuide, guideParser, timestamp };
