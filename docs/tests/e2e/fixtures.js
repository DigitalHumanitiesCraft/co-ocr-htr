import { test as base, expect } from '@playwright/test';

export const test = base.extend({
    context: async ({ context, baseURL }, use) => {
        const origin = new URL(baseURL).origin;
        // A custom provider may use any hostname or a second local port.
        await context.route('**/*', route => {
            const url = new URL(route.request().url());
            if (url.origin !== origin) return route.abort('blockedbyclient');
            if (url.pathname.endsWith('/config.local.js')) return route.fulfill({ status: 404, body: '' });
            return route.continue();
        });
        await use(context);
    },
});

export { expect };
