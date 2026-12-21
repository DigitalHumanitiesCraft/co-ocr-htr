/**
 * LLM Prompts and Issue Taxonomy
 *
 * Domain-agnostic prompt templates and builders for Stage 1 (transcription),
 * Stage 2 (paleographic review), Stage 3 (philological review), validation,
 * and image description.
 */

export const TRANSCRIPTION_PROMPT_BASE = `You are an expert in diplomatic transcription of historical handwritten documents.

TASK:
- Produce a faithful, conservative transcription from the manuscript image.

RULES:
- Preserve line breaks exactly as they appear in the image.
- Preserve original spelling and punctuation (no modernization).
- Keep abbreviations as written (do not expand).
- Mark uncertain readings with [?].
- Mark unreadable spans with [illegible].
- Never invent missing text.

{context_block}
{script_hints}

OUTPUT:
- Return only the transcription text (no commentary, no JSON).`;

/**
 * Build script-specific transcription hints based on structured context.
 * @param {object} [structuredContext] - Structured context from state
 * @returns {string} Script-specific rules block
 */
export function buildScriptHints(structuredContext) {
  if (!structuredContext?.scriptType) return '';
  const hints = [];
  const script = structuredContext.scriptType;

  if (script === 'textura' || script === 'bastarda') {
    hints.push('- CRITICAL: This script uses minim-heavy letterforms. Pay close attention to n/u/m/in/iu/ni disambiguation');
    hints.push('- Watch for long-s (similar to f) and round-s distinctions');
  }
  if (script === 'cursiva' || script === 'bastarda' || script === 'kurrent') {
    hints.push('- Watch for c/t and e/r confusions common in cursive hands');
  }
  if (script === 'kurrent') {
    hints.push('- This is Kurrent/Suetterlin script: watch for e/n, h/y, f/s, and u/ue letter confusions');
  }
  if (script === 'insular' || script === 'uncial') {
    hints.push('- Watch for insular/uncial letterforms: d/cl, r/s, and distinct letter shapes');
  }
  if (script === 'carolingian') {
    hints.push('- Caroline minuscule: generally clear but watch for tironian et, ampersands, and abbreviation marks');
  }

  return hints.length > 0 ? '\n' + hints.join('\n') : '';
}

function replaceToken(text, token, value) {
  return String(text || '').split(token).join(value);
}

function applyTokenOrAppend(template, token, value) {
  const prompt = String(template || '').trim();
  const injected = String(value || '').trim();

  if (prompt.includes(token)) {
    return replaceToken(prompt, token, injected);
  }
  if (!injected) {
    return prompt;
  }
  return `${prompt}\n\n${injected}`;
}

function stripPromptPlaceholders(template) {
  return String(template || '')
    .replace(/\{context_block\}/g, '')
    .replace(/\{script_hints\}/g, '')
    .replace(/\{text\}/g, '')
    .replace(/\{context\}/g, '')
    .replace(/\{previous_issues\}/g, '')
    .trim();
}

export function buildTranscriptionPrompt(contextDescription = '', structuredContext = null) {
  const baseTemplate = TRANSCRIPTION_PROMPT_BASE;
  const contextBlock = contextDescription
    ? `DOCUMENT CONTEXT:\n${contextDescription}`
    : '';

  const scriptHints = buildScriptHints(structuredContext).trim();
  const scriptHintsBlock = scriptHints ? `SCRIPT-SPECIFIC HINTS:\n${scriptHints}` : '';

  let prompt = applyTokenOrAppend(baseTemplate, '{context_block}', contextBlock);
  prompt = applyTokenOrAppend(prompt, '{script_hints}', scriptHintsBlock);

  return stripPromptPlaceholders(prompt);
}

export const DESCRIPTION_PROMPT_BASE = `You are an expert in medieval manuscript studies and art history.

Task: Analyze and describe the illuminated initials and decorative elements in this manuscript page.

Focus on:
1. Historiated Initials: Letter forms containing biblical scenes or narrative imagery
2. Decorative Elements: Colors (gold, lapis, vermillion), borders, flourishes
3. Iconography: Biblical scenes, saints, symbols, gestures
4. Style & Period: Artistic style indicators (Romanesque, Gothic, Renaissance)
5. Technical Details: Gilding techniques, pigments, marginalia

Format your response with clear sections for initials, iconography, artistic style, and technical observations.

Be specific, scholarly, and note uncertainties. Use Latin terms where appropriate.`;

export function buildDescriptionPrompt(customPrompt = '') {
  return customPrompt.trim() || DESCRIPTION_PROMPT_BASE;
}

export const VALID_ISSUE_TYPES = [
  'spelling', 'accent', 'abbreviation', 'illegible',
  'ocr_artifact', 'historical', 'structural', 'plausibility'
];

export const ISSUE_TYPES = {
  spelling: { name: 'Spelling', color: 'warning', description: 'Orthographic error' },
  accent: { name: 'Accent', color: 'warning', description: 'Incorrect accent/diacritics' },
  abbreviation: { name: 'Abbreviation', color: 'info', description: 'Check abbreviation expansion' },
  illegible: { name: 'Illegible', color: 'error', description: 'Cannot be deciphered' },
  ocr_artifact: { name: 'OCR Artifact', color: 'error', description: 'Technical OCR error' },
  historical: { name: 'Historical', color: 'info', description: 'Historical spelling (correct)' },
  structural: { name: 'Structural', color: 'warning', description: 'Layout or structure error' },
  plausibility: { name: 'Plausibility', color: 'warning', description: 'Content questionable' }
};

