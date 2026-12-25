# Contributing to coOCR/HTR

Report a problem in [GitHub Issues](https://github.com/DigitalHumanitiesCraft/co-ocr-htr/issues). Include the browser, the steps that reproduce the problem and what you expected to see. For an import or export issue, a small synthetic example helps others reproduce it. Keep credentials, private documents and identifiable screenshots out of public reports.

## Run the checks

Use Node.js 22 and start in the repository root. Stop any local server using port 3210 first. Playwright starts its own copy of the application on that port.

```sh
cd docs
npm ci
npm run lint
npm run typecheck
npx vitest run
npx playwright install --only-shell chromium firefox webkit
npm run test:e2e
node scripts/check-offline.js
```

On Linux hosts missing browser libraries, the [CI workflow](.github/workflows/ci.yml) includes the Playwright system dependency installation. For a manual check, run `npm run serve` in `docs/` and follow the [correction exercise](README.md#try-a-correction-without-a-key).

The tests need no provider credentials. Import `test` and `expect` from [fixtures.js](docs/tests/e2e/fixtures.js) in browser tests and mock provider responses. The fixture allows the exact test origin. Intercept simulated responses explicitly in the test. See [Testing](knowledge/TESTING.md) for the scope of each suite.

## Prepare a pull request

1. Work on a branch in your fork and keep each pull request focused on one change. Check the relevant [project notes](knowledge/INDEX.md) before changing behavior.
2. Keep the application runnable with native JavaScript modules and CSS. Use the existing [design tokens](docs/css/variables.css) and update both language files in [i18n](docs/i18n/) for user-facing changes.
3. Treat imported files and provider output as untrusted text. Prefer `textContent` when displaying them. Keep provider access optional and preserve the ability to edit and export without credentials.
4. Include a regression check for a bug fix. For changes to PAGE-XML, verify the exported text and layout against the [data model](knowledge/DATA-SCHEMA.md#page-text-regions). For changes to published files, follow the [deployment checks](DEPLOYMENT.md#check-the-published-files).
5. Open a pull request against `main`. Explain the problem, the change and what you tested. Update the relevant documentation and include a screenshot using the synthetic demo for visible changes.

Contributions are licensed under [CC BY 4.0](LICENSE). Identify the source and redistribution terms for any third-party material.
