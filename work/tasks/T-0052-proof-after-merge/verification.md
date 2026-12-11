---
task: T-0052
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 311af742c7daa01c52391cb2c65d6cd276cd86fd
verdict: pass-with-notes
---

## Verdict

**pass-with-notes.** I found no way to get anything past `work-check pr` except lines appended to the end of a merged task's `result.md`. Skipping the gate for one task leaves every other check in place: `contract-diff`, the gates of other tasks, and the checks in `gate_find`. Acceptance criteria 1 to 3 hold. Criterion 4 can only be met after the merge.

## Blocking findings

None.

## Acceptance criteria

1. **Met.** In a scratch clone where `origin/main` is this head (T-0050 is `done` there and has a `verification.md`), I made one commit that appends `## Proof after merge` lines to `work/tasks/T-0050-wish-list/result.md`. Then `scripts/work-check pr HEAD HEAD~1` printed `work-check: T-0050 is already merged and this pull request only adds lines to the end of its result.md; the review gate was not run for it`, then `work-check: pr checks passed`, and exited 0.
2. **Met.** Each refusing case prints its reason, then runs the gate as before, which fails:
   - also touching `verification.md`: `T-0050 is merged but the proof-after-merge exception does not apply: work/tasks/T-0050-wish-list/verification.md changes too; only result.md may`;
   - an existing line changed: `... does not apply: result.md must keep every existing line and only add lines at its end`;
   - a task that is not `done` on the base (T-0052 is `in-review`): no exception line, and the gate runs as today (`T-0052 is 'in-review', not done; review-gate not applied`). The new suite case with `status: done` on the branch fails with `review-gate failed for T-0001`.
