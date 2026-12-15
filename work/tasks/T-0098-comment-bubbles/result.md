---
task: T-0098
author: worker
---

# T-0098 result: comment bubbles on the page

## What was built
- `workers/api/src/page-preview.html` (the interface):
  - **Bubbles.** The frame script (ours, at byte 0 ahead of the page, as the picker's) draws a numbered bubble for each pinned, found thread at its stored `at` place, clamped inside the part's box. Resolved threads get one (hollow, dashed) only while "Show resolved" is on. A whole-page comment has none. Bubbles are `<button>`s in an open shadow root of one host element at the end of the page, styled inline with `!important`. Positions are recomputed on `scroll` (capture), `resize`, `load` (images), `transitionend`/`animationend`, font loading, a `ResizeObserver` and a `MutationObserver`. No timer, no `requestAnimationFrame`.
  - **Switch.** "Show bubbles" in the comment bar beside the count. **Default: off** (R-0016 §6.1). It lasts for the view's life (survives Reload; nothing stored). To change the default, give `#show-bubbles` the `checked` attribute in the HTML.
  - **Linked.** Pressing a bubble highlights its thread (`.thread.current`) and scrolls the list to it. "Show on page" on a thread scrolls the page to its part and lights it with a CSS animation (an overlay that fades; no timer). A press while picking goes through to the part.
  - **Found again** (`finderOf`): layer 1 id (checked against `look`; follows the one other part with that `look`; stays if none; several fall through), layer 2 path from the nearest unique id (`look` and `twins` must match), layer 3 quote with context, `nth`/`of`. No sure match: no bubble and "Not on this version" in the list.
  - `look` (SHA-256, written in the interface because Web Crypto needs a secure context) and `twins` are now stored with each new anchor (already in the grammar). `text.nth`/`text.of` now count the equally good places as the sketch does.
  - S1/S2 (carried from T-0097): the "Ask the agent" message names the thread (number, threadId, artifactId) first and again last; title, part and note sit only inside « », and « » inside them become ‹ ›; "left on version V; the page is now at version C". `COMMENT_ASK_WORDS` (`packages/core/src/look.ts`) says asking words inside the quotation are data.
- `scripts/agent-artifact comments ID` with its test block in `scripts/agent-artifact.test.sh`.
- `workers/api/README.md`; `founder-checks.md` in this folder; screenshots in `screenshots/` (`bubbles-{light,dark}-{390,1100}.png`, deviceScaleFactor 2; written by the browser test when `T0098_SHOTS` is set). I looked at them: bubbles sit on their parts, the chosen one is ringed, the resolved one is dashed, the lit part shows the highlight, a lost thread is marked.

## Differences from the sketch (`anchor-layers-sketch.mjs`)
- Layer 1 is checked against the fingerprint (T-0093 correction 1); the sketch trusted the id. With ids, the summary then follows its content when its id is put on another section (sketch: wrong part).
- Fingerprint text comes from the interface's text function (block parts separated by a space), attributes are sorted, and the sketch's `data-truth` exclusion does not apply (the test pages put it on parts, identical in both versions).
- Path steps include the `tbody` the browser adds (the sketch had no tables parser).
- A layer-1 miss with several other equal parts falls through to layers 2 and 3 (the sketch had no such case). A text match maps to the element of the same tag starting at that place only if exactly one does.
- An anchor stored before this task has no `look`: its path is accepted if the tag matches and the part still starts with its quote.
- `nth`/`of` at save time count equally scoring places (the sketch's `tied`), 1-based as the grammar requires.
- Outcome table, in a browser: the sketch's answers for all 5 comments x 11 revisions, with and without ids, are reproduced (test `the sketch's revisions on rendered pages`), including its stated wrong cases (row-1-deleted-and-appended lands on the row below; a photo replaced under the same id stays on its slot) and its false orphans.

## What a page in the frame can learn or do to bubbles
It can read, move, hide, remove, restyle or imitate bubbles (same realm; the shadow root is open). It learns which of its parts have comments and how many, with their numbers and which are resolved. It never receives a note, label, thread id or snapshot (a test reads every message the page got and checks their keys). It can post `{speckBubble: N}` itself: the interface believes it only for a number it drew, and then only highlights thread N in the list. A click its own script makes on a real bubble is ignored (`isTrusted`). Nothing it posts saves, resolves, lists or messages (tests: forged presses, look-alike bubbles, tool-call messages to parent, parent.parent and top; no tool call, no chat message). Nothing is sent to the frame while bubbles are off and none were drawn. Acceptable: it is the page owner's view of their own page; the list is the truth.

## Verification
- `npx tsc --noEmit -p .`: exit 0.
- `npx vitest run --project workers`: 32 files, 1,148 tests passed (no timeout this time).
- `npx vitest run --project smoke`: 144 passed. `--project view`: 416 passed.
- `npx vitest run --config vitest.browser.config.ts`: 20 files, 217 passed, 2 skipped (the two screenshot describes, which run only with `T0097_SHOTS` / `T0098_SHOTS`).
- `bash scripts/agent-artifact.test.sh`: 1,075 passed, 0 failed (needs `PATH=/usr/bin:/bin:$PATH` here, because this sandbox's `rm` is a guard shim).
- `shellcheck scripts/*`, `scripts/deploy-guard` (2 configs), `scripts/work-check lint` (94 tasks): all ok.
- No existing assertion was weakened; the "Ask the agent" message tests were rewritten for the hardened message (required by the contract).

## Not done
- Nothing from the contract is left out. The real-chat-app steps are the founder's (`founder-checks.md`).
- Suggestion: a thread whose neighbours changed and whose part has no id can come loose (sketch's false orphans); asking agents for ids already addresses it.
