import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';

vi.mock('../js/services/storage.js', () => ({
  storage: {
    loadSettings: vi.fn(() => ({})),
    saveSettings: vi.fn(),
    saveApiKey: vi.fn().mockResolvedValue(undefined),
    deleteApiKey: vi.fn().mockResolvedValue(undefined),
    deleteAllApiKeys: vi.fn().mockResolvedValue(undefined),
    loadAllApiKeys: vi.fn().mockResolvedValue({}),
    loadValidationProviderConfig: vi.fn().mockResolvedValue(null),
    loadApiKey: vi.fn().mockResolvedValue(null)
  }
}));

vi.mock('../js/services/llm.js', () => ({
  llmService: {
    providers: {
      gemini: { apiKey: null },
      openai: { apiKey: null },
      anthropic: { apiKey: null },
      mistral: { apiKey: null },
      ollama: { apiKey: null }
    },
    activeProvider: 'gemini',
    setProvider: vi.fn(),
    setModel: vi.fn(),
    setEndpoint: vi.fn(),
    setApiKey: vi.fn(),
    clearApiKeys: vi.fn(),
    getValidationApiKey: vi.fn(() => null),
    setValidationProvider: vi.fn(),
    setValidationApiKey: vi.fn(),
    clearValidationProvider: vi.fn(),
    getValidationProvider: vi.fn(() => null),
    isOcrOnlyModel: vi.fn(() => true),
    getCurrentModel: vi.fn(() => 'mistral-ocr-latest'),
    hasValidationProviderConfigured: vi.fn(() => false)
  }
}));

vi.mock('../js/state.js', () => ({
  appState: {
    closeDialog: vi.fn(),
    openDialog: vi.fn(),
    isMultiPage: vi.fn(() => false),
    getPageCount: vi.fn(() => 1),
    data: { pageTranscriptions: {}, project: {} }
  }
}));

vi.mock('../js/viewer.js', () => ({
  loadIIIFManifest: vi.fn()
}));

import { storage } from '../js/services/storage.js';
import { llmService } from '../js/services/llm.js';

let dialogManager;

function setupDom() {
  document.body.innerHTML = `
    <dialog id="apiKeyDialog">
    <select id="llmModel">
      <optgroup label="Ollama"><option value="ollama:deepseek-ocr">DeepSeek OCR</option></optgroup>
      <option value="gemini-3-flash-preview">Gemini</option>
      <option value="gpt-5.2">OpenAI</option>
      <option value="mistral-ocr-latest" selected>Mistral OCR</option>
    </select>
    <input id="llmModelCustom" type="text" />
    <input id="llmApiKey" type="password" value="" />
    <input id="ollamaEndpoint" type="text" value="http://localhost:11434" />
    <input id="apiKeyPersist" type="checkbox" />
    <input id="securityAcknowledge" type="checkbox" />
    <button id="saveApiKeys"></button>

    <div id="validationProviderSection"></div>
    <select id="validationModel">
      <option value="">Rules</option>
      <option value="ollama:llama3.2" data-provider="ollama">Local</option>
      <option value="gpt-5.2" data-provider="openai">OpenAI</option>
      <option value="gemini-3-flash-preview" data-provider="gemini" selected>Gemini</option>
    </select>
    <input id="validationApiKey" type="password" value="" />
    <input id="validationApiKeyPersist" type="checkbox" />
    </dialog>
    <dialog id="settingsDialog"><button id="btnDeleteApiKeys"></button></dialog>
  `;
}

