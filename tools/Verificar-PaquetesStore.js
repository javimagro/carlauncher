'use strict';

// Local Store tooling, Node on the PC. No packages are installed.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const assert = require('node:assert/strict'), crypto = require('node:crypto');
const [storePath, rootPath, version] = process.argv.slice(2);
if (!version) throw Error('Uso: node tools/Verificar-PaquetesStore.js MGU_STORE CARPETA_USB_BMWLAUNCHER VERSION');
const store = path.resolve(storePath), root = path.resolve(rootPath);
const updater = require(path.join(store, 'native/mgu-updater/js/sources'));
const { untgz } = require(path.join(store, 'native/mgu-updater/js/tar'));
const donor = require(path.join(store, 'tools/test/synthetic_donor'));
const { build } = require(path.join(store, 'tools/oap_link'));
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const expected = { javi_carlauncher: version, 'javi-carlab': version, 'javi-ccu-gate': '1.1.0',
    'javi-aa-format': '1.0.11', 'javi-render-climate': '1.0.1' };
async function run() {
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'bmw-store-check-'));
    try {
        const source = updater.reader({ type: 'usb', root }, { maxBuildBytes: 128 * 1024 * 1024 });
        const cat = await source.catalog(), entries = cat.components || cat.entries;
        assert.deepEqual(cat.skipped || [], []);
        assert.deepEqual(entries.map(e => e.id).sort(), Object.keys(expected).sort());
        for (const entry of entries) {
            assert.equal(entry.version, expected[entry.id]); assert(entry.mguHmi.includes('ID8'));
            const raw = await source.files(null, null, entry.path);
            const files = raw.map(f => Object.assign({}, f, { name: f.name.slice(entry.path.length + 1) }));
            const packed = await updater.packComponent(entry, files);
            if (entry.kind === 'app') {
                for (const id of Object.keys(expected).filter(k => k !== entry.id)) assert.equal(entry.requires[id], expected[id]);
                const app = path.join(root, entry.path), donorFile = donor.tgz(path.join(work, 'donor.tgz'), { version: '24.10.2', main: 'javascript/runner.js' });
                const linked = build(app, path.join(work, 'linked.tgz'), { donors: [donorFile] });
                assert.equal(linked.version, version);
                const pkg = require(path.join(app, 'package/package.json'));
                assert.equal(pkg.version, version);
                assert.equal(require(path.join(app, 'package/npm-shrinkwrap.json')).version, version);
                assert.equal(require(path.join(app, 'package/rhmiData/application.json')).application.version, version);
                console.log('Enlace OAP con donante sintético:', linked.moduleCount, 'módulos');
            } else {
                const payload = new Map((await untgz(packed, 128 * 1024 * 1024)).map(f => [f.name, f.data]));
                const manifest = JSON.parse(payload.get('component.json'));
                if (entry.id === 'javi-carlab') assert.deepEqual(manifest.restart, ['javi-carlab.service']);
                for (const f of manifest.files) {
                    assert.equal(sha(payload.get('files/' + f.path)), f.sha256, f.path);
                    if (entry.preload || f.path.startsWith('bin/') && !f.path.includes('.')) assert.equal(f.mode, '0755', f.path);
                }
                if (entry.id === 'javi-render-climate') {
                    assert.equal(entry.requires['mgu-render'], '0.6.32');
                    assert.equal(sha(payload.get('files/mgu-render')), '840cde2e83b742a9b548355bd49e32626b3f52c9ffa2305f21beb6027f1b0f06');
                    assert(payload.get('files/start.sh').toString().includes('c5d444c5627c3a36a3548b32fa055b6f7feb6a84e1d6f3ea3138d837d1480b93'));
                    assert(payload.has('dropins/mgu-render.service.d/70-bmwlauncher-climate.conf'));
                }
            }
            console.log(entry.id, entry.version, files.length, 'archivos de origen');
        }
    } finally { fs.rmSync(work, { recursive: true, force: true }); }
}
run().catch(err => { console.error(err); process.exitCode = 1; });
