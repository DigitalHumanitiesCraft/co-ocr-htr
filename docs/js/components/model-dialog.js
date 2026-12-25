import { storage } from '../services/storage.js';
import { llmService } from '../services/llm.js';
import { t } from '../services/i18n.js';
import { appState } from '../state.js';
import { PROVIDERS, providerForModel, isOcrOnlyModel } from '../services/llm-providers.js';
import { testCloudConnection, listOllamaModels } from '../services/provider-connection.js';
import { getById } from '../utils/dom.js';
import { DEFAULT_OLLAMA_ENDPOINT } from '../utils/constants.js';

function selectedModel() {
    const value = getById('llmModel', HTMLSelectElement)?.value;
    return value === 'custom' ? getById('llmModelCustom', HTMLInputElement)?.value.trim() : value;
}

function modelId(value) {
    return value.replace(/^(ollama|azure-mistral):/i, '');
}

export class ModelDialog {
    constructor(manager) {
        this.manager = manager;
        this.currentProvider = 'gemini';
        this.persistedKeys = new Set();
    }

    bind(dialog) {
        if (!dialog) return;

        const modelSelect = getById('llmModel', HTMLSelectElement);
        const customModelInput = getById('llmModelCustom', HTMLInputElement);
        const securityCheckbox = getById('securityAcknowledge', HTMLInputElement);
        const saveBtn = getById('saveApiKeys', HTMLButtonElement);
        const validationSection = getById('validationProviderSection');
        const validationModelSelect = getById('validationModel', HTMLSelectElement);
        const validationApiKeyWrapper = getById('validationApiKeyWrapper');

        const updateSaveButton = () => {
            if (!securityCheckbox || !saveBtn) return;
            const validation = providerForModel(validationModelSelect?.value);
            const needsKey = this.currentProvider !== 'ollama' || (validation && validation !== 'ollama');
            saveBtn.disabled = !!needsKey && !securityCheckbox.checked;
        };

        const updateUIForModel = () => {
            const model = selectedModel();
            const provider = providerForModel(model) ?? 'gemini';
            const isOcrOnly = isOcrOnlyModel(provider, model);

            // Update hidden provider field
            const providerInput = getById('llmProvider', HTMLInputElement);
            if (providerInput) providerInput.value = provider;

            // Show/hide custom model input
            if (customModelInput) {
                const custom = modelSelect?.value === 'custom';
                customModelInput.style.display = custom ? 'block' : 'none';
                if (custom) customModelInput.focus();
            }

            // A key and its storage preference belong to one provider only.
            if (this.currentProvider !== provider) {
                this.fillKeyField(provider);
            }
            if (validationModelSelect && (this.currentProvider !== provider || !isOcrOnly)) {
                validationModelSelect.value = '';
                validationModelSelect.dispatchEvent(new Event('change'));
            }

            // Show/hide API key field (hidden for Ollama)
            const apiKeyWrapper = getById('apiKeyWrapper');
            const ollamaWrapper = getById('ollamaEndpointWrapper');
            const azureWrapper = getById('azureEndpointWrapper');

            if (apiKeyWrapper) apiKeyWrapper.style.display = provider === 'ollama' ? 'none' : 'block';
            if (ollamaWrapper) ollamaWrapper.style.display = provider === 'ollama' ? 'block' : 'none';
            if (azureWrapper) azureWrapper.style.display = provider === 'azure-mistral' ? 'block' : 'none';
            this.updateApiKeyHint(provider);

            // Show/hide validation section
            if (validationSection) {
                validationSection.hidden = !isOcrOnly;
            }

            this.currentProvider = provider;
            updateSaveButton();
        };

        // Update validation UI when validation model changes
        const updateValidationUI = () => {
            const validationModelValue = validationModelSelect?.value || '';
            const validationProvider = providerForModel(validationModelValue);
            this.fillKeyField(validationProvider, true);
            updateSaveButton();

            // Show/hide validation API key wrapper (hidden for Ollama or empty selection)
            const keyHidden = !validationProvider || validationProvider === 'ollama';
            const persistLabel = getById('validationApiKeyPersist', HTMLInputElement)?.closest('label');
            if (persistLabel) persistLabel.hidden = keyHidden;
            if (validationApiKeyWrapper) validationApiKeyWrapper.hidden = keyHidden;
            if (!keyHidden) this.updateApiKeyHint(validationProvider, true);
        };

        modelSelect?.addEventListener('change', updateUIForModel);
        customModelInput?.addEventListener('input', updateUIForModel);
        getById('azureEndpoint')?.addEventListener('input', () => {
            const input = getById('llmApiKey', HTMLInputElement);
            if (input?.value && input.value === llmService.providers['azure-mistral']?.apiKey) {
                this.fillKeyField(null);
            }
        });
        validationModelSelect?.addEventListener('change', updateValidationUI);
        securityCheckbox?.addEventListener('change', updateSaveButton);
        saveBtn?.addEventListener('click', () => this.saveApiKeysWithValidation());
        getById('testApiConnection')?.addEventListener('click', () => this.testConnection());
        getById('ollamaRefreshModels')?.addEventListener('click', () => this.refreshOllamaModels());

        dialog.querySelectorAll('[data-toggle-password]').forEach(btn => {
            btn.addEventListener('click', () => {
                const input = btn.closest('.input-with-toggle')?.querySelector('input');
                if (input) this.setKeyVisibility(input, input.type === 'password');
            });
        });

        // Initial UI update
        updateUIForModel();
        updateValidationUI();
    }

