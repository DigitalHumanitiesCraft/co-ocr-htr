/**
 * Upload Component
 *
 * Handles file uploads via button click and drag & drop.
 * Supports images (JPG, PNG, WebP), PAGE-XML, and METS-XML files.
 */

import { appState } from '../state.js';
import { dialogManager } from './dialogs.js';
import { t } from '../services/i18n.js';
import { importPageXML } from '../services/parsers/page-xml.js';
import { metsXMLParser } from '../services/parsers/mets-xml.js';
import { getById, select, hide } from '../utils/dom.js';
import { MAX_FILE_SIZE, MAX_FILE_SIZE_MB } from '../utils/constants.js';

// Supported file types
// No TIFF: browsers other than Safari cannot decode it, so it failed after upload
const SUPPORTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const SUPPORTED_XML_TYPES = ['text/xml', 'application/xml'];

/**
 * Upload Manager
 * Handles file upload logic and drag & drop
 */
class UploadManager {
    constructor() {
        this.dropZone = null;
        this.fileInput = null;
        this.isDragging = false;
    }

    /**
     * Initialize upload functionality
     */
    init() {
        // Guard against double-initialization (would accumulate listeners)
        if (this._initialized) return;
        this._initialized = true;

        this.createFileInput();
        this.bindEvents();
        this.setupDropZone();
    }

    /**
     * Create hidden file input element
     */
    createFileInput() {
        // Check if already exists
        const existing = getById('fileInput');
        if (existing instanceof HTMLInputElement) {
            this.fileInput = existing;
            return;
        }

        this.fileInput = document.createElement('input');
        this.fileInput.type = 'file';
        this.fileInput.id = 'fileInput';
        this.fileInput.accept = [...SUPPORTED_IMAGE_TYPES, '.xml'].join(',');
        this.fileInput.hidden = true;
        document.body.appendChild(this.fileInput);
    }

    /**
     * Bind event listeners
     */
    bindEvents() {
        // File input change
        this.fileInput.addEventListener('change', () => {
            const file = this.fileInput.files?.[0];
            if (file) {
                this.handleFile(file);
            }
            // Reset input so same file can be selected again
            this.fileInput.value = '';
        });

        // Upload button click is now handled by main.js (dropdown menu)
        // Only drop zone indicator opens file picker directly

        // Drop zone indicator click - open file picker
        const dropZoneIndicator = select('.drop-zone-indicator');
        if (dropZoneIndicator) {
            dropZoneIndicator.addEventListener('click', (e) => {
                e.preventDefault();
                this.openFilePicker();
            });
        }
    }

