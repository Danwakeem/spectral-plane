---
task: T-0155
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: bce92d95e0d2a2679d8e9f8cdac907d1c5a9e53e
verdict: pass-with-notes
---

# T-0155 verification

One review round, risk `standard`.

- **The review** was done on 09b3e91 (branch `t-0155`).
- **The final record is bce92d9** (branch `t-0155-final`). It is one commit on origin/main 771a1d6.
  - `git diff 09b3e91 HEAD -- .github work/README.md work/tasks/T-0155-ci-two-jobs` is empty.
  - `git diff origin/main...HEAD --stat` lists only `.github/workflows/work-check.yml`, `work/README.md` and the task's `contract.md` and `result.md`. No product or test file changed.

I changed no tracked file; the only change in the worktree is this file.

## How the workflow was read

I read `.github/workflows/work-check.yml` the way GitHub Actions evaluates it, and compared it step by step with `git show origin/main:.github/workflows/work-check.yml`.

- **The gate is at least as strict as before.**
  - `work-check` has `needs: [checks, browser-tests]` and `if: always()`, so it runs, and is never skipped, whether a dependency failed, was cancelled, was skipped or timed out.
  - Its only step sets `CHECKS: ${{ needs.checks.result }}` and `BROWSER: ${{ needs.browser-tests.result }}`. The last command is `[ "$CHECKS" = success ] && [ "$BROWSER" = success ]`, so any result other than `success` fails the job.
  - The job id and the one-entry matrix `os: [ubuntu-latest]` keep the check name `work-check (ubuntu-latest)`. No other job has that name, and no job or step has `continue-on-error`.
- **The deviation from the contract is right.** Keeping the name on the first job would have let the required check go green while the browser job was red or still running. The contract's alternative, "a last small job that needs both", is what was done. No repository setting needs to change.
- **Every old step still runs.**
  - `checks` keeps 16 of the old 17 steps, in order. The missing one is "Browser tests". The job keeps `fetch-depth: 0`, `.nvmrc`, the tofu install, and the start and collection of the script tests (the collection's `if:` is unchanged).
  - `browser-tests` runs checkout, Node, `npm ci`, `npm run build:app` and `npm run test:browser`. That is all it needs: `test:browser` installs Chromium itself, `vitest.browser.config.ts` has no global setup, and `browser-test/stack.mjs` needs only the built app, wrangler and the migrations.
- **Events, concurrency, permissions and pins are unchanged.** The review-gate step keeps `if: github.event_name == 'pull_request'`.
- **Deploy.** `deploy.yml` triggers on `push` to main and does not wait for this workflow: there is no `workflow_run` and no check lookup. Nothing in `scripts/`, `.opencode/` or `.claude/` reads check runs or job names. `infra.yml` has no job of that name.
- **The merge rule still works.** The executive's rule, "`work-check (ubuntu-latest)` is `completed success` on the PR head", is still sufficient: that check succeeds only when both other jobs succeeded in the same run.

## Criteria

1. **Two jobs at the same time, both pass, run under 7 minutes: not yet measurable.** The job and run times can only be measured on the pull request's first run. Before merging, the executive will confirm that all three jobs (`checks`, `browser-tests`, `work-check`) passed and that the run took under 7 minutes. The times go into the next records change: this record cannot be edited after the run without invalidating `reviewed_head`.
2. **A failing browser test fails the run: pass, by structure.** A red `browser-tests` job makes `needs.browser-tests.result` something other than `success`, so `work-check` exits 1. The "Workflow YAML" parse passes locally for all three workflow files. `actionlint` is not installed here (no binary, not in `node_modules`), so it was not run.
3. **Nothing that gated a merge or deploy stops doing so: pass.** I checked every place named in `result.md` (above).
4. **Repository checks pass, no product or test file changed: pass.** On this worktree, these pass: `scripts/work-check lint`, `shellcheck scripts/*`, `scripts/deploy-guard`, `scripts/infra-guard`, and the YAML parse of `.github/workflows/*.yml`.

`work/README.md`'s CI section is accurate, and line 57 (required check `work-check (ubuntu-latest)`) is still true.

## Notes (not blocking)

- **A red check on cancelled runs.** With `always()`, a run cancelled by a newer push still runs `work-check`, which then reports failure, not "cancelled", on the superseded commit. This is safer than `!cancelled()`, which would leave a skipped check, and a skipped required check counts as passing. One line in `work/README.md` would stop anyone reading it as a real failure.
- **Founder check.** The founder should confirm once in branch protection that the required list is exactly `work-check (ubuntu-latest)`, as `result.md` says.
- **The first real run is the expression check.** Without `actionlint`, a mistake in a `needs.*` expression would show up there as a red gate, not a false green.
