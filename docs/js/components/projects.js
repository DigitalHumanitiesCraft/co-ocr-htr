import { storage } from '../services/storage.js';
import { appState, migrateTranscriptionRules } from '../state.js';
import { i18n, t } from '../services/i18n.js';
import { escapeHtml } from '../utils/textFormatting.js';
import { dialogManager } from './dialogs.js';

async function restoreProject(id, message) {
    try {
        if (await appState.restoreSession(id)) {
            dialogManager.showToast(t(message), 'success');
            return;
        }
    } catch (error) {
        console.error('Project restore failed:', error);
    }
    dialogManager.showToast(t('toast.projectsLoadFailed'), 'error');
}

/**
 * Check for saved projects and offer to restore
 */
export async function checkForProjects(projects, activeProjectId) {
    if (storage.hasPendingSession(activeProjectId)) {
        await storage.loadSession(activeProjectId);
        projects = await storage.listProjects();
    }

    // If there's an active project, offer to resume it
    if (activeProjectId) {
        const activeProject = projects.find(p => p.id === activeProjectId);
        if (activeProject) {
            const timeDisplay = formatSessionTime(new Date(activeProject.updatedAt));
            const messageHtml = `
                <div class="session-info">
                    <div class="session-info-row">
                        <span class="session-label">${t('dynamic.project')}</span>
                        <span class="session-value session-filename">${escapeHtml(activeProject.name)}</span>
                    </div>
                    <div class="session-info-row">
                        <span class="session-label">${t('dynamic.saved')}</span>
                        <span class="session-value">${timeDisplay}</span>
                    </div>
                    ${activeProject.filename ? `<div class="session-info-row">
                        <span class="session-label">${t('dynamic.document')}</span>
                        <span class="session-value">${escapeHtml(activeProject.filename)}</span>
                    </div>` : ''}
                    <div class="session-info-row">
                        <span class="session-label">${t('dynamic.pages')}</span>
                        <span class="session-value">${activeProject.pageCount || 0}</span>
                    </div>
                    <div class="session-info-row">
                        <span class="session-label">${t('dynamic.statusLabel')}</span>
                        <span class="session-value ${activeProject.hasTranscription ? 'has-transcription' : 'status-neutral'}">
                            ${activeProject.hasTranscription ? t('dynamic.withTranscription') : t('dynamic.withoutTranscription')}
                        </span>
                    </div>
                </div>
            `;

            const shouldRestore = await dialogManager.showConfirm(
                t('confirm.restoreSession'),
                messageHtml,
                t('confirm.restore'),
                projects.length > 1 ? t('confirm.showProjects') : t('confirm.startFresh'),
                { icon: 'restore', html: true }
            );

            if (shouldRestore) {
                await restoreProject(activeProjectId, 'toast.projectRestored');
                return;
            }

            // If multiple projects exist, show the project list
            if (projects.length > 1) {
                await showProjectListDialog(projects);
                return;
            }

            // Single project, user chose "Start new" -- clear and start fresh
            storage.clearActiveProjectId();
            return;
        }
    }

    // No active project but projects exist -- show project list
    await showProjectListDialog(projects);
}

/**
 * Create a new project with user input
 */
export async function createNewProject() {
    const name = await dialogManager.showPrompt(
        t('dynamic.createNewProject'),
        t('dynamic.enterProjectName'),
        t('dynamic.newProject'),
        t('dynamic.create'),
        t('dialog.cancel'),
        {
            icon: 'question',
            hint: t('dynamic.nameHint'),
            maxLength: 100,
            validate: (value) => value.length > 0 && value.length <= 100
        }
    );

    if (!name) return; // User cancelled

    try {
        // Start a truly fresh project context (save + reset + create)
        await appState.ensureProject(name);

        dialogManager.showToast(t('toast.projectCreated', { name }), 'success');
    } catch (error) {
        console.error('[Main] Create project failed:', error);
        dialogManager.showToast(t('toast.projectCreateFailed'), 'error');
    }
}

