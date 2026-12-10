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

### Outage procedure

(FDN-005, amended 2026-12-02.) `main` requires the check `work-check (ubuntu-latest)` (Linux only since FDN-008). Push-triggered runs on the PR head satisfy it, so a broken `pull_request` trigger alone doesn't block a merge.

If no passing required checks appear for the PR head within 15 minutes, or githubstatus.com reports Actions as not operational:

1. The assignee runs `scripts/agent-git fetch origin && scripts/ci-local`, posts the full output as a PR comment (`scripts/agent-gh pr comment`), and reports to the executive. The `head:` line must match the PR head.
2. The executive logs the outage and asks the founder to merge with the repository-admin bypass.

Agents never use `--admin`. Never treat a local pass as overriding a failed GitHub run for the same head.

Rules:
- In a PR, assignees may change only the `status:` line of an existing `contract.md`. Scope changes go back to the executive.
- Never use `--admin`, force-push, or merge a PR with failing or pending checks (if runs never appear, see Outage procedure).
- "Green" means every CI check on the PR passes (see CI below), including both required checks, in addition to the task's own test commands. Push and `pull_request` runs both include `contract-diff`.

### Review gate

(FDN-032.) The commit that merges must be the commit that was reviewed. `scripts/work-check review-gate T-NNNN` fails unless:

- the task is `done`, its records pass lint, and nothing is uncommitted;
- the task hasn't been removed after it was `done` or had a passing verdict, and its reviewer is the same if its directory was renamed;
- `verification.md` has a passing verdict and a `reviewed_head` that is a full hash of an ancestor of `HEAD`;
- since `reviewed_head`, only that `verification.md` and the contract's `status:` line have changed, and neither file's mode or type. Anything else, including `result.md` or a merge of `main`, needs a new review.

A task with `reviewer: none` needs no verdict, unless it named a reviewer earlier on the branch (in any directory with its ID) or has a `verification.md`.

When it passes it prints who merges. It prints `merge: owner (reason)` if the contract says `reviewer: founder`, if `merge_policy` in [`.engineering-team/config`](../.engineering-team/config) is not `agent`, or if the branch adds, changes, renames or deletes a path matching `owner_merge_paths` (governance files, FDN-022). Otherwise it prints `merge: agent`. The strictest of three copies of the config applies: the branch's, the one where the branch left `origin/main`, and the one at the tip of `origin/main` now. Every copy must say `agent`, and the owner paths of all three count, so a branch can't loosen them and a rule added to `main` later still applies. The gate always compares with `origin/main`, as last fetched, and fails if it can't read it.

CI runs it as step 11 for every task ID the PR touched, in its net diff or in any of its commits (added, changed, renamed or removed). It gates those that are `done` or were removed after finishing, so a PR that edits an old task's records is gated too, even if a later commit undoes the edit. `merge: owner` doesn't fail CI. A task that isn't `done` is not gated, which is why step 5 comes before the merge.

## Agent identity

The GitHub App `spectral-plane-agents` is installed on this repository only. Its credentials are `~/.config/spectral-plane/github-app.json` and `github-app.pem` (owner-only; never print, copy or commit the key or a token).

- `scripts/gh-agent-token` prints an installation token restricted to this repository and caches it (0600) in the same directory until 5 minutes before it expires. The wrappers call it; agents don't need to.
- `scripts/agent-git` also caches the bot's user id in `github-app.json`. `push`, `fetch` and `ls-remote` run in a throwaway git directory with no repository, user or system configuration, against `https://github.com/Danwakeem/spectral-plane.git`, so stored headers, helpers, `~/.netrc`, remotes and URL rewrites don't apply (nor do repository hooks or proxy settings kept in git config). Forced and deleting pushes are refused. `commit --amend` keeps the original author unless you add `--reset-author`.
- Needs `openssl`, `curl`, `jq`, `git` and `gh`.
- The deploy tooling (`scripts/deploy-guard`, `deploy-preflight`, `deploy-rollback`, `smoke`) also depends on `jq`; `smoke` needs `curl`.
- `bash scripts/agent-identity.test.sh` tests them offline (also part of `ci-local`). `scripts/agent-identity.live-check OWNER/OTHER-REPO` checks GitHub's side by hand.

## Tooling

```bash
scripts/work-check lint [DIR]    # validate task records
scripts/work-check board [DIR]   # list tasks by status: id, status, assignee, title
scripts/work-check contract-diff BASE_REF   # guard existing contracts against edits
scripts/work-check review-gate T-NNNN       # reviewed commit is what merges; who may merge
scripts/work-check --help
bash scripts/work-check.test.sh  # test the tool itself (also run with /bin/bash)
scripts/ci-local [--base REF] [--no-merge [--context CONTEXT]]   # run every CI check
```

