import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { appState } from '../js/state.js';
import { storage } from '../js/services/storage.js';
import { applySuggestionAtLine, initEditor } from '../js/editor.js';
import { ExportService } from '../js/services/export.js';
import { importPageXML } from '../js/services/page-import.js';
import { PageXMLParser } from '../js/services/parsers/page-xml.js';

it('keeps both source lines in the export when a correction repeats the next reading', () => {
  storage.saveSettings({ autoSave: false });
  document.body.innerHTML = '<div id="editorContent"></div>';
  initEditor();
  const xml = readFileSync('samples/example/ledger.xml', 'utf8');
  expect(importPageXML(xml)).toBe(true);
  const parser = new PageXMLParser();
  const { segments: original, metadata } = parser.parse(xml);
  expect(appState.getState().meta).toMatchObject({ pageXML: metadata });
  const lines = original.map(segment => segment.text);
  const boxes = structuredClone(appState.getState().regions);
  expect(applySuggestionAtLine({
    line: 1, sourceText: lines[0], suggestion: lines[1]
  }).status).toBe('applied');
  lines[0] = lines[1];

  const service = new ExportService();
  expect(service.export('txt').content).toBe(lines.join('\n'));
  const { transcription } = JSON.parse(service.export('json').content);
  expect(transcription.raw).toBe(lines.join('\n'));
  expect(transcription.segments.map(segment => segment.text)).toEqual(lines);
  const exported = parser.parse(service.export('xml').content).segments;
  expect(exported.map(segment => segment.text)).toEqual(lines);
  const layout = ({ id, polygon, baseline, regionId }) => ({ id, polygon, baseline, regionId });
  expect(exported.map(layout)).toEqual(original.map(layout));
  expect(appState.getState().regions).toEqual(boxes);
});
