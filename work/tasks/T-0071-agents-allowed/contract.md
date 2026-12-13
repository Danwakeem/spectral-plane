---
id: T-0071
title: Agents you allowed, on the keys page, with Revoke and the limit of 10 (R-0011 task 3)
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-014, AP-017]
risk: boundary
---

## Objective
A signed-in person sees on `/keys` the agents they allowed through OAuth and can revoke one, and the core holds the rule the Allow page (task 4) will ask before it completes an authorization. All of it stays behind the flag `spectral-oauth-connectors`, which is off. This is R-0011 §10 "Task 3"; read `docs/research/R-0011-oauth-for-connectors.md` §6, §8 and §9, `work/tasks/T-0067-oauth-design/verification.md` "Corrections the build contracts must carry" (5 and 6 apply here; where the report and the review disagree, the review is right), and `work/tasks/T-0070-oauth-resource/result.md` "What the next two tasks need to know about the library".

Founder decisions (FDN-047): O3: A, an Allow lasts while used and ends after 30 days unused; O4: at most 10 allowed agents an account.

Start from `packages/core/src/capabilities.ts` (how `listMyKeys` and the key revoke are written), `packages/core/src/store.ts`, `workers/api/src/oauth.ts` (`authorizationServer(env).getOAuthApi(env)`), `workers/api/src/app.ts` (`keys`, `revokeKey`) and `workers/view/browser-test/keys.test.mjs`.

## Scope
- **Core capabilities (AP-009), in `capabilities.ts`, exported from the index:** `listMyAgents` and `revokeMyAgent`. The account comes from the session, never from input. They reach grants through a small interface the adapter supplies (the library's `listUserGrants` and `revokeGrant`), in the way `findGrant` was supplied in T-0070; the core imports no library type. The list is sorted newest first by our code (the library pages by key order). Revoking a grant that is not this account's, or does not exist, answers "not found", the same in both cases. A storage failure is a `Result` error, never a throw.
- **The Allow rule, in the core, for task 4 to call:** one function (for example `mayAllowAgent`) that, for an account and a client, answers one of: allowed, and which earlier grants of the same client to replace (correction 6: a new Allow for the same client replaces the earlier grant, so a reconnect never counts twice); refused because the account already has 10 other agents (O4); refused because the account is suspended. "The same client" is the same `client_id`. Nothing calls it in production yet; it is proven by tests in workerd with grants made by the library's helpers.
- **`/keys`:** a section "Agents you allowed" below the keys, each row showing the client's name and when it was allowed (only what the grant's unencrypted `metadata` and `createdAt` hold; decide the metadata shape here, say it in `result.md` for task 4, and put no secret in it), with a Revoke button behind the same form checks as revoking a key (session, `csrf`, POST, the `Origin` rule). The page title and heading become "Keys and agents". A line says a revoked agent can keep working for up to about a minute (correction 5). After a revoke the page says so with a fixed message, as keys do.
- **Flag off (the default):** the section is absent, the page's title and heading are as today, the revoke route answers as an unknown route, and no KV operation happens.
- **KV failure with the flag on:** the keys part of the page still works and the agents section says it could not be loaded; never a 500.
- **Browser test** (`workers/view/browser-test/`, flag on in the local stack): a signed-in person sees a grant made by the library's helpers, presses Revoke, the row is gone, and that grant's token is refused at `/mcp`.
- Document in `workers/api/README.md`.
- Out: the Allow page, `/authorize`, sign-in resume, creating or turning on the flag in PostHog, MCP tools or `/v1` routes for agents, `infra/`, the viewer Worker, governance files, `.github/`.

## Threat model
- A person can see and revoke only their own account's grants; another account's grant id tells them nothing (same answer as an unknown id).
- Revoke cannot be triggered by another site: the same session, `csrf` and `Origin` checks as key revocation.
- A client's name is text chosen by a stranger: it is escaped on the page and never used as markup, a link or a message.
- With the flag off nothing reads or writes KV, and a KV outage with the flag on must not break keys, sessions, the pages list or the viewer.
- No token, grant secret or code reaches a log line, PostHog or the page; a grant id on the page is only the handle Revoke needs.
- The Allow rule can only refuse or replace within one account: it never revokes another account's grant and never lets a suspended account through.

## Acceptance criteria
1. In the browser test, a signed-in person sees an agent allowed with the library's helpers on `/keys`, revokes it, the row disappears, and its token is refused at `/mcp` on the app's host.
2. Workerd tests show: another account's grant cannot be listed or revoked (same answer as unknown); the list is newest first; the Allow rule replaces an earlier grant of the same client, refuses the 11th different client, and refuses a suspended account.
3. With the flag off, `/keys` is byte-for-byte as before, the revoke route is unknown, and a test proves no KV operation happens; with the flag on and KV failing, `/keys` still shows keys and says agents could not be loaded.
4. `scripts/deploy-guard`, `npx tsc --noEmit -p .`, `shellcheck scripts/*`, and the workers, smoke, view and browser test projects pass, with no existing assertion weakened.
5. After merge (checked by the executive): the deploy succeeds and the smoke passes with the flag off.

## Budget / stopping condition
About 150 tool steps. If the library's documented helpers cannot list or revoke one account's grants without its internals, or the local browser stack cannot run with the flag on, stop and report with the evidence.
Review rounds: 0
