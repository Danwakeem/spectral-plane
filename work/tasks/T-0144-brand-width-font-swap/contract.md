---
id: T-0144
title: The nav does not move while the brand's font loads
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-017]
risk: standard
---

## Objective
CI on pull request #189 failed on `workers/view/browser-test/stay-signed-in.test.mjs`, "the app's nav bar is where the skeleton's was, at wide size in light": the app's first nav link was 16.3 px right of the skeleton's. That pull request changes no app markup.

Likely cause (confirm it first, by measuring with the pixel font blocked or delayed, and say in `result.md` what you found): `Brand` in `workers/api/app/src/components/top-bar.tsx` gives the words "Spectral Plane" `min-w-[7.75rem]` in `font-pixel` (Pixelify Sans, loaded with `font-display: swap` through `@fontsource`). Before the font has loaded the fallback font is wider than that minimum, so the brand is wider and the nav links sit further right; when the font arrives they jump left. A person on a slow connection sees that jump, and the test fails when it measures before the font is in.

Read first: `AGENTS.md` (FDN-027); `top-bar.tsx`; `workers/api/app/src/app.css` (fonts); `workers/api/src/app-style.ts` (`.sk-brand`, `.sk-link`: the skeleton's places); `stay-signed-in.test.mjs` lines 166 to 230; `workers/api/DESIGN.md` on the brand and the skeleton.

## Scope
- The brand takes the same width whichever font its words are drawn in, so the nav links, and everything after the brand, are in the same place before and after the font loads, at every width where the brand shows (the top bar and the phone menu's title). Do it in CSS (a fixed width with the words allowed to overflow without wrapping or being cut, or a better way you can justify); no script, no effect, no timer.
- With the pixel font loaded, the brand looks exactly as it does today (compare screenshots).
- The skeleton's places (`app-style.ts`) still match the app's; change them only if your measurements show they must.
- **Test:** in the browser tests, with the pixel font's file blocked (route abort) and again with it allowed, the first nav link is at the same x (within 1 px) as the skeleton's; and make the existing skeleton-position test independent of when the font arrives (it must pass with the font file delayed until after the measurements). Do not loosen its 1 px tolerance.
- Update `workers/api/DESIGN.md` if it describes the brand's width.

## Acceptance criteria
1. With the pixel font blocked, delayed or loaded, the first nav link is within 1 px of the skeleton's link at 1280 wide, light and dark.
2. With the font loaded, the top bar looks as it does today at 1280 and 390 wide.
3. `npm run lint:react`, `npm run check`, `npx vitest run --config vitest.browser.config.ts stay-signed-in no-sideways-scroll-react`, `scripts/work-check lint` pass; run `stay-signed-in` five times in a row and report the five results.

## Budget / stopping condition
About 40 tool steps. If the cause is not the one above, stop and report what you found.
Review rounds: 1
