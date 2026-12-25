/**
 * E2E: the Validate step stays reachable on narrow screens, and the export
 * format can be chosen with the keyboard.
 */
import { test, expect } from './fixtures.js';

async function openApp(page) {
    await page.addInitScript(() => {
        localStorage.setItem('coocr:settings', JSON.stringify({ welcome_dismissed: true }));
    });
    const initialized = page.waitForEvent('console', msg => msg.text() === 'coOCR/HTR: Initialized');
    await page.goto('/');
    await initialized;
}

test('Validate button is visible at 1100 px width', async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 800 });
    await openApp(page);
    await expect(page.locator('#btnValidate')).toBeInViewport({ ratio: 1 });
});

test('export format radios take keyboard focus and arrow keys change the format', async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await openApp(page);
    await page.locator('#emptyLoadDemo').click();
    await page.locator('[data-sample-id="seed-ledger"]').click();
    await expect(page.locator('#transcriptionText')).toHaveValue(/^SEFD LEDGER/);
    await page.locator('#btnExport').click();

    const txt = page.locator('input[name="exportFormat"][value="txt"]');
    await txt.focus();
    await expect(txt).toBeFocused();

    await page.keyboard.press('ArrowDown');
    await expect(page.locator('input[name="exportFormat"][value="json"]')).toBeChecked();
});
