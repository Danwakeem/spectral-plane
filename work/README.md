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

Agents act on GitHub as `spectral-plane-agents[bot]` (FDN-007), never as the founder:

- `scripts/agent-git` instead of `git` for every commit and push (and fetch): the bot authors and commits. Only `push [-u] origin BRANCH`, `fetch origin` and `ls-remote origin` reach GitHub; `pull`, `clone` and other network commands fail (use `fetch`, then `merge`).
- `scripts/agent-gh` instead of `gh` for every call.

Both fail rather than fall back to another identity. The founder's own `git` and `gh` setup is unchanged. See [Agent identity](#agent-identity).

1. **Executive** creates the task branch and worktree, then commits the contract with `status: in-progress`:
   `scripts/agent-git fetch origin && git worktree add .worktrees/T-NNNN -b t-nnnn-slug origin/main`, committing with `scripts/agent-git commit`
2. **Assignee** (worker or architect) works only inside `.worktrees/T-NNNN/`. It commits with the task ID in the message, writes `result.md`, sets `status: in-review`, pushes (`scripts/agent-git push -u origin t-nnnn-slug`) and opens a PR (`scripts/agent-gh pr create`). The PR body links the contract and summarizes the result.
3. **Reviewer** verifies in the same worktree and writes `verification.md` there without committing. Its frontmatter records `reviewed_head`, the full 40-character hash of the commit reviewed (`git rev-parse HEAD`), and `model`, the model that did the review. It also posts a summary with `scripts/agent-gh pr comment`.
4. **Assignee** handles feedback. On `fail` or a failed CI run (`scripts/agent-gh pr checks`, `scripts/agent-gh run view --log-failed`) it fixes, commits, pushes and asks for re-verification. After `pass` or `pass-with-notes`, it commits `verification.md` unchanged, sets `status: done`, and pushes.
5. **Assignee checks the [review gate](#review-gate)** on the committed branch: `scripts/agent-git fetch origin && scripts/work-check review-gate T-NNNN`.
6. **Assignee merges** only when CI is green and the gate prints `merge: agent`: `scripts/agent-gh pr merge N --squash --delete-branch --repo Danwakeem/spectral-plane` (`--repo` makes `gh` skip local git). On `merge: owner (…)` it reports to the executive and the founder merges. After the merge it reports to the executive, who removes the worktree (`git worktree remove .worktrees/T-NNNN`) and updates the executive log.

   **Proof that can only be gathered after the merge** (for example a try-out on two devices) is recorded in a small follow-up PR that only adds lines to the end of that task's `result.md`. For a task that is `done` on `main` (contract `status: done`, `verification.md` present), `work-check pr` then skips the review gate for it and prints a line saying so. Changing or removing an existing line, touching any other file of the task, or adding a `result.md` that `main` lacks keeps the gate in force.

### Outage procedure

(FDN-005, amended 2026-12-02.) `main` requires the check `work-check (ubuntu-latest)` (Linux only since FDN-008). The `pull_request` run on the PR provides it; a branch with no PR gets no run.

If no passing required checks appear for the PR head within 15 minutes, or githubstatus.com reports Actions as not operational:

1. The assignee reports it to the executive and waits. Nothing is merged without CI results.
2. The executive logs the outage and tells the founder. The founder may wait, or run the steps listed under "CI" on the PR head and merge with the repository-admin bypass.

Agents never use `--admin`. Never treat a local pass as overriding a failed GitHub run for the same head.

Rules:
- In a PR, assignees may change only the `status:` line of an existing `contract.md`. Scope changes go back to the executive.
- Never use `--admin`, force-push, or merge a PR with failing or pending checks (if runs never appear, see Outage procedure).
- "Green" means every CI check on the PR passes (see CI below), including both required checks, in addition to the task's own test commands.

### Review gate

(FDN-032.) The commit that merges must be the commit that was reviewed. `scripts/work-check review-gate T-NNNN` fails unless:

- the task is `done`, its records pass lint, and nothing is uncommitted;
- the task hasn't been removed after it was `done` or had a passing verdict, and its reviewer is the same if its directory was renamed;
- `verification.md` has a passing verdict and a `reviewed_head` that is a full hash of an ancestor of `HEAD`;
- since `reviewed_head`, only that `verification.md` and the contract's `status:` line have changed, and neither file's mode or type. Anything else, including `result.md` or a merge of `main`, needs a new review.

A task with `reviewer: none` needs no verdict, unless it named a reviewer earlier on the branch (in any directory with its ID) or has a `verification.md`.

When it passes it prints who merges. It prints `merge: owner (reason)` if the contract says `reviewer: founder`, if `merge_policy` in [`.engineering-team/config`](../.engineering-team/config) is not `agent`, or if the branch adds, changes, renames or deletes a path matching `owner_merge_paths` (governance files, FDN-022). Otherwise it prints `merge: agent`. The strictest of three copies of the config applies: the branch's, the one where the branch left `origin/main`, and the one at the tip of `origin/main` now. Every copy must say `agent`, and the owner paths of all three count, so a branch can't loosen them and a rule added to `main` later still applies. The gate always compares with `origin/main`, as last fetched, and fails if it can't read it.

On a pull request, CI runs it (`work-check pr`) for every task ID the PR touched, in its net diff or in any of its commits (added, changed, renamed or removed). It gates those that are `done` or were removed after finishing, so a PR that edits an old task's records is gated too, even if a later commit undoes the edit. `merge: owner` doesn't fail CI. A task that isn't `done` is not gated.

## Agent identity

The GitHub App `spectral-plane-agents` is installed on this repository only. Its credentials are `~/.config/spectral-plane/github-app.json` and `github-app.pem` (owner-only; never print, copy or commit the key or a token).

- `scripts/gh-agent-token` prints an installation token restricted to this repository and caches it (0600) in the same directory until 5 minutes before it expires. The wrappers call it; agents don't need to.
- `scripts/agent-git` also caches the bot's user id in `github-app.json`. `push`, `fetch` and `ls-remote` run in a throwaway git directory with no repository, user or system configuration, against `https://github.com/Danwakeem/spectral-plane.git`, so stored headers, helpers, `~/.netrc`, remotes and URL rewrites don't apply (nor do repository hooks or proxy settings kept in git config). Forced and deleting pushes are refused. `commit --amend` keeps the original author unless you add `--reset-author`.
- Needs `openssl`, `curl`, `jq`, `git` and `gh`.
- The deploy tooling (`scripts/deploy-guard`, `deploy-preflight`, `deploy-rollback`, `smoke`) also depends on `jq`; `smoke` needs `curl`.
- `bash scripts/agent-identity.test.sh` tests them offline (CI runs it when those scripts change). `scripts/agent-identity.live-check OWNER/OTHER-REPO` checks GitHub's side by hand.

## Tooling

```bash
scripts/work-check lint [DIR]    # validate task records
scripts/work-check board [DIR]   # list tasks by status: id, status, assignee, title
scripts/work-check contract-diff BASE_REF   # guard existing contracts against edits
scripts/work-check review-gate T-NNNN       # reviewed commit is what merges; who may merge
scripts/work-check --help
scripts/work-check pr HEAD BASE  # what CI runs on a pull request: contract-diff, then the gate
bash scripts/work-check.test.sh  # test the tool itself
scripts/test-scripts [BASE]      # the script suites the change since BASE touches (all without BASE)
```

`DIR` defaults to `work/tasks` at the repository root.

`lint` reports every violation, one `file: problem` line each. It checks that each task directory has a `contract.md` with:

- frontmatter with non-empty `id`, `title`, `status`, `objective`, `assignee`, `reviewer` and `aps`;
- a unique `T-NNNN` `id` matching the directory name;
- a known `status`, and a `reviewer` of `reviewer`, `founder` or `none`;
- the sections `Objective`, `Scope`, `Acceptance criteria` and `Budget / stopping condition`;
- a `risk` of `standard` or `boundary` if the field is present, and a `Threat model` section when it is `boundary`.

`lint` accepts `reviewed_head` and `model` in `verification.md` but doesn't require them; only the review gate needs `reviewed_head`. It also requires `result.md` for `in-review` and `done` tasks, and a `verification.md` with verdict `pass` or `pass-with-notes` for `done` tasks unless `reviewer: none`.

Frontmatter support is limited to single-line `key: value` pairs (lists inline as `[A, B]`, optional trailing `# comment`).

`contract-diff` compares every `work/tasks/*/contract.md` that exists at `BASE_REF` with the working tree of the current repository. It fails, naming `file:line`, if one differs in anything but its frontmatter `status:` line, or was deleted, renamed or replaced by a symlink. New contracts are allowed. Locally, use `git merge-base origin/main HEAD` as `BASE_REF` so that later changes on `main` are not reported.

Exit codes: 0 ok, 1 lint, contract-diff or review-gate violations, 2 usage error (including no command, a missing `DIR` or an unknown `BASE_REF`). `board` does not validate; run `lint` for that.

`scripts/infra-drift-github` is an on-demand, read-only check of the GitHub `production` and `infra` environments ([`infra/MANUAL.md`](../infra/MANUAL.md)). It needs the network, so CI runs only its offline test. `scripts/shadowing.test.sh` fails if a function in any shell file under `scripts/` is named like a command; rename the function.

The test suite's final count is a number of checks (assertions), not of test cases.

## CI

`.github/workflows/work-check.yml` runs on every pull request and on every push to `main`, on `ubuntu-latest` only (FDN-008). A newer push to a pull request cancels the run before it. The workflow has three jobs. `checks` (steps 1 to 8 below, except the browser tests) and `browser-tests` (`npm ci`, `npm run build:app`, `npm run test:browser`) run at the same time, so a run takes about as long as the slower of the two. A last job, `work-check`, needs both and fails unless both passed (a failed, cancelled or skipped job counts as failed). It is the only job named `work-check (ubuntu-latest)`, the check that is required on `main`: renaming that job or its matrix blocks every merge, and the required check list needs no other name. Each step is a command that also runs locally:

1. `scripts/work-check lint`.
2. On a pull request, `scripts/work-check pr HEAD^2 HEAD^1`: `contract-diff` against the base, then `review-gate --if-done` for every task the branch touched, in a checkout of the PR head (FDN-032). `merge: owner` doesn't fail it.
3. `scripts/test-scripts HEAD^1`, started here and collected after the last step so it runs beside the others: the `scripts/*.test.sh` suites the change touches. A suite runs when its script, the suite itself or a file its script reads changed; `shadowing.test.sh` runs when anything under `scripts/` changed. The rest are listed as not run. Without an argument it runs every suite.
4. `shellcheck scripts/*`.
5. Every workflow file parses as YAML. GitHub rejects an invalid workflow before any step runs, and no check on the pull request shows it.
6. `scripts/deploy-guard` and `scripts/infra-guard`.
7. `scripts/infra-validate`: `tofu fmt -check`, `tofu init -backend=false` and `tofu validate` in `infra/`, without credentials.
8. `npm ci`, `npm run check` and `npm test`. The browser tests (`npm run test:browser`, after its own `npm ci` and `npm run build:app`) run in the `browser-tests` job beside these.

Before pushing, run only the tests for what you changed (`AGENTS.md`, "Code map"). CI is the full check.

### Re-running a failed check

(T-0259.) To re-run the failed jobs of a pull request's `work-check` run, comment on the pull request from the repository owner's account with `/rerun-failed` on a line of its own at the start of the comment. Text may follow on later lines. A comment from anyone else, the agents' bot included, does nothing.

Use it only when you know the cause of the failure is not the pull request's (LES-047, LES-048), and say what the cause is. It is not a way to retry a failure you haven't understood.

It works once per run: only a finished, failed run on its first attempt is re-run. So a run that was already re-run (by this or by hand), passed, was cancelled or is still running is left alone, and so are `deploy`, `infra` and runs on `main`. A new push starts a new run. The log of the `rerun` workflow (Actions tab) says what it did or why not; nothing is posted on the pull request.

`.github/workflows/rerun.yml` does this with `scripts/rerun-failed`. It is the only workflow that may hold `actions: write` (`scripts/deploy-guard`), and it runs as it is on `main`, so a change to it takes effect after the merge.

A separate workflow, `.github/workflows/deploy.yml`, deploys pushes to `main` to production (see `workers/api/README.md`). Another, `.github/workflows/infra.yml`, plans, gates and applies `infra/` on pushes to `main` that change it ([`infra/MANUAL.md`](../infra/MANUAL.md)); agents never run `tofu plan` or `apply`.