    setKeyVisibility(input, visible) {
        input.type = visible ? 'text' : 'password';
        const wrapper = input.closest('.input-with-toggle');
        wrapper?.querySelector('.icon-show')?.toggleAttribute('hidden', visible);
        wrapper?.querySelector('.icon-hide')?.toggleAttribute('hidden', !visible);
    }

    fillKeyField(provider, validation = false) {
        if (provider === 'azure-mistral' &&
            getById('azureEndpoint', HTMLInputElement)?.value.trim() !== llmService.providers[provider]?.endpoint) {
            provider = null;
        }
        const input = getById(validation ? 'validationApiKey' : 'llmApiKey', HTMLInputElement);
        const persist = getById(validation ? 'validationApiKeyPersist' : 'apiKeyPersist', HTMLInputElement);
        const key = validation && provider ? llmService.getValidationApiKey(provider) : null;
        if (input) {
            this.setKeyVisibility(input, false);
            input.value = key || llmService.providers[provider]?.apiKey || '';
        }
        if (persist) persist.checked = this.persistedKeys.has(validation ? provider + '_validation' : provider);
    }

    updateApiKeyHint(provider, validation = false) {
        const config = PROVIDERS[provider];
        const input = getById(validation ? 'validationApiKey' : 'llmApiKey', HTMLInputElement);
        const link = getById(validation ? 'validationApiKeyLink' : 'apiKeyLink', HTMLAnchorElement);
        const hint = getById('apiKeyHint');
        if (!validation && hint) hint.hidden = !config?.apiKeyUrl;
        if (input) input.placeholder = config?.apiKeyPlaceholder || 'API Key';
        if (link && config?.apiKeyUrl) {
            link.href = config.apiKeyUrl;
            link.textContent = provider === 'gemini' ? 'Google AI Studio' : config.name;
        }
    }

    async deleteAllKeys() {
        await storage.deleteAllApiKeys();
        llmService.clearApiKeys();
        this.persistedKeys.clear();
        this.fillKeyField(null);
        this.fillKeyField(null, true);
        this.updateModelIndicator();
    }

    fillEndpoints(settings) {
        const local = getById('ollamaEndpoint', HTMLInputElement);
        const azure = getById('azureEndpoint', HTMLInputElement);
        if (local) local.value = settings.ollamaEndpoint || DEFAULT_OLLAMA_ENDPOINT;
        if (azure) azure.value = settings.azureEndpoint || '';
    }

    prepare() {
        const settings = storage.loadSettings() || {};
        const savedModel = settings.activeModel || PROVIDERS.gemini.defaultModel;
        this.fillEndpoints(settings);

        const modelSelect = getById('llmModel', HTMLSelectElement);
        const customModelInput = getById('llmModelCustom', HTMLInputElement);

        if (modelSelect) {
            const known = Array.from(modelSelect.options).some(opt => opt.value === savedModel);
            modelSelect.value = known ? savedModel : 'custom';
            if (customModelInput) customModelInput.value = known ? '' : savedModel;
            modelSelect.dispatchEvent(new Event('change'));
        }

        this.fillKeyField(this.currentProvider);
        this.restoreValidationSelection(settings);
    }

