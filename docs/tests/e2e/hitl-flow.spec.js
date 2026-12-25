import { readFile } from 'node:fs/promises';
import { test, expect } from './fixtures.js';

// Two corrections and one unchanged reading from the synthetic ledger.
const MOCK_VALIDATION_RESULTS = {
    rules: [
        { name: 'Line Count', type: 'success', message: '7 lines', lines: [] },
    ],
    llmJudge: {
        confidence: 'likely',
        reasoning: 'Several OCR artifacts detected in a seed ledger.',
        issues: [
            {
                line: 1,
                text: 'SEFD',
                suggestion: 'SEED',
                type: 'ocr_artifact',
                explanation: 'The third letter has a lower horizontal stroke.',
            },
            {
                line: 3,
                text: 'Wheat',
                suggestion: 'Wheat',
                type: 'spelling',
                explanation: 'Correct as-is, included for confidence.',
            },
            {
                line: 5,
                text: 'BarIey',
                suggestion: 'Barley',
                type: 'plausibility',
                explanation: 'The letter after r is a lowercase l.',
            },
        ],
    },
};

async function loadSampleAndWait(page) {
    await page.goto('/');
    await page.locator('[data-action="load-demo"]').click();
    await expect(page.locator('#transcriptionText')).toHaveValue(/^SEFD LEDGER[^]*BarIey/, { timeout: 10_000 });
}

async function injectValidation(page) {
    await page.evaluate(async results => {
        const { appState } = await import('/js/state.js');
        appState.setValidationResults(results);
    }, MOCK_VALIDATION_RESULTS);
    await page.waitForSelector('.validation-issue');
}

test.describe('HITL Flow: Apply Suggestion', () => {
    test.beforeEach(async ({ page }) => {
        await loadSampleAndWait(page);
        await injectValidation(page);
    });

    test('should display validation issues in the panel', async ({ page }) => {
        // Should show issue items
        const issues = page.locator('.validation-issue');
        await expect(issues).toHaveCount(3);

        // First issue should show the OCR artifact
        const firstIssue = issues.nth(0);
        await expect(firstIssue.locator('.issue-text')).toContainText('SEFD');
        await expect(firstIssue.locator('.issue-suggestion')).toContainText('SEED');
    });

    test('offers Apply only for readings that change the text', async ({ page }) => {
        await expect(page.locator('.issue-apply-btn')).toHaveCount(2);
        const unchanged = page.locator('.validation-issue').filter({ hasText: 'Wheat' });
        await expect(unchanged).toHaveCount(1);
        await expect(unchanged.locator('.issue-apply-btn')).toHaveCount(0);
    });

    test('should apply a suggestion and update editor text', async ({ page }) => {
        await expect(page.locator('#transcriptionText')).toHaveValue(/SEFD/);

        // Click Apply on the first issue
        const firstApplyBtn = page.locator('.issue-apply-btn').first();
        await firstApplyBtn.click();

        // Editor text should be updated
        const textAfter = await page.inputValue('#transcriptionText');
        expect(textAfter).toContain('SEED');
        expect(textAfter).not.toContain('SEFD');

        // Apply button should be disabled after application
        await expect(firstApplyBtn).toBeDisabled();
    });
});

test.describe('HITL Flow: Diff View', () => {
    test.beforeEach(async ({ page }) => {
        await loadSampleAndWait(page);
        await injectValidation(page);
    });

    test('should toggle diff view after applying a suggestion', async ({ page }) => {
        await expect(page.locator('#transcriptionText')).toHaveValue(/SEFD/);

        // Apply first suggestion
        await page.locator('.issue-apply-btn').first().click();

        // Enable diff view via the checkbox
        const showChanges = page.locator('#showChanges');
        await showChanges.check();

        // Diff display should become visible
        const diffDisplay = page.locator('#diffDisplay');
        await expect(diffDisplay).toBeVisible();

        // Should contain diff-modified lines
        const modifiedLines = page.locator('.diff-modified');
        await expect(modifiedLines.first()).toBeVisible();
    });
});

test.describe('HITL Flow: Undo/Redo', () => {
    test.beforeEach(async ({ page }) => {
        await loadSampleAndWait(page);
        await injectValidation(page);
    });

    test('should undo an applied suggestion', async ({ page }) => {
        await expect(page.locator('#transcriptionText')).toHaveValue(/SEFD/);

        // Apply first suggestion
        await page.locator('.issue-apply-btn').first().click();
        const textAfterApply = await page.inputValue('#transcriptionText');
        expect(textAfterApply).toContain('SEED');

        // Click Undo
        const undoBtn = page.locator('#btnUndo');
        await expect(undoBtn).not.toBeDisabled();
        await undoBtn.click();

        // Text should be reverted
        const textAfterUndo = await page.inputValue('#transcriptionText');
        expect(textAfterUndo).toContain('SEFD');
    });

    test('should redo after undo', async ({ page }) => {
        await expect(page.locator('#transcriptionText')).toHaveValue(/SEFD/);

        // Apply -> Undo -> Redo
        await page.locator('.issue-apply-btn').first().click();
        await page.locator('#btnUndo').click();

        const redoBtn = page.locator('#btnRedo');
        await expect(redoBtn).not.toBeDisabled();
        await redoBtn.click();

        const textAfterRedo = await page.inputValue('#transcriptionText');
        expect(textAfterRedo).toContain('SEED');
    });
});

async function reviewLedger(page, text) {
    await loadSampleAndWait(page);
    const requests = [];
    await page.route('https://generativelanguage.googleapis.com/**', async route => {
        requests.push(route.request().postData());
        const response = { candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }] };
        if (route.request().url().includes('streamGenerateContent')) {
            await route.fulfill({ contentType: 'text/event-stream', body: 'data: ' + JSON.stringify(response) + '\n\n' });
        } else {
            await route.fulfill({ json: response });
        }
    });
    await page.evaluate(async () => {
        const { llmService } = await import('/js/services/llm.js');
        llmService.setApiKey('gemini', 'test-fake-key');
    });
    await page.locator('#btnValidate').click();
    await page.locator('#enableLLM').check();
    await page.locator('#startValidation').click();
    return requests;
}

test('invalid review output leaves the reading and the review step open', async ({ page }) => {
    await reviewLedger(page, 'unreadable reply');
    await expect(page.locator('.toast-error')).toBeVisible();
    await expect(page.locator('.workflow-step[data-step="4"]')).toHaveClass(/active/);
    await expect(page.locator('#transcriptionText')).toHaveValue(/^SEFD LEDGER/);
    await expect(page.locator('#btnExport')).toBeEnabled();
});

test('reviews the ledger and downloads only the applicable corrections', async ({ page }) => {
    const requests = await reviewLedger(page, JSON.stringify(MOCK_VALIDATION_RESULTS.llmJudge));
    const editor = page.locator('#transcriptionText');
    const before = await editor.inputValue();
    await expect(page.locator('.validation-issue')).toHaveCount(3);
    expect(requests).toHaveLength(1);
    expect(requests[0]).toContain('SEFD LEDGER');
    await page.locator('#applyAllLlmIssuesBtn').click();
    const expected = before.replace('SEFD', 'SEED').replace('BarIey', 'Barley');
    await expect(editor).toHaveValue(expected);
    await page.locator('#btnExport').click();
    await page.locator('input[name=exportFormat][value=txt]').check();
    const download = page.waitForEvent('download');
    await page.locator('#downloadExport').click();
    const result = await readFile(await (await download).path(), 'utf8');
    expect(result.replace(/^\uFEFF/, '')).toBe(expected);
});
