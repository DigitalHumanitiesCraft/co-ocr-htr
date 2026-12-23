/**
 * Static server for docs/, used by the Playwright specs. Node only, so that
 * neither CI nor a developer machine fetches a server package at test time.
 * Usage: node scripts/serve.js [port]
 */
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const port = Number(process.argv[2]) || 3210;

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

const server = createServer(async (req, res) => {
    try {
        const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
        const file = join(ROOT, path.endsWith('/') ? `${path}index.html` : path);
        if (!file.startsWith(ROOT.endsWith(sep) ? ROOT : ROOT + sep) || !(await stat(file)).isFile()) throw new Error('Not a file');
        res.writeHead(200, { 'Content-Type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
        createReadStream(file).on('error', () => res.destroy()).pipe(res);
    } catch {
        res.writeHead(404).end('Not found');
    }
});

// The folder may hold config.local.js with API keys, so only this machine may connect
server.listen(port, 'localhost', () => console.log(`Serving docs/ at http://localhost:${port}`));
