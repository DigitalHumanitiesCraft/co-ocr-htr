/**
 * Tests for Storage Service (IndexedDB + localStorage)
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import 'fake-indexeddb/auto';
import { StorageService, DEFAULT_SETTINGS } from '../js/services/storage.js';

describe('StorageService', () => {
  let storage;
  let mockLocalStorage;

  beforeEach(() => {
    // Create fresh localStorage mock
    mockLocalStorage = {
      store: {},
      getItem: vi.fn((key) => mockLocalStorage.store[key] || null),
      setItem: vi.fn((key, value) => { mockLocalStorage.store[key] = value; }),
      removeItem: vi.fn((key) => { delete mockLocalStorage.store[key]; }),
      clear: vi.fn(() => { mockLocalStorage.store = {}; }),
      key: vi.fn((index) => Object.keys(mockLocalStorage.store)[index]),
      get length() { return Object.keys(mockLocalStorage.store).length; }
    };

    // Mock global localStorage
    vi.stubGlobal('localStorage', mockLocalStorage);

    // Create fresh storage instance (new IDB connection each time)
    storage = new StorageService();
  });

  afterEach(async () => {
    // Close and delete IDB between tests for isolation
    if (storage._db) {
      storage._db.close();
      storage._db = null;
      storage._dbPromise = null;
    }
    await new Promise((resolve, reject) => {
      const req = indexedDB.deleteDatabase('coocr-htr');
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  });

  describe('Initialization', () => {
    it('should use coocr: prefix', () => {
      expect(storage.prefix).toBe('coocr:');
    });
  });

  describe('Settings (localStorage)', () => {
    it('persists the description prompt across storage instances', () => {
      expect(storage.loadDescriptionPrompt()).toBe('');
      storage.saveDescriptionPrompt('Describe the ledger.');
      expect(new StorageService().loadDescriptionPrompt()).toBe('Describe the ledger.');
    });

    it('should return default settings when none stored', () => {
      const settings = storage.loadSettings();
      expect(settings).toMatchObject(DEFAULT_SETTINGS);
    });

    it('should save settings with prefix', () => {
      storage.saveSettings({ theme: 'light' });
      expect(mockLocalStorage.setItem).toHaveBeenCalledWith(
        'coocr:settings',
        expect.any(String)
      );
    });

    it('should merge settings with defaults', () => {
      storage.saveSettings({ theme: 'light' });
      const settings = storage.loadSettings();
      expect(settings.theme).toBe('light');
      expect(settings.autoSave).toBe(true);
    });

    it('should merge partial settings with existing', () => {
      storage.saveSettings({ theme: 'light', autoSave: false });
      storage.saveSettings({ theme: 'dark' });
      const settings = storage.loadSettings();
      expect(settings.theme).toBe('dark');
      expect(settings.autoSave).toBe(false);
    });

    it('should reset settings to defaults', () => {
      storage.saveSettings({ theme: 'light', autoSave: false });
      storage.resetSettings();
      const settings = storage.loadSettings();
      expect(settings).toMatchObject(DEFAULT_SETTINGS);
    });

    it('should handle corrupted settings gracefully', () => {
      mockLocalStorage.store['coocr:settings'] = 'invalid json{';
      const settings = storage.loadSettings();
      expect(settings).toMatchObject(DEFAULT_SETTINGS);
    });

    it('should return merged settings from saveSettings', () => {
      const result = storage.saveSettings({ customOption: 'value' });
      expect(result.customOption).toBe('value');
      expect(result.theme).toBe('dark');
    });
  });

  describe('Active Project (localStorage)', () => {
    it('should return null when no active project', () => {
      expect(storage.getActiveProjectId()).toBeNull();
    });

    it('should set and get active project ID', () => {
      storage.setActiveProjectId('proj-123');
      expect(mockLocalStorage.setItem).toHaveBeenCalledWith('coocr:activeProjectId', 'proj-123');
    });

    it('should clear active project ID', () => {
      storage.setActiveProjectId('proj-123');
      storage.clearActiveProjectId();
      expect(mockLocalStorage.removeItem).toHaveBeenCalledWith('coocr:activeProjectId');
    });
  });

  describe('Projects (IndexedDB)', () => {
    const project1 = {
      id: 'p1',
      name: 'Test Project',
      filename: 'test.jpg',
      pageCount: 1,
      hasTranscription: false,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z'
    };

    const project2 = {
      id: 'p2',
      name: 'Second Project',
      filename: 'doc.jpg',
      pageCount: 3,
      hasTranscription: true,
      createdAt: '2026-01-02T00:00:00Z',
      updatedAt: '2026-01-02T00:00:00Z'
    };

    it('should create and retrieve a project', async () => {
      await storage.createProject(project1);
      const loaded = await storage.getProject('p1');
      expect(loaded).toMatchObject(project1);
    });

    it('should list all projects sorted by updatedAt desc', async () => {
      await storage.createProject(project1);
      await storage.createProject(project2);
      const projects = await storage.listProjects();
      expect(projects).toHaveLength(2);
      expect(projects[0].id).toBe('p2'); // newer first
    });

    it('should update project metadata', async () => {
      await storage.createProject(project1);
      const updated = await storage.updateProject('p1', { name: 'Renamed', pageCount: 5 });
      expect(updated.name).toBe('Renamed');
      expect(updated.pageCount).toBe(5);
      expect(updated.updatedAt).not.toBe(project1.updatedAt);
    });

    it('should throw when updating non-existent project', async () => {
      await expect(storage.updateProject('nonexistent', { name: 'X' })).rejects.toThrow();
    });

    it('should rename a project', async () => {
      await storage.createProject(project1);
      const renamed = await storage.renameProject('p1', 'New Name');
      expect(renamed.name).toBe('New Name');
    });

    it('should delete a project and its data', async () => {
      await storage.createProject(project1);
      await storage.saveSession('p1', { document: { filename: 'test.jpg' } });
      await storage.saveImage('p1', 'img1', 'data:image/jpeg;base64,abc');

      await storage.deleteProject('p1');

      const loaded = await storage.getProject('p1');
      expect(loaded).toBeUndefined();

      const session = await storage.loadSession('p1');
      expect(session).toBeUndefined();
    });

    it('should clear active project ID when deleting active project', async () => {
      await storage.createProject(project1);
      storage.setActiveProjectId('p1');
      await storage.deleteProject('p1');
      expect(mockLocalStorage.removeItem).toHaveBeenCalledWith('coocr:activeProjectId');
    });

    it('should return undefined for non-existent project', async () => {
      const loaded = await storage.getProject('nonexistent');
      expect(loaded).toBeUndefined();
    });
  });

  describe('Sessions (IndexedDB)', () => {
    beforeEach(async () => {
      await storage.createProject({ id: 'proj1', name: 'Ledger', pageCount: 0, hasTranscription: false });
    });

    it('updates the project summary when recovering a rolled-back session', async () => {
      close(storage, 'last correction');
      expect(storage.hasPendingSession('proj1')).toBe(true);
      await storage.loadSession('proj1');
      expect(await storage.getProject('proj1')).toMatchObject({
        name: 'Ledger', pageCount: 1, hasTranscription: true
      });
      expect(storage.hasPendingSession('proj1')).toBe(false);
    });

    it('should save and load session data', async () => {
      const sessionData = {
        document: { id: 'doc1', filename: 'test.jpg' },
        transcription: { raw: 'Hello world' }
      };

      await storage.saveSession('proj1', sessionData);
      const loaded = await storage.loadSession('proj1');

      expect(loaded.document.filename).toBe('test.jpg');
      expect(loaded.transcription.raw).toBe('Hello world');
      expect(loaded.savedAt).toBeDefined();
    });

    it('should return undefined for non-existent session', async () => {
      const session = await storage.loadSession('nonexistent');
      expect(session).toBeUndefined();
    });

    it('should clear a session', async () => {
      await storage.saveSession('proj1', { document: { filename: 'test.jpg' } });
      await storage.clearSession('proj1');
      const loaded = await storage.loadSession('proj1');
      expect(loaded).toBeUndefined();
    });

    it('should not throw when clearing non-existent session', async () => {
      await expect(storage.clearSession('nonexistent')).resolves.not.toThrow();
    });

    it('should overwrite existing session on save', async () => {
      await storage.saveSession('proj1', { document: { filename: 'old.jpg' } });
      await storage.saveSession('proj1', { document: { filename: 'new.jpg' } });
      const loaded = await storage.loadSession('proj1');
      expect(loaded.document.filename).toBe('new.jpg');
    });

    it('should restore the copy of a save that the unloading page rolled back', async () => {
      await storage.saveSession('proj1', { transcription: { raw: 'old' } });
      const withStore = storage._withStore;
      storage._withStore = () => new Promise(() => {}); // the page is gone before the commit
      storage.saveSession('proj1', { transcription: { raw: 'old, last words' } }, true);
      storage._withStore = withStore;

      expect((await storage.loadSession('proj1')).transcription.raw).toBe('old, last words');
      // taken over into IndexedDB, so later saves are not shadowed by the copy
      await storage.saveSession('proj1', { transcription: { raw: 'newer' } });
      expect((await storage.loadSession('proj1')).transcription.raw).toBe('newer');
    });

    it('should keep a copy written while an earlier save was still running', async () => {
      const earlier = storage.saveSession('proj1', { transcription: { raw: 'earlier' } });
      const withStore = storage._withStore;
      storage._withStore = () => new Promise(() => {});
      storage.saveSession('proj1', { transcription: { raw: 'later' } }, true);
      storage._withStore = withStore;
      await earlier;

      expect((await storage.loadSession('proj1')).transcription.raw).toBe('later');
    });

    /** The page closes with unsaved text, and its IndexedDB write is rolled back. */
    const close = (tab, raw) => {
      const withStore = tab._withStore;
      tab._withStore = () => new Promise(() => {});
      tab.saveSession('proj1', { transcription: { raw } }, true);
      tab._withStore = withStore;
    };
    const copies = () => Object.keys(mockLocalStorage.store).filter(key => key.includes('unsaved'));

    it('should drop the copy when another tab has saved since', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      await storage.saveSession('proj1', { transcription: { raw: 'old' } });
      vi.advanceTimersByTime(1000);
      const otherTab = new StorageService();
      await otherTab.loadSession('proj1');
      await otherTab.saveSession('proj1', { transcription: { raw: 'other tab' } });
      otherTab._db.close();
      vi.advanceTimersByTime(1000);
      close(storage, 'stale');
      vi.useRealTimers();

      expect((await storage.loadSession('proj1')).transcription.raw).toBe('other tab');
      expect(copies()).toEqual([]);
    });

    it.each([false, true])('rejects a stale save even within the same millisecond (unloading: %s)', async unloading => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const stale = new StorageService();
      const reader = new StorageService();
      try {
        await storage.saveSession('proj1', { transcription: { raw: 'original' } });
        await stale.loadSession('proj1');
        await storage.saveSession('proj1', { transcription: { raw: 'corrected' } });
        await expect(stale.saveSession('proj1', { document: { filename: 'stale.jpg' } }, unloading))
          .rejects.toMatchObject({ name: 'SessionConflictError' });
        expect(copies()).toEqual([]);
        expect((await reader.loadSession('proj1')).transcription.raw).toBe('corrected');
        expect((await reader.getProject('proj1')).hasTranscription).toBe(true);
        await stale.loadSession('proj1');
        await stale.saveSession('proj1', { transcription: { raw: 'next edit' } });
        expect((await reader.loadSession('proj1')).transcription.raw).toBe('next edit');
      } finally {
        vi.useRealTimers();
        stale._db?.close();
        reader._db?.close();
      }
    });

    it('accepts overlapping saves from one tab in order', async () => {
      await Promise.all(['first', 'second', 'last'].map(raw =>
        storage.saveSession('proj1', { transcription: { raw } })));
      expect((await storage.loadSession('proj1')).transcription.raw).toBe('last');
    });

    it.each([false, true])('protects another tab’s pending edit on the same base (unloading: %s)', async unloading => {
      const other = new StorageService();
      try {
        await storage.saveSession('proj1', { transcription: { raw: 'base' } });
        await other.loadSession('proj1');
        close(storage, 'pending');
        await expect(other.saveSession('proj1', { transcription: { raw: 'competing' } }, unloading))
          .rejects.toMatchObject({ name: 'SessionConflictError' });
        expect((await other.loadSession('proj1')).transcription.raw).toBe('pending');
        expect(copies()).toEqual([]);
        await other.saveSession('proj1', { transcription: { raw: 'continued' } });
        expect((await storage.loadSession('proj1')).transcription.raw).toBe('continued');
      } finally {
        other._db?.close();
      }
    });

    it('preserves a newer recovery copy when a stale tab also closes', async () => {
      const stale = new StorageService();
      try {
        await stale.loadSession('proj1');
        await storage.saveSession('proj1', { transcription: { raw: 'stored' } });
        close(storage, 'last edit');
        await expect(stale.saveSession('proj1', { transcription: { raw: 'stale' } }, true))
          .rejects.toMatchObject({ name: 'SessionConflictError' });
        expect((await storage.loadSession('proj1')).transcription.raw).toBe('last edit');
        expect(copies()).toEqual([]);
      } finally {
        stale._db?.close();
      }
    });

    it('refuses late writes after deletion, even on pagehide', async () => {
      const stale = new StorageService();
      try {
        await stale.loadSession('proj1');
        await storage.deleteProject('proj1');
        await expect(stale.saveSession('proj1', { transcription: { raw: 'ghost' } }, true))
          .rejects.toMatchObject({ name: 'SessionConflictError' });
        await expect(stale.saveImage('proj1', 'p1', 'data:image/jpeg;base64,abc')).rejects.toThrow();
        expect(copies()).toEqual([]);
        expect(await storage.getProject('proj1')).toBeUndefined();
        expect(await storage.loadSession('proj1')).toBeUndefined();
        expect(await storage.loadAllImages('proj1')).toEqual({});
      } finally {
        stale._db?.close();
      }
    });

    it.each([['with', { savedAt: '2026-11-01T10:00:00.000Z' }], ['without', {}]])(
      'should restore typing in a session of the published version %s savedAt', async (_, saved) => {
        await storage._withStore('sessions', 'readwrite', (store) =>
          store.put({ projectId: 'proj1', transcription: { raw: 'old' }, ...saved }));
        await storage.loadSession('proj1');
        close(storage, 'typed');

        expect((await storage.loadSession('proj1')).transcription.raw).toBe('typed');
      });

    /** Refuses writes, as with a full disk, and still reads. */
    const refuseWrites = () => {
      const withStore = storage._withStore;
      storage._withStore = (name, mode, callback) =>
        mode === 'readwrite' ? Promise.reject(new Error('full')) : withStore.call(storage, name, mode, callback);
      return () => { storage._withStore = withStore; };
    };

    it('should restore the copy after several refused saves in the same millisecond', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      await storage.saveSession('proj1', { transcription: { raw: 'old' } });
      const allowWrites = refuseWrites();
      for (let i = 0; i < 6; i++) {
        await expect(storage.saveSession('proj1', { transcription: { raw: `typed ${i}` } })).rejects.toThrow('full');
      }
      allowWrites();
      vi.advanceTimersByTime(1000);
      close(storage, 'typed 6');
      vi.useRealTimers();

      expect((await storage.loadSession('proj1')).transcription.raw).toBe('typed 6');
    });

    it('should open the project and keep the copy when taking it over fails', async () => {
      await storage.saveSession('proj1', { transcription: { raw: 'old' } });
      close(storage, 'typed');
      const allowWrites = refuseWrites();

      expect((await storage.loadSession('proj1')).transcription.raw).toBe('typed');
      expect(copies()).toHaveLength(1);

      allowWrites();
      expect((await storage.loadSession('proj1')).transcription.raw).toBe('typed');
      expect(copies()).toEqual([]);
    });

    it('should remove only copies without a project', () => {
      close(storage, 'text of a deleted project');
      storage.removeOrphanedCopies([{ id: 'proj1' }]);
      expect(copies()).toHaveLength(1);
      storage.removeOrphanedCopies([{ id: 'proj' }]);
      expect(copies()).toEqual([]);
    });

    it('should drop the copy together with the session', async () => {
      const withStore = storage._withStore;
      storage._withStore = () => new Promise(() => {});
      storage.saveSession('proj1', { transcription: { raw: 'x' } }, true);
      storage._withStore = withStore;
      await storage.clearSession('proj1');

      expect(await storage.loadSession('proj1')).toBeUndefined();
    });

    it('should reject a write whose transaction aborts after the request succeeded', async () => {
      // Simulates a commit failure such as QuotaExceededError, which surfaces as an abort
      const write = storage._withStore('sessions', 'readwrite', (store) => {
        const request = store.put({ projectId: 'proj1', document: { filename: 'lost.jpg' } });
        request.addEventListener('success', () => store.transaction.abort());
        return request;
      });

      await expect(write).rejects.toThrow();
      expect(await storage.loadSession('proj1')).toBeUndefined();
    });

    it('should resolve a read with the request result after the transaction completes', async () => {
      await storage.saveSession('proj1', { document: { filename: 'kept.jpg' } });
      const loaded = await storage._withStore('sessions', 'readonly', (store) => store.get('proj1'));
      expect(loaded.document.filename).toBe('kept.jpg');
    });
  });

  describe('Images (IndexedDB)', () => {
    beforeEach(async () => {
      await storage.createProject({ id: 'proj1' });
      await storage.createProject({ id: 'proj2' });
    });

    it('should save and load a single image', async () => {
      const dataUrl = 'data:image/jpeg;base64,abc123';
      await storage.saveImage('proj1', 'page1', dataUrl);
      const loaded = await storage.loadImage('proj1', 'page1');
      expect(loaded).toBe(dataUrl);
    });

    it('should return null for non-existent image', async () => {
      const loaded = await storage.loadImage('proj1', 'nonexistent');
      expect(loaded).toBeNull();
    });

    it('should save multiple images in batch', async () => {
      const pages = [
        { pageId: 'p1', dataUrl: 'data:1' },
        { pageId: 'p2', dataUrl: 'data:2' },
        { pageId: 'p3', dataUrl: 'data:3' }
      ];
      await storage.saveImages('proj1', pages);

      const img1 = await storage.loadImage('proj1', 'p1');
      const img2 = await storage.loadImage('proj1', 'p2');
      const img3 = await storage.loadImage('proj1', 'p3');
      expect(img1).toBe('data:1');
      expect(img2).toBe('data:2');
      expect(img3).toBe('data:3');
    });

    it('should load all images for a project', async () => {
      await storage.saveImage('proj1', 'p1', 'data:1');
      await storage.saveImage('proj1', 'p2', 'data:2');
      await storage.saveImage('proj2', 'p3', 'data:3');

      const images = await storage.loadAllImages('proj1');
      expect(Object.keys(images)).toHaveLength(2);
      expect(images['p1']).toBe('data:1');
      expect(images['p2']).toBe('data:2');
    });

    it('should delete all images for a project', async () => {
      await storage.saveImage('proj1', 'p1', 'data:1');
      await storage.saveImage('proj1', 'p2', 'data:2');
      await storage.saveImage('proj2', 'p3', 'data:3');

      await storage.deleteImages('proj1');

      const images = await storage.loadAllImages('proj1');
      expect(Object.keys(images)).toHaveLength(0);

      // Other project images untouched
      const img3 = await storage.loadImage('proj2', 'p3');
      expect(img3).toBe('data:3');
    });

    it('should return empty map for project with no images', async () => {
      const images = await storage.loadAllImages('empty-project');
      expect(images).toEqual({});
    });
  });

  describe('API Keys (IndexedDB)', () => {
    it('should save and load an API key', async () => {
      await storage.saveApiKey('gemini', 'AIza-test-key');
      const key = await storage.loadApiKey('gemini');
      expect(key).toBe('AIza-test-key');
    });

    it('should return null for non-existent API key', async () => {
      const key = await storage.loadApiKey('nonexistent');
      expect(key).toBeNull();
    });

    it('should load all API keys', async () => {
      await storage.saveApiKey('gemini', 'key1');
      await storage.saveApiKey('openai', 'key2');
      const keys = await storage.loadAllApiKeys();
      expect(keys).toEqual({ gemini: 'key1', openai: 'key2' });
    });

    it('should delete a single API key', async () => {
      await storage.saveApiKey('gemini', 'key1');
      await storage.saveApiKey('openai', 'key2');
      await storage.deleteApiKey('gemini');

      const geminiKey = await storage.loadApiKey('gemini');
      const openaiKey = await storage.loadApiKey('openai');
      expect(geminiKey).toBeNull();
      expect(openaiKey).toBe('key2');
    });

    it('should delete all API keys', async () => {
      await storage.saveApiKey('gemini', 'key1');
      await storage.saveApiKey('openai', 'key2');
      await storage.deleteAllApiKeys();
      const keys = await storage.loadAllApiKeys();
      expect(keys).toEqual({});
    });

    it('should overwrite existing API key', async () => {
      await storage.saveApiKey('gemini', 'old-key');
      await storage.saveApiKey('gemini', 'new-key');
      const key = await storage.loadApiKey('gemini');
      expect(key).toBe('new-key');
    });
  });

  describe('Utility Methods', () => {
    it('should clear all coocr: prefixed localStorage data', async () => {
      mockLocalStorage.store['coocr:settings'] = '{}';
      mockLocalStorage.store['other:data'] = '{}';

      await storage.clearAll();

      expect(mockLocalStorage.removeItem).toHaveBeenCalledWith('coocr:settings');
      expect(mockLocalStorage.removeItem).not.toHaveBeenCalledWith('other:data');
    });

    it('should calculate storage info', () => {
      mockLocalStorage.store['coocr:settings'] = '{"theme":"dark"}';

      const info = storage.getStorageInfo();

      expect(info.totalBytes).toBeGreaterThan(0);
      expect(info.totalKB).toBeDefined();
      expect(info.items).toHaveProperty('settings');
    });

    it('should return 0 bytes when no coocr data', () => {
      mockLocalStorage.store['other:key'] = 'value';
      const info = storage.getStorageInfo();
      expect(info.totalBytes).toBe(0);
    });
  });

  describe('Default Settings', () => {
    it('should have expected default values', () => {
      expect(DEFAULT_SETTINGS.theme).toBe('dark');
      expect(DEFAULT_SETTINGS.defaultProvider).toBe('gemini');
      expect(DEFAULT_SETTINGS.autoSave).toBe(true);
      expect(DEFAULT_SETTINGS).not.toHaveProperty('autoValidate');
    });

    it('should drop stored values of removed settings on load', () => {
      localStorage.setItem('coocr:settings', JSON.stringify({ showLineNumbers: false, showHints: false, hint_editor_dismissed: true, autoSave: false }));
      const settings = new StorageService().loadSettings();
      expect(settings).not.toHaveProperty('showLineNumbers');
      expect(settings).not.toHaveProperty('showHints');
      expect(settings).not.toHaveProperty('hint_editor_dismissed');
      expect(settings.autoSave).toBe(false);
    });
  });
});
