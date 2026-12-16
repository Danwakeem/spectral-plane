---
task: T-0153
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: e04111af08738acbc7a4928e7f7cacd35873250c
verdict: pass-with-notes
---

# T-0153 verification

Risk `standard`. I reviewed it in two rounds:
- **Round 1:** 7fb6743, on main 1ccb80b. This was the full review.
- **Round 2:** e04111a, the final head, on branch `t-0153-final`. It is the same work as one commit on main e546fd9.

I changed no tracked file other than this one. My scratch files are under `$TMPDIR/spectral-plane/T-0153-review/`.

## Round 2: what changed since round 1

- `git diff origin/main HEAD --stat` shows six files: `page-card.tsx`, `pinned-strip.tsx`, `DESIGN.md`, `visitors-react.test.mjs`, and the task's contract and result.
- `git diff 7fb6743 HEAD -- workers/api/app workers/api/DESIGN.md` is empty, so the app code is what I reviewed in round 1.
- The only other change is my round-1 suggestion 1. The test now turns the setting back on by pressing the mark: the press opens the alertdialog and the test confirms in it. That checks the "confirmation before on" path through the mark itself, not only through the menu.

## Acceptance criteria

1. **What each card shows: met.**
   - `VisitorsButton` (`workers/api/app/src/components/page-card.tsx`) appears only on published, public pages.
   - With the setting off, it is a muted `PencilOff` that `.pin-button` shows on hover or focus where there is a hover, and always on touch.
   - With the setting on, it is a primary `Pencil` with the tinted fill and `aria-pressed="true"`, always shown.
   - Private and archived cards have no mark; the test checks the private case.
   - A Pinned tile shows a small `Pencil` image only when visitors can change data.
   - The accessible names match the contract; the test checks both.
2. **Pressing the mark does what the menu item does: met.**
   - The mark calls the same `onVisitors` callback as the menu item. In `routes/pages.tsx`, that callback stops at once when the setting is on, and otherwise opens `VisitorsDialog`. Only the dialog's confirm sends `allow: yes`.
   - The request is `setVisitorsCanChange`, which sends only the flag and no `visibility` field. A stale tab cannot make a private page public (T-0148).
   - The mark is `relative z-10` above the card's stretched link, like the pin, so pressing it does not open the page. pins-react and folders-react pass, so the drag grip, tick box, pin and menu still work.
3. **Commands pass: met.** See the table below.
4. **Screenshots: met.** They are under the scratchpad path the brief gave: the pages view at 390 and 1180 wide, light and dark, and the Pinned strip at 1180, light. They show:
   - the hovered view-only mark, the visitors-can-change mark, and a private card;
   - no overflow at 390;
   - the tile mark in the lower-left corner, clear of the pin.

## Commands

| Command | Round 1 (7fb6743) | Round 2 (e04111a) |
| --- | --- | --- |
| `npm run build:app` | exit 0 | exit 0 |
| `npm run check` | exit 0 | not re-run; the app code is identical |
| `npm run lint:react` | exit 0, no warnings | not re-run; the app code is identical |
| `npx vitest run --config vitest.browser.config.ts visitors-react pins-react folders-react no-sideways-scroll-react` | 4 files, 67/67 passed | visitors-react: 4/4 passed |
| `scripts/work-check lint` | 145 tasks ok | 146 tasks ok (with this file) |

The machine was shared. No command timed out, so none was re-run.

## Notes (not blocking)

- **`busy` is ignored.** The menu item is `disabled={busy}`, but the mark (like `PinButton`) does not check `busy`. A double press while a request is in flight can send the request twice. That does no harm, because the request is idempotent.
- **The tile mark's name may join the link's name.** On a Pinned tile, the mark is a `role="img"` with an `aria-label`. If it sits inside the tile's link, screen readers may read its words as part of the link name.
- **Possessives.** The contract's `<title>'s` wording gives "Votes's" for titles that end in "s". This is cosmetic.
