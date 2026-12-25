import { storage } from './services/storage.js';
import { t } from './services/i18n.js';
import {
  belongsToPage, pageRecord, readPage, reconcileLines, reconcileRegions, segmentsToLines, validationData
} from './pageData.js';
import { documentData, initialState, restoreSessionData, sessionRecord } from './sessionData.js';

export { migrateTranscriptionRules } from './sessionData.js';

function generateId() {
  return crypto.randomUUID();
}

/**
 * Application State
 * Central state management using native EventTarget for event dispatching
 */
class AppState extends EventTarget {
  constructor() {
    super();

    this.data = initialState();

    // A crash skips the pagehide flush, so keep the debounce short.
    this._autoSaveTimer = null;
    this._autoSaveDelay = 1500;
  }

  getState() {
    return this.data;
  }

  get zoom() {
    return this.data.ui.zoom;
  }

  get selectedLine() {
    return this.data.ui.selectedLine;
  }

  /**
   * Check if regions have bounding box coordinates
   * Used for graceful degradation: full highlighting with coordinates,
   * editor-only highlighting without
   * @returns {boolean} True if at least one region has x coordinate
   */
  hasRegionCoordinates() {
    return this.data.regions?.length > 0 &&
           this.data.regions.some(r => r.x !== undefined);
  }

  /**
   * Reset document/transcription state for a fresh project.
   * Preserves UI settings but clears all document data.
   */
  _resetState(next = initialState()) {
    if (this._autoSaveTimer) {
      clearTimeout(this._autoSaveTimer);
      this._autoSaveTimer = null;
    }
    next.ui.zoom = this.data.ui.zoom;
    Object.assign(this.data, next);
  }

  /**
   * Ensure a project exists. Auto-creates one from filename if needed.
   * Called before document upload to guarantee project context for IDB saves.
   * @param {string} filename - Used as project name if auto-creating
   * @returns {Promise<string>} The project ID
   */
  async ensureProject(filename) {
    // If a project is already active, save it and create a new one
    if (this.data.project.id) {
      await this._saveSession();
      this._resetState();
    }
    const project = await this.createProject(filename || 'New Project');
    return project.id;
  }

  /**
   * Set document from uploaded file
   * @param {File} file - The uploaded file
   * @param {string} dataUrl - Base64 data URL
   */
  setDocument(file, dataUrl) {
    const docId = generateId();

    Object.assign(this.data, documentData());
    this.data.document = {
      id: docId,
      filename: file.name,
      mimeType: file.type,
      dataUrl: dataUrl,
      width: 0,
      height: 0,
      pages: 1,
      currentPage: 1
    };

    this.data.image = { url: dataUrl, width: 0, height: 0 };

    this._emit('regionsChanged', { regions: [] });

    // Update metadata
    this.data.meta.createdAt = new Date().toISOString();
    this.data.meta.updatedAt = this.data.meta.createdAt;

    this._emit('documentLoaded', {
      filename: file.name,
      mimeType: file.type
    });
    this._emit('imageChanged', { url: dataUrl });

    // Save image to IndexedDB (fire-and-forget)
    if (this.data.project.id && dataUrl) {
      storage.saveImage(this.data.project.id, docId, dataUrl).catch(err =>
        console.warn('[State] Failed to save image to IDB:', err.message)
      );
    }

    this._scheduleAutoSave();
  }

  /**
   * Set document dimensions (called after image loads)
   */
  setDocumentDimensions(width, height) {
    this.data.document.width = width;
    this.data.document.height = height;
    this.data.image.width = width;
    this.data.image.height = height;
  }

  /**
   * Alias for setDocumentDimensions
   */
  setImageDimensions(width, height) {
    this.setDocumentDimensions(width, height);
  }

  /**
   * Set multiple pages (from folder upload or METS-XML)
   * @param {Array} pages - Array of page objects
   */
  setPages(pages) {
    Object.assign(this.data, documentData());
    this.data.pages = pages.map((page, index) => ({
      id: page.id || generateId(),
      filename: page.filename || `page-${index + 1}`,
      mimeType: page.mimeType || 'image/jpeg',
      dataUrl: page.dataUrl || page.image,
      width: page.width || 0,
      height: page.height || 0,
      pageXml: page.pageXml || null,
      order: page.order || index + 1
    }));

    // Load first page
    if (this.data.pages.length > 0) {
      this._loadPage(0);
    }

    this._emit('pagesLoaded', {
      count: this.data.pages.length,
      pages: this.data.pages.map(p => ({ id: p.id, filename: p.filename }))
    });
    this._scheduleAutoSave();

    // Save all page images to IndexedDB (fire-and-forget)
    if (this.data.project.id) {
      const imagesToSave = this.data.pages
        .filter(p => p.dataUrl)
        .map(p => ({ pageId: p.id, dataUrl: p.dataUrl }));
      if (imagesToSave.length > 0) {
        storage.saveImages(this.data.project.id, imagesToSave).catch(err =>
          console.warn('[State] Failed to save page images to IDB:', err.message)
        );
      }
    }
  }

