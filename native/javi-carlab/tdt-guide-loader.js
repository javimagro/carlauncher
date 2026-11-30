'use strict';

const path = require('path');
const { fork } = require('child_process');

function createGuideLoader() {
    const jobs = new Set();

    function load(kind, source) {
        return new Promise((resolve, reject) => {
            const file = typeof source === 'string';
            const child = fork(path.join(__dirname, 'tdt-guide-worker.js'), file ? [kind, source] : [kind],
                { stdio: [file ? 'ignore' : 'pipe', 'ignore', 'ignore', 'ipc'] });
            const schedules = [], fanart = new Map();
            let guide, finished = false;
            const timer = setTimeout(() => cancel(), 20000);

            function finish(result) {
                if (finished) return;
                finished = true; clearTimeout(timer); jobs.delete(cancel);
                if (result) resolve(result);
                else reject(new Error('Gu?a de TDT no disponible'));
            }
            function cancel() {
                child.kill();
                finish();
            }

            jobs.add(cancel);
            child.once('error', cancel);
            child.once('exit', () => finish());
            if (child.stdin) {
                child.stdin.once('error', cancel);
                child.stdin.end(source);
            }
            child.on('message', message => {
                if (finished) return;
                if (message.type === 'guide') {
                    guide = { downloadedAt: message.downloadedAt, start: message.start, end: message.end, aliases: new Map() };
                } else if (message.type === 'schedule') {
                    const rows = schedules[message.group] || (schedules[message.group] = []);
                    message.rows.forEach(row => rows.push(row));
                } else if (message.type === 'aliases') {
                    message.rows.forEach(([name, group]) => guide.aliases.set(name, schedules[group] || []));
                } else if (message.type === 'fanart') {
                    message.rows.forEach(([key, url]) => fanart.set(key, url));
                } else if (message.type === 'done') {
                    finish({ value: guide || fanart, hash: message.hash });
                }
            });
        });
    }

    return { load, cancel() { jobs.forEach(cancel => cancel()); } };
}

module.exports = { createGuideLoader };
