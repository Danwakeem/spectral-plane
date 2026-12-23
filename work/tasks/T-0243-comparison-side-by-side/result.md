# T-0243 result

The `comparison` page template shows its options side by side at every width. Only `packages/core/src/page-templates/comparison.ts` changed: no schema, validator, edit, other template or header art, and no test (none asserted the old markup).

## What changed

- One `<table>`: the option names are the column headers (`scope="col"`). Each criterion is its own `<tbody>`: a full-width row with its name (`<th scope="rowgroup" colspan="N">`), then the row of values.
- **This changes wide screens too:** the criterion names are no longer a first column; the same layout is used at every width, with no `display` overrides on rows or cells.
- The table sits in a box that scrolls sideways. Columns share the width equally; with four or five options the table is at least 7rem a column, so it scrolls. A criterion's name stays in view while the columns scroll. Long words wrap.
- The pick: the "Pick" badge in its header, and the accent tint plus a line down both sides of its column.
- The separate "Links" list for phones is gone: the linked headers, with their host, now show on a phone.

## Acceptance criteria

A scratch script (`/tmp/spectral-plane/T-0243/shots.mjs`) served the rendered pages with the look from `workers/view/assets` to Playwright Chromium (scale 2) and measured them.

1. 390 wide, the example: three columns of 119px for every criterion; page `scrollWidth` 390 of 390; table 356 in a box of 356.
2. Five options: table 560 in a box of 356, page 390 of 390; scrolled to the end, the criterion names stay. Two options: two columns of 178px.
3. The pick has the word in its header and lines down its column.
4. The template tests pass unchanged. Content goes through `esc` and `anchor`; the only new attribute values are fixed words and the number of options. No content is in a `style` attribute.
5. `npm run check`: passed. `scripts/deploy-guard`: `deploy-guard: ok (2 wrangler config(s))`. `npx vitest run --project workers`: 70 files, 1792 tests passed.
6. Screenshots, each looked at, in `/tmp/claude-0/s/646247094658/scratchpad/comparison/`: `three.png`, `three-dark.png`, `two.png`, `five.png`, and also `five-scrolled.png` and `three-wide.png` (1000 wide).

## Not verified

- No screen reader was run. A criterion is a row-group header, because it sits in a row of its own; how each screen reader announces that was not tried.
- Chromium only: not Safari, Firefox or a real phone.
- The scrolling box has no `tabindex`; Chrome and Firefox let the keyboard reach such a box, Safari may not.
- No automated test of the layout (`AGENTS.md`: appearance gets none).