  /**
   * Navigate to a specific page
   * @param {number} index - 0-based page index
   */
  goToPage(index) {
    if (!Number.isInteger(index) || index < 0 || index >= this.data.pages.length) return;
    if (index === this.data.currentPageIndex) return;

    // Allow components to flush pending state (e.g. debounced textarea edits)
    // before we snapshot the current page. dispatchEvent is synchronous.
    this.dispatchEvent(new CustomEvent('beforePageChange'));

    this._saveCurrentPage();
    this._loadPage(index);
  }

  /**
   * Go to next page
   */
  nextPage() {
    this.goToPage(this.data.currentPageIndex + 1);
  }

  /**
   * Go to previous page
   */
  prevPage() {
    this.goToPage(this.data.currentPageIndex - 1);
  }

  /**
   * Get current page info
   */
  getCurrentPage() {
    return this.data.pages[this.data.currentPageIndex] || null;
  }

  /**
   * Get total page count
   */
  getPageCount() {
    return this.data.pages.length;
  }

  /**
   * Check if multi-page document
   */
  isMultiPage() {
    return this.data.pages.length > 1;
  }

  /**
   * Internal: Load a specific page
   */
  _loadPage(index) {
    const page = this.data.pages[index];
    if (!page) return;

    this.data.currentPageIndex = index;
    Object.assign(this.data, readPage(this.data, index));

    this._emit('pageChanged', {
      index,
      pageId: page.id,
      filename: page.filename,
      total: this.data.pages.length
    });
    this._emit('imageChanged', { url: page.dataUrl });
  }

  /**
   * Store the transcription of a page that is not currently shown
   * (e.g. the PAGE-XML of later pages in a multi-page sample).
   * @param {string} pageId - Page id as set by setPages
   * @param {object} transcription - Page text, source layout and viewer boxes
   */
  setPageTranscription(pageId, transcription) {
    this.data.pageTranscriptions[pageId] = pageRecord(transcription);
    this._scheduleAutoSave();
  }

  _saveCurrentPage() {
    const page = this.getCurrentPage();
    if (!page) return;

    const { transcription, regions, description, validation, batchValidations, currentPageIndex } = this.data;
    if (transcription.segments?.length || transcription.raw?.trim() || transcription.pageRegions?.length) {
      this.data.pageTranscriptions[page.id] = pageRecord(transcription, regions);
    } else {
      delete this.data.pageTranscriptions[page.id];
    }

    // Clearing the description view leaves a saved description available.
    if (description.raw?.trim()) this.data.pageDescriptions[page.id] = { ...description };

    if (validation.status !== 'complete') return;
    const { status: _status, ...results } = validation;
    const entry = { pageId: page.id, pageIndex: currentPageIndex, success: true, validation: results };
    const index = batchValidations.findIndex(v => belongsToPage(v, page.id, currentPageIndex));
    if (index >= 0) batchValidations[index] = entry;
    else batchValidations.push(entry);
  }

  setSelection(lineNum) {
    this.data.ui.selectedLine = lineNum;
    this._emit('selectionChanged', { line: lineNum });
  }

  setZoom(level) {
    this.data.ui.zoom = Math.max(25, Math.min(400, level));
    this._emit('zoomChanged', { zoom: this.data.ui.zoom });
  }

  /**
   * Set transcription data from LLM response
   * @param {object} data - Transcription data
   */
  setTranscription(data) {
    const segments = data.segments || [];
    const columns = data.columns || [];
    // Derive raw from segments if not provided
    const raw = data.raw || segments.map(s => s.text || '').join('\n') || '';

    this.data.transcription = {
      id: generateId(),
      provider: data.provider || '',
      model: data.model || '',
      raw,
      segments,
      pageImage: data.pageImage || null,
      pageRegions: data.pageRegions || [],
      readingOrder: data.readingOrder || [],
      columns,
      lines: segmentsToLines(segments, columns)
    };

    this.data.meta.updatedAt = new Date().toISOString();

    this._emit('transcriptionComplete', {
      provider: data.provider
    });
    this._scheduleAutoSave();
  }

