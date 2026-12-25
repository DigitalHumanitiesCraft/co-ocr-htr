/**
 * Export Service
 *
 * Handles export of transcription data to various formats:
 * - Plain Text (.txt) - Tab-separated values
 * - JSON (.json) - Full data with metadata
 * - Markdown (.md) - Formatted table with validation notes
 * - PAGE-XML (.xml) - PAGE 2019-07-15 schema
 * - TEI-XML (.tei.xml) - TEI P5 minimal schema
 */

import { appState } from '../state.js';
import { t } from './i18n.js';
import { alignLines } from '../utils/lineAlign.js';
import { URL_REVOKE_DELAY } from '../utils/constants.js';

// Characters XML 1.0 forbids outright. LLM output can contain them, and a single
// one makes the whole PAGE-XML or TEI file unparseable.
// eslint-disable-next-line no-control-regex -- matching control characters is the point
const XML_ILLEGAL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g;

/**
 * Prefix a UTF-8 BOM so editors detect the encoding. JSON gets none, because
 * RFC 8259 forbids it and strict parsers (JSON.parse) reject the file.
 */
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

    /**
     * Export transcription in specified format
     * @param {string} format - Export format (txt, json, md)
     * @param {object} options - Export options
     * @returns {object} Export result with content and filename
     */
    export(format, options = {}) {
        const state = appState.getState();

        // Check for any transcription data: segments, lines, or raw text
        const hasSegments = state.transcription.segments?.length > 0;
        const hasLines = state.transcription.lines?.length > 0;
        const hasRaw = state.transcription.raw?.trim().length > 0;

        if (!hasSegments && !hasLines && !hasRaw) {
            throw new Error('No transcription data to export');
        }

        const {
            includeValidation = true,
            includeMetadata = false
        } = options;

        let content;
        let mimeType;
        let extension;

        switch (format) {
            case 'txt':
                content = this.exportTxt(state);
                mimeType = 'text/plain';
                extension = 'txt';
                break;
            case 'json':
                content = this.exportJson(state, includeValidation, includeMetadata);
                mimeType = 'application/json';
                extension = 'json';
                break;
            case 'md':
                content = this.exportMarkdown(state, includeValidation);
                mimeType = 'text/markdown';
                extension = 'md';
                break;
            case 'xml':
            case 'pagexml':
                content = this.exportPageXml(state);
                mimeType = 'application/xml';
                extension = 'xml';
                break;
            case 'tei':
            case 'tei-xml':
                content = this.exportTei(state);
                mimeType = 'application/xml';
                extension = 'tei.xml';
                break;
            default:
                throw new Error(`Unknown export format: ${format}`);
        }

        const filename = this.generateFilename(state, extension);

        return {
            content,
            mimeType,
            filename,
            format
        };
    }

    /**
     * Export as plain text (tab-separated)
     */
    exportTxt(state) {
        const lines = [];
        const segments = this.getConsistentSegments(state.transcription);

        // Use segments if available, otherwise fall back to lines or raw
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
        } else if (state.transcription.raw?.trim()) {
            // Use raw text directly
            return state.transcription.raw.trim();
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
                segments: this.getConsistentSegments(state.transcription),
                columns: state.transcription.columns || []
            }
        };

        // Include description if present
        if (state.description?.raw) {
            data.description = {
                raw: state.description.raw,
                customPrompt: state.description.customPrompt || '',
                model: state.description.model || '',
                timestamp: state.description.timestamp || null
            };
        }

        if (includeValidation && state.validation) {
            data.validation = {
                status: state.validation.status,
                rules: state.validation.rules || [],
                llmJudge: state.validation.llmJudge,
                summary: state.validation.summary || null,
                timestamp: state.validation.timestamp || null,
                customPrompt: state.validation.customPrompt || '',
                pipeline: state.validation.pipeline || null
            };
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
    exportMarkdown(state, includeValidation) {
        const lines = [];
        const filename = state.document.filename || 'Transcription';

        // Header
        lines.push(`# ${filename}`);
        lines.push('');

        // Provider info
        if (state.transcription.provider) {
            lines.push(`*Transcribed with ${state.transcription.provider} (${state.transcription.model || 'default'})*`);
            lines.push('');
        }

        // Description section (if present)
        if (state.description?.raw) {
            lines.push('## Image Description');
            lines.push('');
            lines.push(`*Generated with ${state.description.model || 'Gemini'}*`);
            lines.push('');
            if (state.description.customPrompt) {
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
        } else if (state.transcription.raw?.trim()) {
            // Use raw text in a code block for readability
            lines.push('## Transcription');
            lines.push('');
            lines.push('```');
            lines.push(state.transcription.raw.trim());
            lines.push('```');
        }

        lines.push('');

        // Validation notes
        if (includeValidation && state.validation?.rules?.length > 0) {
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
            if (state.validation.customPrompt) {
                lines.push('**Expert Prompt:**');
                lines.push(state.validation.customPrompt.split('\n').map(l => `> ${l}`).join('\n'));
                lines.push('');
            }

            const issues = state.validation.rules.filter(r =>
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
            } else {
                lines.push('No issues found.');
            }

            lines.push('');

            // LLM Review
            if (state.validation.llmJudge) {
                lines.push('### LLM Review');
                lines.push('');
                const confidence = {
                    confident: 'High Confidence',
                    certain: 'High Confidence',
                    likely: 'Medium Confidence',
                    uncertain: 'Low Confidence'
                }[state.validation.llmJudge.confidence] || state.validation.llmJudge.confidence;

                lines.push(`**${confidence}**`);
                lines.push('');
                if (state.validation.llmJudge.reasoning) {
                    lines.push(state.validation.llmJudge.reasoning);
                    lines.push('');
                }
            }
        }

        // Footer
        lines.push('---');
        lines.push(`*Exported ${new Date().toLocaleString()}*`);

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
            // PAGE-XML imports carry the source conf (or null). Keep it instead of
            // re-deriving a number from the category, which changed or invented values.
            const confidence = 'conf' in segment ? segment.conf : this.mapConfidenceToNumber(segment.confidence);

            lines.push(`        <TextEquiv${confidence !== null && confidence !== undefined ? ` conf="${confidence}"` : ''}>`);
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
    exportTei(state) {
        const filename = state.document.filename || 'transcription';
        const segments = this.getConsistentSegments(state.transcription);
        const timestamp = new Date().toISOString();

        // Build TEI body lines
        const bodyLines = [];

        if (segments.length > 0) {
            segments.forEach((segment, index) => {
                let text = this.escapeXml(segment.text || '');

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
        } else if (state.transcription.raw?.trim()) {
            // Fallback to raw text, split by lines
            const rawLines = state.transcription.raw.trim().split('\n');
            rawLines.forEach((line, index) => {
                const text = this.escapeXml(line);
                const lb = index < rawLines.length - 1 ? '<lb/>' : '';
                bodyLines.push(`        <ab n="${index + 1}">${text}${lb}</ab>`);
            });
        }

        // Provider/model info for respStmt
        const provider = this.escapeXml(state.transcription.provider || 'unknown');
        const model = this.escapeXml(state.transcription.model);

        return `<?xml version="1.0" encoding="UTF-8"?>
<?xml-model href="http://www.tei-c.org/release/xml/tei/custom/schema/relaxng/tei_all.rng" type="application/xml" schematypens="http://relaxng.org/ns/structure/1.0"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">
  <teiHeader>
    <fileDesc>
      <titleStmt>
        <title>${this.escapeXml(filename)}</title>
      </titleStmt>
      <publicationStmt>
        <p>Transcription generated by coOCR/HTR Workbench</p>
      </publicationStmt>
      <sourceDesc>
        <p>Source: ${this.escapeXml(filename)}</p>
      </sourceDesc>
    </fileDesc>
    <encodingDesc>
      <appInfo>
        <application ident="coOCR-HTR" version="1.0">
          <label>coOCR/HTR Workbench</label>
        </application>
      </appInfo>
    </encodingDesc>
    <revisionDesc>
      <change when="${timestamp.slice(0, 10)}">
        Transcription created via ${provider}${model ? ` (${model})` : ''}
      </change>
    </revisionDesc>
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
     * Map categorical confidence to numeric value
     */
    mapConfidenceToNumber(confidence) {
        const map = {
            certain: 0.95,
            likely: 0.75,
            uncertain: 0.5
        };
        return map[confidence] || null;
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

        // Build segments from raw when no segments exist.
        if (segments.length === 0) {
            return rawLines.map((line, index) => ({
                lineNumber: index + 1,
                text: line
            }));
        }

        // Keep existing metadata, but update line text when out of sync.
        const segmentTexts = segments.map(seg => seg.text || '');
        const inSync = segmentTexts.length === rawLines.length &&
            segmentTexts.every((text, index) => text === rawLines[index]);

        if (inSync) {
            return segments;
        }

        const origin = alignLines(segmentTexts, rawLines);
        return rawLines.map((line, index) => {
            const previous = segments[origin[index]] || {};
            return {
                ...previous,
                lineNumber: index + 1,
                text: line
            };
        });
    }

    /**
     * Convert segments to markdown table
     */
    segmentsToMarkdownTable(segments, columns) {
        if (!segments || segments.length === 0) return '';

        // Determine columns
        let headers;
        if (columns?.length > 0) {
            headers = columns.map(c => c.label || c.id);
        } else {
            // Infer from first segment
            const firstFields = segments[0]?.fields || {};
            headers = Object.keys(firstFields);
            if (headers.length === 0) {
                headers = ['#', 'Text'];
            }
        }

        const lines = [];

        // Header row
        lines.push(`| ${headers.join(' | ')} |`);
        lines.push(`| ${headers.map(() => '---').join(' | ')} |`);

        // Data rows
        segments.forEach((seg, idx) => {
            let cells;
            if (seg.fields && Object.keys(seg.fields).length > 0) {
                cells = headers.map(h => {
                    const key = h.toLowerCase().replace(/\s+/g, '_');
                    return seg.fields[key] || seg.fields[h] || '';
                });
            } else {
                cells = [idx + 1, seg.text || ''];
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
        const pageTranscriptions = state.pageTranscriptions || {};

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
            const transcription = pageTranscriptions[page.id];

            // Skip pages without transcription
            if (!transcription?.raw && !transcription?.segments?.length) {
                continue;
            }

            // Create temporary state for this page's export
            const pageState = {
                document: {
                    filename: page.filename,
                    width: page.width,
                    height: page.height
                },
                transcription: {
                    raw: transcription.raw || '',
                    segments: transcription.segments || [],
                    pageRegions: transcription.pageRegions || [],
                    pageImage: transcription.pageImage,
                    readingOrder: transcription.readingOrder || [],
                    lines: transcription.lines || [],
                    provider: transcription.provider || '',
                    model: transcription.model || ''
                },
                validation: state.batchValidations.find(v => v.pageIndex === i)?.validation || null,
                regions: transcription.regions || [],
                image: { width: page.width, height: page.height }
            };

            // Generate content for this page
            const content = this._exportPageContent(format, pageState, options);
            const extension = this._getExtension(format);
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
            version: '2.1'
        };
        folder.file('manifest.json', JSON.stringify(manifest, null, 2));

        // Generate and download
        const blob = await zip.generateAsync({ type: 'blob' });
        const timestamp = new Date().toISOString().slice(0, 10);
        const zipFilename = `${docName}_${timestamp}.zip`;

        this.download(blob, zipFilename, 'application/zip');

        return { filename: zipFilename, pageCount: files.length, saveError };
    }

    /**
     * Export content for a single page (used by ZIP export)
     * @param {string} format - Export format
     * @param {object} pageState - Page-specific state
     * @param {object} options - Export options
     * @returns {string} Exported content
     */
    _exportPageContent(format, pageState, options) {
        const { includeValidation = true } = options;

        switch (format) {
            case 'txt':
                return this.exportTxt(pageState);
            case 'json':
                return this.exportJson(pageState, includeValidation, false);
            case 'md':
                return this.exportMarkdown(pageState, includeValidation);
            case 'xml':
            case 'pagexml':
                return this.exportPageXml(pageState);
            case 'tei':
            case 'tei-xml':
                return this.exportTei(pageState);
            default:
                return pageState.transcription?.raw || '';
        }
    }

    /**
     * Get file extension for format
     * @param {string} format - Export format
     * @returns {string} File extension
     */
    _getExtension(format) {
        switch (format) {
            case 'txt': return 'txt';
            case 'json': return 'json';
            case 'md': return 'md';
            case 'xml':
            case 'pagexml': return 'xml';
            case 'tei':
            case 'tei-xml': return 'tei.xml';
            default: return 'txt';
        }
    }
}

// Export singleton instance
export const exportService = new ExportService();
export { ExportService };
