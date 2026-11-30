'use strict';

const fs = require('fs');
const crypto = require('crypto');
const { inflate, parseGuide, parseFanart } = require('./tdt-catalog');
const maxBytes = 4 * 1024 * 1024;
const [kind, file] = process.argv.slice(2);

function read(input) {
    return new Promise((resolve, reject) => {
        let size = 0;
        const chunks = [];
        input.on('data', chunk => {
            size += chunk.length;
            if (size > maxBytes) input.destroy(new Error('Gu?a demasiado grande'));
            else chunks.push(chunk);
        });
        input.on('error', reject);
        input.on('end', () => resolve(Buffer.concat(chunks)));
    });
}

const send = message => new Promise((resolve, reject) => {
    process.send(message, error => { if (error) reject(error); else resolve(); });
});

async function sendRows(type, iterable, group) {
    let rows = [], length = 0;
    for (const row of iterable) {
        length += Buffer.byteLength(JSON.stringify(row));
        rows.push(row);
        if (length >= 32 * 1024 || rows.length >= 128) {
            await send({ type, group, rows });
            rows = []; length = 0;
        }
    }
    if (rows.length) await send({ type, group, rows });
}

async function run() {
    const bytes = await read(file ? fs.createReadStream(file) : process.stdin);
    const hash = crypto.createHash('sha256').update(bytes).digest('hex');
    const data = await inflate(bytes);
    if (kind === 'epg') {
        const { downloadedAt, start, end, aliases } = parseGuide(data);
        const ids = new Map(), names = [];
        for (const [name, schedule] of aliases) {
            if (!schedule) continue;
            if (!ids.has(schedule)) ids.set(schedule, ids.size);
            names.push([name, ids.get(schedule)]);
        }
        await send({ type: 'guide', downloadedAt, start, end });
        for (const [schedule, group] of ids) await sendRows('schedule', schedule, group);
        await sendRows('aliases', names);
    } else {
        await sendRows('fanart', parseFanart(data));
    }
    await send({ type: 'done', hash });
}
process.once('disconnect', () => process.exit(0));
run().then(() => process.disconnect(), () => process.exit(1));