`DIR` defaults to `work/tasks` at the repository root.

`lint` reports every violation, one `file: problem` line each. It checks that each task directory has a `contract.md` with:

- frontmatter with non-empty `id`, `title`, `status`, `objective`, `assignee`, `reviewer` and `aps`;
- a unique `T-NNNN` `id` matching the directory name;
- a known `status`, and a `reviewer` of `reviewer`, `founder` or `none`;
- every `##` section of the contract template except `Changes`.

`lint` accepts `reviewed_head` and `model` in `verification.md` but doesn't require them; only the review gate needs `reviewed_head`. It also requires `result.md` for `in-review` and `done` tasks, and a `verification.md` with verdict `pass` or `pass-with-notes` for `done` tasks unless `reviewer: none`.

Frontmatter support is limited to single-line `key: value` pairs (lists inline as `[A, B]`, optional trailing `# comment`).

`contract-diff` compares every `work/tasks/*/contract.md` that exists at `BASE_REF` with the working tree of the current repository. It fails, naming `file:line`, if one differs in anything but its frontmatter `status:` line, or was deleted, renamed or replaced by a symlink. New contracts are allowed. Locally, use `git merge-base origin/main HEAD` as `BASE_REF` so that later changes on `main` are not reported.

Exit codes: 0 ok, 1 lint, contract-diff or review-gate violations, 2 usage error (including no command, a missing `DIR` or an unknown `BASE_REF`). `board` does not validate; run `lint` for that.

`scripts/infra-drift-github` is an on-demand, read-only check of the GitHub `production` and `infra` environments ([`infra/MANUAL.md`](../infra/MANUAL.md)). It needs the network, so `ci-local` runs only its offline test. `scripts/shadowing.test.sh` fails if a function in any shell file under `scripts/` is named like a command; rename the function.

The test suite's final count is a number of checks (assertions), not of test cases.

## How to update the marketplace

