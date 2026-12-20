---
task: T-0189
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 37458ca71bece9b069b2b705f4bb924d6b6d09a2
verdict: pass
---

# T-0189 independent review

## What I ran (in `.worktrees/T-0189`)

- `ls -la node_modules/@spectral`: `api`, `core`, `view` are symlinks into `/home/user/spectral-plane/.worktrees/T-0189/...`, so every run below used this worktree's code.
- `npm run check`: pass (both `tsc` projects, no output).
- `npx vitest run --project workers`: 58 files, 1518 tests passed (includes the T-0158 prompt hash).
- `npm run build:app`, then `npx vitest run --config vitest.browser.config.ts workers/view/browser-test/browse-react.test.mjs`: 1 file, 4 tests passed.
- Mutation check: replaced `var at=(s.board&&s.board.at)||idx.at;` with `var at=idx.at;` in `packages/core/src/templates/board.ts`, reran the browser test: 1 failed, 3 passed, `AssertionError: expected 'Updated Jan 1, 12:00 AM' to match /^Updated \d{1,2}:\d{2}/`. Restored with `git checkout --`, reran: 4 passed. `git status` clean afterwards.

## The change

- `board.ts` `check()`: `var at=(s.board&&s.board.at)||idx.at;`, used by both `stamp(at)` (unchanged rev) and `draw(cards,at,idx.done)`. Same two lines in `work/board/page.js` and `page.html`; `work/board/README.md` says version 23 (2026-12-20) and why. Only the script changes; the "How it works" prompt is untouched (and its hash test passes). No `setTimeout`/`setInterval` added in the template (none there at all).

## Criteria

1. **Met.** The test writes the index with `at: 2099-01-01T00:00:00Z`. `stamp` shows `Updated HH:MM` only when the date is today, otherwise `Updated <Mon D>, HH:MM`. So `/^Updated \d{1,2}:\d{2}/` passes only with the slot's server stamp (written seconds earlier); with the fix reverted it fails with `Updated Jan 1, 12:00 AM` (shown above).
2. **Met (by reading).** No slot stamp → `s.board.at` is undefined → `idx.at`. If both were missing, `stamp` already guards `isNaN(t)` and shows `Updated`, never "Invalid Date" or blank. Not separately tested, as the contract allows.
3. **Met.** Public: `viewState` (`capabilities.ts` ~1170) returns `slots.<key> = {value, seq, at, by}`. Private copy: the frame's `fetch('/s/…')` is turned by `STATE_SHIM` (`workers/api/src/state-shim.ts`) into a message; `answerStateAsk` (`workers/api/app/src/lib/state-bridge.ts`) answers with the body of `GET /_api/pages/<id>/state`, which `app-react.ts` serves from `readMyPageState` (`capabilities.ts` 3137–3155), slots `{value, seq, at, by}` too. So the script's `j.slots.board.at` is the server stamp in both shapes; same code path. Only the public shape is browser-tested with a wrong index `at`; the result says so.
4. **Met.** Existing tests pass; one assertion added in the existing set_state test; no new test file.
5. **Met.** See commands above.

## Blocking findings

None.

## Suggestions

- S1. The new assertion compares against "today" in the runner's local time zone; a run that straddles midnight between the write and the check would fail once. Negligible.
