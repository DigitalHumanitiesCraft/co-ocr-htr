/**
 * coOCR/HTR - Application Entry Point
 *
 * Initializes all components and services.
 */

// Components
import { initViewer } from './viewer.js';
import { initEditor } from './editor.js';
import { dialogManager } from './components/dialogs.js';
import { uploadManager } from './components/upload.js';
import './components/transcription.js';
import './components/description.js';
import { validationPanel } from './components/validation.js';
import './components/context.js';
import './components/thinking.js';

// Services
import { storage } from './services/storage.js';
import { checkForProjects, createNewProject, showProjectListDialog, initProjectButtons } from './components/projects.js';
import { exportService } from './services/export.js';
import { samplesService } from './services/samples.js';
import { appState } from './state.js';
import { hasText } from './pageData.js';
import { show, hide, setDisabled } from './utils/dom.js';
import { escapeHtml } from './utils/textFormatting.js';
// Side-effect import: initializes tooltip positioning
import './utils/tooltips.js';
import { initPanelResize } from './utils/panelResize.js';
import { initValidationResize } from './utils/validationResize.js';
import { i18n, t } from './services/i18n.js';

/**
 * Initialize the application
 */
async function initApp() {
    console.log('coOCR/HTR: Initializing...');

    // Apply optional instance configuration (allows forks to toggle domain features without code edits)
    try {
        const res = await fetch('./config/instance.json');
        if (res.ok) {
            const instanceCfg = await res.json();
            if (instanceCfg?.features?.describe === false) {
                const btnDescribe = document.getElementById('btnDescribe');
                if (btnDescribe) btnDescribe.hidden = true;
            }
        }
    } catch {
        // Optional config; fall back to defaults
    }

    // Initialize i18n (loads dictionary, translates DOM)
    await i18n.init();
    initLanguageSwitcher();

    await dialogManager.loadSavedApiKeys();

    // Initialize UI components
    initViewer();
    initEditor();
    validationPanel.init();
    initPanelResize();
    initValidationResize();

    // Keep document action buttons disabled until a document or transcription is loaded
    const syncDocumentActionButtons = () => {
        const state = appState.getState();
        const hasDoc = Boolean(
            state.document?.filename ||
            state.document?.dataUrl ||
            state.pages?.length > 0
        );
        const hasExportable = hasDoc || Boolean(state.transcription?.raw?.trim());
        setDisabled('btnTranscribe', !hasDoc);
        setDisabled('btnDescribe', !hasDoc);
        setDisabled('btnExport', !hasExportable);
    };
    for (const event of ['sessionCleared', 'sessionRestored', 'documentLoaded']) {
        appState.addEventListener(event, () => hide('demoIndicator'));
    }
    syncDocumentActionButtons();
    for (const ev of ['documentLoaded', 'pagesLoaded', 'sessionRestored', 'sessionCleared', 'transcriptionComplete']) {
        appState.addEventListener(ev, syncDocumentActionButtons);
    }

    // Dialogs are auto-initialized via module import

    // Session restoration handled by checkForProjects() below

    // Global error handler for unhandled promise rejections
    window.addEventListener('unhandledrejection', (event) => {
        console.error('Unhandled promise rejection:', event.reason);
        dialogManager.showToast(t('toast.errorOccurred'), 'error');
    });

    // WebKit can close a tab after beforeunload without firing pagehide.
    // The first event consumes the pending save, so the second is a no-op.
    for (const event of ['beforeunload', 'pagehide']) {
        window.addEventListener(event, () => appState.flushAutoSave());
    }

    // Toast event handler - allows modules to show toasts without importing dialogManager
    appState.addEventListener('toastRequested', (event) => {
        const { message, type, duration } = /** @type {CustomEvent} */ (event).detail;
        dialogManager.showToast(message, type, duration);
    });

    // Export event handler
    document.addEventListener('exportRequested', async (event) => {
        const { format, scope, includeValidation, includeMetadata } = /** @type {CustomEvent} */ (event).detail;
        const options = { includeValidation, includeMetadata };
        try {
            if (scope === 'all' && appState.isMultiPage()) {
                const { filename, pageCount, saveError } = await exportService.exportAllPagesZip(format, options);
                const details = { count: pageCount, filename, message: saveError?.message };
                dialogManager.showToast(
                    t(saveError ? 'toast.exportedPagesUnsaved' : 'toast.exportedPages', details),
                    saveError ? 'warning' : 'success'
                );
            } else {
                // A download can be followed by an immediate reload. Start the pending
                // save now, without blocking the download if browser storage fails.
                appState.flushAutoSave();
                const { filename } = exportService.exportAndDownload(format, options);
                dialogManager.showToast(t('toast.exportedAs', { filename }), 'success');
                if (format === 'xml' || format === 'pagexml') warnMissingGeometry();
            }
            updateWorkflowStep(5, 'completed');
        } catch (error) {
            console.error('Export error:', error);
            dialogManager.showToast(t('toast.exportFailed', { message: error.message }), 'error');
        }
    });

    // Initialize samples menu
    await initSamplesMenu();
    setDisabled('btnUpload', false);

    // Initialize guided workflow features
    initGuidedWorkflow();

    // Wire up project management buttons
    initProjectButtons();

    // Check for saved projects, show welcome overlay or restore dialog
    await handleStartup();

    console.log('coOCR/HTR: Initialized');
}

