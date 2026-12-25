import { t } from '../services/i18n.js';
import { loadIIIFManifest } from '../viewer.js';
import { getById, selectAll } from '../utils/dom.js';
import { iiifLabel } from '../utils/iiifLabel.js';

export class IIIFDialog {
    constructor(manager) {
        this.manager = manager;
    }

    bind(dialog) {
        if (!dialog) return;

        // Example links
        selectAll('[data-iiif-example]', dialog).forEach(btn => {
            btn.addEventListener('click', () => {
                const url = btn.getAttribute('data-iiif-example');
                const input = getById('iiifManifestUrl', HTMLInputElement);
                if (input) {
                    input.value = url;
                    this.resetIIIFPreview();
                }
            });
        });

        // Preview button
        const previewBtn = getById('iiifLoadPreview', HTMLButtonElement);
        if (previewBtn) {
            previewBtn.addEventListener('click', () => this.load(true));
        }

        // Load button - directly loads without requiring preview
        const loadBtn = getById('iiifLoadManifest', HTMLButtonElement);
        if (loadBtn) {
            loadBtn.addEventListener('click', () => this.load());
        }

        // Enter key in input - directly load
        const urlInput = getById('iiifManifestUrl', HTMLInputElement);
        if (urlInput) {
            urlInput.addEventListener('input', () => this.resetIIIFPreview());
            urlInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    this.load();
                }
            });
        }
    }

    async load(preview = false) {
        if (this.loading) return;
        const urlInput = getById('iiifManifestUrl', HTMLInputElement);
        const url = urlInput?.value?.trim();

        if (!url) {
            this.manager.showToast(t('toast.enterManifestUrl'), 'warning');
            return;
        }

        try {
            if (!['http:', 'https:'].includes(new URL(url).protocol)) throw new Error();
        } catch {
            this.manager.showToast(t('toast.invalidUrl'), 'error');
            return;
        }

        this.setIIIFLoadingState(true);
        this.resetIIIFPreview();

        try {
            if (preview) {
                await this.preview(url, urlInput);
                return;
            }
            await loadIIIFManifest(url);
            this.manager.showToast(t('toast.iiifLoaded'), 'success');
            this.manager.closeDialog('iiif');
        } catch (error) {
            if (!preview || urlInput.value.trim() === url) this.showIIIFError(error.message);
        } finally {
            this.setIIIFLoadingState(false);
        }
    }

    async preview(url, urlInput) {
        const response = await fetch(url, {
            signal: AbortSignal.timeout(15000)
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }

        const manifest = await response.json();

        // Detect version
        const context = manifest['@context'];
        const version = Array.isArray(context)
            ? (context.some(c => typeof c === 'string' && c.includes('presentation/3')) ? 3 : 2)
            : (context?.includes('presentation/3') ? 3 : 2);

        // Extract canvases
        const canvases = version === 3
            ? manifest.items
            : manifest.sequences?.[0]?.canvases;

        if (!Array.isArray(canvases) || canvases.length === 0) {
            throw new Error('No canvases found in manifest');
        }

        if (urlInput.value.trim() === url) {
            this.displayIIIFPreview(version, iiifLabel(manifest.label, 'Untitled'), canvases);
        }
    }

    displayIIIFPreview(version, title, canvases) {
        const previewEl = getById('iiifPreview');
        const versionEl = getById('iiifVersion');
        const titleEl = getById('iiifTitle');
        const infoEl = getById('iiifInfo');
        const pagesEl = getById('iiifPages');

        if (previewEl) previewEl.hidden = false;
        if (versionEl) versionEl.textContent = `v${version}`;
        if (titleEl) titleEl.textContent = title;
        if (infoEl) infoEl.textContent = t('dynamic.iiifPageCount', { count: canvases.length });
        if (pagesEl) {
            const labels = canvases.slice(0, 5).map((canvas, i) => iiifLabel(canvas?.label, `Page ${i + 1}`));
            pagesEl.textContent = labels.join(', ') + (canvases.length > 5 ? ', ...' : '');
        }
    }

    /**
     * Set IIIF loading state
     */
    setIIIFLoadingState(loading) {
        this.loading = loading;
        const loadingEl = document.getElementById('iiifLoading');
        const previewBtn = getById('iiifLoadPreview', HTMLButtonElement);
        const loadBtn = getById('iiifLoadManifest', HTMLButtonElement);

        if (loadingEl) loadingEl.hidden = !loading;
        if (previewBtn) previewBtn.disabled = loading;
        if (loadBtn) loadBtn.disabled = loading;
    }

    /**
     * Show IIIF error message
     */
    showIIIFError(message) {
        const errorEl = document.getElementById('iiifError');
        const errorMsg = document.getElementById('iiifErrorMessage');

        if (errorEl) errorEl.hidden = false;
        if (errorMsg) errorMsg.textContent = message;
    }

    /**
     * Reset IIIF preview state
     */
    resetIIIFPreview() {
        const previewEl = document.getElementById('iiifPreview');
        const errorEl = document.getElementById('iiifError');

        if (previewEl) previewEl.hidden = true;
        if (errorEl) errorEl.hidden = true;
    }
}
