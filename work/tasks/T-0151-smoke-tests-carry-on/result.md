# T-0151 result

## What was built

**`scripts/smoke`: a test-only "carry on" mode, `SMOKE_CARRY_ON=1`.**

- `die` still prints `smoke: FAIL: …`. With the mode on it counts the failure and returns, so the script goes on to the next check. At the end it prints `smoke: carry-on: N checks failed` and exits 1 (never `smoke: PASS`).
- Kept out of production: the script refuses the variable unless `SMOKE_LOCAL_URL` is set (`smoke: FAIL: SMOKE_CARRY_ON is for tests, and needs SMOKE_LOCAL_URL`, exit 1, no request made). The mode is only switched on (`carry_on=yes`) after the loopback check of `SMOKE_LOCAL_URL` and `SMOKE_LOCAL_VIEW_URL`, so a bad URL still ends the script. `deploy.yml` is untouched and never sets the variable. With the variable unset, `die` is `echo` + `exit 1` exactly as before: same output, same exit.
- **Guard 1 (no failure lost inside `$(…)`).** `die` carries on only when `BASH_SUBSHELL` is 0. In `$(…)` (`deployed`, `link_path`, and any other) and in process substitutions it exits the subshell as before, so the callers' `|| { echo "$x"; exit 1; }` still put the FAIL line in the output and end the script. I checked every `$(…)` that calls a function that can `die`: only `deployed` and `link_path` do, and both callers are of that form.
- Where carrying on would be wrong, a failure still ends the script: the five readiness gates (`gate_start` … `gate_done`) set `in_gate`, so a gate that never opens fails at once instead of waiting out its stale budget in a loop.
- Two lines made safe for the mode, with no change when it is off: `state=${BASH_REMATCH[1]-}` (the script is `set -u`, and a failed sign-in address match leaves it empty), and the cookie comparison after it is skipped when `state` is empty (the address failure was already reported; without this every address fault would also print a cookie FAIL line). With the mode off a failed match has already exited, so `state` is never empty there.

**`workers/api/smoke-test/smoke.test.mjs`: faults are rows, runs are groups.**

