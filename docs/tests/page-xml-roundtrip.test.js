/**
 * PAGE-XML round trip: import, edit line structure in the editor state, export.
 * Geometry must stay attached to its text line, not to its array position.
 */

import { describe, it, expect } from 'vitest';
import 'fake-indexeddb/auto';
import { storage } from '../js/services/storage.js';

import { appState } from '../js/state.js';
import { importPageXML } from '../js/services/page-import.js';
import { PageXMLParser } from '../js/services/parsers/page-xml.js';
import { ExportService } from '../js/services/export.js';

storage.saveSettings({ autoSave: false });

const SOURCE_XML = `<?xml version="1.0" encoding="UTF-8"?>
<PcGts xmlns="http://schema.primaresearch.org/PAGE/gts/pagecontent/2019-07-15">
  <Page imageFilename="brief.jpg" imageWidth="2000" imageHeight="3000">
    <TextRegion id="r1">
      <Coords points="100,100 1900,100 1900,2900 100,2900"/>
      <TextLine id="tl_1">
        <Coords points="150,200 1850,200 1850,280 150,280"/>
        <Baseline points="150,270 1850,270"/>
        <TextEquiv><Unicode>Lieber Freund</Unicode></TextEquiv>
      </TextLine>
      <TextLine id="tl_2">
        <Coords points="150,300 1850,300 1850,380 150,380"/>
        <Baseline points="150,370 1850,370"/>
        <TextEquiv><Unicode>ich schreibe Dir heute</Unicode></TextEquiv>
      </TextLine>
      <TextLine id="tl_3">
        <Coords points="150,400 1850,400 1850,480 150,480"/>
        <Baseline points="150,470 1850,470"/>
        <TextEquiv><Unicode>aus Baltimore</Unicode></TextEquiv>
      </TextLine>
    </TextRegion>
  </Page>
</PcGts>`;

it('preserves distinct geometry for repeated readings', () => {
  const parser = new PageXMLParser();
  const original = parser.parse(SOURCE_XML);
  appState.setDocument(new File([], 'brief.jpg', { type: 'image/jpeg' }), '');
  expect(importPageXML(SOURCE_XML)).toBe(true);
  const corrected = original.segments.map(line => line.text);
  corrected[0] = corrected[1];
  appState.setTranscriptionRaw(corrected.join('\n'), { syncSegments: true });
  const result = parser.parse(new ExportService().exportPageXml(appState.getState()));
  expect(result.segments).toEqual(original.segments.map((line, i) => ({ ...line, text: corrected[i] })));
});

it('exports a confidence to JSON only where the source gives a score', () => {
  const service = new ExportService();
  const scored = SOURCE_XML.replace('<TextEquiv><Unicode>aus Baltimore', '<TextEquiv conf="0"><Unicode>aus Baltimore');
  appState.setDocument(new File([], 'brief.jpg', { type: 'image/jpeg' }), '');
  expect(importPageXML(scored)).toBe(true);
  const state = appState.getState();
  expect(state.transcription.segments.map(line => line.confidence)).toEqual(['likely', 'likely', 'uncertain']);

  const lines = JSON.parse(service.exportJson(state, false, false)).transcription.segments;
  expect(lines.map(line => line.confidence)).toEqual([undefined, undefined, 'uncertain']);
  expect(lines.map(line => line.conf)).toEqual([null, null, 0]);

  const reimported = new PageXMLParser().parse(service.exportPageXml(state));
  expect(reimported.segments).toEqual(state.transcription.segments);
});

it('describes imported text in TEI without claiming to have generated it', () => {
  appState.setDocument(new File([], 'brief.jpg', { type: 'image/jpeg' }), '');
  expect(importPageXML(SOURCE_XML)).toBe(true);
  const tei = new ExportService().exportTei(appState.getState(), true);
  expect(tei).toContain('<p>Transcription exported from coOCR/HTR Workbench</p>');
  expect(tei).toContain('Recorded text source: page-xml (import)');
  expect(tei).not.toMatch(/generated|created/);
});