/**
 * Startup handler: show welcome overlay for first-time users, or restore session
 */
async function handleStartup() {
    // Same breakpoint as layout.css: below it only the desktop note is visible,
    // and a modal would cover the note and act on a hidden editor.
    const narrow = window.matchMedia('(max-width: 768px)');
    if (narrow.matches) {
        narrow.addEventListener('change', handleStartup, { once: true });
        return;
    }

    const settings = storage.loadSettings() || {};
    const welcomeDismissed = settings.welcome_dismissed === true;
    const activeProjectId = storage.getActiveProjectId();

    let projects;
    try {
        projects = await storage.listProjects();
        storage.removeOrphanedCopies(projects);
    } catch {
        projects = [];
    }

    // If there's an active project, always offer to restore (existing behavior)
    if (activeProjectId && projects.length > 0) {
        await checkForProjects(projects, activeProjectId);
        return;
    }

    // Show welcome overlay on first visit or when not dismissed
    if (!welcomeDismissed) {
        await showWelcomeOverlay(projects);
        return;
    }

    // Dismissed but projects exist with no active one: show project list
    if (projects.length > 0) {
        await showProjectListDialog(projects);
    }
}

/**
 * Welcome overlay for first-time users
 */
async function showWelcomeOverlay(projects) {
    return new Promise((resolve) => {
        const dialog = document.createElement('dialog');
        dialog.className = 'confirm-dialog glass-panel welcome-overlay';

        const hasProjects = projects && projects.length > 0;

        dialog.innerHTML = `
            <div class="welcome-header">
                <img src="assets/logo-icon.png" alt="coOCR/HTR" class="welcome-logo">
                <div class="welcome-title-group">
                    <h2 class="welcome-title">${t('welcome.title')}</h2>
                    <p class="welcome-tagline">${t('welcome.tagline')}</p>
                </div>
            </div>
            <div class="dialog-body">
                <p class="welcome-description">${t('welcome.description')}</p>
                <p class="welcome-description welcome-notice">${t('welcome.notice')} <a href="https://github.com/DigitalHumanitiesCraft/co-ocr-htr/issues" target="_blank" rel="noopener">${t('welcome.noticeLink')}</a>.</p>

                <div class="welcome-workflow">
                    <div class="welcome-step"><span class="welcome-step-num">1</span><span>${t('welcome.step1')}</span></div>
                    <div class="welcome-step"><span class="welcome-step-num">2</span><span>${t('welcome.step2')}</span></div>
                    <div class="welcome-step"><span class="welcome-step-num">3</span><span>${t('welcome.step3')}</span></div>
                    <div class="welcome-step"><span class="welcome-step-num">4</span><span>${t('welcome.step4')}</span></div>
                    <div class="welcome-step"><span class="welcome-step-num">5</span><span>${t('welcome.step5')}</span></div>
                </div>

                <h3 class="welcome-actions-title">${t('welcome.getStarted')}</h3>
                <div class="welcome-actions-grid">
                    <button class="welcome-action-card" data-action="new-project">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
                            <line x1="12" y1="11" x2="12" y2="17"></line>
                            <line x1="9" y1="14" x2="15" y2="14"></line>
                        </svg>
                        <span class="welcome-action-label">${t('welcome.newProject')}</span>
                        <span class="welcome-action-hint">${t('welcome.newProjectHint')}</span>
                    </button>
                    <button class="welcome-action-card" data-action="load-demo" autofocus>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <circle cx="12" cy="12" r="10"></circle>
                            <polygon points="10 8 16 12 10 16 10 8"></polygon>
                        </svg>
                        <span class="welcome-action-label">${t('welcome.loadDemo')}</span>
                        <span class="welcome-action-hint">${t('welcome.loadDemoHint')}</span>
                    </button>
                    <button class="welcome-action-card" data-action="upload">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                            <polyline points="17 8 12 3 7 8"></polyline>
                            <line x1="12" y1="3" x2="12" y2="15"></line>
                        </svg>
                        <span class="welcome-action-label">${t('welcome.uploadFile')}</span>
                        <span class="welcome-action-hint">${t('welcome.uploadFileHint')}</span>
                    </button>
                    ${hasProjects ? `
                    <button class="welcome-action-card" data-action="open-projects">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
                        </svg>
                        <span class="welcome-action-label">${t('welcome.openProject')}</span>
                        <span class="welcome-action-hint">${t('welcome.openProjectHint', { count: projects.length })}</span>
                    </button>
                    ` : ''}
                </div>
            </div>
            <div class="welcome-footer">
                <label class="welcome-dismiss-label">
                    <input type="checkbox" id="welcomeDontShow">
                    <span>${t('welcome.dontShowAgain')}</span>
                </label>
                <button class="btn btn-secondary" data-action="close">${t('welcome.close')}</button>
            </div>
        `;

        const closeOverlay = () => {
            const checkbox = /** @type {HTMLInputElement} */ (dialog.querySelector('#welcomeDontShow'));
            if (checkbox?.checked) {
                storage.saveSettings({ welcome_dismissed: true });
            }
            dialog.close();
            dialog.remove();
            resolve();
        };

        dialog.addEventListener('click', async (e) => {
            if (!(e.target instanceof Element)) return;
            const action = e.target.closest('[data-action]')?.getAttribute('data-action');
            if (!action) return;

            if (action === 'new-project') {
                closeOverlay();
                await createNewProject();
            } else if (action === 'load-demo') {
                closeOverlay();
                const samples = await samplesService.getSamples();
                await loadDemo(samples[0]?.id);
            } else if (action === 'upload') {
                closeOverlay();
                uploadManager.openFilePicker('image');
            } else if (action === 'open-projects') {
                closeOverlay();
                await showProjectListDialog(projects);
            } else if (action === 'close') {
                closeOverlay();
            }
        });

        dialog.addEventListener('cancel', (e) => {
            e.preventDefault();
            closeOverlay();
        });

        document.body.appendChild(dialog);
        dialog.showModal();
    });
}