    applySettings(settings) {
        const { activeProvider, activeModel, ollamaEndpoint, azureEndpoint } = settings;
        if (ollamaEndpoint) llmService.setEndpoint('ollama', ollamaEndpoint);
        if (typeof azureEndpoint === 'string') llmService.setEndpoint('azure-mistral', azureEndpoint);
        if (Object.hasOwn(PROVIDERS, activeProvider)) {
            llmService.setProvider(activeProvider);
            if (typeof activeModel === 'string' && activeModel) llmService.setModel(modelId(activeModel));
        }
    }

    async loadSavedApiKeys() {
        const settings = storage.loadSettings() || {};

        // Legacy settings may contain a separate model preference per provider.
        for (const provider of ['gemini', 'openai', 'anthropic', 'ollama']) {
            const model = settings[provider + 'Model'];
            if (model) llmService.setModel(provider, model);
        }
        this.applySettings(settings);
        this.fillEndpoints(settings);

        try {
            const savedKeys = await storage.loadAllApiKeys();
            for (const [id, apiKey] of Object.entries(savedKeys)) {
                if (!apiKey) continue;
                const provider = id.replace(/_validation$/, '');
                if (!Object.hasOwn(llmService.providers, provider)) continue;
                if (id === provider) llmService.setApiKey(provider, apiKey);
                else llmService.setValidationApiKey(provider, apiKey);
                this.persistedKeys.add(id);
            }
        } catch (err) {
            console.warn('[Dialogs] Failed to load persistent API keys:', err);
        }

        this.restoreValidationSelection(settings);
        // Update model indicator with saved model
        this.updateModelIndicator();
    }

    restoreValidationSelection(settings) {
        const select = getById('validationModel', HTMLSelectElement);
        if (!select) return;
        // Older versions automatically selected a cloud provider when a key
        // existed. Only restore deliberate choices and legacy local models.
        const { validationProvider, validationModel, activeModel } = settings;
        const local = validationProvider === 'ollama';
        const value = local ? 'ollama:' + validationModel : validationModel;
        const option = Array.from(select.options).find(opt =>
            opt.value === value && providerForModel(value) === validationProvider);
        if (option && (local || settings.validationExplicit === true) &&
            isOcrOnlyModel(settings.activeProvider || providerForModel(activeModel), activeModel)) {
            select.value = value;
            llmService.setValidationProvider(validationProvider, validationModel);
        } else {
            select.value = '';
            llmService.clearValidationProvider();
        }
        select.dispatchEvent(new Event('change'));
    }

    readKey(provider, validation = false) {
        if (!provider || provider === 'ollama') return;
        const input = getById(validation ? 'validationApiKey' : 'llmApiKey', HTMLInputElement);
        const persist = getById(validation ? 'validationApiKeyPersist' : 'apiKeyPersist', HTMLInputElement);
        return { provider, validation, key: input?.value.trim(), persist: !!persist?.checked };
    }

    async persistKey(slot) {
        if (!slot) return;
        const { provider, validation, key, persist } = slot;
        const id = validation ? provider + '_validation' : provider;
        // Unchecking persistence must remove an old key even with an empty input.
        if (!persist) {
            await storage.deleteApiKey(provider, validation);
            this.persistedKeys.delete(id);
        } else if (key) {
            await storage.saveApiKey(provider, key, validation);
            this.persistedKeys.add(id);
        }
    }

