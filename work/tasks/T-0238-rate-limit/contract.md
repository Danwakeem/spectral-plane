---
id: T-0238
title: "A request rate limit per key, agent and session"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017, AP-025]
risk: boundary
---

## Objective
The founder (2026-12-23) read Cloudflare's "Defending against AI-powered cyber attacks" and asked whether we are covered; then: "Write the rate limit and abuse alert tasks". The gap: we have daily counts and size limits (`ACCOUNT_LIMITS`, `SCREENSHOT_CAP`, visitors' changes, a limit per open page view), but nothing slows a stolen publish key, an allowed agent or a session that hammers the API, and nothing slows guesses at a key or a link. The article's main advice is to count by identity (the token), not by IP address, and to cap sustained reading. This task adds that limit.

## Scope
1. **Decide the counter, from the documentation read today** (mark each fact verified with its source): Cloudflare's Workers Rate Limiting binding (is it on Workers Free, does it charge, its periods and accuracy, how it is declared, whether `scripts/deploy-guard` and `infra/` need a change, and whether adding it creates a resource or can cost money: if it can, **stop and report**, AP-025) against a counter of our own in D1 (writes per request against the D1 free allowance: say the numbers). Recommend one in `result.md` before building; build it only if it is free and needs no founder action. Tests never call a Cloudflare service that could charge: a stand-in, as `workers/api/test/browser-standin.ts` is for Browser Run.
2. **Who is counted.** Each credential by its own identity, never the secret itself as a key (use the key id, the agent grant id, the session id): publish keys and account keys on `/v1` and `/mcp`, allowed agents on `/mcp`, sessions on `/_api/`. Requests with **no valid credential** (a wrong key, an unknown link id on the viewer's reads that hit storage, sign-in attempts) are counted by the client address Cloudflare reports, as the only thing there is.
3. **The limits**, in one place in the core next to `ACCOUNT_LIMITS` (AP-009), with the numbers argued from real use (an agent publishing and revising a page with pictures; the app loading a Pages list; the board page reading and writing state; `scripts/smoke`, which must pass with room to spare): a short window that stops a burst, and a long window that stops slow sustained reading; tighter for unauthenticated failures. The viewer's public page reads on `speck.page` are not limited here (they are cached and cheap; say what protects them).
4. **The answer** when limited: `429 limit_reached` in the existing error shape with `Retry-After`, the same over HTTP and MCP, and in the app a plain sentence where the screen already shows the core's refusals. No oracle: a limited request says nothing about whether the key or link exists.
5. **Order:** the count happens before any storage read that the credential lookup does not need, and a limited request does no work.
6. **Docs:** `workers/api/README.md` (the limits and the answer); `infra/MANUAL.md` only as a proposal in `result.md` if a founder step is needed.
7. **Tests** (workers project): each kind of credential is limited at its number and not before; one credential's burst does not limit another's; the answer's shape on both adapters; an unauthenticated guesser is limited; `scripts/smoke` passes (smoke project, alone) and stays under its time.

## Threat model
- A stolen key or allowed agent reading everything it can reach as fast as it can: slowed to the long-window rate.
- Guessing keys or link ids: slowed per client address, without telling valid from invalid.
- One person locking another out: a counter keyed by something an attacker can choose for the victim (a shared address behind one NAT is the known cost: say it).
- The founder locked out of their own app or agents by a number set too low; smoke failing and rolling back deploys.
- The limit bypassed by the other host (`workers.dev` and `app.speck.page` share the counters), by letter case of a path, or by the MCP batch shape.

## Binding rules
No `setTimeout`/`setInterval` in product code. No new charge, product or resource without the founder (stop and report). Add-only migration if one is needed. Do not weaken an existing test. No governance files.

## Acceptance criteria
- Scope 2 to 5 hold, each shown by a test that fails without the change.
- `npm run check`, `scripts/deploy-guard`, `npx vitest run --project workers`, alone `npx vitest run --project smoke` pass; the browser tests still start and `app-react` passes.

## Budget / stopping condition
Medium. Stop and report after scope 1 if neither counter is free and safe.

Review rounds: 0
