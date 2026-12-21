/**
 * Samples Service
 *
 * Loads demo samples from the samples/ directory
 * Supports single-page and multi-page documents
 */

import { appState } from '../state.js';
import { pageXMLParser } from './parsers/page-xml.js';
import { loadIIIFManifest } from '../viewer.js';

const SAMPLES_BASE = 'samples/';

/** Timeout for sample fetch operations (15 seconds) */
const FETCH_TIMEOUT_MS = 15_000;

/** Viewer regions (one box per line) from parsed PAGE-XML segments */
function segmentsToRegions(segments) {
    return segments.map(seg => ({
        line: seg.lineNumber,
        x: seg.bounds.x,
        y: seg.bounds.y,
        w: seg.bounds.width,
        h: seg.bounds.height
    }));
}

/**
 * Sample Loader Service
 */
class SamplesService {
    constructor() {
        this.manifest = null;
        this.loaded = false;
    }

    /**
     * Load the samples manifest
     */
    async loadManifest() {
        if (this.manifest) return this.manifest;

        try {
            const response = await fetch(`${SAMPLES_BASE}index.json`, {
                signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
            });
            if (!response.ok) {
                throw new Error(`Failed to load samples manifest: ${response.status}`);
            }
            this.manifest = await response.json();
            this.loaded = true;
            return this.manifest;
        } catch (error) {
            console.error('Failed to load samples manifest:', error);
            return { samples: [] };
        }
    }

    /**
     * Get list of available samples
     */
    async getSamples() {
        const manifest = await this.loadManifest();
        return manifest.samples || [];
    }

    /**
     * Load a specific sample by ID
     */
    async loadSample(sampleId) {
        const manifest = await this.loadManifest();
        const sample = manifest.samples?.find(s => s.id === sampleId);

        if (!sample) {
            throw new Error(`Sample not found: ${sampleId}`);
        }

        // Check if IIIF sample
        if (sample.iiifManifest) {
            return this.loadIIIFSample(sample);
        }

        // Check if multi-page sample
        if (sample.pages && sample.pages.length > 0) {
            return this.loadMultiPageSample(sample);
        }

        // Single-page sample
        return this.loadSinglePageSample(sample);
    }

    /**
     * Load a IIIF sample from external manifest
     */
    async loadIIIFSample(sample) {
        console.log(`[Samples] Loading IIIF sample: ${sample.id} from ${sample.iiifManifest}`);

        // Use the viewer's IIIF loading function directly
        await loadIIIFManifest(sample.iiifManifest);

        return sample;
    }

    /**
     * Load a single-page sample
     */
    async loadSinglePageSample(sample) {
        // Load image
        const imageUrl = `${SAMPLES_BASE}${sample.image}`;
        const imageResponse = await fetch(imageUrl, {
            signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
        });
        if (!imageResponse.ok) {
            throw new Error(`Failed to load sample image: ${imageResponse.status}`);
        }

        const imageBlob = await imageResponse.blob();
        const dataUrl = await this.blobToDataUrl(imageBlob);

        // Create a pseudo-file object
        const file = new File([imageBlob], sample.image.split('/').pop(), {
            type: imageBlob.type
        });

        // Get image dimensions
        const dimensions = await this.getImageDimensions(dataUrl);

        // Ensure project exists (auto-creates from sample name)
        await appState.ensureProject(sample.name || file.name);

        // Set document state
        appState.setDocument(file, dataUrl);
        appState.setImageDimensions(dimensions.width, dimensions.height);

        // Load PAGE-XML if available
        if (sample.pageXml) {
            try {
                const xmlUrl = `${SAMPLES_BASE}${sample.pageXml}`;
                const xmlResponse = await fetch(xmlUrl, {
                    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
                });
                if (xmlResponse.ok) {
                    const xmlContent = await xmlResponse.text();
                    const parsed = pageXMLParser.parse(xmlContent);

                    if (parsed.segments?.length > 0) {
                        appState.setTranscription({
                            segments: parsed.segments,
                            pageRegions: parsed.regions,
                            readingOrder: parsed.readingOrder,
                            columns: parsed.columns || [],
                            provider: 'PAGE-XML Import',
                            model: 'Transkribus'
                        });
                        // Without regions the viewer showed no line boxes for the demo
                        appState.setRegions(segmentsToRegions(parsed.segments));
                    }
                }
            } catch (error) {
                console.warn('Failed to load PAGE-XML:', error);
            }
        }

        return sample;
    }

