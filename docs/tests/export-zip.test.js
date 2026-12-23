/**
 * ZIP export of all pages with the real state, storage and JSZip, so that the
 * step from the editor into the archive is covered.
 */
import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { appState } from '../js/state.js';
import { ExportService } from '../js/services/export.js';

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
    const files = Object.values(zip.files).filter(f => !f.dir && !f.name.endsWith('manifest.json'));
    const texts = await Promise.all(files.map(async f => [f.name.split('/').pop(), (await f.async('string')).trim()]));
    return { result, texts: Object.fromEntries(texts) };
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
});
