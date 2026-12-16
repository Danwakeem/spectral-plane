---
task: T-0150
author: architect
---

## Summary

Report: `docs/research/R-0023-test-cost.md`. Analysis only: no test removed or changed, no product code.

- **Where time goes (ci193, normal runner):** the job took 12:28. `npm test` 6:57, browser tests 4:41, everything else 0:50. `smoke.test.mjs` alone is the whole `npm test` step (file 415 s, step 416 s): about 200 runs of `scripts/smoke`, each from its start. Browser files sum to 767 s of work; 130 s of it is appearance (detail) tests. The workers project (49 files, 1335 tests) costs only 110 s of work.
- **Slow runner (ci194):** `npm test` took 10:40 and failed (54 smoke cases at their 30 s timeout, one 200 ms speed bound). With the browser step at the same ratio the job would have needed about 19 minutes, over its 15-minute limit.
- **Classes:** every test file is in §2, alone or in a named group, with a class (critical, core, detail, tooling) and what is lost without it.
- **Cut list (§3), all proposals (revision 2, after review round 1):** C1 smoke from 201 to an explicit list of 56 cases, plus 2 new failing cases for checks that have none (the take-down view of the link, and the SDK-only branch of `forbidden_headers`). It saves about 4 to 4.5 min. Option (b) is an opt-in keep-going mode for the tests only, with production behaviour unchanged: all cases in about 10 to 15 runs, `npm test` about 2 min. It now beats (a) and goes to the founder as a question. C2 sideways scroll in 3 combinations (decided); C3 comments anchor accuracy in one host shape; C4 detail browser files deleted or folded (`app-design`'s 390-wide check moved, not deleted); C5 pins 6 of 9; C6 delete the harness test `stack-port-taken`; C7 small trims. Estimated result: about 7 to 7.5 minutes per normal run with (a), about 6.5 to 7 with (b), about 11 to 11.5 on a slow runner. Every case that is the only proof of a boundary check is kept.
- **Fragile by construction (§4):** five kinds with counts and cures (concurrent smoke timeouts, 3 wall-clock bounds, 10 fixed "nothing happened" sleeps, 65 short 8 s waits, 59 pixel-position lines).
- **Rule for new tests (§5)**, with the exact AGENTS.md lines it amends and their replacements, and **seven founder decisions (§6)**. The founder's answers are recorded, with one open question on decision 2.

## Evidence

- Times: step timestamps (`##[group]Run` lines) and vitest per-file and per-test lines in `/tmp/spectral-plane/T-0150/ci193.log` and `ci194.log`, colour codes stripped with `sed 's/\x1b\[[0-9;]*m//g'`. The method and grep patterns are in the report's "How the numbers were taken".
- Test content: read file headers and test names of all 100 vitest files; sampled `smoke.test.mjs`, `comments.test.mjs`, `no-sideways-scroll-react.test.mjs`, `pins-react.test.mjs`, `sizing.test.mjs`, `stay-signed-in.test.mjs`, `api/test/pins.test.ts`, and `scripts/smoke`'s helpers.
- The full suite was not run (the contract forbids it on this shared machine).

## Limits

- Times after the cuts are estimates from file-time sums and today's wall-to-work ratio. The first build task should report the measured CI times.
- `old-address.test.mjs` may duplicate `view/test/origin.test.mjs`; not proven.
- T-0147 and T-0149 are not in this worktree; §4 lists kinds beyond the failures named in the contract, without checking those two fixes.
- Proposal for AGENTS.md (not edited here): the rule in §5 of the report.

## After review (executive)
- The founder chose option (b) for the smoke tests (2026-12-16): every case kept, proven in fewer runs of the script. Build task: T-0151.
- The founder approved the revised wording of the rule for new tests (section 5 of R-0023) on 2026-12-16, shown to them in full. `AGENTS.md` carries it in this change, in the four places section 5 names.
