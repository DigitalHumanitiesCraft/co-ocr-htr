import { storage } from '../services/storage.js';
import { t } from '../services/i18n.js';
import { appState } from '../state.js';
import { getById, select, selectAll } from '../utils/dom.js';
import { escapeHtml } from '../utils/textFormatting.js';
import { ModelDialog } from './model-dialog.js';
import { ExportDialog } from './export-dialog.js';
import { IIIFDialog } from './iiif-dialog.js';

class DialogManager {
    constructor() {
        this.dialogs = {};
        this.models = new ModelDialog(this);
        this.exportDialog = new ExportDialog(this);
        this.iiif = new IIIFDialog(this);
    }

    /**
     * Initialize all dialogs
     */
    init() {
        // Guard against double-initialization (would accumulate listeners)
        if (this._initialized) return;
        this._initialized = true;

        // Cache dialog elements
        this.dialogs.apiKey = getById('apiKeyDialog');
        this.dialogs.export = getById('exportDialog');
        this.dialogs.settings = getById('settingsDialog');
        this.dialogs.help = getById('helpDialog');
        this.dialogs.iiif = getById('iiifDialog');
        this.dialogs.context = getById('contextDialog');
        this.toastContainer = getById('toastContainer');

        if (!this.dialogs.apiKey || !this.dialogs.export) {
            console.warn('Dialog elements not found in DOM');
            return;
        }

        this.bindEvents();
        this.loadSavedSettings();
    }

