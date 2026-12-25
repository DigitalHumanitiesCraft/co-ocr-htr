/**
 * Storage Service
 * Settings: localStorage (small, synchronous, uncritical)
 * Projects, Sessions, Images, API Keys: IndexedDB (large, async, persistent)
 */

import { IDB_NAME, IDB_VERSION, IDB_STORES, ACTIVE_PROJECT_KEY } from '../utils/constants.js';

const STORAGE_PREFIX = 'coocr:';

// Sessions saved before revision IDs used timestamps. A clock cannot distinguish
// two writes in the same millisecond, including concurrent edits in separate tabs.
const revisionOf = session => session?.revision ?? session?.savedAt ?? null;

class SessionConflictError extends Error {
  constructor() {
    super('Project changed or deleted in another tab. Export your edits before reloading.');
    this.name = 'SessionConflictError';
  }
}

// Default settings
const DEFAULT_SETTINGS = {
  theme: 'dark',
  defaultProvider: 'gemini',
  autoSave: true
};

// Settings removed in November 2026: no code read the first four, and the panel
// hints they governed last were folded into the panels' empty states
const REMOVED_SETTINGS = [
  'showLineNumbers', 'highlightUncertain', 'autoValidate', 'defaultPerspective',
  'showHints', 'hint_viewer_dismissed', 'hint_editor_dismissed', 'hint_validation_dismissed'
];

/**
 * Storage Service class
 */
class StorageService {
  constructor() {
    this.prefix = STORAGE_PREFIX;
    this._db = null;
    this._dbPromise = null;
    // Per project, the last revision this tab read or wrote, then its pending saves.
    this._savedStates = new Map();
    this._knownCopies = new Map();
  }

  // ============================================
  // IndexedDB Initialization
  // ============================================