    /**
     * Setup drop zone on the document viewer
     */
    setupDropZone() {
        // Use the panel content area as drop zone
        this.dropZone = select('.panel-content');
        this.emptyState = getById('viewerEmptyState');

        if (!(this.dropZone instanceof HTMLElement)) {
            console.warn('Drop zone element not found');
            return;
        }

        // Prevent default drag behaviors on document
        ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
            document.addEventListener(eventName, (e) => {
                e.preventDefault();
                e.stopPropagation();
            }, false);
        });

        // Highlight drop zone when dragging over
        ['dragenter', 'dragover'].forEach(eventName => {
            this.dropZone.addEventListener(eventName, (_e) => {
                if (!this.isDragging) {
                    this.isDragging = true;
                    this.showDropFeedback();
                }
            }, false);
        });

        this.dropZone.addEventListener('dragleave', (e) => {
            const rect = this.dropZone.getBoundingClientRect();
            const { clientX: x, clientY: y } = e;
            if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) {
                this.isDragging = false;
                this.hideDropFeedback();
            }
        });

        this.dropZone.addEventListener('drop', (e) => {
            this.isDragging = false;
            this.hideDropFeedback();
            const file = e.dataTransfer?.files?.[0];
            if (file) {
                this.handleFile(file);
            }
        }, false);
    }

    /**
     * Show drop feedback - highlight empty state or show overlay
     */
    showDropFeedback() {
        // If empty state is visible, add dragging class
        if (this.emptyState && !this.emptyState.classList.contains('hidden')) {
            this.emptyState.classList.add('dragging');
        } else {
            // Show overlay for when document is loaded
            this.showDropOverlay();
        }
    }

    /**
     * Hide drop feedback
     */
    hideDropFeedback() {
        // Remove dragging class from empty state
        if (this.emptyState) {
            this.emptyState.classList.remove('dragging');
        }
        // Hide overlay
        this.hideDropOverlay();
    }

    /**
     * Show drop overlay
     */
    showDropOverlay() {
        // Check if overlay already exists
        let overlay = document.getElementById('dropOverlay');
        if (overlay) {
            overlay.classList.add('visible');
            return;
        }

        // Create overlay
        overlay = document.createElement('div');
        overlay.id = 'dropOverlay';
        overlay.className = 'drop-overlay';
        overlay.innerHTML = `
            <div class="drop-overlay-content">
                <svg class="drop-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                    <polyline points="17 8 12 3 7 8"></polyline>
                    <line x1="12" y1="3" x2="12" y2="15"></line>
                </svg>
                <p>${t('dynamic.dropFileToUpload')}</p>
                <span class="drop-hint">${t('dynamic.dropHint')}</span>
            </div>
        `;

        this.dropZone.appendChild(overlay);
        // Trigger animation
        requestAnimationFrame(() => overlay.classList.add('visible'));
    }

    /**
     * Hide drop overlay
     */
    hideDropOverlay() {
        const overlay = document.getElementById('dropOverlay');
        if (overlay) {
            overlay.classList.remove('visible');
        }
    }

    /**
     * Open file picker dialog
     * @param {string} type - 'image', 'xml', or 'all' (default)
     */
    openFilePicker(type = 'all') {
        if (!this.fileInput) return;

        // Set accept based on type
        if (type === 'image') {
            this.fileInput.accept = SUPPORTED_IMAGE_TYPES.join(',');
        } else if (type === 'xml') {
            this.fileInput.accept = '.xml,application/xml,text/xml';
        } else {
            this.fileInput.accept = [...SUPPORTED_IMAGE_TYPES, '.xml'].join(',');
        }

        this.fileInput.click();
    }

    /**
     * Handle uploaded file
     * @param {File} file - The uploaded file
     */
    async handleFile(file) {
        // Validate file
        const validation = this.validateFile(file);
        if (!validation.valid) {
            dialogManager.showToast(validation.error, 'error');
            return;
        }

        // Show loading state
        appState.setLoading(true, t('dynamic.loadingFile'));

        try {
            if (this.isImageFile(file)) {
                await this.handleImageFile(file);
            } else if (this.isXMLFile(file)) {
                await this.handleXMLFile(file);
            }
        } catch (error) {
            console.error('Error handling file:', error);
            dialogManager.showToast(t('toast.loadFileFailed', { message: error.message }), 'error');
        } finally {
            appState.setLoading(false);
        }
    }

    /**
     * Validate file before processing
     * @param {File} file - The file to validate
     * @returns {object} Validation result
     */
    validateFile(file) {
        // Check file size
        if (file.size > MAX_FILE_SIZE) {
            return { valid: false, error: t('toast.fileTooLargeMax', { size: MAX_FILE_SIZE_MB }) };
        }

        // Check file type
        const isImage = this.isImageFile(file);
        const isXML = this.isXMLFile(file);

        if (!isImage && !isXML) {
            return { valid: false, error: t('toast.unsupportedFileType') };
        }

        return { valid: true };
    }

    /**
     * Check if file is an image
     * @param {File} file - The file to check
     */
    isImageFile(file) {
        return SUPPORTED_IMAGE_TYPES.includes(file.type) ||
            /\.(jpg|jpeg|png|webp)$/i.test(file.name);
    }

    /**
     * Check if file is XML
     * @param {File} file - The file to check
     */
    isXMLFile(file) {
        return SUPPORTED_XML_TYPES.includes(file.type) ||
            /\.xml$/i.test(file.name);
    }

    /**
     * Handle image file upload
     * @param {File} file - The image file
     */
    async handleImageFile(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();

            reader.onload = (e) => {
                const dataUrl = e.target.result;
                if (typeof dataUrl !== 'string') return reject(new Error(t('dynamic.failedReadFile')));

                // Get image dimensions
                const img = new Image();
                img.onload = async () => {
                    try {
                        // Ensure a project exists (auto-creates from filename)
                        await appState.ensureProject(file.name);
                        appState.setDocument(file, dataUrl);
                        appState.setImageDimensions(img.width, img.height);

                        // Hide demo indicator when user uploads their own file
                        this.hideDemoIndicator();

                        dialogManager.showToast(t('toast.loadedFile', { name: file.name }), 'success');
                        resolve();
                    } catch (error) {
                        reject(error);
                    }
                };
                img.onerror = () => {
                    reject(new Error(t('dynamic.failedLoadImage')));
                };
                img.src = dataUrl;
            };

            reader.onerror = () => {
                reject(new Error(t('dynamic.failedReadFile')));
            };

            reader.readAsDataURL(file);
        });
    }

    /**
     * Hide demo indicator (user uploaded their own document)
     */
    hideDemoIndicator() {
        hide('demoIndicator');
    }

    /**
     * Handle XML file upload
     * @param {File} file - The XML file
     */
    async handleXMLFile(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();

            reader.onload = async (e) => {
                const xmlString = e.target.result;
                if (typeof xmlString !== 'string') return reject(new Error(t('dynamic.failedReadXML')));

                try {
                    // Check if it's a METS-XML file
                    if (metsXMLParser.isMetsXML(xmlString)) {
                        await this.handleMETSFile(file, xmlString);
                        resolve();
                        return;
                    }

                    // Check if it's a PAGE-XML file
                    if (xmlString.includes('PcGts') || xmlString.includes('page/2019')) {
                        if (importPageXML(xmlString, file.name)) {
                            this.hideDemoIndicator();
                            // Without a project the editor cannot save standalone XML.
                            if (!appState.data.project.id) {
                                try {
                                    await appState.ensureProject(file.name);
                                } catch (error) {
                                    dialogManager.showToast(t('toast.autoSaveFailed', { message: error.message }), 'error');
                                }
                            }
                        }
                        resolve();
                        return;
                    }

                    // Unknown XML format
                    dialogManager.showToast(t('toast.notValidXML'), 'warning');
                    resolve();
                } catch (error) {
                    reject(error);
                }
            };

            reader.onerror = () => {
                reject(new Error(t('dynamic.failedReadXML')));
            };

            reader.readAsText(file);
        });
    }

    /**
     * Handle METS-XML file upload
     * @param {File} file - The METS-XML file
     * @param {string} xmlString - The XML content
     */
    async handleMETSFile(file, xmlString) {
        try {
            // Parse METS-XML
            const metsData = metsXMLParser.parse(xmlString);

            if (metsData.pages.length === 0) {
                dialogManager.showToast(t('toast.metsNoPages'), 'warning');
                return;
            }

            // Set pages in state for multi-page navigation
            const pages = metsData.pages.map((page, _index) => ({
                id: page.id,
                order: page.order,
                image: page.image,
                thumbnail: page.thumbnail,
                width: page.width,
                height: page.height,
                label: `Page ${page.order}`
            }));

            // Ensure project exists for METS upload
            await appState.ensureProject(metsData.metadata?.title || file.name);

            // Set pages in state
            appState.setPages(pages);

            // Set metadata
            if (metsData.metadata) {
                appState.data.meta.mets = metsData.metadata;
                appState.data.meta.title = metsData.metadata.title || file.name;
            }

            // Hide demo indicator
            this.hideDemoIndicator();

            dialogManager.showToast(
                t('toast.loadedMETS', { name: metsData.metadata.title || file.name, count: pages.length }),
                'success'
            );

        } catch (error) {
            console.error('METS-XML parsing error:', error);
            dialogManager.showToast(t('toast.metsParseFailed', { message: error.message }), 'error');
        }
    }
}