    /**
     * Bind all event listeners
     */
    bindEvents() {
        // Generic close buttons
        selectAll('[data-close-dialog]').forEach(btn => {
            btn.addEventListener('click', () => {
                const dialog = btn.closest('dialog');
                if (dialog) this.closeDialog(dialog);
            });
        });

        // Close on backdrop click (only if mousedown also happened on backdrop)
        Object.values(this.dialogs).forEach(dialog => {
            if (!dialog) return;
            let mouseDownTarget = null;

            dialog.addEventListener('mousedown', (e) => {
                mouseDownTarget = e.target;
            });

            dialog.addEventListener('click', (e) => {
                // Only close if both mousedown and click happened on the backdrop
                if (e.target === dialog && mouseDownTarget === dialog) {
                    this.closeDialog(dialog);
                }
                mouseDownTarget = null; // Reset for next interaction
            });
        });

        // Close on Escape key
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                const openDialog = select('dialog[open]');
                if (openDialog) {
                    this.closeDialog(openDialog);
                }
            }
        });

        this.models.bind(this.dialogs.apiKey);
        this.exportDialog.bind(this.dialogs.export);
        this.iiif.bind(this.dialogs.iiif);
        this.bindSettingsDialogEvents();
        this.bindHeaderButtons();
    }

    /**
     * Bind header button click events
     */
    bindHeaderButtons() {
        // Model indicator click - opens LLM config dialog
        const modelIndicator = getById('modelIndicator');
        if (modelIndicator) {
            modelIndicator.addEventListener('click', () => this.openDialog('apiKey'));
            // role="button" on a span: Enter and Space must act like a click
            modelIndicator.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    this.openDialog('apiKey');
                }
            });
        }

        // Export button
        const exportBtn = getById('btnExport', HTMLButtonElement);
        if (exportBtn) {
            exportBtn.addEventListener('click', () => this.openDialog('export'));
        }

        // Settings button
        const settingsBtn = select('[title="Settings"]');
        if (settingsBtn) {
            settingsBtn.addEventListener('click', () => this.openDialog('settings'));
        }

        // Help button
        const helpBtn = select('[title="Help"]');
        if (helpBtn) {
            helpBtn.addEventListener('click', () => this.openDialog('help'));
        }

        // IIIF button
        const iiifBtn = getById('btnIIIF', HTMLButtonElement);
        if (iiifBtn) {
            iiifBtn.addEventListener('click', () => this.openDialog('iiif'));
        }
    }

    loadSavedApiKeys() {
        return this.models.loadSavedApiKeys();
    }

    /**
     * Bind Settings Dialog specific events
     */
    bindSettingsDialogEvents() {
        const dialog = this.dialogs.settings;
        if (!dialog) return;

        // Save settings button
        const saveBtn = dialog.querySelector('#saveSettings');
        if (saveBtn) {
            saveBtn.addEventListener('click', () => this.saveSettings());
        }

        // Delete project button (was "Clear Session")
        const clearSessionBtn = dialog.querySelector('#btnClearSession');
        if (clearSessionBtn) {
            clearSessionBtn.addEventListener('click', async () => {
                const projectId = appState.data.project.id;
                if (!projectId) {
                    this.showToast(t('toast.noActiveProject'), 'warning');
                    return;
                }
                const projectName = appState.data.project.name || 'Current Project';
                const confirmed = await this.showConfirm(
                    t('confirm.deleteProject'),
                    t('confirm.deleteProjectText', { name: projectName }),
                    t('dynamic.delete'),
                    t('dialog.cancel'),
                    { icon: 'warning' }
                );

                if (confirmed) {
                    try {
                        await appState.deleteProject(projectId);
                        this.closeDialog('settings');
                        this.showToast(t('toast.projectDeleted'), 'success');
                    } catch (err) {
                        console.error('[Settings] Delete project failed:', err);
                        this.showToast(t('toast.deletionError'), 'error');
                    }
                }
            });
        }

        // Delete all saved API keys button
        const deleteApiKeysBtn = dialog.querySelector('#btnDeleteApiKeys');
        if (deleteApiKeysBtn) {
            deleteApiKeysBtn.addEventListener('click', async () => {
                const confirmed = await this.showConfirm(
                    t('confirm.deleteApiKeys'),
                    t('confirm.deleteApiKeysText'),
                    t('dynamic.delete'),
                    t('dialog.cancel'),
                    { icon: 'warning' }
                );

                if (confirmed) {
                    try {
                        await this.models.deleteAllKeys();
                        this.showToast(t('toast.apiKeysDeleted'), 'success');
                    } catch (err) {
                        console.error('[Settings] Delete API keys failed:', err);
                        this.showToast(t('toast.deletionError'), 'error');
                    }
                }
            });
        }

        // Reset settings button
        const resetBtn = dialog.querySelector('#btnResetSettings');
        if (resetBtn) {
            resetBtn.addEventListener('click', async () => {
                const confirmed = await this.showConfirm(
                    t('confirm.resetSettings'),
                    t('confirm.resetSettingsText'),
                    t('dynamic.reset'),
                    t('dialog.cancel'),
                    { icon: 'question' }
                );

                if (confirmed) {
                    this.resetSettings();
                    this.showToast(t('toast.settingsReset'), 'success');
                }
            });
        }

        // Quota refresh button
        const btnRefreshQuota = dialog.querySelector('#btnRefreshQuota');
        if (btnRefreshQuota) {
            btnRefreshQuota.addEventListener('click', async () => {
                await this.updateQuotaDisplay();
            });
        }

        // Update quota on settings dialog open
        const settingsBtn = document.querySelector('[data-open-dialog="settings"]');
        if (settingsBtn) {
            settingsBtn.addEventListener('click', async () => {
                // Delay to allow dialog to open first
                setTimeout(async () => {
                    await this.updateQuotaDisplay();
                }, 100);
            });
        }
    }

    /**
     * Update the storage quota display in the settings dialog
     */
    async updateQuotaDisplay() {
        const quotaText = document.getElementById('quotaText');
        const quotaBarFill = document.getElementById('quotaBarFill');

        if (!quotaText || !quotaBarFill) return;

        const quota = await storage.getQuotaInfo();

        if (!quota.supported) {
            quotaText.textContent = t('toast.quotaUnavailable');
            quotaBarFill.style.width = '0%';
            quotaBarFill.removeAttribute('data-level');
            return;
        }

        quotaText.textContent = t('toast.quotaUsage', { used: quota.usageMB, total: quota.quotaMB, percent: quota.percentUsed });
        quotaBarFill.style.width = `${quota.percentUsed}%`;

        // Color coding
        if (quota.percentUsed > 90) {
            quotaBarFill.setAttribute('data-level', 'critical');
        } else if (quota.percentUsed > 70) {
            quotaBarFill.setAttribute('data-level', 'warning');
        } else {
            quotaBarFill.removeAttribute('data-level');
        }
    }

    /**
     * Load saved settings into form fields
     */
    loadSavedSettings() {
        const settings = storage.loadSettings() || {};

        // Editor settings
        const autoSave = getById('settingAutoSave', HTMLInputElement);
        if (autoSave) autoSave.checked = settings.autoSave !== false;

        // Display settings
        const showWorkflow = getById('settingShowWorkflow', HTMLInputElement);
        if (showWorkflow) showWorkflow.checked = settings.showWorkflow !== false;

        // Apply workflow stepper visibility
        this.applyWorkflowVisibility(settings.showWorkflow !== false);
    }

    /**
     * Save settings from form fields
     */
    saveSettings() {
        const settings = storage.loadSettings() || {};

        // Editor settings
        settings.autoSave = getById('settingAutoSave', HTMLInputElement)?.checked ?? true;

        // Display settings
        settings.showWorkflow = getById('settingShowWorkflow', HTMLInputElement)?.checked ?? true;

        storage.saveSettings(settings);

        // Apply settings immediately
        this.applyWorkflowVisibility(settings.showWorkflow);

        this.showToast(t('toast.settingsSaved'), 'success');
        this.closeDialog('settings');
    }

    /**
     * Reset settings to defaults
     */
    resetSettings() {
        const defaultSettings = {
            autoSave: true,
            showWorkflow: true
        };

        storage.saveSettings(defaultSettings);
        this.loadSavedSettings();
    }

    /**
     * Apply workflow stepper visibility
     */
    applyWorkflowVisibility(visible) {
        const stepper = document.getElementById('workflowStepper');
        if (stepper) {
            stepper.style.display = visible ? 'flex' : 'none';
        }
    }

    /**
     * Open a dialog by name
     */
    openDialog(name) {
        const dialog = this.dialogs[name];
        if (!dialog) return;

        if (name === 'apiKey') this.models.prepare();
        if (name === 'export') this.exportDialog.prepare();

        dialog.showModal();
        appState.openDialog(name);

        // Focus first input
        const firstInput = dialog.querySelector('input:not([type="hidden"]):not([type="radio"]):not([type="checkbox"])');
        if (firstInput) {
            setTimeout(() => firstInput.focus(), 50);
        }
    }

    /**
     * Close a dialog
     */
    closeDialog(dialog) {
        if (typeof dialog === 'string') {
            dialog = this.dialogs[dialog];
        }
        if (!dialog) return;

        dialog.close();
        appState.closeDialog();
    }

    /**
     * Show toast notification
     */
    showToast(message, type = 'info', duration) {
        // Errors and warnings need time to be read and acted on
        duration ??= (type === 'error' || type === 'warning') ? 8000 : 3000;
        if (!this.toastContainer) {
            this.toastContainer = document.getElementById('toastContainer');
            if (!this.toastContainer) {
                console.log(`[Toast ${type}] ${message}`);
                return;
            }
        }

        const toast = document.createElement('div');
        toast.className = `toast toast-${type}`;
        toast.setAttribute('role', 'alert');

        // Icon based on type
        const icons = {
            success: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"></polyline></svg>',
            error: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>',
            warning: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>',
            info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>'
        };

        toast.innerHTML = `
            <span class="toast-icon">${icons[type] || icons.info}</span>
            <span class="toast-message">${escapeHtml(message)}</span>
            <button class="toast-close" aria-label="Dismiss">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <line x1="18" y1="6" x2="6" y2="18"></line>
                    <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
            </button>
        `;

        // Close button handler
        toast.querySelector('.toast-close').addEventListener('click', () => {
            this.removeToast(toast);
        });

        this.toastContainer.appendChild(toast);

        // Trigger animation
        requestAnimationFrame(() => {
            toast.classList.add('toast-visible');
        });

        // Auto-remove after duration
        if (duration > 0) {
            setTimeout(() => this.removeToast(toast), duration);
        }

        return toast;
    }

    /**
     * Remove toast with animation
     */
    removeToast(toast) {
        if (!toast || !toast.parentNode) return;

        toast.classList.remove('toast-visible');
        toast.classList.add('toast-hiding');

        setTimeout(() => {
            if (toast.parentNode) {
                toast.parentNode.removeChild(toast);
            }
        }, 300);
    }

    /**
     * Show a confirmation dialog
     * @param {string} title - Dialog title
     * @param {string} message - Dialog message (plain text) or HTML if options.html is true
     * @param {string} confirmText - Text for confirm button
     * @param {string} cancelText - Text for cancel button
     * @param {object} options - Additional options (icon, html)
     * @returns {Promise<boolean>} - True if confirmed, false if cancelled
     */
    showConfirm(title, message, confirmText = 'OK', cancelText = 'Cancel', options = {}) {
        return new Promise((resolve) => {
            // Icon options
            const icons = {
                restore: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"></path><path d="M3 3v5h5"></path><path d="M12 7v5l4 2"></path></svg>',
                warning: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>',
                info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>',
                question: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>'
            };

            const iconHtml = options.icon && icons[options.icon]
                ? `<span class="dialog-icon dialog-icon-${options.icon}">${icons[options.icon]}</span>`
                : '';

            // Create dialog element
            const dialog = document.createElement('dialog');
            dialog.className = 'confirm-dialog glass-panel';

            // Message content - either escaped text or raw HTML
            const messageContent = options.html ? message : `<p>${escapeHtml(message)}</p>`;

            dialog.innerHTML = `
                <div class="dialog-header">
                    ${iconHtml}
                    <h3>${escapeHtml(title)}</h3>
                </div>
                <div class="dialog-body">
                    ${messageContent}
                </div>
                <div class="dialog-actions">
                    <button class="btn btn-ghost" data-action="cancel">${escapeHtml(cancelText)}</button>
                    <button class="btn btn-primary" data-action="confirm">${escapeHtml(confirmText)}</button>
                </div>
            `;

            // Handle button clicks
            dialog.addEventListener('click', (e) => {
                if (!(e.target instanceof HTMLButtonElement)) return;
                const action = e.target.dataset.action;
                if (action === 'confirm') {
                    dialog.close();
                    dialog.remove();
                    resolve(true);
                } else if (action === 'cancel') {
                    dialog.close();
                    dialog.remove();
                    resolve(false);
                }
            });

            // Handle backdrop click (only if mousedown also happened on backdrop)
            let mouseDownTarget = null;

            dialog.addEventListener('mousedown', (e) => {
                mouseDownTarget = e.target;
            });

            dialog.addEventListener('click', (e) => {
                // Only close if both mousedown and click happened on the backdrop
                if (e.target === dialog && mouseDownTarget === dialog) {
                    dialog.close();
                    dialog.remove();
                    resolve(false);
                }
                mouseDownTarget = null; // Reset for next interaction
            });

            // Handle escape key
            dialog.addEventListener('cancel', (e) => {
                e.preventDefault();
                dialog.close();
                dialog.remove();
                resolve(false);
            });

            document.body.appendChild(dialog);
            dialog.showModal();
        });
    }

    /**
     * Show a prompt dialog for user input
     * @param {string} title - Dialog title
     * @param {string} message - Dialog message
     * @param {string} defaultValue - Default input value
     * @param {string} confirmText - Confirm button text
     * @param {string} cancelText - Cancel button text
     * @param {object} options - Additional options (icon, hint, maxLength, validate)
     * @returns {Promise<string|null>} - Input value if confirmed, null if cancelled
     */
    showPrompt(title, message, defaultValue = '', confirmText = 'OK', cancelText = 'Cancel', options = {}) {
        return new Promise((resolve) => {
            // Icon options (reuse from showConfirm)
            const icons = {
                restore: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"></path><path d="M3 3v5h5"></path><path d="M12 7v5l4 2"></path></svg>',
                warning: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>',
                info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>',
                question: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>'
            };

            const iconHtml = options.icon && icons[options.icon]
                ? `<span class="dialog-icon dialog-icon-${options.icon}">${icons[options.icon]}</span>`
                : '';

            const dialog = document.createElement('dialog');
            dialog.className = 'confirm-dialog glass-panel';

            dialog.innerHTML = `
                <div class="dialog-header">
                    ${iconHtml}
                    <h3>${escapeHtml(title)}</h3>
                </div>
                <div class="dialog-body">
                    <p>${escapeHtml(message)}</p>
                    <div class="input-wrapper">
                        <input type="text" class="prompt-input" value="${escapeHtml(defaultValue)}"
                               maxlength="${options.maxLength || 100}" autocomplete="off">
                        ${options.hint ? `<span class="input-hint">${escapeHtml(options.hint)}</span>` : ''}
                    </div>
                </div>
                <div class="dialog-actions">
                    <button class="btn btn-ghost" data-action="cancel">${escapeHtml(cancelText)}</button>
                    <button class="btn btn-primary" data-action="confirm">${escapeHtml(confirmText)}</button>
                </div>
            `;

            const input = dialog.querySelector('.prompt-input');
            const confirmBtn = dialog.querySelector('[data-action="confirm"]');

            if (!(input instanceof HTMLInputElement) || !(confirmBtn instanceof HTMLButtonElement)) {
                throw new Error('Missing prompt controls');
            }
            const validate = () => {
                const value = input.value.trim();
                const isValid = options.validate ? options.validate(value) : value.length > 0;
                confirmBtn.disabled = !isValid;
                return isValid;
            };

            input.addEventListener('input', validate);
            input.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' && validate()) {
                    dialog.close();
                    dialog.remove();
                    resolve(input.value.trim());
                } else if (e.key === 'Escape') {
                    e.preventDefault();
                    dialog.close();
                    dialog.remove();
                    resolve(null);
                }
            });

            dialog.addEventListener('click', (e) => {
                if (!(e.target instanceof HTMLButtonElement)) return;
                const action = e.target.dataset.action;
                if (action === 'confirm' && validate()) {
                    dialog.close();
                    dialog.remove();
                    resolve(input.value.trim());
                } else if (action === 'cancel') {
                    dialog.close();
                    dialog.remove();
                    resolve(null);
                }
            });

            dialog.addEventListener('cancel', (e) => {
                e.preventDefault();
                dialog.close();
                dialog.remove();
                resolve(null);
            });

            document.body.appendChild(dialog);
            dialog.showModal();

            // Auto-focus + select
            setTimeout(() => {
                input.focus();
                input.select();
            }, 50);
        });
    }
}

// Export singleton instance
export const dialogManager = new DialogManager();

// Auto-initialize when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => dialogManager.init());
} else {
    dialogManager.init();
}
