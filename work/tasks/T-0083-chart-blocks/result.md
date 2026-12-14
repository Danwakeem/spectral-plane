---
task: T-0083
author: worker
---

## Summary
`@speck/look@0.2.0` is added: 0.1.0's stylesheet unchanged, then CSS-only chart blocks (`stats`, `bars`, `share`, `columns`, `timeline`, a styled inline-SVG `line`), the five `--chart-1..5` colours, and a styled `<progress>`. No script under `/_sdk/`, no change to the viewer's policy or to any route's headers. 0.1.0's seven files are byte for byte unchanged (`git status` shows nothing under `look@0.1.0/`). The current version is written once, in `LOOK_VERSIONS` (`packages/core/src/look.ts`): publishing, the words, the error's right address and the tests follow it.

**The final words** (the chart sentence added to `LOOK_WORDS`, 97 words; the rest of the words are unchanged except that the link line now names 0.2.0; "when you revise a page, keep the look it has" and T-0081's visuals sentences are kept):

> Chart blocks, plain HTML with no script (write every number as text too): data-look="stats" on a <dl> of <div><dt>label</dt><dd>number</dd></div>; data-look="bars" on a <ul style="--max: LARGEST"> of <li style="--value: N"><span>label</span> <b>N</b></li>; data-look="columns" the same on an <ol>, for values over time (at most 12, short labels); data-look="share" on a <ul> of <li style="--value: N"><span>label N%</span></li>, the parts of one whole (at most five); data-look="timeline" on an <ol> of <li><time>when</time><strong>what</strong></li>. For a trend: <svg data-look="line" viewBox="0 0 100 40" preserveAspectRatio="none"> with one <polyline fill="none" stroke="currentColor" points="x,y …"> (x 0 to 100, y 0 at the top to 40).

The link line the words give: `<link rel="stylesheet" href="/_sdk/@speck/look@0.2.0/look.css">`.

## Acceptance criteria
1. **Blocks in Chromium under the real headers.** `workers/view/browser-test/charts.test.mjs`: one page, every block written as the words give it, published over `/mcp`, in light and dark at 360 and 1,280 pixels: CSP still `sandbox allow-scripts; default-src 'none'; ...`, no violation, no failed request, every `/_sdk/` response 200 and from the 0.2.0 directory, `scrollWidth <= innerWidth`, no two text boxes inside a block overlap (measured with ranges), bar widths in proportion to `--value / --max` (smallest still 2 px), share segments `[52,31,14,3]`, line and timeline drawn, `<progress>` drawn by the look. 4 tests. Screenshots (looked at, all four) below.
2. **0.1.0 line and no stylesheet.** The same page with the 0.1.0 line, and with none, shows every label and number at both widths (4 tests); with 0.1.0 there is no sideways scroll and the blocks are plain lists.
3. **0.1.0 frozen.** No file under `look@0.1.0/` changed; `look.test.mjs`'s manifest (`FROZEN`, the first `it`) is untouched and passes. 0.2.0 has its own, `workers/view/test/look-0.2.0.test.mjs` (hashes, listing, same fonts/licence as 0.1.0 byte for byte, 0.2.0's stylesheet starts with 0.1.0's rules unchanged, loads only its four fonts, serving, 404 for other paths/versions, no other route's headers differ).
4. **Words and publish.** `workers/api/test/look.test.ts`: `initialize` and `tools/list` on both hosts carry the 0.2.0 address, the line and every chart attribute and snippet; publish accepts the 0.2.0 line and the 0.1.0 line over HTTP and MCP; 0.9.0, no version, other files, other packages and dot segments are refused with the right (0.2.0) line in the error. `scripts/smoke`: 0.2.0 files from production beside 0.1.0's (`look_step`, new passing lines `look 0.2.0: 7 files ...`, `look 0.2.0 page`, `look 0.2.0 wrong version publish`) and three new failing cases (changed bytes, plain-text media type, a wrong version that publish accepts).
5. Suites below. After merge (executive): the deploy's smoke and one chat agent's page: not done here.

## The two review corrections
1. **Words and snippet agree; the browser test renders the words' HTML.** I fixed both sides. The words now give `share` its own form, one `<span>label N%</span>` per part (no "same items as bars"). The CSS draws the swatch on each item's first child only, so a label and a number in two elements still get one swatch (a test publishes that form and counts one swatch per part). The browser test builds the fixture from shape functions and asserts each shape is a substring of `LOOK_WORDS`, so the page cannot drift from the words.
2. **Twelve columns at 360 px.** I fixed the CSS and kept the cap of 12: each column keeps 2.25 rem for its label and number, and a row too narrow for them scrolls inside its own box (as a wide table does) instead of running labels together. The test has 12 year labels at 360 px: no overlap, no page scroll, the row scrolls (a cut-off column is the cue). `<progress>` is styled (track `--muted`, fill `--chart-1`, rounded, 12 px).
Also done from the review: `<small>` in `stats` is documented inside the `<dd>`; the words do not mention it.

