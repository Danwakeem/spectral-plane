---
task: T-0200
reviewer: independent-review
model: claude-opus-5-5
reviewed_head: b33614c1e1d5506aab2094e535e0771d184293ae
verdict: fail
---

# T-0200 independent review

I reviewed `git diff origin/main...HEAD` in `.worktrees/T-0200`. The merge base is `origin/main`, `fa83ff7`. The feature works as the result says, and the security check of `speckFocus` is clean. One blocker: the new `speckFocus` message can arrive after the app has already moved focus elsewhere and take it back into the frame. This makes an existing step of `app-comments-react.test.mjs` fail about one run in three. The fix is one line (B1).

## What I ran

| Command | Result |
| --- | --- |
| `npm run lint:react` | clean |
| `npm run check` | clean |
| `npm run build:app` | built |
| `npx vitest run --project workers` | 58 files, 1531 passed |
| `vitest.browser.config.ts`, each file alone: `app-comment-write-react` / `page-view-react` / `page-invites-react` | 13 / 1 / 1 passed |
| same, `app-comments-react`, **9 runs on the branch** | **6 passed, 3 failed**: 1 of 12 tests failed each time, the T-0187 popover test. In the 2 runs whose log I kept, it failed at `app-comments-react.test.mjs:328` (`count(pop, 0)` after Escape). Load average was 5 to 9. |
| same file, **6 runs on `origin/main`** (a scratch `git archive` copy, its own `build:app`) | 6 passed |
| same file, **6 runs on the branch plus the B1 one-line fix** (a scratch copy) | 6 passed |
| Other browser files that open a popover, use comment bubbles or load `page-comments-lib.js`: `no-sideways-scroll-react` 23, `app-react` 12, `comments` 40 (+3 skipped), `restricted-pages` 7, `folders-react` 12, `access-account-react` 19, `pins-react` 7, `look` 20, `comment-library` 2, `chat-preview` 42 | all passed |
| Scratch Playwright probe `$TMPDIR/spectral-plane/T-0200-review/probe.mjs` (its own test stack, 1280×900, Chromium) | 18 of 19 checks passed; the race measurement is below |

None of the added lines contain `useEffect`, `useLayoutEffect`, `useInsertionEffect`, `setTimeout`, `setInterval` or `requestAnimationFrame`. The tests add no real waits.

## Criteria

1. **Escape keeps a typed reply. Pass.** In the probe, with "my draft" typed in a popover reply, Escape leaves the popover open with the text. A second Escape does the same, and so does a press on the app header. A reply of only spaces counts as empty, and Escape then closes the popover. With no reply box open, Escape closes as before. The close button closes the popover and drops the draft, as the result says: reopening the bubble shows no reply box. The T-0198 scroll rule still holds. With no reply, a frame scroll closes the popover. With a typed reply, a wheel scroll over the still copy leaves the popover and the text alone.
2. **Focus after Send reply and Cancel is not `<body>`. Pass.** After Send reply, focus is on the popover (`DIV[data-popover]`), and it is still there 500 ms later, after the live frame came back. After Cancel, focus is on the popover too.
3. **Focus after Escape goes to the bubble. Pass, with a note.** When no reply box was open, Escape puts focus on the iframe and, inside it, on bubble 1 (`shadowRoot.activeElement.dataset.n === "1"`). That includes the Escape right after Send reply. Enter on the focused bubble opens its popover again, so the keyboard round trip works. With a reply box open (an empty one, or one closed with the close button), focus goes to the IFRAME but not to the bubble. The live frame is redrawn after the reply ends, so `drawn` is empty and no `speckFocus` is sent. The contract allows the frame as a fallback, so this passes, but the result does not say so (S1).
4. **Assertions in the existing popover test, one width, no real waits. Pass.** Bubble focus, Escape keeping "kept", and focus after Cancel are all asserted. The `app-comment-write-react` change is a faithful update, not a weaker test. The old step ("type, Escape → reply box and popover gone") now types, presses Escape, and checks that the popover is still there and the text is still "never sent". Then it presses the close button and makes the same two checks as before (no reply box, no popover), plus that the frame is back. That is exactly the new rule: Escape keeps the words, and the close button drops them. The no-text Escape path is still covered in `app-comments-react` (Escape after Cancel closes the popover and puts focus on the IFRAME). A new assertion also checks focus after Send reply.
5. **Commands pass. Fail.** `app-comments-react` does not pass reliably: 3 failures in 9 runs on the branch, against 0 in 6 on `origin/main`. The cause is B1. Every other command passes.

