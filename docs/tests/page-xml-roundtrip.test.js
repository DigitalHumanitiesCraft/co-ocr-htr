/**
 * PAGE-XML round trip: import, edit line structure in the editor state, export.
 * Geometry must stay attached to its text line, not to its array position.
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

import 'fake-indexeddb/auto';
import { storage } from '../js/services/storage.js';

import { appState } from '../js/state.js';
import { PageXMLParser, importPageXML } from '../js/services/parsers/page-xml.js';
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

describe('PAGE-XML text regions', () => {
  it('retains the text layout of the Wecker sample through the upload handler', () => {
    const source = readFileSync('samples/wecker/0010_p010.xml', 'utf8');
    const parser = new PageXMLParser();
    const original = parser.parse(source);
    appState.setDocument({ name: original.imageFilename, type: 'image/jpeg' }, '');
    expect(importPageXML(source)).toBe(true);
    const result = parser.parse(new ExportService().exportPageXml(appState.getState()));
    expect(result.pageLayout).toEqual(original.pageLayout);
    expect(result.pageLayout.readingOrder.refs.map(ref => ref.index)).toEqual(['1', '3']);
    expect(result.segments.map(line => line.regionId)).toEqual(original.segments.map(line => line.regionId));
  });

  it('rejects ambiguous region identifiers before grouping lines', () => {
    expect(() => new PageXMLParser().parse(SOURCE_XML.replace('</Page>', '<TextRegion id="r1"/></Page>')))
      .toThrow('Duplicate PAGE text region ID');
  });

  it('keeps region geometry, order and corrected lines across a boundary insertion', () => {
    const source = SOURCE_XML.replace('<TextRegion id="r1">', `
      <ReadingOrder><OrderedGroup id="order">
        <RegionRefIndexed index="0" regionRef="margin"/>
        <RegionRefIndexed index="1" regionRef="r1"/>
      </OrderedGroup></ReadingOrder>
      <TextRegion id="r1" type="paragraph">`)
      .replace('<TextLine id="tl_3">', `</TextRegion>
        <TextRegion id="margin" type="marginalia" custom="readingOrder {index:0;}">
        <Coords points="100,390 1900,390 1900,500 100,500"/>
        <TextLine id="tl_3">`)
      .replace('<TextEquiv><Unicode>aus', '<TextEquiv conf="0.84"><Unicode>aus');
    const parser = new PageXMLParser();
    const original = parser.parse(source);
    appState.setDocument({ name: 'brief.jpg', type: 'image/jpeg' }, '');
    appState.setTranscription({ segments: original.segments, pageLayout: original.pageLayout });
    appState.setTranscriptionRaw('Lieber Freund\nich schreibe Dir heute\naus Baltimore!', { syncSegments: true });
    appState.setTranscriptionRaw('Lieber Freund\nich schreibe Dir heute\n[neu]\naus Baltimore!', { syncSegments: true });
    const result = parser.parse(new ExportService().exportPageXml(appState.getState()));
    expect(result.pageLayout).toEqual(original.pageLayout);
    expect(result.pageLayout.readingOrder.refs.map(ref => ref.regionRef)).toEqual(['margin', 'r1']);
    expect(result.regions[1].regionType).toBe('marginalia');
    expect(result.segments.map(line => line.regionId)).toEqual(['r1', 'r1', 'r1', 'margin']);
    expect(result.segments[2]).toMatchObject({ text: '[neu]', polygon: '' });
    expect(result.segments[3]).toMatchObject({ id: 'tl_3', text: 'aus Baltimore!', conf: 0.84 });

    appState.setTranscription({ raw: 'Replacement' });
    expect(appState.getState().transcription.pageLayout).toBeNull();
  });
});

describe('PAGE-XML lines containing a pipe', () => {
  it('should export the line text unchanged instead of splitting it into table cells', () => {
    const xml = SOURCE_XML.replace('ich schreibe Dir heute', 'ich schreibe | Dir heute');
    const imported = new PageXMLParser().parse(xml);
    appState.setDocument({ name: 'brief.jpg', type: 'image/jpeg' }, '');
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
    appState.setDocument({ name: 'brief.jpg', type: 'image/jpeg' }, '');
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
    appState.setDocument({ name: 'brief.jpg', type: 'image/jpeg' }, '');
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
    appState.setDocument({ name: 'brief.jpg', type: 'image/jpeg' }, '');
    appState.setTranscription({ provider: 'page-xml', model: 'import', segments: imported.segments });
    appState.setRegions(imported.segments.map(seg => ({ line: seg.lineNumber, y: seg.bounds.y })));

    appState.setTranscriptionRaw(
      'Lieber Freund\nich schreibe Dir heute\n[eingefuegte Zeile]\naus Baltimore',
      { syncSegments: true }
    );

    const xml = new ExportService().exportPageXml(appState.getState());
    const exported = parser.parse(xml).segments;

    const original = Object.fromEntries(imported.segments.map(seg => [seg.text, seg]));
    for (const line of exported.filter(seg => original[seg.text])) {
      expect(line.polygon).toBe(original[line.text].polygon);
      expect(line.baseline).toBe(original[line.text].baseline);
      expect(line.id).toBe(original[line.text].id);
    }

    // Viewer boxes follow their lines: old line 3 is now line 4, the new line 3 has no box
    expect(appState.getState().regions.map(r => [r.line, r.y]))
      .toEqual([[1, imported.segments[0].bounds.y], [2, imported.segments[1].bounds.y], [4, imported.segments[2].bounds.y]]);

    const inserted = exported.find(seg => seg.text === '[eingefuegte Zeile]');
    expect(inserted.polygon).toBe('');
    expect(xml).toMatch(/<TextLine id="line_3">\s*<TextEquiv/);
  });
});

it('restores layout per page without applying it to legacy or newly transcribed pages', async () => {
  const project = await storage.createProject({ id: 'letters', name: 'Letters' });
  appState.data.project = project;
  appState.setPages([{ id: 'first', filename: 'brief.jpg' }, { id: 'second', filename: 'second.jpg' }]);
  expect(importPageXML(SOURCE_XML)).toBe(true);
  appState.setTranscriptionRaw('Lieber Freund!\nich schreibe Dir heute\naus Baltimore', { syncSegments: true });
  appState.goToPage(1);
  appState.setTranscription({ raw: 'New text' });
  const service = new ExportService();
  expect(service.exportPageXml(appState.getState())).toContain('<TextRegion id="region_0"');
  await appState.saveSessionNow();
  appState.setPages([]);
  expect(await appState.restoreSession(project.id)).toBe(true);
  appState.goToPage(0);
  const restored = service.exportPageXml(appState.getState());
  expect(restored).toContain('<TextRegion id="r1"');
  expect(restored).toContain('Lieber Freund!');
  delete appState.data.pageTranscriptions.second.pageLayout;
  appState.goToPage(1);
  const legacy = service.exportPageXml(appState.getState());
  expect(legacy).toContain('<TextRegion id="region_0"');
  expect(legacy).toContain('New text');
});
