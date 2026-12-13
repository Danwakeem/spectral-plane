---
id: T-0066
title: Keys page: a signed-in person makes, sees and revokes their agent keys, with instructions to connect an agent (R-0010 task 6)
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-014, AP-017]
risk: boundary
---

## Objective
A person who signed in at `https://app.speck.page` can connect their own AI agent without the founder doing anything: they make a key, copy one instruction, and their agent publishes pages that appear in their list. This is R-0010 §9 "Task 6" (`docs/research/R-0010-sign-in-and-my-pages.md`; read §3 steps 4 to 8, §4.1, §4.2, §6.1, §6.3, §7). There are no invitations: the founder decided S1: B, anyone may sign in, so build no `/invitations` page and no `/join/` route.

## Scope
- **`/keys` on the app** (signed in only): the account's keys with name, when made, and whether in use or revoked (never the key itself, never its fingerprint); a form to make a key with a name; a Revoke button per key in use. At most 5 in use (the existing limit), said plainly when reached.
- **Made once, shown once:** the answer to the make form shows the key one time, with a sentence that it cannot be shown again, and the two instructions of §3 step 5 with the key filled in: the Claude Code command, and the Claude app steps (custom connector, URL, API key sent as `Authorization: Bearer`). Use the real MCP address: check which host serves `/mcp` for a personal key today and use `https://app.speck.page/mcp` if it works there (prove it in a test), otherwise the address that does. The key is in the body of that one response only: never in a URL, a redirect, a cookie, a log line or PostHog; the response is not cacheable.
- **Capabilities in the core (AP-009):** making, listing and revoking one's own keys as the caller kind "signed-in person" that T-0064 added (session and form token checked in the core), beside the founder-only ones, sharing their rules (name validation, the limit of 5, `addAccountKey`, `revokeAccountKey`). `workers/api/src/app.ts` only parses, calls and renders. The founder-only `/v1/accounts…` routes and MCP tools stay as they are.
- **Forms** as T-0064 built them: `POST`, exact `Origin`, session token, body type and size; `<meta name="referrer" content="same-origin">` on every page with a form.
- **Navigation and two rough edges the founder saw on a phone:** a small header on `/pages` and `/keys` with links to both and Sign out at the top, next to "Signed in as"; on `/pages`, space between Open and Take down so a thumb cannot hit the wrong one. The empty list on `/pages` says "Connect an agent to publish your first page" with a link to `/keys`.
- **One fix from T-0065's review (its "Main note"):** in `workers/api/src/store.ts` `takeDown`, the founder's take-down must also be written when a link of the page is live, even if an older founder take-down row is still open (a state older data could hold). A refused take-down must always mean the page is not served. Add the reviewer's reproduction as a test.
- Tests per `AGENTS.md`'s table and a browser test of the whole path (acceptance 1). A smoke step only for what can be checked without a session. Document in `workers/api/README.md`.
- Out: OAuth (the next task), invitations, changing or renaming a key, last-used times, the viewer (`workers/view/src`), `infra/`, governance files, `.github/`, PostHog flags (the executive opens `spectral-state` and `spectral-wait` to everyone after this merges).

## Threat model
- A key is publish rights for its account. It must be made only by that account's own signed-in person: a forged form from another site or from a page on `speck.page` makes nothing and revokes nothing (exact `Origin` and session token; nothing changes on `GET`).
- The key value leaves the server once, in the body of the answer to the make form, to the signed-in person. It is stored only as its SHA-256, as today.
- A person cannot list, revoke or learn anything about another account's keys, by changing a key id or any other field; a refused action answers as for an unknown key.
- A revoked key is refused on its next request; a suspended account can make no key and its keys stay refused.
- A session gives no access to `/v1` or `/mcp`, and a key gives none to the app's forms, as before.
- A key name is written by a person and is untrusted where it is shown.
- Out of scope: a person who leaks their own key; rate limits on making accounts.

## Acceptance criteria
1. In a browser test: a person signs in, opens `/keys`, makes a key named "laptop", and the page shows the key once with both instructions; an MCP client using exactly the address and header the page showed publishes a page; `/pages` lists it; the person revokes the key and the same client is then refused; reloading `/keys` never shows the key again.
2. A sixth key in use is refused with a plain sentence; after a revoke, one more can be made.
3. Changing the key id in the revoke form to another account's key, or posting without the exact `Origin` or the session token, changes nothing.
4. The founder's take-down of a page that is being served always takes it down, including with an older open founder row and a live link.
5. No log line, URL, redirect, cookie or later page holds a key; existing tests pass with no assertion weakened; the guards and the smoke's own tests pass.
6. After the deploy (checked by the founder, recorded by the executive): the founder makes a key on `app.speck.page/keys`, connects Claude Code with the shown command, publishes a page with it and sees it in the list; and tries the Claude app's custom connector with the same kind of key, the outcome recorded either way.

## Budget / stopping condition
About 120 tool steps. If a personal key cannot use `/mcp` on any public address without changing how keys are checked, stop and report.
Review rounds: 0
