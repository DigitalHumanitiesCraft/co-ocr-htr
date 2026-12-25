import { emptyDescription, emptyTranscription, readPage, validationData } from './pageData.js';

export function documentData() {
  return {
    document: { id: null, filename: '', mimeType: '', dataUrl: '', width: 0, height: 0 },
    image: { url: '', width: 0, height: 0 },
    regions: [],
    transcription: emptyTranscription(),
    description: emptyDescription(),
    validation: validationData(null),
    corrections: [], // Preserve records from older projects.
    pages: [],
    currentPageIndex: 0,
    pageTranscriptions: {},
    pageDescriptions: {},
    batchTranscriptions: [],
    batchDescriptions: [],
    batchValidations: []
  };
}

export function initialState() {
  return {
    ...documentData(),
    project: { id: null, name: '' },
    batch: {
      operation: null,
      status: 'idle',
      currentIndex: 0,
      total: 0,
      successCount: 0,
      errorCount: 0,
      abortRequested: false
    },
    ui: {
      zoom: 100,
      selectedLine: null,
      isLoading: false,
      loadingMessage: '',
      activeDialog: null,
      error: null
    },
    context: null,
    transcriptionRulesMarkdown: '',
    meta: {
      createdAt: null,
      updatedAt: null
    }
  };
}

// Images live separately in IndexedDB. UI and in-progress operations are transient.
function withoutImage({ dataUrl: _image, ...record }) {
  return record;
}

export function sessionRecord(data) {
  return {
    document: withoutImage(data.document),
    transcription: data.transcription,
    description: data.description,
    pageDescriptions: data.pageDescriptions,
    batchDescriptions: data.batchDescriptions,
    validation: data.validation,
    corrections: data.corrections,
    regions: data.regions,
    context: data.context || null,
    meta: data.meta,
    pages: data.pages.map(withoutImage),
    currentPageIndex: data.currentPageIndex,
    pageTranscriptions: data.pageTranscriptions,
    batchTranscriptions: data.batchTranscriptions,
    batchValidations: data.batchValidations
  };
}

export function restoreSessionData(project, session, images) {
  const data = initialState();
  data.project = { id: project.id, name: project.name };
  data.transcriptionRulesMarkdown = migrateTranscriptionRules(project.rules?.transcription).markdown;
  if (!session) return data;

  for (const key of ['pageTranscriptions', 'pageDescriptions', 'batchTranscriptions',
    'batchDescriptions', 'batchValidations', 'corrections', 'context']) {
    data[key] = session[key] ?? data[key];
  }
  Object.assign(data.meta, session.meta);
  data.pages = (session.pages || []).map(page => ({
    ...page, dataUrl: images[page.id] || page.dataUrl || ''
  }));
  if (data.pages.length) {
    // Page IDs survive reordering. Legacy snapshots may only have a position.
    const id = session.document?.id;
    const byId = id ? data.pages.findIndex(page => page.id === id) : -1;
    const index = session.currentPageIndex;
    const validIndex = Number.isInteger(index) && index >= 0 && index < data.pages.length;
    data.currentPageIndex = byId >= 0 ? byId : (validIndex ? index : 0);
    Object.assign(data, readPage(data, data.currentPageIndex));

    // An orphaned editor snapshot must never overwrite another page on the next save.
    if (id ? byId < 0 : !validIndex && data.pages.length > 1) return data;
  }

  // The active editor snapshot can contain edits absent from older per-page records.
  for (const key of ['document', 'transcription', 'description', 'validation']) {
    Object.assign(data[key], session[key]);
  }
  if (session.regions) data.regions = session.regions;
  const currentPage = data.pages[data.currentPageIndex];
  if (currentPage) data.document.id = currentPage.id;
  const { id, width, height } = data.document;
  data.document.dataUrl = currentPage?.dataUrl || images[id] || data.document.dataUrl;
  data.image = { url: data.document.dataUrl, width, height };
  return data;
}

/**
 * Migrate old structured transcription rules to the Markdown format.
 * Old format: { scriptType, language, period, paleographicHints, specialCharacters }
 * New format: { markdown: string }
 * @param {object|null|undefined} transcription
 * @returns {{ markdown: string }}
 */
export function migrateTranscriptionRules(transcription) {
  if (typeof transcription?.markdown === 'string') return transcription;
  if (transcription && typeof transcription === 'object') {
    const parts = [];
    if (transcription.scriptType) parts.push(`## Script Type\n${transcription.scriptType}`);
    if (transcription.language) parts.push(`## Language\n${transcription.language}`);
    if (transcription.period) parts.push(`## Period\n${transcription.period}`);
    if (transcription.paleographicHints) parts.push(`## Paleographic Hints\n${transcription.paleographicHints}`);
    if (transcription.specialCharacters) parts.push(`## Special Characters\n${transcription.specialCharacters}`);
    return { markdown: parts.join('\n\n') };
  }
  return { markdown: '' };
}
