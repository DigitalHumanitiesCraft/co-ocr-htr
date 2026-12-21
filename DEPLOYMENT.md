# Deployment

coOCR/HTR is a static browser application served from `docs/` without a build step. All runtime libraries (`OpenSeadragon`, `JSZip`) and fonts (`Inter`, `JetBrains Mono`) are vendored under `docs/vendor/`.

## GitHub Pages

Configure GitHub Pages in the repository settings to serve from branch `main` and folder `/docs`. Do not copy `knowledge/` or Markdown documentation into `docs/`; `docs/tests/publication.test.js` guards this boundary.

## Container (Podman or Docker)

Build and run the static unprivileged container using the root `Containerfile`:

```bash
podman build -t coocr-htr -f Containerfile .
podman run --rm -p 8080:8080 coocr-htr
```

With Docker, replace `podman` with `docker`. The image copies only the runtime assets from `docs/` and excludes `tests/`, `node_modules/`, `package*.json`, and any local `config.local.js`.

## Local development

Serve `docs/` over HTTP (required for ES modules, `fetch()` of i18n dictionaries, and the service worker):

```bash
cd docs
npx serve . -l 3000
```

Optionally copy `docs/config.local.example.js` to `docs/config.local.js` (gitignored) to pre-configure local provider keys or an Ollama endpoint during development.
