# Security and privacy

Open the synthetic demo or import a local image and PAGE-XML to compare, correct and export text without credentials. A local file stays in the browser during these operations. The application has no server for project storage. The browser still requests application files from the site serving the editor.

## Network boundaries

| Action | Information sent |
|---|---|
| Open an external IIIF document | The browser requests the manifest and image resources from their hosts. |
| Test a connection or refresh available models | The [connection service](../docs/js/services/provider-connection.js) requests a model list for Gemini or Ollama. OpenAI and Anthropic receive a short test message and Mistral receives a small test image. These requests can incur charges. |
| Transcribe an image | The configured recognition endpoint receives page content. Prompt-based recognition can include document context and project rules. |
| Request an image description | The description adapter uses Gemini even if another provider handles transcription. It sends the image and the description prompt. |
| Run local validation rules | The rule engine processes the transcription in the browser. |
| Request Large Language Model (LLM) review | The review endpoint receives transcription text and the review prompt. The optional staged review can include project context and earlier suggestions. |

Check the configured endpoint and the material before each external operation. A local Ollama installation can process an image on the same machine. A custom endpoint can point elsewhere. Choosing a cloud validator can send transcription text off the machine even when recognition runs locally. For OCR-only recognition, the reader must explicitly select a separate provider to enable LLM review. A saved key alone does not select one.

The [provider registry](../docs/js/services/llm-providers.js) defines the built-in choices. The browser calls the provider directly, so the operator of a configured endpoint receives the request. Cloud requests may incur charges. If you choose cloud processing, use credentials scoped to the task and check available spending controls with the provider.

## API keys

The model dialog keeps entered keys in browser memory by default. Saving a key persistently stores it unencrypted in the `apiKeys` store of IndexedDB. A saved key can be loaded on the next visit. Avoid persistence on shared or untrusted devices. The application uses localStorage for other [project and session data](DATA-SCHEMA.md#storage-schemas).

The adapters send credentials in request headers. Gemini uses `x-goog-api-key`, OpenAI and Mistral use bearer tokens, Azure Mistral uses `api-key`, and Anthropic uses `x-api-key` with the explicit browser access header `anthropic-dangerous-direct-browser-access`. The built-in Ollama configuration requires no key. Browser developer tools, scripts running in the application origin and sufficiently privileged extensions can expose credentials. The origin comprises the protocol, host and port. Different paths on the same origin do not isolate browser storage.

To remove persisted keys, choose Settings and then Delete Saved API Keys. Close all application tabs to discard other in-memory copies. Removing a local copy has no effect on a credential issued by a provider. If a key has been disclosed, revoke it with that provider.

## Local data and downloads

IndexedDB can contain images, project rules, text, provider replies and document descriptions. A session interrupted during saving can leave a recovery copy in localStorage. Custom prompts can also persist there. Keep independent copies of source files and corrected downloads before clearing site data or changing browser profiles.

Inspect individual downloads and ZIP contents before sharing. JSON and Markdown include available image descriptions even when metadata is disabled. The dialog initially includes validation results, which can expose a raw provider reply in JSON. Enabling metadata can add [custom prompts](DATA-SCHEMA.md#export-formats). File names and text may identify people regardless of the settings.

The [service worker](../docs/sw.js) caches listed application assets and the demo. Project data and provider requests stay outside this cache.

## Untrusted content

Treat file names, XML text and attributes, remote image labels, project rules and provider output as untrusted. A document can include instructions that influence an LLM response. Compare suggested changes with the source image before accepting them.

The editor places text in a text area. Prefer `textContent` when rendering text elsewhere. If a template requires HTML, escape interpolated input for its context. The XML exporter escapes text and filters disallowed control characters. Markdown table cells escape the less-than sign and vertical bar. Other fields, including a description, can contain Markdown. Use a renderer that restricts embedded HTML and remote resources when viewing untrusted output.

The application bundles its [libraries and fonts](../docs/vendor/VERSIONS.txt) locally. The HTML does not declare a Content Security Policy. Review any hosting policy separately. Run the editor on a dedicated origin, follow the [deployment checks](../DEPLOYMENT.md#check-the-published-files) and keep secrets outside the web root. The application ignores `config.local.js`.

## Reporting a problem

Use [GitHub Issues](https://github.com/DigitalHumanitiesCraft/co-ocr-htr/issues) for public reports that can be reproduced safely with synthetic data. Keep API keys, private files and sensitive details out of public reports.