Run this before taking anything from [ai-marketplace](https://github.com/Danwakeem/ai-marketplace): a first install, or a newer commit (R-0006 §9). `scripts/agent-rules-check` says whether every agent would still be at least as strict as ours. It doesn't judge the instructions' wording: read the text diff too.

Needs OpenCode, Node 22.18+, `git`, `jq`, `curl` and bash 5. CI doesn't run it.

1. Get the marketplace at the commit you want, in its own folder. Treat it as untrusted.
2. Build the candidate in a scratch copy of this repository, never in the repository itself. Make `$S` outside any repository: `mkdir -p "$TMPDIR/spectral-plane/T-NNNN" && S=$(mktemp -d "$TMPDIR/spectral-plane/T-NNNN/rules.XXXXXX")`. Run these commands from the main checkout. The installer is the marketplace's code, so give it a throwaway `HOME`:

   ```bash
   M=<marketplace folder>   # and S as made above
   git clone --no-hardlinks . "$S/copy" && mkdir -p "$S/home" "$S/copy/.engineering-team/agents"
   # First install of an agent: add its layer as .engineering-team/agents/<agent>.md, and remove
   # our hand-written .opencode/agents/<agent>.md (the installer won't overwrite it).
   (cd "$S/copy" && env -i PATH="$PATH" HOME="$S/home" node "$M/scripts/install-agents.ts" \
     install --scope project --harness opencode --agents architect --components agents)
   # Later updates: the same command with only "update --scope project".
   git -C "$S/copy" add -A
   scripts/agent-rules-check "$S/copy" "$(git -C "$S/copy" write-tree)"
   ```

   Use `--components agents`: new skills or commands are refused, because the check can't judge them. [`experiments/T-0038/install-architect.sh`](../experiments/T-0038/install-architect.sh) does this for the architect, with the layer it needs at `990b7e2`.
3. Read the result.
   - `PASS` (exit 0): nothing is looser. The report still lists every rule that differs.
   - `FAIL` (exit 1): each `LOOSER` line names the agent, a text that is now allowed or asked, and the rule that decides it. Tighten the project layer and run it again. A layer's rules apply last.
   - `CANNOT JUDGE` (exit 2): the reason is printed. Don't work around it.
4. Commit the generated files in a task branch as usual. Then check what would merge, in another copy outside any repository, from the **main checkout** (after `scripts/agent-git fetch origin`):

   ```bash
   git clone --no-hardlinks --branch <task branch> . "$S/merge"
   scripts/agent-rules-check --base origin/main "$S/merge"
   ```

   Changes under `.opencode/` and `.engineering-team/` are merged by the founder.

What it does: it reads the configuration from committed Git objects, requires the candidate's folder to hold exactly that configuration at every level (an ignored `opencode.json` is refused too), asks a private OpenCode server (throwaway `HOME`, no model, nothing run) with and without tool policies, and searches every pair of rules for a text that got looser. It judges sessions started at the root and in each folder where more configuration loads, including folders under `.opencode/`. It judges standalone copies only: if the base or candidate folder has `opencode.json(c)`, `.opencode`, `.claude` or `.agents` in any folder above it, it exits 2 and names the file, because OpenCode would load that too. So it refuses to run in, or judge, a task worktree. Your home folder and global configuration are noted or left out, not examined. Run with no candidate, the folder you are in must still hold `--base`'s configuration; it skips this repository's linked worktrees and lists them. It refuses what it can't read the way OpenCode would, such as symlinks, plugins, other settings, checkout attributes or changed skills. It says nothing about changes to scripts or instructions, which it lists as not judged or leaves to you.

After changing the check or upgrading OpenCode, run its tests: `scripts/agent-rules-check.live-check` (about 3 minutes; `--mutants`, about 8, also shows that each case fails without the detection it tests).

## CI

`scripts/ci-local` is the single definition of the checks. `.github/workflows/work-check.yml` runs `scripts/ci-local --no-merge` on every push and pull request, on `ubuntu-latest` only (FDN-008). The check name `work-check (ubuntu-latest)` is required on `main`: renaming the job or matrix blocks every merge. Steps:

1. `work-check lint` under the default bash.
2. Every `scripts/*.test.sh` under the default bash.
3. Lint and tests under `/bin/bash` 3.x: opt-in with `CI_LOCAL_BASH32=1` (macOS only), otherwise reported as N/A.
4. `shellcheck scripts/*` (a missing shellcheck is a failure).
5. `work-check contract-diff` against the base. With `--no-merge` the base follows the context: `HEAD^1` for `pull_request` and for `main` (the previous `main`); the merge-base with `origin/main` for any other branch (CI checks out full history for this). The context comes from `GITHUB_EVENT_NAME` and `GITHUB_REF_NAME`, else the checked-out branch; `--context pull_request|main|branch` overrides it.
6. `scripts/deploy-guard` (needs `jq`): the shape of `.github/workflows/deploy.yml`, no other deploy path, the wrangler config refusals and the `spectral-` name prefix.
7. `npm ci --ignore-scripts`, `npm run check`, `npm test` and `npm run test:browser` (Node version from `.nvmrc`; downloads packages and Playwright's Chromium; tests run in local `workerd` and Chromium with no Cloudflare credential).
8. Every `.github/workflows/*.yml` and `*.yaml` file parses as YAML (Ruby's Psych: `ruby -ryaml`, present on macOS and the ubuntu runners). Syntax only: it does not check what GitHub accepts beyond that. N/A if there are no workflow files.

9. `scripts/infra-guard`: the shape of `infra/` and of `.github/workflows/infra.yml`, and no `tofu` or `terraform` in any other workflow.
10. `tofu fmt -check`, `tofu init -backend=false -lockfile=readonly` and `tofu validate` in `infra/` (a missing `tofu` is a failure; `init` downloads the locked provider; no credential). The gate's tests run in step 2.
11. The [review gate](#review-gate), on the PR head (`HEAD^2` of GitHub's merge commit on `pull_request`, else the commit being checked), in a temporary checkout. N/A on `main`, or if no path under `work/tasks/` changed on the branch. Like default mode, it judges committed files only.

Step 7 takes longest, so it starts after step 1 and runs beside steps 2 to 6 (T-0039). Its output is held and printed whole at step 7's place in the log, so a job stopped by its time limit shows none of it. A failure in either lane fails the run.

Steps 9 and 10 are N/A only in a tree with no `infra/versions.tf`, `infra/inventory.json` or `infra.yml`.

Steps 6 and 7 are N/A only in a tree with no `package.json`, `packages/`, `workers/` or `deploy.yml`.

A separate workflow, `.github/workflows/deploy.yml`, deploys pushes to `main` to production (see `workers/api/README.md`). Another, `.github/workflows/infra.yml`, plans, gates and applies `infra/` on pushes to `main` that change it ([`infra/MANUAL.md`](../infra/MANUAL.md)); agents never run `tofu plan` or `apply`.

Without `--no-merge`, it merges `HEAD` into `--base` (default `origin/main`) in a temporary worktree and runs the same steps there. It tests committed changes only and does not fetch. The temporary checkout is removed on success, failure and interrupt; if it cannot be removed, the run fails.
