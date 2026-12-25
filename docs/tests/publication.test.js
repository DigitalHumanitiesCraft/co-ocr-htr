// Check the source tree separately from the Jekyll output checked in CI.

import { describe, it, expect } from 'vitest';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const SKIP = new Set(['node_modules', 'test-results', 'playwright-report', 'tests']);

function servedFiles(dir, prefix = '') {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    if (SKIP.has(entry.name) || entry.name.startsWith('.')) return [];
    const rel = prefix + entry.name;
    return entry.isDirectory() ? servedFiles(join(dir, entry.name), rel + '/') : [rel];
  });
}

describe('application source', () => {
  it('keeps Markdown knowledge documents outside the web root', () => {
    // Vitest runs from docs/
    const markdown = servedFiles(process.cwd()).filter(file => file.endsWith('.md'));
    expect(markdown).toEqual([]);
  });
});
