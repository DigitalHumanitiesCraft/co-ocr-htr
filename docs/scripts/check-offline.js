// Run the actual service worker under the Pages subpath, outside the dev origin.
import { once } from 'node:events';
import { chromium, expect } from '@playwright/test';
import { createSiteServer } from './serve.js';

const mount = '/co-ocr-htr/';
const server = await createSiteServer(process.argv[2], mount);
const browser = await chromium.launch();
try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = `http://demo.localhost:${server.address().port}${mount}`;
    const page = await browser.newPage();
    page.setDefaultTimeout(30_000);
    await page.route('**/*', route => route.request().url().startsWith(base) ? route.continue() : route.abort());
    await page.goto(base);
    await page.waitForFunction(() => !!navigator.serviceWorker?.controller);
    // Stop the server too, so background worker fetches cannot succeed online.
    server.close();
    await page.context().setOffline(true);
    await page.reload();
    await page.locator('[data-action="load-demo"]').click();
    await expect(page.locator('#transcriptionText')).toHaveValue(/^SEFD LEDGER/);
    await expect(page.locator('#osd-viewer canvas').first()).toBeVisible();
    console.log('Offline demo passed.');
} finally {
    if (server.listening) server.close();
    await browser.close();
}
