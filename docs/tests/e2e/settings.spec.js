/**
 * E2E: the settings dialog offers only settings that take effect, and saving
 * drops stored values of the removed ones.
 */
import { test, expect } from './fixtures.js';

test('settings dialog has no controls without effect and saving clears their stored values', async ({ page }) => {
    await page.addInitScript(() => {
        localStorage.setItem('coocr:settings', JSON.stringify({
            welcome_dismissed: true, showLineNumbers: false, defaultPerspective: 'linguistic'
        }));
    });
    const initialized = page.waitForEvent('console', msg => msg.text() === 'coOCR/HTR: Initialized');
    await page.setViewportSize({ width: 1400, height: 900 });
    await page.goto('/');
    await initialized;

    await page.locator('[data-i18n-title="header.settings"]').click();
    await expect(page.locator('#settingsDialog')).toBeVisible();
    for (const id of ['settingShowLineNumbers', 'settingHighlightUncertain', 'settingAutoValidate', 'settingDefaultPerspective']) {
        await expect(page.locator(`#${id}`)).toHaveCount(0);
    }

    await page.locator('#saveSettings').click();
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('coocr:settings')));
    expect(stored).not.toHaveProperty('showLineNumbers');
    expect(stored).not.toHaveProperty('defaultPerspective');
});
