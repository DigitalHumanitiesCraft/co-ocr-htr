import { readFile } from 'node:fs/promises';
import { test, expect } from './fixtures.js';

test('config.local.js is not served to the page under test', async ({ page }) => {
    const requests = [];
    page.on('request', request => requests.push(request.url()));
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    expect(requests.some(url => url.includes('config.local.js'))).toBe(false);
    const status = await page.evaluate(() => fetch('config.local.js').then(r => r.status));
    expect(status).toBe(404);
});

test('the fixture intercepts requests outside the application origin', async ({ page }) => {
    await page.goto('/');
    for (const url of ['https://custom-provider.invalid/review', 'http://localhost:11434/api/tags']) {
        const failed = page.waitForEvent('requestfailed', request => request.url() === url);
        await page.evaluate(url => fetch(url).catch(() => undefined), url);
        // A DNS or CORS failure would also reject fetch, but with a different error.
        expect((await failed).failure().errorText).toMatch(/^net::ERR_BLOCKED_BY_CLIENT\b/);
    }
});

test('a first visit supports correction and download without a provider', async ({ page, baseURL }) => {
    const external = [];
    page.on('request', request => {
        if (new URL(request.url()).origin !== new URL(baseURL).origin) external.push(request.url());
    });
    await page.goto('/');
    await page.locator('[data-action="load-demo"]').press('Enter');
    const text = page.locator('#transcriptionText');
    await expect(text).toHaveValue(/^SEFD LEDGER/);
    await expect(page.locator('#demoIndicator')).toBeVisible();
    await text.fill((await text.inputValue()).replace('SEFD', 'SEED'));
    await page.locator('#btnExport').click();
    await page.locator('input[name=exportFormat][value=txt]').check();
    const download = page.waitForEvent('download');
    await page.locator('#downloadExport').click();
    const file = await download;
    expect(await readFile(await file.path(), 'utf8')).toContain('SEED LEDGER');
    await page.reload();
    const status = page.locator('.session-info .has-transcription');
    await expect(status).toBeVisible();
    await expect(status).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(page.locator('.session-info')).toContainText('ledger.png');
    expect(external).toEqual([]);
});

test('a missing demo transcription leaves the current edits intact', async ({ page }) => {
    await page.goto('/');
    await page.click('[data-action="load-demo"]');
    const text = page.locator('#transcriptionText');
    await expect(text).toHaveValue(/^SEFD LEDGER/);
    await text.fill('Keep this correction');
    await page.route('**/samples/example/ledger.xml', route => route.fulfill({ status: 404 }));
    await page.click('#btnUpload');
    await page.click('#btnSamples');
    await page.click('[data-sample-id="seed-ledger"]');
    await expect(page.locator('.toast-error')).toContainText('404');
    await expect(text).toHaveValue('Keep this correction');
});