  /**
   * Update raw transcription text (from editor changes)
   * @param {string} text - The updated transcription text
   * @param {object} [options] - Update options
   * @param {boolean} [options.syncSegments=false] - Rebuild segments from raw text
   */
  setTranscriptionRaw(text, options = {}) {
    const { syncSegments = false } = options;
    this.data.transcription.raw = text;

    if (syncSegments) {
      const { transcription, regions } = this.data;
      const previous = transcription.segments || [];
      const { segments, origin } = reconcileLines(previous, (text || '').split('\n'));
      transcription.segments = segments;
      transcription.lines = segmentsToLines(segments, transcription.columns);
      const shifted = reconcileRegions(regions, origin, previous.length);
      if (shifted !== regions) this.setRegions(shifted);
    }

    this.data.meta.updatedAt = new Date().toISOString();
    this._scheduleAutoSave();
  }

  // Only inserted lines may change block. Keep source membership distinct
  // so removing a manual choice restores the automatic boundary rule.
  assignPageRegion(index, regionId) {
    const { segments, pageRegions } = this.data.transcription;
    const segment = segments[index];
    if (!Number.isInteger(index) || !segment || segment.regionId || segment.id ||
        !pageRegions?.length || (regionId !== '' && !pageRegions.some(region => region.id === regionId))) {
      throw new Error('Invalid PAGE line or region');
    }
    if (regionId) segment.assignedRegionId = regionId;
    else delete segment.assignedRegionId;
    this.data.meta.updatedAt = new Date().toISOString();
    this._scheduleAutoSave();
  }

  /**
   * Set batch transcriptions for all pages
   * @param {Array} results - Array of transcription results per page
   */
  setBatchTranscriptions(results) {
    // Store in simple array for easy access
    this.data.batchTranscriptions = results;

    // Also store in per-page lookup
    for (const result of results) {
      if (result.success && result.transcription) {
        this.data.pageTranscriptions[result.pageId] = {
          ...result.transcription,
          id: generateId(),
          timestamp: new Date().toISOString()
        };
      }
    }

    this.data.meta.updatedAt = new Date().toISOString();
    this._emit('batchTranscriptionComplete', {
      total: results.length,
      successful: results.filter(r => r.success).length
    });
    this._scheduleAutoSave();
  }

  /**
   * Set batch validations for all pages
   * @param {Array} results - Array of validation results per page
   */
  setBatchValidations(results) {
    this.data.batchValidations = results;

    this.data.meta.updatedAt = new Date().toISOString();
    this._emit('batchValidationComplete', {
      total: results.length,
      successful: results.filter(r => r.success).length
    });
    this._scheduleAutoSave();
  }

  /**
   * Set description data from LLM response
   * @param {object} data - Description data
   */
  setDescription(data) {
    this.data.description = {
      ...this.data.description,
      id: generateId(),
      provider: 'gemini',
      model: data.model || '',
      customPrompt: data.customPrompt || '',
      raw: data.raw || '',
      timestamp: new Date().toISOString()
    };

    this.data.meta.updatedAt = new Date().toISOString();

    this._emit('descriptionComplete', {
      provider: 'gemini',
      model: data.model
    });
    this._scheduleAutoSave();
  }

  /**
   * Update raw description text (from user edits)
   * @param {string} text - The updated description text
   */
  setDescriptionRaw(text) {
    this.data.description.raw = text;
    this.data.meta.updatedAt = new Date().toISOString();
    this._scheduleAutoSave();
  }

  /**
   * Set batch descriptions for all pages
   * @param {Array} results - Array of description results per page
   */
  setBatchDescriptions(results) {
    // Store in simple array for easy access
    this.data.batchDescriptions = results;

    // Also store in per-page lookup
    for (const result of results) {
      if (result.success && result.description) {
        this.data.pageDescriptions[result.pageId] = {
          ...result.description,
          id: generateId(),
          timestamp: new Date().toISOString()
        };
      }
    }

    this.data.meta.updatedAt = new Date().toISOString();
    this._emit('batchDescriptionComplete', {
      total: results.length,
      successful: results.filter(r => r.success).length
    });
    this._scheduleAutoSave();
  }

  /**
   * Get description for a specific page (or current page if not specified)
   * @param {string} pageId - Optional page ID (defaults to current page)
   * @returns {object|null} Description or null
   */
  getDescription(pageId = null) {
    if (pageId) {
      return this.data.pageDescriptions[pageId] || null;
    }
    return this.data.description;
  }

