import { describe, it, expect } from 'vitest';
import { escapeHtml } from '../js/utils/textFormatting.js';

describe('escapeHtml', () => {
    it('should escape ampersand', () => {
        expect(escapeHtml('a & b')).toBe('a &amp; b');
    });

    it('should escape angle brackets', () => {
        expect(escapeHtml('<script>')).toBe('&lt;script&gt;');
    });

    it('should escape quotes', () => {
        expect(escapeHtml('"hello"')).toBe('&quot;hello&quot;');
        expect(escapeHtml("'world'")).toBe('&#39;world&#39;');
    });

    it('should escape all special characters', () => {
        const input = '<div class="test">&\'</div>';
        const expected = '&lt;div class=&quot;test&quot;&gt;&amp;&#39;&lt;/div&gt;';
        expect(escapeHtml(input)).toBe(expected);
    });

    it('should handle null/empty input', () => {
        expect(escapeHtml(null)).toBe('');
        expect(escapeHtml('')).toBe('');
    });

    it('should preserve normal text', () => {
        expect(escapeHtml('Hello World 123')).toBe('Hello World 123');
    });
});
