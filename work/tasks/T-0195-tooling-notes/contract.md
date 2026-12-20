---
id: T-0195
title: Tooling notes from the backlog: smoke wording, deploy-guard expansions, screenshot rule test, many-pins scroll case, reviewer scratch
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-017, AP-025]
risk: standard
---

## Objective
Five small notes on the founder's backlog, which the founder asked on 2026-12-20 to have picked up. Tests and repository tooling only; no product behaviour changes.

## Scope
1. `scripts/smoke`: its "IMAGE_SHRINK is off" wording is stale. Read `workers/api/src/images.ts` and the smoke step, and make the words say what the step checks today. No change to what is checked.
2. `scripts/deploy-guard`: it pins the page security policy; also pin the image, sdk and state expansions of that policy (the forms `packages/core/src/preview-policy.ts` and the viewer produce when a page uses pictures, the SDK or saved state), so a deploy whose policy widens in one of those forms is refused. Add the main-path line to its `scripts/deploy-guard.test.sh`.
3. One workers test that a revise passes the one-screenshot-per-published-version rule (`workers/api/src/screenshot.ts`, `SCREENSHOT_CAP` in `capabilities.ts`): a revise of a page gets its own screenshot counted once, using `workers/api/test/browser-standin.ts`. Never call Browser Run.
4. `workers/view/browser-test/no-sideways-scroll-react.test.mjs`: add a case with many pins (enough to overflow the strip at phone width) and check there is no sideways scroll of the page.
5. `scripts/clean-scratch`: accept `T-NNNN-review` as a name under the same rules as `T-NNNN` (reviewers were told to use such folders and the script refuses them), with a line in `scripts/clean-scratch.test.sh`. Nothing else about what it may remove changes: it still removes only `$TMPDIR/spectral-plane/<that name>`.
- Bash for scripts (bash 5, POSIX utilities, git, jq). Do not change `AGENTS.md`, `.opencode/**`, `opencode.jsonc`, `.claude/**`, CI workflows or `infra/`.
- If one item turns out to be already true or not doable without a product change, say so in the result and do the others.

## Acceptance criteria
1. Each of the five items is done or explained, with the file and the check that shows it.
2. `bash scripts/deploy-guard.test.sh`, `bash scripts/clean-scratch.test.sh` and `npx vitest run --project smoke` pass; `npx vitest run --project workers` passes; after `npm run build:app`, the `no-sideways-scroll-react` browser file passes.
3. The deploy guard still passes on the repository as it is (`scripts/deploy-guard` run the way CI runs it).
4. No Browser Run call, no new dependency, no product code change.

## Budget / stopping condition
About 80 tool steps. Stop and report if the deploy guard change would refuse the current production configuration.
Review rounds: 0