  /**
   * Start a batch operation
   * @param {string} operation - 'transcription' or 'validation'
   * @param {number} total - Total number of pages
   */
  startBatch(operation, total) {
    this.data.batch = {
      operation,
      status: 'running',
      currentIndex: 0,
      total,
      successCount: 0,
      errorCount: 0,
      abortRequested: false
    };
    this._emit('batchStarted', { operation, total });
  }

  /**
   * Update batch progress
   * @param {number} index - Current page index (0-based)
   * @param {boolean} success - Whether this page succeeded
   */
  updateBatchProgress(index, success) {
    this.data.batch.currentIndex = index;
    if (success) {
      this.data.batch.successCount++;
    } else {
      this.data.batch.errorCount++;
    }
    this._emit('batchProgress', { ...this.data.batch });
  }

  /**
   * Request batch abort (checked in batch loop)
   */
  requestBatchAbort() {
    this.data.batch.abortRequested = true;
    this._emit('batchAbortRequested');
  }

  /**
   * Complete batch operation
   */
  completeBatch() {
    this.data.batch.status = this.data.batch.abortRequested ? 'aborted' : 'complete';
    this._emit('batchComplete', { ...this.data.batch });
  }

  /**
   * Get status of a specific page (for UI indicators)
   * @param {number} pageIndex - Page index (0-based)
   * @returns {object} Status object
   */
  getPageStatus(pageIndex) {
    const page = this.data.pages[pageIndex];
    if (!page) return { hasTranscription: false, hasValidation: false, transcriptionError: false };

    const pageTranscription = this.data.pageTranscriptions[page.id];
    const hasTranscription = !!(pageTranscription?.segments?.length || pageTranscription?.raw);

    const validation = this.data.batchValidations.find(v => belongsToPage(v, page.id, pageIndex));
    const hasValidation = validation?.success ?? false;

    const transcriptionResult = this.data.batchTranscriptions.find(t => belongsToPage(t, page.id, pageIndex));
    const transcriptionError = transcriptionResult?.success === false;

    return { hasTranscription, hasValidation, transcriptionError };
  }

  /**
   * Set document context for transcription
   * The expert provides context to improve LLM transcription quality
   * @param {object} context - Context information
   */
  setDocumentContext(context) {
    this.data.context = {
      documentType: context.documentType || '',
      period: context.period || '',
      language: context.language || '',
      description: context.description || '',
      // Extended structured context fields (PPV1-101)
      scriptType: context.scriptType || '',
      century: context.century || '',
      region: context.region || '',
      languages: Array.isArray(context.languages) ? context.languages : [],
      textType: context.textType || '',
      knownText: context.knownText || '',
      timestamp: new Date().toISOString()
    };
    this.data.meta.updatedAt = new Date().toISOString();
    this._emit('contextChanged', this.data.context);
    this._scheduleAutoSave();
  }

  /**
   * Get current document context
   * @returns {object|null} Context or null if not set
   */
  getDocumentContext() {
    return this.data.context || null;
  }

  /**
   * Clear document context
   */
  clearDocumentContext() {
    this.data.context = null;
    this._emit('contextChanged', null);
    this._scheduleAutoSave();
  }

  /**
   * Set regions directly (from PAGE-XML import or manual definition)
   * @param {Array} regions - Array of region objects
   */
  setRegions(regions) {
    this.data.regions = regions;
    this._emit('regionsChanged', { count: regions.length });
  }

  setValidationStatus(status, message = '') {
    this.data.validation.status = status;
    this._emit('validationStatusChanged', { status, message });
  }

  setValidationResults(results) {
    Object.assign(this.data.validation, validationData({
      ...results,
      timestamp: results.timestamp || new Date().toISOString(),
      customPrompt: results.customPrompt || this.data.validation.customPrompt
    }));
    this.data.meta.updatedAt = new Date().toISOString();
    this._emit('validationComplete', results);
    this._scheduleAutoSave();
  }

  setLoading(isLoading, message = '') {
    this.data.ui.isLoading = isLoading;
    this.data.ui.loadingMessage = message;
    this._emit('loadingChanged', { isLoading, message });
  }

  openDialog(dialogName) {
    this.data.ui.activeDialog = dialogName;
    this._emit('dialogOpened', { dialog: dialogName });
  }

  closeDialog() {
    const dialog = this.data.ui.activeDialog;
    this.data.ui.activeDialog = null;
    this._emit('dialogClosed', { dialog });
  }

  setError(error) {
    this.data.ui.error = error;
    this._emit('errorOccurred', { error });
  }

  clearError() {
    this.data.ui.error = null;
    this._emit('errorCleared');
  }

