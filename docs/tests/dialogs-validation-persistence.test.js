import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';

vi.mock('../js/services/storage.js', () => ({
  storage: {
    loadSettings: vi.fn(() => ({})),
    saveSettings: vi.fn(),
    saveApiKey: vi.fn().mockResolvedValue(undefined),
    deleteApiKey: vi.fn().mockResolvedValue(undefined),
    deleteAllApiKeys: vi.fn().mockResolvedValue(undefined),
    loadAllApiKeys: vi.fn().mockResolvedValue({}),
  }
}));

vi.mock('../js/services/llm.js', () => ({
  llmService: {
    providers: {
      gemini: { apiKey: null },
      openai: { apiKey: null },
      anthropic: { apiKey: null },
      mistral: { apiKey: null },
      'azure-mistral': { apiKey: null, endpoint: '' },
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
    getCurrentModel: vi.fn(() => 'mistral-ocr-latest'),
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

import { DEFAULT_OLLAMA_ENDPOINT } from '../js/utils/constants.js';
import { appState } from '../js/state.js';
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
    <input id="azureEndpoint" />
    <span id="testConnectionStatus" hidden></span>
    <input id="llmModelCustom" type="text" />
    <div class="input-with-toggle">
      <input id="llmApiKey" type="password" value="" />
      <button class="toggle-visibility" data-toggle-password>
        <svg class="icon-show"></svg><svg class="icon-hide" hidden></svg>
      </button>
    </div>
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

describe('Dialog interactions and stored settings', () => {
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
    vi.mocked(storage.loadSettings).mockReset().mockReturnValue({});
    setupDom();
    dialogManager.dialogs.apiKey = document.getElementById('apiKeyDialog');
    dialogManager.dialogs.settings = document.getElementById('settingsDialog');
    llmService.providers.gemini.apiKey = null;
    llmService.providers['azure-mistral'].apiKey = null;
    llmService.providers['azure-mistral'].endpoint = '';
    dialogManager.models.persistedKeys.clear();

    // Avoid unrelated DOM side effects in this focused unit test.
    dialogManager.showToast = vi.fn();
    dialogManager.closeDialog = vi.fn();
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

  it('reveals only the requested key and conceals the next provider on switch', () => {
    const key = document.getElementById('llmApiKey');
    const toggle = document.querySelector('[data-toggle-password]');
    dialogManager.bindEvents();
    toggle.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(key.getAttribute('type')).toBe('text');
    expect(toggle.querySelector('.icon-show').hasAttribute('hidden')).toBe(true);
    expect(toggle.querySelector('.icon-hide').hasAttribute('hidden')).toBe(false);
    expect(document.getElementById('validationApiKey').getAttribute('type')).toBe('password');
    change('llmModel', 'gemini-3-flash-preview');
    expect(key.getAttribute('type')).toBe('password');
    expect(toggle.querySelector('.icon-show').hasAttribute('hidden')).toBe(false);
  });

  it('exposes IIIF errors and permits an immediate retry with a valid preview', async () => {
    document.body.insertAdjacentHTML('beforeend', `
      <input id="iiifManifestUrl" value="https://example.org/manifest.json">
      <div id="iiifLoading" hidden></div>
      <div id="iiifError" hidden><span id="iiifErrorMessage"></span></div>
      <div id="iiifPreview" hidden><span id="iiifTitle"></span></div>
      <button id="iiifLoadManifest"></button>
    `);
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(Response.json({
        '@context': 'http://iiif.io/api/presentation/3/context.json',
        label: { en: ['Seed ledger'] }, items: [{}]
      })));
    try {
      const first = dialogManager.iiif.load(true);
      expect(document.getElementById('iiifLoading').hidden).toBe(false);
      await first;
      expect(document.getElementById('iiifError').hidden).toBe(false);
      expect(document.getElementById('iiifErrorMessage').textContent).toContain('404');
      expect(field('iiifLoadManifest').disabled).toBe(false);
      await dialogManager.iiif.load(true);
      expect(document.getElementById('iiifError').hidden).toBe(true);
      expect(document.getElementById('iiifLoading').hidden).toBe(true);
      expect(document.getElementById('iiifPreview').hidden).toBe(false);
      expect(document.getElementById('iiifTitle').textContent).toBe('Seed ledger');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('never sends a key to another provider when switching transcription or validation', async () => {
    llmService.providers.gemini.apiKey = 'stored-key';
    dialogManager.models.bind(dialogManager.dialogs.apiKey);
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
    await dialogManager.models.saveApiKeysWithValidation();
    expect(llmService.setValidationApiKey).not.toHaveBeenCalled();
    expect(storage.saveSettings).toHaveBeenCalledWith(expect.objectContaining({
      validationExplicit: true, validationProvider: 'openai', validationModel: 'gpt-5.2'
    }));
  });

  it('keeps the active local model and provider choices on server refresh', () => {
    const models = field('llmModel');
    if (!(models instanceof HTMLSelectElement)) throw new Error('Expected model selector');
    models.value = 'ollama:deepseek-ocr';
    dialogManager.models.populateOllamaModels([]);
    dialogManager.models.populateOllamaModels(['deepseek-ocr', 'llava']);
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
    dialogManager.models.restoreValidationSelection({ ...settings, validationExplicit: true });
    expect(llmService.setValidationProvider).toHaveBeenCalledWith('gemini', settings.validationModel);
    change('validationModel', '');
    await dialogManager.models.saveApiKeysWithValidation();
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
    await dialogManager.models.saveApiKeysWithValidation();

    expect(llmService.setValidationProvider).toHaveBeenCalledWith('gemini', 'gemini-3-flash-preview');
    expect(llmService.setValidationApiKey).not.toHaveBeenCalled();
    expect(storage.deleteApiKey).toHaveBeenCalledWith('gemini', true);
  });

  it('deletes the persisted transcription key when persist is unchecked', async () => {
    await dialogManager.models.saveApiKeysWithValidation();

    expect(storage.deleteApiKey).toHaveBeenCalledWith('mistral', false);
    expect(storage.saveApiKey).not.toHaveBeenCalled();
  });

  it('restores legacy models, both endpoints and the selected local model during startup', async () => {
    const settings = {
      activeProvider: 'ollama', activeModel: 'ollama:deepseek-ocr',
      geminiModel: 'gemini-3-pro-preview', ollamaModel: 'llava',
      ollamaEndpoint: 'http://localhost:9000', azureEndpoint: 'https://example.org/ocr'
    };
    vi.mocked(storage.loadSettings).mockReturnValueOnce(settings);
    await dialogManager.loadSavedApiKeys();
    expect(llmService.setEndpoint).toHaveBeenCalledWith('ollama', settings.ollamaEndpoint);
    expect(llmService.setEndpoint).toHaveBeenCalledWith('azure-mistral', settings.azureEndpoint);
    expect(field('ollamaEndpoint').value).toBe(settings.ollamaEndpoint);
    expect(field('azureEndpoint').value).toBe(settings.azureEndpoint);
    expect(llmService.setModel).toHaveBeenCalledWith('gemini', settings.geminiModel);
    expect(llmService.setModel).toHaveBeenCalledWith('ollama', settings.ollamaModel);
    expect(llmService.setProvider).toHaveBeenCalledWith('ollama');
    expect(llmService.setModel).toHaveBeenLastCalledWith('deepseek-ocr');
  });

  it('submits the same options for ZIP and single-page exports and ignores a hidden scope', () => {
    const dialog = document.createElement('dialog');
    dialog.innerHTML = [
      '<input type="radio" name="exportFormat" value="json" checked>',
      '<input type="checkbox" id="exportIncludeValidation">',
      '<input type="checkbox" id="exportIncludeMetadata" checked>',
      '<div class="export-scope-btns"><button class="btn active" data-scope="all"></button></div>',
      '<button id="downloadExport"></button>'
    ].join('');
    document.body.append(dialog);
    dialogManager.exportDialog.bind(dialog);
    const requested = vi.fn();
    document.addEventListener('exportRequested', requested);
    try {
      vi.mocked(appState.isMultiPage).mockReturnValueOnce(true);
      field('downloadExport').click();
      field('downloadExport').click();
      const options = { format: 'json', includeValidation: false, includeMetadata: true };
      expect(requested.mock.calls.map(([event]) => event.detail)).toEqual([
        { ...options, scope: 'all' }, { ...options, scope: 'current' }
      ]);
    } finally {
      document.removeEventListener('exportRequested', requested);
    }
  });

  it('clears a cloud review choice when a local model can review its own transcription', () => {
    field('llmModel').append(new Option('LLaVA', 'ollama:llava'));
    dialogManager.models.bind(dialogManager.dialogs.apiKey);
    change('llmModel', 'ollama:deepseek-ocr');
    change('validationModel', 'gpt-5.2');
    expect(field('saveApiKeys').disabled).toBe(true);
    change('llmModel', 'ollama:llava');
    expect(field('validationModel').value).toBe('');
    expect(field('saveApiKeys').disabled).toBe(false);
  });

  it('captures both key slots before a later model selection can change them', async () => {
    field('llmApiKey').value = 'main';
    field('validationApiKey').value = 'review';
    field('apiKeyPersist').click();
    field('validationApiKeyPersist').click();
    const saving = dialogManager.models.saveApiKeysWithValidation();
    change('validationModel', 'gpt-5.2');
    field('validationApiKey').value = 'another provider';
    await saving;
    expect(storage.saveApiKey).toHaveBeenCalledWith('mistral', 'main', false);
    expect(storage.saveApiKey).toHaveBeenCalledWith('gemini', 'review', true);
    expect(storage.saveApiKey).toHaveBeenCalledTimes(2);
  });

  it('keeps configuration open on failed removal of a stored review key', async () => {
    const warning = vi.spyOn(console, 'warn').mockImplementationOnce(() => {});
    vi.mocked(storage.deleteApiKey).mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('blocked'));
    await dialogManager.models.saveApiKeysWithValidation();
    expect(warning).toHaveBeenCalledOnce();
    warning.mockRestore();
    expect(storage.saveSettings).not.toHaveBeenCalled();
    expect(dialogManager.closeDialog).not.toHaveBeenCalled();
    expect(document.getElementById('testConnectionStatus').hidden).toBe(false);
  });

  it('clears the active Azure endpoint and resets an empty Ollama endpoint to the local default', async () => {
    const azure = 'azure-mistral:mistral-ocr-latest';
    field('llmModel').append(new Option('Azure', azure));
    dialogManager.models.bind(dialogManager.dialogs.apiKey);
    change('llmModel', azure);
    field('azureEndpoint').value = '   ';
    await dialogManager.models.saveApiKeysWithValidation();
    expect(llmService.setEndpoint).toHaveBeenCalledWith('azure-mistral', '');
    expect(storage.saveSettings).toHaveBeenCalledWith(expect.objectContaining({ azureEndpoint: '' }));
    change('llmModel', 'ollama:deepseek-ocr');
    field('ollamaEndpoint').value = '';
    await dialogManager.models.saveApiKeysWithValidation();
    expect(llmService.setEndpoint).toHaveBeenCalledWith('ollama', DEFAULT_OLLAMA_ENDPOINT);
    expect(storage.saveSettings).toHaveBeenCalledWith(expect.objectContaining({ ollamaEndpoint: DEFAULT_OLLAMA_ENDPOINT }));
  });

  it('does not install new keys or endpoint after a settings write fails', async () => {
    const azure = 'azure-mistral:mistral-ocr-latest';
    field('llmModel').append(new Option('Azure', azure));
    dialogManager.models.bind(dialogManager.dialogs.apiKey);
    change('llmModel', azure);
    change('validationModel', 'gpt-5.2');
    field('llmApiKey').value = 'new key';
    field('apiKeyPersist').click();
    field('validationApiKey').value = 'new review key';
    field('azureEndpoint').value = 'https://example.org/new';
    vi.mocked(storage.saveSettings).mockImplementationOnce(() => { throw new Error('blocked'); });
    const warning = vi.spyOn(console, 'warn').mockImplementationOnce(() => {});
    await dialogManager.models.saveApiKeysWithValidation();
    warning.mockRestore();
    expect(storage.deleteApiKey).toHaveBeenCalledWith('azure-mistral', false);
    expect(storage.saveApiKey).not.toHaveBeenCalled();
    expect(llmService.setApiKey).not.toHaveBeenCalled();
    expect(llmService.setValidationApiKey).not.toHaveBeenCalled();
    expect(llmService.setEndpoint).not.toHaveBeenCalled();
    expect(dialogManager.closeDialog).not.toHaveBeenCalled();
  });

  it('requires a new key at a different Azure endpoint and persists it after the URL', async () => {
    const azure = 'azure-mistral:mistral-ocr-latest';
    const previous = 'https://example.org/previous';
    llmService.providers['azure-mistral'].apiKey = 'previous key';
    llmService.providers['azure-mistral'].endpoint = previous;
    vi.mocked(storage.loadSettings).mockReturnValueOnce({ azureEndpoint: previous });
    field('llmModel').append(new Option('Azure', azure));
    field('azureEndpoint').value = previous;
    dialogManager.models.bind(dialogManager.dialogs.apiKey);
    change('llmModel', azure);
    expect(field('llmApiKey').value).toBe('previous key');
    field('azureEndpoint').value = 'https://example.org/new';
    field('azureEndpoint').dispatchEvent(new Event('input'));
    expect(field('llmApiKey').value).toBe('');
    change('llmModel', 'mistral-ocr-latest');
    change('llmModel', azure);
    expect(field('llmApiKey').value).toBe('');
    field('llmApiKey').value = 'new key';
    field('apiKeyPersist').click();
    await dialogManager.models.saveApiKeysWithValidation();
    expect(storage.deleteApiKey).toHaveBeenCalledWith('azure-mistral', false);
    expect(storage.saveApiKey).toHaveBeenCalledWith('azure-mistral', 'new key', false);
    const saved = vi.mocked(storage.saveSettings).mock.invocationCallOrder[0];
    expect(vi.mocked(storage.deleteApiKey).mock.invocationCallOrder[0]).toBeLessThan(saved);
    expect(vi.mocked(storage.saveApiKey).mock.invocationCallOrder[0]).toBeGreaterThan(saved);
    expect(llmService.setApiKey).toHaveBeenCalledWith('azure-mistral', 'new key');
  });
});
