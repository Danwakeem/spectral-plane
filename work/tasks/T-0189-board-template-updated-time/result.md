# T-0189 result

## Files
- `packages/core/src/templates/board.ts`: in `check()`, `var at=(s.board&&s.board.at)||idx.at;` and `stamp(at)` / `draw(cards,at,idx.done)`. No timers. The "How it works" prompt is unchanged.
- `work/board/page.js`, `work/board/page.html`: same change. `work/board/README.md`: version 23 (2026-12-20) and why.
- `workers/view/browser-test/browse-react.test.mjs`: in the existing set_state test the index is written with `at: 2099-01-01`; one assertion that the note reads `Updated <time>` (the slot's stamp, today), not "Jan 1".

## What each shape hands the script
- Public (`/s/<linkId>`): `slots.<key> = {value, seq, at, by}` (core `capabilities.ts` ~3152).
- Private copy: the state shim forwards `fetch('/s/…')` to the app, which answers from `GET /_api/pages/<id>/state` (`state-bridge.ts`), "the shapes /s/ gives": same `{value,seq,at,by}`. So `slots.board.at` is there; no API change was needed. Not run in a browser with a wrong index `at` for the private shape (the existing private test only checks lanes and prompt).

## Criteria
1. Met (browser test, public shape). 2. Met by `||idx.at` fallback (not separately tested). 3. Same code path for both shapes, see above. 4. Existing tests pass; one assertion added. 5. Below.

## Commands (order)
- `npm run check`: pass.
- `npx vitest run --project workers`: 58 files, 1518 tests pass.
- `npm run build:app`, THEN `npx vitest run --config vitest.browser.config.ts workers/view/browser-test/browse-react.test.mjs`: 4 tests pass.
