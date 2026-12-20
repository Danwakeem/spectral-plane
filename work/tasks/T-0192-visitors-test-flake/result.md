# T-0192 result

## Cause
Vitest's default `expect.poll` timeout is 1 s. `visitors-react.test.mjs` read D1 with bare `expect.poll(() => column(id)).toBe(...)` (and `mark.getAttribute` polls), and the menu write lands after the screen answers. Under CPU load it takes more than 1 s, so the poll gives up. Product code is fine: the write is stored, the test just looked too early.

Evidence: file run with 3 files together (visitors, bulk, folders) while 6 busy-loops ran on the 4 cores, before the change, 3 runs, 3 failures each time (3 cases: "turned on from the menu", "stopped from the menu", "ticking the box"):
`Error: expect.poll() function didn't resolve in time` at `visitors-react.test.mjs:141` (`await expect.poll(() => column(id)).toBe("on")`) and `:164` (`...toBeNull()`). Tests: 3 failed | 19 passed (22).

## Change
Only `workers/view/browser-test/visitors-react.test.mjs`: new `settle(read) = expect.poll(read, { timeout: 10_000 })` (the timeout `count` already used and the other React files use 8-10 s); all 8 bare `expect.poll` calls go through it. Same assertions, none loosened.

## Runs
- Under the same load, after the change: 10/10 passes in a clean series (22 passed each). An earlier series of 10 had 9 passes and 1 failure; I had run `git stash` (reverting the fix) in the same worktree during that series by mistake, so the series is void and was redone.
- Alone: 4 passed; 27.6-35.9 s with the change, 31.5 s without (noise from other agents' load; no added wait on the passing path).
- `npm run build:app`, then whole browser suite once: 35 files passed; 349 passed, 3 skipped (352), 261 s.

## Not done / seen
Nothing seen of `isolation`, `images`, `account` failing; no change to them.