/**
 * Generate badge HTML for a sample based on its properties
 */
function generateSampleBadges(sample) {
    const badges = [];

    // OCR vs HTR badge (based on type)
    const isHandwritten = ['manuscript', 'letter', 'card'].includes(sample.type);
    if (isHandwritten) {
        badges.push('<span class="sample-badge sample-badge-htr">HTR</span>');
    } else {
        badges.push('<span class="sample-badge sample-badge-ocr">OCR</span>');
    }

    // IIIF badge
    if (sample.iiifManifest) {
        badges.push('<span class="sample-badge sample-badge-iiif">IIIF</span>');
    }

    // PAGE-XML badge
    const hasPageXml = sample.pageXml ||
        (sample.pages && sample.pages.some(p => p.pageXml));
    if (hasPageXml) {
        badges.push('<span class="sample-badge sample-badge-xml">XML</span>');
    }

    // Multi-page badge
    if (sample.pages && sample.pages.length > 1) {
        badges.push(`<span class="sample-badge sample-badge-pages">${sample.pages.length}S</span>`);
    }

    return badges.join('');
}

/**
 * Generate tooltip HTML for sample details
 */
function generateSampleTooltip(sample) {
    const details = [];

    if (sample.language) {
        details.push(`<dt>${t('dynamic.sampleLanguage')}</dt><dd>${escapeHtml(sample.language)}</dd>`);
    }
    if (sample.script) {
        details.push(`<dt>${t('dynamic.sampleScript')}</dt><dd>${escapeHtml(sample.script)}</dd>`);
    }

    // Type label
    const typeLabels = {
        print: t('dynamic.typePrint'),
        manuscript: t('dynamic.typeManuscript'),
        letter: t('dynamic.typeLetter'),
        card: t('dynamic.typeCard')
    };
    if (sample.type && typeLabels[sample.type]) {
        details.push(`<dt>${t('dynamic.sampleType')}</dt><dd>${typeLabels[sample.type]}</dd>`);
    }

    // Source
    if (sample.iiifManifest) {
        details.push(`<dt>${t('dynamic.sampleSource')}</dt><dd>${t('dynamic.sampleIiifExternal')}</dd>`);
    } else if (sample.pageXml || (sample.pages && sample.pages.some(p => p.pageXml))) {
        details.push(`<dt>${t('dynamic.sampleData')}</dt><dd>${t('dynamic.sampleWithTranscription')}</dd>`);
    } else {
        details.push(`<dt>${t('dynamic.sampleData')}</dt><dd>${t('dynamic.sampleImageOnly')}</dd>`);
    }

    return `<dl class="sample-info-tooltip">${details.join('')}</dl>`;
}

