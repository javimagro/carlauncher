'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

function loadCatalog() {
    return new Promise((resolve, reject) => {
        fs.readFile(path.join(__dirname, 'radio-catalog.json.gz'), (error, bytes) => {
            if (error) return reject(error);
            zlib.gunzip(bytes, (err, raw) => {
                if (err) return reject(err);
                try { resolve(JSON.parse(raw.toString('utf8'))); }
                catch (badCatalog) { reject(badCatalog); }
            });
        });
    });
}

function readLogo(entry) {
    const [offset, length] = entry;
    return new Promise((resolve, reject) => {
        fs.open(path.join(__dirname, 'radio-logos.bin'), 'r', (error, fd) => {
            if (error) return reject(error);
            const bytes = Buffer.alloc(length);
            fs.read(fd, bytes, 0, length, offset, (err, count) => {
                fs.close(fd, () => {
                    if (err || count !== length) reject(err || new Error('SHORT_LOGO'));
                    else resolve(bytes);
                });
            });
        });
    });
}

module.exports = { loadCatalog, readLogo };
