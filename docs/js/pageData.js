import { alignLines } from './utils/lineAlign.js';

export function emptyTranscription() {
  return {
    id: null,
    provider: '',
    model: '',
    raw: '',
    segments: [],
    columns: [],
    lines: [],
    pageImage: null,
    pageRegions: [],
    readingOrder: []
  };
}

export function hasText(transcription) {
  return Boolean(transcription?.raw?.trim() || transcription?.segments?.length);
}

export function emptyDescription() {
  return { id: null, provider: 'gemini', model: '', customPrompt: '', raw: '', timestamp: null };
}

export function validationData(results) {
  const pipeline = normalizePipeline(results?.pipeline || results?.llmJudge?.pipeline);
  return {
    status: results ? 'complete' : 'idle',
    rules: results?.rules || [],
    llmJudge: results?.llmJudge ? { ...results.llmJudge, pipeline } : null,
    summary: results?.summary || null,
    timestamp: results?.timestamp || null,
    customPrompt: results?.customPrompt || '',
    pipeline
  };
}

// Older projects stored stage status as a string.
function normalizePipeline(pipeline) {
  if (!pipeline || typeof pipeline !== 'object') return null;

  const normalizeStage = (stage) => {
    if (typeof stage === 'string') {
      return { status: stage };
    }
    if (stage && typeof stage === 'object' && typeof stage.status === 'string') {
      const normalized = { status: stage.status };
      if (typeof stage.duration === 'number' && Number.isFinite(stage.duration)) {
        normalized.duration = stage.duration;
      }
      if (typeof stage.reason === 'string' && stage.reason.trim()) {
        normalized.reason = stage.reason;
      }
      return normalized;
    }
    return { status: 'skipped' };
  };

  const normalized = {
    stage2: normalizeStage(pipeline.stage2),
    stage3: normalizeStage(pipeline.stage3)
  };
  if (typeof pipeline.duration === 'number' && Number.isFinite(pipeline.duration)) {
    normalized.duration = pipeline.duration;
  }
  return normalized;
}

// The editor derives table lines on load. Store the source columns and cells only.
export function pageRecord(transcription, regions = transcription.regions) {
  const { lines: _lines, ...record } = transcription;
  return { ...record, regions: regions || [] };
}

// Older batch records may identify pages only by index.
export function belongsToPage(entry, pageId, index) {
  return entry.pageId ? entry.pageId === pageId : entry.pageIndex === index;
}

// Navigation and ZIP export must interpret incomplete and legacy records identically.
export function readPage(state, index) {
  const page = state.pages[index];
  const { id, filename, dataUrl, width, height } = page;
  const { regions = [], ...saved } = state.pageTranscriptions?.[id] || {};
  const transcription = { ...emptyTranscription(), ...saved };
  transcription.lines = segmentsToLines(transcription.segments, transcription.columns);
  const review = state.batchValidations?.find(entry => belongsToPage(entry, id, index));
  return {
    document: { id, filename, dataUrl, width, height, mimeType: page.mimeType || 'image/jpeg' },
    image: { url: dataUrl, width, height },
    transcription,
    regions,
    validation: validationData(review?.success ? review.validation : null),
    description: { ...emptyDescription(), ...state.pageDescriptions?.[id] }
  };
}

export function segmentsToLines(segments, sourceColumns = []) {
  if (!segments?.length) return [];
  const columns = sourceColumns?.length ? sourceColumns : [{ id: 'text', label: 'Text' }];
  return [
    '| ' + columns.map(c => c.label).join(' | ') + ' |',
    '|' + columns.map(() => '---').join('|') + '|',
    ...segments.map(segment => {
      const row = segment.fields ? columns.map(c => segment.fields[c.id] ?? '').join(' | ') : segment.text;
      return '| ' + row + ' |';
    })
  ];
}

export function reconcileLines(previousSegments, rawLines) {
  const origin = alignLines(previousSegments.map(segment => segment.text || ''), rawLines);
  const segments = rawLines.map((text, index) => {
    const previous = previousSegments[origin[index]];
    const segment = { ...previous, lineNumber: index + 1, text };
    if (previous && previous.text !== text) {
      // Geometry belongs to the source line. Scores and parsed cells describe its old reading.
      delete segment.conf;
      delete segment.confidence;
      delete segment.fields;
    }
    return segment;
  });
  return { segments, origin };
}

// Viewer boxes are keyed by 1-based line number.
export function reconcileRegions(regions, origin, previousLength) {
  if (!regions.length || (origin.length === previousLength && origin.every((from, to) => from === to))) {
    return regions;
  }
  const byLine = new Map(regions.map(region => [region.line, region]));
  const shifted = [];
  origin.forEach((from, to) => {
    const region = from >= 0 ? byLine.get(from + 1) : null;
    if (region) shifted.push({ ...region, line: to + 1 });
  });
  return shifted;
}
