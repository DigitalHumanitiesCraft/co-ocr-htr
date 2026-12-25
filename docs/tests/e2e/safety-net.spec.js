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

test('requests to LLM providers are aborted', async ({ page }) => {
    await page.goto('/');
    const outcome = await page.evaluate(() =>
        fetch('https://generativelanguage.googleapis.com/v1beta/models')
            .then(() => 'reached', () => 'blocked'));
    expect(outcome).toBe('blocked');
});

test('a first visit supports correction and download without a provider', async ({ page }) => {
    const external = [];
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.hostname === 'localhost') return route.continue();
        external.push(url.hostname);
        return route.abort();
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
    expect(external).toEqual([]);
    await page.reload();
    const status = page.locator('.session-info .has-transcription');
    await expect(status).toBeVisible();
    await expect(status).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(page.locator('.session-info')).toContainText('ledger.png');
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
