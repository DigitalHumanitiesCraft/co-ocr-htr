import { readFile } from 'node:fs/promises';
import { test, expect, blockedRequests } from './fixtures.js';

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
        // DNS and CORS errors also reject fetch. Verify the fixture made the decision.
        await failed;
        expect(blockedRequests(page.context()).has(url)).toBe(true);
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
    await page.locator('.confirm-dialog [data-action="confirm"]').click();
    await expect(text).toHaveValue(/^SEED LEDGER/);
    // The restored text counts as transcribed and can be validated
    await expect(page.locator('.workflow-step[data-step="2"]')).toHaveClass(/completed/);
    await expect(page.locator('#ruleBasedContent')).toContainText('Validate');
    await expect(page.locator('#btnValidate')).toBeEnabled();
    expect(external).toEqual([]);
});

test('the start dialog waits until the editor is visible', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    // Startup runs last, after the upload button is enabled
    await expect(page.locator('#btnUpload')).toBeEnabled();
    await page.waitForTimeout(500);
    await expect(page.locator('.mobile-warning')).toBeVisible();
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.locator('.welcome-overlay')).toBeVisible();
});

test('the start dialog shows every action at 1280x800 on an opaque surface', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    // German labels are the longer ones
    await page.addInitScript(() => localStorage.setItem('coocr:lang', 'de'));
    await page.goto('/');
    for (const action of ['new-project', 'load-demo', 'upload', 'close']) {
        await expect(page.locator(`.welcome-overlay [data-action="${action}"]`)).toBeInViewport({ ratio: 1 });
    }
    await expect(page.locator('.welcome-overlay')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
});

test('a missing key is named before the click and the controls stay usable', async ({ page }) => {
    await page.goto('/');
    await page.locator('[data-action="load-demo"]').click();
    await expect(page.locator('#transcriptionText')).toHaveValue(/^SEFD LEDGER/);
    await expect(page.locator('#statusNoKey')).toBeVisible();
    await expect(page.locator('#llmReviewContent')).toContainText('needs an API key');
    for (const id of ['#btnTranscribe', '#btnDescribe']) {
        await expect(page.locator(id)).toHaveAttribute('title', /No .*API key configured/);
        await expect(page.locator(id)).toBeEnabled();
    }
    await page.locator('#btnValidate').click();
    await page.locator('#configureReviewBtn').click();
    await expect(page.locator('#apiKeyDialog')).toBeVisible();

    // A local model needs no key. Describing still depends on Gemini.
    await page.evaluate(async () => {
        const { llmService } = await import('/js/services/llm.js');
        const { dialogManager } = await import('/js/components/dialogs.js');
        llmService.setProvider('ollama');
        dialogManager.models.updateModelIndicator();
    });
    await expect(page.locator('#statusNoKey')).toBeHidden();
    await expect(page.locator('#btnTranscribe')).not.toHaveAttribute('title', /API key/);
    await expect(page.locator('#btnDescribe')).toHaveAttribute('title', /Gemini API key/);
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