## Blocker

**B1. A delayed `speckFocus` takes focus from a popover that opened in the meantime.** `focusFrame(n)` focuses the iframe, then posts `{ speckFocus: n }`, which arrives later. If the app moves focus before it arrives, the frame still runs `b.node.focus()` and pulls focus back into the frame. For example, a new popover can open and Radix can focus it. The test does exactly this at lines 323 to 327: Escape closes a popover, the frame at once sends a `speckBubble` that opens another, and Escape is pressed. When focus has been taken, that keydown goes to the frame's document, the popover does not close, and line 328 times out. In the probe, after Escape plus an immediate `speckBubble`, focus ended on the IFRAME 8 times in 20. With a 300 ms gap it happened 0 times in 10, so a person at human speed will rarely see it. A busy page script could delay the message long enough to take focus from whatever the person did next, for example the Comments toggle. But CI will fail this file about one run in three, so criterion 5 fails.

Fix, verified in a scratch copy: in `workers/api/src/page-comments-lib.js`, focus the bubble only while the frame still has the focus the app just gave it.

```js
if (b && b.node.style.display !== "none" && document.hasFocus()) b.node.focus();
```

With this line the race went to 0 of 20, every other probe check gave the same result (bubble 1 focused after Escape, after Send reply, and on the keyboard round trip), and `app-comments-react` passed 6 runs out of 6.

## Security (`speckFocus`)

- **Who can send it, and what it takes.** The frame takes it only when `event.source === window.parent`, the same check as every other message. The only thing read from the message is `data.speckFocus`, compared with `===` to the `n` of the bubbles the frame drew itself (`shown`). A string, object or unknown number matches nothing. The only effect is `focus()` on the frame's own bubble button. There is no selector, no text, and no reply.
- **The app sends it** only from `onCloseAutoFocus`, with `popped.number`, and only if `drawn.has(number)`, which the app holds. A page can make the app send it by closing popovers on purpose (forged `speckBubble`, `speckScroll` or `speckAway`, all existing). The result is a bubble focused in the page's own document, which the page's script could do anyway. Since T-0198, keystrokes after Escape already went to the frame's document, so the page gains no new keystrokes either.
- **Messages forged to the app.** The app has no new message handler. The changed handlers are a keydown handler in the app's own document, Radix's Escape and outside-press callbacks, and two click handlers. A cross-origin frame can trigger none of these.
- **Publish keys, take-down and the public viewer** are untouched. No boundary is open.

## Suggestions (not blocking)

- **S1.** Say in the result that after Escape or the close button with a reply box open, focus goes to the frame and not to the bubble, because the live frame is redrawn and has no bubbles yet.
- **S2.** There is a mixed state: a popover open for thread 1 and a sidebar reply with text for thread 2. In the probe, pressing Reply in the list did not close the popover. Escape then does nothing: the popover stays open and the sidebar reply stays. On `main`, that Escape closed the popover and dropped the sidebar reply. No words are lost, and Cancel still works. It is rare and harmless, but the page-level condition (`view.popover !== null && …`) could check that the reply being written is the popover's own thread.
- **S3.** In the probe, Escape in the sidebar reply box (no popover open) closes the box as before, and focus then falls to `<body>`. This is not changed by T-0200. It could be a follow-up alongside N2.

## Alignment

Within scope: the three named files, plus the two tests. FDN-027 holds. AP-009 does not apply (no core changes). AP-017: the assertions sit in the existing test at one width. The new `speckFocus` path makes that test non-deterministic until B1 is fixed.