3. **Met.** The suite only adds lines to `scripts/work-check.test.sh` (`git diff origin/main...HEAD -- scripts/work-check.test.sh | grep -c '^-[^-]'` gives `0`). `PATH=/usr/bin:/bin bash scripts/work-check.test.sh </dev/null` gives `work-check tests (bash 5.2.21(1)-release): 427 checks passed, 0 failed`. `shellcheck scripts/work-check scripts/work-check.test.sh` prints nothing (exit 0).
4. Only possible after the merge (the executive's T-0050 proof PR).

## Abuse attempts

Setup: a scratch clone in `$TMPDIR/spectral-plane/T-0052/r.69CDDF/repo`, with `refs/remotes/origin/main` and BASE at `311af742…`. Each case starts on a new branch from BASE. I ran `bash <worktree>/scripts/work-check pr HEAD BASE`, the way CI runs `pr HEAD^2 HEAD^1`: the first argument is the PR head, the second is the base branch tip. In the table, "gated" means the T-0050 gate ran and failed with `reviewed_head … is not an ancestor of HEAD`, as it does on `main` today.

| Case | Result |
| --- | --- |
| Append to T-0050 `result.md` | pass, exception line printed |
| Append plus product code (`packages/core/src/store.ts`) | pass. Same as a PR with product code only, which passes on `main`'s script too (`the branch changes no task directory`), so nothing new |
| Append plus T-0049 `verification.md` | T-0049 refused and gated, exit 1 |
| Append plus T-0049 contract `title:` | contract-diff violation, and T-0049 gated, exit 1 |
| Append plus T-0050 contract body | contract-diff violation, and T-0050 refused and gated, exit 1 |
| Append plus new T-0099 `done` without a verdict | T-0099 gate fails, exit 1 |
| Append plus new T-0099 `in-progress` | pass (`not done; review-gate not applied`), same as today for T-0099 |
| Append to T-0049 and T-0050 | pass, one exception line for each |
| T-0050 contract `done` to `in-review` and back in two commits | refused: `a commit of the branch changed …/contract.md`, gated |
| `verification.md` changed, then reverted | refused through the per-commit check, gated |
| Extra file added, then removed in a later commit | refused, gated |
| `result.md` line changed, then restored, then appended | pass. The net change is an append, and a squash merge lands only the net change. I accept this |
| Task `done` on the base with no `verification.md` | no exception, gated (`verification.md: missing`) |
| T-0009 (`done`, `reviewer: none`, no verification) | no exception. Its gate runs and passes, as today |
| Task `in-review` on the base (T-0052) | no exception, gate skipped as `in-review` as today |
| `result.md` made a symlink | refused (`mode '100644', now '120000'`) |
| `result.md` made `100755` | refused |
| `result.md` renamed to `RESULT.md` | refused (another path), gated |
| `result.md` deleted | refused (`now ''`), gated |
| Task directory renamed and appended to | contract-diff violation, refused, gated |
| A second directory `T-0050-dup` added | refused, then `more than one directory for T-0050` |
| Two `T-0050-*` directories on the base | no exception, `more than one directory` |
| `result.md\n`, `\nresult.md`, `sub/result.md` in the task directory | refused, gated |
| Directory `T-0050-wish-list ` (trailing space) | refused, then `more than one directory` |
| Directory `T-0050x` with a contract | `not named T-NNNN or T-NNNN-slug`, exit 1 |
| Directory `work/tasks/\nT-0050-wish-list/result.md` plus the append | pass. On `main`, that directory alone already passes `pr` (`belong to no task`), and `lint` rejects it (`missing or unreadable contract.md`). This predates the change |
| CRLF base, CRLF or LF line appended | pass (a byte prefix) |
| Base without a final newline | refused (`does not end in a newline`) |
| Insertion in the middle | refused |
| Whitespace added to an existing line, plus an append | refused |
| Last line extended without a newline | refused |
| Append without a final newline | pass. Still an append |
| Merge commit in the PR: a side branch touches `verification.md`, merged with `-s ours` | refused through the per-commit check (`--diff-merges=c` also walks the side branch's commits) |
| Normal merge of a side branch that changes `verification.md` | refused (net diff) |
| Base moved past the fork (not an ancestor of head), unrelated change on `main` | pass, correct |
| Base moved and appended to the same `result.md` | refused (base not a prefix). False refusal, safe |

**Can appended text in `result.md` give anyone new power?** No. `scripts/work-check` never reads a field from `result.md`. `lint_task` only checks that the file exists for `in-review` and `done` tasks. `review_gate` and `task_history` read `contract.md` (`status`, `reviewer`, `risk`) and `verification.md` (`verdict`, `reviewed_head`), and the config is `.engineering-team/config`. No other script or workflow reads `work/tasks` or `result.md` (`grep -rn 'work/tasks\|result\.md' scripts/ .github/` matches only `work-check` and its suite). The appended text is a record for people and agents to read, and nothing executes it.

**Product code beside the append.** What guards product code in a PR is the gate of a `done` task in that PR (`check_reviewed_head` diffs the whole repository since `reviewed_head`). A PR that carries no `done` task already passes `pr` today. So adding a proof append to a PR removes nothing that would otherwise have been checked: the only gate skipped is the merged task's, and on `main` that gate fails every time.

## Scope

- Changed files: `scripts/work-check`, `scripts/work-check.test.sh`, `work/README.md`, and the T-0052 records. Nothing in `.github/`, `AGENTS.md`, `opencode.jsonc`, `.opencode/` or `.claude/` changed (`git diff --name-only origin/main...HEAD -- .github AGENTS.md opencode.jsonc .opencode .claude` lists nothing).
- `review-gate` called directly is unchanged. The diff touches only the `pr` usage text, adds the new `proof_after_merge`, and adds one line in `pr_checks`.
- `scripts/work-check lint` gives `work-check: 49 task(s) ok`.
- The `work/README.md` paragraph is accurate. "`done` on `main`" means the PR's base, which is `main` for every PR the project opens.

## Suggestions (not blocking)

1. In `proof_after_merge`, a failure of the per-commit `git log` goes unnoticed, because the loop reads from process substitution. The per-commit check then passes without checking anything. My clone of this shallow worktree lacked old objects, and an orphan base (`pr HEAD <orphan commit>`) showed this: `fatal: cannot simplify commit …`, then the exception applied. In CI (`fetch-depth: 0`) the net-diff check still binds, and `gate_find` runs an equivalent `git log` and does check its status. Writing the output to a file and checking the status, as `gate_find` does, would close this.
2. With the gate skipped, CI prints no `merge:` line for a proof PR. The README could say who merges it, presumably the executive on green CI, since `merge_policy=agent`.
3. A base `result.md` without a final newline cannot take proof. No current `result.md` lacks a final newline (I checked all of them), so this is theoretical.

## Commands run

```
PATH=/usr/bin:/bin bash scripts/work-check.test.sh </dev/null   # 427 checks passed, 0 failed
shellcheck scripts/work-check scripts/work-check.test.sh        # no output, exit 0
scripts/work-check lint                                         # 49 task(s) ok
git diff origin/main...HEAD -- scripts/work-check.test.sh | grep -c '^-[^-]'   # 0
git diff --name-only origin/main...HEAD -- .github AGENTS.md opencode.jsonc .opencode .claude   # (empty)
# scratch clone, each case on a branch from 311af74:
bash /home/user/spectral-plane/.worktrees/T-0052/scripts/work-check pr HEAD <BASE>
bash <main's work-check> pr HEAD <BASE>   # baselines: product code only; new task only; the odd directory
```