/**
 * Initialize upload dropdown menu with all load options
 */
async function initSamplesMenu() {
    const uploadBtn = document.getElementById('btnUpload');
    const uploadMenu = document.getElementById('uploadMenu');
    const uploadDropdown = uploadBtn?.closest('.upload-dropdown');
    const samplesBtn = document.getElementById('btnSamples');
    const samplesMenu = document.getElementById('samplesMenu');
    const btnIIIF = document.getElementById('btnIIIF');
    const btnUploadFile = document.getElementById('btnUploadFile');
    const btnUploadPageXML = document.getElementById('btnUploadPageXML');

    if (!uploadBtn || !uploadMenu) return;

    // Load samples manifest for submenu
    const samples = await samplesService.getSamples();

    // Populate samples submenu with badges
    if (samplesMenu && samples.length > 0) {
        samplesMenu.innerHTML = samples.map(sample => {
            const badges = generateSampleBadges(sample);
            const tooltip = generateSampleTooltip(sample);

            return `
            <button class="samples-menu-item" tabindex="0" data-sample-id="${escapeHtml(sample.id)}">
                <div class="sample-header">
                    <span class="sample-name">${escapeHtml(sample.name)}</span>
                    <span class="sample-badges">
                        ${badges}
                        <span class="sample-info">i${tooltip}</span>
                    </span>
                </div>
                <span class="sample-desc">${escapeHtml(sample.description)}</span>
            </button>
        `}).join('');
    }

    // Toggle upload menu
    uploadBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        uploadMenu.classList.toggle('visible');
        uploadDropdown?.classList.toggle('open');
        // Close samples menu when opening upload menu
        samplesMenu?.classList.remove('visible');
    });

    // Close menus on outside click
    document.addEventListener('click', () => {
        uploadMenu.classList.remove('visible');
        uploadDropdown?.classList.remove('open');
        samplesMenu?.classList.remove('visible');
    });

    // Upload Image button - trigger file input for images
    btnUploadFile?.addEventListener('click', (e) => {
        e.stopPropagation();
        uploadMenu.classList.remove('visible');
        uploadDropdown?.classList.remove('open');
        uploadManager.openFilePicker('image');
    });

    // Upload PAGE-XML button - trigger file input for XML
    btnUploadPageXML?.addEventListener('click', (e) => {
        e.stopPropagation();
        uploadMenu.classList.remove('visible');
        uploadDropdown?.classList.remove('open');
        uploadManager.openFilePicker('xml');
    });

    // Demo button - show samples submenu
    samplesBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        // Keep upload dropdown open state but show samples menu instead
        uploadMenu.classList.remove('visible');
        samplesMenu?.classList.add('visible');
    });

    // Empty viewer: the two entry points DESIGN-SYSTEM 6.1 asks for, opening the
    // same samples menu and IIIF dialog as the upload menu
    document.getElementById('emptyLoadDemo')?.addEventListener('click', (e) => {
        e.stopPropagation();
        uploadDropdown?.classList.add('open');
        uploadMenu.classList.remove('visible');
        samplesMenu?.classList.add('visible');
        samplesMenu?.querySelector('button')?.focus();
    });
    document.getElementById('emptyLoadIIIF')?.addEventListener('click', (e) => {
        e.stopPropagation();
        dialogManager.openDialog('iiif');
    });

    // IIIF button - open IIIF dialog
    btnIIIF?.addEventListener('click', (e) => {
        e.stopPropagation();
        uploadMenu.classList.remove('visible');
        uploadDropdown?.classList.remove('open');
        dialogManager.openDialog('iiif');
    });

    // Prevent samples menu from closing when clicking inside it
    samplesMenu?.addEventListener('click', async (e) => {
        e.stopPropagation();

        if (!(e.target instanceof Element)) return;
        const item = e.target.closest('.samples-menu-item');
        if (!item) return;

        const sampleId = item.getAttribute('data-sample-id');
        samplesMenu.classList.remove('visible');
        uploadDropdown?.classList.remove('open');

        await loadDemo(sampleId);
    });
}

