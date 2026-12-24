---
id: T-0261
title: "No outcome message while a list is re-read, on three more screens; the deploy guard refuses otlp and logfwdr"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-017]
risk: standard
---

# T-0261: the message race on three more screens; two more log-export bindings refused

## Objective

Two follow-ups from reviews, both wanted before the in-app assistant makes its first real call (B4).

1. T-0258 fixed a display race on the Account page: an action's outcome message was drawn while the list was still being re-read, so for a moment the screen said "removed" above a list that still showed the row. Its reviewer found the same pattern in `workers/api/app/src/routes/access.tsx` (it speaks about keys, so do it first), `routes/pages.tsx` and `routes/page-comments.tsx`. Display only: the server has already done or refused the action.
2. T-0256 made `scripts/deploy-guard` refuse log export (`tail_consumers`, `streaming_tail_consumers`, `logpush`, `unsafe`). Two bindings were missed: `otlp` (the Agents SDK can send traces holding messages and tool arguments through it) and `logfwdr`. Logs must not leave Workers Logs without a founder decision.

## Scope

1. Read `routes/account.tsx` as it is after T-0258 and its browser test's method (hold the re-read, assert the stale row is already gone when the message shows). Apply the same rule on the three screens: no outcome message is drawn while the fetcher or loader that re-reads the list is still loading. No `useEffect`, no timers (FDN-027). Do not change what the messages say, or any server behaviour.
2. For each of the three screens first show the race exists (hold the re-read in a browser test, as T-0258 did); fix only where it does, and say in `result.md` where it does not. One browser test for the Access screen (keys: critical); for the other two, add an assertion to an existing browser test of that screen if one covers the action, otherwise none (AGENTS.md: one browser test per screen's main path).
3. `scripts/deploy-guard` + its test: refuse an `otlp` key or binding and `logfwdr` in either Wrangler config, at the top level and under `env`, in the spellings the guard's other log-export rules cover. Check Cloudflare's Wrangler configuration documentation today for how each is written (key names, binding types) and mark what was not read as not verified. The guard's message for a changed `observability` block should name where to change the expected value (the reviewer's note on T-0256).
4. `infra/MANUAL.md` "Logs stay in Workers Logs": add the two names.

Out of scope: the bulk pin follow-ups; any change to logging itself; a future-date check on `compatibility_date`.

## Acceptance criteria

1. On each screen where the race existed: the new or extended browser test fails on the old code and passes on the new, with the re-read held.
2. `npm run lint:react`, `npm run check`, the workers project, and the browser tests of the three screens pass. No existing assertion changed.
3. `scripts/deploy-guard` passes on the real configs; `bash scripts/deploy-guard.test.sh` passes with new failing cases for `otlp` and `logfwdr` (top level and under `env`).
4. `result.md` lists what was verified against documentation and what was not.

## Budget / stopping condition

Stop and report if fixing a screen needs an effect or a timer, or if the Wrangler documentation shows `otlp` export can be turned on somewhere the guard cannot see (for example a dashboard setting): say where, do not guess.

Amended by the executive: a third round, for B3 found in round 2.
Review rounds: 3
