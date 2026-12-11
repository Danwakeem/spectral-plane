---
id: T-0047
title: Let a published page read and change its own state (R-0007 Task S2)
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-014, AP-017]
risk: boundary
---

## Objective
A page published on speck.page can read the slots an agent created for it and change their values, so that a guest's click (a wish taken, an answer chosen) is kept and seen by the next visitor and by the agent. This is the second slice of shared state (R-0007, accepted by the founder on 2026-12-11; T-0044 built the first).

## Scope
- Build R-0007 Task S2 as designed: read `docs/research/R-0007-shared-state-design.md` §4 (all of it), §5 (the boundary: CSP and what a guest may do), §6 (the example for tool descriptions), §9 (flags) and §11 "Task S2". Read T-0044's code first: `packages/core/src/capabilities.ts` (`setState`, `readState`), `workers/api/src/state.ts`, `store.ts`.
- `viewState` and `writeState` in `packages/core` (AP-009: the only place that validates and authorizes). Two methods on the private entrypoint (`workers/api/src/view.ts`). `GET` and `POST /s/<linkId>` on the viewer (`workers/view/src/index.ts`). The CSP's `connect-src 'none'` becomes `connect-src https://speck.page/s/`, in the header constants, the tests and `scripts/smoke` together. Browser tests. The short example in the tool descriptions of `publish_artifact` and `set_state`. Docs in both Worker READMEs.
- Guest rules (decisions 2 and 5): a guest may read slots and change the value of a slot an agent created; never create or remove one; limits of T-0044 apply; at most 200 guest changes a page a day, which an agent's changes neither count toward nor are limited by. Changes by a guest are recorded as `guest`.
- Guest writes are behind the existing flag `spectral-state` (now on for `e2e` only), failing closed. For a guest the flag is asked with the identity the design names; if the design does not settle how the smoke turns guest writes on, stop and report the options. Authorization, validation, limits and what a taken-down link answers are never behind the flag.
- Out: the inbox and the wish list pages (Task S3 and after), `wait_for_state`, browser notifications, any new Cloudflare resource (AP-014: D1 only; an add-only migration if you need one).
- AP-003: `/s/` follows `/a/` and `/i/` in the viewer (raw-path matching, fixed header set); the capabilities follow `setState`/`readState`.
- Run every vitest project the change can reach (`workers`, `view`, `smoke`) and `npm run test:browser` before you report, and say which you ran with their counts. If you cannot run one, say so in the first line of your result.

## Acceptance criteria
1. In Chromium, a published page reads its slots, changes one and shows the new value. A second browser sees the change after a reload.
2. In Chromium, two pages loaded at the same time change the same slot: one succeeds, the other is told it changed.
3. After a take-down, `GET` and `POST /s/<linkId>` answer exactly as for a link that never existed, with the flag on or off. After a put-back, the state is there again.
4. The isolation browser test shows that a page still can't reach `/a/…`, the API, or another origin, and that `/s/` requests carry no cookie. If a browser other than Chromium is cheap to add to that test, add it; if not, say so in the result.
5. A guest can't create or remove a slot, exceed a limit, or make more than 200 changes a day on a page; an agent's changes don't use up that limit. Every `/s/` answer has the full header set, is JSON and is never a redirect. Encoded paths such as `/s%2F<id>` and `/s/..%2Fa%2F<id>` get the usual `404`, and a body over the cap is refused.
6. `scripts/smoke` gains steps that prove, on speck.page, that a page's state is read and changed through `/s/`, with a passing and a failing case in `workers/api/smoke-test/smoke.test.mjs`. (The executive verifies the deploy log after merge.)

## Threat model
- **What is new:** the public viewer accepts writes for the first time, from anyone holding a page's link, and published pages (untrusted HTML in a sandbox) may now make requests to one path, `https://speck.page/s/`.
- **Publish keys:** `/s/` takes no key and must never act with one. A guest write must not reach any capability other than changing an existing slot's value.
- **Take-down:** a taken-down link must answer `/s/` exactly as a link that never existed, for reads and writes, and no write may land between the check and the write (one statement or one `batch()`).
- **What the viewer serves:** a value is data, served as JSON with `nosniff` and the full header set, never as HTML. The wider `connect-src` must not let a page reach `/a/`, `/i/`, the API, or any other origin, and `/s/` requests carry no cookie.
- **Abuse:** anyone with the link can fill slots with text up to the limits and use up the day's 200 guest changes. Accepted at this stage (decision 5); the limits and the flag are the controls.
- **The reviewer checks:** each line above against the built system, with the browser tests and by reading the viewer's routing and the capability.

## Budget / stopping condition
About 120 tool steps. If the design leaves a choice open that changes what a caller or a guest sees, or the CSP change cannot be made as narrow as designed, stop and report the options.
Review rounds: 2
