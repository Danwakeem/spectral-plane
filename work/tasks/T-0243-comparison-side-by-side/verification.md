---
task: T-0243
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: 31988ec9ed90ea93f972864239dd767c8e6a0c7e
verdict: pass
---

# T-0243 verification

## Blocking findings

None.

## Acceptance criteria

1. Holds. The example at 390 wide, light and dark: three columns of 119px, every criterion's values on one row, no cell overflows, page `scrollWidth` 390 of 390. At 320 wide it also fits.
2. Holds. Five options at 390, light and dark: table 560 in a box of 356, the box scrolls 204, the page stays 390. Four options: 448 in 356, page 390. Two options: two columns of 178px. Unbroken words at the schema's maximum lengths wrap in the cells with three and with five options, and the page does not widen.
3. Holds. In a greyscale rendering the pick still has the word "Pick" in its header, a line down both sides of its column, and the recommendation card naming it.
4. Holds. Hostile strings (tags, attribute breakouts, `</style>`, CSS, a `javascript:` name) in every field came out as text: no image, script, event handler or `style` attribute in the page, and the page's `<style>` block is the same as for the example. The option links still go through the schema's link check and `anchor`, as before: `javascript:`, `data:`, `http:` and an address with a password were each refused. The existing template tests are unchanged and pass.
5. Holds. See "What was run".
6. The reviewer made and looked at their own screenshots of the same cases rather than relying on the worker's.

Only `comparison.ts` and the task folder changed. The other eight templates' examples render byte-identically to `origin/main` (5c200b8).

## Suggestions (none needs another round)

- A long criterion name does not wrap to the visible box when the table scrolls. With five options at 390 wide, a name near the 60-character limit is wider than the box, so its end is cut until the reader scrolls, and its start then slides out of view (measured with a 60-character name: 84px to the left of its place). A width limit on the sticky `span` would fix it; short names stay in view as intended.
- When the pick is the fourth or fifth option, its column starts out of view on a phone. The recommendation card above still names it.
- The scrolling box has no `tabindex`, role or label. Chromium lets the keyboard focus it; Safari may not.
- The criterion is a `scope="rowgroup"` header in a row of its own, and Chromium exposes it as a row header. A screen reader may not repeat it when moving across the values below.
- Wide screen (1000): it reads well with three and with five options, and nothing is broken. It is taller than the old first-column layout, and short values leave much empty space.

## What was run

- `npm run check`: passed.
- `scripts/deploy-guard`: `deploy-guard: ok (2 wrangler config(s))`.
- `npx vitest run --project workers`: 71 files, 1803 tests passed. (`result.md` says 70 files, 1792 tests.)
- A scratch Playwright script: 14 renderings in Chromium, with the look stylesheet and fonts from `workers/view/assets`, no failed requests.

## Not verified

- Safari, Firefox, a real phone and a screen reader.
- The browser test suite (`npm run test:browser`) was not run; the page was not opened through the real viewer and its headers.
