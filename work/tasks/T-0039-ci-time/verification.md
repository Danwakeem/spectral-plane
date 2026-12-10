---
task: T-0039
reviewer: independent reviewer
verdict: pass-with-notes
---

## Criteria

Round 2, `b6ce911` against `origin/main` (`499e62e`). `git diff --check origin/main...b6ce911` was clean; the only uncommitted path was this review. Both round-1 blockers are closed.

1. **Timing evidence — pass.** `result.md:19,45–87,91–125` now covers the baseline and after CI steps, the 16 shell suites, and before/after local steps and suites. The baseline's 16 workflow durations recompute to 527 s min, 746 s median, 848 s max (`scripts/agent-gh run view <id> --json startedAt,updatedAt`). `git diff --name-only e655f51..b6ce911` shows only `result.md`, so the three `e655f51` measurements are from identical executable code. Spot checks against `scripts/agent-gh run view <id> --log`: step 2 was 390.0/454.0/383.1 s, contract-diff 0.59/0.72/0.61 s, OpenTofu 2.57/4.12/2.54 s; run `48453597101` reported smoke at 295.906 s and Node at 400 s. The timestamped task scratch logs `local-before.log` and `local-after.log` give 649.44/271.54 s wall time, 223.16/262.94 s for step 2, and 52.14/66.74 s for `deploy-guard.test.sh`, matching the table at its precision.
2. **Under nine minutes — pass.** `scripts/agent-gh pr checks 62 --repo Danwakeem/spectral-plane` reported green. `scripts/agent-gh run view <id> --repo Danwakeem/spectral-plane --json headSha,conclusion,startedAt,updatedAt,jobs` gave the following exact-head durations:

   | `b6ce911` run | Required job | Workflow elapsed |
   | --- | ---: | ---: |
   | [48456784736](https://github.com/Danwakeem/spectral-plane/actions/runs/48456784736) | 6:46 | 6:48 |
   | [48456791628](https://github.com/Danwakeem/spectral-plane/actions/runs/48456791628) | 8:06 | 8:10 |
   | [48457922865](https://github.com/Danwakeem/spectral-plane/actions/runs/48457922865) | 8:08 | 8:12 |

3. **Suite execution and named failures — pass.** `scripts/ci-local:289–305` runs the same four npm commands in the same short-circuit order, captures each exit status before printing, and returns it. `run_tests` still globs and names failing shell suites. The test suite checks every silent npm failure and a silent browser failure in the last lane (`scripts/ci-local.test.sh:445–450,480–498`). Independently reproduced in both local modes with distinct nonzero statuses and a silent browser process held until the gate reached step 7 (below).
4. **Per-suite counts — pass.** Parsed suite/file names and counts from `scripts/agent-gh run view <id> --log` for the contract-only baseline `48439520075` and all six round-2 runs. All had the same 16 shell suites and 22 Vitest files; counts matched per file and suite except the expected `ci-local.test.sh` change (160 → 211). Smoke remained 554, `npm test` 1,351, and browser 45. Normalizing `it.concurrent` to `it` made the smoke file byte-identical to `origin/main`. The 30 s Vitest watchdog is not one of the script's stale budgets or explicit elapsed-time assertions; those remain unchanged. The retry-gap case is once again serial within the smoke file (`smoke.test.mjs:938–946`).
5. **Three consecutive greens — pass.** `scripts/agent-gh run list --repo Danwakeem/spectral-plane --branch t-0039-ci-time --limit 20 --json databaseId,workflowName,headSha,event,startedAt,updatedAt,conclusion` returned the three exact-head runs above as successive `success` runs. `e655f51` also had three successive successes (`48453589358`, `48453597101`, `48455658070`; workflow elapsed 6:56, 8:01, 6:47).
6. **Local modes — pass.** In a `git archive b6ce911` scratch checkout, `bash scripts/ci-local.test.sh` with default SIGINT disposition returned `211 checks passed, 0 failed` on macOS Bash 5.3.20. My fixture exercised both default merge and `--no-merge` modes. The timestamped full local `--no-merge` logs in criterion 1 ended in `ci-local: PASS`; I did not rerun the entire product gate locally.

## Adversarial checks

- **Silent npm at every position, last-finishing browser, and silent shell.** In `$TMPDIR/spectral-plane/T-0039/round2-independent/fixture`, I ran `bash scripts/ci-local --base HEAD^` with and without `--no-merge`. An npm stub logged argv to a side file only, returning 43/44/45/46 for failures at install/check/unit/browser. Both modes exited 1 and printed the corresponding exact invocation and exit status; side logs confirmed 1/2/3/4 npm calls respectively (no execution past a failed command). For browser, the driver released its FIFO only after seeing `== 7 node`, ensuring step 6 had finished. A silent shell stub exiting 42 after the browser call signaled its FIFO also yielded exit 1 and `ci-local: suite failed: scripts/z-silent.test.sh`. Both all-pass controls exited 0, and the temp directory was empty after each invocation.
- **Retry-gap mutation.** In the round-2 scratch checkout, `vitest run --project smoke -t 'pauses between attempts'` passed the unmodified case. Replacing the retry sleep at `scripts/smoke:562` with `sleep 0.05` in scratch gave exit 1 and `expected 375 to be greater than or equal to 800`. No production service was used.
- **Isolation regression check.** The round-2 smoke test diff only restores the retry-gap case to `it`. Round-1 inspection still applies: `smoke.test.mjs:45–103` uses per-child env and ephemeral loopback proxy ports; `scripts/smoke:59–60,258–266,605–611` uses per-run scratch and scopes artifact operations to separately minted IDs and a nonce. The default Miniflare pair does share local D1/R2 and a deterministic flag cache, but cases that inspect global DB state or change flag behaviour use separate instances (e.g. `smoke.test.mjs:1001–1019,1336–1360`). No new shared state was introduced in round 2.

## Alignment

The same required runner, timeout and check set remain (`git diff origin/main...b6ce911 -- .github/workflows` is empty). The npm clean install is unchanged and the workflow still disables the setup-node package-manager cache. Faster execution without fewer checks supports AP-017 and AP-023; round 2 also makes silent failures actionable.

## Blocking issues

None.

## Suggestions

- Label `result.md:51` as including startup: its after values (2.5/2.6/2.6 s) match the first GitHub `Checks` log line through the start of step 2, not the lint header through `-- PASS: 1 lint` (1.50/1.73/1.47 s). This does not affect the whole-job timing or the speedup.
- Node output is still buffered until step 7 (`scripts/ci-local:307–335`), so a future workflow timeout could hide it. None of the reviewed runs timed out.
