---
task: T-0277
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: aac1cf001acc2279b11235c64c0274e9ea379b85
verdict: pass
---

# Verification of T-0277

No blocking findings. Nobody has tried it in a real Claude app yet (a phone's touch scrolling, its keyboard, how much of the inline view the chat shows). The host here is AppBridge in Chromium with touch.

## Checks

In a fresh clone of `aac1cf0` after `npm ci` and `npm run build:app`:

| Command | Result |
| --- | --- |
| `npm run check`, `npm run lint:react`, `scripts/deploy-guard` | exit 0 |
| `npx vitest run --project workers` / `view` / `smoke` | exit 0; 2061 / 521 / 55 passed |
| the seven browser files | exit 0; 125 passed, 3 skipped, 132 s wall on this machine (the worker measured 104.5 s, against 102.2 s before) |
| `scripts/work-check lint` (worktree) | exit 0 |

## 1. The test rewrite

Every changed browser file was read as a diff against `origin/main`. No behaviour lost its test.

- `it(` blocks before and after: chat-preview 19 → 21, comments 24 → 24, save-comment 7 → 7, sizing 2 → 2, profiles 2 → 2, comment-library 2 → 2, app-comment-write-react 13 → 13. No case was skipped. The 3 skipped are the screenshot generators, as before.
- Assertions on tool calls, `ui/message` text, saved results, refusals and forged messages are the same; what changed is how the control is reached.
- `waitFor()` became `waitFor({ state: "attached" })` where a thread is drawn but not on screen until its sheet opens. That is right: the visible case is asserted where the thread is opened.
- The three retired assertions are justified. "Off by default" contradicts the contract. "No thread element after Resolve" is replaced by an empty list. "Back inline it is as before" is replaced by the carry-over cases.
- No unlisted retired assertion was found. The size bound after Resolve got stricter (at most 3 → none).

## 2. `page-comments-lib.js`

- Consumers: `mcp.ts` (chat view), `app-react.ts` and `app/src/lib/comment-view.ts` (React app). The public viewer does not serve it and it has no `/_sdk/` path, so no version bump applies.
- The React app sends `speckGoTo`, which passes no `under`. With none, `goTo` does what it did.
- Sent to the frame by hand: missing, `"500"`, `NaN`, `Infinity`, `-50`, `{}`, `null` and `0` all scroll as before; `1e300` is clamped to the frame's height less 40px and the page still works. Only the frame's parent is believed.
- The extra room at the end of a page is gone once the sheet closes (scroll height 1987 → 2302 → 1987).

## 3. Used like a person

Chromium, inline at 390 and 700 wide, full screen at 390×844 with insets 47/34; all by tap. All worked:

- Add comment by the chip to a saved thread; bubble, reply (field and Send in sight, also in a thread of seven long comments), Ask the agent, resolve, reopen.
- Comments (N) while writing, a thread opened from it, closed: the note is still there.
- Half a reply, another thread resolved, Show resolved, Reload, mode switch: the reply is still there; hidden bubbles and Show resolved carry over. A reply the host refuses keeps its text, and the error is in sight.
- A thread on the last part of the page ends above the sheet: bottom at 241 against the sheet's 325 inline, 315 against 399 full screen. The wide popover sits beside the part and does not cover it.
- Expand from the bar, and at 320px from the menu: one request each.
- A host that offers nothing: no Expand, no errors. No comments: the list says so.
- A title and a note of `<img src=x onerror=…>` show as text; nothing ran.
- Keyboard only: menu, list, whole-page comment, save, reply, Escape.

## 4. Inline height

The view reports 689px and sent no new size through all of the above.

**What a phone shows.** In a 390×700 window with the view starting 260px down, pressing a bubble marks it and opens the sheet 374px down the view: only its top 66px ("Comment #1") show. The comment form shows 114px, without its field. With the view lower still, the sheet is wholly out of sight and the only sign is the bubble's ring. The view does not scroll the conversation. **Not a blocker, a try-out item:** before this change the threads and the form were below the 640px frame, so further away, and full screen does not have the problem.

## 5. Scope

- No timer added. No removed id or class is left in the source, docs or tests.
- `mcp.ts`, the policy, the frame's `sandbox`, `PAGE_PREVIEW_URI`, `scripts/smoke`, `packages/`, the viewer and the React app's source are unchanged.
- `maximize-2` is plain path data and equals the shape in `lucide-react` 1.92.0 in `node_modules`.
- `README.md` and `DESIGN.md` match the code.

## 6. Mutations

Nine, against chat-preview and save-comment. Eight were caught: reply text not recorded; a mode change closing the sheet; a mode change resetting bubbles; Reload dropping the note; no room at the page's end; no scroll margin; the part's style not restored; the list dropping the form.

One survived: a **failed** Send reply that drops the draft. The code keeps it (seen above); only the test is missing.

## Suggestions (none blocks)

1. **Founder may notice, phone:** the inline sheet opening below what the chat shows (section 4). Check this first in the try-out.
2. **Founder may notice, with a mouse:** the strip goes away on a pick, so the page moves up 56px under the pointer and the blue outline can jump to the next part, though the form and the saved comment name the right one. Seen in some runs only. Full screen already did this on `main`; inline is new. The frame could stop following the pointer once a part is picked.
3. **Founder may notice, phone:** at 390px with Expand offered, the title is cut to about nine characters.
4. A thread with a notice can push Resolve just below the sheet's edge; it scrolls.
5. Add an assertion that a refused reply keeps its text (the survivor).
6. After a comment is saved or a reply sent, keyboard focus falls to the document.
7. In Chromium `goTo` leaves an empty `style=""` on a part that had no style. Harmless: anchors come from the stored html.
