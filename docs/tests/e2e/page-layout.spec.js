import { test, expect } from './fixtures.js';

test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
        localStorage.setItem('coocr:settings', JSON.stringify({ welcome_dismissed: true }));
    });
    const initialized = page.waitForEvent('console', msg => msg.text() === 'coOCR/HTR: Initialized');
    await page.goto('/');
    await initialized;
    await page.evaluate(async () => {
        const { appState } = await import('/js/state.js');
        const { importPageXML } = await import('/js/services/parsers/page-xml.js');
        await appState.ensureProject('PAGE layout');
        appState.setPages([{ id: 'a', filename: 'first.jpg' }, { id: 'b', filename: 'second.jpg' }]);
        appState.setPageTranscription('b', { raw: 'Second page' });
        const xml = await (await fetch('/samples/wecker/0010_p010.xml')).text();
        importPageXML(xml);
        const lines = appState.getState().transcription.raw.split('\n');
        lines.splice(1, 0, '[new line]');
        appState.setTranscriptionRaw(lines.join('\n'), { syncSegments: true });
    });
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
