/**
 * E2E: a single-page transcription against a provider that never answers can
 * be cancelled, and the editor is usable again right away.
 */
import { test, expect } from './fixtures.js';

test('cancel stops a hanging transcription', async ({ page }) => {
    await page.route('**/generativelanguage.googleapis.com/**', () => { /* never answers */ });
    // Start with an image only so that no overwrite confirmation precedes the request.
    await page.route('**/samples/index.json', async route => {
        const response = await route.fetch();
        const manifest = await response.json();
        delete manifest.samples[0].pageXml;
        await route.fulfill({ response, json: manifest });
    });
    await page.addInitScript(() => {
        localStorage.setItem('coocr:settings', JSON.stringify({ welcome_dismissed: true }));
    });
    await page.setViewportSize({ width: 1400, height: 900 });
    const initialized = page.waitForEvent('console', msg => msg.text() === 'coOCR/HTR: Initialized');
    await page.goto('/');
    await initialized;

    const request = page.waitForRequest('https://generativelanguage.googleapis.com/**');
    await page.evaluate(async () => {
        const { samplesService } = await import('/js/services/samples.js');
        const { llmService } = await import('/js/services/llm.js');
        const { transcriptionManager } = await import('/js/components/transcription.js');
        await samplesService.loadSample('seed-ledger');
        llmService.setApiKey('gemini', 'test-fake-key');
        transcriptionManager.handleTranscribe();
    });

    const pending = await request;
    const failed = page.waitForEvent('requestfailed', req => req === pending);
    const cancel = page.locator('#cancelTranscription');
    await expect(cancel).toBeVisible();
    await cancel.click();
    // The pending route never responds. Only cancellation can finish it here.
    expect((await failed).failure().errorText).toMatch(/^(net::ERR_ABORTED|NS_BINDING_ABORTED|Load request cancelled)$/);

    await expect(page.locator('.toast-info .toast-message').last()).toBeVisible();
    await expect(page.locator('#editorLoadingOverlay')).toBeHidden();
});
