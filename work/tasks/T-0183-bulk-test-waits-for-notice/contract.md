---
id: T-0183
title: The bulk actions browser test waits for each action's notice before ticking again
status: in-progress
objective: INIT-003
assignee: executive
reviewer: reviewer
aps: [AP-017]
risk: standard
---

## Objective
CI on pull request #236 (a change to `AGENTS.md` and task records only) failed once in `workers/view/browser-test/bulk-react.test.mjs`, "archives ticked pages after a confirmation…": the click on "Archive…" timed out; the log shows the button disabled, then "element was detached from the DOM". The same code passed on main in #235's run.

Cause, read from the code and matching the log, not reproduced locally (9 local runs passed): `runBulk` in `workers/api/app/src/routes/pages.tsx` reads the list again, and only after that promise resolves frees the bar (`setWorking(false)`) and clears the ticks. The cards therefore show the new state a moment before the ticks are cleared. Each test ended by waiting for the cards, so on a slow runner the next test ticked Alpha and Beta while the previous action's ticks were still held (the bar showed, its buttons disabled), and then lost them to the clearing.

AP-017: a test waits for the event that says the thing happened.

## Scope
- `workers/view/browser-test/bulk-react.test.mjs` only: after each bulk action that is followed by more ticking, wait for the action's notice (`role="status"`), which is shown after the ticks are cleared.
- Out: product code. A person cannot tick within that moment; nothing is changed in `pages.tsx`.

## Acceptance criteria
1. The file passes, run several times in a row.
2. No test is deleted, skipped or weakened; no timer is added.

## Budget / stopping condition
About 15 tool steps.
Review rounds: 1
