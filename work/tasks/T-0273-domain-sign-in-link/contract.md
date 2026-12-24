---
id: T-0273
title: "Custom domains: a Sign in link on the home page that opens the app on that space"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017]
risk: boundary
---

# T-0273: from a connected domain into the app

## Objective

The founder asked whether a connected domain could log in to the main app. Decision (2026-12-24, FDN-122): for now, **a Sign in link on the domain's home page that goes to the app**, opened on that domain's space. The app and sign-in stay on `app.speck.page`; a connected domain still never serves the app, a session or a private page. (Serving the whole app at a customer's domain stays possible later and is being researched separately, T-0274.)

## Scope

1. **The link.** On the home page of a connected domain (`workers/view/src/site-home.ts`), at the right of the heading row (under it on a narrow screen), a plain link "Sign in" styled like the app's outline button. It goes to the app's origin (from the viewer's existing configuration of the app's address; do not hard-code a host that the code already has a setting for) at an address that names the domain: for example `https://app.speck.page/pages?domain=<hostname>`. Only the stored host name is in the link: no space id, owner id or account id ever reaches the viewer's HTML. `rel="noopener"`; same tab.
2. **The app's side.** A signed-in person who opens that address lands on the Pages screen of the space that owns that live domain **if they are a member of it** (any role); the space picker shows it selected, and the address is cleaned up (the `domain` parameter removed) without a reload loop. If they are not a member, or the name is not a live domain, or malformed: their usual Pages screen, with no message that says whether the domain exists or who owns it. A signed-out person goes through sign-in as today and then lands the same way (use the existing "return to where I was going" path if there is one; if sign-in today drops the query, carry only this one validated parameter through it, never an arbitrary address).
3. **The capability** (AP-009). Resolving "which of my spaces has this domain" is decided in `packages/core/src/capabilities.ts`, session-only (no key, no `/v1` route, no MCP tool), and answers only with a space the caller already belongs to. It must not become a way to learn that a domain is connected, live, or whose it is: a non-member gets exactly what an unknown name gets.
4. Tests: workers project for the capability and its `/_api/` route (member of the owning space; member with each role; non-member; unknown, waiting/not-live and malformed names; signed out → 401; all the "no" cases answer alike). View project: the home has the link with the right address and nothing else new; the header set is unchanged. One browser test only if an existing React test of the Pages screen can take one more step cheaply; otherwise none.
5. Docs: `workers/view/README.md`, `workers/api/README.md`.

Out of scope: any session, cookie or sign-in on the customer's domain; private pages on the domain; changing what the home lists; a "Sign in" link on pages other than the home.

## Acceptance criteria

1. From the home of a live stand-in domain, the link's address opens the app; a member of the owning space lands on that space's Pages screen; a non-member and an unknown domain land on their usual screen and cannot tell the two apart.
2. The viewer's HTML carries no id of a space, owner or account; its security headers and policy are byte-for-byte unchanged; the page still has no script.
3. Nothing about sign-in gets weaker: no open redirect (the parameter is only ever a host name matched against stored domains, never used as an address), the session cookie's attributes and the form-token and `Origin` checks are untouched.
4. `npm run check`, `npx vitest run --project workers`, `--project view`, `npm run lint:react`, `scripts/deploy-guard` pass; existing assertions changed are listed.
5. Screenshots for the founder (untracked, `shots/` in the task folder): the home with the link, phone and wide, dark.

## Threat model

- **What the public viewer serves:** one more link, containing only the host name the visitor already typed.
- **Sign-in and sessions:** a parameter that survives sign-in is the classic open-redirect and login-CSRF spot. It is a host name validated against stored live domains and the caller's own memberships, resolved to a space id server-side after the session exists; anything else is dropped silently.
- **Enumeration:** the app must not tell a signed-in stranger whether a domain is connected or to whom.

## Budget / stopping condition

Stop and report if this needs a cookie or any state on the customer's domain, a change to the viewer's headers, or a change to how the session is made.

Review rounds: 2
