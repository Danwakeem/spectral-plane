---
id: T-0030
title: Make the deploy-guard tests much faster without weakening them
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-011, AP-017]
---

## Objective
`scripts/deploy-guard.test.sh` takes a small fraction of its current time in CI, while every violation it catches today is still caught.

## Rationale
The delivery dashboard (T-0027) measured the latest successful CI run on `main` at 9 min 01 s, of which this one file took about 246 s (45%). Every change waits for it, twice per PR. The founder approved this task on 2026-12-08.

## Relevant decisions
- AP-011: optimize development feedback loops. AP-017: fast tests with meaningful behavioural confidence.
- `scripts/deploy-guard` is the check that keeps `deploy.yml`, the Wrangler configs and the served assets in their reviewed shape. `deploy.yml` runs it before every deploy, so it must stay at least as strict.
- FDN-008: Bash 5, POSIX utilities, `git` and `jq`.

## Scope
1. **Measure first:** where the time goes, per call of the guard and per fixture, on this Mac and from CI logs. Put the numbers in `result.md`.
2. Make it faster by whichever of these the measurements support: fewer processes inside the guard, cheaper fixtures, or running independent cases in parallel. Prefer the simplest change that gets most of the gain.
3. If another shell suite shares the same cause and the same fix is trivial there, apply it. Otherwise list it as a follow-up.

## Non-goals
No case removed or merged away to save time, no change in what the guard accepts or rejects, no sampling, no caching of results between runs, no change to CI triggers, and no rewrite in another language.

## Acceptance criteria
1. The suite's time in GitHub CI falls by at least 60%, comparing several runs before and after because run-to-run variation is large. If that isn't reachable without breaking a non-goal, stop and report what is.
2. Every existing case still runs, shown by comparing the list of case labels before and after. The count of checks doesn't fall.
3. **Equivalence:** if the guard itself changes, run the old and the new guard on every fixture and show the same verdict and message for each.
4. Planted defects in the guard that the old suite catches are caught by the new one. Choose at least 30, spread over its rules.
5. A failure in any case, including one in a parallel worker, makes the suite fail and prints the case's label and output. Runs are deterministic.
6. `scripts/ci-local` passes on macOS, and CI is green.

## Dependencies
None.

## Reviewer definition of done
Compare the case lists, replay the equivalence check and plant your own defects. Try to make a failing case go unnoticed: a crashed or killed worker, an empty case list, or output lost between processes. Blocking: any lost case, any changed verdict, or a way for the suite to pass without running everything.

## Budget / stopping condition
One PR, at most three review rounds (LES-007). Merge only after the executive relays a passing verdict.

## Changes
- 2026-12-08, executive, after the CI measurements and before the review: **criterion 1 is accepted at about 60%, not as a clear pass.** Seven CI runs of the new suite took 67.6, 83.1, 84.5, 90.6, 112.2, 113.5 and 115.1 s (median 90.6 s). That is 61% less than the recorded baseline median (235 s), 59.9% less than old-suite runs from the same afternoon (225.7 s), and 58% less when adjusted for runner speed. The first three runs alone missed the target, so the result depends on the sample. The objective, much shorter waiting without weaker tests, is met, and going further would mean changing `scripts/deploy-guard`, which is left for a separate task. Every other criterion is unchanged.
- 2026-12-08, executive, after review round 2: **threat model, which this contract lacked (LES-005).** In scope: accidents between a guard run and its verdict. These are a worker or guard that crashes, is killed or stops early; a result that is lost, cut short, damaged (including NUL bytes), repeated or filed under another case; and a case list that is shorter than expected. Each must fail the run. Both findings of round 2 are in scope. Out of scope: anyone deliberately forging consistent results, and edits to the suite's own judging code, which a reviewer sees in the diff. Round 3 is final and checks the round 2 findings and this list.
- 2026-12-09, executive, before round 3: **criterion 1 is not shown for the final code, and I accept that.** Four CI runs of the final code took 92.1, 115.1, 115.2 and 117.6 s (median about 115 s), 51% less than the baseline. All 17 runs of the parallel suite have a median of 90.6 s, 61% less. The fix cost nothing measurable on the Mac, but four runs can't tell runner variation from a small cost in CI. The honest claim is "roughly half the time or better". That is still worth merging, because it saves about two minutes per run without weakening the tests. The 60% target stays unproven, and a further gain needs the separate task on `scripts/deploy-guard`.
- 2026-12-09, executive, approved by the founder after round 3 failed: **the threat model is narrowed on one point.** It asked that any crash of the guard fails the run. Round 3 showed that this is not met: if the guard prints the expected message and then aborts with an ordinary failure status (1 to 124), a `rejects` case passes. The suite on `main` behaves the same way, because it also accepts any non-zero status with the expected message. So this is an existing gap and not a weakening, which is what the objective forbids. In scope is now a guard that can't be started or is killed by a signal (status 125 or more), and the gap goes to the follow-up task with the eight defects that both suites miss. One extra, narrow review confirms this note, that the old suite has the same gap, and that `result.md` states both the gap and the speed of the final code correctly.
