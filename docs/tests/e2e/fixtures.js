// Block legacy key files and provider traffic even if the development server changes.
import { test as base, expect } from '@playwright/test';

const LLM_HOSTS = [
    'generativelanguage.googleapis.com',
    'api.openai.com',
    'api.anthropic.com',
    'api.mistral.ai',
    'openai.azure.com',
    'services.ai.azure.com',
    'localhost:11434',
];

export const test = base.extend({
    context: async ({ context }, use) => {
        await context.route('**/config.local.js', route => route.fulfill({ status: 404, body: '' }));
        await context.route(url => LLM_HOSTS.some(host => url.host.includes(host)), route => route.abort());
        await use(context);
    },
});

export { expect };
