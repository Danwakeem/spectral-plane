---
task: T-0198
reviewer: independent-review
model: claude-opus-5-5
reviewed_head: 5ca2faa76c12aa3e8ab9365fe7545cb10f5b1f43
verdict: pass-with-notes
---

# T-0198 independent review

Reviewed `git diff 23968ab...HEAD` (base: PR #248's branch, T-0197) in `.worktrees/T-0198`. `node_modules/@spectral/{api,core,view}` link into this worktree.

## What I ran

| Command | Result |
| --- | --- |
| `npm run check` | clean |
| `npm run lint:react` | clean |
| `npx vitest run --project workers` | 58 files, 1525 passed, 0 failed |
| `npm run build:app`, then `vitest.browser.config.ts` on `app-comments-react`, `app-comment-write-react`, `page-view-react`, `page-invites-react`, `browse-react` | 5 files, 31 passed, 0 failed |
| Scratch Playwright probe (`$TMPDIR/spectral-plane/T-0198/probe/`, its own test stack, 1280×900, Chromium) | 1 run, every probe below |

The diff has no `useEffect`, `useLayoutEffect`, `useInsertionEffect`, `setTimeout`, `setInterval` or `requestAnimationFrame` (grep on the added lines). `modalOpen` is a DOM query run in the message handler and in `press`, not during render and not in an effect. The test file only gains lines (31 added, none removed), and its new waits are `expect.poll` and the existing 300 ms settle.

## Criteria, used the way a person would use them

1. **Scroll closes the popover.** Open bubble 1 and scroll with the **wheel** over the page: the frame scrolls 300 px, the popover closes, and focus is on the iframe. **Keyboard:** while the popover is open, focus is in it, so PageDown scrolls nothing and the popover stays (correct: the page did not move). After Escape, focus is on the frame and PageDown scrolls the page 748 px. Before this change, focus fell to `<body>` and PageDown did nothing. **Opening another bubble afterwards** works, every time. **A saved comment's own scroll into view**: I picked a part about 3,400 px down, scrolled the still copy back to the top and saved. The popover for #3 was still open 1.2 s later, and the frame stayed at 3,452 px. A later wheel scroll closes it, and bubble 1 opens again. **A resize with the popover open** (the frame reports scroll on resize too) leaves it open. **At device scale 1.5** with a fractional scroll (333.7), pressing a bubble opens a popover that stays open, so there is no spurious close from rounding. **Pass.**
   - **Draft reply.** While a reply is being written, the live frame is out of the document (T-0185) and the still copy sends no `speckScroll`. A wheel scroll over the still copy scrolls it by 650 px. The popover stays where it was, pointing at where the bubble used to be, and the draft is intact. The same happens with an empty reply box, so in practice the `replyText` rule is only a safety net, as `result.md` says. After **Send reply**, the live frame returns at the original offset (0), so the bubble is back under the popover, and the popover stays open with the reply in it. Cancel behaves the same. I judge this acceptable: the draft is safe, and the popover is back over its bubble as soon as the reply ends.
2. **Focus on close.** Escape, the close button, and a press on a blank part of the app each put focus on the IFRAME. A press on the Comments toggle leaves focus on the toggle. Opening Sharing from the menu while a popover is open puts focus in the dialog, and the popover's close does not take it. In none of these cases does focus land on `<body>`. **Pass.**
3. **Dialog guard.** With Sharing open, the frame sent 50 forged `speckBubble`s (threads 1 and 2), a `speckScroll` and a `speckAway`. No popover opened, and focus stayed in the dialog. The test covers the same case with one message. **Pass.**
4. **Box cap.** A forged box `{0,0,1e5,1e5}` gave a popover of 304×211 at (16,117). One at `{1200,800,1e5,1e5}` gave 304×211 at (960,626), inside the 1280×900 window both times, at normal size. **Pass.**
5. **Assertions:** added to the T-0187 popover test (one test, one width), without real waits beyond the existing settle. **Pass.**
6. **Commands:** see the table. **Pass.**

## Attacks on the new surface (`s`, `speckScroll`)

- **`s` values.** I sent `"abc"`, `null`, `-1` and `Infinity`; each is rejected, so the first scroll report becomes the baseline. Then a report of y=0 keeps the popover and y=50 closes it. With `1e308` the first report closes it. Junk `speckScroll` y values (`NaN`, `"5"`, `-3`, `null`, `1e400`) are ignored. Nothing throws.
- **Close at will.** A page can close its own popover whenever it likes by sending a `speckScroll` with another y. It could already do that with a forged `speckAway`, so nothing new. It is only annoying on the page's own view.
- **Keep it open forever.** A page can do this by never reporting a scroll, or by always reporting the anchor offset. Escape, the close button and an outside press still close it. Harmless.
- **Reopen in a loop.** A page can already do this with forged `speckBubble`s (T-0187). Under a dialog it is now blocked.
- **Focus steal (new, minor).** Focus was on the Comments toggle. A forged `speckBubble` moves focus into the popover (as before), and a forged `speckScroll` then closes it and **puts focus into the page's frame**. Before this change, focus ended on `<body>`. So a hostile page can now pull keyboard focus into its own document, and keys typed next go to it. I found no text field outside a dialog that is in the document while the live frame is present: the note and the reply are written with the still copy, and dialogs are guarded. So nothing a person types into the app can be read this way, and none of the three boundaries is involved. Not blocking.
- **Draft hostage.** While a reply is written, the live frame is gone, so the page cannot send anything. No hostage.
- **Can a page influence `modalOpen`?** No. The query runs on the app's own document. The page is in a sandboxed frame of another origin. Comment text and the title are rendered as text. On a wide screen the comments sidebar is not a dialog: the existing test opens a popover with the list open, and it passes. The phone sheets are `role=dialog`, but `press` returns to the phone path before the check, and `speckWhere`/`speckAt` are only used on wide screens. So the guard does not wrongly block bubbles.

## Unchanged behaviour

- **Phone:** the phone test in `app-comment-write-react` passes. The phone path in `press` comes before the new check.
- **T-0185:** the still copy with a reply from the popover still works (`app-comment-write-react` passes, and probe 12 sent a reply).
- **T-0197:** `frameLoaded` is not touched by this diff. The `speckTitle` tests (`app-templates.test.ts`, in the workers run) pass.

## Blockers

None.

## Suggestions (none block)

- **N1. Escape with a draft reply in the popover drops it silently.** This was already true under T-0187, and this diff does not change it. The contract's "not lost silently" covers scroll only. An `onEscapeKeyDown` that keeps the popover open while `replyText` has text would match the outside-press rule.
- **N2. Focus falls to `<body>` after Send reply or Cancel in the popover.** The popover stays open, and the button that had focus is gone. Put focus on the thread's Reply button or on the popover.
- **N3. A keyboard user loses their place in the page.** After opening a bubble with Enter and closing with Escape, focus is on the `<iframe>`, but inside the frame it is on `<body>`, not on the bubble. Tab starts again from the top of the page. A `speckFocus: n` message to the frame could put focus back on the bubble.
- **N4. Closing Sharing (Escape) leaves focus on `<body>`.** This predates this task: the dialog is opened from a menu through the URL.
- **N5. The focus pull described under the attacks.** If wanted, move focus to the frame only when the close came from the person (Escape, the close button), and to the Comments toggle when a frame message closed the popover.

## Note from the executive

This task was reviewed on top of the then-open pull request #248 (T-0197). #248 and #249 have since merged, so the task's commits were replayed onto main without conflict. The reviewed commit `9e6dd167a8052907133744c46b51fc5076e570c9` is now `5ca2faa76c12aa3e8ab9365fe7545cb10f5b1f43`; the trees differ only by #249's change to the pins test file. Re-run on the replayed tree: `npm run check`, `npm run lint:react`, and after `npm run build:app` the `app-comments-react`, `app-comment-write-react`, `page-view-react` and `page-invites-react` browser files, 4 files and 27 tests passed. Suggestions N1 to N5 are not done here.
