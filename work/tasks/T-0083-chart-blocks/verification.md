---
task: T-0083
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 1f82d581160331dacd3f66331ed8b1e2804e2548
verdict: pass-with-notes
---

## Round 2 (head 1f82d581160331dacd3f66331ed8b1e2804e2548)

This round re-checks only round 1's blocking issue. The round 1 sections below are unchanged and describe head c32c449.

- **Scope of the fix.** I read `git diff c32c4497ffbd41e13bdcf5bd0a674b43be73f3db..HEAD --stat` and the diff itself.
  - Changed: `look@0.2.0/look.css` (two declarations and a comment), its hash in `look-0.2.0.test.mjs`, the words in `packages/core/src/look.ts`, the browser test, `workers/view/README.md` (docs for the same change), `result.md` and the screenshots.
  - Not changed: anything under `look@0.1.0/` (diff empty), any route or header code, and the publish check.
  - 0.2.0's stylesheet is still 0.1.0's rules plus additions (diff after the header comment).
- **The fix.**
  - Bars: `width: clamp(2px, calc(var(--value, 0) / var(--max, 100) * 100%), 100%)`.
  - Columns: `height: clamp(2px, …, max(2px, 100% - 1.5rem))`.
- **My reproduction, re-run** in Chromium with the new 0.2.0 stylesheet at 360 and 1,280 px. The scratch pages are in `$TMPDIR/spectral-plane/T-0083/render/`.
  - `scrollWidth - innerWidth` is 0 in every case, where round 1 gave 8,679 and 22,530 px.
  - Bars with no `--max` and value 4210 are capped at the bar column (213 px at 360, 557 px at 1,280).
  - Bars with a value above `--max` (4210 over 4000) and `--value: 120` with no max end before the number; the number is not covered.
  - Columns with no `--max` and values 4210 and 300 are capped at the box (147 px of 171 px), with the number still visible above them.
  - A comma in `--value` makes bars draw full width, as before. Columns with commas draw no bar, but the numbers and labels stay. In both cases nothing overflows, and the words now forbid commas.
- **The words** now say "--value and --max are plain numbers, no commas or units, and bars and columns need --max". The timeline form is now `<time>when</time> <strong>what</strong>`, and columns say "at most 8". This addresses suggestions 1 to 3.
- **Stress screenshots.** I looked at `stress-light-phone.png` and `stress-light-desktop.png`: every bar and column stays in its box, numbers are clear, and there is no overlap. On the phone, 12 columns scroll inside their box; 8 fit.
- **No new blocking issue.** The fix changes only how big a bar or column can get, and does not touch the boundary.
- **Tests:**

```
npx vitest run --project view      -> Test Files 13 passed (13); Tests 413 passed (413)
npx vitest run --project workers   -> Test Files 25 passed (25); Tests 766 passed (766)
npm run test:browser               -> Test Files 14 passed (14); Tests 123 passed (123)
scripts/work-check lint            -> work-check: 80 task(s) ok
```

Round 2 verdict: **pass-with-notes**. Round 1's blocking issue is resolved. Of the suggestions below, 4 is done (stress cases added); 5, a one-off WebKit check, is still open.

# Round 1 (head c32c4497ffbd41e13bdcf5bd0a674b43be73f3db, verdict then: fail)

## Criteria

