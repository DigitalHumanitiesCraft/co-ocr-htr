// Run with Node alone. Pass a built site directory to check the artifact too.
import { APP_VERSION } from '../docs/js/utils/constants.js';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const docs = fileURLToPath(new URL('../docs/', import.meta.url));
assert.equal(APP_VERSION, JSON.parse(readFileSync(join(docs, 'package.json'), 'utf8')).version, 'Export version must match package.json');
const publicFiles = [
    'index.html', 'help.html', 'about.html', 'manifest.json', 'favicon.svg', 'sw.js',
    'config/instance.json', 'js/main.js', 'i18n/de.json', 'css/styles.css',
    'vendor/jszip/jszip.min.js', 'vendor/openseadragon/openseadragon.min.js',
    'vendor/fonts/fonts.css', 'assets/logo.png', 'assets/logo-icon.png',
    'samples/index.json', 'samples/example/ledger.png', 'samples/example/ledger.xml',
];
const privateFiles = [
    'assets/mock-document.jpg', 'config.local.js', 'config.local.example.js', 'tests/publication.test.js',
    'scripts/serve.js', 'package.json', 'package-lock.json', 'eslint.config.js',
    'AGENTS.md', 'CLAUDE.md', 'CLAUDE.local.md', '_config.yml',
    'samples/wecker/0010_p010.jpg', 'samples/raitbuch/fol_0v-1r.jpg',
];

assert(!existsSync(join(docs, '.nojekyll')), 'Pages must apply _config.yml');
const server = spawn(process.execPath, ['scripts/serve.js', '0'], {
    cwd: docs, stdio: ['ignore', 'pipe', 'inherit'], timeout: 30000,
});
try {
    const [line] = await once(server.stdout, 'data', { signal: AbortSignal.timeout(10000) });
    const base = line.toString().match(/http:\/\/localhost:\d+/)[0];
    for (const file of ['', ...publicFiles, ...privateFiles]) {
        const response = await fetch(base + '/' + file, { method: 'HEAD' });
        assert.equal(response.status, privateFiles.includes(file) ? 404 : 200, file);
    }
    console.log('Local server passed.');
} finally {
    server.kill();
}

if (process.argv[2]) {
    const site = process.argv[2];
    for (const file of publicFiles) assert(existsSync(join(site, file)), 'Missing ' + file);
    for (const item of readdirSync(site, { recursive: true, withFileTypes: true })) {
        if (item.isDirectory()) continue;
        const file = relative(site, join(item.parentPath, item.name)).replaceAll('\\', '/');
        assert(item.isFile() && (publicFiles.includes(file) || /^(css|i18n|js|vendor)\//.test(file)),
            'Unexpected build output ' + file);
    }
    console.log('Built site passed.');
}
