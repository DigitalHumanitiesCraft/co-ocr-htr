// Run the actual service worker under the Pages subpath, outside the dev origin.
import { once } from 'node:events';
import { chromium, firefox, webkit, expect } from '@playwright/test';
import { createSiteServer } from './serve.js';

const mount = '/co-ocr-htr/';
for (const engine of [chromium, firefox, webkit]) await checkOffline(engine);

async function checkOffline(engine) {
    const server = await createSiteServer(process.argv[2], mount);
    const browser = await engine.launch();
    try {
        server.listen(0, '127.0.0.1');
        await once(server, 'listening');
        const base = `http://demo.localhost:${server.address().port}${mount}`;
        const page = await browser.newPage();
        page.setDefaultTimeout(30_000);
        await page.route('**/*', route => route.request().url().startsWith(base) ? route.continue() : route.abort());
        await page.goto(base);
        await page.waitForFunction(() => !!navigator.serviceWorker?.controller);
        // Playwright's offline emulation can reject navigation before it reaches
        // the worker in Firefox and WebKit. Drop every connection at the origin.
        server.removeAllListeners('request');
        server.on('request', request => request.destroy());
        if (engine === chromium) await page.context().setOffline(true);
        await page.reload();
        await page.locator('[data-action="load-demo"]').click();
        await expect(page.locator('#transcriptionText')).toHaveValue(/^SEFD LEDGER/);
        await expect(page.locator('#osd-viewer canvas').first()).toBeVisible();
        console.log(engine.name(), 'offline demo passed.');
    } finally {
        if (server.listening) server.close();
        await browser.close();
    }
}
