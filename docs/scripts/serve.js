/**
 * Static server for docs/, used by the Playwright specs. Node only, so that
 * neither CI nor a developer machine fetches a server package at test time.
 * Usage: node scripts/serve.js [port]
 */
import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const docs = fileURLToPath(new URL('..', import.meta.url));
const PUBLIC_FILES = new Set([
    '/assets/logo.png', '/assets/logo-icon.png',
    '/index.html', '/about.html', '/help.html', '/manifest.json',
    '/sw.js', '/favicon.svg', '/config/instance.json',
    '/samples/index.json', '/samples/example/ledger.png', '/samples/example/ledger.xml',
]);
const PUBLIC_ASSET = /^\/(css|i18n|js|vendor)\/([\w-]+\/)*[\w-][\w.-]*$/;

const TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.xml': 'application/xml; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.woff2': 'font/woff2',
};

export async function createSiteServer(directory = docs, mount = '/') {
    const root = await realpath(directory);
    return createServer(async (req, res) => {
        try {
            const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
            if (!path.startsWith(mount)) throw new Error('Outside site');
            const local = path.slice(mount.length - 1);
            const name = local === '/' ? '/index.html' : local;
            if (!PUBLIC_FILES.has(name) && !PUBLIC_ASSET.test(name)) throw new Error('Private path');
            const file = join(root, name);
            // A symlink in a public asset directory must not expose a private file.
            if (await realpath(file) !== file || !(await stat(file)).isFile()) throw new Error('Not a file');
            res.writeHead(200, { 'Content-Type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
            if (req.method === 'HEAD') return res.end();
            createReadStream(file).on('error', () => res.destroy()).pipe(res);
        } catch {
            res.writeHead(404).end('Not found');
        }
    });
}

if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const server = await createSiteServer();
    server.listen(Number(process.argv[2] ?? 3210), 'localhost', () => {
        console.log(`Serving coOCR/HTR at http://localhost:${server.address().port}`);
    });
}
