/**
 * Tests for Export Service
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ExportService } from '../js/services/export.js';

const getState = vi.hoisted(() => vi.fn());
vi.mock('../js/state.js', () => ({ appState: { getState } }));

describe('ExportService', () => {
  let service;
  let mockState;

  beforeEach(() => {
    service = new ExportService();
    vi.clearAllMocks();

    // Default mock state
    mockState = {
      document: {
        filename: 'test-document.jpg',
        mimeType: 'image/jpeg',
        width: 1000,
        height: 1500
      },
      image: {
        naturalWidth: 1000,
        naturalHeight: 1500
      },
      transcription: {
        provider: 'gemini',
        model: 'gemini-3-flash-preview',
        segments: [
          { lineNumber: 1, text: 'First line of text', confidence: 'certain' },
          { lineNumber: 2, text: 'Second line with [?] uncertain', confidence: 'likely' },
          { lineNumber: 3, text: 'Third line [illegible] here', confidence: 'uncertain' }
        ],
        columns: []
      },
      regions: [
        { line: 1, x: 5, y: 10, w: 90, h: 8 },
        { line: 2, x: 5, y: 20, w: 90, h: 8 },
        { line: 3, x: 5, y: 30, w: 90, h: 8 }
      ],
      validation: {
        status: 'complete',
        rules: [
          { name: 'Date Format', type: 'pass', message: 'All dates valid' },
          { name: 'Uncertainty Markers', type: 'warning', message: 'Found uncertain readings', lines: [2] }
        ]
      }
    };

    getState.mockReturnValue(mockState);
  });

  describe('Supported Formats', () => {
    it('should support txt, json, md, xml, and tei formats', () => {
      expect(service.formats).toContain('txt');
      expect(service.formats).toContain('json');
      expect(service.formats).toContain('md');
      expect(service.formats).toContain('xml');
      expect(service.formats).toContain('tei');
    });
  });

  describe('Export Validation', () => {
    it('should throw error if no transcription data', () => {
      getState.mockReturnValue({
        transcription: { segments: [], lines: [] }
      });

      expect(() => service.export('txt')).toThrow('No transcription data to export');
    });

    it('should throw error for unknown format', () => {
      expect(() => service.export('pdf')).toThrow('Unknown export format');
    });
  });

  describe('Plain Text Export', () => {
    it('should export segments as tab-separated text', () => {
      const result = service.export('txt');

      expect(result.format).toBe('txt');
      expect(result.mimeType).toBe('text/plain');
      expect(result.filename).toMatch(/\.txt$/);
      expect(result.content).toContain('First line of text');
      expect(result.content).toContain('Second line');
    });

    it('should handle segments with fields', () => {
      mockState.transcription.segments = [
        { lineNumber: 1, text: 'Test', fields: { date: '1.5.1850', name: 'Müller', amount: '5 Taler' } }
      ];

      const result = service.export('txt');
      expect(result.content).toContain('1.5.1850');
      expect(result.content).toContain('Müller');
      expect(result.content).toContain('5 Taler');
    });

    it('should prefer raw-aligned text when segments are stale and unstructured', () => {
      mockState.transcription.raw = 'Corrected line 1\nCorrected line 2';
      mockState.transcription.segments = [
        { lineNumber: 1, text: 'Old line 1' },
        { lineNumber: 2, text: 'Old line 2' }
      ];

      const result = service.export('txt');
      expect(result.content).toBe('Corrected line 1\nCorrected line 2');
    });
  });

  describe('JSON Export', () => {
    it('should export valid JSON', () => {
      const result = service.export('json');

      expect(result.format).toBe('json');
      expect(result.mimeType).toBe('application/json');
      expect(result.filename).toMatch(/\.json$/);

      const parsed = JSON.parse(result.content);
      expect(parsed.transcription).toBeDefined();
      expect(parsed.transcription.segments).toHaveLength(3);
    });

    it('should include validation when requested', () => {
      const result = service.export('json', { includeValidation: true });
      const parsed = JSON.parse(result.content);

      expect(parsed.validation).toBeDefined();
      expect(parsed.validation.status).toBe('complete');
    });

    it('should include metadata when requested', () => {
      const result = service.export('json', { includeMetadata: true });
      const parsed = JSON.parse(result.content);

      expect(parsed.metadata).toBeDefined();
      expect(parsed.metadata.document.filename).toBe('test-document.jpg');
      expect(parsed.metadata.transcription.provider).toBe('gemini');
    });

    it('should not claim a correction history it does not record', () => {
      mockState.corrections = [];
      const result = service.export('json', { includeMetadata: true });
      const parsed = JSON.parse(result.content);

      expect(parsed.metadata).not.toHaveProperty('corrections');
    });
  });

  describe('Markdown Export', () => {
    it('should export as markdown with header', () => {
      const result = service.export('md');

      expect(result.format).toBe('md');
      expect(result.mimeType).toBe('text/markdown');
      expect(result.filename).toMatch(/\.md$/);
      expect(result.content).toContain('# test-document.jpg');
    });

    it('should include provider info on request', () => {
      const result = service.export('md', { includeMetadata: true });
      expect(result.content).toContain('gemini');
    });

    it('should include validation notes when present', () => {
      const result = service.export('md', { includeValidation: true });
      expect(result.content).toContain('Validation Notes');
      expect(result.content).toContain('Uncertainty Markers');
    });

    it('should render pipeline notice for canonical object schema', () => {
      mockState.validation.pipeline = {
        stage2: { status: 'success', duration: 1200 },
        stage3: { status: 'success', duration: 800 },
        duration: 2000
      };

      const result = service.export('md', { includeValidation: true });
      expect(result.content).toContain('**Pipeline:** Paleographic + Philological review');
    });

    it('should render pipeline notice for legacy string schema', () => {
      mockState.validation.pipeline = {
        stage2: 'success',
        stage3: 'success',
        duration: 1800
      };

      const result = service.export('md', { includeValidation: true });
      expect(result.content).toContain('**Pipeline:** Paleographic + Philological review');
    });
  });

  describe('PAGE-XML Export', () => {
    it('should export valid PAGE-XML structure', () => {
      const result = service.export('xml');

      expect(result.format).toBe('xml');
      expect(result.mimeType).toBe('application/xml');
      expect(result.filename).toMatch(/\.xml$/);
      expect(result.content).toContain('<?xml version="1.0"');
      expect(result.content).toContain('<PcGts');
      expect(result.content).toContain('</PcGts>');
    });

    it('should include PAGE 2019-07-15 namespace', () => {
      const result = service.export('xml');
      expect(result.content).toContain('http://schema.primaresearch.org/PAGE/gts/pagecontent/2019-07-15');
    });

    it('should include metadata section', () => {
      const result = service.export('xml');
      expect(result.content).toContain('<Metadata>');
      expect(result.content).toContain('<Creator>coOCR/HTR</Creator>');
      expect(result.content).toContain('<Created>');
    });

    it('should include page dimensions', () => {
      const result = service.export('xml');
      expect(result.content).toContain('imageWidth="1000"');
      expect(result.content).toContain('imageHeight="1500"');
    });

    it('should include TextLine elements for each segment', () => {
      const result = service.export('xml');
      expect(result.content).toContain('<TextLine id="line_1">');
      expect(result.content).toContain('<TextLine id="line_2">');
      expect(result.content).toContain('<TextLine id="line_3">');
    });

    it('should include Unicode text content', () => {
      const result = service.export('xml');
      expect(result.content).toContain('<Unicode>First line of text</Unicode>');
    });

    it('only writes numeric confidence supplied by the source', () => {
      mockState.transcription.segments[0].conf = 0;
      mockState.transcription.segments[1].conf = 0.821;
      const result = service.export('xml');
      const doc = new DOMParser().parseFromString(result.content, 'application/xml');
      expect([...doc.querySelectorAll('TextLine TextEquiv')].map(el => el.getAttribute('conf')))
        .toEqual(['0', '0.821', null]);
    });

    it('keeps geometry but drops confidence if the editor changed an imported reading', () => {
      const polygon = '50,150 950,150 950,270 50,270';
      const original = { id: 'l1', text: 'SEEO LEDGER', polygon, conf: 0.77, confidence: 'likely' };
      mockState.transcription = { raw: 'SEED LEDGER', segments: [original] };
      const [segment] = JSON.parse(service.export('json').content).transcription.segments;
      expect(segment).toMatchObject({ text: 'SEED LEDGER', id: 'l1', polygon });
      expect(segment.conf).toBeUndefined();
      expect(segment.confidence).toBeUndefined();
      expect(service.export('xml').content).not.toContain(' conf=');
      expect(original.conf).toBe(0.77);
    });

    it('should write imported polygons and no invented Coords for lines without geometry', () => {
      mockState.transcription.segments[0].polygon = '50,150 950,150 950,270 50,270';
      const result = service.export('xml');

      expect(result.content).toContain('<Coords points="50,150 950,150 950,270 50,270"/>');
      // Only the region and the one line with a polygon carry Coords
      expect(result.content.match(/<Coords /g)).toHaveLength(2);
    });

    it('should not reuse an existing line id for a line without id', () => {
      mockState.transcription.segments = [
        { lineNumber: 1, text: 'kept', id: 'line_2' },
        { lineNumber: 2, text: 'inserted' }
      ];
      const result = service.export('xml');

      expect(result.content.match(/id="line_2"/g)).toHaveLength(1);
      expect(result.content).toContain('<TextLine id="line_2_new">');
    });

    it('should handle pagexml alias', () => {
      const result = service.export('pagexml');
      // Format stays as 'pagexml' but extension is 'xml'
      expect(result.filename).toMatch(/\.xml$/);
      expect(result.content).toContain('<PcGts');
    });
  });

  describe('XML Escaping', () => {
    it('should escape XML special characters', () => {
      expect(service.escapeXml('Test & <value>')).toBe('Test &amp; &lt;value&gt;');
      expect(service.escapeXml('"quoted"')).toBe('&quot;quoted&quot;');
      expect(service.escapeXml("it's")).toBe("it&apos;s");
    });

    it('should drop characters XML 1.0 forbids', () => {
      expect(service.escapeXml('a\u000Bb\u0000c\u0007d')).toBe('abcd');
      // Tab, newline and carriage return are legal and stay
      expect(service.escapeXml('a\tb\nc\rd')).toBe('a\tb\nc\rd');
    });

    it('should keep PAGE-XML well-formed when a line holds control characters', () => {
      mockState.transcription.segments = [
        { lineNumber: 1, text: 'vertical\u000Btab', confidence: 'certain' }
      ];

      for (const format of ['xml', 'tei']) {
        const { content } = service.export(format);
        const doc = new DOMParser().parseFromString(content, 'application/xml');
        expect(doc.getElementsByTagName('parsererror').length).toBe(0);
      }
    });
  });

  describe('download', () => {
    let captured;
    // jsdom's Blob has no text()/arrayBuffer(), FileReader works
    const read = (blob, method) => new Promise(resolve => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader[method](blob);
    });

    beforeEach(() => {
      captured = null;
      globalThis.URL.createObjectURL = vi.fn(blob => { captured = blob; return 'blob:test'; });
      globalThis.URL.revokeObjectURL = vi.fn();
    });

    it('should pass a binary Blob through unchanged (ZIP export)', async () => {
      const zip = new Blob(['PK\u0003\u0004zipbytes'], { type: 'application/zip' });
      service.download(zip, 'pages.zip', 'application/zip');
      expect(await read(captured, 'readAsText')).toBe('PK\u0003\u0004zipbytes');
    });

    it('should write JSON without BOM so JSON.parse accepts it', async () => {
      service.download('{"a":1}', 'x.json', 'application/json');
      const bytes = new Uint8Array(await read(captured, 'readAsArrayBuffer'));
      // readAsText would silently strip a BOM, so check the raw bytes
      expect(JSON.parse(new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes))).toEqual({ a: 1 });
    });

    it('should prefix text formats with a UTF-8 BOM', async () => {
      service.download('Zeile', 'x.txt', 'text/plain');
      const bytes = new Uint8Array(await read(captured, 'readAsArrayBuffer'));
      expect([...bytes.slice(0, 3)]).toEqual([0xEF, 0xBB, 0xBF]);
    });

    it('should handle empty/null input', () => {
      expect(service.escapeXml('')).toBe('');
      expect(service.escapeXml(null)).toBe('');
      expect(service.escapeXml(undefined)).toBe('');
    });

    it('should escape special characters in PAGE-XML export', () => {
      mockState.transcription.segments = [
        { lineNumber: 1, text: 'Müller & Söhne <GmbH>', confidence: 'certain' }
      ];

      const result = service.export('xml');
      expect(result.content).toContain('Müller &amp; Söhne &lt;GmbH&gt;');
    });
  });

  describe('Filename Generation', () => {
    it('should generate filename with date', () => {
      const result = service.export('txt');
      const today = new Date().toISOString().slice(0, 10);
      expect(result.filename).toContain(today);
    });

    it('should use document filename as base', () => {
      const result = service.export('txt');
      expect(result.filename).toContain('test-document');
    });

    it('should fallback to "transcription" if no filename', () => {
      mockState.document.filename = '';

      const result = service.export('txt');
      expect(result.filename).toContain('transcription');
    });

    it('should strip original extension from filename', () => {
      const result = service.export('txt');
      expect(result.filename).not.toContain('.jpg');
    });
  });

  describe('Segments to Markdown Table', () => {
    it('should convert segments to markdown table format', () => {
      // Use field keys that match header labels (lowercase with underscores)
      const segments = [
        { lineNumber: 1, text: 'Line 1', fields: { datum: '1.5.', name: 'Müller' } },
        { lineNumber: 2, text: 'Line 2', fields: { datum: '2.5.', name: 'Schmidt' } }
      ];
      const columns = [{ id: 'datum', label: 'Datum' }, { id: 'name', label: 'Name' }];

      const table = service.segmentsToMarkdownTable(segments, columns);

      expect(table).toContain('| Datum | Name |');
      expect(table).toContain('| --- | --- |');
      expect(table).toContain('| 1.5. | Müller |');
      expect(table).toContain('| 2.5. | Schmidt |');
    });

    it('should handle segments without fields', () => {
      const segments = [
        { lineNumber: 1, text: 'Just text' }
      ];

      const table = service.segmentsToMarkdownTable(segments, []);

      expect(table).toContain('| # | Text |');
      expect(table).toContain('| 1 | Just text |');
    });

    it('should return empty string for empty segments', () => {
      expect(service.segmentsToMarkdownTable([], [])).toBe('');
      expect(service.segmentsToMarkdownTable(null, [])).toBe('');
    });
  });

  describe('TEI-XML Export', () => {
    it('should export valid TEI structure', () => {
      const result = service.export('tei');

      expect(result.content).toContain('<?xml version="1.0" encoding="UTF-8"?>');
      expect(result.content).toContain('<TEI xmlns="http://www.tei-c.org/ns/1.0">');
      expect(result.content).toContain('<teiHeader>');
      expect(result.content).toContain('<fileDesc>');
      expect(result.content).toContain('<titleStmt>');
      expect(result.content).toContain('<publicationStmt>');
      expect(result.content).toContain('<sourceDesc>');
      expect(result.content).toContain('</teiHeader>');
      expect(result.content).toContain('<text>');
      expect(result.content).toContain('<body>');
      expect(result.content).toContain('</TEI>');
    });

    it('should have correct MIME type and extension', () => {
      const result = service.export('tei');

      expect(result.mimeType).toBe('application/xml');
      expect(result.filename).toContain('.tei.xml');
    });

    it('should include filename in title', () => {
      const result = service.export('tei');

      // Filename includes extension in title
      expect(result.content).toContain('<title>test-document.jpg</title>');
    });

    it('keeps provider and model names as TEI text', () => {
      mockState.transcription.provider = 'A & B';
      mockState.transcription.model = '<local>';
      const doc = new DOMParser().parseFromString(service.export('tei', { includeMetadata: true }).content, 'application/xml');
      expect(doc.querySelector('revisionDesc change').textContent).toContain('A & B (<local>)');
    });

    it('should number lines with n attribute', () => {
      const result = service.export('tei');

      expect(result.content).toContain('<ab n="1">');
      expect(result.content).toContain('<ab n="2">');
      expect(result.content).toContain('<ab n="3">');
    });

    it('should escape XML special characters', () => {
      mockState.transcription.segments = [
        { text: 'Text with <angle> brackets & ampersand' }
      ];

      const result = service.export('tei');

      expect(result.content).toContain('&lt;angle&gt;');
      expect(result.content).toContain('&amp;');
      expect(result.content).not.toContain('<angle>');
    });

    it('should convert the uncertainty marker [?] to unclear, keeping it apart from illegible gaps', () => {
      mockState.transcription.segments = [
        { text: 'Reading with [?] unclear part' }
      ];

      const result = service.export('tei');

      expect(result.content).toContain('<unclear/>');
      expect(result.content).not.toContain('<gap');
      expect(result.content).not.toContain('[?]');
    });

    it('should keep pipes and markup inside a Markdown table cell', () => {
      mockState.transcription.segments = [
        { lineNumber: 1, text: 'a | b <img src=x onerror=alert(1)>' }
      ];

      const row = service.export('md').content.split('\n').find(line => line.startsWith('| 1 |'));
      expect(row).toBe('| 1 | a \\| b &lt;img src=x onerror=alert(1)> |');
    });

    it('should convert [word]? marker to unclear element', () => {
      mockState.transcription.segments = [
        { text: 'The word [reading]? is uncertain' }
      ];

      const result = service.export('tei');

      expect(result.content).toContain('<unclear>reading</unclear>');
      expect(result.content).not.toContain('[reading]?');
    });

    it('should convert [illegible] marker to gap element', () => {
      mockState.transcription.segments = [
        { text: 'Text with [illegible] section' }
      ];

      const result = service.export('tei');

      expect(result.content).toContain('<gap reason="illegible"/>');
      expect(result.content).not.toContain('[illegible]');
    });

    it('should convert the marker of the German help to a gap element', () => {
      mockState.transcription.segments = [{ text: 'Text mit [unleserlich] Stelle' }];

      const result = service.export('tei');

      expect(result.content).toContain('<gap reason="illegible"/>');
      expect(result.content).not.toContain('unleserlich');
    });

    it('should convert [...] marker to gap element', () => {
      mockState.transcription.segments = [
        { text: 'Text with [...] missing' }
      ];

      const result = service.export('tei');

      expect(result.content).toContain('<gap reason="illegible"/>');
      expect(result.content).not.toContain('[...]');
    });

    it('should convert abbreviation markers to choice elements', () => {
      mockState.transcription.segments = [
        { text: 'The [Dr:Doctor] visited' }
      ];

      const result = service.export('tei');

      expect(result.content).toContain('<choice><abbr>Dr</abbr><expan>Doctor</expan></choice>');
      expect(result.content).not.toContain('[Dr:Doctor]');
    });

    it('should add line breaks between lines except last', () => {
      const result = service.export('tei');

      // Count <lb/> occurrences - should be segments.length - 1
      const lbCount = (result.content.match(/<lb\/>/g) || []).length;
      expect(lbCount).toBe(mockState.transcription.segments.length - 1);
    });

    it('should handle empty segments gracefully', () => {
      mockState.transcription.segments = [];
      mockState.transcription.raw = 'Line one\nLine two';

      const result = service.export('tei');

      expect(result.content).toContain('<ab n="1">Line one<lb/></ab>');
      expect(result.content).toContain('<ab n="2">Line two</ab>');
    });

    it('should include application info in encodingDesc', () => {
      const result = service.export('tei');

      expect(result.content).toContain('<encodingDesc>');
      expect(result.content).toContain('<appInfo>');
      expect(result.content).toContain('coOCR-HTR');
      expect(result.content).not.toContain('<revisionDesc>');
      expect(result.content).toContain('coOCR/HTR Workbench');
    });

    it('should include TEI schema reference', () => {
      const result = service.export('tei');

      expect(result.content).toContain('<?xml-model');
      expect(result.content).toContain('tei_all.rng');
    });

    it('should also accept tei-xml as format alias', () => {
      const result = service.export('tei-xml');

      expect(result.content).toContain('<TEI');
      expect(result.format).toBe('tei-xml');
    });
  });

  describe('Validation Persistence in Export', () => {
    beforeEach(() => {
      mockState.validation = {
        status: 'complete',
        rules: [
          { name: 'Uncertainty Markers', type: 'warning', message: 'Found uncertain readings', lines: [2] }
        ],
        llmJudge: { confidence: 'likely', reasoning: 'Looks reasonable' },
        summary: { totalIssues: 1 },
        timestamp: '2026-02-11T10:00:00.000Z',
        customPrompt: 'Check for Latin abbreviations'
      };
    });

    it('should include summary, timestamp, and customPrompt in JSON export', () => {
      const result = service.export('json', { includeValidation: true, includeMetadata: true });
      const parsed = JSON.parse(result.content);

      expect(parsed.validation.summary).toEqual({ totalIssues: 1 });
      expect(parsed.validation.timestamp).toBe('2026-02-11T10:00:00.000Z');
      expect(parsed.validation.customPrompt).toBe('Check for Latin abbreviations');
    });

    it.each(['json', 'md', 'tei'])('excludes prompts and model details by default in %s', format => {
      mockState.description = { raw: 'Initial', customPrompt: 'Analyze gold leaf', model: 'private' };
      const { content } = service.export(format);
      expect(content).not.toMatch(/Check for Latin|Analyze gold leaf|private|gemini|2026-02-11T10:00/);
    });

    it('retains LLM-only findings without claiming rule checks were performed', () => {
      mockState.validation = {
        rules: [],
        llmJudge: { reasoning: 'Check the reading', issues: [{ line: 1, text: 'domiuus', suggestion: 'dominus' }] }
      };
      const { content } = service.export('md');
      expect(content).toContain('Check the reading');
      expect(content).toContain('Line 1: domiuus -> dominus');
      expect(content).not.toMatch(/No issues|No rule|undefined|Exported/);
      expect(service.export('md', { includeValidation: false }).content).not.toContain('dominus');
    });

    it('exports the normalized LLM confidence label', () => {
      mockState.validation.llmJudge.confidence = 'confident';
      expect(service.export('md').content).toContain('**High Confidence**');
    });

    it('should show custom prompt as blockquote in Markdown export', () => {
      const result = service.export('md', { includeValidation: true, includeMetadata: true });

      expect(result.content).toContain('**Expert Prompt:**');
      expect(result.content).toContain('> Check for Latin abbreviations');
    });

    it('should not show expert prompt section when customPrompt is empty', () => {
      mockState.validation.customPrompt = '';

      const result = service.export('md', { includeValidation: true, includeMetadata: true });

      expect(result.content).not.toContain('**Expert Prompt:**');
    });
  });
});
