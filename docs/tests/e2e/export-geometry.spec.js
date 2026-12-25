import { readFile } from 'node:fs/promises';
import { test, expect } from './fixtures.js';

test('upload image and PAGE XML, correct text and download the original geometry', async ({ page }) => {
    await page.addInitScript(() => {
        localStorage.setItem('coocr:settings', JSON.stringify({ welcome_dismissed: true }));
    });
    await page.goto('/');

    async function upload(button, type, path) {
        await page.locator('#btnUpload').click();
        const opened = page.waitForEvent('filechooser');
        await page.locator(button).click();
        const chooser = await opened;
        // setFiles alone bypasses the file type filter in the native chooser.
        expect((await chooser.element().getAttribute('accept')).split(',')).toContain(type);
        await chooser.setFiles(path);
    }

    await upload('#btnUploadFile', 'image/png', 'samples/example/ledger.png');
    await expect(page.locator('#headerFilename')).toContainText('ledger.png');
    await upload('#btnUploadPageXML', '.xml', 'samples/example/ledger.xml');
    const editor = page.locator('#transcriptionText');
    await expect(editor).toHaveValue(/^SEFD LEDGER/);
    const corrected = (await editor.inputValue()).replace('SEFD', 'SEED');
    await editor.fill(corrected);
    await editor.fill('New line\n' + corrected);

    await page.locator('#btnExport').click();
    await page.locator('#exportDialog input[value=xml]').check();
    const download = page.waitForEvent('download');
    await page.locator('#downloadExport').click();
    const xml = new TextDecoder('utf-8', { fatal: true }).decode(await readFile(await (await download).path()));
    await expect(page.locator('.toast-warning .toast-message')).toContainText(/Line 1 .*without Coords/);

    const lines = await page.evaluate(source => {
        const doc = new DOMParser().parseFromString(source, 'application/xml');
        return [...doc.querySelectorAll('TextLine')].map(line => ({
            id: line.id,
            text: line.querySelector('Unicode').textContent,
            coords: line.querySelector('Coords')?.getAttribute('points') ?? null
        }));
    }, xml);
    expect(lines.map(line => line.text)).toEqual(['New line', ...corrected.split('\n')]);
    expect(lines.filter(line => !line.coords).map(line => line.text)).toEqual(['New line']);
    expect(lines[1]).toEqual({ id: 'line_1', text: 'SEED LEDGER', coords: '110,69 714,69 714,162 110,162' });
});
