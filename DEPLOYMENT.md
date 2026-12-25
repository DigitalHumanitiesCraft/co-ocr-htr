# Deployment

coOCR/HTR runs as a static site. The browser loads JavaScript modules, fonts and libraries directly from the site. Keep credentials outside the web root. The application does not load `config.local.js`. For provider access, each user configures their own browser session.

## Local server

With Node.js 22 installed, run the following commands in the repository root.

```sh
cd docs
npm run serve
```

Open [localhost:3210](http://localhost:3210/). To use another port, run `npm run serve -- 8080`. The [local server](docs/scripts/serve.js) binds to localhost and limits access to application files. A generic file server pointed at the checkout can expose development files and historical samples.

## Container

Build the [Containerfile](Containerfile) in the repository root using Podman or replace `podman` with `docker`.

```sh
podman build -t coocr-htr -f Containerfile .
podman run --rm -p 127.0.0.1:8080:8080 coocr-htr
```

Open [127.0.0.1:8080](http://127.0.0.1:8080/). The image serves the selected static files on port 8080 as an unprivileged user.

## GitHub Pages

For branch-based hosting, select `main` and `/docs` as the Pages source. Keep Jekyll processing enabled so that [the exclusion list](docs/_config.yml) applies. An unfiltered copy of `docs/` bypasses these exclusions. If you use another publishing workflow, package only the runtime files listed in the [Containerfile](Containerfile).

## Check the published files

Run `node tools/check-deployment.mjs` in the repository root to test the local server. To check a built site as well, pass the output directory, for example `node tools/check-deployment.mjs _site`. The [CI workflow](.github/workflows/ci.yml) runs this check on the Jekyll build. With development dependencies and the [Playwright browsers](CONTRIBUTING.md#run-the-checks) installed, run `node docs/scripts/check-offline.js _site` against that build. The check serves the project under its Pages path, waits for service worker control, drops connections at the server and opens the cached demo in each engine. When adding runtime files, check the local server, container copy list, Pages exclusions and [offline cache](docs/sw.js) together.

After deployment, verify the actual site under its configured base URL. Load the synthetic ledger, correct a line and download the result. Check that the server returns HTTP 404 for `config.local.js`, `tests/publication.test.js`, `package.json`, `samples/flechte/page_001.jpg`, `knowledge/INDEX.md`, `CLAUDE.md`, `CLAUDE.local.md` and `AGENTS.md`. These checks apply to the website. Public repository files remain accessible through GitHub.
