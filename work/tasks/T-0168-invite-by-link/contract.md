---
id: T-0168
title: Invite a person to a private page by link, view or edit (invite build 2)
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017, AP-025]
risk: boundary
---

## Objective
Founder, 2026-12-17: invite people to a private page (R-0024; Q1 a, Q2 a, Q3 a). Build 1 (T-0166, live) added `page_grants` and `roleOf`. This task is R-0024's **I2**: the way in. After it the founder can share a restricted Personal page with a second account, to view or to edit, by a link shown once, and can remove people and revoke links.

AP-003: the pattern is the existing one for secrets (a plain form post that shows the secret once, as the key screen does). AP-009: every rule in the core. AP-017: critical behaviour gets the tests it needs. AP-025: no charge, no email, no new resource.

## Scope
Build exactly what `docs/research/R-0024-invite-to-a-private-page.md` §2 "I2" lists; read that section in full first, then R-0020 revision 2 §5.1 (the `invites` table), §10 (invite rules, bounds, the single conditional batch for accept, the sentences shown) and the review notes it cites (S1, S9, S12), and no more than you need.
- Migration: `invites` and its index as R-0020 §5.1 writes them, next free number, add-only; only `kind = 'page'` is written.
- Core, session only (`personOf`), every write with the form token: `makePageInvite`, `listPageAccess`, `revokePageInvite`, `removePageGrant`, `readInvite`, `acceptInvite`, `declineInvite`, with R-0020 §10's bounds (7 days; 20 live invites a page; 50 made per account per UTC day; 50 grants a page). The secret is random, returned once, stored only as SHA-256.
- Server-rendered, no script, in `workers/api/src/app.ts`: the form post that shows the link once (`no-store`), `GET` and `POST /invite/<secret>` with the three pages, the hop and the resume after sign-in, each checked against the one hex-64 pattern.
- React app: **Sharing** on the page view and the card menu for a manager (people with access and Remove; Invite with a link as a plain form; live invites and Revoke), through the three `/_api/` routes R-0024 names. A grantee's page view shows whose page it is and only the controls its role allows.
- Smoke: the two boundary checks R-0024 names, with their lines in the smoke test's passing case and a failing case for each (they guard a boundary).
- One browser test of the main path (make a view invite, second account accepts, sees the page, comments; Remove ends it), at one width. Rules are tested in the workers project.
- `workers/api/README.md`: "Sharing a page".
- FDN-027: no `useEffect`, no timers in product code.
- Out: "Shared with me" lists (build 3); organizations and their invites; email; changing an existing grant's role in place (remove and re-invite); pictures inline; any MCP or key route that makes, lists or accepts invites (agents cannot invite).

## Threat model
1. **The invite secret leaks.** It appears only in the one response to the maker's form post and in the address the invited person opens; never in a log line, a redirect `Location` other than the resume, a `Referer` (the invite pages send a strict referrer policy), an `/_api/` answer, an MCP answer, the database (hash only) or an error. The pages that show or take it are `no-store`.
2. **Someone uses a link they should not.** Used, expired, revoked and unknown links, and links whose maker no longer manages the page, all give the one page, the same bytes, signed in. Signed out, every address of the right shape gives the same sentence and reveals nothing (not even that the invite exists). Accept is one conditional batch: two accepts at once make one grant; an invite is spent once.
3. **An invite gives more than was meant.** The role is the one stored at making (view or edit only; never manage); accepting cannot change it; an invite for one page grants nothing on another; the maker opening their own link spends nothing.
4. **Someone who is not a manager invites, lists, revokes or removes.** Each such call gets the unknown-page answer, for grantees (view and edit) and strangers alike; keys and connections cannot reach these capabilities at all.
5. **Cross-site requests.** Every write is a same-origin form post or `/_api/` call with the form token; a foreign `Origin` or a missing token is refused; the hop cannot be used as an open redirect (only the one pattern resumes).
6. **Removal does not remove.** After Remove the next request by that account, by app or agent, gets the unknown answer; revoking a live invite makes its link the one page.
7. **The lists leak.** `listPageAccess` shows display names and roles, never account ids, emails or secrets; a grantee cannot read it.
8. **Bounds are dodged.** The per-page, per-account and per-day limits hold under repeated and concurrent calls.
9. **Existing behaviour.** Sign-in, sessions, the key screen, restricted pages, and everything build 1's tests cover are unchanged.

## Acceptance criteria
1. The founder makes a view invite for a restricted Personal page and copies the link. A second account opens it from another site (hop), signs in, and lands back on the invite (resume). After Accept it sees the page in the app, with its pictures, and comments on it. It cannot revise or resolve, by app or by agent. With an edit invite, its agent revises the page.
2. A used, expired, revoked or unknown link, and the link of a maker who no longer manages the page, each give the one page.
3. Two accepts at the same time make one grant.
4. Remove ends access on the next request.
5. Only the invite's SHA-256 is stored.
6. The founder's own invite, opened by the founder, spends nothing and says so.
7. `npx tsc --noEmit -p .`, `npx vitest run --project workers`, `npx vitest run --project smoke`, `npm run lint:react`, `npm run build:app` and `scripts/work-check lint` pass. The browser test is written but CI is its check: this session's browser is older than CI's.

## Budget / stopping condition
About 180 tool steps. Commit as you go. Stop and report, with what works committed, if R-0020 and R-0024 disagree, if the accept batch cannot be made conditional in D1, or if you run short: say exactly what is done and what is left.
Review rounds: 2
