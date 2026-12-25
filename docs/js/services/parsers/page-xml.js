/**
 * PAGE-XML Parser
 *
 * Parses PAGE-XML format (Transkribus, etc.) into coOCR/HTR internal format.
 * Supports PAGE 2019-07-15 schema.
 *
 * Reference: https://www.primaresearch.org/schema/PAGE/gts/pagecontent/2019-07-15/
 */

import { appState } from '../../state.js';
import { dialogManager } from '../../components/dialogs.js';
import { t } from '../i18n.js';

// Namespace for PAGE-XML
const PAGE_NS = 'http://schema.primaresearch.org/PAGE/gts/pagecontent/2019-07-15';

/**
 * PAGE-XML Parser
 */
class PageXMLParser {
    constructor() {
        this.namespaceAware = true;
    }

    /**
     * Parse PAGE-XML string
     * @param {string} xmlString - The XML content
     * @returns {object} Parsed data with segments and metadata
     */
    parse(xmlString) {
        const parser = new DOMParser();
        const doc = parser.parseFromString(xmlString, 'text/xml');

        // Check for parsing errors
        const parseError = doc.querySelector('parsererror');
        if (parseError) {
            throw new Error(`XML parsing error: ${parseError.textContent}`);
        }

        const pages = this.findDirectChildren(doc.documentElement, 'Page');
        if (doc.documentElement.localName !== 'PcGts' || pages.length !== 1) {
            throw new Error('Expected a PAGE document with one page');
        }
        const [page] = pages;

        // Extract metadata
        const metadata = this.extractMetadata(doc);

        // Extract page dimensions
        const pageDimensions = {
            width: parseInt(page.getAttribute('imageWidth') || '0', 10),
            height: parseInt(page.getAttribute('imageHeight') || '0', 10)
        };

        // Extract image filename
        const imageFilename = page.getAttribute('imageFilename') || '';

        // Extract text regions, reading order and lines
        const regions = this.extractRegions(page, pageDimensions);
        if (new Set(regions.map(region => region.id)).size !== regions.length) {
            throw new Error('Duplicate PAGE text region ID');
        }
        const readingOrder = this.extractReadingOrder(page);
        const segments = this.extractSegments(page, pageDimensions);

        return {
            metadata,
            pageDimensions,
            imageFilename,
            regions,
            readingOrder,
            segments,
            raw: xmlString
        };
    }

    /**
     * Extract metadata from PAGE-XML
     * @param {Document} doc - Parsed XML document
     * @returns {object} Metadata object
     */
    extractMetadata(doc) {
        const metadata = {
            creator: '',
            created: '',
            lastChange: '',
            comments: ''
        };

        const metadataEl = this.findElement(doc, 'Metadata');
        if (!metadataEl) return metadata;

        const creator = this.findElement(metadataEl, 'Creator');
        if (creator) metadata.creator = creator.textContent || '';

        const created = this.findElement(metadataEl, 'Created');
        if (created) metadata.created = created.textContent || '';

        const lastChange = this.findElement(metadataEl, 'LastChange');
        if (lastChange) metadata.lastChange = lastChange.textContent || '';

        const comments = this.findElement(metadataEl, 'Comments');
        if (comments) metadata.comments = comments.textContent || '';

        return metadata;
    }

    /**
     * Extract text regions from PAGE-XML
     * @param {Element} page - PAGE Page element
     * @param {object} pageDimensions - Page width and height
     * @returns {Array} Array of region objects
     */
    extractRegions(page, pageDimensions) {
        const regions = [];
        const textRegions = this.findElements(page, 'TextRegion');

        textRegions.forEach((region, index) => {
            const id = region.getAttribute('id') || `region_${index}`;
            const coords = Array.from(region.children).find(child => child.localName === 'Coords');
            const points = coords?.getAttribute('points') || '';
            const bounds = this.polygonToBounds(points, pageDimensions);

            regions.push({
                id,
                type: 'TextRegion',
                regionType: region.getAttribute('type') || '',
                custom: region.getAttribute('custom') || '',
                bounds,
                polygon: points
            });
        });

        return regions;
    }

    /**
     * Indices are local to the parent group. Keep that tree as plain data
     * so a session can pass through IndexedDB without storing DOM nodes.
     */
    extractReadingOrder(page) {
        const orders = this.findElements(page, 'ReadingOrder');
        if (!orders.length) return [];
        if (orders.length > 1) return { unsupported: true };
        const read = (element, depth) => {
            if (depth > 64 || element.namespaceURI !== orders[0].namespaceURI ||
                Array.from(element.childNodes).some(child =>
                    (child.nodeType === 3 || child.nodeType === 4) && child.textContent.trim())) {
                return { unsupported: true };
            }
            const attributes = Array.from(element.attributes)
                .filter(attr => attr.namespaceURI !== 'http://www.w3.org/2000/xmlns/')
                .map(attr => [attr.name, attr.value]);
            return {
                name: element.localName,
                attributes: Object.fromEntries(attributes),
                children: Array.from(element.children, child => read(child, depth + 1))
            };
        };
        return read(orders[0], 0);
    }

