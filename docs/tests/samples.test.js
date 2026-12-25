import { readFileSync } from 'node:fs';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../js/services/storage.js', () => ({
  storage: {
    loadSettings: vi.fn(() => ({ autoSave: false })),
    saveSettings: vi.fn()
  }
}));

vi.mock('../js/viewer.js', () => ({ loadIIIFManifest: vi.fn() }));

import { appState } from '../js/state.js';
import { samplesService } from '../js/services/samples.js';

const pageXml = (text) => `<?xml version="1.0" encoding="UTF-8"?>
<PcGts xmlns="http://schema.primaresearch.org/PAGE/gts/pagecontent/2019-07-15">
  <Page imageFilename="p.jpg" imageWidth="1000" imageHeight="1000">
    <TextRegion id="r1">
      <TextLine id="l1">
        <Coords points="10,10 990,10 990,60 10,60"/>
        <TextEquiv><Unicode>${text}</Unicode></TextEquiv>
      </TextLine>
    </TextRegion>
  </Page>
</PcGts>`;

describe('PAGE-XML samples', () => {
  beforeEach(() => {
    vi.spyOn(appState, 'ensureProject').mockResolvedValue(undefined);
    vi.spyOn(samplesService, 'blobToDataUrl').mockResolvedValue('data:image/png;base64,');
    vi.spyOn(samplesService, 'getImageDimensions').mockResolvedValue({ width: 1000, height: 1000 });
    vi.stubGlobal('fetch', async (url) => {
      if (url === 'samples/index.json' || url === 'samples/example/ledger.xml') {
        return new Response(readFileSync(url, 'utf8'));
      }
      const match = String(url).match(/p(\d)\.xml$/);
      if (match) return new Response(pageXml(`Text of page ${match[1]}`));
      return new Response('img');
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('keeps the PAGE image and layout when loading the bundled ledger', async () => {
    const sample = await samplesService.loadSample('seed-ledger');
    const { transcription, regions } = appState.getState();
    expect(transcription).toMatchObject({
      provider: 'PAGE-XML Import',
      model: sample.name,
      pageImage: { filename: 'ledger.png', width: 1200, height: 940 }
    });
    expect(transcription.pageRegions[0].id).toBe('ledger');
    expect(regions[0].x).toBeCloseTo(110 / 1200 * 100);
  });

  it('rejects empty PAGE data before replacing the current project', async () => {
    appState.setTranscription({ raw: 'Korrektur' });
    vi.stubGlobal('fetch', async () => new Response('<PcGts><Page/></PcGts>'));
    await expect(samplesService.loadSinglePageSample({
      image: 'p.jpg', pageXml: 'p.xml'
    })).rejects.toThrow('No PAGE text lines');
    expect(appState.ensureProject).not.toHaveBeenCalled();
    expect(appState.getState().transcription.raw).toBe('Korrektur');
  });

  it('should load the PAGE-XML transcription of every page, not only the first', async () => {
    await samplesService.loadMultiPageSample({
      id: 'multi',
      name: 'Multi',
      pages: [1, 2, 3].map(n => ({ id: `p${n}`, image: `m/p${n}.jpg`, pageXml: `m/p${n}.xml` }))
    });

    expect(appState.getState().transcription.raw).toBe('Text of page 1');

    appState.goToPage(1);
    expect(appState.getState().transcription.raw).toBe('Text of page 2');
    appState.goToPage(2);
    expect(appState.getState().transcription.raw).toBe('Text of page 3');
    expect(appState.getState().transcription.pageImage).toEqual({ filename: 'p.jpg', width: 1000, height: 1000 });
    expect(appState.getState().regions).toEqual([{ line: 1, x: 1, y: 1, w: 98, h: 5 }]);
  });
});
