'use strict';

const dns = require('dns');
const fs = require('fs');
const https = require('https');
const path = require('path');
const { URL } = require('url');

let ignCa;

function lookupForUplink() {
    const lease = JSON.parse(fs.readFileSync('/run/mgu-uplink/lease.json', 'utf8'));
    if (!Array.isArray(lease.dns) || !lease.dns.length) throw Object.assign(new Error('DNS'), { code: 'UPLINK_DNS' });
    const resolver = new dns.Resolver();
    resolver.setServers(lease.dns);
    return (host, options, done) => {
        resolver.resolve4(host, (error, addresses) => {
            if (error) return done(error);
            const address = addresses.find((value) => {
                const [a, b] = value.split('.').map(Number);
                return a > 0 && a < 224 && a !== 10 && a !== 127
                    && !(a === 100 && b >= 64 && b <= 127) && !(a === 169 && b === 254)
                    && !(a === 172 && b >= 16 && b <= 31) && !(a === 192 && b === 168);
            });
            if (!address) return done(Object.assign(new Error('DNS'), { code: 'UPLINK_DNS' }));
            return done(null, address, 4);
        });
    };
}

function download(url, limit, lookup, redirects = 3, owner) {
    return new Promise((resolve, reject) => {
        if (owner && owner.cancelled) { reject(new Error('CANCELLED')); return; }
        const address = new URL(url);
        if (address.protocol !== 'https:' || address.username || address.password || address.port
            || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(address.hostname)) {
            reject(new Error('Se requiere un dominio HTTPS'));
            return;
        }
        // The IGN chain uses a root newer than Node 8's bundled certificates.
        const ign = address.hostname === 'www.ign.es';
        if (ign && !ignCa) {
            ignCa = fs.readFileSync(path.join(__dirname, 'bin/ca-certificates.crt'));
        }
        const request = https.get({
            hostname: address.hostname, path: address.pathname + address.search, lookup,
            ca: ign ? ignCa : undefined,
            headers: { 'User-Agent': 'BMWLauncher/0.2 (+https://github.com/javimagro/carlauncher)', 'Accept-Encoding': 'identity' }
        }, (res) => {
            if (redirects && [301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
                res.resume();
                try { resolve(download(new URL(res.headers.location, address).href, limit, lookup, redirects - 1, owner)); }
                catch (error) { reject(error); }
                return;
            }
            if (res.statusCode !== 200) {
                res.resume();
                reject(Object.assign(new Error('HTTP ' + res.statusCode), { code: 'HTTP_' + res.statusCode }));
                return;
            }
            const chunks = [];
            let size = 0;
            res.on('error', reject);
            res.on('aborted', () => reject(new Error('Respuesta interrumpida')));
            res.on('data', (chunk) => {
                size += chunk.length;
                if (size > limit) res.destroy(new Error('Respuesta demasiado grande'));
                else chunks.push(chunk);
            });
            res.on('end', () => resolve(Buffer.concat(chunks)));
        });
        const deadline = setTimeout(() => request.destroy(Object.assign(new Error('Tiempo de espera agotado'), {
            code: 'ETIMEDOUT'
        })), 8500);
        function cancel() { request.destroy(new Error('CANCELLED')); }
        if (owner) owner.once('cancel', cancel);
        request.on('close', () => {
            clearTimeout(deadline);
            if (owner) owner.removeListener('cancel', cancel);
        });
        request.on('error', reject);
    });
}

if (require.main === module) {
    const [url, limit] = process.argv.slice(2);
    Promise.resolve().then(() => download(url, Number(limit), lookupForUplink()))
        .then((bytes) => process.stdout.write(bytes))
        .catch((err) => {
            const code = String(err.code || '');
            process.stderr.write((/^[A-Z0-9_]{2,45}$/.test(code) ? code : 'UPLINK_WORKER') + '\n');
            process.exitCode = 1;
        });
}

module.exports = download;
module.exports.lookupForUplink = lookupForUplink;
module.exports.owned = (get, url, limit, owner) => get === download ? download(url, limit, undefined, undefined, owner) :
    get(url, limit, undefined, owner);
