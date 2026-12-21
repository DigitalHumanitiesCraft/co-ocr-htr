/**
 * Service worker fetch strategy: a deploy must reach returning visitors, so
 * same-origin requests go to the network first and use the cache only offline.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// Vitest runs from docs/ (vitest.config.js); import.meta.url is not a file URL under jsdom
const SW_SOURCE = readFileSync(join(process.cwd(), 'sw.js'), 'utf8');

function loadWorker({ cached, network }) {
  const listeners = {};
  const cache = { put: vi.fn(), addAll: vi.fn() };
  const env = {
    self: {
      location: { origin: 'https://example.org' },
      addEventListener: (type, fn) => { listeners[type] = fn; },
      skipWaiting: vi.fn(),
      clients: { claim: vi.fn() }
    },
    caches: {
      match: vi.fn(async () => cached),
      open: vi.fn(async () => cache),
      keys: vi.fn(async () => [])
    },
    fetch: vi.fn(network),
    Response: { error: () => 'network-error' }
  };
  new Function('self', 'caches', 'fetch', 'Response', 'console', SW_SOURCE)(
    env.self, env.caches, env.fetch, env.Response, { log() {}, error() {} }
  );
  return { listeners, env };
}

function fire(listeners, url) {
  let responded;
  listeners.fetch({
    request: { url, method: 'GET', headers: new Map([['accept', 'text/javascript']]) },
    respondWith: (promise) => { responded = promise; }
  });
  return responded;
}

describe('service worker fetch', () => {
  let fresh;

  beforeEach(() => {
    fresh = { status: 200, clone: () => 'clone', body: 'new' };
  });

  it('should serve the network response even when an older copy is cached', async () => {
    const { listeners } = loadWorker({ cached: { body: 'old' }, network: async () => fresh });
    expect(await fire(listeners, 'https://example.org/js/main.js')).toBe(fresh);
  });

  it('should fall back to the cache when the network fails', async () => {
    const old = { body: 'old' };
    const { listeners } = loadWorker({ cached: old, network: async () => { throw new TypeError('offline'); } });
    expect(await fire(listeners, 'https://example.org/js/main.js')).toBe(old);
  });

  it('should only precache existing files and include i18n and core modules', () => {
    const match = SW_SOURCE.match(/const STATIC_ASSETS = \[([\s\S]*?)\];/);
    expect(match).not.toBeNull();
    const assets = [...match[1].matchAll(/'(\.\/[^']*)'/g)].map(m => m[1]);
    expect(assets).toContain('./js/services/i18n.js');
    expect(assets).toContain('./i18n/de.json');
    expect(assets).toContain('./i18n/en.json');
    expect(assets).not.toContain('./js/ui.js');
    for (const rel of assets) {
      if (rel === './') continue;
      expect(existsSync(join(process.cwd(), rel)), `missing precache asset ${rel}`).toBe(true);
    }
  });

  it('should skip API hosts including Ollama with port and Mistral', () => {
    const { listeners, env } = loadWorker({ cached: null, network: async () => fresh });
    env.self.location.origin = 'http://localhost:11434';
    expect(fire(listeners, 'http://localhost:11434/api/generate')).toBeUndefined();
    expect(fire(listeners, 'https://api.mistral.ai/v1/ocr')).toBeUndefined();
  });
});