1. **Blocks in Chromium under the real headers, screenshots exist** → holds for the fixture as written; **fails for a realistic agent-written `bars` block** (Blocking issue 1). Evidence: `npm run test:browser` → `Test Files 14 passed (14); Tests 119 passed (119)`. I read all eight PNGs in `screenshots/`: no overlap, no sideways page scroll, one swatch per share part, good contrast in light and dark. On the phone, 12 columns scroll inside their own box and 2023 to 2026 are hidden until you scroll (the author says so). My own page, below, breaks the page when a `bars` value is above `--max` or `--max` is left out.
2. **The same page with the 0.1.0 line and with no stylesheet shows every label and number** → pass. `look-0.1.0-*.png` and `no-stylesheet-*.png` show every label and number as plain lists. One small thing: the timeline runs words together with no stylesheet ("March 2026First full part"; Suggestion 3).
3. **0.1.0 byte for byte; its manifest test untouched; 0.2.0 has its own** → pass. `git diff origin/main...HEAD --stat -- '*look@0.1.0*'` is empty. In `workers/view/test/look.test.mjs` the `FROZEN` map and the hash `it` are unchanged. The one changed `it` used to assert `LOOK_VERSIONS.at(-1) === "0.1.0"` and `LOOK_PATH` = 0.1.0's address. Both are now false by design, so that assertion had to go. It is now `toContain("0.1.0")`, and the newest-version assertion moved to `look-0.2.0.test.mjs`. That change was needed and does not weaken the freeze: the hash test, which is the freeze, still covers every 0.1.0 file. `look-0.2.0.test.mjs` freezes 0.2.0's seven files by hash.
4. **`initialize` and `tools/list` carry the 0.2.0 address and chart words; publish accepts both versions and refuses a wrong one with the right address** → pass. `workers/api/test/look.test.ts` (in the workers run, 766 passed) checks every `data-look="…"` name and the snippets on both hosts, and `instructions === LOOK_WORDS`. It also checks that 0.1.0 and 0.2.0 are accepted over HTTP and MCP, and that 0.9.0 is refused with the 0.2.0 line. `LOOK_WORDS` (packages/core/src/look.ts) still has "Default look: use it unless the person asked for a style…", "When you revise a page, keep the look it has." and T-0081's "Make the page visual…" paragraph.
5. **Suites** → pass (below).

```
npx tsc --noEmit -p .              -> exit 0
npx vitest run --project workers   -> Test Files 25 passed (25); Tests 766 passed (766)
npx vitest run --project view      -> Test Files 13 passed (13); Tests 413 passed (413)
npx vitest run --project smoke     -> Test Files 1 passed (1); Tests 93 passed (93)
npm run test:browser               -> Test Files 14 passed (14); Tests 119 passed (119)  (first run, no port clash)
scripts/work-check lint            -> work-check: 80 task(s) ok
```

## Adversarial checks

- **Stylesheet = 0.1.0 + additions.** `diff` of the two files after the header comment shows only added lines: the `@layer look { … }` chart block section at the end. Nothing in 0.1.0's rules is changed or removed. The only change a page sees when it moves from 0.1.0 to 0.2.0 is that `<progress>` is now styled (contract scope). There is no `@import`, no remote `url()` and no script. The only `url()`s are the four fonts in the stylesheet's own directory (`look-0.2.0.test.mjs` checks this too).
- **Boundary.** `git diff origin/main...HEAD --stat -- workers/view/src workers/api/src infra .github` is empty, so no route, header or policy code changed. The new files served are the seven under `/_sdk/@speck/look@0.2.0/` (`sdk-files.ts`). The test that a page's headers are identical with either look or none passes.
- **Publish check, probed directly** (`packages/core/src/sdk.ts` bundled with esbuild into scratch; `sdkRefusal` on `<link href="…">`). Accepted: the `look@0.2.0/look.css`, `inter-latin.woff2` and `LICENSE` paths, `look@0.1.0/look.css`, the absolute `https://speck.page/…` form, and `…look.css?x=1` (the same as for 0.1.0 before). Refused as `reference`: `look@0.2.1`, `look@0.2.00`, `look@0.2.0-beta`, `look@0.2.0/other.css`, `LOOK.CSS`, `look@0.2.0/` (directory), `//look.css`, `@speck/other@0.2.0`, `look@0.2.0/../look@0.3.0/look.css`, `look.css/../../evil/x.js`, `look@0.2.0%2f..%2f..%2fx.js`. The check widens by exactly the served files.
- **Smoke.** `look_step 0.1.0 look` still fetches every file of `assets/_sdk/@speck/look@0.1.0/` from production and compares the bytes (`cmp`), under the old labels. The only expectation that changed is that the wrong-version error must name 0.2.0's address, which is now the right one. New passing and failing cases for 0.2.0 are in `smoke.test.mjs`. No assertion was weakened. In `look.test.ts`, only the 0.1.0-is-newest assumptions changed, and a test that 0.1.0 is still accepted was added.
- **My own page**, written from `LOOK_WORDS` alone as an agent of another vendor might write it, with the 0.2.0 stylesheet from a local file in Chromium, light and dark, 360 and 1,280 px. Scratch: `$TMPDIR/spectral-plane/T-0083/render/`.
  - Works well: stats with a long label, `$1,234,567.89` (it wraps inside the tile) and `0`. Bars with a label of 60 characters, an unbroken 50-character word, a value of `0` (2 px stub) and a value equal to `--max`. Share with five parts summing to 100, and with parts summing to 101 and to 90 (the bar is always full, legend correct, one swatch each). 12 month columns ("Jan"…"Dec") fit at 1,280 and scroll inside their box at 360. Six columns with a zero, a value equal to max and 5-digit numbers. A long-title timeline. An 11-point line. Progress.
  - **Breaks badly:** `bars` with no `--max` and values over 100 (`<ul data-look="bars"><li style="--value: 4210">…`): the bar is computed 8,967 px wide, and **the whole page scrolls sideways by 8,679 px at 360 and 22,530 px at 1,280** (`document.documentElement.scrollWidth - innerWidth`). `bars` with a value a little above `--max` (`--max: 4000`, value 4210), or a percentage over 100 with no max (`--value: 120`): the bar runs into the number column and covers part of the number ("120%" partly hidden).
  - **Wrong but contained:** commas in the value (`--value: 4,210`, as the shared `N` in the words invites, matching `<b>4,210</b>`): the calc is invalid and every bar draws at full width, so 4,210 and 980 look equal. Columns with no `--max` and values over 100: bars are clipped by the box's `overflow-y: hidden`, so they read wrong but don't break the page.
  - **Merely plain:** 12 columns on a phone hide the last 4 with no hint except a cut-off column.

