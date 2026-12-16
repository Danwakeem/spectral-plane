---
id: T-0159
title: The smoke checks a visitor's change on a standing page with the setting on
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-017]
risk: standard
---

## Objective
Since T-0148 a visitor may change a page's data only when the page's owner turned "visitors can change data" on, and only a signed-in owner in the app can turn it on. The smoke makes its own page with a key, so it can only check the setting off (a guest change is refused). T-0148's review noted: "There is no production check for the setting turned on… a standing page that the founder sets up after the deploy." The founder agreed to a standing page (2026-12-16). Let the smoke check the "on" path against a page the founder set up once, without putting that page's link in this public repository.

## Scope
- `scripts/smoke`: one new step, run only when the environment gives a standing page's link id (name it `SMOKE_STANDING_LINK`; the value is the link id alone, validated as `[A-Za-z0-9_-]+` before use and never printed). The step: a guest read of `/s/<link>` says `visitorsCanChange: true`; a guest change to one fixed slot (key `smoke`, a small value that differs per run, with the read's `baseSeq`) is accepted; a second guest read shows that value marked as a guest's. When the variable is absent the step prints one line that it was skipped and the smoke's result is unchanged. A set variable whose page reads as unknown or with the setting off is a failure (the standing page was archived or the box unticked: someone should know).
- `.github/workflows/deploy.yml`: pass the repository secret `SMOKE_STANDING_LINK` to the smoke step's environment, the same way `E2E_PUBLISH_KEY` is passed. No other workflow change.
- `workers/api/smoke-test/smoke.test.mjs`: the step's line in the passing case, the skipped case, and one failing case (the setting reads off), per the fault-table pattern.
- Docs: `infra/MANUAL.md` (or where deploy secrets are listed) gets the founder's one-time steps: make or pick a public page, tick "visitors can change data" in the app, add the page's link id as the repository secret `SMOKE_STANDING_LINK`; and what a failure of the step means. `workers/api/README.md` only if it lists smoke steps.
- Out of scope: creating the page or the secret (the founder does both); any product code.

## Acceptance criteria
1. With the variable set to a page with the setting on (the smoke test's stand-in), the step passes and the smoke ends `smoke: PASS`; with it unset the smoke passes and says the step was skipped; with the setting off the smoke fails naming this step.
2. The link id never appears in the smoke's output, in the repository or in a task record.
3. `npx vitest run --project smoke`, `bash scripts/smoke.test.sh` if it exists, `shellcheck scripts/smoke` and `scripts/work-check lint` pass; the step adds under 3 s to the smoke.

## Budget / stopping condition
About 35 tool steps. Stop and report if the step cannot be done with bash, POSIX utilities, curl as the smoke already uses it, and `jq`.
Review rounds: 2