// Add CSS for drop overlay
const dropOverlayStyles = `
.drop-overlay {
    position: absolute;
    inset: 0;
    background: rgba(var(--bg-rgb), 0.9);
    backdrop-filter: blur(8px);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 100;
    opacity: 0;
    visibility: hidden;
    transition: opacity 0.2s, visibility 0.2s;
    border: 2px dashed var(--accent-primary);
    border-radius: var(--radius-md);
    margin: var(--space-2);
}

.drop-overlay.visible {
    opacity: 1;
    visibility: visible;
}

.drop-overlay-content {
    text-align: center;
    color: var(--text-primary);
}

.drop-icon {
    width: 48px;
    height: 48px;
    margin-bottom: var(--space-4);
    color: var(--accent-primary);
}

.drop-overlay-content p {
    font-size: var(--text-lg);
    font-weight: 500;
    margin-bottom: var(--space-2);
}

.drop-hint {
    font-size: var(--text-sm);
    color: var(--text-secondary);
}
`;

// Inject styles
function injectStyles() {
    if (document.getElementById('uploadStyles')) return;

    const styleEl = document.createElement('style');
    styleEl.id = 'uploadStyles';
    styleEl.textContent = dropOverlayStyles;
    document.head.appendChild(styleEl);
}

// Export singleton instance
export const uploadManager = new UploadManager();

// Auto-initialize when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        injectStyles();
        uploadManager.init();
    });
} else {
    injectStyles();
    uploadManager.init();
}
