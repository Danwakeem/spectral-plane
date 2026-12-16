---
task: T-0131
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 6f3bd9209cd90b3df9484a4f0f88dacce4ae0d75
verdict: pass-with-notes
---

# T-0131 verification

Two rounds. Risk `standard`. I reviewed commit 6f3bd92, which is one commit on `origin/main` 85d6124 (branch `t-0131-main2`).

How the review went:
- **Round 1** was on 79c7f6f, the same work on the earlier main 7bb2ad9. It ended in `fail`, with one blocking finding (below).
- **Round 2** is on 6f3bd92.
  - `git range-diff` against 79c7f6f shows only two changes:
    - the snap classes are removed in `components/pinned-strip.tsx`;
    - one assertion is added to the many-pins test in `pins-react.test.mjs`: the strip's `scrollLeft` is 0 after the tenth pin.
  - The new main only adds founder-proof lines to other tasks' `result.md`.
  - I rebuilt the app (`npm run build:app`) and re-ran the checks below on 6f3bd92.

How I tested:
- I changed no tracked file. The only change left in the worktree is this file. `workers/api/app-dist` is ignored and was rebuilt from the branch source.
- Mutations were restored with `git checkout --`, and the app was rebuilt after each one.
- I ran a scratch probe from `/tmp/spectral-plane/T-0131-review/probe/`, with its own vitest config. It is not in the repository. It runs Chromium against the local stack (`stack.mjs`) and records:
  - which tiles are shown, through a MutationObserver;
  - the strip's `scrollLeft` and the tiles' positions;
  - screenshots.

## Finding, round 1 (blocking, fixed in round 2)

**Once the strip was wider than the screen, a new pin landed off-screen to the left. On a phone, the first tile's left edge was clipped.**

- **Cause:** the strip used scroll snap (`snap-x snap-proximity` on the list, `snap-start` on each tile).
  - When a new tile was put in front, Chromium re-snapped to the tile it was snapped to before.
  - That scrolled the newest pins out of view on the left, and it added up with each pin.
- **What a person saw:** from about the sixth pin on a wide screen, the strip seemed not to change, because the newest pins were hidden. On a phone with two pins, the first tile was cut by 6 px. A reload set it right.
- **Evidence on 79c7f6f** (probe at 1280 px):
  - After pinning P1 to P8 one at a time, `scrollLeft` was 516.
  - Pinning P9 moved it to 720, with P9's tile at x = −632. The strip showed P5…P1.
  - On the phone (390 px, two pins), `scrollLeft` was 6. The first tile was at x = 10 inside a strip that starts at 12.
  - The worker's own `pins-phone-light.png` shows the same clipping. `scroll-px-1` had not fixed it.
- **Fix (round 2):** the snap classes are removed. The many-pins test now asserts `scrollLeft` is 0 after the tenth pin.
- **Evidence on 6f3bd92:**
  - **Wide:** after eight pins, `scrollLeft` is 0. After the ninth, it is still 0 and P9 is the first tile, in view at x = 88.
  - **Phone:** `scrollLeft` is 0 and the first tile is at x = 16. In the screenshot, the first tile is whole and the second is cut by the right edge of the screen, which shows the row scrolls.
  - **Mutation:** with the snap classes put back, the many-pins test fails at the new assertion ("expected 924 to be +0").

## Criteria

1. **The strip at the top, on the top level and inside any folder, newest pin first; full cards stay below; a tile opens and unpins; wide and phone: met.**
   - **Where it shows** (`routes/pages.tsx`):
     - `pinned` is every published page with `pinnedAt`, newest first. The id breaks ties.
     - It is not filtered by `place`.
     - It is empty while searching.
     - It is rendered inside `TabsContent value="published"`, above the folders, so it does not show on Archived.
     - Nothing renders when nothing is pinned.
   - **The tile** (`components/pinned-strip.tsx`):
     - a 16:9 picture, or the card's `Placeholder` in a `compact` form;
     - the title on one line, with a lock for a private page;
     - "In <folder>" as a link, shown only for a page that lives in a folder.
   - **Opening:** the title is a stretched link that opens the page as a card does. A public page opens at its address in a new tab, and the test checks the same `href` as the card. A private page opens at `/pages/<id>`.
   - **Unpinning:** the pin button is named "Unpin <title>", has `aria-pressed`, is 40 px on a phone and has a pointer cursor.
   - **No tick box and no drag:** T-0130's second draggable and its `draggedKey` prefix mapping are gone, and nothing refers to them.
   - **Cards below are unchanged:** they keep the pin button, the mark, the menu item and the rollback.
   - **The T-0130 flicker fix is still there:** `startTransition(() => put(undefined))` on the pin success path (`routes/pages.tsx:279`).
   - **Sideways scrolling:** the strip scrolls sideways inside itself, and the page does not. The test checks this wide and on a phone.
   - **FDN-027:** no effect hook and no timer in product code; `lint:react` is clean.
