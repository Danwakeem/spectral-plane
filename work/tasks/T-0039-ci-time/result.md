---
task: T-0039
author: worker
---

## Summary

The `work-check (ubuntu-latest)` run takes **6:47 to 8:01** (three runs of the final code, `e655f51`) against a median **12:26** and a slowest 14:08 before (16 runs). Locally `ci-local --no-merge` went from 10:49 to 4:32. No check was removed and no assertion changed.

Two changes:

1. **Two lanes in `scripts/ci-local`.** Step 7 (Node) starts after step 1 and runs beside steps 2 to 6, in its own process group. Its output is held in a temporary file and printed at step 7's usual place. `wait` collects its exit status. An `EXIT` trap stops the group and removes the file.
2. **The smoke tests run concurrently.** `workers/api/smoke-test/smoke.test.mjs` was one file of 554 tests run one after another, and 83% of the Node step. Its tests are now `it.concurrent` (vitest's default of 5 at once), except ten `it`/`it.each` declarations that measure elapsed time or use a stale budget under 30 s, which still run alone. The project's `testTimeout` goes from the default 5 s to 30 s, because a test takes longer when sharing the machine. The diff of the test file is only `it` to `it.concurrent`.

Also, because either can fail without printing anything: `run_tests` prints `ci-local: suite failed: <file>`, and step 7 prints `ci-local: failed: npm <command> (exit N)` for whichever npm command failed.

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

CI runs of the final code, `e655f51`. Later commits change only task records.

| Run | Event | Whole run (`updatedAt - startedAt`) |
| --- | --- | --- |
| 48453589358 | push | 6:56 |
| 48453597101 | pull_request | **8:01** |
| 48455658070 | pull_request (PR closed and reopened) | 6:47 |

### CI per step

Seconds. "After" is in the order of the three runs above. Step 7 runs beside steps 2 to 6, so the steps no longer add up to the total.

| Step | Before: min / median / max | After |
| --- | --- | --- |
| 1 lint | 2.1 / 2.6 / 5.5 | 2.5 / 2.6 / 2.6 |
| 2 shell suites (lane 1) | 168.7 / 260.7 / 310.3 | 390 / 454 / 383 |
| 3 bash 3.x | N/A | N/A |
| 4 shellcheck | 5.6 / 7.3 / 8.7 | 6.7 / 8.5 / 6.8 |
| 5 contract-diff | 0.4 / 0.7 / 0.8 | 0.6 / 0.7 / 0.6 |
| 6 deploy guard | 1.1 / 1.9 / 2.1 | 1.6 / 1.9 / 1.7 |
| 7 Node (lane 2, own time) | 324 / 447 / 507 | 341 / 400 / 333 |
| of which `npm ci` | 5.1 / 7.4 / 8.5 | 7 / 9 / 6 (npm's report) |
| of which `tsc` | 0.3 / 0.5 / 0.7 | not separable (buffered output) |
| of which `npm test` (vitest "Duration") | 264 / 384 / 422 | 265 / 297 / 264 |
| of which `smoke.test.mjs` | 263 / 382 / 420 | 264 / 296 / 263 |
| of which `test:browser` (vitest "Duration") | 39 / 46 / 49 | 50 / 54 / 47 |
| 8 workflow YAML | 0.1 / 0.2 / 0.2 | 0.1 / 0.2 / 0.1 |
| 9 infra guard | 0.1 / 0.1 / 0.1 | 0.1 / 0.1 / 0.1 |
| 10 OpenTofu | 2.1 / 2.8 / 3.6 | 2.6 / 4.1 / 2.5 |
| `ci-local` total | 510 / 733 / 838 | 404 / 472 / 398 |

### CI per shell suite

| Suite | Before: median | After |
| --- | --- | --- |
| agent-artifact | 23.6 | 52 / 57 / 50 |
| agent-flags | 8.3 | 10 / 13 / 9 |
| agent-identity | 2.8 | 6 / 8 / 6 |
| agent-publish | 24.6 | 42 / 49 / 42 |
| ci-local | 25.0 | 38 / 49 / 35 |
| clean-scratch | 0.4 | 0.7 / 1.3 / 1.1 |
| deploy-guard | 115.5 | 163 / 192 / 165 |
| deploy-preflight | 1.8 | 3.3 / 2.3 / 2.7 |
| deploy-rollback | 0.4 | 0.4 / 0.5 / 0.4 |
| fresh | 0.1 | 0.1 / 0.1 / 0.1 |
| infra-drift-github | 8.8 | 9 / 12 / 11 |
| infra-gate | 45.1 | 45 / 47 / 41 |
| infra-guard | 15.9 | 14 / 16 / 14 |
| shadowing | 2.9 | 2.5 / 2.9 / 2.6 |
| vendor-sdk | 0.7 | 0.6 / 0.7 / 0.7 |
| work-check | 4.3 | 3.6 / 4.2 / 3.7 |

Each shell suite is slower than before because it now shares four CPUs with the Node lane; the run as a whole is much shorter. The shell lane finishes last.

### Local, per step and per suite

14-CPU Mac, `TMPDIR=/tmp scripts/ci-local --no-merge`, one run each, one after the other, output timestamped line by line. Seconds. Before is `499e62e`, after is `e655f51`.

| Step or suite | Before | After |
| --- | --- | --- |
| **Whole run** | **649** | **272** |
| 1 lint | 1.6 | 1.6 |
| 2 shell suites | 223 | 263 |
| agent-artifact | 31.8 | 35.9 |
| agent-flags | 8.9 | 10.5 |
| agent-identity | 3.6 | 4.7 |
| agent-publish | 27.4 | 32.3 |
| ci-local | 21.4 | 32.4 |
| clean-scratch | 0.6 | 0.8 |
| deploy-guard | 52.1 | 66.7 |
| deploy-preflight | 1.9 | 2.0 |
| deploy-rollback | 0.7 | 0.7 |
| fresh | 0.2 | 0.2 |
| infra-drift-github | 8.9 | 9.3 |
| infra-gate | 39.6 | 41.0 |
| infra-guard | 16.5 | 16.7 |
| shadowing | 4.0 | 4.0 |
| vendor-sdk | 1.0 | 1.0 |
| work-check | 4.7 | 4.7 |
| 3 bash 3.x | N/A | N/A |
| 4 shellcheck | 3.5 | 3.6 |
| 5 contract-diff | 0.7 | 0.7 |
| 6 deploy guard | 1.5 | 1.5 |
| 7 Node (own time) | 418 | 214 |
| of which `npm test` | 380 | 176 |
| of which `test:browser` | 33 | 33 |
| 8 workflow YAML | 0.2 | 0.2 |
| 9 infra guard | 0.1 | 0.1 |
| 10 OpenTofu | 0.8 | 1.0 |

## Acceptance criteria

1. **Tables:** above.
2. **Under 9 minutes:** the slowest of three runs of the final code took 8:01.
3. **Every suite runs and a failure fails the job:**
   - `scripts/ci-local.test.sh` now forces: Node lane finishing last, passing and failing; Node lane failing first; shell lane finishing last and failing (the suite is named); both failing; Node lane killed with SIGKILL; and an interrupt in both modes, which leaves no Node process and no temporary file. The stubs meet on a named pipe, so the order is fixed without sleeps, and the tests would hang if the lanes ran one after the other. The existing cases still fail each of the four `npm` calls, with a stub that prints nothing, and now require the gate to name the failed command. A second silent case fails `test:browser` with the Node lane finishing last.
   - Mutations: making `node_result` always return 0 fails 22 checks and removing the `kill` in `node_stop` fails 2 (both at `36bd7ab`); removing the line that names the npm command fails 5 (at `e655f51`).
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
| **ci-local** | 160 | **211** (51 new checks for the lanes and the naming) |
| clean-scratch / deploy-guard / deploy-preflight / deploy-rollback | 44 / 535 / 10 / 32 | same |
| fresh / infra-drift-github / infra-gate / infra-guard | 8 / 114 / 732 / 138 | same |
| shadowing / vendor-sdk / work-check | 50 / 60 / 168 | same |
| vitest `npm test` | 1351 | same |
| vitest `test:browser` | 45 | same |

5. **No new flakiness:** every run on this branch passed, including `e655f51` three times in a row. The runs of the head that holds this file are reported in a PR comment, since adding them here would change the head. Three runs cannot show that a rare flake is absent; see below.
6. **Local use:** `ci-local --no-merge` above passed. `ci-local.test.sh` (211 passed) covers both modes.

## How to verify

```bash
scripts/agent-gh run list --branch t-0039-ci-time --json databaseId,headSha,startedAt,updatedAt,conclusion
bash scripts/ci-local.test.sh
npx vitest run --project smoke
TMPDIR=/tmp scripts/ci-local --no-merge
```

## Limitations and follow-ups

- **Margin is under a minute on a slow runner.** The same code took 6:47 on one runner and 8:01 on another.
- **If the job hits its limit, the log shows no Node output**, because it is printed only when the shell lane reaches step 7.
- **Contention can expose time bounds.** The timed smoke tests run alone within their file, but the shell lane and the other vitest projects still run beside them. Bounds elsewhere (for example `share-metadata.test.ts`, under 200 ms) now run on a busier machine. If one flakes, that is the likely cause.
- **Interrupt:** a local Ctrl-C now sends the Node lane TERM rather than INT.
- **GitHub reruns are refused** for the agents' App ("Resource not accessible by integration"). The extra runs of `d7c8cdd` came from closing and reopening the PR.
- Follow-ups if more room is needed: run the shell suites two at a time; cut process creation in `scripts/deploy-guard` (T-0030's proposal); cache the Chromium download (about 30 s, needs another action).

## Proposals

none
