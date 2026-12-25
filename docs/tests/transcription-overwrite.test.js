import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../js/services/storage.js', () => ({
  storage: {
    loadSettings: vi.fn(() => ({ autoSave: false })),
    saveSession: vi.fn(async () => {}),
    getProject: vi.fn(async id => ({ id, name: id })),
    loadSession: vi.fn(async id => ({
      document: { id },
      context: id === 'A' ? { language: 'Latin', documentType: 'custom type' } : null
    })),
    loadAllImages: vi.fn(async id => ({ [id]: 'data:image/png;base64,abc' })),
    setActiveProjectId: vi.fn()
  }
}));

vi.mock('../js/components/dialogs.js', () => ({
  dialogManager: {
    showConfirm: vi.fn(),
    showToast: vi.fn(),
    openDialog: vi.fn()
  }
}));

import { getById } from '../js/utils/dom.js';
import { appState } from '../js/state.js';
import { llmService } from '../js/services/llm.js';
import { dialogManager } from '../js/components/dialogs.js';
import { transcriptionManager } from '../js/components/transcription.js';

describe('handleTranscribe with an existing transcription', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(llmService, 'hasApiKey').mockReturnValue(true);
    vi.spyOn(llmService, 'transcribe').mockResolvedValue({ provider: 'gemini', model: 'm', raw: 'new text' });
    vi.spyOn(transcriptionManager, 'getImageBase64').mockResolvedValue('base64');
    document.body.innerHTML = '';
    appState.data.project = { id: null, name: '' };
    appState.setPages([]);
    appState.setTranscription({ provider: 'page-xml', model: 'import', raw: 'corrected line' });
  });

  it('keeps unsent edits only within their project and sends no old context after switching', async () => {
    document.body.innerHTML = `
      <input id="contextLanguage">
      <select id="contextDocType"><option value=""></option><option value="custom"></option></select>
      <input id="contextDocTypeCustom">
    `;
    const language = getById('contextLanguage', HTMLInputElement);
    const custom = getById('contextDocTypeCustom', HTMLInputElement);
    await appState.restoreSession('A');
    transcriptionManager.openTranscribeDialog();
    expect(language.value).toBe('Latin');
    expect(custom.value).toBe('custom type');
    language.value = 'draft';
    transcriptionManager.openTranscribeDialog();
    expect(language.value).toBe('draft');

    await appState.restoreSession('B');
    transcriptionManager.openTranscribeDialog();
    expect(language.value).toBe('');
    expect(custom.value).toBe('');
    await transcriptionManager.handleTranscribe();
    expect(llmService.transcribe).toHaveBeenCalledWith('base64', expect.objectContaining({
      context: '', structuredContext: null
    }));
  });

  it('should keep the existing text when the user declines to replace it', async () => {
    vi.mocked(dialogManager.showConfirm).mockResolvedValue(false);

    await transcriptionManager.handleTranscribe();

    expect(dialogManager.showConfirm).toHaveBeenCalledTimes(1);
    expect(llmService.transcribe).not.toHaveBeenCalled();
    expect(appState.getState().transcription.raw).toBe('corrected line');
  });

  it('asks before starting a batch when only a later page has corrections', async () => {
    document.body.innerHTML = '<input type="radio" name="pageSelection" value="all" checked>';
    appState.setPages([{ id: 'first' }, { id: 'second' }]);
    appState.setPageTranscription('second', { raw: 'corrected second page' });
    vi.mocked(dialogManager.showConfirm).mockResolvedValue(false);

    await transcriptionManager.handleTranscribe();

    expect(dialogManager.showConfirm).toHaveBeenCalledTimes(1);
    expect(llmService.transcribe).not.toHaveBeenCalled();
    expect(appState.getState().pageTranscriptions).toEqual({
      second: expect.objectContaining({ raw: 'corrected second page' })
    });
  });

  it('replaces all pages after a single batch confirmation', async () => {
    document.body.innerHTML = '<input type="radio" name="pageSelection" value="all" checked>';
    appState.setPages([{ id: 'first' }, { id: 'second' }]);
    appState.setTranscription({ raw: 'corrected first page' });
    vi.mocked(dialogManager.showConfirm).mockResolvedValue(true);
    vi.spyOn(transcriptionManager, '_delay').mockResolvedValue(undefined);

    await transcriptionManager.handleTranscribe();

    expect(dialogManager.showConfirm).toHaveBeenCalledTimes(1);
    expect(llmService.transcribe).toHaveBeenCalledTimes(2);
    expect(appState.getState().pageTranscriptions).toMatchObject({
      first: { raw: 'new text' }, second: { raw: 'new text' }
    });
  });

  it('should replace the text after confirmation', async () => {
    vi.mocked(dialogManager.showConfirm).mockResolvedValue(true);

    await transcriptionManager.handleTranscribe();

    expect(appState.getState().transcription.raw).toBe('new text');
  });
});
