---
task: T-0277
author: worker
---

## Summary

The page view in a chat now has one layout, inline and full screen. All scope items are done, with the contract's amendment (2026-12-29): **Add comment** replaces the **Comments (N)** chip.

- **Bar:** title, version, **Add comment** chip, Expand (when offered), **⋯**. The chip is disabled and inverted while a comment is being picked or written.
- **⋯:** Expand (under 22rem only), **Comments (N)**, Hide/Show bubbles, Show resolved, Reload.
- **Removed:** the Comment button and comment bar, the "N open" tag, both checkboxes, the thread cards under the frame, the bar's Reload and text Expand buttons, and the separate full-screen bubble state. The full-screen CSS rules are now the only rules.
- **Inline height:** the frame is 640px; the view reports **689px** (49px bar plus the frame). Opening the menu, the list, a thread, a reply or a notice sends no new size.
- **One state:** bubbles, Show resolved, the open thread and notice stay when the display mode changes; a mode change now only closes the ⋯ menu.

## Scope 5

- **a. Send reply in sight:** the reply form is stuck to the bottom of the sheet, and the sheet grows to 80% while replying.
- **b. Part not behind the sheet:** the view sends `speckGo` with `under` (the pixels the sheet covers) and the frame scrolls the part into what is left. **Show on page** closes the sheet, as before. This needed `page-comments-lib.js`: only the frame can scroll the page. It sets the part's `scroll-margin-bottom` for that one call and restores its style; near the end of a page an unseen element in our own bubble layer makes the room.
- **c. Reply drafts:** held per thread and redrawn with it, so resolving another thread, Show resolved, saving a comment and Reload keep them. The list marks such a thread "Reply not sent". A half-written **note** is also kept over Reload (the part is picked again, and a notice says so); before, Reload dropped it.
- **d. Comments (N) while writing:** the menu item opens the list; closing it brings back the form with the note.
- **e. The two surviving mutations:** asserted (a press on the bar, a theme change and a size-only change leave the form and note).

## Judgment calls to check

- While a part is being picked, the hint strip sits under the bar (so the chip stays visible). Inline, the frame keeps 640px and its last 56px are out of sight until the pick is made.
- As in T-0276, pressing **⋯** closes an open thread. A reply draft is kept.
- `DESIGN.md` now says the chat view has icon-only buttons; `icons.ts` gained `maximize-2` (Lucide 1.91.0).

## Test cases

No case was skipped or deleted. Run counts for the seven browser files that drive the view or the library: 122 passed, 3 skipped before; 125 passed, 3 skipped after. 104.5 s against 102.2 s before (same machine).

Cases are `it` blocks; most run in both host shapes.

- **chat-preview:** rewritten: Reload after take-down (through the menu); "offers Expand…" (inline is the bar and frame); "stays as it was…" (Reload through the menu). T-0276's "has the comments as bubbles…" is now two cases, inline and full screen, and also covers scope 5 and 320px. New: "keeps what is shown, open and half written across a change of mode" and "scrolls a part chosen from the list…". The rest are unchanged.
- **comments** (22): 6 unchanged. Rewritten to use the sheet, list and menu: picks a part; text function (Cancel between picks, as the chip is off while writing); frame's own words; lists threads; asks the agent; fits a phone (now measures form, reply and menu); bubbles (retitled); bubble follows its part; bubble press and Show on page; layers; forged presses; note that imitates the asking words; part gone; changed bubble; resolved bubble. The two screenshot generators that used removed controls are updated and still run.
- **save-comment** (7): 1 uses Reload from the menu. **profiles** (2): waits for threads to be drawn, not visible. **sizing** (2): threads are opened from the list; the "at most 3 size reports after Resolve" bound is now "none". **app-comment-write-react:** its chat-view case opens the thread first. **comment-library:** unchanged.
- **Assertions that no longer apply:** bubbles off until switched on (now on); after Resolve the thread list is empty (the thread now stays in its sheet, as in full screen; the test checks the list is empty); T-0276's "back inline it is as before" (nothing open, cards visible, bubbles off), replaced by the carry-over the contract asks for.
- `chat-view.mjs` (new) holds the menu, list and Reload presses the tests share.

## Acceptance criteria

1. **Met in the test host:** screenshots in `shots/` (untracked), 390 and 700 wide, inline and full screen, light and dark.
2. **Met:** the same tool calls and `ui/message` words are asserted through the new controls; ledger above.
3. **Met:** "keeps what is shown, open and half written…" and the two bubble-and-sheet cases.
4. **Met:** no timer added; checks below; no inline-only code left.
5. **Met:** `workers/api/README.md`, `DESIGN.md`.

## How to verify

Run in a fresh clone of commit `c7653a0` after `npm ci` and `npm run build:app` (the shared `node_modules` lacks a package and has an older wrangler). All exit 0:

```bash
npm run check && scripts/deploy-guard && npm run lint:react
npx vitest run --project workers   # 2061 passed
npx vitest run --project view      # 521 passed
npx vitest run --project smoke     # 55 passed
npx vitest run --config vitest.browser.config.ts workers/view/browser-test/{chat-preview,sizing,comments,save-comment,comment-library,profiles,app-comment-write-react}.test.mjs
```

Reverting the scroll offset, or the reply-draft redraw, or both reply-visibility rules, makes the new cases fail.

## Limitations

- **Not tried in a real Claude app.** Inline, the sheet is at the bottom of a 689px view: on a phone it may open below what the chat shows, and need a scroll of the conversation. The founder's try-out should check this first.
- At 390px with Expand offered, the title is cut to about nine characters.
- A page that scrolls inside its own box may not be able to bring a part at that box's end above the sheet. The wide popover has no scroll offset and no automated test.

## Proposals

none