    /**
     * Extract text segments (lines) from PAGE-XML
     * @param {Element} page - PAGE Page element
     * @param {object} pageDimensions - Page width and height
     * @returns {Array} Array of segment objects
     */
    extractSegments(page, pageDimensions) {
        const segments = [];
        const textLines = this.findElements(page, 'TextLine');

        const textRegions = this.findElements(page, 'TextRegion');
        const regionIds = new Map();
        textRegions.forEach((region, idx) => {
            regionIds.set(region, region.getAttribute('id') || `region_${idx}`);
        });

        textLines.forEach((line, index) => {
            const id = line.getAttribute('id') || `line_${index}`;

            // Track parent TextRegion id for lossless PAGE-XML export
            let regionId = '';
            let parent = line.parentElement;
            while (parent) {
                if (regionIds.has(parent)) {
                    regionId = regionIds.get(parent);
                    break;
                }
                parent = parent.parentElement;
            }

            // Get coordinates
            const coords = this.findDirectChild(line, 'Coords');
            const points = coords?.getAttribute('points') || '';
            const bounds = this.polygonToBounds(points, pageDimensions);

            // Get text content - prioritize direct TextEquiv of TextLine
            const { text, conf } = this.extractLineText(line);

            // Map confidence
            const confidence = this.mapConfidence(conf);

            // Get baseline if available
            const baseline = this.findDirectChild(line, 'Baseline');
            const baselinePoints = baseline?.getAttribute('points') || '';

            segments.push({
                id,
                regionId,
                lineNumber: index + 1,
                text,
                confidence,
                // Source confidence as written in the file, null when absent; the
                // export writes it back unchanged
                conf: conf !== null && conf !== undefined && conf !== '' && Number.isFinite(Number(conf))
                    ? Number(conf)
                    : null,
                bounds,
                polygon: points,
                // No table fields: a TextLine is running text. Guessing columns from
                // "|" or tabs turned diplomatic line separators into table cells and
                // froze the line text against later editor edits.
                baseline: baselinePoints
            });
        });

        return segments;
    }

    /**
     * Extract text from a TextLine element
     * Prioritizes direct TextEquiv child, falls back to concatenating Word elements
     * @param {Element} line - TextLine element
     * @returns {object} { text, conf }
     */
    extractLineText(line) {
        // A recursive lookup can mistake the first glyph for the entire word.
        const unicode = equiv => equiv && this.findDirectChild(equiv, 'Unicode')?.textContent;
        const lineEquiv = this.findDirectChild(line, 'TextEquiv');
        const text = unicode(lineEquiv) || '';
        const words = this.findDirectChildren(line, 'Word');
        if (text.trim() || !words.length) {
            return { text, conf: lineEquiv?.getAttribute('conf') ?? null };
        }
        const wordTexts = words.map(word => {
            const wordText = unicode(this.findDirectChild(word, 'TextEquiv'));
            if (wordText) return wordText;
            return this.findDirectChildren(word, 'Glyph')
                .map(glyph => unicode(this.findDirectChild(glyph, 'TextEquiv'))).join('');
        });
        return { text: wordTexts.filter(Boolean).join(' '), conf: null };
    }

    /**
     * Find direct child element by local name (not recursive)
     * @param {Element} parent - Parent element
     * @param {string} localName - Element local name
     * @returns {Element|null} Found element or null
     */
    findDirectChild(parent, localName) {
        for (const child of parent.children) {
            if (child.localName === localName || child.tagName === localName) {
                return child;
            }
            // Handle namespaced elements
            if (child.tagName.endsWith(':' + localName)) {
                return child;
            }
        }
        return null;
    }

    /**
     * Find all direct children by local name (not recursive)
     * @param {Element} parent - Parent element
     * @param {string} localName - Element local name
     * @returns {Array} Array of found elements
     */
    findDirectChildren(parent, localName) {
        const result = [];
        for (const child of parent.children) {
            if (child.localName === localName || child.tagName === localName) {
                result.push(child);
            } else if (child.tagName.endsWith(':' + localName)) {
                // Handle namespaced elements (only if not already matched above)
                result.push(child);
            }
        }
        return result;
    }

