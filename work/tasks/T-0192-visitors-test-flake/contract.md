---
id: T-0192
title: The visitors browser test does not fail under load
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-017]
risk: standard
---

## Objective
On 2026-12-20 `workers/view/browser-test/visitors-react.test.mjs` failed in whole-suite runs by five different agents in the shared review container (2 or 3 cases each time: the menu's "Let visitors change data" write had not shown up in D1 when the test looked) and passed 4/4 every time it was run alone. One worker measured it failing 1 run in 4 on main. A reviewer read the cause as the test's polls using vitest's default 1 s `expect.poll` timeout. It has not failed in CI yet; a failure there costs the founder a manual re-run.

AP-017: tooling gets a light fix on its main path. No tests of tests.

## Scope
- Find the cause by reading the test and reproducing it (run the file while another copy of the whole suite, or a CPU load, runs beside it). If it is the 1 s poll, wait instead on what says the write happened: the request's response, the notice the screen shows (`role="status"`), or a poll with the timeout the file's other waits use. If the cause is something else, fix that and say what it was.
- Only this test file and, if needed, a shared helper. No product code. No test skipped, disabled or loosened: every assertion still checks what it checked.
- Out: other files seen failing under load tonight (`isolation`, `images`, `account`): list in the result what you saw of them if you see anything, change nothing.

## Acceptance criteria
1. The cause is named in the result with the evidence (a failing run under load before the change, with the failing line).
2. After the change the file passes 10 times in a row under the same load that made it fail.
3. Run alone it takes no longer than before, within a second.
4. `npm run build:app`, then the file alone, then the whole browser suite once: counts reported.

## Budget / stopping condition
About 50 tool steps. Stop and report if the failure turns out to be a real race in the product (a write acknowledged before it is stored): that is a product bug, not a test fix.
Review rounds: 0
