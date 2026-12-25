import { appState } from '../state.js';
import { t } from './i18n.js';
import { pageXMLParser } from './parsers/page-xml.js';

// Validate before replacing a document or its existing corrections.
export function readPageXML(content) {
    const parsed = pageXMLParser.parse(content);
    if (!parsed.segments.length) throw new Error('No PAGE text lines to import');
    return parsed;
}

// The active page has live viewer boxes. Other pages restore theirs on navigation.
export function applyPageXML(parsed, { provider, model, pageId = null }) {
    const transcription = {
        provider,
        model,
        raw: parsed.segments.map(seg => seg.text).join('\n'),
        segments: parsed.segments,
        pageRegions: parsed.regions,
        pageImage: { filename: parsed.imageFilename, ...parsed.pageDimensions },
        readingOrder: parsed.readingOrder,
        columns: []
    };
    const regions = parsed.segments.map(seg => ({
        line: seg.lineNumber,
        x: seg.bounds.x,
        y: seg.bounds.y,
        w: seg.bounds.width,
        h: seg.bounds.height
    }));

    if (pageId !== null) {
        appState.setPageTranscription(pageId, { ...transcription, regions });
    } else {
        appState.setTranscription(transcription);
        appState.setRegions(regions);
    }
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
        parsed = readPageXML(content);
    } catch (error) {
        console.error('PAGE-XML parsing error:', error);
        appState.showToast(t('toast.pageXmlInvalid', { name: filename }), 'error');
        return false;
    }

    // The PAGE-XML names the image it describes; attaching it to another
    // image would put every line box in the wrong place
    const currentImage = appState.getState().document?.filename || '';
    const describedImage = parsed.imageFilename.split(/[\\/]/).pop();
    if (currentImage && describedImage && currentImage !== describedImage) {
        appState.showToast(
            t('toast.pageXmlImageMismatch', { xmlImage: describedImage, image: currentImage }),
            'warning'
        );
    }

    applyPageXML(parsed, { provider: 'page-xml', model: 'import' });
    appState.data.meta.pageXML = parsed.metadata;
    appState.showToast(t('toast.loadedPageXML', { name: filename }), 'success');
    return true;
}
