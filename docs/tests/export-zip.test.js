/**
 * ZIP export of all pages with the real state, storage and JSZip, so that the
 * step from the editor into the archive is covered.
 */
import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { appState } from '../js/state.js';
import { ExportService } from '../js/services/export.js';
import { APP_VERSION } from '../js/utils/constants.js';
import { storage } from '../js/services/storage.js';

beforeAll(() => {
  // The vendored build is a classic script, as the page loads it
  window.eval(readFileSync('vendor/jszip/jszip.min.js', 'utf8'));
});

describe('ZIP export of all pages', () => {
  let service;
  let archive;

  const exportTexts = async () => {
    const result = await service.exportAllPagesZip('txt');
    const zip = await window.JSZip.loadAsync(archive);
    const entries = Object.values(zip.files).filter(f => !f.dir);
    const manifestFile = entries.find(f => f.name.endsWith('/manifest.json'));
    const manifest = JSON.parse(await manifestFile.async('string'));
    const files = entries.filter(f => f !== manifestFile);
    const texts = await Promise.all(files.map(async f => {
      const content = await f.async('string');
      expect(content[0]).toBe('\uFEFF');
      return [f.name.split('/').pop(), content.slice(1)];
    }));
    expect(manifest.exportedPages).toBe(files.length);
    expect(manifest.files.map(entry => entry.filename)).toEqual(texts.map(([name]) => name));
    return { result, texts: Object.fromEntries(texts), manifest };
  };

  const loadPages = (filenames) => {
    appState.setPages(filenames.map((filename, i) => ({ id: `p${i + 1}`, filename })));
    filenames.forEach((_, i) => {
      appState.goToPage(i);
      appState.setTranscriptionRaw(`text of page ${i + 1}`, { syncSegments: true });
    });
  };

  beforeEach(async () => {
    service = new ExportService();
    service.download = vi.fn(blob => { archive = blob; });
    await appState.ensureProject('ZIP');
  });

  it('holds every page with its own text and the edits typed just before', async () => {
    loadPages(['a.jpg', 'b.jpg', 'c.jpg']);
    appState.goToPage(1);
    appState.setTranscriptionRaw('typed just now', { syncSegments: true });

    const { result, texts } = await exportTexts();
    expect(texts).toEqual({ 'a.txt': 'text of page 1', 'b.txt': 'typed just now', 'c.txt': 'text of page 3' });
    expect(result.pageCount).toBe(3);
  });

  it('preserves whitespace and identifies each exported source page when another is blank', async () => {
    loadPages(['a.jpg', 'b.jpg', 'c.jpg']);
    appState.goToPage(1);
    appState.setTranscription({ raw: '' });
    appState.goToPage(2);
    const reading = '  SEED LEDGER  \n\n';
    appState.setTranscriptionRaw(reading, { syncSegments: true });
    const { manifest, texts } = await exportTexts();
    expect(texts).toEqual({ 'a.txt': 'text of page 1', 'c.txt': reading });
    expect(manifest.pageCount).toBe(3);
    expect(manifest.files).toEqual([
      { pageNumber: 1, filename: 'a.txt' },
      { pageNumber: 3, filename: 'c.txt' }
    ]);
  });

  it.each([
    ['json', true, true], ['json', false, true], ['json', true, false],
    ['md', true, true], ['md', false, true], ['xml', false, false], ['tei', true, false]
  ])('matches single-page %s output (metadata %s, validation %s)', async (format, includeMetadata, includeValidation) => {
    loadPages(['a.jpg', 'b.jpg']);
    appState.goToPage(0);
    appState.setTranscription({
      provider: 'gemini', model: 'gemini-3-flash-preview',
      columns: [{ id: 'name', label: 'Item' }],
      segments: [{ text: 'SEED LEDGER', fields: { name: 'SEED LEDGER' }, conf: 0.81,
        polygon: '50,150 950,150 950,270 50,270' }]
    });
    appState.setDescription({ raw: 'Ledger', customPrompt: 'Describe borders' });
    appState.setValidationResults({
      rules: [{ type: 'warning', name: 'Uncertainty', message: 'Check reading' }],
      customPrompt: 'Check abbreviations'
    });
    const options = { includeMetadata, includeValidation };
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const expected = service.export(format, options).content;
      appState.goToPage(1);
      await service.exportAllPagesZip(format, options);
      const zip = await window.JSZip.loadAsync(archive);
      const manifest = JSON.parse(await zip.file('b/manifest.json').async('string'));
      expect(manifest.version).toBe(APP_VERSION);
      const content = await zip.file('b/' + manifest.files[0].filename).async('string');
      expect(content).toBe(format === 'json' ? expected : '\uFEFF' + expected);
      if (format === 'json' || format === 'md') {
        expect(content).toContain('Item');
        expect(content).toContain('SEED LEDGER');
        expect(content).toContain('Ledger');
        expect(content.includes('Describe borders')).toBe(includeMetadata);
        expect(content.includes('Check reading')).toBe(includeValidation);
        expect(content.includes('Check abbreviations')).toBe(includeValidation && includeMetadata);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([0, 1, 2, 3])('keeps corrected Markdown readings within the table (%i declared columns)', async count => {
    loadPages(['a.jpg', 'b.jpg']);
    const columns = [{ id: 'name' }, { id: 'date' }, { id: 'amount' }].slice(0, count);
    appState.setTranscription({
      columns,
      segments: [
        { text: 'SEEO LEDGER', fields: { name: 'SEEO LEDGER' } },
        { text: 'Name', fields: { name: 'Name' } }
      ]
    });
    appState.setTranscriptionRaw('SEED | LEDGER\nName', { syncSegments: true });
    const padding = '  |'.repeat(Math.max(0, count - 1));
    const expectedRows = '\n| SEED \\| LEDGER |' + padding + '\n| Name |' + padding;
    expect(service.export('md').content).toContain(expectedRows);
    appState.goToPage(0);
    await service.exportAllPagesZip('md');
    const zip = await window.JSZip.loadAsync(archive);
    expect(await zip.file('a/b.md').async('string')).toContain(expectedRows);
  });

  it('keeps pages whose names coincide, as IIIF labels do', async () => {
    loadPages(['fol. 1r', 'fol. 1v', 'blank', 'Blank', 'blank_2']);

    const { texts } = await exportTexts();
    expect(texts).toEqual({
      'fol. 1r.txt': 'text of page 1',
      'fol. 1v.txt': 'text of page 2',
      'blank.txt': 'text of page 3',
      'Blank_2.txt': 'text of page 4',
      'blank_2_2.txt': 'text of page 5'
    });
  });

  it.each([
    [['fol.1r', 'p.12', 'a.JPG', 'b.jpeg', 'c.png', 'd.tif', 'e.tiff', 'f.webp', 'g.jp2'],
      ['fol.1r', 'p.12', 'a', 'b', 'c', 'd', 'e', 'f', 'g']],
    [['1r?', '1r*', 'a/b\\c:d', '<"|>', 'tab\there'], ['1r_', '1r__2', 'a_b_c_d', '____', 'tab_here']],
    [['CON', 'nul.1', 'com1.jpg', 'Console'], ['_CON', '_nul.1', '_com1', 'Console']],
    [['end. .', ' fol. ', '...', 'manifest'], ['end', 'fol', 'page_3', 'manifest_2']],
    [[`${'long title '.repeat(20)}fol. 12r`, `${'long title '.repeat(20)}fol. 12v`],
      ['long title long title long t...ong title long title fol. 12r', 'long title long title long t...ong title long title fol. 12v']]
  ])('names the files so that they unpack on Windows: %j', async (labels, names) => {
    loadPages(labels);
    const { texts } = await exportTexts();
    expect(texts).toEqual(Object.fromEntries(names.map((name, i) => [`${name}.txt`, `text of page ${i + 1}`])));
  });

  it('cleans the names of the archive and its folder', async () => {
    loadPages(['fol.1r: recto?']);
    const { result } = await exportTexts();
    expect(result.filename).toMatch(/^fol\.1r_ recto__\d{4}-\d\d-\d\d\.zip$/);
    const zip = await window.JSZip.loadAsync(archive);
    expect(Object.keys(zip.files)).toContain('fol.1r_ recto_/');
  });

  it.each([true, false])('exports the state in memory when nothing can be stored (project exists: %s)', async (exists) => {
    loadPages(['a.jpg', 'b.jpg']);
    if (!exists) appState.data.project.id = null;
    appState.setTranscriptionRaw('typed just now', { syncSegments: true });
    const save = vi.spyOn(storage, 'saveSession').mockRejectedValue(new Error('Quota exceeded'));
    try {
      const { result, texts } = await exportTexts();
      expect(texts).toEqual({ 'a.txt': 'text of page 1', 'b.txt': 'typed just now' });
      expect(result.saveError?.message).toBe(exists ? 'Quota exceeded' : undefined);
    } finally {
      save.mockRestore();
    }
  });
});