/**
 * Show the project list dialog
 * @param {Array} projects
 */
export async function showProjectListDialog(projects) {
    return new Promise((resolve) => {
        const dialog = document.createElement('dialog');
        dialog.className = 'confirm-dialog glass-panel';
        dialog.style.maxWidth = '480px';
        dialog.style.width = '90vw';

        const projectCards = projects.map(p => {
            const time = formatSessionTime(new Date(p.updatedAt));
            const name = p.name || p.filename || 'Unnamed';
            const pc = p.pageCount || 0;
            return `
                <div class="project-card" data-project-id="${escapeHtml(p.id)}" tabindex="0">
                    <div class="project-card-header">
                        <span class="project-card-name">${escapeHtml(name)}</span>
                        <div class="project-card-actions">
                            <button class="project-rules-btn icon-btn" data-rules="${escapeHtml(p.id)}" title="${t('dynamic.rules')}">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="14" height="14">
                                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                                    <polyline points="14 2 14 8 20 8"></polyline>
                                    <line x1="16" y1="13" x2="8" y2="13"></line>
                                    <line x1="16" y1="17" x2="8" y2="17"></line>
                                    <polyline points="10 9 9 9 8 9"></polyline>
                                </svg>
                            </button>
                            <button class="project-rename-btn icon-btn" data-rename="${escapeHtml(p.id)}" title="${t('dynamic.rename')}">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="14" height="14">
                                    <path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"></path>
                                </svg>
                            </button>
                            <button class="project-delete-btn icon-btn" data-delete="${escapeHtml(p.id)}" title="${t('dynamic.delete')}">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="14" height="14">
                                    <polyline points="3 6 5 6 21 6"></polyline>
                                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                                </svg>
                            </button>
                        </div>
                    </div>
                    <div class="project-card-meta">
                        ${p.filename ? `<span>${escapeHtml(p.filename)}</span>` : ''}
                        <span>${t('dynamic.pagesCount', { count: pc })}</span>
                        <span>${time}</span>
                        <span class="${p.hasTranscription ? 'has-transcription' : 'status-neutral'}">${p.hasTranscription ? t('dynamic.transcribed') : t('dynamic.withoutTranscription')}</span>
                    </div>
                </div>
            `;
        }).join('');

        dialog.innerHTML = `
            <div class="dialog-header">
                <h3>${t('dialog.projects.title')}</h3>
            </div>
            <div class="dialog-body" style="max-height: 50vh; overflow-y: auto;">
                <div class="project-list">
                    ${projectCards}
                </div>
            </div>
            <div class="dialog-actions">
                <button class="btn btn-ghost" data-action="new">${t('dialog.projects.newProject')}</button>
                <button class="btn btn-ghost" data-action="cancel">${t('dialog.cancel')}</button>
            </div>
        `;

        // Handle project card click (load project)
        dialog.addEventListener('click', async (e) => {
            if (!(e.target instanceof Element)) return;
            const card = e.target.closest('.project-card');
            const renameBtn = e.target.closest('.project-rename-btn');
            const deleteBtn = e.target.closest('.project-delete-btn');
            const rulesBtn = e.target.closest('.project-rules-btn');

            if (rulesBtn) {
                e.stopPropagation();
                const projectId = rulesBtn.getAttribute('data-rules');
                await showProjectRulesDialog(projectId);
                return;
            }

            if (deleteBtn) {
                e.stopPropagation();
                const projectId = deleteBtn.getAttribute('data-delete');
                const projectCard = deleteBtn.closest('.project-card');
                const projectName = projectCard?.querySelector('.project-card-name')?.textContent || 'this project';

                const confirmed = await dialogManager.showConfirm(
                    t('confirm.deleteProject'),
                    t('confirm.deleteProjectAll', { name: escapeHtml(projectName) }),
                    t('dynamic.delete'),
                    t('dialog.cancel'),
                    { icon: 'warning' }
                );

                if (confirmed) {
                    try {
                        await appState.deleteProject(projectId);
                    } catch {
                        dialogManager.showToast(t('toast.deletionError'), 'error');
                        return;
                    }
                    projectCard.remove();
                    // If no more projects, close dialog
                    if (dialog.querySelectorAll('.project-card').length === 0) {
                        dialog.close();
                        dialog.remove();
                        resolve();
                    }
                }
                return;
            }

            if (renameBtn) {
                e.stopPropagation();
                const projectId = renameBtn.getAttribute('data-rename');
                const projectCard = renameBtn.closest('.project-card');
                const currentName = projectCard?.querySelector('.project-card-name')?.textContent || '';

                const newName = await dialogManager.showPrompt(
                    t('dynamic.renameProject'),
                    t('dynamic.enterNewName'),
                    currentName,
                    t('dynamic.rename'),
                    t('dialog.cancel'),
                    {
                        maxLength: 100,
                        validate: (value) => value.length > 0 && value.length <= 100
                    }
                );

                if (newName) {
                    try {
                        await storage.renameProject(projectId, newName);
                    } catch {
                        dialogManager.showToast(t('toast.saveFailed'), 'error');
                        return;
                    }
                    if (appState.data.project.id === projectId) {
                        appState.data.project.name = newName;
                        updateProjectDisplay();
                    }
                    const nameEl = projectCard?.querySelector('.project-card-name');
                    if (nameEl) nameEl.textContent = newName;
                }
                return;
            }

            if (card && !renameBtn && !deleteBtn) {
                const projectId = card.getAttribute('data-project-id');
                dialog.close();
                dialog.remove();
                await restoreProject(projectId, 'toast.projectLoaded');
                resolve();
                return;
            }

            if (!(e.target instanceof HTMLElement)) return;
            const action = e.target.dataset.action;
            if (action === 'new') {
                dialog.close();
                dialog.remove();
                await createNewProject();
                resolve();
            } else if (action === 'cancel') {
                dialog.close();
                dialog.remove();
                resolve();
            }
        });

        // Handle escape
        dialog.addEventListener('cancel', (e) => {
            e.preventDefault();
            dialog.close();
            dialog.remove();
            resolve();
        });

        document.body.appendChild(dialog);
        dialog.showModal();
    });
}

