/**
 * E2E: the editor keeps the last keystrokes over a reload, its line numbers
 * follow wrapped lines, its texts follow the language switch, and the stepper
 * ticks "Describe" only when a description exists.
 */
import { test, expect } from './fixtures.js';

async function openApp(page, lang = 'en') {
    await page.addInitScript((l) => {
        if (localStorage.getItem('coocr:lang')) return;
        localStorage.setItem('coocr:settings', JSON.stringify({ welcome_dismissed: true }));
        localStorage.setItem('coocr:lang', l);
    }, lang);
    const initialized = page.waitForEvent('console', msg => msg.text() === 'coOCR/HTR: Initialized');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await initialized;
}

async function loadSample(page) {
    await page.evaluate(async () => {
        const { samplesService } = await import('/js/services/samples.js');
        await samplesService.loadSample('seed-ledger');
    });
    await page.waitForSelector('#transcriptionText');
}

const setText = (page, text) => page.locator('#transcriptionText').fill(text);

test('typing directly before a reload is kept', async ({ page }) => {
    await openApp(page);
    await loadSample(page);
    await page.waitForTimeout(2500); // the auto-save of the loaded sample is over
    await page.locator('#transcriptionText').press('Control+Home');
    await page.keyboard.type('LAST WORDS ');
    await page.reload();

    const saved = await page.evaluate(async () => {
        const { storage } = await import('/js/services/storage.js');
        return (await storage.loadSession(storage.getActiveProjectId())).transcription.raw;
    });
    expect(saved.startsWith('LAST WORDS ')).toBe(true);
});

/** Opens the stored project after a reload or in a second tab. */
async function resume(page) {
    await page.locator('dialog[open] button', { hasText: 'Continue' }).click();
    await page.waitForSelector('#transcriptionText');
}

test('typing directly before the tab is closed is kept', async ({ page, context }) => {
    await openApp(page);
    await loadSample(page);
    await page.waitForTimeout(2500);
    await type(page, 'LAST WORDS ');
    const closed = page.waitForEvent('close');
    await page.close({ runBeforeUnload: true });
    await closed;

    const reopened = await context.newPage();
    await reopened.goto('/');
    await resume(reopened);
    await expect(reopened.locator('#transcriptionText')).toHaveValue(/^LAST WORDS /);
});

test('redone text is stored and shown after a reload', async ({ page }) => {
    await openApp(page);
    await loadSample(page);
    const editor = page.locator('#transcriptionText');
    await type(page, 'REDONE ');
    await editor.blur(); // closes the undo step
    await page.locator('#btnUndo').click();
    await expect(editor).not.toHaveValue(/^REDONE /);
    await page.waitForTimeout(2500); // the undone text is stored
    await page.locator('#btnRedo').click();
    await expect(editor).toHaveValue(/^REDONE /);
    await page.waitForTimeout(2500);

    await page.reload();
    await resume(page);
    await expect(editor).toHaveValue(/^REDONE /);
});

async function openSampleInTwoTabs(page) {
    await openApp(page);
    await loadSample(page);
    await page.waitForTimeout(2500);
    const other = await page.context().newPage();
    await other.goto('/');
    await resume(other);
    return other;
}

async function type(page, text) {
    await page.locator('#transcriptionText').press('Control+Home');
    await page.keyboard.type(text);
}

const copies = (page) => page.evaluate(() => Object.keys(localStorage).filter(key => key.includes('unsaved')));

test('reloading a stale tab does not replace what the other tab saved', async ({ page }) => {
    const other = await openSampleInTwoTabs(page);
    await type(other, 'OTHER ');
    await other.waitForTimeout(2500);
    await type(page, 'STALE ');
    await page.reload();
    await resume(page);

    await expect(page.locator('#transcriptionText')).toHaveValue(/^OTHER /);
    expect(await copies(page)).toEqual([]);
});

test('text typed in another tab after the project was deleted does not stay', async ({ page }) => {
    const other = await openSampleInTwoTabs(page);
    await page.evaluate(async () => {
        const { storage } = await import('/js/services/storage.js');
        await storage.deleteProject(storage.getActiveProjectId());
    });
    await type(other, 'GHOST ');
    await other.reload();
    await expect.poll(() => copies(other)).toEqual([]);
});

