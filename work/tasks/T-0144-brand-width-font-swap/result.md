# T-0144 result

## Cause (measured)
Confirmed in kind, with one correction. Chromium, 1280 wide, light, signed in, `/pages`, before the change:

| | brand words (`span.font-pixel`) width | first nav link x |
| --- | --- | --- |
| skeleton (`.sk-name`, never gets the pixel font: CSP has no `font-src`) | 124.0 px | 284.2 |
| app, all font files aborted (fallback font) | 124.0 px | 284.2 |
| app, fonts loaded (Pixelify Sans) | 124.7 px | 284.9 |

So the brand width depends on the font: `min-w-[7.75rem]` (124 px) is a minimum, not a width, and Pixelify Sans at 18 px is already wider than it (124.7 px), while a fallback is narrower, equal or wider depending on the machine's fonts. Here the fallback happens to be 0.7 px narrower, which is inside the 1 px tolerance; on the CI runner it was wider by about 16 px. I could not reproduce 16.3 px here (no wider system font), so the test forces one: with the fonts blocked it sets the brand to 20 px monospace (scroll width above 140 px) and checks the link. Before the change that moved the link by 37.6 px and the test failed; after, it does not.

## What changed
- `workers/api/app/src/components/top-bar.tsx`: the brand words are `w-[7.8rem] shrink-0 whitespace-nowrap` instead of `min-w-[7.75rem]`. 7.8rem is 124.8 px, 0.1 px above Pixelify's measured 124.7, so the loaded look is unchanged. Words wider than that overflow (into the 1rem margin after the brand) without wrapping or being cut. `Brand` is used by the top bar and the phone menu's title, so both get it.
- `workers/api/src/app-style.ts`: `.sk-name` the same (`flex: none; width: 7.8rem; white-space: nowrap`). The skeleton's other places did not need to change.
- `workers/view/browser-test/stay-signed-in.test.mjs`:
  - new tests, wide, light and dark, fonts blocked (every `.woff`/`.woff2` aborted, which includes the pixel font) and allowed (checked with `document.fonts.check` that the pixel font is or is not loaded): the first nav link is within 1 px of the skeleton's; the blocked case also forces a wide monospace font and checks the link again; the words never wrap.
  - the existing skeleton-position test now holds the Pixelify font file until after all measurements (and asserts the font is still not loaded then), then releases it. The 1 px tolerance is unchanged. Playwright screenshots wait for fonts, so its three debug screenshots taken while the font is held were removed; its app screenshot is taken after release. They only wrote to scratch and asserted nothing.
- `workers/api/DESIGN.md`: the Type bullet says the brand has a fixed width.

## Before and after
Screenshots of the top bar (first 70 px) with the pixel font loaded, in `/tmp/spectral-plane/T-0144/`: `before-1280.png`, `after-1280.png` (byte-identical files), `before-390.png`, `after-390.png`. I looked at them: the same brand, bar and icons. The 390 files differ in 2253 bytes only around the palette button at the right (x 230 to 368): the brand is centred and 0.1 px wider, so anti-aliasing shifts by a fraction of a pixel.
Measured after: brand 124.8 px and first link x 285.0 both with the fonts blocked and loaded.

## Tests
- `npm run lint:react`: pass. `npm run check`: pass.
- `npx vitest run --config vitest.browser.config.ts stay-signed-in` five runs in a row: 12 passed, 12 passed, 12 passed, 12 passed, 12 passed.
- `npx vitest run --config vitest.browser.config.ts stay-signed-in no-sideways-scroll-react`: 2 files, 54 tests passed.
- Test shown to fail without the fix: with `top-bar.tsx` and `app-style.ts` reverted (app rebuilt), the two blocked-fonts tests fail ("expected 37.6 to be less than or equal to 1"); with the fix all 12 pass.
- `scripts/work-check lint`: pass.

## After review: the cause, corrected
The reviewer reproduced the CI number exactly, and the wide font is not the app's fallback but the skeleton's. `.sk-name` falls back to `system-ui`, which on an Ubuntu runner is DejaVu Sans: "Spectral Plane" is 141.0 px wide in it, against 124.7 px in Pixelify Sans, and 141.0 − 124.7 = 16.3, the value CI reported. The shell links the app's CSS, so its brand is drawn in Pixelify if that font has arrived and in DejaVu if not: that race is the intermittent failure, with the skeleton's link 16.3 px right of the app's. The page that waits never loads the font, so on Ubuntu its nav was always about 16 px off; the old test did not compare that link, the new tests do. A Linux fontconfig without the local Inter preference reproduces all of it. With the fixed width on both the app's brand and `.sk-name`, positions no longer depend on the font.