const ISSUE_TYPE_INSTRUCTION = `
For each issue found, classify it with one of the following types:
- "spelling": Spelling error (e.g., transposed letters)
- "accent": Accent/diacritics error (e.g., é instead of è)
- "abbreviation": Abbreviation unclear or incorrectly expanded
- "illegible": Passage not readable or unclearly transcribed
- "ocr_artifact": Technical OCR error (e.g., special character instead of letter)
- "historical": Historical spelling (not an error, but unusual for modern readers)
- "structural": Structural error (column break, table error)
- "plausibility": Content questionable (unrealistic values, anachronisms)
`;

const DEFAULT_VALIDATION_PROMPT = `Analyze the following transcription from a historical document:

{text}

Check for potential issues in these areas:

1. PALEOGRAPHIC: Letter confusion (n/u, c/e, i/j, f/s), ligatures, abbreviation marks
2. SPELLING & ACCENTS: Orthographic errors, missing or wrong diacritics
3. STRUCTURAL: Table/column errors, broken lines, layout issues (if applicable)
4. PLAUSIBILITY: Unrealistic values, anachronisms, implausible names/dates

Rate the overall transcription quality:
- "confident": No significant issues found
- "likely": Minor issues that expert should verify
- "uncertain": Multiple problems requiring correction
${ISSUE_TYPE_INSTRUCTION}
Respond ONLY with valid JSON in this exact format:
{
  "confidence": "confident|likely|uncertain",
  "summary": "Brief assessment in 1-2 sentences",
  "issues": [
    {"line": 1, "text": "problematic text", "type": "spelling|accent|abbreviation|illegible|ocr_artifact|historical|structural|plausibility", "suggestion": "correction", "explanation": "why this is an issue"}
  ]
}

If no issues found, return empty issues array. Be specific about line numbers.`;

const PALEOGRAPHIC_REVIEW_PROMPT = `You are a paleographic review specialist.

TASK:
- Identify likely reading errors caused by letterform confusion.

TRANSCRIPTION:
{text}

{context}

RULES:
- Focus on script/letterform reading issues only.
- Do not perform broad linguistic rewriting.
- Anchor each issue to an exact fragment.
- Suggest only single-line replacements.
- Be conservative and evidence-based.
${ISSUE_TYPE_INSTRUCTION}
Respond ONLY with valid JSON:
{
  "confidence": "confident|likely|uncertain",
  "reasoning": "Brief paleographic assessment",
  "issues": [
    {
      "line": 1,
      "text": "fragment from transcription",
      "suggestion": "corrected fragment",
      "type": "spelling|abbreviation|illegible|ocr_artifact",
      "explanation": "concise rationale",
      "alternatives": ["optional alternative reading"],
      "stage": "paleographic",
      "score": 0.85
    }
  ]
}`;

const PHILOLOGICAL_REVIEW_PROMPT = `You are a philological review specialist.

TASK:
- Identify linguistic/contextual plausibility issues that remain after paleographic review.

TRANSCRIPTION:
{text}

{context}

{previous_issues}

RULES:
- Focus on morphology/syntax/formula plausibility.
- Do not over-correct valid historical variation.
- Do not repeat issues from previous stage.
- Anchor each issue to an exact fragment.
- Suggest only single-line replacements.
${ISSUE_TYPE_INSTRUCTION}
Respond ONLY with valid JSON:
{
  "confidence": "confident|likely|uncertain",
  "reasoning": "Brief philological assessment",
  "issues": [
    {
      "line": 1,
      "text": "fragment from transcription",
      "suggestion": "corrected fragment",
      "type": "spelling|plausibility|abbreviation|historical",
      "explanation": "concise rationale",
      "stage": "philological",
      "score": 0.80
    }
  ]
}`;

export function buildPaleographicReviewPrompt(text, contextDescription = '') {
  const baseTemplate = PALEOGRAPHIC_REVIEW_PROMPT;
  const contextBlock = contextDescription
    ? `DOCUMENT CONTEXT:\n${contextDescription}`
    : 'No additional context provided.';

  let prompt = applyTokenOrAppend(baseTemplate, '{text}', text || '');
  prompt = applyTokenOrAppend(prompt, '{context}', contextBlock);
  return stripPromptPlaceholders(prompt);
}

export function buildPhilologicalReviewPrompt(text, contextDescription = '', previousIssues = []) {
  const baseTemplate = PHILOLOGICAL_REVIEW_PROMPT;
  const contextBlock = contextDescription
    ? `DOCUMENT CONTEXT:\n${contextDescription}`
    : 'No additional context provided.';
  const issuesBlock = previousIssues.length > 0
    ? `PREVIOUS ISSUES (already flagged, do NOT repeat):\n${previousIssues.map(i => `- Line ${i.line}: "${i.text}" -> "${i.suggestion}" (${i.type})`).join('\n')}`
    : 'No previous issues flagged.';

  let prompt = applyTokenOrAppend(baseTemplate, '{text}', text || '');
  prompt = applyTokenOrAppend(prompt, '{context}', contextBlock);
  prompt = applyTokenOrAppend(prompt, '{previous_issues}', issuesBlock);
  return stripPromptPlaceholders(prompt);
}

export function buildValidationPrompt(text, customPrompt = '') {
  const basePrompt = customPrompt.trim() || DEFAULT_VALIDATION_PROMPT;
  return applyTokenOrAppend(basePrompt, '{text}', text || '');
}
