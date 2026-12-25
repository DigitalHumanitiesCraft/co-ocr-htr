import { readFileSync } from 'node:fs';
import { test, expect } from './fixtures.js';

test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
        localStorage.setItem('coocr:settings', JSON.stringify({ welcome_dismissed: true }));
    });
    const initialized = page.waitForEvent('console', msg => msg.text() === 'coOCR/HTR: Initialized');
    await page.goto('/');
    await initialized;
    const xml = readFileSync('../data/ocr-examples/1617-wecker-antidotiarum-001-150_pdf/page/0010_p010.xml', 'utf8');
    await page.evaluate(async xml => {
        const { appState } = await import('/js/state.js');
        const { importPageXML } = await import('/js/services/parsers/page-xml.js');
        await appState.ensureProject('PAGE layout');
        appState.setPages([{ id: 'a', filename: 'first.jpg' }, { id: 'b', filename: 'second.jpg' }]);
        appState.setPageTranscription('b', { raw: 'Second page' });
        importPageXML(xml);
        const lines = appState.getState().transcription.raw.split('\n');
        lines.splice(1, 0, '[new line]');
        appState.setTranscriptionRaw(lines.join('\n'), { syncSegments: true });
    }, xml);
});

test('only PAGE offers the inserted line, persists selection and reports storage failure', async ({ page }) => {
    await page.locator('#btnExport').click();
    // The existing workbench only exposes its entry controls on desktop.
    await page.setViewportSize({ width: 360, height: 740 });
    const dialog = page.locator('#exportDialog');
    const assignment = dialog.locator('#pageAssignmentRows select');
    await expect(assignment).toHaveCount(0);
    await dialog.locator('input[value=xml]').check();
    await expect(assignment).toBeInViewport();
    await expect(assignment).toHaveAccessibleName(/Line 2.*new line/);
    await page.keyboard.press('Tab');
    await expect(assignment).toBeFocused();
    await page.keyboard.press('End');
    await expect(assignment).toHaveValue('r_4_1');
    await expect.poll(() => page.evaluate(async () => {
        const { storage } = await import('/js/services/storage.js');
        const { appState } = await import('/js/state.js');
        return (await storage.loadSession(appState.data.project.id))?.transcription.segments[1].assignedRegionId;
    })).toBe('r_4_1');
    await dialog.locator('input[value=tei]').check();
    await expect(assignment).toHaveCount(0);
    await dialog.locator('input[value=xml]').check();
    await expect(assignment).toHaveValue('r_4_1');
    await page.evaluate(async () => {
        const { appState } = await import('/js/state.js');
        appState.saveSessionNow = async () => { throw new Error('Storage unavailable'); };
    });
    await assignment.selectOption('');
    await expect(dialog.getByRole('alert')).toHaveText(/Could not save/);
    await expect(dialog.getByRole('alert')).toBeInViewport();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
});

test('preserves imported regions and isolates page layouts in a real ZIP', async ({ page }) => {
    const result = await page.evaluate(async () => {
        const { appState } = await import('/js/state.js');
        const { ExportService } = await import('/js/services/export.js');
        const { pageXMLParser } = await import('/js/services/parsers/page-xml.js');
        const service = new ExportService();
        const id = appState.data.project.id;
        appState.assignPageRegion(1, 'r_4_1');
        await appState.saveSessionNow();
        appState.setPages([]);
        await appState.restoreSession(id);

        let archive;
        service.download = blob => { archive = blob; };
        await service.exportAllPagesZip('xml');
        const zip = await window.JSZip.loadAsync(archive);
        const read = async name => pageXMLParser.parse(await zip.file(name).async('string'));
        const first = await read('first/first.xml');
        const second = await read('first/second.xml');
        return {
            line: first.segments.find(line => line.text === '[new line]'),
            indices: first.readingOrder.children[0].children.map(node => node.attributes.index),
            other: second.segments.map(line => [line.regionId, line.text])
        };
    });
    expect(result.line).toMatchObject({ regionId: 'r_4_1', polygon: '' });
    expect(result.indices).toEqual(['1', '3']);
    expect(result.other).toEqual([['region_0', 'Second page']]);
});

test('the ZIP is delivered with a warning when the browser cannot save', async ({ page }) => {
    await page.evaluate(async () => {
        const { storage } = await import('/js/services/storage.js');
        storage.saveSession = async () => { throw new Error('Quota exceeded'); };
    });
    await page.locator('#btnExport').click();
    await page.locator('#exportDialog [data-scope=all]').click();
    const download = page.waitForEvent('download');
    await page.locator('#downloadExport').click();
    expect((await download).suggestedFilename()).toMatch(/^first_.*\.zip$/);
    await expect(page.locator('.toast-warning', { hasText: 'saving the project in the browser failed' })).toBeInViewport();
});