/**
 * Position of every line in px, read from the scroll height of the text before
 * it in a copy of the textarea.
 */
function linePositions(page) {
    return page.evaluate(() => {
        const area = document.getElementById('transcriptionText');
        const lines = area.value.split('\n');
        const probe = area.cloneNode();
        probe.id = '';
        Object.assign(probe.style, { position: 'absolute', visibility: 'hidden', flex: 'none', minHeight: '0', height: '0', width: `${area.clientWidth}px`, overflow: 'hidden' });
        area.parentElement.append(probe);
        const tops = lines.map((_, i) => {
            probe.value = [...lines.slice(0, i), ''].join('\n');
            return probe.scrollHeight;
        });
        probe.remove();
        return tops.map(top => top - tops[0]);
    });
}

/** Largest distance between a number and the first row of its line. */
async function largestOffset(page) {
    const lines = await linePositions(page);
    const numbers = await page.locator('.line-number').evaluateAll(all => all.map(n => n.offsetTop - all[0].offsetTop));
    expect(numbers).toHaveLength(lines.length);
    return Math.max(...numbers.map((top, i) => Math.abs(top - lines[i])));
}

test('line numbers stand beside their lines when lines wrap', async ({ page }) => {
    await openApp(page);
    await loadSample(page);
    const long = 'Dies ist eine sehr lange Zeile der Vorlage, '.repeat(8);
    const text = Array.from({ length: 40 }, (_, i) => (i % 3 === 0 ? `${i} ${long}` : i % 7 === 0 ? '' : `Zeile ${i}`)).join('\n');
    await setText(page, text);

    for (const width of [1440, 1280, 1024]) {
        await page.setViewportSize({ width, height: 900 });
        expect((await linePositions(page)).at(-1)).toBeGreaterThan(40 * 30); // lines do wrap
        // both sides are rounded to whole pixels
        await expect.poll(() => largestOffset(page)).toBeLessThan(4);
    }
});

test('selecting a line behind wrapped lines scrolls to it', async ({ page }) => {
    await openApp(page);
    await loadSample(page);
    await setText(page, Array.from({ length: 60 }, (_, i) => `${i} ${'langes Wort '.repeat(20)}`).join('\n'));
    await page.evaluate(async () => (await import('/js/state.js')).appState.setSelection(45));

    await expect(page.locator('.line-number.selected')).toHaveText('45');
    const top = (await linePositions(page))[44];
    const { scroll, height } = await page.locator('#transcriptionText').evaluate(a => ({ scroll: a.scrollTop, height: a.clientHeight }));
    expect(top).toBeGreaterThan(scroll);
    expect(top).toBeLessThan(scroll + height);
    // the smooth scroll of the number column ends at the same place
    await page.waitForTimeout(800);
    const [area, numbers] = await page.evaluate(() => ['transcriptionText', 'lineNumbers'].map(id => document.getElementById(id).scrollTop));
    expect(Math.abs(area - numbers)).toBeLessThan(4);
});

test('the editor texts follow the language switch', async ({ page }) => {
    await openApp(page, 'de');
    await expect(page.locator('#editorContent')).toContainText('Stift-Symbol');
    await page.locator('#langToggle').click();
    await expect(page.locator('#editorContent')).toContainText('No transcription');
    await expect(page.locator('#editorContent')).not.toContainText('Stift-Symbol');

    await loadSample(page);
    await expect(page.locator('#viewNormalized')).toHaveText('Normalized');
    await page.locator('#langToggle').click();
    await expect(page.locator('#viewNormalized')).toHaveText('Normalisiert');
});

test('validation alone does not tick the description step', async ({ page }) => {
    await openApp(page);
    await loadSample(page);
    const describe = page.locator('.workflow-step[data-step="3"]');
    const validate = page.locator('.workflow-step[data-step="4"]');
    const setResults = () => page.evaluate(async () => (await import('/js/state.js')).appState.setValidationResults({ rules: [], llmJudge: null }));

    await setResults();
    await expect(validate).toHaveClass(/completed/);
    await expect(describe).not.toHaveClass(/completed|active/);

    await page.evaluate(async () => { (await import('/js/state.js')).appState.getState().description.raw = 'A red initial'; });
    await setResults();
    await expect(describe).toHaveClass(/completed/);
});