## Alignment

The work serves the objective (FDN-052, R-0014 §8 task 1) and stays in scope: CSS only, no new capability (AP-009), and the version is written once in `LOOK_VERSIONS` (AP-003). It is proven in the real two-Worker stack (AP-017). Both T-0082 review corrections are taken in. Correction 1: the words give `share` its own form, the swatch is drawn on the first child only, and the browser test builds the fixture from shapes that are checked to be substrings of `LOOK_WORDS`. Correction 2: 12 columns at 360 px scroll inside their box rather than overlap, and `<progress>` is styled. Docs are updated in both READMEs, including how to add a later version. The added words come to about 97, within the ~110 budget.

## Blocking issues

Round 2: none open. Issue 1 below is resolved at 1f82d58.

1. **(Resolved in round 2.) `bars` does not clamp a value above `--max`. A missing `--max` makes the whole page scroll sideways by thousands of pixels.** In `workers/view/assets/_sdk/@speck/look@0.2.0/look.css`, `:where([data-look~="bars"] > li)::before` has `width: max(2px, calc(var(--value, 0) / var(--max, 100) * 100%))` with no upper bound.
   - Reproduction: a page linking the 0.2.0 line, with `<ul data-look="bars"><li style="--value: 4210"><span>Billing</span> <b>4,210</b></li></ul>`. At 360 px, `scrollWidth - innerWidth` = 8,679. With `--max: 4000` and a value of 4210, or `--value: 120` with no max, the bar overlaps the number text.
   - Why it blocks: an agent leaving out `--max` for counts, or rounding `--max` below the largest value, is an ordinary slip. The result is the sideways page scroll AC1 forbids, on the whole page, not just the block. The file is frozen from this merge, so it can't be fixed later without a 0.3.0.
   - Fix: change the declaration to `width: clamp(2px, calc(var(--value, 0) / var(--max, 100) * 100%), 100%)`. Consider the same `min(…, 100% - 1.5rem)` cap on `columns` heights. Add the no-`--max` case to the browser fixture. 0.2.0's hash in `look-0.2.0.test.mjs` changes once, before merge, which is allowed because it isn't released yet.

## Suggestions

1. **Words (not frozen, can change any time):** say that `--value` and `--max` are plain numbers with no commas or units (for example "`--value: 18400` while the text says 18,400"), and that `--max` is required. Commas today make every bar draw full width.
2. 12 columns on a phone show 8 and hide the most recent 4. Either "at most 8" in the words, or a visible scroll cue (a fade or `scroll-snap`) would help. It is not broken: nothing overlaps, and it was a sanctioned choice.
3. Without a stylesheet the timeline reads "March 2026First full part". A space between `</time>` and `<strong>` in the words (and the README) fixes it at no cost.
4. The browser test's fixture only uses well-formed values. Adding one value above max, a missing `--max` and a 0 would have caught issue 1.
5. Safari and Firefox are untested (`subgrid`, `light-dark()`, `display: contents` on `li`). Since the file is frozen, a one-off WebKit screenshot before merge would be cheap insurance if Playwright's WebKit is available. Not blocking.
