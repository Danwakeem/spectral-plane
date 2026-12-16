---
id: T-0151
title: Smoke tests: run every failing case without paying the whole script each time
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-017]
risk: standard
---

## Objective
`workers/api/smoke-test/smoke.test.mjs` runs `scripts/smoke` from its start once per case (about 200 cases), which is most of `npm test`'s 7 minutes in CI. The founder chose option (b) of R-0023 (`docs/research/R-0023-test-cost.md`, section 3, "C1 option (b)"; read it in `/home/user/spectral-plane/.worktrees/T-0150/` until it merges): keep every case, but let one run of the script prove several failing cases. Target: the `smoke` project takes about 2 minutes on a CI runner, and CI as a whole lands under 7 minutes.

## Scope
- **A test-only "record and carry on" mode in `scripts/smoke`.** When on, a failed check prints its usual `FAIL` line and the script goes on to the next check instead of exiting; at the end it exits non-zero if any check failed. The mode must be impossible in production: it is refused unless `SMOKE_LOCAL_URL` is set (the script already requires that to be `http://127.0.0.1:<port>`), and `deploy.yml` never sets it. Without the mode the script behaves exactly as today, byte for byte in its output for a passing and a failing run.
- **Guard 1 (from review): no failure lost inside `$(…)`.** `die` is called inside command substitutions whose callers check the exit code (`api=$(deployed …) || …`, `link_path`, and any others you find). There the mode must not apply (for example only when `BASH_SUBSHELL` is 0), or those places must keep exiting, so a FAIL line never ends up in a variable instead of the output.
- **Guard 2 (from review): the exact set.** Each grouped run asserts that the set of FAIL lines is exactly the expected set for the faults it injected, not merely that an expected message appears. A fault whose failure makes later checks fail for the same cause must be grouped so that this stays exact, or kept as its own run.
- **Regroup `smoke.test.mjs`** so that cases whose faults are independent share a run. Every existing case title keeps an assertion that would fail if its check were removed from `scripts/smoke`; none is dropped, skipped or weakened. Cases that test waiting, stale budgets, secrets not leaking, or the script stopping early stay as their own runs where grouping would change what they prove. Keep the passing case.
- Add the two failing cases R-0023 found missing: the take-down "view the link: 404 as an unknown link" check, and the SDK-only branch of `forbidden_headers`.
- `workers/api/README.md` or the smoke test's header comment says how to add a case now. Do not edit `AGENTS.md`.
- Out of scope: cutting browser tests; changing what any smoke check checks.

## Acceptance criteria
1. With the mode off, `scripts/smoke` is unchanged in behaviour; the mode is refused without `SMOKE_LOCAL_URL` (one test of the refusal).
2. For each of at least five checks chosen across the script (include one called inside `$(…)`), temporarily removing or neutering the check makes its case fail (do not commit the breaks; list them in `result.md`).
3. `npx vitest run --project smoke` passes; `result.md` gives the run's wall time before and after on this machine and the number of script runs before and after.
4. Every case title that existed before is still present or mapped one-to-one in `result.md` to the assertion that replaces it.
5. `shellcheck scripts/*`, `bash scripts/smoke.test.sh` if one exists, `npm run check`, `scripts/work-check lint` pass.

## Budget / stopping condition
About 80 tool steps. If guard 2 cannot be met for a group, keep those cases as single runs and say so; stop and report if the mode cannot be kept out of the production path.
Review rounds: 2
