---
task: T-0141
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 9b6d556a219c18397148eb5e8190eaf2ed0257d5
verdict: pass-with-notes
---

# T-0141 verification

Two rounds. Risk `standard`. The final commit is 9b6d556, one commit on main 8d679df (branch `t-0141-final`). That main already includes T-0140, T-0144 and T-0139.

How the review went:
- **Round 1** was the full review on c3e5adb, one commit on main d9cb161 (branch `t-0141-main`).
- **Round 2, 9b6d556.** I compared the changed lines of `git diff c3e5adb~1 c3e5adb` with those of `git diff origin/main 9b6d556`, leaving out `workers/api/DESIGN.md`. They are identical.
  - In `workers/api/DESIGN.md` the only difference is in the "Folders and drag and drop (T-0118)" bullet. Round 1 predicted a conflict there with T-0140 (`git merge-tree`), and the executive resolved it.
  - I read the merged bullet. It keeps T-0140's words (`a step of the path, whose first step is "Home", the top level`) and T-0141's sentence about the bar, both in full.
  - `routes/pages.tsx` applied cleanly on T-0140's move of the path under the tabs.

I changed no tracked file; the only change in the worktree is this file. In round 1 I ran a temporary, untracked test file in `workers/view/browser-test/` once and deleted it straight after. Scratch files were kept under `$TMPDIR/spectral-plane/T-0141-review/`. No test or check called a Cloudflare service.

## Criteria

1. **At 390 wide, with pages ticked, the bar is one row with "N selected", Actions and Clear, and every bulk action is reachable from Actions and behaves as before: pass.**
   - `barActions()` in `workers/api/app/src/components/bulk-bar.tsx` is the one list of actions: id, label, group, disabled rule and the function it runs. The phone menu and the wide buttons plus More both render from it.
   - The phone menu items run the same `setDialog`, `setBulk` and `runBulk` callbacks from `routes/pages.tsx`. They open the same Move dialog and the same confirmations, and make the same one-page calls.
   - The order is: Move to…; Make public…, Make private; Pin, Unpin; Archive… in the destructive style. In Archived it is: Move to…; Pin, Unpin; Restore.
   - The switch is CSS only, with `md:hidden` and `max-md:hidden` (both `display:none`). There is no effect, no timer and no window measuring.
   - Checked in Chromium at 390 wide (my round 1 test):
     - The accessibility tree of the bar is only: status "2 selected", button "Actions for the selected items", button "Clear".
     - The wide buttons and More have computed `display:none`.
     - The Tab key stops only at Actions and Clear, so nothing is announced or reachable twice.
   - Keyboard, also at 390 wide:
     - Enter opens the menu with focus on Move to…. ArrowDown goes Make public… → Pin → Archive… and skips the disabled Make private and Unpin.
     - Escape returns focus to Actions.
     - Enter on Make public… opens the confirmation with focus on Cancel. Escape closes it and focus goes back to Actions. `pointer-events` on the body is back to `auto`, and Clear still works afterwards.
   - Height: the bar is 66 px with "2 selected" and with "12 selected", and nothing scrolls sideways. My screenshot is `phone-12.png`.
   - The worker's screenshot `bulk-phone-menu.png` shows the separators, the no-op items greyed and Archive… in red.
   - The new phone test in `bulk-react.test.mjs` covers:
     - the bar under 70 px;
     - the six items, with the no-op ones disabled and every item at least 40 px tall;
     - Make public and Archive through the menu, with their confirmations, checked by the link status;
     - Restore in Archived.
2. **At desktop width the bar is as before: pass.**
   - The buttons, their variants, their order and their disabled rules are as before. Pin and Unpin are still under More, and More is disabled while an action runs.
   - One small difference: the Pin and Unpin items are now also disabled while an action runs. Nobody can see it, because More is already disabled then.
   - The five existing desktop tests in `bulk-react.test.mjs` are unchanged and pass. The worker's `bulk-bar.png` at 1280 wide matches the old bar.
   - No route, capability, key or MCP tool changed. Making a page public is still only possible through the session-only `/_api/pages/visibility` route, after the same confirmation.
3. **Checks pass: pass.**
   - Round 1 (c3e5adb):
     - `npm run lint:react`: clean.
     - `npm run check`: both `tsc` runs clean.
     - `npx vitest run --config vitest.browser.config.ts bulk-react no-sideways-scroll-react folders-react pins-react`: 4 files, 69 tests passed.
     - `scripts/work-check lint`: 135 tasks ok.
     - `git merge-tree --write-tree t-0140-main HEAD`: a conflict in `workers/api/DESIGN.md` only.
   - Round 2 (9b6d556):
     - `npx vitest run --config vitest.browser.config.ts bulk-react no-sideways-scroll-react folders-react pins-react`: 4 files, 69 tests passed, including T-0140's changed `folders-react` and `pins-react`.
     - `scripts/work-check lint`: 138 tasks ok.
     - The executive reports that `npm run build:app`, `npm run check` and `npm run lint:react` pass on this head.
   - I did not run the full `npm run test:browser`. `result.md` reports a full run of 34 files, with two load flakes that pass on their own. CI runs the full suite on the pull request.

## Findings

None blocking.

## Suggestions

1. In `bulk-bar.tsx`, the phone menu items are each wrapped in `<div className="contents">` to place the separators. A keyed `<Fragment>` would avoid extra `div`s inside `role="menu"`. Keyboard and screen-reader behaviour were fine as it is.
2. The phone test does not use the keyboard. A short step (Enter on Actions, ArrowDown, Enter) would guard the behaviour checked above.
3. In `workers/api/README.md`, the new paragraph and the sentence after it both say that an action which would change nothing is disabled.
4. The Arcade theme and dark mode were not looked at by screenshot (`result.md` says so). The no-sideways test covers both themes at 390, 820 and 1180.
5. `result.md` says `scripts/work-check lint` was "run before the commit" without giving its result; my runs were clean.
