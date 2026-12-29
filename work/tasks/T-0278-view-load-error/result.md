# T-0278 result

Made by the executive (a few lines), reviewed independently.

## What changed

- `workers/api/src/page-preview.html`: the bridge keeps the host error's `code`; a new `hostSaid(error)` builds " The chat app answered: <message> (code <n>)." from a host error (message as text, white space collapsed, cut to 200 characters; integer code only); `load()` appends it to "The page could not be loaded.". An error that is not the host's adds nothing. Our own server's refusal is a tool result, not an error, and still reads "This page is not available."
- `workers/view/browser-test/chat-preview.test.mjs`: one new case, a host that refuses `preview_page`.
- `workers/api/README.md`: a line beside the T-0116 note.

## What is known about Grok

From the code: the tool result reached the view with `structuredContent.artifactId` (otherwise `load()` is never called), and the host then answered `tools/call preview_page` with an error. Not known: why. `preview_page` is app-only (`_meta.ui.visibility: ["app"]`); ChatGPT answers the view's call to another app-only tool (`save_comment`) with "MCP Resource not found" (T-0116) but does forward `preview_page`. The founder's next try in Grok, after this deploys, shows the host's words.

## Checks (scratch clone of main at 47f48e0 plus this change, `npm ci`, `npm run build:app`)

- `npx vitest run --config vitest.browser.config.ts workers/view/browser-test/chat-preview.test.mjs`: exit 0, 51 passed.
- `npm run check`: exit 0. `npx vitest run --project workers`: exit 0. `--project smoke`: exit 0. `scripts/deploy-guard`: exit 0.

## Not done

No fallback for a host that will not forward `preview_page`: that waits for the cause.
