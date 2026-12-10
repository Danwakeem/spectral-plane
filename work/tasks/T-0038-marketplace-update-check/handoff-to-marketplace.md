# Handoff to the ai-marketplace session: harden `work-check review-gate`

Paste the prompt below into your marketplace session. Everything it needs is public in Danwakeem/spectral-plane on `main` (commit 18736ab, PR #63).

---

Spectral Plane ported `review-gate` from engineering-team 0.6.0 (`990b7e2`) in its task T-0037 and found nine ways around it. Please carry the fixes back into the marketplace as one PR: `plugins/engineering-team/skills/engineering-team-setup/templates/managed/scripts/work-check`, its tests, and the `ci-local` template if you have one.

Reference implementation and tests, all on spectral-plane `main`: `scripts/work-check` (`review_gate` and helpers), `scripts/work-check.test.sh` ("who merges", "renamed …", "contract made executable" and nearby cases), `scripts/ci-local` (step 11) and `scripts/ci-local.test.sh`. Rationale and the full list are in `work/tasks/T-0037-review-gate/result.md`, and the review in `verification.md`.

The bypasses in the upstream gate:

1. A branch could edit its own `.engineering-team/config`, dropping `owner_merge_paths` or turning on `merge_policy=agent`, and get `merge: agent`. Fix: apply the strictest of the branch's, the merge-base's and the current `origin/<main>` tip's config. Fail if the tip can't be read.
2. A branch could set `main_branch` or `remote` so that the branch was compared with itself. Fix: always use the real remote main, and fail if the config names something else.
3. `reviewed_head: HEAD`, or a branch name, passed with any later change. Fix: accept only a full 40-character commit hash.
4. `git diff --name-only` reports only the new name of a rename. Renaming a governance file away therefore gave `merge: agent`, and a file renamed to `verification.md` after review passed. Fix: `git diff-tree --no-renames`.
5. A submodule marked `ignore = all` could move without being seen.
6. Changing `reviewer` to `none` after review skipped every check.
7. A missing merge-base with `origin/main` passed with `merge: owner`. Fix: fail.
8. A NUL byte in the contract could hide text from the status-only comparison.
9. `owner_merge_paths` patterns written as `./x`, `/x` or `dir/` didn't match.

Spectral's review also found five more, fixed before its merge:
- Find tasks by ID across renames and deletions, using the net diff plus every commit on the branch. A reviewed task that is renamed (with its reviewer dropped) or deleted must fail.
- Any mode or file-type change to `contract.md` or `verification.md` after `reviewed_head` fails.
- List tasks NUL-safe, so a directory name containing a space doesn't break CI.

Two known false rejections were accepted as follow-ups. Both fail closed. Fix them if it's cheap:
- N1: a task renamed and given a reviewer before work began is rejected after a valid review.
- N2: a harness PR fails if, along the way, it edited a legacy task without `reviewed_head` and then fully reverted the edit.

When it's merged, give the Spectral executive the new marketplace commit, so that T-0038 compares against it.
