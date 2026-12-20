---
id: T-0189
title: The board template shows when it was last changed from the server's stamp, not from a time the agent writes
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-017]
risk: standard
---

## Objective
Founder, 2026-12-20, looking at the Spectral Plane board at 8:54 PM showing "Updated 09:05 PM": "the time is incorrect again", then "Could we set that from the UI instead so it is always accurate? Also do we need to update the template?"

Cause: the board page shows the `at` field inside the `board` index slot, which is written by whichever agent updates the cards, and an agent can write a wrong time. Every slot in a page's state already carries the server's own stamp of its last change (`slots.<key>.at` beside `value` and `seq`). The executive fixed the founder's own board page (version 23) by showing `s.board.at||idx.at`. The template people copy from Browse (`packages/core/src/templates/board.ts`, about lines 285 and 292: `stamp(idx.at)` and `draw(cards,idx.at,idx.done)`) has the same weakness.

## Scope
- `packages/core/src/templates/board.ts`: the page's script shows the server's stamp of the `board` slot when it has one, falling back to the index's own `at`. This must hold on both shapes the template runs on: a public page (state read from `/s/<linkId>`) and a private copy in the app (state through the app's shim): check what each hands the script, and say in the result what you found. No timers added.
- The "How it works" prompt: unchanged on a public address if a test pins its bytes (T-0158 hashes it); if it can change without breaking that intent, at most one clause saying the page shows the server's time. Prefer leaving it.
- `work/board/page.js`, `work/board/page.html`, `work/board/README.md`: the reference copy of the founder's board gets the same two-line change and the README says version 23 (2026-12-20) and why.
- Out: the state API, the app, any other template.

## Acceptance criteria
1. A copy of the board template whose `board` index holds a wrong `at` (say, an hour ahead) shows the time of the slot's last real change.
2. A state answer with no stamp on the slot still shows the index's `at` (no "Invalid Date", no blank).
3. Both the public and the private-copy shape behave as in 1, or the result says exactly why one cannot and what it shows instead.
4. The existing template tests pass (the workers project and `workers/view/browser-test/browse-react.test.mjs`); one assertion is added where the template's page is already exercised with state, for criterion 1. No new test file.
5. `npm run check` passes; `npx vitest run --project workers` passes; `npm run build:app` then `npx vitest run --config vitest.browser.config.ts workers/view/browser-test/browse-react.test.mjs` passes.

## Budget / stopping condition
About 40 tool steps. Stop and report if the private-copy shape carries no server stamp and getting one would need an API change.
Review rounds: 0
