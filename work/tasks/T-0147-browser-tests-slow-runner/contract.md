---
id: T-0147
title: Browser tests: find why the pins and stay-signed-in tests fail on a slow runner
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-017]
risk: standard
---

## Objective
CI on pull request #193 (2026-12-16) failed in two browser test files its diff did not touch; the same tree passed on `main` and on #192. Find the cause in the tests or the product and fix it, so a slow runner no longer fails them.

The failures (full log: `/tmp/spectral-plane/T-0147/ci193.log`):
- `workers/view/browser-test/pins-react.test.mjs`: "puts the pin back and says so when the write fails" (`count` expected 0, got 1, line 310), "an archived page leaves the section and returns when restored" (8 s wait for the "Beta" tile), "works on a phone…" (expected 2, got 5). The three run one after another; the six before them and the one after passed.
- `workers/view/browser-test/stay-signed-in.test.mjs`: "the app's nav bar is where the skeleton's was, at phone size in light" (line 210: the waiting page's bar measured `x 8, y 50, 374 × 256.9` where the others measured `0, 0, 390 × 56`, which looks like the bar measured before its styles applied or a different element), and "the first nav link is where the skeleton's was, at wide size in dark, with the fonts blocked" (line 251: 185 px apart). The same tests passed in the other size, theme and font variants in the same run.

Read first: `AGENTS.md` (FDN-027: no timer to hide a race; tests may use timers but should wait for the state that says the thing happened); the two test files; `workers/view/browser-test/stack.mjs`.

## Scope
- Reproduce. Run the two files under load (for example with the CPU held busy by other processes, or Playwright's CPU throttling through a CDP session, or many repeats) until the failures show, and say in `result.md` how.
- For each failing test, name the cause: what the test measured or counted too early, or which state leaked from the test before it (the three pins failures in a row suggest one test leaving a pin or a routed request behind for the next), or a real product race (if a person on a slow phone could see it, it is a product bug: say so).
- Fix the cause: wait for the state that says the thing happened, isolate what leaked, or fix the product. Do not raise a timeout as the fix, do not add retries, do not skip or weaken an assertion. If a fix needs a product change outside the React app's Pages route and the sign-in pages, stop and report.
- Show the same load run passing after the fix (at least 10 repeats of the two files under the load that failed before).

## Acceptance criteria
1. `result.md` names the cause of each of the five failures with the evidence.
2. Under the load that reproduced them, the two files pass 10 times in a row after the fix.
3. No timeout raised, no retry added, no assertion removed or weakened.
4. `npm run lint:react`, `npm run check`, `npm run test:browser`, `scripts/work-check lint` pass.

## Budget / stopping condition
About 60 tool steps. If the failures cannot be reproduced in about 25 steps, stop and report what was tried and what the log alone shows.
Review rounds: 1
