# T-0149 result

## Smoke project limit
Measured on a shared 4-core machine (the machine was never idle: `uptime` load 5 to 10 throughout, from other agents' tests).
- Whole `smoke` project (201 cases, run concurrently, vitest's default of 5 at a time), load 5 to 10: 415 s; the slowest case 22.1 s ("fails on an API with an icon with a CORS header"), the full-pass case 20.2 s, median case 7.2 s, p90 18.8 s. A later run at load 6 to 14: 241 s, all passed.
- One case alone (`-t`), load about 10: full pass 7.5 s, slowest "fails on" case 7.2 s.
- So a case costs one pass of `scripts/smoke` (about 7 s alone) times the share of the machine it gets among 5 concurrent cases. PR #194's runner measured 30 s for the full pass.

Choice: (a) a budget, **90_000 ms** (the executive set this in PR #194; my numbers support it, so I use the same value to avoid a conflict). That is about 3 times the CI full pass of 30 s, 4 times the slowest case measured here (22 s, so every case is under half the limit: 22 < 45), and 12 times a pass alone. It is a budget for a script of known and growing length, not a wait that hides a race. A real hang is still caught: `scripts/smoke` limits every request to 20 s (`curl --max-time 20`) and every gate to its 60 s stale budget, so the script itself ends well before 90 s on a stuck request or gate; the test limit is only the last resort for a hang outside those (a stuck process). If steps keep being added the full pass grows linearly; revisit when a pass alone passes about 15 s. No change to `scripts/smoke` or the cases. Making cases cheaper was not done (it would need a test-only shortcut in the script).

## share-metadata check
`workers/api/test/share-metadata.test.ts` "the check is quick on a page near the size limit": the absolute `< 200` ms is replaced with a ratio to the slow way on the same page, in the same test: the page read to the end with a JavaScript call for every element (`HTMLRewriter().on("*", ...)`, what the check must not do). Bound: 4 times the check (fastest of 3 runs) must be below the slow way (one run). Measured (load about 6 to 8): check 2 to 18 ms, slow way 1.1 to 1.6 s, so 60 to 500 times; the bound of 4 leaves a wide margin. Both sides slow down together on a slow runner. The tests got a 60 s timeout since the slow way alone takes seconds on a loaded runner.

Proof it still fails (temporary breaks, reverted, not committed):
- Early stop removed (`read.cancel(); break;` commented out in `present`): the labelled-groups case fails: "the check took 2355 ms, the slow way 1414 ms".
- A per-element call added (`.on("*", { element() {} })` in `present`): two cases fail, e.g. "the check took 2050 ms, the slow way 2352 ms".
The other cases are not sensitive to each break by design (they stay quick without that protection); each protection has a case that catches it.
With 8 busy shell loops running (load 15), `npx vitest run --project workers share-metadata` passed 10 times in a row (82 tests each).

## Other absolute wall-clock assertions (left alone)
- `workers/view/test/sdk.test.mjs` lines ~585 and ~743: `performance.now() - started < 10_000` on documents that take milliseconds (a quadratic one would take minutes); margin of about 1000 times, so not fragile. Left.
- `workers/api/test/screenshots.test.ts` ~359: the recorded call time is below the assumed 15,000 ms; it checks which value is stored, with the stand-in answering at once. Left.
- `workers/api/test/stay-signed-in.test.ts` 186, 209: compare dates with `Date.now()`; they check expiry dates, not durations. Left.
- `scripts/agent-identity.test.sh` 95-97: `date +%s` before and after; used for a cache time, not asserted as a speed limit (not examined further). Left.
- Browser tests and `workers/view/browser-test/*.mjs` use deadlines only as waits for an event (isolation.test.mjs 210, stack.mjs 117), not as speed assertions.
No other absolute speed assertion found by grep over `Date.now()`/`performance.now()`/`toBeLessThan` in `workers/`, `scripts/`, `packages/`.

## Commands
- `npx vitest run --project smoke`: 201 passed (241 s at load 6 to 14).
- `npx vitest run --project workers share-metadata`: 82 passed (and 10 runs under 8 busy loops).
- `npm run check`: passed. `scripts/work-check lint`: "140 task(s) ok" (run before this file and status were written; rerun by the executive).

## After review (executive)
- The 90 s smoke limit merged with T-0143 (#194), so this change no longer touches `vitest.config.ts`.
- Two comments in `share-metadata.test.ts` now give the measured figures (the slow way takes about a second; the check is usually 75 to 300 times quicker). No test logic changed.
- Reviewer's measure of the cost: the file takes about 6 s longer with no load (2.8 s to about 9 s).
