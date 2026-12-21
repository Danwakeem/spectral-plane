---
id: T-0217
title: "Spaces S5a: invite people to a space, members, leave and remove, the public-pages setting (routes)"
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017, AP-025]
risk: boundary
---

## Objective
Fifth build of Spaces, the server side (`docs/research/R-0026-spaces.md`, all of it; R-0020 §10 on invites by link). FDN-091: "The manage spaces page should just allow you to invite people"; Admin "can do everything and invite to the space". This build adds the capabilities and session routes for inviting a person to a space by a link, accepting, seeing and removing members, leaving, and the setting that forbids public pages (FDN-094). The screen is the next build (T-0218) and is out of scope here, except the accept pages, which are server-rendered like the page-invite accept pages.

Read first: how page invites work today (`makePageInvite`, `acceptPageInvite` and friends in `packages/core/src/capabilities.ts`, the `invites` tables in `workers/api/migrations/`, the accept pages in `workers/api/src/app.ts`, `workers/api/test/app-page-invites*.test.ts`), and the sections "What the next builds must not forget" in the verification files of T-0210, T-0211 and T-0213, and T-0209's finding B1. Binding: every authorization goes through `roleOf`/`roleOfState`; ownership-changing or membership-changing writes re-check the caller's role in the writing statement.

## Scope
1. Invites to a space, session-only, by a space's Admin: make an invite link for a role (Viewer, Contributor or Admin), list live invites (never the secret again), revoke one. The link is a one-time secret, stored hashed as page invites are, valid for the same time as a page invite. `AGENTS.md` (since T-0216): the new link is answered once to the session-only `POST` with the form token and `Origin` checks and `Cache-Control: no-store`; it is never logged, never in an address the app navigates to, never returned by any other route. At most 50 live invites per space. A held session may not make an invite.
2. Accepting: the same flow as a page invite (signed-out page, sign-in hop and resume, Accept and No thanks), server-rendered. Acceptance is one conditional batch that checks, in the writing statement: the invite is live and unused, its maker is still an Admin of the space, the space's creator is not suspended, the space has fewer than 50 members, the person is in fewer than 20 spaces. A person who is already a member keeps the higher of the two roles. The invite is used up by the first acceptance.
3. Members, for Admins: list members as display name and role plus an opaque member handle that is not the account id and is not usable outside this space (say how you made it); change nothing else about a person. Remove a member. Any member may leave. The last Admin can neither leave nor be removed (the space would have nobody to manage it); say so in words. Removing or leaving ends that person's live space invites and page invites made under that authority (`mayShare` already covers page invites: test it), and the person's pins of the space's pages stop showing (T-0211's S-5: decide and test; deleting the pin rows in the same batch is acceptable).
4. The public-pages setting, for Admins: read it on `GET /_api/spaces` (`publicPages` per space, for every member, so the app can stop offering "Make public…") and set it by a session route. Turning it off makes the space's public pages private and clears their visitor edits in the same statement or batch, and answers how many pages changed. While it is off, no route makes a page of the space public (already so since T-0209: test it stays so).
5. Routes in `workers/api/src/app-react.ts`, session-only, one case each over a capability, with the usual refusals (no session, bad form token, foreign `Origin`); `workers/api/README.md`; `scripts/smoke`: the new routes refuse a caller with no session, in the existing Spaces step.
6. A migration if needed, add-only (`0028`), listed in `rollback.test.ts` as the others are.
- Out of scope: the React manage screen and the Sharing-style dialog (T-0218); changing a member's role, renaming or deleting a space (build 7); MCP and `/v1` (an agent never invites); email.

## Threat model
The boundaries are who may read and act on a page, publish keys and secrets, take-down, and what the public viewer serves.
- An invite link is a secret that grants a role on every page of a space. It is shown once, stored hashed, compared in constant time or by hash lookup, expires, is single-use, and dies when revoked, when its maker stops being an Admin, or when the space's creator is suspended. A link for one space or role cannot be replayed for another.
- Only an Admin makes, lists or revokes invites, sees members, removes a member or changes the setting. A Viewer, a Contributor and a non-member get, for a space they cannot manage, the stranger's answer where they cannot see the space at all, and a plain refusal where they are members; no route tells a non-member that a space exists, its name, its members or its invites. The accept page shows the space's name only to someone holding a live link.
- The caps (50 members, 50 live invites, 20 memberships) hold under requests at once: they are in the writing statement.
- Nobody gains a role by accepting twice, by accepting a revoked, expired or used link, by racing a revoke, or through the account join (T-0094): test the join with a live invite and with a membership.
- The last Admin rule cannot be bypassed by two requests at once (two Admins leaving at the same time must not leave the space with none).
- A removed member, at the next request, reads nothing of the space through any route, MCP tool or `/v1`, and their key cannot publish into it.
- Turning public pages off: afterwards `speck.page` serves none of the space's pages and no visitor write is accepted; a page cannot slip through by being made public at the same moment.
- No account id, sign-in name or email of another member is returned anywhere; display names are returned as text for the app to draw as text.
- Nothing changes for page invites, for people in no space, for what the viewer serves otherwise, or for publish keys.

## Acceptance criteria
1. An Admin makes a Contributor invite; a second signed-in person accepts it through the accept flow and then sees the space in `GET /_api/spaces` with role contributor and can do what a Contributor can; the link does not work a second time.
2. The threat model, line by line, with tests in `workers/api/test/app-spaces-invites.test.ts` (roles, non-member answers, caps including two at once, expiry, revoke, maker demoted or removed, suspended creator, last Admin, removed member's access and pins and invites, the join).
3. The setting: off makes N public pages private in one action and says N; the viewer RPC then refuses them; `publicPages` shows on `GET /_api/spaces`.
4. The existing suite passes unchanged apart from the migration list. `npm run check`, `npm run lint:react`, `npm run build:app`, `npx vitest run --project workers`, `--project view` (the known `sdk.test.mjs` failure in a worktree aside), `--project smoke`, `scripts/deploy-guard` pass.

## Budget / stopping condition
About 130 tool steps. If the work does not fit, finish scope items 1, 2, 5 and 6 with their tests first, then 3, then 4, and say exactly what is left. If a rule here or in R-0026 cannot be built as written, stop and report; do not edit R-0026. Do not use `git stash`. Never run `playwright install`, never reach the Cloudflare account, never call Browser Run. Commit on this branch; do not push.
Review rounds: 0