describe('Dialog validation key persistence regressions', () => {
  beforeAll(async () => {
    // Provide required dialogs before module auto-init runs.
    document.body.innerHTML = `
      <dialog id="apiKeyDialog"></dialog>
      <dialog id="exportDialog"></dialog>
      <div id="toastContainer"></div>
    `;

    const dialogsModule = await import('../js/components/dialogs.js');
    dialogManager = dialogsModule.dialogManager;
  });

  beforeEach(() => {
    vi.clearAllMocks();
    setupDom();
    dialogManager.dialogs.apiKey = document.getElementById('apiKeyDialog');
    dialogManager.dialogs.settings = document.getElementById('settingsDialog');
    llmService.providers.gemini.apiKey = null;
    dialogManager.persistedKeys.clear();

    // Avoid unrelated DOM side effects in this focused unit test.
    dialogManager.showToast = vi.fn();
    dialogManager.closeDialog = vi.fn();
    dialogManager.updateModelIndicatorWithValidation = vi.fn();
  });

  function field(id) {
    const element = document.getElementById(id);
    if (element instanceof HTMLInputElement || element instanceof HTMLSelectElement ||
        element instanceof HTMLButtonElement) return element;
    throw new Error('Missing form control ' + id);
  }

  function change(id, value) {
    const input = field(id);
    input.value = value;
    input.dispatchEvent(new Event('change'));
  }

  it('never sends a key to another provider when switching transcription or validation', async () => {
    llmService.providers.gemini.apiKey = 'stored-key';
    dialogManager.bindApiKeyDialogEvents();
    change('llmModel', 'gemini-3-flash-preview');
    expect(field('llmApiKey').value).toBe('stored-key');
    change('llmModel', 'gpt-5.2');
    expect(field('llmApiKey').value).toBe('');
    change('llmModel', 'ollama:deepseek-ocr');
    expect(field('validationModel').value).toBe('');
    expect(field('saveApiKeys').disabled).toBe(false);
    change('validationModel', 'gemini-3-flash-preview');
    expect(field('saveApiKeys').disabled).toBe(true);
    document.getElementById('securityAcknowledge').click();
    expect(field('saveApiKeys').disabled).toBe(false);
    expect(field('validationApiKey').value).toBe('stored-key');
    change('validationModel', 'gpt-5.2');
    expect(field('validationApiKey').value).toBe('');
    await dialogManager.saveApiKeysWithValidation();
    expect(llmService.setValidationApiKey).not.toHaveBeenCalled();
    expect(storage.saveSettings).toHaveBeenCalledWith(expect.objectContaining({
      validationExplicit: true, validationProvider: 'openai', validationModel: 'gpt-5.2'
    }));
  });

  it('keeps the active local model and provider choices on server refresh', () => {
    const models = field('llmModel');
    if (!(models instanceof HTMLSelectElement)) throw new Error('Expected model selector');
    models.value = 'ollama:deepseek-ocr';
    dialogManager.populateOllamaModels([]);
    dialogManager.populateOllamaModels(['deepseek-ocr', 'llava']);
    expect(models.value).toBe('ollama:deepseek-ocr');
    expect(Array.from(models.options, opt => opt.value)).toEqual([
      'ollama:deepseek-ocr', 'ollama:llava', 'gemini-3-flash-preview', 'gpt-5.2', 'mistral-ocr-latest'
    ]);
  });

  it('requires a new choice after legacy auto-selection and persists clearing it', async () => {
    const settings = { activeModel: 'ollama:deepseek-ocr', validationProvider: 'gemini',
      validationModel: 'gemini-3-flash-preview' };
    vi.mocked(storage.loadSettings).mockReturnValueOnce(settings);
    await dialogManager.loadSavedApiKeys();
    expect(llmService.setValidationProvider).not.toHaveBeenCalled();
    expect(field('validationModel').value).toBe('');
    dialogManager.restoreValidationSelection({ ...settings, validationExplicit: true });
    expect(llmService.setValidationProvider).toHaveBeenCalledWith('gemini', settings.validationModel);
    change('validationModel', '');
    vi.mocked(storage.loadSettings).mockReturnValueOnce(settings);
    await dialogManager.saveApiKeysWithValidation();
    expect(storage.saveSettings).toHaveBeenCalledWith(expect.objectContaining({
      validationExplicit: false, validationProvider: null, validationModel: null
    }));
  });

  it('restores legacy local validation and keeps stored keys in their own slots', async () => {
    vi.mocked(storage.loadSettings).mockReturnValueOnce({ activeModel: 'ollama:deepseek-ocr',
      validationProvider: 'ollama', validationModel: 'llama3.2' });
    vi.mocked(storage.loadAllApiKeys).mockResolvedValueOnce({ gemini: 'main', gemini_validation: 'separate' });
    await dialogManager.loadSavedApiKeys();
    expect(llmService.setValidationProvider).toHaveBeenCalledWith('ollama', 'llama3.2');
    expect(llmService.setApiKey).toHaveBeenCalledTimes(1);
    expect(llmService.setApiKey).toHaveBeenCalledWith('gemini', 'main');
    expect(llmService.setValidationApiKey).toHaveBeenCalledWith('gemini', 'separate');
  });

  it('clears both fields and loaded credentials after deletion', async () => {
    dialogManager.bindSettingsDialogEvents();
    dialogManager.showConfirm = vi.fn().mockResolvedValue(true);
    field('llmApiKey').value = 'key';
    field('validationApiKey').value = 'validation-key';
    document.getElementById('btnDeleteApiKeys').click();
    await vi.waitFor(() => expect(llmService.clearApiKeys).toHaveBeenCalled());
    expect(storage.deleteAllApiKeys).toHaveBeenCalled();
    expect(field('llmApiKey').value).toBe('');
    expect(field('validationApiKey').value).toBe('');
  });

  it('deletes persisted validation key when persist is unchecked even if input is empty', async () => {
    await dialogManager.saveApiKeysWithValidation();

    expect(llmService.setValidationProvider).toHaveBeenCalledWith('gemini', 'gemini-3-flash-preview');
    expect(llmService.setValidationApiKey).not.toHaveBeenCalled();
    expect(storage.deleteApiKey).toHaveBeenCalledWith('gemini', true);
  });

  it('deletes the persisted transcription key when persist is unchecked', async () => {
    await dialogManager.saveApiKeysWithValidation();

    expect(storage.deleteApiKey).toHaveBeenCalledWith('mistral', false);
    expect(storage.saveApiKey).not.toHaveBeenCalled();
  });
});
