---
id: T-0138
title: Browser tests: a taken port no longer fails a test file
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-017]
risk: standard
---

## Objective
CI on pull request #186 failed in `workers/view/browser-test/pins-react.test.mjs` before any test ran: `Address already in use (127.0.0.1:40091)`, then `not ready`. `freePort()` in `workers/view/browser-test/stack.mjs` finds a port by opening and closing a socket; with 34 test files starting their own API and viewer side by side, another process can take the port before Wrangler binds it. The session cannot re-run a CI job, so each such failure waits for the founder.

Make `startStack` survive it.

Read first: `AGENTS.md` (tooling gets a light test on its main path; tests may use timers); `workers/view/browser-test/stack.mjs`.

## Scope
- In `startStack` (and any other helper in `workers/view/browser-test/` that starts a server on a `freePort()` port, such as stand-ins, if they have the same gap): when a Wrangler dev process fails to bind because the address is in use, stop what was started, pick new ports and start again, up to three tries, then fail with the logs as today. The API and the viewer know each other's addresses, so a retry restarts the pair with the new ports, not one alone.
- Detect it from the process itself (its output says "Address already in use", or it exits before ready), not from a fixed wait.
- No change to what any test asserts. No product code.
- A light test of the main path, if it can be done cheaply: hold a port, make the first try use it (an injectable port chooser is fine), and see the stack come up on the second try. If that needs a full Wrangler start it may live in the browser project; keep it to one test.
- Say in `result.md` whether other test projects (`workers`, `view`, `smoke`) have the same gap; do not fix them here.

## Acceptance criteria
1. With the first chosen port taken by another process, `startStack` still returns a working stack.
2. `npm run test:browser` passes in full; `scripts/work-check lint` passes.

## Budget / stopping condition
About 40 tool steps.
Review rounds: 1
