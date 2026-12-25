import { t } from '../services/i18n.js';
import { appState } from '../state.js';
import { getById, select, selectAll, show, hide } from '../utils/dom.js';

export class ExportDialog {
    constructor(manager) {
        this.manager = manager;
    }

    bind(dialog) {
        if (!dialog) return;
        this.dialog = dialog;

        const downloadBtn = select('#downloadExport', dialog);
        dialog.addEventListener('change', event => {
            if (event.target.name === 'exportFormat') this.renderPageAssignments(true);
        });
        if (downloadBtn) {
            downloadBtn.addEventListener('click', () => this.handleExport());
        }

        // Export scope toggle buttons
        const scopeBtns = selectAll('.export-scope-btns .btn', dialog);
        scopeBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                scopeBtns.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
            });
        });
    }

    prepare() {
        this.renderPageAssignments(false);
        const scopeSection = getById('exportScope');
        const scopeHint = getById('exportScopeHint');

        if (appState.isMultiPage()) {
            const pageCount = appState.getPageCount();
            // The currently edited page only enters pageTranscriptions on save.
            const { pages, currentPageIndex, transcription, pageTranscriptions } = appState.data;
            const transcribedCount = pages.filter((page, index) => {
                const record = index === currentPageIndex ? transcription : pageTranscriptions[page.id];
                return record?.raw?.trim() || record?.segments?.length;
            }).length;

            show(scopeSection);
            if (scopeHint) {
                scopeHint.textContent = t('dynamic.transcriptionPageCount', { transcribed: transcribedCount, total: pageCount });
            }
        } else {
            hide(scopeSection);
        }
    }

    renderPageAssignments(reveal) {
        const section = getById('pageAssignments');
        const rows = getById('pageAssignmentRows');
        const error = getById('pageAssignmentError');
        const { transcription } = appState.getState();
        const regions = transcription.pageRegions || [];
        rows.replaceChildren();
        error.textContent = '';
        section.hidden = true;
        if (regions.length < 2 || !this.dialog.querySelector('input[value="xml"]:checked')) return;

        const names = new Map(regions.map((region, index) => [
            region.id, t('dialog.export.assignRegion', { number: index + 1 })
        ]));
        const starts = new Map();
        for (const line of transcription.segments) {
            if (line.regionId && line.text && !starts.has(line.regionId)) starts.set(line.regionId, line.text);
        }
        let preceding = regions[0].id;
        transcription.segments.forEach((segment, index) => {
            if (segment.regionId) preceding = segment.regionId;
            if (segment.regionId || segment.id) return;
            const label = document.createElement('label');
            const excerpt = segment.text.slice(0, 80) + (segment.text.length > 80 ? '…' : '');
            label.textContent = t('dialog.export.assignLine', { line: index + 1 }) + '  ' + excerpt;
            const field = document.createElement('select');
            field.className = 'form-input';
            const preview = document.createElement('p');
            preview.id = `pageRegionStart-${index}`;
            preview.className = 'form-help';
            const fallback = preceding;
            const showStart = () => {
                const id = field.value || fallback;
                const text = starts.get(id);
                preview.textContent = t('dialog.export.assignId', { id });
                if (text) preview.textContent += ' — ' + t('dialog.export.assignStart', {
                    text: text.slice(0, 40) + (text.length > 40 ? '…' : '')
                });
            };
            field.setAttribute('aria-describedby', 'pageAssignmentsHint ' + preview.id);
            field.add(new Option(t('dialog.export.assignAuto', { region: names.get(preceding) }), ''));
            for (const region of regions) {
                field.add(new Option([names.get(region.id), region.regionType, region.id].filter(Boolean).join(', '), region.id));
            }
            field.value = segment.assignedRegionId || '';
            showStart();
            field.addEventListener('change', async () => {
                showStart();
                error.textContent = '';
                try {
                    // A pending transcription may have replaced the page during selection.
                    const state = appState.getState();
                    if (state.transcription.segments[index] !== segment || !state.project.id) {
                        throw new Error('No matching project line');
                    }
                    appState.assignPageRegion(index, field.value);
                    await appState.saveSessionNow();
                } catch {
                    error.textContent = t('dialog.export.assignError');
                    error.scrollIntoView({ block: 'nearest' });
                }
            });
            label.append(field);
            rows.append(label, preview);
        });
        section.hidden = !rows.childElementCount;
        if (reveal && !section.hidden) {
            this.dialog.querySelector('input[value="xml"]').closest('label').scrollIntoView({ block: 'start' });
            section.scrollIntoView({ block: 'nearest' });
        }
    }

    handleExport() {
        const format = this.dialog.querySelector('input[name="exportFormat"]:checked')?.getAttribute('value') || 'txt';
        const includeValidation = getById('exportIncludeValidation', HTMLInputElement)?.checked ?? true;
        const includeMetadata = getById('exportIncludeMetadata', HTMLInputElement)?.checked ?? false;

        const scopeBtn = this.dialog.querySelector('.export-scope-btns .btn.active');
        const scope = appState.isMultiPage() && scopeBtn?.dataset.scope === 'all' ? 'all' : 'current';
        document.dispatchEvent(new CustomEvent('exportRequested', {
            detail: { format, includeValidation, includeMetadata, scope }
        }));
        this.manager.closeDialog('export');
    }
}
