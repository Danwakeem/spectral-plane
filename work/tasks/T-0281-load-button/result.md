# T-0281 result

Made by the executive (a few lines), reviewed independently. Built on the tip of T-0280 (#337) and rebased onto main after that merged.

## What changed

- `workers/api/src/page-preview.html`: a `<button id="load" hidden>Load the page</button>` after `#status`; `load()`'s catch shows it when the error is the host's, with "This chat app shows a page after one press." for an answer matching `needs a click`, else T-0278's words; `load()` and `showError()` hide it; its click calls `load()` (the press is the user activation Grok wants). CSS: under the words, above the room the short view keeps for the menu.
- `workers/view/browser-test/chat-preview-host/host.js`: `hostWantsPress`, a host that refuses the first tool call with Grok's words.
- `workers/view/browser-test/chat-preview.test.mjs`: one new case; the T-0278 case also expects the button.
- `workers/api/README.md`.

## Evidence

- From the founder, in Grok (2026-12-29): the error text above; after ⋯ → Reload the page loaded and filled in from its saved data. So one press suffices there. ChatGPT and Claude load without a press.
- Checks (scratch clone at the branch's base plus this change, `npm ci`, `npm run build:app`): browser `chat-preview.test.mjs` and `sizing.test.mjs` exit 0, 71 passed; `npm run check` 0; workers 2070 passed; smoke exit 0; `scripts/deploy-guard` 0.

## Not done

Not tried in Grok: the founder's to try after the deploy. Whether Grok counts a press on this button as its "click in the app" is expected (Reload in the menu did) but confirmed only by that try.
