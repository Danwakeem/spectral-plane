---
task: T-0150
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 7c9bdc970b8d3374ba1f3fd05a68e9299c86af0c
verdict: pass-with-notes
---

# T-0150 verification

Two rounds. Risk `standard`.

- **Round 1** was on 26d1c115. Verdict: fail, with one blocking finding (B1). C1's keep list contradicted itself, and "one failure case per helper" was not real cover for checks whose condition is written for that one check.
- **Round 2** is on 1bd5bff. It is revision 2 of R-0023, plus 4ff0b14, "Founder decisions, 2026-12-16".
- **Final record, 7c9bdc9.** This is 1bd5bff, plus the review record, plus the executive's commit, plus a merge of origin/main 8be0527 (which brings in T-0151).
  - `git diff origin/main HEAD --stat` lists only `AGENTS.md`, `docs/research/R-0023-test-cost.md` and the three T-0150 task files. R-0023 is unchanged since 1bd5bff. Since 1bd5bff, `contract.md` changed only its `status:` line, to done.
  - `git diff origin/main HEAD -- AGENTS.md` changes exactly four lines:
    - the "To add a capability" line
    - the React row of the test table
    - the `scripts/smoke` row
    - the "Test the product end to end" rule
    Each new line matches R-0023 §5's "Proposed" column word for word. I checked the three full replacements with `grep -F`; the "To add a capability" entry is quoted shortened in §5, and its new clause is identical. Nothing else in AGENTS.md changed.
  - The new wording does not contradict main. T-0151 made the smoke failing cases rows of a table, run in shared runs with `SMOKE_CARRY_ON`. The rule ("a failing case only if …") still reads correctly for a row.
  - The two lines `result.md` gained under "After review (executive)" are accurate. They say the founder chose option (b), which was built as T-0151 (#199), and approved the revised §5 wording. Round 2's suggestion 1 (decision 6) is resolved by that approval, which the coordinator reports was given in chat on 2026-12-16.

I changed no tracked file; the only change in the worktree is this file. Scratch files are under `/tmp/spectral-plane/T-0150-review/`. Logs were read with ANSI stripped (`sed 's/\x1b\[[0-9;]*m//g'`). I ran no test suite.

## Criteria

1. **R-0023 covers the six points, and every time and count can be traced: pass.**
   - These match ci193 and ci194 exactly:
     - Job 12:28: 16:15:53.9 to 16:28:21.5.
     - `npm test` 6:57: 16:16:42.7 to 16:23:40.0.
     - Browser step 4:41: to 16:28:21.3.
     - Smaller steps: 0:09, 0:08, 0:17, 0:11, 0:03.
     - Smoke file `415459ms` against "Duration 416.15s". This proves the smoke project is the whole `npm test` step.
     - Smoke per-test times: 197 timed, summed 1857 s, median 9.6 s, 30 over 17 s.
     - Project sums: 49/1335/110 s, 15/437/112 s, 35/409/767 s; on ci194, 179, 183 and 637 s.
     - Slow-runner ratio 1.53; detail share 130/767 = 17%.
     - Fragile-test counts: `setDefaultTimeout(8_000)` 28, `timeout: 8_000` 37; "expected 207 to be less than 200"; "Timeout 8000ms".
   - **The new C1 estimate is honest.**
     - I summed the kept titles' times from ci193 myself: 54 cases timed, 477.6 s. The doc says 476 s over 53, and two cases have no time in the log.
     - Add the workers and view projects (222 s) and the step has about 700 s of work. Today it does about 2080 s of work in 416 s. At that rate it takes 140 to 175 s, plus start-up: about 2.5 to 3 min.
     - Total for option (a): 12:28 − 6:57 + about 2:45 − about 0:55 ≈ 7:20. This matches "7 to 7.5". Option (b), at about 2 min for `npm test`, gives 6.5 to 7.
     - The per-case times were taken under today's load, so the estimate errs on the slow side.
   - **Round 1's corrections are in.** C3's wall time is now about 12 s, with 32 s as an upper bound. C5 now gives the times of tests that failed as unknown. Both `deploy-guard` counts are quoted from ci194 lines 1393–1394.

2. **Every test file has a class: pass.** `git ls-files '*.test.*'` lists 130 files.
   - The 99 workers, view, smoke and browser files appear by name.
   - The 15 `scripts/*.test.sh` appear as a named group, with `deploy-rollback.test.sh` now classed critical.
   - `experiments/T-0004/` is now named as not run in CI.
   - I spot-checked 8 classifications in round 1 and they are reasonable: `app-react` (workers), `api`, `limits`, `share-example`, `screenshots` (browser), `preview-slot`, `log-guard` (browser), `old-address`.

3. **The cut list gives the time saved and the remaining cover, and leaves no boundary uncovered: pass. B1 is closed.**
   - **The kept list is real.** C1 now lists 56 cases by title: 6 + 10 + 17 + 6 + 9 + 8. All 55 distinct titles exist in `workers/api/smoke-test/smoke.test.mjs`; "a cookie" is in both the API and viewer tables, which makes 56.
   - **Every boundary case I named in round 1 is kept:**
     - "a token endpoint that issues"
     - "a route that carries people, and so a picture, to a key"
     - "a restricted page given a public link"
     - "a key that may ask for a public page"
     - "a restricted page whose address leaves no return cookie"
     - "a state answer that allows credentials" (the `/s/` branch of `forbidden_headers`)
     - "an image of another type"
     - every app-route case on keys or take-down: `/_api/keys`, `keys/revoke`, `agents/revoke`, "an app key made without a session", the take-down from another site, the three "takes a key" cases, and "a keyed lookup from a web page answered"
     - one sign-in case per provider
   - **Two new failing cases are listed.** One is for the SDK-only branch of `forbidden_headers`. The other is for "take-down: view the link: 404 as an unknown link" (`scripts/smoke` 967–971). Neither check has a failing case today.
   - **No bespoke boundary case is missing.** I read `scripts/smoke` for checks on the three boundaries whose condition is written for that one check (not `want`, not `header_is`, not an exact `check '. == …'`). Each one has a kept case, or a kept case that runs the same condition:
     - The weaker state cookie: it shares the "one cookie is not the `__Host-` state cookie" condition with the kept "a sign-in that sets a session".
     - The `/_api/account`, thread-read and folder "one fixed error" checks are exact `. == {…}` filters.
     - show_page (line 809) is an exact filter.
   - **C2 keeps the tablet width.** It is now 3 combinations (390 dark Arcade, 820 light Normal, 1180 light Normal), as the founder decided. This keeps 820, the founder's iPad in portrait and the only tested width in the 768–1023 layout.
   - **The other changes are in.** C4 moves `app-design`'s check that the server-rendered pages do not scroll sideways at 390 into `no-sideways-scroll-react`. C5 keeps the strip's sideways test.

4. **`scripts/work-check lint` passes: pass.** Run in round 1, "140 task(s) ok". Round 2 changed only the R-0023 and `result.md` lines.

## Option (b): a mode that records each failure and goes on

**Production behaviour cannot change.** The mode is refused unless `SMOKE_LOCAL_URL` is set, and `scripts/smoke` lines 53–55 already require that URL to be `http://127.0.0.1:<port>`. A deploy's run therefore cannot enter the mode, and with the variable unset `die` exits at once, as today.

**What a failing case proves could get weaker.** The build task must guard against two things, and its contract must say so:
- **A failure lost inside a command substitution.** `die` is called inside `$(…)` in several places, and the caller then checks the exit code:
  - `api=$(deployed spectral-api) || { echo "$api"; exit 1; }` (line 68)
  - `link_path` at lines 479, 480 and 716
  In the mode, `die` would return 0 there. Its "FAIL" line would end up in the variable, not in the output, and the run would go on with that value. The mode has to apply only in the main shell (`BASH_SUBSHELL` = 0), or those places must keep exiting.
- **A message produced by the wrong cause.** In a grouped run, a case's expected message can be printed by a cascade from another case's broken answer. One example: a broken publish gives "take-down: view the link: status 200". Then the assertion "every expected message is in the output" passes for the wrong reason. Each grouped run must assert that the set of FAIL lines is exactly the expected set, with no extra lines. That proves no failure came from a cascade.

## Rule for new tests (§5)

- **It no longer contradicts itself.** Critical behaviour gets the tests it needs. A core feature gets one browser test of its main path. Appearance, wording, extra widths and edge cases get none. A smoke check gets a failing case only if it guards a boundary or its condition is not an exact helper comparison.
- **The quoted AGENTS.md lines are exact.** I grepped each one as a fixed string against `AGENTS.md` and each matched once:
  - the "Test the product end to end (AP-017, FDN-034)…" line
  - the two table rows
  - "To add a capability: …", quoted shortened with ellipses, which is accurate
- **The budget can be applied,** since the reviewer reads the added time from the CI log.

## Adversarial checks

Not applicable (`risk: standard`). The checks above go beyond the author's own counts: the log arithmetic was redone, the kept titles were matched against the test file, and `scripts/smoke` was read for bespoke conditions.

## Alignment

- **AP-017:** the audit relies on deterministic measurement from the logs and proposes scripted cuts.
- **AGENTS.md, "What matters now":** every cut keeps the three boundaries covered, and the founder's iPad width is kept.
- **Proposals:** every recommendation is marked as a proposal. Revision 2 marks the founder's answer to decision 2 as given on revision 1's wording, and asks the question again.

## Blocking issues

None.

## Suggestions

1. **Decision 6 was answered on revision 1's rule.** The founder said "all as proposed", and decision 6 says the executive adds the §5 rule "as written". Revision 2 changed that rule: four points instead of three, and a different smoke rule. Decision 2 is flagged the same way; decision 6 should be too, so that the executive does not put into AGENTS.md a wording the founder has not seen.
2. **Carry the two option (b) guards into the build contract,** if the founder takes (b): `die` inside `$(…)`, and an exact set of FAIL lines per grouped run.
3. **Two dropped cases fail open only behind a second layer.** In both, the exact header checks stay proven.
   - "an SVG icon that runs a script" (line 1761, a `grep` on the app's origin)
   - "a picture that is not the unknown route's answer" / "a frame address that is not the unknown route's answer" (`cmp`, lines 1778 and 1789)
   These are fine to drop under "What matters now". They could be kept for about 15 s each if B1 is built as option (a).
4. **The target is tight.** With (a), the estimate of 7 to 7.5 minutes is above the decided target of under 7. The doc says so; the executive should settle it before B1 starts.
5. **Follow-up for the `scripts/smoke` row in AGENTS.md.** Since T-0151, a failing case is a row in the fault table of `smoke.test.mjs`. The row in AGENTS.md could say "a row in its fault table" in place of "a failing case", so that a worker finds where the row goes.