it('keeps blank lines and uses word text before glyphs without borrowing word geometry', () => {
  const source = SOURCE_XML
    .replace('<TextEquiv><Unicode>Lieber Freund</Unicode></TextEquiv>', '')
    .replace(/<Coords points="150,300.*?<\/TextEquiv>/s, `
      <Word id="w1"><Coords points="815,529 815,589 1667,589 1667,529"/>
        <Glyph id="g1"><TextEquiv><Unicode>B</Unicode></TextEquiv></Glyph>
        <TextEquiv><Unicode>BASILIENSIS</Unicode></TextEquiv>
      </Word>
      <Word id="w2">
        <Glyph id="g2"><TextEquiv><Unicode>I</Unicode></TextEquiv></Glyph>
        <Glyph id="g3"><TextEquiv><Unicode>O</Unicode></TextEquiv></Glyph>
      </Word>`);
  const parser = new PageXMLParser();
  const { segments } = parser.parse(source);
  const state = { document: { filename: 'brief.jpg' }, transcription: { segments } };
  const result = parser.parse(new ExportService().exportPageXml(state));
  expect(result.segments.map(line => line.text)).toEqual(['', 'BASILIENSIS IO', 'aus Baltimore']);
  expect(result.segments[0].polygon).toBe('150,200 1850,200 1850,280 150,280');
  expect(result.segments[1].polygon).toBe('');
});

describe('PAGE-XML lines containing a pipe', () => {
  it('should export the line text unchanged instead of splitting it into table cells', () => {
    const xml = SOURCE_XML.replace('ich schreibe Dir heute', 'ich schreibe | Dir heute');
    const imported = new PageXMLParser().parse(xml);
    appState.setDocument(new File([], 'brief.jpg', { type: 'image/jpeg' }), '');
    appState.setTranscription({ provider: 'page-xml', model: 'import', segments: imported.segments });

    const service = new ExportService();
    const state = appState.getState();
    expect(service.exportTxt(state).split('\n')).toEqual(
      ['Lieber Freund', 'ich schreibe | Dir heute', 'aus Baltimore']
    );
    const md = service.exportMarkdown(state, false);
    expect(md).toContain('Lieber Freund');
    expect(md).toContain('aus Baltimore');
  });
});

describe('PAGE-XML lines without geometry', () => {
  it('should name the inserted line that will be exported without Coords', () => {
    const imported = new PageXMLParser().parse(SOURCE_XML);
    appState.setDocument(new File([], 'brief.jpg', { type: 'image/jpeg' }), '');
    appState.setTranscription({ provider: 'page-xml', model: 'import', segments: imported.segments });
    appState.setTranscriptionRaw('Lieber Freund\n[neu]\nich schreibe Dir heute\naus Baltimore', { syncSegments: true });

    expect(new ExportService().linesWithoutGeometry(appState.getState())).toEqual([2]);
  });
});

describe('PAGE-XML confidence round trip', () => {
  it('should write back the source conf and invent none for lines without it', () => {
    const xml = SOURCE_XML
      .replace('<TextEquiv><Unicode>Lieber Freund', '<TextEquiv conf="0.93"><Unicode>Lieber Freund');
    const parser = new PageXMLParser();
    const imported = parser.parse(xml);
    appState.setDocument(new File([], 'brief.jpg', { type: 'image/jpeg' }), '');
    appState.setTranscription({ provider: 'page-xml', model: 'import', segments: imported.segments });

    const exported = new ExportService().exportPageXml(appState.getState());
    expect(exported).toContain('<TextEquiv conf="0.93">');
    expect(exported.match(/conf="/g)).toHaveLength(1);
  });
});

describe('PAGE-XML round trip with a line inserted in the editor', () => {
  it('should keep each text line on its own original polygon and invent none for the new line', () => {
    const parser = new PageXMLParser();
    const imported = parser.parse(SOURCE_XML);
    expect(importPageXML(SOURCE_XML)).toBe(true);

    appState.setTranscriptionRaw(
      'Lieber Freund\nich schreibe Dir heute\n[eingefuegte Zeile]\naus Baltimore',
      { syncSegments: true }
    );

    const xml = new ExportService().exportPageXml(appState.getState());
    const exported = parser.parse(xml).segments;

    const identity = ({ id, text, polygon, baseline, regionId }) => ({ id, text, polygon, baseline, regionId });
    const expected = imported.segments.map(identity);
    expected.splice(2, 0, {
      id: 'line_3', text: '[eingefuegte Zeile]', polygon: '', baseline: '', regionId: 'r1'
    });
    expect(exported.map(identity)).toEqual(expected);

    // Viewer boxes follow their lines: old line 3 is now line 4, the new line 3 has no box
    expect(appState.getState().regions.map(r => [r.line, r.y]))
      .toEqual([[1, imported.segments[0].bounds.y], [2, imported.segments[1].bounds.y], [4, imported.segments[2].bounds.y]]);

    expect(xml).toMatch(/<TextLine id="line_3">\s*<TextEquiv/);
  });
});

describe('PAGE-XML multi-region geometry, type and reading order round trip', () => {
  it('preserves TextRegion polygons, region types, reading order and line membership', () => {
    const multiRegionXml = `<?xml version="1.0" encoding="UTF-8"?>
<PcGts xmlns="http://schema.primaresearch.org/PAGE/gts/pagecontent/2019-07-15">
  <Page imageFilename="folio.jpg" imageWidth="2000" imageHeight="3000">
    <ReadingOrder>
      <OrderedGroup id="ro_1">
        <RegionRefIndexed index="0" regionRef="r_head"/>
        <RegionRefIndexed index="1" regionRef="r_body"/>
      </OrderedGroup>
    </ReadingOrder>
    <TextRegion id="r_head" type="heading">
      <Coords points="100,50 1900,50 1900,200 100,200"/>
      <TextLine id="tl_head">
        <Coords points="120,80 1800,80 1800,160 120,160"/>
        <TextEquiv><Unicode>Capitel I</Unicode></TextEquiv>
      </TextLine>
    </TextRegion>
    <TextRegion id="r_body" type="paragraph">
      <Coords points="100,250 1900,250 1900,2800 100,2800"/>
      <TextLine id="tl_body_1">
        <Coords points="120,300 1800,300 1800,380 120,380"/>
        <TextEquiv><Unicode>Erste Zeile</Unicode></TextEquiv>
      </TextLine>
    </TextRegion>
  </Page>
</PcGts>`;

    const parser = new PageXMLParser();
    const imported = parser.parse(multiRegionXml);
    appState.setDocument(new File([], 'folio.jpg', { type: 'image/jpeg' }), '');
    appState.setTranscription({
      provider: 'page-xml',
      model: 'import',
      segments: imported.segments,
      pageRegions: imported.regions,
      readingOrder: imported.readingOrder
    });

    const exportedXml = new ExportService().exportPageXml(appState.getState());
    const reparsed = parser.parse(exportedXml);

    expect(reparsed.readingOrder).toEqual(imported.readingOrder);
    expect(reparsed.readingOrder.children[0].children.map(node => node.attributes)).toEqual([
      { index: '0', regionRef: 'r_head' },
      { index: '1', regionRef: 'r_body' }
    ]);
    expect(reparsed.regions).toHaveLength(2);
    expect(reparsed.regions[0]).toMatchObject({
      id: 'r_head',
      regionType: 'heading',
      polygon: '100,50 1900,50 1900,200 100,200'
    });
    expect(reparsed.regions[1]).toMatchObject({
      id: 'r_body',
      regionType: 'paragraph',
      polygon: '100,250 1900,250 1900,2800 100,2800'
    });
    expect(reparsed.segments.map(s => [s.id, s.regionId])).toEqual([
      ['tl_head', 'r_head'],
      ['tl_body_1', 'r_body']
    ]);
    appState.setTranscriptionRaw('Capitel I\nErste Zeile!', { syncSegments: true });
    const edited = parser.parse(new ExportService().exportPageXml(appState.getState()));
    expect(edited.segments.map(s => [s.text, s.regionId])).toEqual([
      ['Capitel I', 'r_head'], ['Erste Zeile!', 'r_body']
    ]);
  });
});

it('rejects duplicate region IDs before grouping lines', () => {
  const duplicate = SOURCE_XML.replace('</Page>', '<TextRegion id="r1"/></Page>');
  expect(() => new PageXMLParser().parse(duplicate)).toThrow('Duplicate PAGE text region ID');
});

it('retains the layout of a corrected page after reopening without leaking it to a legacy page', async () => {
  const project = await storage.createProject({ id: 'letters', name: 'Letters' });
  appState.data.project = project;
  appState.setPages([{ id: 'first', filename: 'brief.jpg' }, { id: 'second', filename: 'second.jpg' }]);
  const source = SOURCE_XML.replace('<TextRegion id="r1">', `
    <ReadingOrder><OrderedGroup id="original">
      <UnorderedGroupIndexed index="0" id="sub" caption="Notes &amp; text">
        <RegionRef regionRef="ro_1"/>
        <OrderedGroup id="inside">
          <RegionRefIndexed index="0" regionRef="body"/>
        </OrderedGroup>
      </UnorderedGroupIndexed>
    </OrderedGroup></ReadingOrder>
    <TextRegion id="ro_1">`).replace('<TextLine id="tl_2">', `
    </TextRegion><TextRegion id="body">
      <Coords points="100,300 1900,300 1900,2900 100,2900"/>
      <TextLine id="tl_2">`);
  expect(importPageXML(source)).toBe(true);
  appState.setTranscriptionRaw('Lieber Freund\n[neu]\nich schreibe Dir heute\naus Baltimore', { syncSegments: true });
  expect(() => appState.assignPageRegion(0, 'body')).toThrow();
  expect(() => appState.assignPageRegion(1, 'missing')).toThrow();
  appState.assignPageRegion(1, 'body');
  appState.setTranscriptionRaw('Lieber Freund!\n[neu]\nich schreibe Dir heute\naus Baltimore', { syncSegments: true });
  appState.goToPage(1);
  appState.setTranscription({ raw: 'New text' });
  await appState.saveSessionNow();
  appState.setPages([]);
  expect(await appState.restoreSession(project.id)).toBe(true);
  appState.goToPage(0);
  const service = new ExportService();
  const restored = service.exportPageXml(appState.getState());
  const parser = new PageXMLParser();
  expect(parser.parse(restored).readingOrder).toEqual(parser.parse(source).readingOrder);
  expect(restored).toContain('<UnorderedGroupIndexed index="0" id="sub" caption="Notes &amp; text">');
  expect(parser.parse(restored).segments[1]).toMatchObject({ text: '[neu]', regionId: 'body', polygon: '' });
  appState.assignPageRegion(1, '');
  expect(parser.parse(service.exportPageXml(appState.getState())).segments[1].regionId).toBe('ro_1');
  expect(restored).toContain('<TextRegion id="ro_1"');
  expect(restored).not.toContain('<OrderedGroup id="ro_1"');
  expect(restored).toContain('Lieber Freund!');
  delete appState.data.pageTranscriptions.second.pageRegions;
  delete appState.data.pageTranscriptions.second.readingOrder;
  appState.goToPage(1);
  const legacy = service.exportPageXml(appState.getState());
  expect(legacy).toContain('<TextRegion id="region_0"');
  expect(legacy).toContain('New text');
  expect(legacy).not.toContain('<ReadingOrder>');
});

it('exports legacy reading orders but rejects unsupported or dangling references', () => {
  const service = new ExportService();
  const transcription = { pageRegions: [{ id: 'r1' }], readingOrder: [{ index: 3, regionRef: 'r1' }] };
  const render = () => service.exportPageXml({ document: {}, transcription });
  expect(render()).toContain('<RegionRefIndexed index="3" regionRef="r1"/>');
  transcription.pageRegions.push({ id: 'r2' });
  transcription.readingOrder.push({ index: 3, regionRef: 'r2' });
  expect(render).toThrow('toast.pageXmlOrderUnsupported');
  transcription.readingOrder.pop();
  transcription.readingOrder[0].regionRef = 'graphic';
  expect(render).toThrow('toast.pageXmlOrderUnsupported');
  for (const child of ['<RegionRefIndexed index="0" regionRef="graphic"/>',
    '<Unknown/>', '<RegionRefIndexed index="0" regionRef="r1" onclick="bad"/>',
    '<RegionRefIndexed index="0" regionRef="r1"/>'.repeat(2)]) {
    const xml = SOURCE_XML.replace('<TextRegion', `<ReadingOrder><OrderedGroup id="g">${child}</OrderedGroup></ReadingOrder><TextRegion`);
    transcription.readingOrder = new PageXMLParser().parse(xml).readingOrder;
    expect(render).toThrow('toast.pageXmlOrderUnsupported');
  }
});