    /**
     * Convert polygon points to bounding box
     * @param {string} points - Points string "x1,y1 x2,y2 ..."
     * @param {object} pageDimensions - Page width and height for normalization
     * @returns {object} Bounding box { x, y, width, height } in percentages
     */
    polygonToBounds(points, pageDimensions) {
        if (!points || !pageDimensions.width || !pageDimensions.height) {
            return { x: 0, y: 0, width: 0, height: 0 };
        }

        const coords = points.split(' ').map(p => {
            const [x, y] = p.split(',').map(Number);
            return { x, y };
        });

        if (coords.length === 0) {
            return { x: 0, y: 0, width: 0, height: 0 };
        }

        // Find bounding box
        const minX = Math.min(...coords.map(c => c.x));
        const maxX = Math.max(...coords.map(c => c.x));
        const minY = Math.min(...coords.map(c => c.y));
        const maxY = Math.max(...coords.map(c => c.y));

        // Convert to percentages (guard against zero dimensions)
        const w = pageDimensions.width || 1;
        const h = pageDimensions.height || 1;
        return {
            x: (minX / w) * 100,
            y: (minY / h) * 100,
            width: ((maxX - minX) / w) * 100,
            height: ((maxY - minY) / h) * 100
        };
    }

    /**
     * Map Transkribus confidence to categorical confidence
     * @param {string|number} conf - Confidence value (0-1 or percentage)
     * @returns {string} Categorical confidence
     */
    mapConfidence(conf) {
        if (conf === null || conf === undefined) return 'likely';

        const numConf = parseFloat(conf);
        if (isNaN(numConf)) return 'likely';

        // Normalize if percentage
        const normalized = numConf > 1 ? numConf / 100 : numConf;

        if (normalized >= 0.9) return 'certain';
        if (normalized >= 0.7) return 'likely';
        return 'uncertain';
    }


    /**
     * Find element handling namespaces
     * @param {Element|Document} parent - Parent element
     * @param {string} localName - Element local name
     * @returns {Element|null} Found element or null
     */
    findElement(parent, localName) {
        // Try with namespace
        let el = parent.getElementsByTagNameNS(PAGE_NS, localName)[0];
        if (el) return el;

        // Try without namespace (for documents without namespace)
        el = parent.getElementsByTagName(localName)[0];
        return el || null;
    }

    /**
     * Find all elements handling namespaces
     * @param {Element|Document} parent - Parent element
     * @param {string} localName - Element local name
     * @returns {Array} Array of found elements
     */
    findElements(parent, localName) {
        // Try with namespace
        let els = parent.getElementsByTagNameNS(PAGE_NS, localName);
        if (els.length > 0) return Array.from(els);

        // Try without namespace
        els = parent.getElementsByTagName(localName);
        return Array.from(els);
    }
}

// Export singleton instance
export const pageXMLParser = new PageXMLParser();

/**
 * Initialize PAGE-XML event listener
 */
function initPageXMLHandler() {
    document.addEventListener('pageXMLLoaded', (event) => {
        importPageXML(event.detail.content, event.detail.filename);
    });
}

/**
 * Import an uploaded PAGE-XML file into the current document. This is the only
 * place that reports the outcome, so a broken file yields one error message
 * and no success message.
 * @param {string} content - XML text
 * @param {string} filename - Uploaded file name, for messages
 * @returns {boolean} true when the file was imported
 */
export function importPageXML(content, filename = '') {
    let parsed;
    try {
        parsed = pageXMLParser.parse(content);
        // An empty layout must never clear the current corrections.
        if (!parsed.segments.length) throw new Error('No PAGE text lines to import');
    } catch (error) {
        console.error('PAGE-XML parsing error:', error);
        dialogManager?.showToast(t('toast.pageXmlInvalid', { name: filename }), 'error');
        return false;
    }

    // The PAGE-XML names the image it describes; attaching it to another
    // image would put every line box in the wrong place
    const currentImage = appState.getState().document?.filename || '';
    const describedImage = parsed.imageFilename.split(/[\\/]/).pop();
    if (currentImage && describedImage && currentImage !== describedImage) {
        dialogManager?.showToast(
            t('toast.pageXmlImageMismatch', { xmlImage: describedImage, image: currentImage }),
            'warning'
        );
    }

    appState.setTranscription({
        provider: 'page-xml',
        model: 'import',
        raw: parsed.segments.map(seg => seg.text).join('\n'),
        segments: parsed.segments,
        pageRegions: parsed.regions,
        readingOrder: parsed.readingOrder,
        columns: []
    });

    if (parsed.segments.length > 0) {
        appState.setRegions(parsed.segments.map(seg => ({
            line: seg.lineNumber,
            x: seg.bounds.x,
            y: seg.bounds.y,
            w: seg.bounds.width,
            h: seg.bounds.height
        })));
    }

    appState.data.meta.pageXML = parsed.metadata;
    dialogManager?.showToast(t('toast.loadedPageXML', { name: filename }), 'success');
    return true;
}

// Auto-initialize
if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initPageXMLHandler);
    } else {
        initPageXMLHandler();
    }
}

export { PageXMLParser };
