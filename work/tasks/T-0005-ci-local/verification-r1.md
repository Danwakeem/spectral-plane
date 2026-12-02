---
task: T-0005
reviewer: independent reviewer
verdict: fail
---

## Criteria

1. **Pass on this PR merged with current `origin/main`.** After `git pull --ff-only`, HEAD was `02c39e1` and `origin/main` was `93ad9e8`. `/bin/bash scripts/ci-local` and `bash scripts/ci-local` each exited 0 with `PASS` on all five steps; each ran 74 ci-local assertions and 168 work-check assertions under both Bash 5.3.20 and 3.2.57, with ShellCheck 0.11.0. Before and after, `git status --porcelain=v1` was empty and `git worktree list --porcelain` was identical, including when queried from the parent repository after the fixture runs.
2. **Pass.** I built separate temporary Git repos using the reviewed scripts, not the assignee's fixture driver. Each run below exited 1 and left the original checkout and registered worktree list unchanged:

   | Injected condition | Output |
   | --- | --- |
   | Contract `status: impossible` | `FAIL  1 lint (default bash)`; step 5 still passed |
   | Second test suite exits 17 | `FAIL  2 tests (default bash)`; steps 4 and 5 still passed |
   | Unquoted expansion in a shell script | `FAIL  4 shellcheck` |
   | Added contract requirement | `FAIL  5 contract-diff` |
   | Divergent edits to `shared file.txt` | `FAIL: merge ... failed. Conflicting files:` followed by `shared file.txt` |
   | PATH with required utilities except ShellCheck | `FAIL  4 shellcheck` and `install: brew install shellcheck` |
   | Empty PATH (absolute Bash invocation) | `FAIL: git not found on PATH (install: brew install git, or apt-get install git)` |

3. **Fail on an interrupted step that leaves read-only output.** A plain `exec sleep 30` test interrupted with `kill -INT -- "-$pid"` exited 130 and unregistered the worktree. The same test with read-only output left the merge checkout on disk (blocker 1).
4. **Pass by inspection.** `.github/workflows/work-check.yml:18–30` does a full checkout, installs ShellCheck on macOS if absent, and has exactly one check command: `scripts/ci-local --no-merge`. No checks are duplicated inline.
5. **Pass.** `work/README.md:45–59` includes both required names, push-run eligibility, the 15-minute/status trigger, full PR log and executive report, founder-only bypass, and the rule against overriding failed checks on the same head.
6. **Pending CI (outage).** `gh run list --branch t-0005-ci-local --limit 5` returned no runs and `gh pr view 12 --json headRefOid,statusCheckRollup,comments` showed `statusCheckRollup: []` at `02c39e1`. The assignee posted the full local log for that SHA in [PR #12](https://github.com/Danwakeem/spectral-plane/pull/12#issuecomment-7355549347). No merge or bypass attempted as reviewer.
7. **Fail on one local push context; hosted observation pending CI (outage).** The workflow retains job `work-check` and matrix `os: [ubuntu-latest, macos-latest]` (`.github/workflows/work-check.yml:10–16`, unchanged vs `origin/main`). With a fake `origin/main` advanced after the fork, a detached feature checkout with a non-status edit two commits back gave the fork SHA and `FAIL  5 contract-diff` under `GITHUB_EVENT_NAME=push`. The synthetic PR merge under `GITHUB_EVENT_NAME=pull_request` gave `HEAD^1` and failed the guard. A push on main gave `HEAD^1` and failed the guard. A push on a non-main branch pointing at main's tip also used `HEAD^1` instead of its merge-base and incorrectly failed (blocker 2).

## Adversarial checks

- The failing *second* test suite proved the runner reaches more than one suite. A conflict in a filename with a space proved the diagnostic preserved the filename. Both were tested in isolated repos.
- For the read-only case I captured the actual worktree path from `git worktree list --porcelain` while the step was running and checked it on disk after the signal. Counting registered worktrees alone missed the leak. The temporary fixtures were outside the repo; I removed the leaked scratch directories after capturing the evidence.
- For base selection I treated the executive amendment as authoritative: `main` is the event's ref, not any branch whose commit is already reachable from `origin/main`. For AC1 I used the PR head merged with current `origin/main`, as the new command does not exist on unmodified `main` yet.

## Alignment

The shared script and thin workflow fit AP-017 and AP-009; the local runs and install hints support AP-011 and AP-007. The documented outage handoff fits AP-024 as amended, without granting an agent bypass. `git diff --check origin/main...HEAD` was clean, and the diff was limited to the workflow, script, tests, and task/work docs. The two findings below are within the contract's cleanup and wrong-base threat model.

## Blocking issues

1. **The cleanup can leave the temporary worktree on disk and report success.** In a scratch repo, a test ran `mkdir -p build/readonly; : > build/readonly/output; chmod a-w build/readonly`. `scripts/ci-local` printed `ci-local: PASS`, then `rm: .../merge/build/readonly/output: Permission denied`, and exited 0. With `exec sleep 30` added and `kill -INT -- "-$pid"` sent after the test started, the output was `ci-local: interrupted`, the same removal error, and exit 130. `ls -ld "$merge" "$merge/build/readonly/output"` confirmed both remained even though `git worktree list` showed only one entry. `scripts/ci-local:72–77` suppresses Git's diagnostic and does not propagate cleanup failure. Clear the owner-write restriction within the temporary checkout during cleanup and report a nonzero cleanup failure if it still cannot be removed.
2. **A non-main branch push can run the guard against the wrong commit.** In a scratch repo, main's last commit contained an existing contract edit. With `origin/main` pointing there, I created `mirror-of-main` at the same commit. `git merge-base HEAD origin/main` returned `52911e38…`. `GITHUB_EVENT_NAME=push GITHUB_REF=refs/heads/mirror-of-main scripts/ci-local --no-merge` printed `base: a75c42d8…` (`HEAD^1`), `FAIL  5 contract-diff`, and exited 1, even though the branch has no changes against main. `scripts/ci-local:111–118` substitutes `HEAD^1` based on SHA equality, not the event ref. Apply the main-only rule based on the ref in CI and add the already-on-main branch test.

## Suggestions

- In the macOS review environment, `mktemp -d` created its directory outside the custom `TMPDIR`; the test's `ls -A "$TMPDIR"` assertion (`scripts/ci-local.test.sh:32–38`) therefore cannot by itself rule out unregistered directory leaks. Use an explicit template or assert that the captured temporary worktree path no longer exists.
