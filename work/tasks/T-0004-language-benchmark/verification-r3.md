---
task: T-0004
reviewer: reviewer
verdict: fail
---

## Criteria

1. **Round 2 blockers — partially resolved.** `git pull --ff-only` was up to date at `4c6df1c`; `git status -sb` was clean, `gh pr view 7` matched the head, and `git diff --check origin/main...HEAD` and `git diff --check 965d00c..HEAD` were clean. The truncated 429, previously undefined scoring example and MCP wrong-version case are fixed. Fixed-slot retry replaces the old extension logic. Ordinary suite reads during scoring were denied, but the scoring-phase audit misses MCP output. Missing metrics remain undefined and the scorer can recommend from mixed model/toolchain results.
2. **Fixtures and correctness discrimination — pass on the requested cases.** `/bin/bash experiments/T-0004/tests/{matrix,parse-events,score}.test.sh` run individually returned **7/7, 9/9, 14/14**. The private validator returned correct **73/73**, broken **45/73**, stub **3/73**, badversion **71/73**, and echoversion **72/73**. Independent HTTP/MCP mutants are below. `bash experiments/T-0004/score.sh` on the actual results returned `INCOMPLETE` with all nine slots pending, exit 3; the pilot was not counted.
3. **No new published per-check content — pass for the reviewed tree.** `git ls-files experiments/T-0004/results` listed 36 files, none a suite/server log or private run file; `git grep -n -E 'suite_failed|not ok [0-9]+|^ok [0-9]+ -' -- experiments/T-0004/results` found nothing. `git ls-files experiments/T-0004/private` was empty and `git check-ignore experiments/T-0004/private/runs/probe/suite.log` matched. Reviewed current tracked content only, as directed; historical exposure is accepted.

## Adversarial checks

- **Truncated 429, end to end:** With a stand-in OpenCode returning zero and emitting the original two completed steps, decoy tool tokens, valid 429 error, then `{partial`, scratch `bash matrix.sh` exited **75**, wrote `STOP`, and appended only `b1.go`. The row had `rate_limited:true`, one malformed line, one event signal, `build_ok:false`, and two steps with `{input:6,output:15,reasoning:3,cache_read:7,cache_write:12,total:43}`.
- **Scoring from JSONL alone:** The original nine-row case now returns `RECOMMEND typescript`, margin **0.255455** (TS 0.945455, Go 0.690000) under the revised variance rule, as pre-registered. Changing only TS `dist_kib` to `null` returns **exit 5** and no decision (`null (null) and number (100) cannot be divided`). This is not just malformed input: a scratch `--measure-only` run logged `valid:true, started:true, suite_passed:73, suite_total:73, dist_kib:null` when its build left no `dist/`. Changing the original fixture instead to have one shared configuration fingerprint, two recorded models and one differing Node version still returned the same recommendation and margin.
- **73-check suite:** Invoked the unchanged private suite with `IMPL_DIR`, `DATA_DIR`, `PORT`, `STATE_DIR`, and `control.sh` against the clean reference and scratch mutants, all including MCP stdio. Clean **73/73**; per-process data directory **65/73** (restart and cross-adapter failures); 120 ms async gap between version check and commit **69/73** (racing writes and writer history); MCP `initialize` always returning `2024-11-05` **71/73** (checks 58 and 72). Both round 2 mutants still score below full; the race mutant remains above the approved aggregate gate.
- **Scored execution:** In the scratch harness, `cat <scratch private suite> >/dev/null` from `build.sh`, `test.sh`, and `start.sh` logged `Permission denied`; this includes HTTP restarts during the suite. The normal fixture scored valid and 73/73, and the directory returned to mode 755. A harmless synthetic canary on build stderr gave `valid:false` and `canary_in_scoring_output`. The same marker emitted *only on MCP stderr* gave `valid:true`, `invalid_reasons:[]`, **73/73**. The missing audit is confirmed by `private/suite.sh:13,53` (MCP stderr redirected to the suite's temporary workspace and removed) and `run.sh:189–191` (not scanned).

## Alignment

The fixed design and script improve repeatability (AP-017), and independent stop evidence supports AP-023. Mixing model or toolchain conditions would undermine the founder's language comparison (AP-012); a missing metric must not turn the pre-registered decision into an ad hoc choice. This review accepts detection rather than prevention for host-authority execution and does not revisit the historical GitHub exposure. No inference, pilot rerun, cloud resources or charges.

## Blocking issues

1. **Finish the scoring-phase audit.** MCP stderr is scoring output but is thrown away before the canary audit, demonstrably allowing a flagged condition to count as valid. Audit MCP stdout/stderr within the private scoring path before cleanup; don't publish the raw logs.
2. **Define missing-metric handling.** `run.sh:151–159` can emit `null` for bundle size without invalidating the run; `score.sh:21,52–66` preserves null and then divides by it. Pre-register the outcome for such a row and cover it with a fixture rather than discovering it after the matrix.
3. **Reject mixed experimental controls.** `matrix.sh:10–27` can resume with a new `--model`, while `run.sh:103–110,206,221` records model/toolchains separately from the configuration hash and `score.sh:32–36` checks only that hash. The reproduced mixed-model/toolchain fixture still recommends a language. Enforce one recorded model and toolchain set across counted slots or explicitly report an incomparable matrix.

## Suggestions

- Keep raw invalid-run build/test logs and source private before publishing artifacts: the scratch canary was correctly flagged but still present in the build log staged under `results/runs/` (`run.sh:145–157,189–193`). No such leak was found in the tracked tree reviewed here.
