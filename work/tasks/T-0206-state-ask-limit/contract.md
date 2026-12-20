---
id: T-0206
title: Slow down a page that asks the app for its data in a loop
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: standard
---

## Objective
A reviewer note from T-0157: a page shown in the app's frame can make the app call `/_api/pages/<id>/state` (read) and `/_api/pages/state` (write) in a tight loop through the state bridge. It reaches only its own page, but it is unthrottled. Give the bridge a limit, so a looping page stops costing requests, while a page that reads and writes at a human or polling pace notices nothing.

## Scope
1. In the app (`workers/api/app/src/lib/state-bridge.ts`, called from `workers/api/app/src/lib/comment-view.ts`), count the asks one open page view has answered. Allow at most 120 asks in any 60 seconds for one page view (reads and writes together). An ask over the limit is answered at once, with no request to the server, as status 429 and a body in the shape the other failures use: `{"error":{"code":"rate_limited","message":…}}`, the message saying in plain words that the page asked too often and to wait a moment. Asks become possible again as the window moves on.
2. No timer (FDN-027): compute the window from the clock (`performance.now()` or `Date.now()`) at each ask. No `useEffect`. Keep the count per page view (it starts again when another page is opened or the view is remounted), not global and not stored.
3. Make the counting a small pure function or object that takes the time as an argument, so it is tested without waiting.
4. Document the limit where `workers/api/README.md` describes the app's page view reading and writing state (one or two sentences).
- Out of scope: any server-side limit, the public viewer's `/s/` route, the guests' daily limit, the chat preview.

## Acceptance criteria
1. A page in the app's frame that fetches its state 121 times at once gets 120 answers from the server path and a 429 `rate_limited` for the next; the app made no request for the refused ask.
2. After the window has moved on, asks are answered again (shown with the pure counter and a given time, not by waiting).
3. A normal page (the existing `page-state-react` browser test and the board) behaves as before; existing tests pass unchanged.
4. Tests: the counter's rules in the cheapest place that runs app library code today (look at how `state-bridge.ts` or other `lib/` code is already tested; if only through the browser tests, add one case to `workers/view/browser-test/page-state-react.test.mjs` that loops and sees the 429, and keep it under a few seconds). `npm run check`, `npm run lint:react`, `npm run build:app` pass.

## Budget / stopping condition
About 50 tool steps. If the limit cannot be done without a timer or an effect, stop and report. Do not use `git stash`. Never run `playwright install`; run browser files with `npx vitest run --config vitest.browser.config.ts <file>`, one run at a time.
Review rounds: 0
