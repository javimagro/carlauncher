'use strict';

const path = require('path');
const { URL } = require('url');
const { EventEmitter } = require('events');
const download = require('./drivehub-network');
const child = require('child_process');
const { makeImage } = require('./vendor/kit_record.js');

// One active download/decode, at most eight pending requests. Obsolete focus
// requests are discarded before download and can cancel the transport or decoder.
const maxBytes = 3 * 1024 * 1024;
function createPhotoLoader() {
    const jobs = [];
    let active, closed = false;
    const cancelled = () => Object.assign(new Error('IMAGE_CANCELLED'), { code: 'IMAGE_CANCELLED' });

    function decode(bytes, w, h, contain, owner) {
        return new Promise((resolve, reject) => {
            const worker = child.spawn(process.execPath, [path.join(__dirname, 'photo-worker.js'), String(w), String(h), contain ? '1' : '0'],
                { stdio: ['pipe', 'pipe', 'ignore'] });
            const pixels = Buffer.alloc(w * h * 4);
            let count = 0, settled = false, termination;
            const timer = setTimeout(() => abort(new Error('IMAGE_TIMEOUT')), 10000);
            function finish(error) {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                owner.removeListener('cancel', cancel);
                if (error) reject(error);
                else resolve(makeImage(w, h, pixels));
            }
            function abort(error) {
                if (settled || termination) return;
                termination = error;
                worker.kill('SIGKILL');
            }
            function cancel() { abort(cancelled()); }
            owner.once('cancel', cancel);
            worker.on('error', finish);
            worker.stdin.on('error', abort);
            worker.stdout.on('data', (chunk) => {
                if (settled || termination) return;
                if (count + chunk.length > pixels.length) { abort(new Error('IMAGE_SIZE')); return; }
                chunk.copy(pixels, count);
                count += chunk.length;
            });
            worker.on('close', code => finish(termination || (code || count !== pixels.length ? new Error('IMAGE_DECODE') : null)));
            worker.stdin.end(bytes);
        });
    }

    function next() {
        if (active || closed) return;
        const job = jobs.shift();
        if (!job) return;
        if (!job.current()) { job.reject(cancelled()); next(); return; }
        const owner = new EventEmitter();
        active = { job, owner };
        Promise.resolve().then(() => {
            if (owner.cancelled || !job.current()) throw cancelled();
            return job.get === download ? download(job.url, maxBytes, undefined, undefined, owner) :
                job.get(job.url, maxBytes, undefined, owner);
        }).then(bytes => {
            if (owner.cancelled || !job.current()) throw cancelled();
            if (!Buffer.isBuffer(bytes) || bytes.length > maxBytes) throw new Error('IMAGE_SIZE');
            return decode(bytes, job.w, job.h, job.contain, owner);
        }).then(job.resolve, job.reject).then(() => { active = null; next(); });
    }

    function cancelActive() {
        if (!active || active.owner.cancelled) return;
        active.owner.cancelled = true;
        active.owner.emit('cancel');
    }

    function prune() {
        if (active && !active.job.current()) cancelActive();
        for (let i = jobs.length - 1; i >= 0; i--) {
            if (!jobs[i].current()) jobs.splice(i, 1)[0].reject(cancelled());
        }
    }
    return {
        load(url, get, w = 528, h = 297, contain = false, current = () => true) {
            if (closed) return Promise.reject(cancelled());
            prune();
            let address;
            try { address = new URL(url); } catch (error) { return Promise.reject(error); }
            if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || w > 1024 || h > 1024) return Promise.reject(new Error('IMAGE_SIZE'));
            if (address.hostname === 'imagenes.elpais.com' && address.pathname.startsWith('/resizer/v2/')) address.searchParams.set('width', '640');
            return new Promise((resolve, reject) => {
                if (jobs.length === 8) jobs.shift().reject(cancelled());
                jobs.push({ url: address.href, get, w, h, contain, current, resolve, reject });
                next();
            });
        },
        prune,
        close() {
            closed = true;
            jobs.splice(0).forEach((job) => job.reject(cancelled()));
            cancelActive();
        }
    };
}

module.exports = { createPhotoLoader };