- Every failing case is a row of a table: `[title, what to break, the FAIL line it must give, options?]`. The tables keep their old shape; `faults(shape, rows)` collects them into `FAULTS`. The last `describe` groups them (`groupFaults`) and registers one `it.concurrent` per group.
- A group is a set of rows whose changes are applied together by one pair of proxies (`together`), and one run of the script in the mode. Two rows share a run only if no FAIL line is named by both, and they are not listed together in `SAME_ANSWER` (rows that change the same answer, so that one change hides the other's check). Rows with different Workers or settings (`env`, `shrink`) never share.
- **Guard 2 (the exact set).** `pairOff` pairs the run's `smoke: FAIL:` lines with the expected lines of its rows, each line to one, as a perfect matching. A line nobody expected (`UNEXPECTED`), or an expected line nobody printed (`NOT CAUGHT (title)`), fails the test with the title. A fault that makes a later check fail too lists those lines as an array (`expected` may be a string, a RegExp, or an array; about fifty rows do). A fault that touches every answer, or fails in a gate, or cascades over more than five lines, is `{ alone: true }`: it runs by itself with the mode off, and the script must stop at its first FAIL line. The test also checks the exit code, that there is no `PASS`, the count line, and that no link, image address or key is in the output.
- Added: the two cases R-0023 found missing (rows "a taken-down page that is still shown by its link" for `take-down: view the link`, and "an SDK-only header on a page's answer" for the last branch of `forbidden_headers`), and four tests of the mode itself: refused without `SMOKE_LOCAL_URL` (and no request made); a failure inside `$(…)` (a link on another viewer, which `link_path` refuses) ends the script with its FAIL line as the last line and no count; a gate that never opens ends the script with exactly one FAIL line; a passing run with the mode on says nothing of the mode and exits 0.
- How to add a case: the comment above `FAULTS` in the test file, and a paragraph "How the smoke is tested (T-0151)" in `workers/api/README.md`.

## Numbers (this machine, shared with other agents, so the times are rough)

| | before (main + contract) | after |
| --- | --- | --- |
| `npx vitest run --project smoke`, wall | 6 min 58 s (vitest: 417 s) | 1 min 41 s (101 s); another full run 1 min 48 s |
| tests | 204 | 53 |
| script runs | about 205 (one test ran it twice) | 53: 12 grouped runs in the mode (125 faults in the biggest), 18 faults that run alone, 23 other tests |
| summed test time | 1871 s | 253 s |

The 30 fault runs alone take about 25 s of wall time (`-t "every check can fail"`); the rest of the 101 s is the 23 other tests (passing runs, waiting, deployed, photo) and Worker start-up. No per-test limit was raised: a grouped run takes the 7 to 10 s of one full run here, well inside the project's 90 s.

## Criterion 4: every case title

All 179 table rows (178 distinct titles) of the old file are still rows with the same title and the same expected FAIL line (checked by comparing the titles of the old and new file: none missing). Where the old file had a failing test outside the tables, it is now a row:

| old test | now |
| --- | --- |
| "fails instead, when asked to expect it … and nothing made the photo small" | row "no photo made small, when it is expected (a run after shrinking is turned on)" |
| "fails on that 5xx when asked to expect the shrinking" | row "a 5xx to the photo's add, when the shrinking is expected" |
| "fails when a small JPEG comes back with its GPS values, whether or not Images answered" (a loop of two runs) | two rows, "… after a photo made small" and "… when nothing made the photo small" |
| "fails when an IP-number address is not refused" | row "an IP-number address that is not refused" |
| "fails when the refusal is not the refusal of an address" | row "a refusal that is not the refusal of an address" |
| "fails when the picture is served as another type" | row "a picture served as another type" |
| "fails on a publish error" and every other `fails on …` / `fails with OAuth and …` row of the tables | the row of the same title (the vitest name is now the group's, and a failure names the row) |

Unchanged tests: the passing run, "waits out two answers…", "fails when the API never serves the deployed version", "fails when the viewer never serves the new headers", the two "deployed" tests, the two "not set up" tests, the photo and by-address passing tests, the chat, comments and profiles passing tests, the SDK-version test. Stale budgets and waits are still their own runs, as are the "deployed" runs (stand-in curl).

## Criterion 2: breaks tried (not committed)

Each of these edits to `scripts/smoke` makes a test fail, and fails nothing else:

1. `want "take-down: view the link" 404` removed: row "a taken-down page that is still shown by its link" (the new case).
2. `|| sdk_only_header "$2"` replaced by `|| false` in `forbidden_headers`: row "an SDK-only header on a page's answer" (the new case).
3. The `die` in `link_path` (called inside `$(…)`) removed: test "ends the script at a failure inside $(...), and shows its FAIL line".
4. The `die "app sign-in: the address GitHub is sent to is not ours"` removed: the five GitHub sign-in rows (one in each of five runs).
5. `header_is` made unable to fail: seven tests, among them "no CSP", "a weaker CSP", the header rows of the big group and the image rows.

After each break the script was restored from a copy and compared byte for byte.

## Other checks

`shellcheck scripts/*` clean; `npm run check` clean; `scripts/work-check lint` ok (141 tasks). There is no `scripts/smoke.test.sh`. `npx vitest run --project smoke`: 53 passed.

## Not done, and things to know

- The mode-off run of the whole script is proved by the 18 `alone` rows (each stops at its first FAIL line and prints exactly one) and the passing run. I did not diff the output of the old and new script on a passing run byte for byte; the only code on the mode-off path is the `carry_on` test inside `die`, the `state` default and the `-z "$state"` guard.
- The unchanged old table messages are kept as written (a prefix of the FAIL line). A row with a message that is a prefix of another row's line in the same run could pair wrongly; the matching is exact in count, so such a mix-up would show as an `UNEXPECTED` or `NOT CAUGHT`, not pass silently.
- `SAME_ANSWER` and the extra lines of those rows were found by running every fault alone once in the mode and reading its FAIL lines. A new row that clashes with another will fail the run and name the row; the README paragraph says what to add.
- Two rows still depend on a closure counter (`seen`), as before; each row runs in exactly one run, so this is as it was.
- T-0148's two smoke steps ("guest change refused", "guest removal refused") will need their rows added to the tables when it is merged; the first run will say if one needs extra lines or `alone`.
- Nothing pushed.

## After review round 1

- **Merged T-0148** (`4cd1162`, on `origin/main` 2153f4e). `scripts/smoke` merged without a conflict; its new checks ("guest change refused", "guest removal refused", "guest reads after the refusals", "change with the key", "guest reads the key's change", "agent reads the change") are plain `guest_*`, `one`, `check` and `state_*` calls, none inside `$(…)`, so they carry on like the rest. The test file conflicted in the state rows: T-0148 deleted two rows whose steps it removed ("a guest write that ignores an old number", "a guest who may create a slot"), changed one expected line, and added seven rows. I kept my structure, dropped the two deleted rows, and added its five state rows as FAULTS rows (its two key rows were already rows in the API table).
- **Grouping of the two guest-refused rows.** "a guest change that is not refused" turns every 403 on `/s/` into a 200, so it gives four lines (change and removal each: status and body) and "a refusal that does not say refused" gives two lines (the body of each); they share lines, so they run in different carry-on runs (runs 2 and 3 or later), each exact. Rows of T-0148 that read the guest's view ("visitors may change", "kept after all", "does not show the key's change") list their extra lines too, and "a state answer a page may not read" now lists its four step names (`guest reads`, `after the refusals`, `the key's change`, `after put-back`). None needed `alone` or `SAME_ANSWER`.
- **Neutered checks.** Replacing `guest_judged "state: guest change refused" 403` and `guest_judged "state: guest removal refused" 403` by `true` each fails the run of "a guest change that is not refused" (it is not caught: `state: guest change refused: status 200, want 403`, then `state: guest removal refused: status 200, want 403`). Script restored byte for byte after each.
- **Reviewer's notes.** The script's header comment now says carry-on does not honour the take-down step's "change nothing until confirmed as this run's own" rule and why that is harmless (loopback test Workers only). The row-adding command is the same in the test comment and the README (`npx vitest run --project smoke -t "every check can fail"`). The count above reads "179 rows, 178 distinct titles".
- **Results after the merge.** `npx vitest run --project smoke`: 53 passed in 1 min 45 s (105 s) on this shared machine; `shellcheck scripts/*`, `npm run check`, `scripts/work-check lint` (145 tasks): clean.
