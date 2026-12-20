---
id: T-0193
title: Pins stay put while they save: quick pins drop no tile, the pinned strip keeps a new pin
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017]
risk: standard
---

## Objective
Two notes from earlier reviews (T-0147 and after), on the founder's backlog, which the founder asked on 2026-12-20 to have picked up:
1. "Quick pins drop a tile": pin two or three pages in quick succession and a tile briefly disappears from the list or the strip, then comes back.
2. "Pinned strip forgets a pin for a moment": pin a page, then open a folder at once on a slow connection: the pin vanishes from the pinned strip until the save lands. Nothing is lost and it corrects itself.

Both are the screen showing an older answer from the server while a newer pin is still being saved.

## Scope
- `workers/api/app/src/routes/pages.tsx`, `components/pinned-strip.tsx`, `components/page-card.tsx` and helpers beside them: what the list and the strip show for pins is the server's answer with every pin or unpin still in flight applied on top, so a tile never disappears and a new pin never vanishes between the press and the save landing, including across a navigation inside the list (opening a folder, changing tab). A refused pin goes back with the existing notice.
- First reproduce each note in a browser (delay the pin request in the test with route interception, or a slow handler) and say in the result what you saw before the change.
- No `useEffect`, no timers (FDN-027). No `/_api/` or capability change.
- This branch sits on the open pull request for T-0188 (Copy link; every tile opens in the app). Leave its changes alone.
- Out: the pin's look on touch screens; pin order rules; the page view.

## Acceptance criteria
1. Three pins pressed with no pause, with the pin request delayed: every tile stays on screen throughout, and the strip ends with all three.
2. Pin, then open a folder before the save lands (request delayed): the strip shows the new pin the whole time.
3. A pin the server refuses returns to unpinned with the notice the screen already uses.
4. One browser test for 1 and 2 together, added to `workers/view/browser-test/pins-react.test.mjs`, at one width, without real waits (the delay is a held request released by the test, not a timer).
5. `npm run lint:react` and `npm run check` pass; `npx vitest run --project workers` passes; `npm run build:app` after the last source change, THEN `pins-react`, `folders-react`, `app-react`, `bulk-react` and `no-sideways-scroll-react` browser files pass (the reviewer runs the whole suite).

## Budget / stopping condition
About 70 tool steps. Stop and report if either note cannot be reproduced (say what you tried), or if the fix needs an effect or a timer.
Review rounds: 0
