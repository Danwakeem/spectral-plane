---
id: T-0199
title: The pins-hold browser test no longer fails when the screen makes no change
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-017]
risk: standard
---

## Objective
The browser test added by T-0193 (`workers/view/browser-test/pins-react.test.mjs`, "keeps every tile and every new pin on screen while pins are still being saved…") failed once on main, in the run after #246 merged: `expected { tiles: 3, cards: Infinity } to deeply equal { tiles: 3, cards: 14 }`, and the phone case after it then timed out waiting for "Pin Alpha" (left over from the first failure). It passed on the pull requests #245 and #246.

Cause as read by the executive (confirm or correct it): the test records the fewest tiles and cards seen by a `MutationObserver` since `arm()`. `arm(floor)` sets `cards: Infinity`, and the value only drops when a DOM mutation fires. When the saves and list reads land without React changing the DOM (which is the behaviour the task wants), no mutation fires and `cards` stays `Infinity`, so the comparison with the real count fails. The product is right; the test's starting value is wrong.

## Scope
- Tests only: `workers/view/browser-test/pins-react.test.mjs`. `arm()` starts from what is on screen at that moment (the current count of cards, and the given or current count of tiles), so "fewest seen" is right whether or not a mutation fires. No assertion is weakened: the test must still fail when a tile or card disappears for a frame.
- Make the phone case after it not depend on the earlier test having finished cleanly, if that is a one-line change (e.g. it unpins what it finds); otherwise leave it and say so.
- No product code. No skipped or loosened test.

## Acceptance criteria
1. The test passes 10 times in a row alone, and fails when the product fix of T-0193 is reverted in `workers/api/app/src/routes/pages.tsx` (check once, with `git checkout origin/main~2 -- <file>` or the commit before T-0193, rebuild, run, then restore and rebuild; leave the tree clean).
2. With the observer made to see no mutation (the case that failed), the assertion still passes: show how you checked.
3. `npm run build:app` then the whole `pins-react` file passes.

## Budget / stopping condition
About 40 tool steps. Stop and report if the cause is something else.
Review rounds: 0