async function loadDemo(sampleId) {
    try {
        dialogManager.showToast(t('toast.loadingSample'), 'info');
        const sample = await samplesService.loadSample(sampleId);

        show('demoIndicator');

        dialogManager.showToast(t('toast.loadedSample', { name: sample.name }), 'success');
    } catch (error) {
        console.error('Failed to load sample:', error);
        dialogManager.showToast(t('toast.sampleFailed', { message: error.message }), 'error');
    }
}

/**
 * Initialize guided workflow features: the workflow stepper follows app state.
 * Guidance for an empty panel lives in that panel's empty state.
 */
function initGuidedWorkflow() {
    // Workflow stepper state management
    const stepper = document.getElementById('workflowStepper');
    if (!stepper) return;

    // Listen to state changes and update stepper
    // imageChanged also follows a restored session and a page switch, where the
    // text is already there. Both events therefore read the state.
    appState.addEventListener('imageChanged', syncWorkflowStepper);
    appState.addEventListener('documentLoaded', syncWorkflowStepper);

    appState.addEventListener('transcriptionComplete', () => {
        updateWorkflowStep(2, 'completed');
        updateWorkflowStep(3, 'active');
    });

    appState.addEventListener('descriptionComplete', () => {
        updateWorkflowStep(3, 'completed');
        updateWorkflowStep(4, 'active');
    });

    appState.addEventListener('validationComplete', () => {
        if (appState.getState().validation.llmJudge?.error) {
            updateWorkflowStep(5, '');
            updateWorkflowStep(4, 'active');
            return;
        }
        updateWorkflowStep(4, 'completed');
        updateWorkflowStep(5, 'active');
    });

    appState.addEventListener('sessionCleared', () => {
        for (let step = 1; step <= 5; step++) {
            updateWorkflowStep(step, step === 1 ? 'active' : '');
        }
    });
}

/** Derive the steps from the page on screen. */
function syncWorkflowStepper() {
    const { image, transcription, description, validation } = appState.getState();
    const transcribed = hasText(transcription);
    if (!image.url && !transcribed) return;

    for (let step = 2; step <= 5; step++) updateWorkflowStep(step, '');
    updateWorkflowStep(1, 'completed');
    if (!transcribed) {
        updateWorkflowStep(2, 'active');
        return;
    }
    if (description.raw) updateWorkflowStep(3, 'completed');
    const validated = validation.status === 'complete';
    if (validated && !validation.llmJudge?.error) updateWorkflowStep(5, 'active');
    else updateWorkflowStep(validated || description.raw ? 4 : 3, 'active');
}

/**
 * After a PAGE-XML export, name the lines written without Coords. The export
 * invents no geometry, so such a file is not schema-valid and tools like
 * Transkribus may reject it.
 */
function warnMissingGeometry() {
    const lines = exportService.linesWithoutGeometry();
    if (lines.length === 0) return;
    const total = appState.getState().transcription.segments?.length || lines.length;
    const message = lines.length >= total
        ? t('toast.pageXmlNoGeometry')
        : t('toast.pageXmlMissingGeometry', { count: lines.length, lines: lines.join(', ') });
    dialogManager.showToast(message, 'warning', 12000);
}

function updateWorkflowStep(stepNum, state) {
    const step = document.querySelector(`.workflow-step[data-step="${stepNum}"]`);
    if (!step) return;

    // Remove all states
    step.classList.remove('active', 'completed');

    // Add new state
    if (state === 'active' || state === 'completed') {
        step.classList.add(state);
    }

    // Mark all previous steps as completed if this step is active
    if (state === 'active') {
        for (let i = 1; i < stepNum; i++) {
            const prevStep = document.querySelector(`.workflow-step[data-step="${i}"]`);
            // Describing is optional, so a later step says nothing about it
            if (i === 3 && !appState.getState().description?.raw) {
                prevStep?.classList.remove('active');
                continue;
            }
            if (prevStep && !prevStep.classList.contains('completed')) {
                prevStep.classList.remove('active');
                prevStep.classList.add('completed');
            }
        }
    }
}

/**
 * Initialize language switcher toggle
 */
function initLanguageSwitcher() {
    const toggle = document.getElementById('langToggle');
    const label = document.getElementById('langToggleLabel');
    if (!toggle || !label) return;

    // Set initial label
    label.textContent = i18n.getLang().toUpperCase();

    toggle.addEventListener('click', async () => {
        const newLang = i18n.getLang() === 'en' ? 'de' : 'en';
        await i18n.setLang(newLang);
        label.textContent = newLang.toUpperCase();
    });
}

// Start application when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
} else {
    initApp();
}