## Screenshots (for the founder)
`work/tasks/T-0083-chart-blocks/screenshots/`: `charts-light-phone.png`, `charts-light-desktop.png`, `charts-dark-phone.png`, `charts-dark-desktop.png` (0.2.0), and for comparison `look-0.1.0-light-phone.png`, `look-0.1.0-light-desktop.png`, `no-stylesheet-light-phone.png`, `no-stylesheet-light-desktop.png`. Regenerate: `CHARTS_SHOTS=<dir> npx vitest run --config vitest.browser.config.ts workers/view/browser-test/charts.test.mjs`. I looked at charts-light-phone, charts-dark-phone, charts-dark-desktop and no-stylesheet-light-phone: no overlapping labels, no sideways scroll, one swatch per share part.

## How to verify
```
npm ci
npx tsc --noEmit -p .
npx vitest run --project workers
npx vitest run --project view
npx vitest run --project smoke
npm run test:browser
scripts/work-check lint
PATH=/usr/bin:/bin:$(dirname $(which node)) bash scripts/vendor-sdk.test.sh
scripts/deploy-guard
```

## Verification (real output)
```
npx tsc --noEmit -p .                 -> (no output, exit 0)
npx vitest run --project workers      -> Test Files 25 passed (25); Tests 766 passed (766)
npx vitest run --project view         -> Test Files 13 passed (13); Tests 413 passed (413)
npx vitest run --project smoke        -> Test Files 1 passed (1); Tests 93 passed (93)
npm run test:browser                  -> Test Files 14 passed (14); Tests 119 passed (119)
scripts/work-check lint               -> work-check: 80 task(s) ok
bash scripts/vendor-sdk.test.sh       -> vendor-sdk.test: 63 passed, 0 failed
scripts/deploy-guard                  -> deploy-guard: ok (2 wrangler config(s))
```
Not run: nothing skipped. `scripts/agent-git`/`agent-gh` were not used (cloud session: plain `git` and `gh api`). Nothing was deployed or run against production.

## Limitations and follow-ups
- **One edit to a 0.1.0 test file, unavoidable.** The second `it` in `workers/view/test/look.test.mjs` asserted that the newest version is 0.1.0 and that `LOOK_PATH` is its address; both are false by design once 0.2.0 is the newest. It now asserts `LOOK_VERSIONS` still contains `"0.1.0"` (the file-manifest `it` and `FROZEN` are untouched). That newest-version assertion lives in `look-0.2.0.test.mjs` now. The reviewer should confirm this reading of "untouched".
- `workers/api/test/look.test.ts` changed where it assumed 0.1.0 was the newest (0.9.0 replacement, the words' checks) and now also accepts 0.1.0.
- `scripts/smoke`: the look section is now a function, `look_step`, called for 0.1.0 (labels unchanged) and 0.2.0. Page publish for 0.1.0 now happens before the "look wrong version" 404 check instead of after; no label or message changed.
- Twelve columns on a phone scroll sideways inside their box; there is no hint other than a cut-off column. Fewer than about 8 fit at 360 px.
- `<progress>`'s fill is checked only by the screenshots and the stylesheet text (Chromium does not report the `::-webkit-progress-value` computed style); its track and `appearance: none` are checked.
- Chromium only; Safari and Firefox are untested (`subgrid`, `light-dark()`, `display: contents` on list items). `sdk-files.ts` was edited by hand in `vendor-sdk`'s sort order (no registry access needed; a test compares the list with the directory).
- `look.css` is 23,014 bytes (6,055 gzipped); 0.1.0 is 14,531.

## Proposals
- None needing a decision. If chat agents often write more than eight columns, a `get_chart_blocks` tool or a rotated-label mode is the next step; wait for evidence.

## Round 2 (review: one blocking issue, three suggestions)
- **Blocking fixed.** `bars` width is now `clamp(2px, value/max*100%, 100%)`; `columns` height is `clamp(2px, ..., max(2px, 100% - 1.5rem))`. `share` already cannot exceed its row (flex-grow shares the width). look.css changed, so 0.2.0's hash in `look-0.2.0.test.mjs` is updated (not released yet); nothing under `look@0.1.0/` touched.
- **Tests.** New stress page in `browser-test/charts.test.mjs` (360 and 1,280 px): bars with no `--max` (value 4210), a value above `--max: 4000`, twelve columns with large values and no `--max`, and a columns block with a value above `--max`. Asserts no sideways page scroll, each bar inside its row and clear of its number, each column inside its box, no overlap; twelve columns scroll inside their box on a phone.
- **Words.** (1) added "--value and --max are plain numbers, no commas or units, and bars and columns need --max."; (2) timeline snippet is now `<li><time>when</time> <strong>what</strong></li>`; (3) chose the simpler option: cap lowered to 8 ("at most 8, short labels"), which fits 360 px with no scroll; the main fixture now has 8 columns and asserts no scroll; the scroll fallback stays for more.
- READMEs updated for the clamp, the plain-number rule and the cap. Suites: tsc clean; workers 766; view 413; smoke 93; browser 123 (14 files); work-check lint 80 ok. Screenshots regenerated (plus `stress-light-{phone,desktop}.png`). `verification.md` not touched.
