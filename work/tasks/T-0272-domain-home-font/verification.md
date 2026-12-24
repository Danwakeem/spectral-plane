---
task: T-0272
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: 8759a198d8c1215deb2a1aa5a16618d769c77868
verdict: pass-with-notes
---

# T-0272 verification

No blocking finding. One suggestion.

## Acceptance criteria

1. **Met.** The home has three `@font-face` rules: Geist, OpenMono 400 and Pixelify Sans 600. In Chromium it renders the same as before (below).
2. **Met.** Both commands exit 0, and the branch changes no test file.

## What I checked

- **What went.** In code, only `OPEN_MONO_BOLD`, its import and its `@font-face`. Beyond that, the generated-file comment now names the one
  OpenMono file still used, and the README states the new size. `GEIST`, `OPEN_MONO` and `PIXELIFY` are byte-identical to `origin/main`.
- **No other user.** Nothing in the code names the removed constant any more. The app's own bold OpenMono file is separate and untouched.
- **Nothing asks for bold OpenMono.** Only card titles (`h2`) are set in OpenMono, at computed weight 500. The heading is Pixelify Sans 600. No
  element has OpenMono at 600 or more, so no bold is synthesized.
- **Same render.** I built the page from the old and the new source with the same input and compared full-page screenshots in Chromium: two cards
  and the empty list, light and dark, 390 and 1280 wide. All 8 pairs are identical, and so are the fonts Chromium reports drawing with.
  With cards, all three fonts are `loaded`; in the old page the 700 face was `unloaded`. On the empty list OpenMono 400 stays `unloaded`, before
  and after, because there is no card title.
- **Size.** The same two-card page goes from 134,403 to 95,199 bytes.

## Suggestion (not blocking)

- `result.md` gives the new `site-fonts.ts` as 90,382 bytes; it is 90,388. The README's "about 90 KB" is right.

## Runs (scratch clone at `reviewed_head`, `npm ci`)

| Command | Result |
| --- | --- |
| `npm run check` | exit 0 |
| `npx vitest run --project view` | 521 passed, exit 0 |
| `npx vitest run --config vitest.browser.config.ts workers/view/browser-test/sites.test.mjs` | 1 passed, exit 0 |
| Own before/after comparison in Chromium (scratch only) | 8 of 8 identical, exit 0 |
| `scripts/work-check lint` (worktree) | exit 0 |

## Not checked

Browsers other than Chromium, and production. The comparison rendered the HTML directly, without the viewer's headers; the browser test above loads
the home through the real viewer.