    async saveApiKeysWithValidation() {
        if (this.saving) return;
        const activeModel = selectedModel();
        const activeProvider = providerForModel(activeModel) ?? 'gemini';
        const validation = isOcrOnlyModel(activeProvider, activeModel)
            ? getById('validationModel', HTMLSelectElement)?.value : '';
        const validationProvider = providerForModel(validation);
        const settings = {
            activeProvider, activeModel, validationProvider,
            validationModel: validationProvider ? modelId(validation) : null,
            validationExplicit: !!validationProvider
        };
        if (activeProvider === 'ollama') {
            settings.ollamaEndpoint = getById('ollamaEndpoint', HTMLInputElement)?.value.trim() || DEFAULT_OLLAMA_ENDPOINT;
        } else if (activeProvider === 'azure-mistral') {
            settings.azureEndpoint = getById('azureEndpoint', HTMLInputElement)?.value.trim() || '';
        }

        // Read both slots before yielding so a later selection cannot change the destination.
        const main = this.readKey(activeProvider);
        const review = this.readKey(validationProvider, true);
        this.saving = true;
        try {
            const endpointChanged = activeProvider === 'azure-mistral' && (
                settings.azureEndpoint !== llmService.providers[activeProvider]?.endpoint ||
                settings.azureEndpoint !== (storage.loadSettings()?.azureEndpoint || '')
            );
            // Keys and settings live in separate stores. During an endpoint change,
            // clear the previous key before writing the new URL, then store its key.
            await this.persistKey(endpointChanged ? { ...main, persist: false } : main);
            await this.persistKey(review);
            storage.saveSettings(settings);
            if (endpointChanged && main.persist) await this.persistKey(main);
            this.applySettings(settings);
            if (main?.key || endpointChanged) llmService.setApiKey(activeProvider, main.key || null);
            if (review?.key) llmService.setValidationApiKey(validationProvider, review.key);
        } catch (error) {
            console.warn('[Dialogs] Could not save configuration:', error);
            this._showTestStatus(t('toast.errorOccurred'), 'error');
            return;
        } finally {
            this.saving = false;
        }
        if (validationProvider) llmService.setValidationProvider(validationProvider, settings.validationModel);
        else llmService.clearValidationProvider();
        this.updateModelIndicator();

        this.manager.showToast(t('toast.configSaved'), 'success');
        this.manager.closeDialog('apiKey');
    }

    updateModelIndicator() {
        const model = llmService.getCurrentModel();
        const provider = llmService.activeProvider || this.currentProvider;
        const indicator = getById('modelIndicator');
        const textEl = getById('modelIndicatorText');
        if (!indicator || !textEl) return;

        // Set provider for styling
        indicator.dataset.provider = provider;

        // Create a short display name
        let displayName = model;

        // Shorten common model names
        if (model.includes('gemini-3-flash')) {
            displayName = 'Gemini Flash';
        } else if (model.includes('gemini-3-pro')) {
            displayName = 'Gemini Pro';
        } else if (model.includes('gpt-5')) {
            displayName = 'GPT-5';
        } else if (model.includes('gpt-4')) {
            displayName = 'GPT-4o';
        } else if (model.includes('claude-4')) {
            displayName = 'Claude 4';
        } else if (model.includes('claude-3')) {
            displayName = 'Claude 3.5';
        } else if (model.includes('deepseek-ocr')) {
            displayName = 'DeepSeek OCR';
        } else if (model.includes('llava')) {
            displayName = 'LLaVA';
        } else if (model.startsWith('ollama:')) {
            displayName = model.substring(7);
        }

        // Add provider prefix for local models
        if (provider === 'ollama' && !displayName.includes('local')) {
            displayName += ' (local)';
        }

        textEl.textContent = displayName;
        indicator.title = t('dynamic.llmConfig');

        // Status bar mirrors the configuration; its dot was static green
        // and claimed a connection before any key existed
        const statusModel = document.querySelector('#statusProvider .model-name');
        if (statusModel) statusModel.textContent = displayName;
        const statusDot = getById('statusIndicator');
        if (statusDot) {
            const ready = provider === 'ollama' || llmService.hasApiKey();
            statusDot.classList.toggle('status-confident', ready);
            statusDot.classList.toggle('status-uncertain', !ready);
            const key = ready ? 'status.apiConnected' : 'status.apiNotConfigured';
            statusDot.dataset.i18nTitle = key;
            statusDot.title = t(key);
        }

        // Say before the click which actions still lack a key. The buttons stay
        // enabled because their dialogs lead to the configuration.
        const noKey = getById('statusNoKey');
        if (noKey) noKey.hidden = llmService.hasApiKey();
        for (const [id, title, ready] of /** @type {[string, string, boolean][]} */ ([
            ['btnTranscribe', 'editor.transcribeTitle', llmService.hasApiKey()],
            ['btnDescribe', 'editor.describeTitle', Boolean(llmService.providers.gemini?.apiKey)]
        ])) {
            const button = getById(id);
            if (!button) continue;
            button.dataset.i18nTitle = ready ? title : title + 'NoKey';
            button.title = t(button.dataset.i18nTitle);
        }
        appState.dispatchEvent(new CustomEvent('modelConfigChanged'));
    }

