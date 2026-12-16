---
task: T-0151
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 4ddcbec5a1b43fc771d731d862bb6855c06f587f
verdict: pass-with-notes
---

# T-0151 verification

Risk `standard`. I reviewed it in two rounds:
- **Round 1:** dd6fd82, on main 2673382. This was the full review.
- **Round 2:** 4ddcbec, the final head. It is one commit on main 1ccb80b, which includes T-0148 "view only by link" and its new state steps in `scripts/smoke`. The round is on branch `t-0151-final`.

I changed no tracked file other than this one, and I did not call production. Each check below that needed a temporary change was made and then undone:
- a copy of main's script as `scripts/smoke-old`;
- a comparison test `workers/api/smoke-test/zz-review.test.mjs`;
- a few lines of logging in `runGroup`;
- the edits that switch checks off ("neutered") in `scripts/smoke`.

After each one, `git status` was clean. My scratch files are under `$TMPDIR/spectral-plane/T-0151-review/`.

## 1. Production behaviour with the mode off: unchanged

- **What changed.** `git diff origin/main HEAD -- scripts/smoke` changes only these things:
  - the header comment, including the round-1 note about the take-down guard;
  - `carry_on`, `in_gate` and `failures`;
  - the branch in `die`;
  - the refusal without `SMOKE_LOCAL_URL`;
  - `carry_on=yes`, set only after the loopback check;
  - `in_gate=yes` in `gate_start`, and `gate_done` after each of the five gates;
  - in both sign-in steps, `state=${BASH_REMATCH[1]-}` and the `-z "$state"` guard;
  - the count at the end.

  With the variable unset, `die` still prints its line and runs `exit 1`.
- **Old and new script, back to back.** I ran main's script and this head's script through the same proxies against the local Workers. After masking the `N.NNN s` timings, the output was identical and the exit codes matched.

  | Round | Main compared with | Passing runs | Failing runs |
  | --- | --- | --- | --- |
  | 1 | 2673382 | 1 | 4: GitHub client id, Google address, GitHub state cookie, SDK-only header on the unknown-link answer |
  | 2 | 1ccb80b | 2 | 3: a guest change that is not refused (`state: guest change refused: status 200, want 403`), a refusal that does not say refused, GitHub client id |
- **The `state` lines.** They cannot let a failing production run pass:
  - when the address does not match, `die` exits before `state=` runs;
  - when it matches, the group is 64 hex characters, so the cookie comparison always runs.
- **A deploy run cannot use the mode.**
  - The `deploy.yml` smoke step sets only `E2E_PUBLISH_KEY` and `WRANGLER_OUTPUT_FILE_PATH`.
  - The workflow has no `env:` of its own, and no step writes `GITHUB_ENV`.
  - A `SMOKE_CARRY_ON` that leaked in without `SMOKE_LOCAL_URL` is refused. The deploy would then fail and roll back, which is safe.
  - The script assigns the mode's variables at its top, so the environment cannot preset them.

## 2. No failing case proves less

- **Guard 1: a failure inside `$(…)` is never lost.**
  - Every function that can `die` was checked against every `$(…)`, `<(…)`, `( … )` and pipeline.
  - Only `deployed` and `link_path` are called inside `$(…)`, at :86, :503, :504 and :771. Each caller has the form `|| { echo; exit 1; }`.
  - The one process substitution, `sdk_only_header`, cannot `die`.
  - The `while read` loops run in the main shell.
  - The `|` characters in `check` lines are inside jq strings.
  - Inside a subshell, `die` exits in both modes, as before.
- **Guard 2: each run gives exactly the expected FAIL lines.**
  - I added logging to `runGroup` and found 0 FAIL lines that the expectations of two different rows match. That held in both rounds, including round 2's 30 groups and 193 rows.
  - In every grouped run, the number of FAIL lines equals the number of expectations.
  - `pairOff` pairs lines and expectations one to one and counts both. A removed check therefore shows as `NOT CAUGHT` or `UNEXPECTED`.
