---
id: T-0173
title: Find why the comment-writing browser test timed out once on main, and fix the cause
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-017]
risk: standard
---

## Objective
On main, the CI run for the merge of pull request #214 (2026-12-17) failed once in `browser-tests`: `workers/view/browser-test/app-comment-write-react.test.mjs`, the phone-width case, timed out waiting for the "Whole page" button. It has passed on every run since. A test that fails one run in twenty will one day block a deploy, and "flake" is not a cause.

## Scope
- Read the test and the code it drives (the comment view in `workers/api/app/src/`, `workers/api/src/page-comments-lib.js`) and find a real ordering or readiness cause: something the test clicks or waits for before the app guarantees it. Use the failed run's log if `gh api` can still read it (find the `work-check` run on main for the #214 merge commit); try to reproduce by running the one file repeatedly.
- If the cause is in the test (it acts before a state the app signals), fix the test to wait for that state. If the cause is in the product (the button can be missing or unclickable for a real person at phone width), fix the product, within FDN-027 (no `useEffect`, no timers).
- Never raise a timeout, add a retry, add a sleep, or skip the case.
- If no cause can be shown, change nothing in the test or product: write what was ruled out and what to capture next time, and stop.
- Out: other tests, new features.

## Acceptance criteria
1. result.md names the cause with evidence (a reproduction, or a code path that shows the race), or says plainly that none was found and lists what was ruled out.
2. If something was changed: the file passes 20 runs in a row locally (`npx vitest run --config vitest.browser.config.ts app-comment-write-react`), `npm run lint:react` passes, and `npx vitest run --project workers` passes if product code changed. Note that this session's Chromium is older than CI's; CI is the real check.
3. `scripts/work-check lint` passes.

## Budget / stopping condition
About 60 tool steps. Stop and report rather than guess.
Review rounds: 1
