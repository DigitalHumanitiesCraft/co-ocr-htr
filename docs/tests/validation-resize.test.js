/**
 * Regression tests for validationResize.js:
 * - Bridges section 0 and section 2 when middle section 1 is hidden
 * - Updates aria-valuenow on visible separator handles
 */
import { describe, it, expect, beforeEach } from 'vitest';

describe('validationResize', () => {
    beforeEach(() => {
        localStorage.clear();
        document.body.innerHTML = `
            <div id="validationContent">
                <section id="thinkingSection"></section>
                <div class="validation-resize-handle" role="separator" data-above-idx="0" data-below-idx="1" aria-valuenow="30"></div>
                <section id="ruleBasedSection" hidden></section>
                <div class="validation-resize-handle" role="separator" data-above-idx="1" data-below-idx="2" aria-valuenow="60"></div>
                <section id="llmReviewSection"></section>
            </div>
        `;
    });

    it('keeps handle 0 visible bridging sections 0 and 2 when section 1 is hidden and sets aria-valuenow', async () => {
        const { initValidationResize } = await import('../js/utils/validationResize.js');
        initValidationResize();

        const handles = document.querySelectorAll('.validation-resize-handle');
        expect(handles[0].hidden).toBe(false);
        expect(handles[0].dataset.aboveIdx).toBe('0');
        expect(handles[0].dataset.belowIdx).toBe('2');
        expect(handles[1].hidden).toBe(true);

        // Trigger resize to compute aria-valuenow even when clientHeight is 0 in jsdom
        window.dispatchEvent(new Event('resize'));
        const valuenow = Number(handles[0].getAttribute('aria-valuenow'));
        expect(valuenow).toBeGreaterThan(0);
        expect(valuenow).toBeLessThan(100);
    });
});