/**
 * Render simple Markdown to HTML (no external dependencies).
 * Supports: h2, h3, bold, italic, inline code, unordered lists, paragraphs.
 * @param {string} md
 * @returns {string} HTML string
 */
function renderSimpleMarkdown(md) {
    const escaped = escapeHtml(md);

    const lines = escaped.split('\n');
    const html = [];
    let inList = false;

    for (const line of lines) {
        if (line.startsWith('### ')) {
            if (inList) { html.push('</ul>'); inList = false; }
            html.push(`<h3>${line.slice(4)}</h3>`);
        } else if (line.startsWith('## ')) {
            if (inList) { html.push('</ul>'); inList = false; }
            html.push(`<h2>${line.slice(3)}</h2>`);
        } else if (/^- /.test(line)) {
            if (!inList) { html.push('<ul>'); inList = true; }
            html.push(`<li>${line.slice(2)}</li>`);
        } else if (line.trim() === '') {
            if (inList) { html.push('</ul>'); inList = false; }
        } else {
            if (inList) { html.push('</ul>'); inList = false; }
            html.push(`<p>${line}</p>`);
        }
    }
    if (inList) html.push('</ul>');

    return html.join('\n')
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*(.+?)\*/g, '<em>$1</em>')
        .replace(/`(.+?)`/g, '<code>$1</code>');
}

/**
 * Show project rules dialog for a specific project
 * @param {string} projectId
 */
