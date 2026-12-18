---
task: T-0174
author: worker
---

## Summary
The app's page view no longer parses the page's html. Placing comments, drawing bubbles and describing a pick now run inside the page's frame, which already holds the real document; the shell and the frame exchange small plain messages that the shell checks as data. No header, policy or sandbox changed. The Browse test's whole-run console watch is back, with `expect(violations).toEqual([])` after the private copy's page view.

## Design: what moved into the frame
- **Before:** `setPage` (`workers/api/app/src/lib/comment-view.ts`) ran `new DOMParser().parseFromString(page.html)` in the shell and `finderOf` / `placeThreads` / `bubbleItems` / `describe` / `acceptPick` on that copy.
- **After:** the shell keeps only the html *string* (to tell that the page changed while a note was being written). `workers/api/src/page-comments-lib.js` builds the frame script from more of its own functions (`textOf`, `sha256`, `attributesOf`, `lookOf`, `finderOf`, `describe`, `placeThreads`, `bubbleItems`, `fractionOf`, `cut`, `cutEnd`, and the constants they use). The script is the same inline script the frame already had (no new script, no new source), only longer (about 33 KB). The chat view gets the same longer script and sends none of the new messages; its own messages are unchanged.
- **Messages, shell to frame** (only from the shell's own window, believed by the frame only from `window.parent`, as before):
  - `{speckPlace: {seq, show, resolved, current, threads: [{n, anchor, resolved}]}}`: this page's pinned threads only; no note, no thread id. The frame finds each part in its own document, draws the bubbles and answers.
  - `{speckGoTo: n}`: "Show on page" for a number the frame placed.
  - `{speckPick: "on", describe: true}` / `{speckPick: "off"}`.
- **Messages, frame to shell:**
  - `{speckPlaced: {seq, placed: [n], changed: [n], drawn: [n]}}`: numbers only. The shell's new `acceptPlaced` believes it only for the latest `seq`, only for numbers that request named, with `changed` and `drawn` inside `placed`; one bad number refuses the whole message. `lost` is what was asked and not placed.
  - `{speckPicked: {chain: [{text, anchor}]}}`: the clicked part and up to eleven parts above it, each as `describe` records it (the first with `at`). The shell's new `acceptPicked` believes it only while picking: at most 16 parts, text of at most 300 characters, anchor `null` or a plain object within `ANCHOR_BYTES`, re-made from JSON. "Larger part" now walks this chain (the core has no document to walk any more); past its end it is the whole page, as before.
  - `{speckBubble: n}` and `{speckPick: "cancel"}` and `speckState` as before.
- **Other frame changes:** the pick's hover mark now puts the element's `style` attribute back exactly as it was (the old restore left `style=""` behind, which would change a part's fingerprint now that fingerprints are read from the live page); the click handler removes the mark before describing.
- The shell no longer calls `lib.finderOf`, `placeThreads`, `bubbleItems`, `describe`, `pathOf` or `acceptPick` (the chat view still does).
- **A guard added:** the Worker's bundler renamed an inner `cut` to `cut2` (found in the first browser run: the frame script threw "cut2 is not defined"). Arrows are now declared under their current `.name`, and the library throws at load if a constant the frame copies was renamed, so a rename fails the deploy's smoke check instead of silently breaking the frame.

## Files changed
`workers/api/src/page-comments-lib.js`, `page-comments-lib.d.ts`, `workers/api/app/src/lib/comment-view.ts`, `workers/api/README.md`, `workers/api/test/comment-frame-messages.test.ts` (new), `workers/view/browser-test/app-comment-write-react.test.mjs`, `workers/view/browser-test/browse-react.test.mjs`.

## Threat model
1. **Messages from the frame are untrusted.** The shell's handler still requires `event.source === frame.contentWindow`. Every field is validated as data: `acceptPlaced` (numbers, `seq`, subset checks), `acceptPicked` (shapes, sizes, plain JSON), `acceptPress` (unchanged), `acceptStateAsk` (unchanged). Text from the frame is drawn by React as text (`view.pick.text` in a `blockquote`). Nothing from a message navigates, posts or becomes markup. Evidence: `workers/api/test/comment-frame-messages.test.ts` (23 cases, passed) and the browser test `a page that forges messages` (two tests, passed): the old pick shape, malformed `speckPicked` (not an object, chain not a list, 17 parts, text a number, anchor a list, an anchor over the byte limit, a bad part after a good one), a `speckPlaced` with the wrong `seq` and with unasked numbers, and forged writes: none is believed, nothing is written, and the person's own click afterwards is recorded from the frame's own description. **A limit that is new:** a page can send a well-shaped `speckPicked` while the person is picking, and then the compose card shows the text and anchor the page claims (before, the shell derived the snapshot from the stored page, so a page could only name a part). The card shows exactly what would be recorded, the person must press Save, and the core validates the anchor (AP-009). The second forger test shows this and that nothing is saved.
2. **Headers and sandbox not weaker.** Header by header, before and after:
   - Shell `Content-Security-Policy` (`shellPolicy` in `app-react.ts`): unchanged; the file is not touched (`git diff origin/main --stat` lists no `app-react.ts`). The policy that made the old parse log is the one kept: `style-src 'self' 'nonce-…'`, `frame-src <app>/_frame/`, `script-src 'self'`.
   - Frame `Content-Security-Policy`, `Content-Type`, the other security headers (`frameHeaders` / `framePolicy` in `packages/core/src/preview-policy.ts`, `sandbox allow-scripts`, `frame-ancestors 'self'`, `connect-src 'none'`): unchanged, file not touched; `app-comment-view.test.ts` (exact frame header set) passed in the full workers project. The frame's inline script was already admitted by that policy; the script only grew.
   - The iframe's `sandbox="allow-scripts"`, `allow=""`, `referrerPolicy="no-referrer"` in `routes/page-comments.tsx`: unchanged, file not touched.
   - Viewer (`workers/view`): not touched.
   - The browser tests `app-comments-react` (the hostile-page probes: no cookie, no storage, no network, no navigation, no policy violation in the shell) passed, 11 of 11.
3. **A page cannot read other pages' comments or the session.** `speckPlace` carries only the anchors, numbers and resolved flags of the threads of the page shown (`state.threads` of this store), never a note, a thread id, a name, the csrf token or a key. A hostile page now learns its own threads' anchors (text of its own page, positions) in addition to the numbers it already learned; this is stated in the README.
4. **The public viewer is unchanged:** `workers/view` is not touched; `npx vitest run --project view` passed (15 files, 443 tests).

## Acceptance criteria
1. **Console error gone: reasoned, not seen.** `browse-react.test.mjs` has `expect(violations).toEqual([])` after the private copy's page view (the board has its own `<style>`), and passes here (4 of 4), but this Chromium did not log the message before either (T-0163). By the code: `setPage` no longer calls `DOMParser`, and `grep -rn "DOMParser\|parseFromString\|createHTMLDocument" workers/api/app/src` finds nothing, so the shell never parses page html; the only document that ever has the page's `<style>` is the frame, whose own policy admits it. **CI's Chromium is the real check.**
2. **Comments as before:** `app-comment-write-react` (10 of 11), `app-comments-react` (11 of 11), `page-invites-react` (1 of 1) passed, with no expectation removed from the pick, Larger, save, reply, resolve, bubble, Show-on-page, copy-request and focus tests (their anchors and snapshots are asserted). The one failure, the phone test (`has the Page and Comments tabs…`), fails the same way on the unchanged code of this branch (checked with my changes stashed: it stops at `getByText('I will.')` hidden); it is not from this change. Also passed: `comments.test` (the chat view, which shares the script; 40 passed, 3 skipped), `comment-library` (2), `save-comment` (14).
3. **Forged or malformed messages ignored:** `workers/api/test/comment-frame-messages.test.ts` (workers project) and the two forger browser tests.
4. **Commands** below.

## Existing test expectations changed
- `app-comment-write-react.test.mjs`, `a page that forges messages`: the two tests were about the old message `{speckPick: {from, steps, fx, fy}}`, "resolved in the stored page" (a part the stored page does not have becomes the whole page, out-of-range fractions kept). That message is no longer believed by the app (the frame describes the part), and there is no stored copy to resolve against. They are replaced by: (a) every malformed or unasked message and the old shape are ignored, and the person's own click is then recorded from the frame's description (snapshot asserted); (b) a well-formed forged pick is shown as the page claims before Save and nothing is written. The assertions that nothing is written and that a pick ends picking are kept.
- `browse-react.test.mjs`: the assertion PR #216 removed is back, and the watch's comment is rewritten.
- No expectation of any other test changed.

## Verification (commands run in the worktree)
- `npm ci`, `npm run build:app`: built.
- `npx tsc --noEmit -p .`: no output (pass). `npm run lint:react`: no output after the command line (pass).
- `npx vitest run --project workers`: 58 files, 1492 tests passed (includes the new file, 23 tests).
- `npx vitest run --project view`: 15 files, 443 tests passed.
- `npx vitest run --config vitest.browser.config.ts`: `app-comment-write-react` 10 passed, 1 failed (phone test, also fails without my change); `app-comments-react` 11 passed; `page-invites-react` 1 passed; `browse-react` 4 passed; `comments.test` 40 passed, 3 skipped; `comment-library` 2 passed; `save-comment` 14 passed.
- `scripts/work-check lint`: see the commit.

## Not verified / limits
- The console error itself: not reproducible in this session's Chromium; shown only by the code (above) and by the restored assertion, which CI's Chromium will check.
- `app-comment-write-react`'s phone test fails here with or without the change (an environment difference); CI is the check.
- Placing is now on the live document at the frame's `load` event. A part that a page's script builds after that is found only when the view places again (Reload, a new comment, a switch). Before, such a part was never found (the stored html has no script output), so nothing that worked is lost, but a page that rewrites its own text at load can now place a comment differently from the stored html.
- "Larger part" walks at most eleven levels above the pick (a deeper page jumps to the whole page).
- A page's script can change its own attributes, and then fingerprints come from the changed document (the same document the person sees).
- No smoke step added: nothing here is a new capability or a boundary the smoke can reach (it has no browser); the boundary tests are in the workers and browser projects.
