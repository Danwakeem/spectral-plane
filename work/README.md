# Work tracking

Durable task state for the Spectral Plane agent organization. It lives in the repository so that any harness (OpenCode, Codex, Claude Code) or human can resume work from git alone. OpenCode session history is a local database and is not a durable record.

High-level initiatives, executive decisions, founder proposals and lessons live in the Notion executive log. Tasks here reference their initiative ID.

## Layout

```text
work/tasks/T-NNNN-slug/
  contract.md       # executive: objective, APs, scope, acceptance criteria, budget
  result.md         # assignee: what was done and evidence
  verification.md   # reviewer: independent verdict and evidence
```

Templates and field definitions: `.opencode/skills/work-contract/SKILL.md`.

## Lifecycle

```text
proposed → ready → in-progress → in-review → done
                         ↘ blocked / escalated / cancelled
```

- `proposed`: drafted, waiting on a decision or prioritization.
- `ready`: unblocked and fully specified.
- `in-progress`: delegated to an assignee.
- `in-review`: result written; independent verification under way.
- `done`: verified (or `reviewer: none`), integrated and committed.
- `escalated`: waiting on a founder decision recorded in the executive log.

The `status` field in `contract.md` frontmatter is the source of truth.

## Delivery: one task, one branch, one PR (FDN-001)

The founder delegated delivery to agents: the assignee owns its PR from opening to merge, responds to review and CI feedback, and merges when everything is green. Nobody pushes to `main`.

1. **Executive** creates the task branch and worktree, then commits the contract with `status: in-progress`:
   `git fetch origin && git worktree add .worktrees/T-NNNN -b t-nnnn-slug origin/main`
2. **Assignee** (worker or architect) works only inside `.worktrees/T-NNNN/`. It commits with the task ID in the message, writes `result.md`, sets `status: in-review`, pushes (`git push -u origin t-nnnn-slug`) and opens a PR (`gh pr create`). The PR body links the contract and summarizes the result.
3. **Reviewer** verifies in the same worktree and writes `verification.md` there without committing. It also posts a summary with `gh pr comment`.
4. **Assignee** handles feedback. On `fail` or a failed CI run (`gh pr checks`, `gh run view --log-failed`) it fixes, commits, pushes and asks for re-verification. After `pass` or `pass-with-notes`, it commits `verification.md` unchanged, sets `status: done`, and pushes.
5. **Assignee merges** when CI is green and the verdict passes: `gh pr merge --squash --delete-branch`. It then reports to the executive, who removes the worktree (`git worktree remove .worktrees/T-NNNN`) and updates the executive log.

Rules:
- In a PR, assignees may change only the `status:` line of an existing `contract.md`. Scope changes go back to the executive.
- Never use `--admin`, force-push, or merge a PR with failing or pending checks.
- Before CI exists (T-0003), "green" means the task's own test commands pass in the worktree and `scripts/work-check lint` passes.

## Tooling

```bash
scripts/work-check lint [DIR]    # validate task records
scripts/work-check board [DIR]   # list tasks by status: id, status, assignee, title
scripts/work-check --help
bash scripts/work-check.test.sh  # test the tool itself (also run with /bin/bash)
```

`DIR` defaults to `work/tasks` at the repository root.

`lint` reports every violation, one `file: problem` line each. It checks that each task directory has a `contract.md` with:

- frontmatter with non-empty `id`, `title`, `status`, `objective`, `assignee`, `reviewer` and `aps`;
- a unique `T-NNNN` `id` matching the directory name;
- a known `status`, and a `reviewer` of `reviewer`, `founder` or `none`;
- every `##` section of the contract template except `Changes`.

It also requires `result.md` for `in-review` and `done` tasks, and a `verification.md` with verdict `pass` or `pass-with-notes` for `done` tasks unless `reviewer: none`.

Frontmatter support is limited to single-line `key: value` pairs (lists inline as `[A, B]`, optional trailing `# comment`).

Exit codes: 0 ok, 1 lint violations, 2 usage error (including no command or a missing `DIR`). `board` does not validate; run `lint` for that.
