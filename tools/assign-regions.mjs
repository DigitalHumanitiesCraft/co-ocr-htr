import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';

const [source, text, assignments, target] = process.argv.slice(2);
if (process.argv.length !== 6) {
    throw new Error('Usage: node tools/assign-regions.mjs source.xml corrected.txt assignments.json output.xml');
}

// Use the browser modules with their existing test DOM. No page scripts,
// network resources or user profile are loaded into this isolated document.
const { JSDOM } = createRequire(new URL('../docs/package.json', import.meta.url))('jsdom');
const { window } = new JSDOM('', { url: 'https://localhost/' });
Object.assign(globalThis, { document: window.document, DOMParser: window.DOMParser, localStorage: window.localStorage });
const { storage } = await import('../docs/js/services/storage.js');
storage.saveSettings({ autoSave: false });
const { appState } = await import('../docs/js/state.js');
const { pageXMLParser } = await import('../docs/js/services/parsers/page-xml.js');
const { exportService } = await import('../docs/js/services/export.js');

const read = path => readFileSync(path, 'utf8').replace(/^\uFEFF/, '');
const page = pageXMLParser.parse(read(source));
const changes = JSON.parse(read(assignments));
const corrected = read(text).replace(/\r\n?/g, '\n').replace(/\n$/, '');
if (!Array.isArray(changes) || !changes.length || !corrected.trim()) {
    throw new Error('Supply corrected text and a non-empty array of line assignments');
}
appState.setTranscription({ segments: page.segments, pageRegions: page.regions, readingOrder: page.readingOrder });
appState.setTranscriptionRaw(corrected, { syncSegments: true });
const seen = new Set();
for (const { line, expected, regionId } of changes) {
    if (!Number.isInteger(line) || seen.has(line) || !regionId || typeof expected !== 'string' ||
        appState.data.transcription.segments[line - 1]?.text !== expected) {
        throw new Error('Check line number, expected text and region ID in the assignments');
    }
    appState.assignPageRegion(line - 1, regionId);
    seen.add(line);
}
const xml = exportService.exportPageXml({
    document: { filename: page.imageFilename, ...page.pageDimensions },
    transcription: appState.data.transcription
});
writeFileSync(target, xml, { flag: 'wx' });
