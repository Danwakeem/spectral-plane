---
id: T-0191
title: Browser tests that start their own servers survive a taken port; the bulk test's phone case waits for its notice
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-017]
risk: standard
---

## Objective
CI on pull request #237 (2026-12-20, a record-only change) failed once in `browser-tests`: `workers/view/browser-test/sizing.test.mjs` never started, `MiniflareCoreError [ERR_ADDRESS_IN_USE]: Address already in use`. The founder had to re-run the job. Cause: `freePort()` (`workers/view/browser-test/stack.mjs`) binds port 0, reads the number, closes, and the test binds that number a moment later; another process can take it in between. `startStack` already retries on this (T-0138), but the older files that start their own servers through `startWorkers` (`workers/view/test/workers.mjs`) and their own `node:http` servers do not: `comments`, `images`, `isolation`, `state`, `chat-preview`, `save-comment`, `profiles`, `sizing`, `fetched-image`, and any other caller of `freePort` outside `startStack`.

Also, from T-0183's review: the phone case of `workers/view/browser-test/bulk-react.test.mjs` has one more spot with the race T-0183 fixed elsewhere (it re-ticks before the notice "2 pages made public." has appeared).

AP-017: tooling gets a light fix on its main path; no tests of tests.

## Scope
- One shared remedy for the older files, in the helper(s) rather than nine copies: a taken port at start-up (the `ERR_ADDRESS_IN_USE` / "Address already in use" failure, from Miniflare or from `server.listen`) is retried on new ports, up to three tries, as `startStack` does; or the servers bind port 0 themselves and report the port they got, where that is simple. The worker picks; the result says which and why.
- `bulk-react.test.mjs`, phone case: `await finished("2 pages made public.")` (the helper T-0183 added) before the re-tick.
- No product code. No timers used to hide a race (waits are on an event or a state). No test skipped, disabled or loosened.
- Out: the cloud session's older Chromium; the one-off phone timeout of `app-comment-write-react`.

## Acceptance criteria
1. Every caller of `freePort` outside `startStack` either retries on a taken port or no longer has the gap; the result lists each file and which.
2. Shown once by hand: with a port deliberately held by another listener at the moment a file's server would bind it (a scratch harness that makes `freePort`/the picker return a held port on the first try), the file starts on the second try. Described in the result; no permanent test of it.
3. The whole browser suite passes here (`npm run build:app`, then `npx vitest run --config vitest.browser.config.ts`), run twice; report both counts. Known here: the phone case of `app-comment-write-react` sometimes times out at sign-in in this session's older Chromium on main too.
4. `npx vitest run --project view` passes (it shares `workers/view/test/workers.mjs`).
5. CI time does not grow by more than a few seconds (no added waits on the passing path).

## Budget / stopping condition
About 60 tool steps. Stop and report if the collision turns out to come from somewhere other than the pick-then-bind gap.
Review rounds: 0
