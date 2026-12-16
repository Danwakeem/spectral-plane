---
task: T-0144
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: d11f407de69d90b6f27662eb5d67a67d4eadf800
verdict: pass-with-notes
---

# T-0144 verification

Two rounds. Risk `standard`. The final commit is d11f407, one commit on main 093f8d4 (branch `t-0144-final`).

How the review went:
- **Round 1** was the full review on 838a2e9, one commit on main 0b9eda8 (branch `t-0144-main`).
- **Round 2, d11f407.**
  - I compared the changed lines of `git diff 838a2e9~1 838a2e9` with those of `git diff d11f407~1 d11f407` for `top-bar.tsx`, `app-style.ts`, `stay-signed-in.test.mjs` and `DESIGN.md`: they are identical.
  - The only addition is the section "After review: the cause, corrected" at the end of `result.md`. It states what I found: the skeleton's `system-ui` is DejaVu Sans on Ubuntu; 141.0 − 124.7 = 16.3; the shell races the font; the waiting page was always off; a fontconfig without the Inter preference reproduces it.
  - Main 093f8d4 adds T-0139 and T-0140, which touch none of these files.

I changed no tracked file; the only change in the worktree is this file. Scratch files are under `$TMPDIR/spectral-plane/T-0144-review/`. No test or check called a Cloudflare service.

## The cause, checked independently

- **The CI failure.** Job 153525247544 (run 49827201745, attempt 1) failed at `stay-signed-in.test.mjs:221`: `Math.abs(state.link.x - app.link.x)` was `16.30000000000001`. The `abs` hides which link was further right.
- **Widths of "Spectral Plane"** (600 18px, letter-spacing -0.025em), measured in Chromium:

  | Font | Width |
  | --- | --- |
  | Pixelify Sans | 124.7 px |
  | Geist Variable | 119.7 px |
  | Inter (this machine's `system-ui` and `sans-serif`) | 119.0 px |
  | DejaVu Sans | 141.0 px |

- **The wide fallback is the skeleton's, not the app's.**
  - `.sk-name` falls back to `system-ui`, which is DejaVu Sans on Ubuntu.
  - The app's `--font-pixel` falls back to Geist Variable and then `sans-serif`. Both are narrower than the old 124 px minimum, so they moved nothing.
- **Why it was intermittent.** The shell links the app's CSS (`app-react.ts:121`), so its brand is drawn in Pixelify Sans if the font has arrived and in DejaVu Sans if not. The skeleton's link was the one on the right.
- **The waiting page.** It never loads the font, so on Ubuntu its nav was always about 16 px right of the app's. The old test did not compare that link; the new tests do.
- **Reproduction.** I made a fontconfig copy without `/etc/fonts/conf.d/56-prefer-inter.conf`, so `system-ui` and `sans-serif` give DejaVu Sans, as on Ubuntu. With the two source files reverted and the new tests in place:
  - the held-font skeleton test fails with 17;
  - the "fonts allowed" tests fail with exactly 16.30000000000001, the CI value.

The fix sets a fixed width on both `.sk-name` and the app's brand, which removes this cause. The failure should not recur.

## Criteria

1. **With the pixel font blocked, delayed or loaded, the first nav link is within 1 px of the skeleton's at 1280 wide, light and dark: pass.**
   - In 16 combinations of my own (1280 and 390 wide, light and dark, Normal and Arcade, fonts loaded and blocked, Ubuntu-like fonts), the brand's words were 124.8 px wide and the first link was at x = 285 in every one.
   - With the brand forced to DejaVu Sans (141 px), the words overflow without wrapping and the link stays at 285.
   - In the phone menu, the title is 124.8 px wide and 18 px tall (one line), and also stays one line in DejaVu.
   - The new tests check blocked, allowed, light and dark. The existing test now holds the font until after every measurement, asserts the font is still not loaded, and keeps its 1 px tolerance.
2. **With the font loaded, the top bar looks as it does today at 1280 and 390: pass.**
   - The worker's before and after screenshots at 1280 are byte-identical. At 390 they look the same; anti-aliasing differs by a fraction of a pixel.
   - My screenshots in light, dark and Arcade show the same brand. Arcade does not change the brand.
3. **Checks pass: pass.**
   - Round 1 (838a2e9):
     - `npm run build:app`: exit 0.
     - `npm run lint:react`: exit 0.
     - `npm run check`: exit 0.
     - `scripts/work-check lint`: 136 tasks ok.
     - `stay-signed-in` five runs in a row: 12/12, 12/12, 12/12, 12/12, 12/12.
     - `stay-signed-in no-sideways-scroll-react`: 2 files, 54 tests passed.
     - `stay-signed-in` with Ubuntu-like fonts, three runs: 12/12 each.
     - **Mutation** (reverted `top-bar.tsx` and `app-style.ts`, rebuilt): with local fonts 2 failed (37.6); with Ubuntu-like fonts 6 failed (17, 17, 16.3). Restored and rebuilt afterwards.
   - Round 2 (d11f407):
     - `npm run build:app`: exit 0.
     - `stay-signed-in`: two runs, 12/12 each.
     - `stay-signed-in` with Ubuntu-like fonts: three runs, 12/12 each.
     - `scripts/work-check lint`: 137 tasks ok.
4. **FDN-027: pass.**
   - The source change is CSS classes only: no effect and no timer.
   - The tests wait on promises, routes and `document.fonts`, not on timers.
   - The three removed debug screenshots wrote only to scratch and asserted nothing. Nothing is skipped or loosened.

## Findings

None blocking.

## Suggestions

1. **A wide fallback just touches the "Pages" pill.** In DejaVu Sans the words overflow 16.2 px into the 16 px gap after the brand, so they meet the pill's edge. It shows only until the font arrives and is cosmetic. A slightly larger gap, or a narrower fallback in both stacks, would avoid it.
2. **The skeleton test could compare the waiting page's link too.** The existing skeleton-position test still does not compare `waiting.link` with `app.link`. The new tests cover it, so this is optional.
3. **The two brand stacks differ** (`system-ui` in `.sk-name`, `"Geist Variable", sans-serif` in the app). Positions no longer depend on this; aligning them would only make the brand look the same before the font arrives.