  /**
   * Request a toast notification
   * Decouples UI notification from components that shouldn't import dialogManager
   * @param {string} message - Toast message
   * @param {string} type - Toast type: 'info' | 'success' | 'warning' | 'error'
   * @param {number} duration - Duration in ms (default 3000)
   */
  showToast(message, type = 'info', duration = 3000) {
    this._emit('toastRequested', { message, type, duration });
  }

  emitThinkingStart(detail) { this._emit('thinkingStart', detail); }
  emitThinkingChunk(detail) { this._emit('thinkingChunk', detail); }
  emitThinkingComplete(detail) { this._emit('thinkingComplete', detail); }
  emitThinkingError(detail) { this._emit('thinkingError', detail); }

  async deleteProject(id) {
    await storage.deleteProject(id);
    if (this.data.project.id !== id) return;
    this._resetState();
    this._emit('projectChanged', this.data.project);
    this._emit('documentLoaded', { filename: '', mimeType: '' });
    this._emit('sessionCleared');
  }

  /**
   * Create a new project and set it as active
   * @param {string} name - Project name
   * @returns {Promise<object>} The created project
   */
  async createProject(name) {
    const id = generateId();
    const now = new Date().toISOString();
    const project = {
      id,
      name,
      filename: '',
      pageCount: 0,
      hasTranscription: false,
      createdAt: now,
      updatedAt: now
    };
    await storage.createProject(project);
    storage.setActiveProjectId(id);
    this.data.project = { id, name };
    this._emit('projectChanged', { id, name });
    return project;
  }

  _scheduleAutoSave() {
    const settings = storage.loadSettings();
    if (!settings.autoSave) return;

    if (this._autoSaveTimer) {
      clearTimeout(this._autoSaveTimer);
    }

    this._autoSaveTimer = setTimeout(() => this._runAutoSave(), this._autoSaveDelay);
  }

  _runAutoSave(unloading = false) {
    this._autoSaveTimer = null;
    return this._saveSession(unloading).catch(err => {
      console.warn('[State] Auto-save failed:', err.message);
      const message = err.name === 'SessionConflictError' ? t('toast.sessionConflict') : err.message;
      this.showToast(t('toast.autoSaveFailed', { message }), 'error', 6000);
    });
  }

  /**
   * Save immediately if an auto-save is pending. Called on pagehide, where the
   * timer would otherwise be dropped together with the unsaved edits.
   */
  flushAutoSave() {
    if (!this._autoSaveTimer) return null;
    clearTimeout(this._autoSaveTimer);
    return this._runAutoSave(true);
  }

  async _saveSession(unloading = false) {
    // Save current page data before session save, also without a project,
    // because the ZIP export reads the pages from memory
    this._saveCurrentPage();

    const projectId = this.data.project.id;
    if (!projectId) return;

    try {
      await storage.saveSession(projectId, sessionRecord(this.data), unloading);
      this._emit('sessionSaved');
    } catch (error) {
      console.error('[State] Save session failed:', error.message);
      throw error; // Re-throw to let callers handle the error
    }
  }

  /**
   * Restore session from IndexedDB for a project
   * @param {string} projectId
   * @returns {Promise<boolean>} true if restored
   */
  async restoreSession(projectId) {
    const project = await storage.getProject(projectId);
    if (!project) return false;

    const session = await storage.loadSession(projectId);

    const images = await storage.loadAllImages(projectId);

    // Do not discard the current editor until every read and conversion succeeds.
    this._resetState(restoreSessionData(project, session, images));
    storage.setActiveProjectId(projectId);

    this._emit('projectChanged', { id: project.id, name: project.name });
    this._emit('sessionRestored', { projectId });
    this._emit('documentLoaded', {
      filename: this.data.document.filename || '',
      mimeType: this.data.document.mimeType || ''
    });
    if (this.data.document.dataUrl) {
      this._emit('imageChanged', { url: this.data.document.dataUrl });
    }
    if (this.data.pages.length > 0) {
      this._emit('pagesLoaded', {
        count: this.data.pages.length,
        pages: this.data.pages.map(p => ({ id: p.id, filename: p.filename }))
      });
    }
    if (this.data.description?.raw) {
      this._emit('descriptionComplete', {
        provider: this.data.description.provider,
        model: this.data.description.model
      });
    }
    if (this.data.validation?.status === 'complete') {
      this._emit('validationComplete', {
        rules: this.data.validation.rules,
        llmJudge: this.data.validation.llmJudge,
        summary: this.data.validation.summary
      });
    }

    return true;
  }

  async saveSessionNow() {
    await this._saveSession();
  }

  _emit(eventName, detail = {}) {
    this.dispatchEvent(new CustomEvent(eventName, { detail }));
  }
}

export const appState = new AppState();
