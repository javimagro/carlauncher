'use strict';

const crypto = require('crypto');
const http = require('http');
const net = require('net');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');
const { lookupForUplink } = require('./drivehub-network.js');
const { mediaUrl } = require('./tdt-catalog.js');
const createDashRelay = require('./tdt-dash-relay');

function startProxy(lookup, extraOrigins) {
    const permitted = new Set(extraOrigins || []);
    function radioUrl(value) {
        try {
            const url = new URL(value);
            if (!url.username && !url.password && permitted.has(url.origin)) return url.href;
        } catch (_) { /* Invalid proxy target. */ }
        return '';
    }
    const dash = createDashRelay(lookup, undefined, fs.readFileSync(path.join(__dirname, 'bin/ca-certificates.crt')));
    const secret = crypto.randomBytes(24).toString('hex');
    const authorization = 'Basic ' + Buffer.from('tdt:' + secret).toString('base64');
    const sockets = new Set();
    function track(socket) {
        sockets.add(socket);
        socket.once('close', () => sockets.delete(socket));
        socket.setTimeout(15000, () => socket.destroy());
        return socket;
    }

    const server = http.createServer((req, res) => {
        if (dash.handle(req, res)) return;
        const target = mediaUrl(req.url) || radioUrl(req.url);
        if (req.headers['proxy-authorization'] !== authorization) {
            res.writeHead(407, { 'Proxy-Authenticate': 'Basic realm="TDTWorld"' }); res.end();
            return;
        }
        if (!target.startsWith('http://') || !['GET', 'HEAD'].includes(req.method)) {
            res.writeHead(403); res.end();
            return;
        }
        const url = new URL(target);
        const headers = Object.assign({}, req.headers, { host: url.host, connection: 'close' });
        delete headers['proxy-authorization'];
        delete headers['proxy-connection'];
        const upstream = http.request({ hostname: url.hostname, port: url.port || undefined, lookup, path: url.pathname + url.search,
            method: req.method, headers }, (reply) => {
            res.writeHead(reply.statusCode, reply.headers);
            reply.on('error', () => res.destroy());
            reply.pipe(res);
        });
        upstream.on('socket', track);
        upstream.on('error', () => {
            if (!res.headersSent) { res.writeHead(502); res.end(); }
            else res.destroy();
        });
        res.on('close', () => upstream.destroy());
        upstream.end();
    });
    server.on('connection', track);
    server.on('connect', (req, client, head) => {
        if (req.headers['proxy-authorization'] !== authorization) {
            client.end('HTTP/1.1 407 Proxy Authentication Required\r\nProxy-Authenticate: Basic realm="TDTWorld"\r\n\r\n');
            return;
        }
        const target = /^([a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}):(\d{1,5})$/i.exec(req.url);
        if (!target || (target[2] !== '443' && !permitted.has('https://' + req.url.toLowerCase()))) {
            client.end('HTTP/1.1 403 Forbidden\r\n\r\n');
            return;
        }
        const upstream = track(net.connect({ host: target[1], port: Number(target[2]), lookup }, () => {
            client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
            if (head.length) upstream.write(head);
            client.pipe(upstream).pipe(client);
        }));
        upstream.on('error', () => client.destroy());
        client.on('error', () => upstream.destroy());
        client.on('close', () => upstream.destroy());
    });
    return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => resolve({
            url: 'http://tdt:' + secret + '@127.0.0.1:' + server.address().port,
            dashUrl: dash.attach('http://127.0.0.1:' + server.address().port),
            close() {
                dash.close();
                for (const socket of sockets) socket.destroy();
                server.close();
            }
        }));
    });
}

if (require.main === module) {
    Promise.resolve().then(() => startProxy(lookupForUplink(), process.argv.slice(2))).then((proxy) => {
        process.once('disconnect', () => proxy.close());
        process.send({ url: proxy.url, dashUrl: proxy.dashUrl });
    }, () => { process.exitCode = 1; if (process.connected) process.disconnect(); });
}

module.exports = startProxy;
