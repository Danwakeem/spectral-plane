---
task: T-0039
author: worker
---

## Summary

The `work-check (ubuntu-latest)` run takes **6:52 to 8:09** (three runs of the final code, `d7c8cdd`) against a median **12:26** and a slowest 14:08 before (16 runs). Locally `ci-local --no-merge` went from 11:07 to 4:42. No check was removed and no assertion changed.

Two changes:

1. **Two lanes in `scripts/ci-local`.** Step 7 (Node) starts after step 1 and runs beside steps 2 to 6, in its own process group. Its output is held in a temporary file and printed at step 7's usual place. `wait` collects its exit status. An `EXIT` trap stops the group and removes the file.
2. **The smoke tests run concurrently.** `workers/api/smoke-test/smoke.test.mjs` was one file of 554 tests run one after another, and 83% of the Node step. Its tests are now `it.concurrent` (vitest's default of 5 at once), except nine `it`/`it.each` that assert an elapsed time or use a stale budget under 30 s, which still run alone. The project's `testTimeout` goes from the default 5 s to 30 s, because a test takes longer when sharing the machine. The diff of the test file is only `it` to `it.concurrent`.

Also: `run_tests` now prints `ci-local: suite failed: <file>`, because a suite that exited non-zero without printing anything was not named.

## Before

16 successful `work-check` runs of 2026-12-09/10: 48436166974, 48436161979, 48408198363, 48408184010, 48368394499, 48368376248, 48362853106, 48362835901, 48358380133, 48358362909, 48346204000, 48345986853, 48342643856, 48306139048, 48230154160, and 48439520075 (this branch with only the contract). The run is `updatedAt - startedAt`: min 8:47, median 12:26, max 14:08. Per step and suite below are from the first 15, in seconds, from log timestamps.

| Step | min | median | max |
| --- | --- | --- | --- |
| **7 node** | 324 | **447** | 507 |
| of which `npm test` (vitest) | 264 | 384 | 422 |
| of which `smoke.test.mjs` | 263 | **382** | 420 |
| of which `test:browser`, with the Chromium download | 46 | 56 | 78 |
| of which `npm ci` | 5 | 7 | 9 |
| of which `tsc` | 0.3 | 0.5 | 0.7 |
| **2 shell suites** | 169 | **261** | 310 |
| 4 shellcheck | 5.6 | 7.3 | 8.7 |
| 1, 5, 6, 8, 9, 10 together | | about 8 | |

The largest costs were the smoke tests, then `deploy-guard.test.sh`, then `infra-gate.test.sh`.

## After

CI runs of the final code. 48442823750 is `36bd7ab`, which differs from `d7c8cdd` only by the "suite failed" line, its test and a README paragraph.

| Run | Head | Event | Whole run |
| --- | --- | --- | --- |
| 48446399634 | `d7c8cdd` | push | 6:52 |
| 48447647919 | `d7c8cdd` | pull_request | 7:59 |
| 48447659846 | `d7c8cdd` | pull_request | **8:09** |
| 48442823750 | `36bd7ab` | push | 7:27 |

Whole run is `updatedAt - startedAt`: 412, 479, 489 and 447 s.

Per step, seconds, in the order 48442823750 / 48446399634 / 48447647919 / 48447659846:

| Step or suite | Before (median) | After |
| --- | --- | --- |
| `ci-local` total | 733 | 432 / 402 / 470 / 479 |
| 2 shell suites (lane 1) | 261 | 418 / 387 / 454 / 459 |
| 7 Node (lane 2, own time) | 447 | 352 / 348 / 399 / 406 |
| `npm test` (vitest "Duration") | 384 | 275 / 261 / 294 / 294 |
| `smoke.test.mjs` (4 runs: min, median, max) | 382 | 260, 284, 293 |
| `test:browser` (vitest "Duration", without download) | 46 | 50 / 46 / 55 / 56 |
| agent-artifact | 23.6 | 64 / 50 / 59 / 59 |
| agent-flags | 8.3 | 18 / 10 / 14 / 15 |
| agent-identity | 2.8 | 7 / 6 / 7 / 7 |
| agent-publish | 24.6 | 39 / 42 / 49 / 48 |
| ci-local | 25.0 | 37 / 34 / 49 / 50 |
| clean-scratch | 0.4 | 0.9 / 0.9 / 1.3 / 0.8 |
| deploy-guard | 115.5 | 165 / 161 / 190 / 192 |
| deploy-preflight | 1.8 | 3.4 / 3.4 / 2.0 / 2.0 |
| deploy-rollback, fresh, vendor-sdk | under 1 | under 1 |
| infra-drift-github | 8.8 | 13 / 11 / 12 / 11 |
| infra-gate | 45.1 | 49 / 48 / 47 / 50 |
| infra-guard | 15.9 | 15 / 14 / 16 / 16 |
| shadowing | 2.9 | 2.8 / 2.6 / 3.1 / 3.0 |
| work-check | 4.3 | 4.5 / 3.7 / 4.4 / 4.3 |
| 4 shellcheck | 7.3 | 7.2 / 6.9 / 8.6 / 8.5 |

Each shell suite is slower than before because it now shares four CPUs with the Node lane; the run as a whole is much shorter. The shell lane now finishes last.

Local, 14-CPU Mac, `TMPDIR=/tmp scripts/ci-local --no-merge`:

| | Before (`499e62e`) | After |
| --- | --- | --- |
| Whole run | 11:07 | 4:42 |
| `npm test` | 380 s | 172 s |
| `test:browser` | 33 s | 34 s |
| Node lane | not separate | 211 s |

## Acceptance criteria

1. **Tables:** above.
2. **Under 9 minutes:** the slowest of three runs of the final code took 8:09.
3. **Every suite runs and a failure fails the job:**
   - `scripts/ci-local.test.sh` now forces: Node lane finishing last, passing and failing; Node lane failing first; shell lane finishing last and failing (the suite is named); both failing; Node lane killed with SIGKILL; and an interrupt in both modes, which leaves no Node process and no temporary file. The stubs meet on a named pipe, so the order is fixed without sleeps, and the tests would hang if the lanes ran one after the other. The existing cases still fail each of the four `npm` calls.
   - Mutations: making `node_result` always return 0 fails 22 checks; removing the `kill` in `node_stop` fails 2.
   - Experiment with the real suites at `d7c8cdd`, in a scratch clone: the last shell suite (`work-check.test.sh`) made to exit non-zero, and one concurrent smoke test given a wrong expected message. Result: `exit 1`, with
     ```text
     ci-local: suite failed: scripts/work-check.test.sh
     -- FAIL: 2 tests (default bash)
          × fails on an SDK response with a Location header 1119ms
           Tests  1 failed | 1350 passed (1351)
     -- FAIL: 7 node (npm ci, check, test)
     ci-local: FAIL
     ```
4. **Counts match:**

| Suite | Before | After |
| --- | --- | --- |
| agent-artifact / agent-flags / agent-identity / agent-publish | 776 / 432 / 203 / 478 | same |
| **ci-local** | 160 | **201** (41 new checks for the lanes) |
| clean-scratch / deploy-guard / deploy-preflight / deploy-rollback | 44 / 535 / 10 / 32 | same |
| fresh / infra-drift-github / infra-gate / infra-guard | 8 / 114 / 732 / 138 | same |
| shadowing / vendor-sdk / work-check | 50 / 60 / 168 | same |
| vitest `npm test` | 1351 | same |
| vitest `test:browser` | 45 | same |

5. **No new flakiness:** every run on this branch passed: `36bd7ab` once and `d7c8cdd` three times in a row. The runs of the head that holds this file are reported in a PR comment, since adding them here would change the head. Three runs cannot show that a rare flake is absent; see below.
6. **Local use:** `ci-local --no-merge` above passed. `ci-local.test.sh` (201 passed) covers both modes.

## How to verify

```bash
scripts/agent-gh run list --branch t-0039-ci-time --json databaseId,headSha,startedAt,updatedAt,conclusion
bash scripts/ci-local.test.sh
npx vitest run --project smoke
TMPDIR=/tmp scripts/ci-local --no-merge
```

## Limitations and follow-ups

- **Margin is under a minute on a slow runner.** The same code took 6:52 on one runner and 8:09 on another.
- **If the job hits its limit, the log shows no Node output**, because it is printed only when the shell lane reaches step 7.
- **Contention can expose time bounds.** The nine timed smoke tests run alone within their file, but the shell lane and the other vitest projects still run beside them. Bounds elsewhere (for example `share-metadata.test.ts`, under 200 ms) now run on a busier machine. If one flakes, that is the likely cause.
- **Interrupt:** a local Ctrl-C now sends the Node lane TERM rather than INT.
- **GitHub reruns are refused** for the agents' App ("Resource not accessible by integration"). The extra runs of `d7c8cdd` came from opening the PR and from closing and reopening it.
- Follow-ups if more room is needed: run the shell suites two at a time; cut process creation in `scripts/deploy-guard` (T-0030's proposal); cache the Chromium download (about 30 s, needs another action).

## Proposals

none
