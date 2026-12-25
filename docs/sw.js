/**
 * Service Worker for coOCR/HTR Workbench
 * Enables offline functionality by caching static assets
 */

// Bumping the version makes browsers install this worker and drop the old cache.
const CACHE_PREFIX = 'coocr:' + self.registration.scope + ':';
const CACHE_VERSION = CACHE_PREFIX + 'v18';

// Static assets to cache on install
const STATIC_ASSETS = [
    './',
    './index.html',
    './help.html',
    './about.html',
    './manifest.json',
    './samples/index.json',
    './samples/example/ledger.png',
    './samples/example/ledger.xml',
    './favicon.svg',
    // CSS
    './css/variables.css',
    './css/base.css',
    './css/layout.css',
    './css/components.css',
    './css/viewer.css',
    './css/editor.css',
    './css/validation.css',
    './css/dialogs.css',
    './css/pages.css',
    './css/styles.css',
    // JavaScript - Main
    './js/main.js',
    './js/state.js',
    './js/pageData.js',
    './js/sessionData.js',
    './js/editor.js',
    './js/viewer.js',
    './js/pwa.js',
    // JavaScript - Services
    './js/services/storage.js',
    './js/services/llm.js',
    './js/services/llm-transport.js',
    './js/services/llm-streams.js',
    './js/services/llm-error.js',
    './js/services/llm-review.js',
    './js/services/page-import.js',
    './js/services/provider-connection.js',
    './js/services/llm-prompts.js',
    './js/services/llm-providers.js',
    './config/instance.json',
    './js/services/export.js',
    './js/services/validation.js',
    './js/services/samples.js',
    './js/services/i18n.js',
    './js/services/postprocess.js',
    // JavaScript - Parsers
    './js/services/parsers/page-xml.js',
    './js/services/parsers/mets-xml.js',
    // JavaScript - Components
    './js/components/dialogs.js',
    './js/components/projects.js',
    './js/components/export-dialog.js',
    './js/components/model-dialog.js',
    './js/components/iiif-dialog.js',
    './js/components/upload.js',
    './js/components/transcription.js',
    './js/components/description.js',
    './js/components/validation.js',
    './js/components/context.js',
    './js/components/thinking.js',
    './js/components/batch-progress.js',
    // JavaScript - Utils
    './js/utils/constants.js',
    './js/utils/dom.js',
    './js/utils/textFormatting.js',
    './js/utils/iiifLabel.js',
    './js/utils/lineAlign.js',
    './js/utils/osdSvgOverlay.js',
    './js/utils/panelResize.js',
    './js/utils/tooltips.js',
    './js/utils/validationResize.js',
    // Translations
    './i18n/de.json',
    './i18n/en.json',
    // Assets
    './assets/logo.png',
    './assets/logo-icon.png',
    // Vendored libraries, so viewer and ZIP export work offline
    './vendor/openseadragon/openseadragon.min.js',
    './vendor/jszip/jszip.min.js',
    // Fonts (latin subsets; latin-ext is fetched on demand)
    './vendor/fonts/fonts.css',
    './vendor/fonts/inter-latin.woff2',
    './vendor/fonts/jetbrains-mono-latin-wght-normal.woff2'
];

const assetURLs = new Set(STATIC_ASSETS.map(path => new URL(path, self.registration.scope).href));

/**
 * Install event - cache static assets
 */
self.addEventListener('install', event => {
    console.log('[SW] Installing service worker...');

    event.waitUntil(
        caches.open(CACHE_VERSION)
            .then(cache => {
                console.log('[SW] Caching static assets');
                return cache.addAll(STATIC_ASSETS);
            })
            .then(() => {
                console.log('[SW] Static assets cached');
                return self.skipWaiting();
            })
    );
});

/**
 * Activate event - clean up old caches
 */
self.addEventListener('activate', event => {
    console.log('[SW] Activating service worker...');

    event.waitUntil(
        caches.keys()
            .then(cacheNames => {
                return Promise.all(
                    cacheNames
                        .filter(name => /^coocr-v\d+$/.test(name) ||
                            (name.startsWith(CACHE_PREFIX) && name !== CACHE_VERSION))
                        .map(name => {
                            console.log('[SW] Deleting old cache:', name);
                            return caches.delete(name);
                        })
                );
            })
            .then(() => {
                console.log('[SW] Service worker activated');
                return self.clients.claim();
            })
    );
});

/**
 * Fetch event - serve from network, fall back to cache when offline
 */
self.addEventListener('fetch', event => {
    // Never cache projects, credentials, API requests or neighbouring sites.
    if (event.request.method !== 'GET' || !assetURLs.has(event.request.url)) return;

    // Network first, cache only as offline fallback. Cache-first kept serving
    // the modules of the first visit after every later deploy.
    event.respondWith(
        fetch(event.request)
            .catch(async () => {
                const cache = await caches.open(CACHE_VERSION);
                return (await cache.match(event.request)) || Response.error();
            })
    );
});

/**
 * Message event - handle commands from main thread
 */
self.addEventListener('message', event => {
    if (event.data === 'skipWaiting') {
        self.skipWaiting();
    }
});
