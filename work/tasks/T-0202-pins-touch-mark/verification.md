---
task: T-0202
reviewer: independent-review
model: claude-opus-5-5
reviewed_head: a893c662340888ab8e9b000f9fae4bb396580d01
verdict: pass
---

# T-0202 independent review

Reviewed `6a3a82c` on `t-0202-pins-touch-mark`, rebased on `origin/main` = `fa83ff7` (`git merge-base --is-ancestor` ok, clean tree). The diff touches only `workers/api/app/src/components/page-card.tsx` (+7), `workers/view/browser-test/pins-react.test.mjs` (+3) and the task's own files.

## The change

A pinned card (`page.pinnedAt !== null`) gets an outline `Badge` "Pinned" with an `aria-hidden` pin icon in the meta row. Its classes are `hidden … [@media(hover:none)]:inline-flex`, so it shows only on devices without hover. It is plain text, not a control, at the default z-index, so a tap on it falls through to the card's stretched link like any other meta text. No `useEffect`, no timers, no new dependency. The "Before" in `result.md` is correct: in `app.css` the pin button is always visible under `(hover: none)` whether pinned or not, and under `(hover: hover)` a pressed (`aria-pressed="true"`) pin button is already forced visible, so desktop needed nothing.

## What I ran

- `node_modules/@spectral/{api,core,view}` point into this worktree.
- `npm run lint:react`: exit 0, no warnings.
- `npm run check`: exit 0.
- `npm run build:app`: ok.
- Then `npx vitest run --config vitest.browser.config.ts workers/view/browser-test/pins-react.test.mjs workers/view/browser-test/no-sideways-scroll-react.test.mjs workers/view/browser-test/app-react.test.mjs`: **3 files, 42/42 passed** on the first run (7 + 23 + 12).
- My own Playwright script (scratch, `$TMPDIR/spectral-plane/T-0202-review/check.mjs`), on the test stack started by `startStack` with the same GitHub stand-in as the pins test. One account, three pages: "Pinned page" and a 107-character title pinned from desktop pin buttons, "Loose page" not pinned. Results:
  - Desktop (1280 px, no touch): `(hover: hover)` matches; the pinned card's mark has `display: none` and "Pinned" is not visible. The screenshot matches today's look.
  - Touch, `isMobile` + `hasTouch`, deviceScaleFactor 2, in six combinations: 390 px soft light, Arcade light, soft dark, Arcade dark; 320 px soft light, Arcade dark. In each, `(hover: none)` matches and the theme attribute is as set. "Pinned" is visible on both pinned cards, including the long title. The unpinned card has 0 marks. `[innerWidth, scrollWidth]` is `[390,390]` or `[320,320]`. Each mark's box is inside its card. It is a `SPAN`, not under `aria-hidden`. Corners are rounded-full in soft and 2 px in Arcade, as for the other tags.
  - Tap: `elementFromPoint` at the centre of the mark hits the card's link `/pages/<id>`. A real `touchscreen.tap` there opens `/pages/<id>`, the same as a tap anywhere else on the card. The pin button and the menu are separate targets and unaffected.
- Screenshots I looked at: phone 390 soft light, Arcade dark, soft dark, and 320 soft light, plus desktop soft light. Also the worker's `/tmp/spectral-plane/T-0202/phone-touch-arcade.png`, where unpinned Gamma and pinned Beta are side by side. The mark is legible and in the primary colour in every case. It is clearly boxy in Arcade and a pill in soft, and in dark it has a soft primary border and text. At 390 px it sits beside "Published just now", and Private/Public wraps under it. At 320 px both tags wrap to the second line together. Nothing is clipped or overlapping, and the title truncates as before.

## Acceptance criteria

1. **Touch context at phone width: a pinned tile shows the mark, an unpinned one does not.** Met. The new assertions in the phone test pass (Alpha has it, Gamma has 0). My script also showed it at 390 and 320 px in both themes and both schemes.
2. **No sideways scroll.** Met. `no-sideways-scroll-react` passed 23/23, and my script found scrollWidth = innerWidth at 390 and 320 px with a long pinned title.
3. **One assertion added to an existing pins browser test, no new file.** Met: two lines (shows / doesn't show) in the existing phone test of `pins-react.test.mjs`, which is the one check. Appearance is not tested.
4. **lint:react, check, build:app, then the three browser files.** Met, as above.
5. **Two screenshots (soft and Arcade, phone, touch) with paths.** Met. `/tmp/spectral-plane/T-0202/phone-touch-soft.png` and `phone-touch-arcade.png` exist. I looked at the Arcade one.

Scope 2 (accessible name "Pinned", no tap taken away) is met, as above. Scope 1's "with hover nothing changes" is met (desktop `display: none`).

## Blockers

None. No security boundary is touched: this is markup in the management app only.

## Suggestions (non-blocking)

- At 390 px the new tag comes before Public/Private, so the visibility tag now wraps onto a second line on pinned cards. That makes pinned cards one line taller than unpinned ones. It is harmless. If it ever matters, putting "Pinned" after the visibility tag would keep the more important tag on the first line.
- On a hybrid device (a touch laptop with a mouse, `hover: hover`) the mark doesn't show and the pressed pin button carries the signal, as on desktop. That is consistent with the contract and only noted.
- `result.md` says dark mode was not screenshotted. I checked it (soft and Arcade, dark, 390 px) and it looks right.

## Note from the executive

Main moved (#252, #253) after the review, so the task's commits were replayed onto `origin/main` at `e1fb3dc` with no conflict. The reviewed commit `6a3a82c` is `a893c662340888ab8e9b000f9fae4bb396580d01` here, and `reviewed_head` names it. Re-run on the replayed tree: `npm run build:app`, `npm run check`, `npm run lint:react`, then the browser files `pins-react`, `no-sideways-scroll-react` and `app-react` (3 files, 43 tests, all pass).
