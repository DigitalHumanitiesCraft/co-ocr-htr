/**
 * Export Service
 *
 * Handles export of transcription data to various formats:
 * - Plain Text (.txt) - Tab-separated values
 * - JSON (.json) - Lines with source geometry, optionally validation and metadata
 * - Markdown (.md) - Formatted table with validation notes
 * - PAGE-XML (.xml) - PAGE 2019-07-15 schema
 * - TEI-XML (.tei.xml) - TEI P5 minimal schema
 */

import { appState } from '../state.js';
import { t } from './i18n.js';
import { readPage, reconcileLines } from '../pageData.js';
import { APP_VERSION, URL_REVOKE_DELAY } from '../utils/constants.js';
import { normalizeMarkers } from '../utils/textFormatting.js';

// Characters XML 1.0 forbids outright. LLM output can contain them, and a single
// one makes the whole PAGE-XML or TEI file unparseable.
// eslint-disable-next-line no-control-regex -- matching control characters is the point
const XML_ILLEGAL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g;

/**
 * Make transcription text safe inside a Markdown table cell. A literal "|"
 * would split the cell, and "<" would let a Markdown renderer interpret
 * markup from the source or the LLM answer as HTML.
 */
function markdownCell(value) {
    return String(value ?? '')
        .replace(/</g, '&lt;')
        .replace(/\|/g, '\\|');
}

/**
 * Prefix a UTF-8 BOM so editors detect the encoding. JSON gets none, because
 * RFC 8259 forbids it and strict parsers (JSON.parse) reject the file.
 */
function withBom(content, format) {
    return format === 'json' ? content : '﻿' + content;
}

const IMAGE_EXTENSION = /\.(jpe?g|png|webp|tiff?|jp2)$/i;
const MAX_NAME_LENGTH = 60; // folder and file repeat the name inside Windows' path limit of 260

/**
 * File name without extension that unpacks on Windows. Page names can be IIIF
 * labels, so only an image extension is removed: "fol.1r" stays whole.
 */
