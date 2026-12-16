# T-0155 result

## What changed

`.github/workflows/work-check.yml` now has three jobs. Only the workflow and `work/README.md` (the "CI" section and the outage note) changed; no product or test file.

| Job | Check name | What it does |
| --- | --- | --- |
| `checks` | `checks` | Every step of the old job, in the same order, except "Browser tests". 15-minute timeout. |
| `browser-tests` | `browser-tests` | checkout, Node, `npm ci`, `npm run build:app`, `npm run test:browser`. 15-minute timeout. Starts at once, beside `checks`. |
| `work-check` | `work-check (ubuntu-latest)` | `needs` both, `if: always()`, and fails unless both results are `success`. Same id and one-entry matrix as the old job, so the check keeps its name. |

Concurrency group and the pinned actions are unchanged. The workflow-level concurrency stays, so a newer push still cancels the run; a cancelled job counts as not passed in `work-check`.

### A deviation from the contract, on purpose

The contract said to keep the *first job's* name. I kept the *check name* instead and moved it to the last job. Reason: a required-check list that names `work-check (ubuntu-latest)` would, if that name stayed on the first job, go green while the browser job was still running or red. With the name on the job that needs both, the gate stays as strict as today and **no repository setting has to change** (the contract's stop condition). The cost is one extra job of a few seconds.

## Where a merge or deploy depends on this workflow

- `.github/workflows/deploy.yml`: triggers on `push` to `main` and does **not** wait for work-check (no `workflow_run`, no check lookup; `scripts/deploy-guard` forbids `workflow_run`). It only runs `deploy-guard` and `deploy-preflight` itself. So the gate for a deploy is the merge gate: a commit reaches `main` only through a PR that passed the required check. Nothing to change here, and the deploy's own steps are out of scope.
- `scripts/deploy-guard`: only checks workflow shape (forbidden words such as `environment`, `wrangler`, `secrets`, `workflow_run`, `pull_request_target`, and no folded strings or escapes in other workflows). It reads no check runs or job names. It passes on the new file.
- `scripts/work-check`, `scripts/*` generally: no code reads check runs or job logs by name (grep for `check-runs`, `check_runs`, `Browser tests`, `work-check (` found only docs and tests that name the string, not callers).
- `work/README.md`: outage procedure (line 57) and rule "both required checks" name `work-check (ubuntu-latest)`; both stay true. Updated the CI section to describe three jobs. `gh pr checks` and `gh run view --log-failed` (Delivery step 4) still work and now also list `checks` and `browser-tests`.
- `.opencode/agents/executive.md`, `worker.md`, `.claude/commands/team-resume.md`: read for mentions of the check name or of waiting on CI; none names a job or step that moved. No edit needed. `AGENTS.md`: no wording change proposed.

## What the founder must check in repository settings

Nothing is required: the required check list already names `work-check (ubuntu-latest)`, and that is now the job that carries both results. Branch protection could not be read from here (403), so confirm once that the list still says exactly `work-check (ubuntu-latest)`. Do **not** add `checks` or `browser-tests` as required: not needed, and a required check that a skipped workflow never reports blocks merges. Do not rename the third job.

## Acceptance criteria

1. Times: **to be filled in from the first run on the pull request** (jobs `checks`, `browser-tests`, `work-check`, and the whole run).
   Expected, from PR #203's log (7 min 46 s total; Tests 177 s, Browser tests 238 s): `checks` is the old run minus the browser step, about 3 min 50 s to 4 min; `browser-tests` is about 15 s of set-up (checkout, Node, `npm ci` about 8 s, build about 1 s) plus about 238 s (the tests plus Chromium download) or about 4 min 15 s; `work-check` adds about 5 to 15 s of start-up. Expected run: about 4.5 to 5 minutes, under the 7-minute target. The risk is two jobs on separate runners each doing `npm ci`; this is already counted above.
2. A failing browser test fails the `browser-tests` job, so `work-check`'s `needs.browser-tests.result` is not `success` and its last command exits 1; the run and the required check fail. `if: always()` makes sure a failed, cancelled or skipped dependency cannot leave `work-check` skipped (a skipped required check would show as passing). Not run on GitHub from here. Locally: the "Workflow YAML" command from the workflow (ruby `YAML.parse_stream` over `.github/workflows/*.yml`) passes for all three files; `actionlint` is not installed here.
3. Each place checked is listed above; none depended on the browser step by name.
4. Run locally on this branch: `scripts/work-check lint`, `shellcheck scripts/*`, `scripts/deploy-guard`, `scripts/infra-guard` and the workflow YAML check (results in the final report of the worker; all passed). No product or test file changed.

## Not done / suggestions

- The times in criterion 1 and a real red-browser-job run were not possible from here.
- Suggestion: if the run is still longer than wanted, `comments.test.mjs` (127 s) is the long pole of `browser-tests`; sharding it is out of scope here.

## Measured on the pull request (executive, 2026-12-16)
- First run of the new workflow, on pull request #205: `checks` 3 min 58 s and `browser-tests` 3 min 54 s at the same time, `work-check (ubuntu-latest)` 4 s after both; the whole run took 4 min 8 s. All three jobs passed. The run before this change (pull request #203) took 7 min 46 s.
- The deploy of the merge passed its smoke.