- **Neutered checks.** Every one was caught, and the failure named its row.

  | Round | Check switched off | Group | What reported it |
  | --- | --- | --- | --- |
  | 1 | comments: stale version | 125 faults | its row |
  | 1 | state: guest creates (since removed by T-0148) | 125 faults | its row |
  | 1 | oauth: token endpoint | 125 faults | its row |
  | 1 | app icon .ico | 125 faults | its row |
  | 1 | note write without a session | 22 faults | its row |
  | 1 | picture over 500,000 bytes | 4 faults | its row |
  | 1 | HTTP lookup from a web page | runs alone | its row |
  | 1 | the GitHub sign-in address | 4 runs | all 5 of its rows |
  | 1 | the `die` in `deployed`, inside `$(…)` | — | the stand-in-curl "deployed" test |
  | 2 | `guest_judged … 403`, "state: guest change refused" | 127 faults | NOT CAUGHT, a guest change that is not refused |
  | 2 | `guest_judged … 403`, "state: guest removal refused" | 127 faults | NOT CAUGHT, a guest change that is not refused |
  | 2 | `check "state: guest reads after the refusals"` | 25 faults | NOT CAUGHT, "a guest change that is kept after all" and "a page that says visitors may change its data" |

## 3. Every old case title is covered (criterion 4)

I counted titles with a script.
- **Round 1, against 2673382.** All 179 table rows are present, with the same first expected line. The 6 tests outside the tables are now rows; one of them became two rows.
- **Round 2, against origin/main 1ccb80b.**
  - Main has 184 table rows, 182 distinct titles: "a cookie" and "an existing tool that an interface may call" each appear twice. All are present here, each as often as on main.
  - Main's 29 `it` titles: the 4 `%s` table templates became the group tests. The 6 single-case `fails …` tests map to rows, as listed in result.md.
  - T-0148's two removed steps account for the two dropped rows. Neither title exists on main.

## 4. Rows that run alone, waits, stale budgets, secrets, stopping early

- **Rows that run alone.** These 18 rows are faults on every answer or faults in a gate, so keeping them apart is conservative. They run with the mode off and must print exactly one FAIL line, which is stricter than the old `toContain`.
- **Tests that keep their old form.** These still have their own runs, unchanged: the waits, the stale-budget gates, the two "deployed" runs with the stand-in curl, and the not-set-up runs.
- **No secrets.** `NO_SECRETS` is checked on every grouped run's output, which is now larger.
- **The mode's own tests.** They assert what they claim:
  - the mode is refused without `SMOKE_LOCAL_URL`, and no curl call is made;
  - a failure inside `$(…)` ends the script;
  - a gate that is never opened ends the script;
  - a passing run in the mode says nothing of the mode.

## Round 2: the three round-1 suggestions

All three are applied:
- the header comment on the take-down guard;
- one command for adding a row;
- result.md's wording "179 rows, 178 titles".

## Commands

| Command | Round 1 (dd6fd82) | Round 2 (4ddcbec) |
| --- | --- | --- |
| `npx vitest run --project smoke` | 53 passed, 1 min 44.7 s wall | 53 passed, 1 min 40.3 s wall (vitest: 99.6 s) |
| `-t "every check can fail"`, with logging | 30 passed, 32 s | 30 passed, 30 s |
| `shellcheck scripts/*` | clean | clean |
| `npm run check` | exit 0 | exit 0 |
| `scripts/work-check lint` | 141 tasks ok | 145 tasks ok |

The machine was shared. No command timed out, so none was re-run. There is no `scripts/smoke.test.sh`.

## Notes (not blocking)

- **Take-down in the mode.** In carry-on mode, the take-down step goes on after a failed "this is our page" confirmation. The script's header now says so. It does no harm, because the mode runs only against the loopback test Workers. No test covers that guard, before or after this task.
- **Sign-in rows and `SAME_ANSWER`.** Several sign-in rows are kept apart through `SAME_ANSWER`, because the cookie check is skipped after a carried-on address failure. If a new address fault is added without being listed there, the run fails and names it, so it cannot hide a check.
