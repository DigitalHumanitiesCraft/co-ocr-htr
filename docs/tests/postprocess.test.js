/**
 * Tests for Post-Processing Orchestrator (PPV1-201, PPV1-202)
 *
 * Tests merge logic, stage tagging, and deduplication.
 * Orchestrator integration tests mock llmService.validate().
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { mergeStageIssues, runPostprocessing } from '../js/services/postprocess.js';
import { llmService } from '../js/services/llm.js';
import { validationEngine } from '../js/services/validation.js';

// ============================================
// Merge Logic Tests (PPV1-202)
// ============================================

describe('mergeStageIssues', () => {
  it('should return empty array when both stages empty', () => {
    expect(mergeStageIssues([], [])).toEqual([]);
  });

  it('should return stage2 issues when stage3 is empty', () => {
    const issues = [
      { line: 1, text: 'a', suggestion: 'b', type: 'spelling', stage: 'paleographic' }
    ];
    expect(mergeStageIssues(issues, [])).toEqual(issues);
  });

  it('should return stage3 issues when stage2 is empty', () => {
    const issues = [
      { line: 2, text: 'x', suggestion: 'y', type: 'plausibility', stage: 'philological' }
    ];
    expect(mergeStageIssues([], issues)).toEqual(issues);
  });

  it('should merge non-overlapping issues from both stages', () => {
    const s2 = [
      { line: 1, text: 'domiuuui', suggestion: 'dominum', type: 'spelling', stage: 'paleographic' }
    ];
    const s3 = [
      { line: 5, text: 'ecclesiast', suggestion: 'ecclesiasticum', type: 'plausibility', stage: 'philological' }
    ];
    const merged = mergeStageIssues(s2, s3);
    expect(merged).toHaveLength(2);
    expect(merged[0].line).toBe(1); // sorted by line
    expect(merged[1].line).toBe(5);
  });

  it('should deduplicate identical suggestions (same line+text+suggestion)', () => {
    const s2 = [
      { line: 3, text: 'miuimu', suggestion: 'minimum', type: 'spelling', stage: 'paleographic' }
    ];
    const s3 = [
      { line: 3, text: 'miuimu', suggestion: 'minimum', type: 'spelling', stage: 'philological' }
    ];
    const merged = mergeStageIssues(s2, s3);
    expect(merged).toHaveLength(1);
    expect(merged[0].stage).toBe('paleographic'); // keeps first (stage2)
  });

  it('should keep conflicting suggestions (same line+text, different suggestion)', () => {
    const s2 = [
      { line: 7, text: 'domiuus', suggestion: 'dominus', type: 'spelling', stage: 'paleographic' }
    ];
    const s3 = [
      { line: 7, text: 'domiuus', suggestion: 'dominium', type: 'plausibility', stage: 'philological' }
    ];
    const merged = mergeStageIssues(s2, s3);
    expect(merged).toHaveLength(2);
    expect(merged[0].suggestion).toBe('dominus');
    expect(merged[1].suggestion).toBe('dominium');
  });

  it('should sort merged issues by line number', () => {
    const s2 = [
      { line: 10, text: 'a', suggestion: 'b', type: 'spelling', stage: 'paleographic' },
      { line: 2, text: 'c', suggestion: 'd', type: 'spelling', stage: 'paleographic' }
    ];
    const s3 = [
      { line: 5, text: 'e', suggestion: 'f', type: 'plausibility', stage: 'philological' }
    ];
    const merged = mergeStageIssues(s2, s3);
    expect(merged.map(i => i.line)).toEqual([2, 5, 10]);
  });

  it('should handle issues with missing line (defaults to 0 in signature)', () => {
    const s2 = [
      { text: 'a', suggestion: 'b', type: 'spelling', stage: 'paleographic' }
    ];
    const s3 = [
      { text: 'a', suggestion: 'b', type: 'spelling', stage: 'philological' }
    ];
    const merged = mergeStageIssues(s2, s3);
    expect(merged).toHaveLength(1); // deduplicated (both line=0)
  });

  it('should trim text and suggestion for deduplication', () => {
    const s2 = [
      { line: 1, text: ' word ', suggestion: ' fix ', type: 'spelling', stage: 'paleographic' }
    ];
    const s3 = [
      { line: 1, text: 'word', suggestion: 'fix', type: 'spelling', stage: 'philological' }
    ];
    const merged = mergeStageIssues(s2, s3);
    expect(merged).toHaveLength(1);
  });

  it('should deduplicate issues after marker normalization (PPV1-302)', () => {
    // Two issues whose text differs only by marker variant should still be distinct
    // because normalization happens BEFORE merge in _normalizeIssue, not inside merge.
    // But if text is already normalized to canonical form, dedup should work.
    const s2 = [
      { line: 1, text: '[?]', suggestion: 'dominus', type: 'spelling', stage: 'paleographic' }
    ];
    const s3 = [
      { line: 1, text: '[?]', suggestion: 'dominus', type: 'spelling', stage: 'philological' }
    ];
    const merged = mergeStageIssues(s2, s3);
    expect(merged).toHaveLength(1);
    expect(merged[0].stage).toBe('paleographic');
  });

  it('should deduplicate issues with canonical [illegible] marker', () => {
    const s2 = [
      { line: 5, text: '[illegible]', suggestion: 'word', type: 'illegible', stage: 'paleographic' }
    ];
    const s3 = [
      { line: 5, text: '[illegible]', suggestion: 'word', type: 'illegible', stage: 'philological' }
    ];
    const merged = mergeStageIssues(s2, s3);
    expect(merged).toHaveLength(1);
  });

  it('should deduplicate issues with canonical [...] marker', () => {
    const s2 = [
      { line: 3, text: '[...]', suggestion: 'missing text', type: 'spelling', stage: 'paleographic' }
    ];
    const s3 = [
      { line: 3, text: '[...]', suggestion: 'missing text', type: 'plausibility', stage: 'philological' }
    ];
    const merged = mergeStageIssues(s2, s3);
    expect(merged).toHaveLength(1);
  });

  it('should keep issues with same marker but different suggestions', () => {
    const s2 = [
      { line: 2, text: '[?]', suggestion: 'dominus', type: 'spelling', stage: 'paleographic' }
    ];
    const s3 = [
      { line: 2, text: '[?]', suggestion: 'dominium', type: 'plausibility', stage: 'philological' }
    ];
    const merged = mergeStageIssues(s2, s3);
    expect(merged).toHaveLength(2);
  });

  it('should preserve all fields including optional metadata', () => {
    const s2 = [
      {
        line: 1, text: 'a', suggestion: 'b', type: 'spelling',
        stage: 'paleographic', score: 0.9, alternatives: ['c'],
        explanation: 'minim'
      }
    ];
    const merged = mergeStageIssues(s2, []);
    expect(merged[0].score).toBe(0.9);
    expect(merged[0].alternatives).toEqual(['c']);
    expect(merged[0].explanation).toBe('minim');
  });
});

// ============================================
// Orchestrator Runtime Tests (F4)
// ============================================

describe('runPostprocessing', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('should run stage2 and stage3 successfully and return canonical pipeline metadata', async () => {
    const validateSpy = vi.spyOn(llmService, 'validate')
      .mockResolvedValueOnce({
        confidence: 'confident',
        reasoning: 'paleo reasoning',
        issues: [{ line: 1, text: 'domiuus', suggestion: 'dominus', type: 'spelling' }]
      })
      .mockResolvedValueOnce({
        confidence: 'likely',
        reasoning: 'philo reasoning',
        issues: [{ line: 2, text: 'ecclesiast', suggestion: 'ecclesiasticum', type: 'plausibility' }]
      });

    const result = await runPostprocessing('line1\nline2', {
      contextDescription: 'Latin charter, 13th century'
    });

    expect(validateSpy).toHaveBeenCalledTimes(2);
    expect(result.pipeline.stage2.status).toBe('success');
    expect(result.pipeline.stage3.status).toBe('success');
    expect(result.pipeline.duration).toBeTypeOf('number');
    expect(result.issues).toHaveLength(2);
    expect(result.issues[0].stage).toBe('paleographic');
    expect(result.issues[1].stage).toBe('philological');
    expect(validateSpy.mock.calls[0][1].customPrompt).toContain('DOCUMENT CONTEXT:');
    expect(validateSpy.mock.calls[0][1].customPrompt).toContain('Latin charter, 13th century');
  });

  it('should continue with stage3 when stage2 fails', async () => {
    const validateSpy = vi.spyOn(llmService, 'validate')
      .mockRejectedValueOnce(new Error('Unauthorized'))
      .mockResolvedValueOnce({
        confidence: 'likely',
        reasoning: 'stage3 ok',
        issues: [{ line: 3, text: 'miuimu', suggestion: 'minimum', type: 'plausibility' }]
      });

    const result = await runPostprocessing('text', {
      contextDescription: 'Test context'
    });

    expect(validateSpy).toHaveBeenCalledTimes(2);
    expect(result.pipeline.stage2.status).toBe('error');
    expect(result.pipeline.stage2.reason).toContain('Unauthorized');
    expect(result.pipeline.stage3.status).toBe('success');
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0].stage).toBe('philological');
  });

  it('should return fallback marker when both stages fail', async () => {
    const validateSpy = vi.spyOn(llmService, 'validate')
      .mockRejectedValue(new Error('Unauthorized'));

    const result = await runPostprocessing('text');

    expect(validateSpy).toHaveBeenCalledTimes(2);
    expect(result.fallbackUsed).toBe(true);
    expect(result.pipeline.stage2.status).toBe('error');
    expect(result.pipeline.stage3.status).toBe('error');
  });

  it('should treat an unparseable review response as a failed stage', async () => {
    vi.spyOn(llmService, 'validate')
      .mockResolvedValueOnce({ confidence: 'uncertain', parseError: true, reasoning: 'not json', issues: [] })
      .mockResolvedValueOnce({
        confidence: 'likely',
        reasoning: 'stage3 ok',
        issues: []
      });

    const result = await runPostprocessing('text', { maxCalls: 2 });

    expect(result.pipeline.apiCallsUsed).toBe(2);
    expect(result.pipeline.stage2.status).toBe('error');
    expect(result.pipeline.stage2.reason).toContain('not valid JSON');
    expect(result.pipeline.stage3.status).toBe('success');
    expect(result.confidence).toBe('likely');
  });

  it('should enforce max stage calls per page', async () => {
    const validateSpy = vi.spyOn(llmService, 'validate')
      .mockResolvedValueOnce({
        confidence: 'confident',
        reasoning: 'stage2 ok',
        issues: []
      });

    const result = await runPostprocessing('text', {
      runStage2: true,
      runStage3: true,
      maxCalls: 1
    });

    expect(validateSpy).toHaveBeenCalledTimes(1);
    expect(result.pipeline.stage2.status).toBe('success');
    expect(result.pipeline.stage3.status).toBe('skipped');
    expect(result.pipeline.stage3.reason).toBe('max_calls_reached');
  });

  it('should count retries against maxCalls and skip later stages when exhausted', async () => {
    const validateSpy = vi.spyOn(llmService, 'validate')
      .mockRejectedValueOnce(new Error('network timeout'))
      .mockResolvedValueOnce({
        confidence: 'likely',
        reasoning: 'stage2 recovered',
        issues: [{ line: 1, text: 'domiuus', suggestion: 'dominus', type: 'spelling' }]
      });

    const result = await runPostprocessing('text', {
      runStage2: true,
      runStage3: true,
      maxCalls: 2
    });

    expect(validateSpy).toHaveBeenCalledTimes(2);
    expect(result.pipeline.stage2.status).toBe('success');
    expect(result.pipeline.stage3.status).toBe('skipped');
    expect(result.pipeline.stage3.reason).toBe('max_calls_reached');
    expect(result.pipeline.apiCallsUsed).toBe(2);
    expect(result.pipeline.apiCallLimit).toBe(2);
  });
});

describe('Review outcome', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    llmService.setProvider('gemini');
    llmService.setApiKey('gemini', 'test-key');
  });

  it.each(['invalid', '{}', '{"confidence":"confident","issues":{}}'])(
    'reports a failed review without a verdict for %s and keeps the rules', async raw => {
      vi.spyOn(llmService, '_callGemini').mockResolvedValue(raw);
      const result = await validationEngine.validate('SEFD LEDGER', []);
      expect(result.llmJudge).toMatchObject({ errorType: 'parse', confidence: null, issues: [] });
      expect(result.llmJudge.error).toBeTruthy();
      expect(result.summary.status).toBe('error');
      expect(result.rules.some(rule => rule.id === 'line_count')).toBe(true);
    }
  );

  it('does not start any stage or fallback on a pre-aborted signal', async () => {
    const validate = vi.spyOn(llmService, 'validate').mockRejectedValue(new Error('Unexpected request'));
    const result = await validationEngine.validateWithPostprocessing('SEFD LEDGER', { signal: AbortSignal.abort() });
    expect(result.errorType).toBe('cancelled');
    expect(validate).not.toHaveBeenCalled();
  });

  it('does not call a fallback when both stages are disabled', async () => {
    const validate = vi.spyOn(llmService, 'validate').mockRejectedValue(new Error('Unexpected request'));
    const result = await validationEngine.validateWithPostprocessing('SEFD LEDGER', { runStage2: false, runStage3: false });
    expect(result).toBeNull();
    expect(validate).not.toHaveBeenCalled();
  });

  it.each(['panel', 'external'])('stops an in-flight call on %s cancellation without retries or fallback', async source => {
    const controller = new AbortController();
    const request = vi.spyOn(globalThis, 'fetch').mockImplementation((_url, init) => new Promise((_, reject) => {
      init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true });
    }));
    const options = source === 'external' ? { signal: controller.signal } : {};
    const pending = validationEngine.validateWithPostprocessing('SEFD LEDGER', options);
    expect(request).toHaveBeenCalledTimes(1);
    if (source === 'external') controller.abort();
    else llmService.cancelRequests();
    const result = await pending;
    expect(result.errorType).toBe('cancelled');
    expect(request).toHaveBeenCalledTimes(1);
  });
});

// Feature Flag Tests
// ============================================

describe('Feature Flags', () => {
  it('should have postprocessPipelineV1 flag defaulting to false', async () => {
    const { FEATURE_FLAGS } = await import('../js/utils/constants.js');
    expect(FEATURE_FLAGS.postprocessPipelineV1).toBe(false);
  });
});