function fileBaseName(filename, fallback) {
    let name = (filename || '').normalize('NFC').trim()
        .replace(IMAGE_EXTENSION, '')
        .replace(/[?"|*:<>\\/]|\p{Cc}/gu, '_');
    const chars = [...name];
    // Shorten in the middle, because the folio usually stands at the end of a label
    if (chars.length > MAX_NAME_LENGTH) name = `${chars.slice(0, 28).join('')}...${chars.slice(-29).join('')}`;
    name = name.replace(/^\s+|[.\s]+$/g, '');
    if (/^(con|prn|aux|nul|conin\$|conout\$|(com|lpt)[0-9¹²³])\s*(\.|$)/i.test(name)) name = `_${name}`;
    return name || fallback;
}

/**
 * Export Service
 */
class ExportService {
    constructor() {
        this.formats = ['txt', 'json', 'md', 'xml', 'tei'];
    }

    /**
     * Resolve pipeline stage status across legacy and canonical schemas.
     * Legacy: stage = 'success' | 'error' | 'skipped'
     * Canonical: stage = { status: 'success' | 'error' | 'skipped', ... }
     * @param {string|object|null|undefined} stage
     * @returns {string}
     */
    resolvePipelineStageStatus(stage) {
        if (typeof stage === 'string') return stage;
        if (stage && typeof stage === 'object' && typeof stage.status === 'string') {
            return stage.status;
        }
        return '';
    }

    /**
     * Line numbers that have no source geometry. The PAGE-XML export writes
     * them without Coords, which the PAGE schema requires for TextLine, so the
     * caller warns instead of the export inventing a position.
     * @param {object} [state] - App state, defaults to the current state
     * @returns {number[]}
     */
    linesWithoutGeometry(state = appState.getState()) {
        return this.getConsistentSegments(state.transcription)
            .map((seg, index) => (seg.polygon ? null : seg.lineNumber || index + 1))
            .filter(line => line !== null);
    }

    export(format, options = {}) {
        const state = appState.getState();
        const result = this.serializePage(state, format, options);
        if (!result) throw new Error('No transcription data to export');

        const { content, mimeType, extension } = result;
        return { content, mimeType, filename: this.generateFilename(state, extension), format };
    }

    serializePage(state, format, { includeValidation = true, includeMetadata = false } = {}) {
        const { segments, lines, raw } = state.transcription;
        if (!segments?.length && !lines?.length && !raw?.trim()) return null;

        switch (format) {
            case 'txt':
                return { content: this.exportTxt(state), mimeType: 'text/plain', extension: 'txt' };
            case 'json':
                return {
                    content: this.exportJson(state, includeValidation, includeMetadata),
                    mimeType: 'application/json', extension: 'json'
                };
            case 'md':
                return {
                    content: this.exportMarkdown(state, includeValidation, includeMetadata),
                    mimeType: 'text/markdown', extension: 'md'
                };
            case 'xml':
            case 'pagexml':
                return { content: this.exportPageXml(state), mimeType: 'application/xml', extension: 'xml' };
            case 'tei':
            case 'tei-xml':
                return { content: this.exportTei(state, includeMetadata), mimeType: 'application/xml', extension: 'tei.xml' };
            default:
                throw new Error(`Unknown export format: ${format}`);
        }
    }

    /**
     * Export as plain text (tab-separated)
     */
    exportTxt(state) {
        const lines = [];
        const segments = this.getConsistentSegments(state.transcription);

        // Raw text is already represented in segments.
        if (segments.length > 0) {
            segments.forEach(seg => {
                if (seg.fields) {
                    // Structured fields
                    lines.push(Object.values(seg.fields).join('\t'));
                } else {
                    lines.push(seg.text || '');
                }
            });
        } else if (state.transcription.lines?.length > 0) {
            // Legacy lines format - extract from markdown table
            state.transcription.lines.forEach(line => {
                // Skip header separator
                if (line.match(/^\|[-\s|]+\|$/)) return;

                // Convert pipe-separated to tab-separated
                if (line.startsWith('|') && line.endsWith('|')) {
                    const cells = line.split('|').slice(1, -1).map(c => c.trim());
                    lines.push(cells.join('\t'));
                } else {
                    lines.push(line);
                }
            });
        }

        return lines.join('\n');
    }

    /**
     * Export as JSON
     */
    exportJson(state, includeValidation, includeMetadata) {
        const data = {
            transcription: {
                raw: state.transcription.raw || '',
                // PAGE lines without a source score carry a category for display only.
                segments: this.getConsistentSegments(state.transcription).map(segment => {
                    if (Number.isFinite(segment.conf)) return segment;
                    const { confidence: _display, ...line } = segment;
                    return line;
                }),
                columns: state.transcription.columns || []
            }
        };

        // Include description if present
        if (state.description?.raw) {
            data.description = { raw: state.description.raw };
            if (includeMetadata) {
                data.description.customPrompt = state.description.customPrompt || '';
                data.description.model = state.description.model || '';
                data.description.timestamp = state.description.timestamp || null;
            }
        }

        if (includeValidation && state.validation) {
            data.validation = {
                status: state.validation.status,
                rules: state.validation.rules || [],
                llmJudge: state.validation.llmJudge,
                summary: state.validation.summary || null,
                pipeline: state.validation.pipeline || null
            };
            if (includeMetadata) {
                data.validation.timestamp = state.validation.timestamp || null;
                data.validation.customPrompt = state.validation.customPrompt || '';
            }
        }

        if (includeMetadata) {
            data.metadata = {
                document: {
                    filename: state.document.filename,
                    mimeType: state.document.mimeType
                },
                transcription: {
                    provider: state.transcription.provider,
                    model: state.transcription.model
                },
                timestamp: new Date().toISOString()
            };
        }

        return JSON.stringify(data, null, 2);
    }

    /**
     * Export as Markdown
     */
    exportMarkdown(state, includeValidation, includeMetadata) {
        const lines = [];
        const filename = state.document.filename || 'Transcription';

        // Header
        lines.push(`# ${filename}`);
        lines.push('');

        // Provider info
        if (includeMetadata && state.transcription.provider) {
            lines.push(`*Recorded text source: ${state.transcription.provider} (${state.transcription.model || 'default'})*`);
            lines.push('');
        }

        // Description section (if present)
        if (state.description?.raw) {
            lines.push('## Image Description');
            lines.push('');
            if (includeMetadata && state.description.model) {
                lines.push(`*Generated with ${state.description.model}*`);
                lines.push('');
            }
            if (includeMetadata && state.description.customPrompt) {
                lines.push('**Analysis Prompt:**');
                lines.push(state.description.customPrompt.split('\n').map(l => `> ${l}`).join('\n'));
                lines.push('');
            }
            lines.push(state.description.raw);
            lines.push('');
            lines.push('---');
            lines.push('');
        }

        // Transcription content
        const segments = this.getConsistentSegments(state.transcription);
        if (segments.length > 0) {
            lines.push(this.segmentsToMarkdownTable(segments, state.transcription.columns));
        } else if (state.transcription.lines?.length > 0) {
            // Use raw lines (already markdown table)
            lines.push(...state.transcription.lines);
        }

        lines.push('');

        // Validation notes
        const rules = state.validation?.rules || [];
        const review = state.validation?.llmJudge;
        if (includeValidation && (rules.length || review)) {
            lines.push('## Validation Notes');
            lines.push('');

            // Show pipeline info if post-processing was used
            if (state.validation.pipeline) {
                const stage2Status = this.resolvePipelineStageStatus(state.validation.pipeline.stage2);
                const stage3Status = this.resolvePipelineStageStatus(state.validation.pipeline.stage3);
                const stages = [];
                if (stage2Status === 'success') stages.push('Paleographic');
                if (stage3Status === 'success') stages.push('Philological');
                if (stages.length > 0) {
                    lines.push(`**Pipeline:** ${stages.join(' + ')} review`);
                    lines.push('');
                }
            }

            // Show custom validation prompt if present
            if (includeMetadata && state.validation.customPrompt) {
                lines.push('**Expert Prompt:**');
                lines.push(state.validation.customPrompt.split('\n').map(l => `> ${l}`).join('\n'));
                lines.push('');
            }

            const issues = rules.filter(r =>
                r.type === 'warning' || r.type === 'error'
            );

            if (issues.length > 0) {
                issues.forEach(rule => {
                    const icon = rule.type === 'error' ? '!' : '?';
                    const lineInfo = rule.lines?.length > 0
                        ? ` (Line ${rule.lines.join(', ')})`
                        : '';
                    lines.push(`- [${icon}] ${rule.name}${lineInfo}: ${rule.message}`);
                });
            } else if (rules.length) {
                lines.push('No rule warnings or errors.');
            }

            lines.push('');

            // LLM Review
            if (review) {
                lines.push('### LLM Review');
                lines.push('');
                const confidence = {
                    confident: 'High Confidence',
                    certain: 'High Confidence',
                    likely: 'Medium Confidence',
                    uncertain: 'Low Confidence'
                }[review.confidence] || review.confidence;

                if (confidence) lines.push(`**${confidence}**`, '');
                if (review.reasoning) lines.push(review.reasoning, '');
                for (const issue of review.issues || []) {
                    const line = issue.line ? `Line ${issue.line}: ` : '';
                    const suggestion = issue.suggestion ? ` -> ${issue.suggestion}` : '';
                    lines.push(`- ${markdownCell(line + (issue.text || '') + suggestion)}`);
                }
                lines.push('');
            }
        }

        if (includeMetadata) {
            lines.push('---');
            lines.push(`*Exported ${new Date().toLocaleString()}*`);
        }

        return lines.join('\n');
    }

    /**
     * Export as PAGE-XML (2019-07-15 schema)
     */
    exportPageXml(state) {
        const timestamp = new Date().toISOString();
        const source = state.transcription.pageImage;
        const filename = state.document.filename || source?.filename || 'unknown';
        const segments = this.getConsistentSegments(state.transcription);

        // A standalone PAGE import has no loaded image. Its metadata belongs
        // to the transcription and must survive page switches and ZIP export.
        const dimension = (...values) => values.find(n => Number.isSafeInteger(n) && n > 0) || 0;
        const imageWidth = dimension(state.image?.naturalWidth, state.document.width, source?.width);
        const imageHeight = dimension(state.image?.naturalHeight, state.document.height, source?.height);

        const pageRegions = state.transcription?.pageRegions || [];
        const readingOrder = state.transcription?.readingOrder || [];

        const lines = [
            '<?xml version="1.0" encoding="UTF-8"?>',
            '<PcGts xmlns="http://schema.primaresearch.org/PAGE/gts/pagecontent/2019-07-15"',
            '       xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"',
            '       xsi:schemaLocation="http://schema.primaresearch.org/PAGE/gts/pagecontent/2019-07-15 http://schema.primaresearch.org/PAGE/gts/pagecontent/2019-07-15/pagecontent.xsd">',
            '  <Metadata>',
            '    <Creator>coOCR/HTR</Creator>',
            `    <Created>${timestamp}</Created>`,
            `    <LastChange>${timestamp}</LastChange>`,
            '  </Metadata>',
            `  <Page imageFilename="${this.escapeXml(filename)}" imageWidth="${imageWidth}" imageHeight="${imageHeight}">`
        ];

        const usedIds = new Set(segments.map(seg => seg.id).filter(Boolean));
        for (const region of pageRegions) usedIds.add(region.id);
        const allocateId = candidate => {
            while (usedIds.has(candidate)) candidate += '_new';
            usedIds.add(candidate);
            return candidate;
        };
        const regionIds = new Set(pageRegions.map(region => region.id));
        const invalidOrder = () => {
            throw new Error(t('toast.pageXmlOrderUnsupported', { name: filename }));
        };
        if (regionIds.size !== pageRegions.length) invalidOrder();
        if (!Array.isArray(readingOrder)) {
            lines.push(this.serializePageOrder(readingOrder, regionIds, usedIds, invalidOrder));
        } else if (readingOrder.length > 0) {
            // Projects saved before group support only retain a flat list.
            lines.push('    <ReadingOrder>');
            lines.push(`      <OrderedGroup id="${allocateId('ro_1')}" caption="Regions reading order">`);
            const indices = new Set();
            readingOrder.forEach((entry, idx) => {
                if (!regionIds.has(entry?.regionRef)) invalidOrder();
                const orderIdx = entry.index ?? idx;
                if (!Number.isSafeInteger(orderIdx) || orderIdx < 0 || indices.has(orderIdx)) invalidOrder();
                indices.add(orderIdx);
                lines.push(`        <RegionRefIndexed index="${orderIdx}" regionRef="${this.escapeXml(entry.regionRef)}"/>`);
            });
            lines.push('      </OrderedGroup>');
            lines.push('    </ReadingOrder>');
        }

        const appendTextLine = (segment, index) => {
            const lineId = segment.id || allocateId(`line_${index + 1}`);

            lines.push(`      <TextLine id="${this.escapeXml(lineId)}">`);
            // Only real geometry is written. A line without a polygon (LLM output, inserted
            // in the editor) gets no Coords rather than an invented position on the page.
            if (segment.polygon) {
                lines.push(`        <Coords points="${this.escapeXml(segment.polygon)}"/>`);
            }

            // Add baseline if available
            if (segment.baseline) {
                lines.push(`        <Baseline points="${this.escapeXml(segment.baseline)}"/>`);
            }

            // Add text content
            const text = this.escapeXml(segment.text || '');
            // A categorical assessment is not a measured PAGE confidence.
            const conf = Number.isFinite(segment.conf) ? ` conf="${segment.conf}"` : '';
            lines.push(`        <TextEquiv${conf}>`);
            lines.push(`          <Unicode>${text}</Unicode>`);
            lines.push('        </TextEquiv>');
            lines.push('      </TextLine>');
        };

        if (pageRegions.length > 0) {
            const byRegion = new Map(pageRegions.map(r => [r.id, []]));
            let lastRegionId = pageRegions[0].id;
            segments.forEach((segment, index) => {
                if (segment.regionId) lastRegionId = segment.regionId;
                const targetId = segment.assignedRegionId || lastRegionId;
                if (!byRegion.has(targetId)) invalidOrder();
                byRegion.get(targetId).push({ segment, index });
            });

            pageRegions.forEach(region => {
                const typeAttr = region.regionType ? ` type="${this.escapeXml(region.regionType)}"` : '';
                const customAttr = region.custom ? ` custom="${this.escapeXml(region.custom)}"` : '';
                lines.push(`    <TextRegion id="${this.escapeXml(region.id)}"${typeAttr}${customAttr}>`);
                if (region.polygon) {
                    lines.push(`      <Coords points="${this.escapeXml(region.polygon)}"/>`);
                }
                for (const { segment, index } of byRegion.get(region.id)) {
                    appendTextLine(segment, index);
                }
                lines.push('    </TextRegion>');
            });
        } else {
            lines.push(`    <TextRegion id="${allocateId('region_0')}" type="paragraph">`);
            lines.push('      <Coords points="0,0 ' + imageWidth + ',0 ' + imageWidth + ',' + imageHeight + ' 0,' + imageHeight + '"/>');
            segments.forEach((segment, index) => appendTextLine(segment, index));
            lines.push('    </TextRegion>');
        }

        lines.push('  </Page>');
        lines.push('</PcGts>');

        return lines.join('\n');
    }

    // Both imported XML and saved sessions are untrusted. Rebuild the PAGE
    // grammar from allowed names and escaped values, never inject raw markup.
    serializePageOrder(order, regionIds, usedIds, invalid) {
        const attributes = new Set(['id', 'index', 'regionRef', 'caption', 'type', 'continuation',
            'custom', 'comments', 'conf', 'colour', 'bgColour']);
        const visit = (node, parent, depth) => {
            if (!node || typeof node.name !== 'string') invalid();
            const { name, attributes: attrs, children } = node;
            if (depth > 64 || !attrs || !Array.isArray(children)) invalid();
            const indexed = parent?.startsWith('OrderedGroup');
            const ref = name === 'RegionRef' || name === 'RegionRefIndexed';
            if (!parent) {
                if (name !== 'ReadingOrder' || children.length !== 1) invalid();
            } else {
                if (!/^(OrderedGroup|UnorderedGroup|RegionRef)(Indexed)?$/.test(name) ||
                    name.endsWith('Indexed') !== indexed) invalid();
                if (indexed ? !/^\d+$/.test(attrs.index) : Object.hasOwn(attrs, 'index')) invalid();
                if (ref) {
                    if (parent === 'ReadingOrder' || !attrs.regionRef || children.length) invalid();
                } else {
                    if (!attrs.id || usedIds.has(attrs.id) || !children.length) invalid();
                    usedIds.add(attrs.id);
                }
            }
            if (Object.hasOwn(attrs, 'regionRef') && !regionIds.has(attrs.regionRef)) invalid();
            const fields = Object.entries(attrs).map(([key, value]) => {
                if (!attributes.has(key) || typeof value !== 'string') invalid();
                return ` ${key}="${this.escapeXml(value)}"`;
            }).join('');
            if (ref) return `<${name}${fields}/>`;
            if (name.startsWith('OrderedGroup') &&
                new Set(children.map(child => Number(child?.attributes?.index))).size !== children.length) invalid();
            const content = children.map(child => visit(child, name, depth + 1)).join('');
            return `<${name}${fields}>${content}</${name}>`;
        };
        return visit(order, null, 0);
    }

    /**
     * Export as TEI-XML (TEI P5 minimal schema)
     * Suitable for integration with digital edition projects
     */
    exportTei(state, includeMetadata) {
        const filename = state.document.filename || 'transcription';
        const segments = this.getConsistentSegments(state.transcription);
        const timestamp = new Date().toISOString();

        // Build TEI body lines
        const bodyLines = [];

        if (segments.length > 0) {
            segments.forEach((segment, index) => {
                // The German help recommends [unleserlich], so variants become canonical first
                let text = this.escapeXml(normalizeMarkers(segment.text));

                // Convert coOCR/HTR markers to TEI elements
                // [word]? or [?word] -> <unclear>word</unclear>
                text = text.replace(/\[([^\]]+)\]\?/g, '<unclear>$1</unclear>');
                text = text.replace(/\[\?([^\]]+)\]/g, '<unclear>$1</unclear>');

                // [?] alone marks the adjacent reading as uncertain, which TEI encodes
                // as <unclear>; <gap> stays reserved for text that was not transcribed
                text = text.replace(/\[\?\]/g, '<unclear/>');

                // [illegible] or [...] -> <gap reason="illegible"/>
                text = text.replace(/\[illegible\]/gi, '<gap reason="illegible"/>');
                text = text.replace(/\[\.\.\.\]/g, '<gap reason="illegible"/>');

                // [abbr:expansion] -> <choice><abbr>abbr</abbr><expan>expansion</expan></choice>
                text = text.replace(/\[([^\]:]+):([^\]]+)\]/g,
                    '<choice><abbr>$1</abbr><expan>$2</expan></choice>');

                // Add line break element if not last line
                const lb = index < segments.length - 1 ? '<lb/>' : '';

                bodyLines.push(`        <ab n="${index + 1}">${text}${lb}</ab>`);
            });
        }

        const provider = this.escapeXml(state.transcription.provider || 'unknown');
        const model = this.escapeXml(state.transcription.model);
        const revision = includeMetadata ? `
    <revisionDesc>
      <change when="${timestamp.slice(0, 10)}">
        Exported from coOCR/HTR Workbench. Recorded text source: ${provider}${model ? ` (${model})` : ''}
      </change>
    </revisionDesc>` : '';

        return `<?xml version="1.0" encoding="UTF-8"?>
<?xml-model href="http://www.tei-c.org/release/xml/tei/custom/schema/relaxng/tei_all.rng" type="application/xml" schematypens="http://relaxng.org/ns/structure/1.0"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">
  <teiHeader>
    <fileDesc>
      <titleStmt>
        <title>${this.escapeXml(filename)}</title>
      </titleStmt>
      <publicationStmt>
        <p>Transcription exported from coOCR/HTR Workbench</p>
      </publicationStmt>
      <sourceDesc>
        <p>Source: ${this.escapeXml(filename)}</p>
      </sourceDesc>
    </fileDesc>
    <encodingDesc>
      <appInfo>
        <application ident="coOCR-HTR" version="${APP_VERSION}">
          <label>coOCR/HTR Workbench</label>
        </application>
      </appInfo>
    </encodingDesc>${revision}
  </teiHeader>
  <text>
    <body>
      <div>
${bodyLines.join('\n')}
      </div>
    </body>
  </text>
</TEI>`;
    }

    /**
     * Escape XML special characters
     */
    escapeXml(text) {
        if (!text) return '';
        return String(text)
            .replace(XML_ILLEGAL_CHARS, '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&apos;');
    }

    /**
     * Ensure export uses text that reflects current raw editor content.
     * Keeps structured field exports untouched when `fields` are present.
     * @param {object} transcription
     * @returns {Array}
     */
    getConsistentSegments(transcription = {}) {
        const segments = transcription.segments || [];
        const raw = transcription.raw || '';

        if (!raw.trim()) {
            return segments;
        }

        const rawLines = raw.split('\n');
        const hasStructuredFields = segments.some(seg => seg.fields && Object.keys(seg.fields).length > 0);
        if (hasStructuredFields) {
            return segments;
        }

        if (segments.length === rawLines.length &&
            segments.every((segment, index) => (segment.text || '') === rawLines[index])) {
            return segments;
        }

        return reconcileLines(segments, rawLines).segments;
    }

    /**
     * Convert segments to markdown table
     */
    segmentsToMarkdownTable(segments, columns) {
        if (!segments || segments.length === 0) return '';

        // A correction may remove the first row's fields while later rows retain theirs.
        const headers = columns?.length
            ? columns.map(c => c.label || c.id)
            : [...new Set(segments.flatMap(segment => Object.keys(segment.fields || {})))];
        const numbered = headers.length === 0;
        if (numbered) headers.push('#', 'Text');

        const lines = [];

        // Header row
        lines.push(`| ${headers.map(markdownCell).join(' | ')} |`);
        lines.push(`| ${headers.map(() => '---').join(' | ')} |`);

        // Data rows
        segments.forEach((seg, idx) => {
            let cells;
            if (seg.fields && Object.keys(seg.fields).length > 0) {
                cells = headers.map((header, i) => {
                    const key = columns?.[i]?.id ?? header;
                    const normalized = header.toLowerCase().replace(/\s+/g, '_');
                    return seg.fields[key] ?? seg.fields[normalized] ?? seg.fields[header] ?? '';
                });
            } else if (numbered) {
                cells = [idx + 1, seg.text || ''];
            } else {
                // Corrected text is a single reading. Don't guess its original column breaks.
                cells = headers.map((_, i) => i === 0 ? seg.text : '');
            }
            lines.push(`| ${cells.map(markdownCell).join(' | ')} |`);
        });

        return lines.join('\n');
    }

    /**
     * Generate filename for export
     */
    generateFilename(state, extension) {
        const baseName = fileBaseName(state.document.filename, 'transcription');

        const timestamp = new Date().toISOString().slice(0, 10);

        return `${baseName}_${timestamp}.${extension}`;
    }

    /**
     * Trigger file download
     */
    download(content, filename, mimeType) {
        // Ensure UTF-8 encoding for text formats
        const isText = mimeType.startsWith('text/') || mimeType.includes('xml') || mimeType.includes('json');
        const charset = isText ? '; charset=utf-8' : '';
        // A Blob (the ZIP archive) is passed through untouched: concatenating it
        // with a string would turn it into the text "[object Blob]".
        const part = isText && typeof content === 'string'
            ? withBom(content, mimeType.includes('json') ? 'json' : 'text')
            : content;
        const blob = new Blob([part], { type: mimeType + charset });
        const url = URL.createObjectURL(blob);

        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        link.style.display = 'none';

        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        // Clean up
        setTimeout(() => URL.revokeObjectURL(url), URL_REVOKE_DELAY);
    }

    /**
     * Export and download in one step
     */
    exportAndDownload(format, options = {}) {
        const result = this.export(format, options);
        this.download(result.content, result.filename, result.mimeType);
        return result;
    }

    /**
     * Load external script dynamically
     * @param {string} src - Script URL
     * @returns {Promise}
     */
    _loadScript(src) {
        return new Promise((resolve, reject) => {
            // Check if already loaded
            if (window.JSZip) {
                resolve();
                return;
            }

            const script = document.createElement('script');
            script.src = src;
            script.onload = resolve;
            script.onerror = () => reject(new Error(`Failed to load script: ${src}`));
            document.head.appendChild(script);
        });
    }

    /**
     * Export all pages as ZIP archive
     * @param {string} format - Export format per file (txt, json, md, xml, tei)
     * @param {object} options - Export options
     * @returns {Promise<object>} Result with filename, page count and the error of a failed save
     */
    async exportAllPagesZip(format, options = {}) {
        // Load JSZip dynamically (only when needed)
        await this._loadScript('vendor/jszip/jszip.min.js');

        // Flush current page to pageTranscriptions before export. With full storage
        // the archive is the only way to rescue the text, so it is built regardless.
        let saveError = null;
        try {
            await appState.saveSessionNow();
        } catch (error) {
            saveError = error;
        }

        const state = appState.getState();
        const pages = state.pages || [];

        if (pages.length === 0) {
            throw new Error('No pages to export');
        }

        // Create ZIP
        const zip = new window.JSZip();
        const docName = fileBaseName(state.document.filename, 'transcription');
        const folder = zip.folder(docName);

        const files = [];
        // IIIF labels repeat ("blank"), and a second file of the same name would
        // replace the first. Lower case, because Windows ignores case on unpacking.
        const usedNames = new Set(['manifest']);

        for (let i = 0; i < pages.length; i++) {
            const page = pages[i];
            if (!state.pageTranscriptions?.[page.id]) continue;
            const result = this.serializePage(readPage(state, i), format, options);
            if (!result) continue;
            const { content, extension } = result;
            const baseName = fileBaseName(page.filename, `page_${i + 1}`);
            let name = baseName;
            for (let n = 2; usedNames.has(name.toLowerCase()); n++) name = `${baseName}_${n}`;
            usedNames.add(name.toLowerCase());
            const filename = `${name}.${extension}`;

            folder.file(filename, withBom(content, format));
            files.push({ pageNumber: i + 1, filename });
        }

        if (files.length === 0) {
            throw new Error('No pages with transcriptions to export');
        }

        // Add manifest
        const manifest = {
            exportDate: new Date().toISOString(),
            format: format,
            pageCount: pages.length,
            exportedPages: files.length,
            files,
            tool: 'coOCR/HTR',
            version: APP_VERSION
        };
        folder.file('manifest.json', JSON.stringify(manifest, null, 2));

        // Generate and download
        const blob = await zip.generateAsync({ type: 'blob' });
        const timestamp = new Date().toISOString().slice(0, 10);
        const zipFilename = `${docName}_${timestamp}.zip`;

        this.download(blob, zipFilename, 'application/zip');

        return { filename: zipFilename, pageCount: files.length, saveError };
    }
}

// Export singleton instance
export const exportService = new ExportService();
export { ExportService };