  /**
   * Open (or create) the IndexedDB database. Caches the connection.
   * @returns {Promise<IDBDatabase>}
   */
  async _initDB() {
    if (this._db) return this._db;
    if (this._dbPromise) return this._dbPromise;

    this._dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(IDB_NAME, IDB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = request.result;
        const oldVersion = event.oldVersion;

        // v1: Initial schema
        if (oldVersion < 1) {
          const projectStore = db.createObjectStore(IDB_STORES.PROJECTS, { keyPath: 'id' });
          projectStore.createIndex('name', 'name', { unique: false });
          projectStore.createIndex('updatedAt', 'updatedAt', { unique: false });

          db.createObjectStore(IDB_STORES.SESSIONS, { keyPath: 'projectId' });

          const imageStore = db.createObjectStore(IDB_STORES.IMAGES, { keyPath: 'id' });
          imageStore.createIndex('projectId', 'projectId', { unique: false });

          db.createObjectStore(IDB_STORES.API_KEYS, { keyPath: 'provider' });
        }

        // v2: Project rules (lazy migration -- existing projects get rules: null on read)
        // No structural changes needed; rules stored as a field on the project record.
      };

      request.onsuccess = () => {
        this._db = request.result;
        resolve(this._db);
      };

      request.onerror = () => {
        console.error('[Storage] IndexedDB open failed:', request.error);
        this._dbPromise = null;
        reject(request.error);
      };
    });

    return this._dbPromise;
  }

  /**
   * Transaction helper -- opens a store and passes it to a callback.
   * @param {string|string[]} storeName - The callback receives the first store.
   * @param {'readonly'|'readwrite'} mode
   * @param {function(IDBObjectStore): IDBRequest|void} callback
   * @returns {Promise<*>}
   */
  async _withStore(storeName, mode, callback) {
    const db = await this._initDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const request = callback(tx.objectStore(Array.isArray(storeName) ? storeName[0] : storeName));

      // A request's success event precedes the commit, and a quota error can still abort
      // the transaction afterwards, so only oncomplete means the data is stored
      tx.oncomplete = () => resolve(request ? request.result : undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
    });
  }

  // ============================================
  // Settings (localStorage -- synchronous)
  // ============================================

  /**
   * Save application settings
   * @param {object} settings - Settings object (partial or full)
   */
  saveSettings(settings) {
    const current = this.loadSettings();
    const merged = { ...current, ...settings };
    localStorage.setItem(`${this.prefix}settings`, JSON.stringify(merged));
    return merged;
  }

  /**
   * Load application settings
   * @returns {object} Settings object with defaults
   */
  loadSettings() {
    try {
      const stored = localStorage.getItem(`${this.prefix}settings`);
      if (!stored) return { ...DEFAULT_SETTINGS };
      const settings = { ...DEFAULT_SETTINGS, ...JSON.parse(stored) };
      // Values of removed settings would otherwise survive every merge in saveSettings
      for (const key of REMOVED_SETTINGS) delete settings[key];
      return settings;
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  /**
   * Reset settings to defaults
   */
  resetSettings() {
    localStorage.removeItem(`${this.prefix}settings`);
    return { ...DEFAULT_SETTINGS };
  }

  // ============================================
  // Description Prompts (localStorage -- synchronous)
  // ============================================

  /**
   * Save custom description prompt
   * @param {string} prompt - Custom prompt text
   */
  saveDescriptionPrompt(prompt) {
    localStorage.setItem(`${this.prefix}descriptionPrompt`, prompt);
  }

  /**
   * Load saved description prompt
   * @returns {string} Saved prompt or empty string
   */
  loadDescriptionPrompt() {
    return localStorage.getItem(`${this.prefix}descriptionPrompt`) || '';
  }

  // ============================================
  // Validation Prompts (localStorage -- synchronous)
  // ============================================

  /**
   * Save custom validation prompt (Expert Prompt)
   * @param {string} prompt - Custom prompt text
   */
  saveValidationPrompt(prompt) {
    localStorage.setItem(`${this.prefix}validationPrompt`, prompt);
  }

  /**
   * Load saved validation prompt (Expert Prompt)
   * @returns {string} Saved prompt or empty string
   */
  loadValidationPrompt() {
    return localStorage.getItem(`${this.prefix}validationPrompt`) || '';
  }

  // ============================================
  // Active Project (localStorage -- synchronous)
  // ============================================

  /**
   * Get the active project ID (synchronous, for startup)
   * @returns {string|null}
   */
  getActiveProjectId() {
    return localStorage.getItem(ACTIVE_PROJECT_KEY) || null;
  }

  /**
   * Set the active project ID
   * @param {string} id
   */
  setActiveProjectId(id) {
    localStorage.setItem(ACTIVE_PROJECT_KEY, id);
  }

  /**
   * Clear the active project ID
   */
  clearActiveProjectId() {
    localStorage.removeItem(ACTIVE_PROJECT_KEY);
  }

  // ============================================
  // Projects (IndexedDB)
  // ============================================

  /**
   * List all projects, sorted by updatedAt descending
   * @returns {Promise<Array>}
   */
  async listProjects() {
    const db = await this._initDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORES.PROJECTS, 'readonly');
      const store = tx.objectStore(IDB_STORES.PROJECTS);
      const request = store.getAll();
      request.onsuccess = () => {
        const projects = request.result || [];
        projects.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
        resolve(projects);
      };
      request.onerror = () => reject(request.error);
    });
  }

  /**
   * Create a new project
   * @param {object} project - { id, name, filename, pageCount, hasTranscription, createdAt, updatedAt }
   * @returns {Promise<object>}
   */
  async createProject(project) {
    await this._withStore(IDB_STORES.PROJECTS, 'readwrite', (store) => store.put(project));
    return project;
  }

  /**
   * Get a project by ID
   * @param {string} id
   * @returns {Promise<object|undefined>}
   */
  async getProject(id) {
    return this._withStore(IDB_STORES.PROJECTS, 'readonly', (store) => store.get(id));
  }

  /**
   * Update project metadata (partial merge)
   * @param {string} id
   * @param {object} updates
   * @returns {Promise<object>}
   */
  async updateProject(id, updates) {
    let updated;
    await this._withStore(IDB_STORES.PROJECTS, 'readwrite', store => {
      const current = store.get(id);
      current.onsuccess = () => {
        if (!current.result) return;
        updated = { ...current.result, ...updates, id, updatedAt: new Date().toISOString() };
        store.put(updated);
      };
    });
    if (!updated) throw new Error(`Project ${id} not found`);
    return updated;
  }

  /**
   * Delete a project and all its associated data (session + images)
   * @param {string} id
   */
  async deleteProject(id) {
    // A concurrent save must either finish before deletion or see the missing project.
    const stores = [IDB_STORES.PROJECTS, IDB_STORES.SESSIONS, IDB_STORES.IMAGES];
    await this._withStore(stores, 'readwrite', projects => {
      projects.delete(id);
      projects.transaction.objectStore(IDB_STORES.SESSIONS).delete(id);
      this._deleteImages(projects.transaction.objectStore(IDB_STORES.IMAGES), id);
    });
    localStorage.removeItem(this._unsavedKey(id));
    this._knownCopies.delete(id);
    this._savedStates.delete(id);

    // Clear active project if it was the deleted one
    if (this.getActiveProjectId() === id) {
      this.clearActiveProjectId();
    }
  }

  /**
   * Rename a project
   * @param {string} id
   * @param {string} newName
   * @returns {Promise<object>}
   */
  async renameProject(id, newName) {
    return this.updateProject(id, { name: newName });
  }

  // ============================================
  // Project Rules (stored on project record)
  // ============================================

  /**
   * Get project rules
   * @param {string} id - Project ID
   * @returns {Promise<object|null>} Rules object or null
   */
  async getProjectRules(id) {
    const project = await this.getProject(id);
    return project?.rules || null;
  }

  /**
   * Update project rules (full replace)
   * @param {string} id - Project ID
   * @param {object} rules - Rules object
   * @returns {Promise<object>} Updated project
   */
  async updateProjectRules(id, rules) {
    return this.updateProject(id, { rules });
  }

  // ============================================
  // Sessions (IndexedDB)
  // ============================================

  /**
   * Save session data for a project
   * @param {string} projectId
   * @param {object} data - Session data (without images)
   * @param {boolean} unloading - The page is going away. Browsers may roll back an
   *   IndexedDB write at that point, so a synchronous copy waits for loadSession().
   */
  async saveSession(projectId, data, unloading = false) {
    const key = this._unsavedKey(projectId);
    const record = { ...data, projectId, revision: crypto.randomUUID(), savedAt: new Date().toISOString() };
    const states = () => this._savedStates.get(projectId) ?? [null];
    const basedOn = states();
    const previous = localStorage.getItem(key);
    // Two tabs may share a base revision. Only replace a recovery copy this
    // tab wrote or explicitly loaded, even if the other tab's commit rolled back.
    if (previous && previous !== this._knownCopies.get(projectId)) throw new SessionConflictError();
    this._savedStates.set(projectId, [...basedOn, record.revision]);
    let copy = previous;
    if (unloading) {
      try {
        const pending = JSON.stringify({ ...record, basedOn });
        localStorage.setItem(key, pending);
        this._knownCopies.set(projectId, pending);
        copy = pending;
      } catch {
        // Larger than the localStorage quota: only the IndexedDB write is left
      }
    }
    let written = false;
    try {
      // Check and write in the same transaction so two tabs cannot both win.
      await this._withStore([IDB_STORES.SESSIONS, IDB_STORES.PROJECTS], 'readwrite', store => {
        const projects = store.transaction.objectStore(IDB_STORES.PROJECTS);
        const project = projects.get(projectId);
        const current = store.get(projectId);
        current.onsuccess = () => {
          if (!project.result || !basedOn.includes(revisionOf(current.result))) return;
          const pending = localStorage.getItem(key);
          if (pending && pending !== this._knownCopies.get(projectId)) return;
          store.put(record);
          projects.put({
            ...project.result,
            filename: record.document?.filename || record.pages?.[0]?.filename || '',
            pageCount: Math.max(1, record.pages?.length || 0),
            hasTranscription: Boolean(record.transcription?.segments?.length ||
              record.transcription?.raw?.trim() || Object.keys(record.pageTranscriptions || {}).length),
            updatedAt: record.savedAt
          });
          written = true;
        };
      });
      if (!written) {
        if (copy !== previous) this._discardCopy(projectId, copy);
        throw new SessionConflictError();
      }
    } catch (error) {
      this._savedStates.set(projectId, states().filter(revision => revision !== record.revision));
      throw error;
    }
    this._savedStates.set(projectId, states().slice(states().indexOf(record.revision)));
    if (copy) this._discardCopy(projectId, copy);
  }

  _discardCopy(projectId, copy) {
    // A copy written while this save was running is newer and stays.
    const key = this._unsavedKey(projectId);
    if (localStorage.getItem(key) === copy) localStorage.removeItem(key);
    if (this._knownCopies.get(projectId) === copy) this._knownCopies.delete(projectId);
  }

  hasPendingSession(projectId) {
    return localStorage.getItem(this._unsavedKey(projectId)) !== null;
  }

  _unsavedKey(projectId) {
    return `${this.prefix}unsaved:${projectId}`;
  }

  /**
   * Load session data for a project
   * @param {string} projectId
   * @returns {Promise<object|undefined>}
   */
  async loadSession(projectId) {
    const stored = await this._withStore(IDB_STORES.SESSIONS, 'readonly', (store) => store.get(projectId));
    const state = revisionOf(stored);
    this._savedStates.set(projectId, [state]);

    const key = this._unsavedKey(projectId);
    const pending = localStorage.getItem(key);
    if (pending) this._knownCopies.set(projectId, pending);
    let copy;
    try {
      copy = JSON.parse(pending);
    } catch (error) {
      console.warn('[Storage] Could not read recovery copy:', error.message);
      return stored;
    }
    if (!copy) return stored;
    const { basedOn, ...unsaved } = copy;
    if (!Array.isArray(basedOn) || !basedOn.includes(state)) {
      // Another tab has saved since, and its session stays
      this._discardCopy(projectId, pending);
      return stored;
    }
    // If this write fails the copy stays, and the next load tries again
    try {
      await this.saveSession(projectId, unsaved);
    } catch (error) {
      // The project changed between reading and recovering the copy.
      if (error instanceof SessionConflictError) {
        this._discardCopy(projectId, pending);
        return this.loadSession(projectId);
      }
    }
    return unsaved;
  }

  /**
   * Remove copies of sessions whose project was deleted while another tab had it open.
   * @param {Array<{id: string}>} projects - All stored projects
   */
  removeOrphanedCopies(projects) {
    const kept = new Set(projects.map(project => this._unsavedKey(project.id)));
    Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i))
      .filter(key => key.startsWith(this._unsavedKey('')) && !kept.has(key))
      .forEach(key => localStorage.removeItem(key));
  }

  /**
   * Clear session data for a project
   * @param {string} projectId
   */
  async clearSession(projectId) {
    await this._withStore(IDB_STORES.SESSIONS, 'readwrite', (store) => store.delete(projectId));
    localStorage.removeItem(this._unsavedKey(projectId));
    this._knownCopies.delete(projectId);
    this._savedStates.delete(projectId);
  }

  // ============================================
  // Images (IndexedDB)
  // ============================================

  /**
   * Save a single page image
   * @param {string} projectId
   * @param {string} pageId
   * @param {string} dataUrl - Base64 data URL
   */
  async saveImage(projectId, pageId, dataUrl) {
    await this.saveImages(projectId, [{ pageId, dataUrl }]);
  }

  /**
   * Save multiple page images in a single transaction
   * @param {string} projectId
   * @param {Array<{pageId: string, dataUrl: string}>} pages
   */
  async saveImages(projectId, pages) {
    const project = await this._withStore([IDB_STORES.IMAGES, IDB_STORES.PROJECTS], 'readwrite', store => {
      const request = store.transaction.objectStore(IDB_STORES.PROJECTS).getKey(projectId);
      request.onsuccess = () => {
        if (request.result === undefined) return;
        for (const page of pages) {
          const id = `${projectId}_${page.pageId}`;
          store.put({ id, projectId, pageId: page.pageId, dataUrl: page.dataUrl });
        }
      };
      return request;
    });
    if (project === undefined) throw new SessionConflictError();
  }

  /**
   * Load a single page image
   * @param {string} projectId
   * @param {string} pageId
   * @returns {Promise<string|null>} dataUrl or null
   */
  async loadImage(projectId, pageId) {
    const id = `${projectId}_${pageId}`;
    const record = await this._withStore(IDB_STORES.IMAGES, 'readonly', (store) => store.get(id));
    return record?.dataUrl || null;
  }

  /**
   * Load all images for a project
   * @param {string} projectId
   * @returns {Promise<Object<string, string>>} Map of pageId -> dataUrl
   */
  async loadAllImages(projectId) {
    const db = await this._initDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORES.IMAGES, 'readonly');
      const store = tx.objectStore(IDB_STORES.IMAGES);
      const index = store.index('projectId');
      const request = index.getAll(projectId);
      request.onsuccess = () => {
        /** @type {Record<string, string>} */
        const map = {};
        for (const record of request.result || []) {
          map[record.pageId] = record.dataUrl;
        }
        resolve(map);
      };
      request.onerror = () => reject(request.error);
    });
  }

  /**
   * Delete all images for a project
   * @param {string} projectId
   */
  async deleteImages(projectId) {
    await this._withStore(IDB_STORES.IMAGES, 'readwrite', store => this._deleteImages(store, projectId));
  }

  _deleteImages(store, projectId) {
    const request = store.index('projectId').getAllKeys(projectId);
    request.onsuccess = () => {
      for (const key of request.result) store.delete(key);
    };
  }

  // ============================================
  // API Keys (IndexedDB -- optional persistence)
  // ============================================

  /**
   * Save an API key (user opted in to persistence)
   * @param {string} provider - 'gemini' | 'openai' | 'anthropic'
   * @param {string} apiKey
   * @param {boolean} isValidationProvider - True if this is for validation provider
   */
  async saveApiKey(provider, apiKey, isValidationProvider = false) {
    const key = isValidationProvider ? `${provider}_validation` : provider;
    await this._withStore(IDB_STORES.API_KEYS, 'readwrite', (store) =>
      store.put({
        provider: key,
        apiKey,
        savedAt: new Date().toISOString(),
        isValidation: isValidationProvider
      })
    );
  }

  /**
   * Load a single API key
   * @param {string} provider
   * @param {boolean} isValidationProvider - True if this is for validation provider
   * @returns {Promise<string|null>}
   */
  async loadApiKey(provider, isValidationProvider = false) {
    const key = isValidationProvider ? `${provider}_validation` : provider;
    const record = await this._withStore(IDB_STORES.API_KEYS, 'readonly', (store) => store.get(key));
    return record?.apiKey || null;
  }

  /**
   * Load all saved API keys
   * @returns {Promise<Object<string, string>>} Map of provider -> apiKey
   */
  async loadAllApiKeys() {
    const db = await this._initDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORES.API_KEYS, 'readonly');
      const store = tx.objectStore(IDB_STORES.API_KEYS);
      const request = store.getAll();
      request.onsuccess = () => {
        /** @type {Record<string, string>} */
        const map = {};
        for (const record of request.result || []) {
          map[record.provider] = record.apiKey;
        }
        resolve(map);
      };
      request.onerror = () => reject(request.error);
    });
  }

  /**
   * Delete a single API key
   * @param {string} provider
   */
  /**
   * Delete an API key
   * @param {string} provider - Provider name
   * @param {boolean} isValidationProvider - True if this is for validation provider
   */
  async deleteApiKey(provider, isValidationProvider = false) {
    const key = isValidationProvider ? `${provider}_validation` : provider;
    await this._withStore(IDB_STORES.API_KEYS, 'readwrite', (store) => store.delete(key));
  }

  /**
   * Delete all saved API keys
   */
  async deleteAllApiKeys() {
    await this._withStore(IDB_STORES.API_KEYS, 'readwrite', (store) => store.clear());
  }

  // ============================================
  // Storage Quota Management
  // ============================================

  /**
   * Get storage quota information using StorageManager API
   * @returns {Promise<object>} { usage, quota, percentUsed, available, supported, usageMB, quotaMB, availableMB }
   */
  async getQuotaInfo() {
    if (!navigator.storage || !navigator.storage.estimate) {
      return {
        usage: 0,
        quota: 0,
        percentUsed: 0,
        available: 0,
        supported: false
      };
    }

    try {
      const estimate = await navigator.storage.estimate();
      const usage = estimate.usage || 0;
      const quota = estimate.quota || 0;
      const percentUsed = quota > 0 ? Math.round((usage / quota) * 100) : 0;

      return {
        usage,
        quota,
        percentUsed,
        available: quota - usage,
        supported: true,
        usageMB: (usage / 1024 / 1024).toFixed(2),
        quotaMB: (quota / 1024 / 1024).toFixed(2),
        availableMB: ((quota - usage) / 1024 / 1024).toFixed(2)
      };
    } catch (error) {
      console.warn('[Storage] Quota estimate failed:', error);
      return {
        usage: 0,
        quota: 0,
        percentUsed: 0,
        available: 0,
        supported: false
      };
    }
  }

  /**
   * Check if there's enough quota available before a save operation
   * @param {number} estimatedSize - Estimated size in bytes
   * @returns {Promise<boolean>} True if enough space available
   */
  async checkQuotaBeforeSave(estimatedSize) {
    const quota = await this.getQuotaInfo();
    if (!quota.supported) return true; // Can't check, allow operation

    const safetyMargin = 10 * 1024 * 1024; // 10MB safety margin
    return quota.available > (estimatedSize + safetyMargin);
  }

  // ============================================
  // Utility
  // ============================================

  /**
   * Clear all stored data (localStorage settings + IndexedDB)
   */
  async clearAll() {
    // Clear localStorage settings
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key.startsWith(this.prefix)) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach(key => localStorage.removeItem(key));
    this.clearActiveProjectId();

    // Delete entire IndexedDB database
    this._db = null;
    this._dbPromise = null;
    await new Promise((resolve, reject) => {
      const request = indexedDB.deleteDatabase(IDB_NAME);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  /**
   * Get storage usage info (localStorage only -- IDB quota is browser-managed)
   * @returns {object} Storage statistics
   */
  getStorageInfo() {
    let totalSize = 0;
    const items = {};

    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key.startsWith(this.prefix)) {
        const value = localStorage.getItem(key);
        const size = new Blob([value]).size;
        items[key.replace(this.prefix, '')] = size;
        totalSize += size;
      }
    }

    return {
      totalBytes: totalSize,
      totalKB: (totalSize / 1024).toFixed(2),
      items
    };
  }
}

// Export singleton instance
export const storage = new StorageService();
export { StorageService, DEFAULT_SETTINGS };
