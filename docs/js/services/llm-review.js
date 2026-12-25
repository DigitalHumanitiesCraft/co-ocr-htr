import { normalizeMarkers } from '../utils/textFormatting.js';
import { VALID_ISSUE_TYPES } from './llm-prompts.js';

export function parseValidationResponse(raw) {
  try {
    // Try to parse JSON from response
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);

      if (typeof parsed.confidence !== 'string' || !parsed.confidence.trim() ||
          (parsed.issues !== undefined && !Array.isArray(parsed.issues)) ||
          [parsed.summary, parsed.reasoning].some(value => value !== undefined && typeof value !== 'string')) {
        throw new Error('Invalid review format');
      }
      const confidence = normalizeConfidence(parsed.confidence);

      // Validate and normalize issues, filter out broken ones
      const issues = (parsed.issues || [])
        .map(issue => normalizeIssue(issue))
        .filter(issue => issue !== null);

      return {
        confidence,
        reasoning: parsed.reasoning || parsed.summary || '',
        summary: parsed.summary || parsed.reasoning || '',
        issues,
        raw
      };
    }
  } catch (e) {
    console.warn('[LLM] JSON parse failed in validation response:', e.message);
  }

  // An unparseable review is not evidence about the transcription, so it must never read as confident
  return {
    confidence: 'uncertain',
    parseError: true,
    reasoning: raw,
    summary: '',
    issues: [],
    raw
  };
}

/**
 * Normalize a confidence value to canonical form.
 * Canonical values: 'confident', 'likely', 'uncertain'
 */
export function normalizeConfidence(value) {
  if (!value || typeof value !== 'string') return 'uncertain';
  const lower = value.toLowerCase().trim();
  // Canonical values
  if (lower === 'confident' || lower === 'certain' || lower === 'sure' || lower === 'high') return 'confident';
  if (lower === 'likely' || lower === 'check-worthy' || lower === 'medium') return 'likely';
  if (lower === 'uncertain' || lower === 'problematic' || lower === 'low') return 'uncertain';
  return 'uncertain';
}

/**
 * Validate and normalize a single issue object.
 * Returns null for fundamentally broken issues (missing text AND suggestion).
 * Required fields: line, text, type, suggestion, explanation
 */
export function normalizeIssue(issue) {
  if (!issue || typeof issue !== 'object') return null;

  // line: must be positive integer (>=1), default 1 for missing/invalid
  let line = typeof issue.line === 'number' ? issue.line : parseInt(issue.line, 10);
  if (!Number.isFinite(line) || line < 1) line = 1;
  line = Math.floor(line);

  // text: must be string, normalize markers to canonical forms
  const text = (typeof issue.text === 'string') ? normalizeMarkers(issue.text.trim()) : '';

  // suggestion: string or null, normalize markers to canonical forms
  let suggestion = null;
  if (typeof issue.suggestion === 'string' && issue.suggestion.trim()) {
    suggestion = normalizeMarkers(issue.suggestion);
  }

  // Drop issues with neither text nor suggestion -- not actionable
  if (!text && !suggestion) return null;

  // explanation: string, fallback to suggestion
  const explanation = (typeof issue.explanation === 'string' && issue.explanation.trim())
    ? issue.explanation
    : (suggestion || '');

  // type: normalize to valid enum
  const type = normalizeIssueType(issue.type);

  const normalized = { line, text, type, suggestion, explanation };

  // Optional metadata fields -- pass through if present and valid
  if (typeof issue.stage === 'string' && issue.stage.trim()) {
    normalized.stage = issue.stage.trim();
  }
  if (Array.isArray(issue.alternatives) && issue.alternatives.length > 0) {
    normalized.alternatives = issue.alternatives.filter(a => typeof a === 'string');
  }
  if (typeof issue.score === 'number' && Number.isFinite(issue.score)) {
    normalized.score = Math.max(0, Math.min(1, issue.score));
  }

  return normalized;
}

/**
 * Normalize issue type to valid type
 */
function normalizeIssueType(type) {
  if (type && VALID_ISSUE_TYPES.includes(type)) {
    return type;
  }
  // Try to infer from common variations
  if (typeof type === 'string') {
    const lower = type.toLowerCase();
    if (lower.includes('spell') || lower.includes('ortho')) return 'spelling';
    if (lower.includes('accent') || lower.includes('diacritic')) return 'accent';
    if (lower.includes('abbrev') || lower.includes('abkuerz')) return 'abbreviation';
    if (lower.includes('illegib') || lower.includes('unles')) return 'illegible';
    if (lower.includes('ocr') || lower.includes('artifact')) return 'ocr_artifact';
    if (lower.includes('histor')) return 'historical';
    if (lower.includes('struct') || lower.includes('layout')) return 'structural';
    if (lower.includes('plausib')) return 'plausibility';
  }
  return 'spelling'; // Default fallback
}
