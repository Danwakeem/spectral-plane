---
task: T-0271
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: 1834ae7917a196474b3c7bb0dac35752b94cbdd2
verdict: pass-with-notes
---

# T-0271 verification

No blocking finding. One suggestion.

## Acceptance criteria

1. **Met.** The home's `<h1>` holds the planet SVG (`aria-hidden="true"`) and the text; its `textContent` is exactly "Spectral Plane", and
   Chromium's accessibility tree has it as a level 1 heading named "Spectral Plane".
2. **Met.** `--project view` passes; the only assertion that changed is the one on the heading's markup.
3. **Met for the render.** Under the policy the real viewer sends (both Workers in local workerd), Pixelify Sans 600 has status `loaded`,
   `document.fonts.check('600 30px "Pixelify Sans"')` is true, and the planet draws with both halves of its ring; no policy message in the
   console and no request to another address. The founder's screenshot is not in the branch, so I did not see it; I made my own renders.

## What I checked

- **Drawing.** The view box, paths, fills, transforms and rendering hint are the same values in the same order as in `components/planet.tsx`.
- **Font.** `PIXELIFY` equals the base64 of the package's `pixelify-sans-latin-600-normal.woff2` (8,216 bytes) after `npm ci`. The package
  (5.3.1) is OFL-1.1, in `package.json` and in its `LICENSE`.
- **Nothing else changed.** I built the page from the old and the new source with the same input (an empty list) and compared the HTML: only the
  new `@font-face`, the `h1` rule, the `h1 svg` rule and the heading differ. The branch does not touch the code for headers, policy or routes,
  and the exact header assertion on the home passes unchanged. No script on the page.
- **`id="ring"`.** It is the only `id` on the page, so nothing collides.
- **Width.** No sideways scroll at 320, 390 and 1280 wide, light and dark (scroll width equals client width); the heading stays on one line.

## Suggestion (not blocking)

- `OPEN_MONO_BOLD` is no longer used by the home. The old heading was the only text at weight 700; card titles are 500 and use the 400 file.
  Chromium leaves that face `unloaded`. Removing it and its `@font-face` would take about 39 KB off each home answer, more than this change adds.

## Runs (scratch clone at `reviewed_head`, `npm ci`)

| Command | Result |
| --- | --- |
| `npm run check` | exit 0 |
| `npx vitest run --project view` | 521 passed, exit 0 |
| `npx vitest run --config vitest.browser.config.ts workers/view/browser-test/sites.test.mjs` | 1 passed, exit 0 |
| Own Chromium render through the local Workers, 320, 390 and 1280 wide, light and dark (scratch only) | exit 0 |
| `scripts/work-check lint` (worktree) | exit 0 |

## Not checked

Browsers other than Chromium, and production.
