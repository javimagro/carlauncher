'use strict';

// Node 8 on Linux. Read only the explicitly selected processes and aggregate CPU ticks.
const fs = require('fs');

function microseconds() {
    const time = process.hrtime();
    return time[0] * 1000000 + Math.floor(time[1] / 1000);
}

function readText(file) { return fs.readFileSync(file, 'utf8'); }
function counter(value) { return Number.isSafeInteger(value) && value >= 0; }

function stat(text, pid) {
    // comm can contain spaces or ')' and is not included in the output.
    const separator = text.lastIndexOf(') ');
    if (!text.startsWith(pid + ' (') || separator < 0) return null;
    const fields = text.slice(separator + 2).trim().split(/\s+/);
    const user = Number(fields[11]), system = Number(fields[12]), start = Number(fields[19]);
    return counter(user) && counter(system) && counter(user + system) && start > 0 && counter(start) ?
        { start, ticks: user + system } : null;
}

function processSample(pid, read) {
    const dir = '/proc/' + pid + '/';
    try {
        const first = stat(read(dir + 'stat'), pid);
        if (!first) return null;
        const rss = /^VmRSS:\s+(\d+)\s+kB\s*$/m.exec(read(dir + 'status'));
        const last = stat(read(dir + 'stat'), pid);
        if (!last || first.start !== last.start || last.ticks < first.ticks) return null;
        const kib = rss && Number(rss[1]);
        return { start: last.start, ticks: last.ticks, rssKiB: counter(kib) ? kib : null };
    } catch (error) {
        if (error.code === 'ENOENT' || error.code === 'ESRCH') return null;
        throw error;
    }
}

function sample(targets, read = readText, now = microseconds) {
    const startUs = now();
    const row = /^cpu\s+([^\r\n]+)/m.exec(read('/proc/stat'));
    // guest and guest_nice are already included in user and nice.
    const counters = row ? row[1].trim().split(/\s+/).slice(0, 8).map(Number) : [];
    const total = counters.reduce((sum, value) => sum + value, 0);
    if (counters.length !== 8 || !counters.every(counter) || !counter(total)) throw Error('CPU global no disponible en /proc/stat');
    const processes = targets.map(target => processSample(target.pid, read));
    return { startUs, endUs: now(), total, processes };
}

function summary(targets, samples) {
    return targets.map((target, index) => {
        const instances = new Map();
        let last, lastTotal, unavailable = 0;
        for (const point of samples) {
            const value = point.processes[index];
            if (!value) unavailable++;
            else {
                if (!instances.has(value.start)) instances.set(value.start, {
                    start: value.start, samples: 0, cpuIntervals: 0, processTicks: 0, totalTicks: 0,
                    firstRssKiB: null, lastRssKiB: null, peakRssKiB: null
                });
                const instance = instances.get(value.start);
                instance.samples++;
                if (value.rssKiB !== null) {
                    if (instance.firstRssKiB === null) instance.firstRssKiB = value.rssKiB;
                    instance.lastRssKiB = value.rssKiB;
                    instance.peakRssKiB = Math.max(instance.peakRssKiB, value.rssKiB);
                }
                if (last && last.start === value.start) {
                    const used = value.ticks - last.ticks, available = point.total - lastTotal;
                    if (available > 0 && used >= 0 && used <= available) {
                        instance.processTicks += used;
                        instance.totalTicks += available;
                        instance.cpuIntervals++;
                    }
                }
            }
            last = value;
            lastTotal = point.total;
        }
        return Object.assign({}, target, { unavailable, instances: Array.from(instances.values(), instance => {
            const { processTicks, totalTicks, ...metrics } = instance;
            return Object.assign(metrics, { cpuPercentSystem: totalTicks ? +(100 * processTicks / totalTicks).toFixed(3) : null });
        }) });
    });
}

function run(args) {
    const [duration, ...pids] = args.map(Number);
    if (!Number.isInteger(duration) || duration < 2 || duration > 180 || pids.length < 2 || pids.length > 3 ||
        !pids.every(pid => Number.isInteger(pid) && pid > 0 && pid <= 0x7fffffff) || new Set(pids).size !== pids.length)
        throw Error('Uso: node tools/Medir-RecursosMapa.js SEGUNDOS_2_A_180 PID_BMWLAUNCHER PID_RENDERER [PID_NDS]');
    const roles = ['BMWLauncher', 'Renderer', 'NDS'];
    const targets = pids.map((pid, index) => ({ role: roles[index], pid }));
    const samples = [sample(targets)];
    if (samples[0].processes.every(value => !value)) throw Error('Ningún PID indicado está disponible');
    const deadline = samples[0].startUs + duration * 1000000;
    const timer = setInterval(() => {
        try {
            const point = sample(targets);
            samples.push(point);
            if (point.startUs < deadline && samples.length <= duration) return;
            clearInterval(timer);
            process.stdout.write(JSON.stringify({ targets, samples, summary: summary(targets, samples) }, null, 2) + '\n');
        } catch (error) {
            clearInterval(timer);
            fail(error);
        }
    }, 1000);
}

function fail(error) {
    process.stderr.write(error.message + '\n');
    process.exitCode = 1;
}

if (require.main === module) {
    try { run(process.argv.slice(2)); } catch (error) { fail(error); }
}

module.exports = { sample, summary };
