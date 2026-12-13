---
id: T-0073
title: A failed authorize request never sends the browser to another site
status: in-review
objective: INIT-003
assignee: executive
reviewer: reviewer
aps: [AP-009, AP-017]
risk: boundary
---

## Objective
Close the one finding of the T-0072 review that must be fixed before the flag `spectral-oauth-connectors` goes on (its suggestion 1): `GET /authorize` answered a request the library rejected after checking the redirect address with a `302` to that address. With client metadata documents anyone can publish a client that names any `https` address, so a link to `app.speck.page` could lead a person to a stranger's site with no sign-in and no click (RFC 9700 §4.11.2). A failed request now always shows our error page.

## Scope
- `workers/api/src/app.ts`: `authorizeFailure` never redirects.
- The test in `workers/api/test/allow.test.ts` that asserted the redirect now asserts our page, signed in and signed out.
- Two cheap suggestions of the same review: the stored agent name is at most `AGENT_NAME_MAX` characters (it could be 103); `workers/api/README.md` no longer contradicts itself about what a stranger can do to KV before sign-in, and says what using up the day's deletes stops.
- Out: Allow and Deny (they still send the browser to the address the library checked, after a signed-in click), the hop page, sign-in resume, the flag, everything else.

## Threat model
- No request to `/authorize`, signed in or not, makes this host send a browser to another site unless a signed-in person pressed Allow or Deny on the page for that request.
- The error page shows nothing of the request but the library's own description, escaped and cut.

## Acceptance criteria
1. A request with a known client and its exact redirect address but an unsupported `response_type` gets `400`, our error page, no `Location`, no refresh and no cookie, signed in and signed out.
2. Allow and Deny still reach the client in the browser test, for a loopback and an `https` address.
3. `npx tsc --noEmit -p .`, `scripts/deploy-guard`, and the workers and browser test projects pass.

## Budget / stopping condition
About 20 tool steps; one review.
Review rounds: 0
