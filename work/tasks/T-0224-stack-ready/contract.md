---
id: T-0224
title: "Browser test harness: a stack is ready only when its own dev servers answer"
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-017]
risk: standard
---

## Objective
The founder, 2026-12-21: "Fix the test harness port race". On #280, `workers/view/browser-test/log-guard.test.mjs` failed once in CI: the viewer answered 404 without the fixture entry's `x-tried` header (`expected 0 to be greater than 20`). The change did not touch that test, it passed on a re-run and passes locally. The likely cause, not proven: test files run side by side, `startStackOnce` in `workers/view/browser-test/stack.mjs` picks a free port (`freePort` closes it again) and then starts `wrangler dev`; its `ready()` check (`/healthz` answers ok, `/a/000…` answers 404) is also true of another file's stack that took the same port in the gap, and `ready()` can return before this stack's own Wrangler has reported "address already in use". The test then talks to another file's Workers.

## Scope
1. First find out what really happens when two `wrangler dev` processes are given the same `--port` on this machine (the second fails with an address-in-use message, or both bind): run the experiment and write what you saw in the result. Design the fix on that evidence. If the evidence shows the described race cannot happen, stop and say so, with what else could produce a 404 without `x-tried`.
2. Make `startStackOnce` return only when the answers come from the dev servers this stack started, for both the API and the viewer. Prefer the simplest deterministic signal (for example this child's own "Ready on …" line for the port it was given, together with the existing checks); when the port turns out to be someone else's, the existing retry on new ports (`PortTaken`, three tries) applies. No sleeping for a fixed time as the fix.
3. When `log-guard.test.mjs` fails on the `x-tried` line, the failure shows the stack's logs, so that a next occurrence can be diagnosed from CI output.
4. One light test of the main path (AGENTS.md: tooling gets light tests): with `pickPort` making the first choice a port where another server already answers 404 for `/a/…` and ok for `/healthz`, `startStack` does not return that stranger's address. Look at how T-0138 and T-0191 tested the port retry and follow that pattern; keep the added browser-test time under 15 s and say how long it takes.
- Out of scope: `onFreePort` users (they already retry on a bind failure), product code, CI configuration, other tests.

## Binding rules
Tests may use timers; product code is not touched. Treat this as tooling: no new dependencies. Do not weaken or skip any existing test.

## Acceptance criteria
1. The result states the experiment's outcome and how the fix follows from it.
2. The new test fails without the fix and passes with it (show both).
3. `npm run check` passes; browser tests `log-guard`, the file holding the new test, `artifact`, `app-react` and two more files of your choice pass, run together in one command so that stacks start side by side: `npx vitest run --config vitest.browser.config.ts <names>`.

## Budget / stopping condition
About 50 tool steps. Do not use `git stash`. Never run `playwright install` or `npm run test:browser`, never reach the Cloudflare account. Stop only processes you started. Scratch files only under `/tmp/spectral-plane/T-0224/`. Commit on this branch; do not push. Write `result.md` next to this contract and set `status: in-review`.
Review rounds: 0
