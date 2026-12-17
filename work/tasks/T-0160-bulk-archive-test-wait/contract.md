---
id: T-0160
title: Browser tests: the bulk archive test waits for the archived link to answer 404
status: done
objective: INIT-003
assignee: executive
reviewer: none
aps: [AP-017]
risk: standard
---

## Objective
CI on pull request #210 (2026-12-16) failed in `workers/view/browser-test/bulk-react.test.mjs`, "archives ticked pages after a confirmation, and restores them from the Archived tab": the archived page's link answered 200 where the test expects 404. #210 does not touch the app or that test. The test read the link's status once, as soon as the cards could no longer be found. Founder rule (2026-12-16): a test that fails from timing is fixed, not just re-run.

## Scope
- `workers/view/browser-test/bulk-react.test.mjs` only: that one check waits for the 404, the way the same file's phone-layout test already does for the same step.
- Out: product code, every other test, what the test protects (an archived page's link stops answering).

## Acceptance criteria
1. The check still fails if the link never answers 404 within 8 s.
2. `npx vitest run --config vitest.browser.config.ts bulk-react` passes.
3. `scripts/work-check lint` passes.

## Budget / stopping condition
About 15 tool steps. Stop if the 200 turns out to be the product serving an archived page after the archive call has answered: that is a take-down defect, not a test fix.
Review rounds: 0