    /**
     * Show inline status next to test button (visible inside dialog top-layer)
     */
    _showTestStatus(message, type = 'info') {
        const statusEl = getById('testConnectionStatus');
        if (!statusEl) return;

        statusEl.textContent = message;
        statusEl.className = `test-status test-${type}`;
        statusEl.hidden = false;

        // Auto-hide after 5s
        clearTimeout(this._testStatusTimer);
        this._testStatusTimer = setTimeout(() => {
            statusEl.hidden = true;
        }, 5000);
    }

    /**
     * Test API connection for current provider
     */
    async testConnection() {
        const testBtn = getById('testApiConnection', HTMLButtonElement);
        if (!testBtn) return;

        const originalText = testBtn.textContent;
        testBtn.textContent = t('dynamic.testing');
        testBtn.disabled = true;

        try {
            const provider = this.currentProvider;

            if (provider === 'ollama') {
                const endpoint = getById('ollamaEndpoint', HTMLInputElement)?.value;
                if (!endpoint) throw new Error(t('toast.serverUrlRequired'));

                const models = await listOllamaModels(endpoint);
                this._showTestStatus(t('toast.modelsFound', { count: models.length }), 'success');

                // Auto-populate model dropdown with available models
                this.populateOllamaModels(models);
            } else {
                const keyInput = getById('llmApiKey', HTMLInputElement);
                if (!keyInput?.value) throw new Error(t('toast.apiKeyRequiredShort'));

                const apiKey = keyInput.value.trim();
                const ok = await testCloudConnection(provider, apiKey);
                this._showTestStatus(t(ok ? 'toast.apiKeyValid' : 'toast.unknownProvider'), ok ? 'success' : 'warning');
            }
        } catch (error) {
            this._showTestStatus(error instanceof TypeError ? t('toast.networkError') : error.message, 'error');
        } finally {
            testBtn.textContent = originalText;
            testBtn.disabled = false;
        }
    }

    /**
     * Populate model dropdown with Ollama models
     */
    populateOllamaModels(models) {
        const modelSelect = getById('llmModel', HTMLSelectElement);
        if (!modelSelect) return;

        // Keep the current selection and cloud choices, even if the server
        // returns no models. Resetting the whole list could select a new provider.
        const group = Array.from(modelSelect.querySelectorAll('optgroup')).find(
            item => item.querySelector('option[value^="ollama:"]')
        );
        if (!group) return;
        const known = new Set(Array.from(modelSelect.options, opt => opt.value));
        for (const model of models) {
            const value = 'ollama:' + model;
            if (known.has(value)) continue;
            group.appendChild(new Option(model, value));
            known.add(value);
        }
    }

    /**
     * Refresh available Ollama models
     */
    async refreshOllamaModels() {
        const endpoint = getById('ollamaEndpoint', HTMLInputElement)?.value;
        const refreshBtn = getById('ollamaRefreshModels', HTMLButtonElement);

        if (!endpoint || !refreshBtn) return;

        const originalText = refreshBtn.textContent;
        refreshBtn.textContent = t('dynamic.loading');
        refreshBtn.disabled = true;

        try {
            const models = await listOllamaModels(endpoint);

            if (models.length === 0) {
                this.manager.showToast(t('toast.noModelsFound'), 'warning');
            } else {
                this.populateOllamaModels(models);
                this.manager.showToast(t('toast.modelsFound', { count: models.length }), 'success');
            }
        } catch (error) {
            this.manager.showToast(t('toast.refreshError', { message: error.message }), 'error');
        } finally {
            refreshBtn.textContent = originalText;
            refreshBtn.disabled = false;
        }
    }
}
