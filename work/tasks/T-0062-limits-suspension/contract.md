---
id: T-0062
title: Limits per account, suspension, and the founder's take-down (R-0010 task 3)
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-014, AP-017]
risk: boundary
---

## Objective
Before anyone may sign in (S1: B, FDN-045), a stranger's account must not be able to run up cost or keep a harmful page up: each account has limits, and the founder can take down any page and suspend any account. This is R-0010 §9 "Task 3" (`docs/research/R-0010-sign-in-and-my-pages.md`; read that part, S2 in §1 and §7).

## Scope
- **Limits (S2), for a person's account only**; house keys and `e2e` are not limited. Per account: 100 MB of stored page versions and images in total; 200 pages; 200 publishes and updates a day (UTC day); 5 live keys (already built in T-0061). Counted in the database inside the write they guard, so two requests at once cannot both pass. A refused request changes nothing and answers with a plain message that names the limit reached. Put the four numbers in one place in `packages/core`.
- **Suspension, `founder` key only** (HTTP and MCP): suspend an account and restore it. While suspended: every key of the account is refused as `401` on its next request, and every link to a page the account owns answers exactly as an unknown link, at `/a/`, `/i/` and `/s/`. Restoring brings keys and links back as they were. Decide suspension where a link is resolved (`workers/api/src/view.ts` and the capability it calls), not by writing a take-down row for each page: it must take effect on the next request and be undone cleanly.
- **Founder's reach, `founder` key only**: get, read, list (a way to list any account's pages, or all pages not made by `e2e`) and take down or put back any page that is not `e2e`'s, whoever owns it. The founder key still cannot change a page's content.
- All rules in `packages/core/src/capabilities.ts` (AP-009). Any other caller of a founder-only capability gets the answer T-0061 chose for those. Follow `AGENTS.md`, "Code map" and its test table; document in `workers/api/README.md`; add a smoke step only for what the `e2e` key can check.
- Out: sign-in, sessions, any page for a browser, deleting an account or its data, rate limits on viewing, `infra/`, governance files.

## Threat model
- This task changes what the public viewer serves (a suspended account's links go dark) and extends take-down: both are security boundaries. A link of an account that is not suspended, a house page and an `e2e` page must be served exactly as before, with the same headers; the viewer's rollback floor and header set do not change.
- A suspended account must not be able to lift its own suspension, make keys, publish, or keep a page reachable by any route, including state at `/s/` and images at `/i/`. Suspension must not reveal, to someone holding a link, that the page exists.
- A person must not be able to pass a limit by racing requests, by retrying a refused request, by updating instead of publishing, or by adding images; nor to spend another account's allowance.
- Only the `founder` label may suspend, restore, or reach other accounts' pages; a house key, `e2e`, a person's key, no key and a request from a web page may not.
- A take-down by the founder must not be undone by the page's owner with a put-back. (If today's put-back rule cannot tell them apart, record who took the page down and refuse the owner; say how in the README.)
- Out of scope: abuse by people viewing a page; a report address.

## Acceptance criteria
1. A throwaway account whose limit is set low for the test is refused at each of the three new limits with a message naming it, the refused request stores nothing, and a house key is never limited.
2. After the founder suspends an account, its key gets `401` and its page's link answers as an unknown link at `/a/`, `/i/` and `/s/` (a viewer test); after restoring, key and link work again.
3. The `founder` key takes down a throwaway account's page; the owner's put-back of it is refused; the founder's put-back works.
4. No caller but `founder` can suspend, restore, or reach another account's page (a test for a house key, `e2e`, a person's key and no key).
5. Every existing key and every existing link behaves as before: existing tests pass with no assertion weakened, and the smoke passes unchanged except for added steps.

## Budget / stopping condition
About 120 tool steps. If a limit cannot be made race-free in D1 without a new resource, or suspension cannot be decided at link resolution without changing what an unsuspended page serves, stop and report. If the work is clearly more than one reviewable pull request, land limits first and report what is left.
Review rounds: 1
