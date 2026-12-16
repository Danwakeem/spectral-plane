---
task: T-0140
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 521d8efcbfaf1bfa0b432ca1b71916404c961a6e
verdict: pass-with-notes
---

# T-0140 verification

Two rounds. Risk `standard`. The final commit is 521d8ef, one commit on main 0b9eda8 (branch `t-0140-final`).

How the review went:
- **Round 1** was the full review on ce59118, one commit on main d9cb161 (branch `t-0140-main`).
- **Round 2, 521d8ef.** I compared the changed lines of `git diff ce59118~1 ce59118` with those of `git diff 521d8ef~1 521d8ef`: they are identical (only hunk offsets and blob indexes differ). Main 0b9eda8 adds an executive role line, appended lines in old tasks' `result.md` files and T-0139's picture change; none of it touches the React app. On 521d8ef I ran `npm run build:app`, the browser tests and `scripts/work-check lint` again (below).

I changed no tracked file; the only change in the worktree is this file. Scratch files were kept under `$TMPDIR/spectral-plane/T-0140-review/`. No test or check called a Cloudflare service.

## Criteria

1. **The path is under the tabs and above Pinned; with no pins, under the tabs and above the folders and pages: pass.**
   - In `workers/api/app/src/routes/pages.tsx` (about lines 450 to 478) the Published / Archived row now comes before `<nav aria-label="Folder path">`, followed by the status line, `PinnedStrip`, the folder cards and the grids.
   - When the path shows is unchanged (`!searching && place !== null`, on both tabs).
   - Screenshots I produced (`T0131_SHOTS=… pins-react`): at 1280 wide (`pins-folder-wide-light.png`) the order is tabs and New folder, "Home > Work", the "Pinned “Gamma”." status, Pinned (2 tiles), the card; at 390 wide (`pins-folder-phone-light.png`) tabs, "Home > Work", Pinned, the card, with no sideways overflow. Spacing is even at both widths.
   - The new `pathUnderTabsAboveStrip` assertion in `pins-react.test.mjs` checks the order by bounding boxes at both widths.
2. **The first step reads "Home", opens the top level and accepts a drop: pass.**
   - `Crumb id={null} name="Home"` still links to `/pages` and is still droppable (`into:top`).
   - `folders-react` drags one card, and two ticked cards, onto the link "Home"; both pass.
   - Every string that means the top of the folder tree now says "Home": the crumb, its drop label, `pathLabel` for the top level (`lib/folders.ts`, which gives "Moved X to Home." and the delete-folder notice), the delete dialog's `up` text, the Move dialog's "Home (the top level)" and the New folder dialog's "It is made in Home."
   - The nav item (`top-bar.tsx`), the heading "Pages", the document title and `/pages` are unchanged. The "Back to Pages" links (`pages.tsx`, `layout.tsx`) name the screen and are rightly left alone.
3. **Folders, dragging, bulk actions, pins and the sticky bar work as before: pass.**
   - `folders-react`, `bulk-react`, `pins-react`, `no-sideways-scroll-react` and `stay-signed-in` pass.
   - At the top level the tabs row keeps `mb-6`, so the skeleton-position check in `stay-signed-in` still holds.
4. **Checks pass: pass.**
   - Round 1 (ce59118):
     - `npm run lint:react`: clean, exit 0.
     - `npm run check`: both `tsc` runs clean.
     - `npx vitest run --config vitest.browser.config.ts pins-react folders-react no-sideways-scroll-react stay-signed-in bulk-react`: 5 files, 76 tests passed.
     - `pins-react` again with `T0131_SHOTS` set: 9 passed, 7 screenshots written.
     - `scripts/work-check lint`: 135 tasks ok.
     - The built bundle contains "Home (the top level)", so the tests ran against the new code.
   - Round 2 (521d8ef):
     - `npm run build:app`: exit 0.
     - `npx vitest run --config vitest.browser.config.ts pins-react folders-react stay-signed-in`: 3 files, 29 tests passed on the first run. The known font-timing race in `stay-signed-in` did not occur.
     - `scripts/work-check lint`: 136 tasks ok.
   - The full `npm run test:browser` was not run by me; `result.md` reports a full run of 34 files passing, and CI runs it on the pull request.

## Findings

None blocking.

## Suggestions

1. `workers/api/app/src/routes/page-comments.tsx` (about lines 308 to 311): the back link reads "Pages" but goes to the page's folder (`/pages?folder=…`). Naming the screen is defensible, but `result.md`'s list of strings left alone does not mention it.
2. The Arcade theme and dark mode were not looked at with the new spacing (`result.md` says so too). The change is only margins (`mb-3` or `mb-6` on the tabs row, `mb-4` on the path), so the risk is low.
3. The phone screenshot is taken after the tap has scrolled the page, so the sticky top bar covers the "Pages" heading. This affects the screenshot only.
4. `result.md` says `scripts/work-check lint` was "run before the commit" without giving its result; my runs were clean.