2. **Only the app's source, its browser test, the two documents and the task folder change: met.**
   - The diff touches `page-card.tsx`, `pinned-strip.tsx` (new), `routes/pages.tsx`, `pins-react.test.mjs`, `workers/api/README.md`, `workers/api/DESIGN.md` and `work/tasks/T-0131-pinned-strip/`.
   - No migration, capability, route, smoke or viewer file changes.
3. **Commands: met.**
   - **On 6f3bd92:**
     - `npm run check`: pass.
     - `npm run lint:react`: pass.
     - `pins-react.test.mjs`: 9/9 three times.
     - `folders-react.test.mjs` with `app-react.test.mjs` (they share the card): 24/24.
     - The probe: 8/8.
   - **On 79c7f6f** (the main between the two heads changes only other tasks' `result.md`):
     - `npx vitest run --project workers`: 47 files, 1279 tests, all pass.
     - `scripts/deploy-guard .`: ok.
     - `shellcheck scripts/*`: clean.
     - `scripts/work-check lint`: 127 tasks ok.
     - `pins-react.test.mjs`: 9/9 seven times, three of them alone and four together with `folders-react` and `app-react`.
     - `folders-react` with `app-react`: 24/24 twice, and 12/12 alone (see note 3).
   - **I did not run a full `npm run test:browser`.** I ran the pins file and the two files that share the card.
4. **`result.md`: met.** It covers:
   - what was built;
   - the test changes and why;
   - the screenshot paths in `/tmp/spectral-plane/T-0131/`;
   - the founder's steps.

   One sentence is now out of date (note 2).

## Test changes

Each change follows from the contract:
- tile locators replace the pinned-card locators;
- the top-level-only test becomes "the strip inside a folder too", with search and Archived;
- the tick-and-drag-from-Pinned assertions are removed, because the contract removes that second draggable;
- the "In Work" link is checked;
- open and unpin from a tile;
- a new many-pins test;
- the phone test gains the private tile's lock.

The rollback, other-account and archive/restore tests are not weakened.

## Mutations

Each was run on 79c7f6f and restored:
- **Strip shown in a search:** the in-folder/search test fails.
- **Strip on the top level only** (`place !== null` added back): the in-folder test fails.
- **Oldest pin first:** the first order test fails.

One more was run on 6f3bd92 and restored:
- **Snap classes put back:** the many-pins test fails at the new `scrollLeft` assertion.

## Screenshots

- **Round 1:** I looked at the worker's phone, many-pins and folder shots, and at my own. The phone clipping is described above.
- **Round 2:** probe shots `phone-two-pins.png` and `wide-after-9th-pin.png` in `/tmp/spectral-plane/T-0131-review/probe-out/`. The newest tile is first and whole, and nothing on the page scrolls sideways.

## Notes (not blocking)

1. **Pinning several pages quickly briefly drops one tile. It comes back by itself.**
   - **Probe:** three Pin clicks in a row on 6f3bd92. At CPU throttle ×4 and ×8, one tile was missing for a moment (`Q3,Q2,Q1 → Q3,Q1 → Q3,Q2,Q1`, and `→ Q2,Q1 →`), then back with no reload. At ×1 and ×12 nothing was missing on this run. On 79c7f6f the gap lasted about 140 to 270 ms at ×8 and ×12.
   - **After settling:** all three tiles were there three seconds later and after a reload.
   - **Cause:** the T-0130 mechanism. A pin whose list read is overtaken by a later pin's read drops its own choice before a list that contains it arrives.
   - **Possible fix, without an effect hook:** keep the choice on success, and in render use it only while the list disagrees with it: `chosen.has(p.id) && (chosen.get(p.id) !== null) !== (p.pinnedAt !== null)`.
   - The many-pins test pins one at a time because of this.
2. **`result.md` is now out of date in one sentence.** It still says the row is `overflow-x-auto` "with snap". After round 2 there is no snap.
3. **One flake in `folders-react` that I could not reproduce.**
   - In my very first combined run of `folders-react` and `app-react` on 79c7f6f, two `folders-react` tests failed: dragging a page card onto a folder, and deleting a folder.
   - Nine later runs (alone, combined, and with pins) all passed. I did not capture the error, so I can't say for sure it was load and not the change. The only change to the card's drag is its id, which is now always `page:<id>`.
4. **Arcade theme:** not checked by eye. The worker did not check it either.
5. **The tile's folder link is named only "Work".** "In Work" would read more clearly to a screen reader.
