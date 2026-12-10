---
task: T-0037
reviewer: reviewer
verdict: pass-with-notes
reviewed_head: d5acf8f5d8ed94ff97f995bb6df1e69b6bc66f70
model: GPT-6.2 Sol
---

## Criteria

1. **Pass with notes — regression coverage.** `bash scripts/work-check.test.sh` and `/bin/bash scripts/work-check.test.sh` passed 408 checks each; `bash scripts/ci-local.test.sh` passed 262. The round-1 blocker fixtures now behave correctly. The two false-rejection cases below are follow-ups under the executive ruling.
2. **Pass with note N1.** Proof that this PR can gate itself: in a scratch clone at the exact reviewed SHA, I committed only the contract's `status: done` and an ordinary passing verification naming that SHA. `git diff --name-only "$reviewed" HEAD` showed only those two records; `bash scripts/work-check review-gate T-0037` exited 0 and printed `merge: owner (.engineering-team/config matches owner_merge_paths pattern '.engineering-team/*')`. A subsequent commit changing `result.md` exited 1 and named that file. N1 rejects an equally valid completion after permitted pre-review planning changes; the executive accepted this fail-closed limitation for this PR.
3. **Pass — merge authority.** B4 now honors the current main tip, and the exact-head completion routes this PR to the founder. The suite checks edits, renames and deletions of governed paths, including paths with spaces (`scripts/work-check.test.sh`, “who merges”).
4. **Pass with note N2.** A clean harness-only branch still exits 0 with `N/A  11 review gate`; an unfinished task with both whitespace and a newline in its suffix exits 0 with “not done; review-gate not applied.” The executive accepted the fail-closed exception for reverted legacy-task edits.
5. **Pass; timing note.** The independent `scripts/ci-local` run ended `ci-local: PASS` on `d5acf8f5d8ed94ff97f995bb6df1e69b6bc66f70`, including `PASS  10 OpenTofu` and `PASS  11 review gate` with the expected skip for this `in-review` task. `scripts/agent-gh pr checks 63` reported [push](https://github.com/Danwakeem/spectral-plane/actions/runs/48470483323/job/148893149759) at 7m11s and [pull request](https://github.com/Danwakeem/spectral-plane/actions/runs/48470491431/job/148893178910) at 8m34s; both finished successfully on this SHA (`scripts/agent-gh run list --workflow work-check.yml --commit <SHA>`). The slowest run was 26 seconds below 9 minutes.
6. **Pass with clarification.** `work/README.md:48–51,69–82,142` documents completion, the three policy sources, and historical discovery (including reverted edits). The historical rule is documented but too broad for N2; “every copy must say `agent`” omits the first-config bootstrap exception (`scripts/work-check:461–467`).

## Adversarial checks

`git rev-parse HEAD origin/main` returned `d5acf8f5d8ed94ff97f995bb6df1e69b6bc66f70` and `e6ca7b18bc5dae7fe7d65a69bae1e6a4cbed02e6`; `git status --short` showed only the pre-existing uncommitted round-1 verification. I inspected `git diff 264bfd1..HEAD` and `git diff origin/main...HEAD`; `git diff --check origin/main...HEAD` was clean. I used disposable repositories, real commits, and the current scripts and config. Reproducer: `$TMPDIR/spectral-plane/T-0037/round2.36rZMg/check.sh` (run with `SOURCE` pointing to the reviewed worktree and a fresh scratch directory as its argument). CI fixtures used `GITHUB_EVENT_NAME=push GITHUB_REF_NAME=branch bash scripts/ci-local --no-merge`.

### Round-1 blockers — independently rechecked

| Item | Result and evidence |
| --- | --- |
| B1 | **Fixed.** Renamed a done task with the same ID, changed its reviewer to `none`, removed the verdict, and edited another file. Step 11 failed with the renamed contract's reviewer-change diagnostic and a missing verdict. |
| B2 | **Fixed.** Added and completed the task, deleted the task directory, then added unrelated changes. Step 11 failed with `T-0037: was done or had a passing verdict on this branch, but its record has been removed`. |
| B3 | **Fixed.** A post-review `chmod +x` on the contract and the newly added verdict made the gate exit 1 and name both files with `file mode or type changed after the review`. The implementation now checks tree entry mode before comparing the allowed records (`scripts/work-check:390,415–422`). |
| B4 | **Fixed.** After the branch forked, added `file.txt` to the current `origin/main` config. A reviewed PR changing `file.txt` printed `merge: owner (file.txt matches owner_merge_paths pattern 'file.txt')`. The three config reads are at `scripts/work-check:456–472`. |
| B5 | **Fixed.** A changed `in-review` directory with a space and a literal newline in the suffix yielded one T-0037 skip message and CI exited 0. Task discovery uses NUL path records and loops over fixed-width IDs (`scripts/ci-local:366–418`). |

## Alignment

Using the marketplace implementation and behavioral fixtures aligns with AP-003 and AP-017. The independent review (AP-018) verified the PR's contribution, not unrelated changes already on `main`. I treated `merge: owner` as a workflow rule, not a GitHub permission restriction, as required by scope. For criterion 4 I treated a harness PR as one with no task-record changes in the final PR diff, provided it did not add a task and complete it before removing it. This distinguishes N2 from B2.

## Blocking issues

None after the executive ruling. All five round-1 blockers are fixed. No bypass was found in round 2, and the completed local run showed no new blocker.

## Suggestions

### Round-2 follow-up notes (not recurrences of the five round-1 failures)

The executive ruled N1 and N2 non-blocking on this head: both are rare false rejections that fail closed, not paths for unreviewed changes to merge. The executive is logging them for follow-up rather than another review round here. The workaround is to squash or rebase away the triggering history, or open a fresh branch; obtain a fresh review if the rewrite invalidates `reviewed_head` (`scripts/work-check:411–414`). The evidence and criterion exceptions remain recorded below.

- **N1 — A legitimate pre-review rename and reviewer assignment permanently block a later valid verdict. Outside the enumerated bypass threat model; inside acceptance criterion 2 (a valid completion must pass).** In fixture `planning`, a task was proposed with `reviewer: none`, then renamed under the same ID and assigned `reviewer: reviewer` when made ready, before work or review started. After a review of the new path, the only changes were the status line and a regular passing `verification.md`; `git diff --name-status "$rev" HEAD` showed exactly those two files. The direct gate and CI exited 1 with `the reviewer changed in a task whose directory was renamed`; baseline lint and contract-diff passed. `scripts/work-check:365–386,541–543` treats all historical changes alike rather than anchoring this rejection to the reviewed snapshot or to an attempt to skip a verdict. This is an over-rejection introduced by the B1 fix; the old B1 bypass remains closed.
- **N2 — A fully reverted edit to an unchanged legacy task makes a harness PR fail. Outside the enumerated bypass threat model; inside acceptance criterion 4 (harness compatibility).** In fixture `reverted`, a legacy done task on main had a historical passing verdict but no `reviewed_head`. I changed its result in one branch commit, reverted it byte-for-byte, and made a harness edit. `git diff --name-only origin/main...HEAD` printed only `file.txt`. The baseline scripts exited 0; this head passed lint and contract-diff but exited 1 at step 11 with `verification.md: no reviewed_head`. `scripts/ci-local:358–403` sends every historic touch to the same gate as a net task change. This independently reproduces the worker's noted limitation (`result.md:84`). It is distinct from B2: the task already exists on main and survives unchanged; neither a record nor its review obligation is being removed.

- Keep the round-1 `--match-head-commit` suggestion for `work/README.md:51`: the documented merge command does not pin the checked SHA. This remains an operational hardening suggestion, not a new blocker.
