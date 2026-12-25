import { test as base, expect } from '@playwright/test';

/** @type {WeakMap<import('@playwright/test').BrowserContext, Set<string>>} */
const blocked = new WeakMap();

export function blockedRequests(context) {
    return blocked.get(context);
}

export const test = base.extend({
    context: async ({ context, baseURL }, use) => {
        const denied = new Set();
        blocked.set(context, denied);
        const origin = new URL(baseURL).origin;
        // A custom provider may use any hostname or a second local port.
        await context.route('**/*', route => {
            const url = new URL(route.request().url());
            if (url.origin !== origin) {
                denied.add(url.href);
                return route.abort('blockedbyclient');
            }
            if (url.pathname.endsWith('/config.local.js')) return route.fulfill({ status: 404, body: '' });
            return route.continue();
        });
        await use(context);
    },
});

export { expect };