async function showProjectRulesDialog(projectId) {
    const project = await storage.getProject(projectId);
    if (!project) return;

    // Only the Markdown transcription rules reach the prompts. Older projects may
    // still carry editionModel, xmlSchema and validation settings; they load but
    // are no longer offered, and saving the dialog drops them.
    const rules = project.rules || {};
    const transcription = migrateTranscriptionRules(rules.transcription);

    const dialog = document.createElement('dialog');
    dialog.className = 'confirm-dialog glass-panel';
    dialog.style.maxWidth = '560px';
    dialog.style.width = '90vw';

    dialog.innerHTML = `
        <div class="dialog-header">
            <h3>${t('dialog.rules.title')}: ${escapeHtml(project.name || 'Project')}</h3>
        </div>
        <div class="dialog-body" style="max-height: 60vh; overflow-y: auto;">
            <p class="dialog-subtitle">${t('dialog.rules.subtitle')}</p>

            <fieldset class="form-fieldset">
                <legend>
                    ${t('dialog.rules.transcription')}
                    <button type="button" class="btn btn-ghost btn-xs" data-action="upload-md">${t('dialog.rules.uploadMd')}</button>
                    <button type="button" class="btn btn-ghost btn-xs" data-action="toggle-preview">${t('dialog.rules.preview')}</button>
                </legend>
                <p class="text-secondary" style="font-size: var(--text-xs); margin-bottom: var(--space-2);">
                    ${t('dialog.rules.markdownHint')}
                </p>
                <textarea id="rulesTranscriptionMd" class="form-control" rows="12"
                    placeholder="${t('dialog.rules.markdownPlaceholder')}">${escapeHtml(transcription.markdown || '')}</textarea>
                <div id="rulesTranscriptionPreview" class="markdown-preview" style="display: none;"></div>
            </fieldset>
        </div>
        <div class="dialog-actions">
            <button class="btn btn-ghost" data-action="export">${t('dialog.rules.exportRules')}</button>
            <button class="btn btn-ghost" data-action="import">${t('dialog.rules.importRules')}</button>
            <span style="flex:1"></span>
            <button class="btn btn-ghost" data-action="cancel">${t('dialog.cancel')}</button>
            <button class="btn btn-primary" data-action="save">${t('dialog.rules.saveRules')}</button>
        </div>
    `;

    // Hidden file input for JSON import
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.json';
    fileInput.style.display = 'none';
    dialog.appendChild(fileInput);

    // Hidden file input for Markdown upload
    const mdFileInput = document.createElement('input');
    mdFileInput.type = 'file';
    mdFileInput.accept = '.md,.txt,.markdown';
    mdFileInput.style.display = 'none';
    dialog.appendChild(mdFileInput);

    const textarea = /** @type {HTMLTextAreaElement} */ (dialog.querySelector('#rulesTranscriptionMd'));
    const preview = /** @type {HTMLDivElement} */ (dialog.querySelector('#rulesTranscriptionPreview'));
    const collectRules = () => ({
        transcription: {
            markdown: textarea.value.trim()
        }
    });

    dialog.addEventListener('click', async (e) => {
        if (!(e.target instanceof HTMLElement)) return;
        const action = e.target.dataset.action;
        if (!action) return;

        if (action === 'save') {
            const newRules = collectRules();
            await storage.updateProjectRules(projectId, newRules);
            if (projectId === appState.data.project.id) {
                appState.data.transcriptionRulesMarkdown = newRules.transcription.markdown;
            }
            dialogManager.showToast(t('dialog.rules.rulesSaved'), 'success');
            dialog.close();
            dialog.remove();
        } else if (action === 'export') {
            const currentRules = collectRules();
            const blob = new Blob([JSON.stringify(currentRules, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${(project.name || 'project').replace(/[^a-zA-Z0-9-_]/g, '_')}-rules.json`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 5000);
        } else if (action === 'import') {
            fileInput.click();
        } else if (action === 'upload-md') {
            mdFileInput.click();
        } else if (action === 'toggle-preview') {
            const toggleBtn = e.target;
            if (preview.style.display === 'none') {
                preview.innerHTML = renderSimpleMarkdown(textarea.value);
                preview.style.display = 'block';
                textarea.style.display = 'none';
                toggleBtn.textContent = t('dialog.rules.edit');
            } else {
                preview.style.display = 'none';
                textarea.style.display = 'block';
                toggleBtn.textContent = t('dialog.rules.preview');
            }
        } else if (action === 'cancel') {
            dialog.close();
            dialog.remove();
        }
    });

    fileInput.addEventListener('change', async () => {
        const file = fileInput.files?.[0];
        if (!file) return;
        try {
            const text = await file.text();
            const imported = JSON.parse(text);
            // Older rule files may also carry editionModel, xmlSchema and validation;
            // only the transcription rules are taken over
            if (imported.transcription) {
                const migrated = migrateTranscriptionRules(imported.transcription);
                textarea.value = migrated.markdown;
            }
            dialogManager.showToast(t('dialog.rules.importSuccess'), 'success');
        } catch (err) {
            dialogManager.showToast(t('dialog.rules.importFailed', { message: err.message }), 'error');
        }
        fileInput.value = '';
    });

    mdFileInput.addEventListener('change', async () => {
        const file = mdFileInput.files?.[0];
        if (!file) return;
        const text = await file.text();
        textarea.value = text;
        dialogManager.showToast(t('dialog.rules.mdImported'), 'success');
        mdFileInput.value = '';
    });

    dialog.addEventListener('cancel', (e) => {
        e.preventDefault();
        dialog.close();
        dialog.remove();
    });

    document.body.appendChild(dialog);
    dialog.showModal();
}

/**
 * Update project name display in header
 */
function updateProjectDisplay() {
    const headerDocInfo = document.getElementById('headerDocInfo');
    const headerFilename = document.getElementById('headerFilename');
    if (headerDocInfo && headerFilename) {
        headerFilename.textContent = appState.data.project.name || '';
        headerDocInfo.hidden = !appState.data.project.name;
    }
}

// Listen for project changes to update header display
appState.addEventListener('projectChanged', updateProjectDisplay);

/**
 * Open the project list dialog (callable from UI buttons)
 */
async function openProjectList() {
    // Flush pending session data so project metadata is current
    try {
        await appState.saveSessionNow();
    } catch (error) {
        console.warn('[Main] Could not save session before opening project list:', error);
        dialogManager.showToast(t(error.name === 'SessionConflictError' ? 'toast.sessionConflict' : 'toast.saveFailed'), 'error');
        return;
    }

    let projects;
    try {
        projects = await storage.listProjects();
    } catch {
        dialogManager.showToast(t('toast.projectsLoadFailed'), 'error');
        return;
    }

    if (projects.length === 0) {
        dialogManager.showToast(t('toast.noProjectsYet'), 'info');
        return;
    }

    await showProjectListDialog(projects);
}

// Wire up project list buttons after DOM is ready
export function initProjectButtons() {
    const btnProjects = document.getElementById('btnProjects');
    if (btnProjects) {
        btnProjects.addEventListener('click', () => openProjectList());
    }

    const headerDocInfo = document.getElementById('headerDocInfo');
    if (headerDocInfo) {
        headerDocInfo.addEventListener('click', () => openProjectList());
    }
}

/**
 * Format session timestamp - relative for recent, absolute date for older
 */
function formatSessionTime(date) {
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    // Recent: relative time
    if (diffMins < 1) return t('dynamic.justNow');
    if (diffMins < 60) return t('dynamic.minutesAgo', { count: diffMins });
    if (diffHours < 24) return t('dynamic.hoursAgo', { count: diffHours });
    if (diffDays < 7) return t('dynamic.daysAgo', { count: diffDays });

    // Older: show date in locale format
    const locale = i18n.getLang() === 'de' ? 'de-DE' : 'en-US';
    return date.toLocaleDateString(locale, {
        day: 'numeric',
        month: 'long',
        year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined
    });
}