    /**
     * Load a multi-page sample
     */
    async loadMultiPageSample(sample) {
        console.log(`[Samples] Loading multi-page sample: ${sample.id} (${sample.pages.length} pages)`);

        const pages = [];

        for (let i = 0; i < sample.pages.length; i++) {
            const pageDef = sample.pages[i];
            const imageUrl = `${SAMPLES_BASE}${pageDef.image}`;

            try {
                const imageResponse = await fetch(imageUrl, {
                    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
                });
                if (!imageResponse.ok) {
                    console.warn(`Failed to load page ${i + 1}: ${imageResponse.status}`);
                    continue;
                }

                const imageBlob = await imageResponse.blob();
                const dataUrl = await this.blobToDataUrl(imageBlob);
                const dimensions = await this.getImageDimensions(dataUrl);

                const page = {
                    id: pageDef.id || `page-${i + 1}`,
                    filename: pageDef.image.split('/').pop(),
                    dataUrl: dataUrl,
                    width: dimensions.width,
                    height: dimensions.height,
                    pageXml: pageDef.pageXml || null,
                    order: i + 1
                };

                // Load PAGE-XML for this page if available
                if (pageDef.pageXml) {
                    try {
                        const xmlUrl = `${SAMPLES_BASE}${pageDef.pageXml}`;
                        const xmlResponse = await fetch(xmlUrl, {
                            signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
                        });
                        if (xmlResponse.ok) {
                            page.pageXmlContent = await xmlResponse.text();
                        }
                    } catch (error) {
                        console.warn(`Failed to load PAGE-XML for page ${i + 1}:`, error);
                    }
                }

                pages.push(page);
            } catch (error) {
                console.warn(`Failed to load page ${i + 1}:`, error);
            }
        }

        if (pages.length === 0) {
            throw new Error('No pages could be loaded');
        }

        // Ensure project exists for multi-page sample
        await appState.ensureProject(sample.name || 'Multi-page Sample');

        // Set pages in state
        appState.setPages(pages);

        // Every page carries its own PAGE-XML. The first page becomes the live
        // transcription, the others are stored per page and load on navigation.
        pages.forEach((page, index) => {
            if (!page.pageXmlContent) return;
            try {
                const parsed = pageXMLParser.parse(page.pageXmlContent);
                if (!parsed.segments?.length) return;
                const transcription = {
                    segments: parsed.segments,
                    pageRegions: parsed.regions,
                    readingOrder: parsed.readingOrder,
                    columns: parsed.columns || [],
                    raw: parsed.segments.map(seg => seg.text || '').join('\n'),
                    provider: 'PAGE-XML Import',
                    model: 'Transkribus'
                };
                const regions = segmentsToRegions(parsed.segments);
                if (index === 0) {
                    appState.setTranscription(transcription);
                    appState.setRegions(regions);
                } else {
                    appState.setPageTranscription(page.id, { ...transcription, regions });
                }
            } catch (error) {
                console.warn(`Failed to parse PAGE-XML for page ${index + 1}:`, error);
            }
        });

        return sample;
    }

    /**
     * Convert blob to data URL
     */
    blobToDataUrl(blob) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(blob);
        });
    }

    /**
     * Get image dimensions
     */
    getImageDimensions(dataUrl) {
        return new Promise((resolve) => {
            const img = new Image();
            img.onload = () => {
                resolve({ width: img.width, height: img.height });
            };
            img.onerror = () => {
                console.warn('[Samples] Failed to load image for dimensions, using fallback');
                resolve({ width: 1000, height: 1000 });
            };
            img.src = dataUrl;
        });
    }
}

// Export singleton
export const samplesService = new SamplesService();
