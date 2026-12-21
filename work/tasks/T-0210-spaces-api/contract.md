---
id: T-0210
title: "Spaces S2: create and list spaces, a space's pages and folders, through the app's routes"
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017, AP-025]
risk: boundary
---

## Objective
Second build of Spaces (`docs/research/R-0026-spaces.md`; read all of it). S1 (T-0209, on this branch's base) added the tables and the rule. This build lets a signed-in person create a shared space and work with a space's pages and folders through the app's session routes. No screen is added (that is S3), so the routes are unused by the app until then. Moving pages between spaces, invites to a space, the public-pages setting and agents are later builds.

Read first: `work/tasks/T-0209-spaces-rule/verification.md`, the section "What S2 must not forget (updated)" and the round-1 finding B1. Its lesson is binding here: every authorization goes through `roleOf`/`roleOfState`, never through a raw space role alone.

## Scope
1. Capabilities in `packages/core/src/capabilities.ts` (AP-009), session-only, with what they need in the store:
   - `listMySpaces`: the person's shared spaces with id, name and the person's role (the personal space is implicit and not a row; the app shows it itself).
   - `createMySpace(name)`: makes a space with a fresh id that is checked not to be an account id, and makes its creator its Admin, in one batch. A person may create at most 3 spaces: the default is a named constant and the number can be raised on the person's account row (a new nullable column `accounts.limit_spaces`, add-only migration `0027`), because more than 3 is meant to be part of a paid package later (FDN-092). A person belongs to at most 20 spaces. Name rules as for a folder's name unless that is unsuitable; say what you chose.
2. A space's pages and folders: `listMyPages`, `readMyPage`, `listMyFolders`, `makeMyFolder`, `renameMyFolder`, `deleteMyFolder`, `moveMyItems` (filing pages into folders within one space), `setMyPin`, `bulkMyPages`, `copyTemplate` and `setVisitorEdits` take the space into account: with no space named they act on the personal space exactly as today; with a space named, or for a page that is in a space, they are allowed by role as R-0026 §3 says (Viewer sees and pins; Contributor also folders, filing, and copying a template into the space; Admin also archive and put back; visibility as S1 built it). `listMine` must take the space and the person separately (pins are the person's; pages and folders are the space's).
3. Sharing one page with a person (`pageToShare` and what it gates: `makePageInvite`, `listPageAccess`, `revokePageInvite`, `removePageGrant`): a space's Admin may, a Contributor and a Viewer may not, the personal owner as today. FDN-086 (only private pages) is unchanged.
4. A new page made in a shared space (by `copyTemplate` here) starts restricted, whatever the person's own New pages setting is, and counts against the space's limits.
5. The account join (T-0094, `addIdentity`/`accountFacts` in `workers/api/src/store.ts`): when one account absorbs another, `space_members` rows and `spaces.created_by` move with it, without creating a duplicate membership (keep the higher role).
6. Routes in `workers/api/src/app-react.ts`, session-only, one case each over a capability: `GET /_api/spaces`, `POST /_api/spaces/make`, and a `space` parameter on the existing pages and folders routes. The same refusals as the other `/_api/` routes for no session, a bad form token and a foreign `Origin`.
7. `scripts/smoke`: one step showing the new routes refuse a caller with no session (smoke has no session); `workers/api/README.md`: the Spaces section says what exists now.
- Out of scope: any React screen; moving a page between spaces; invites to a space, members, leaving; the public-pages setting; rename or delete of a space; MCP tools and `/v1`; `whoami`.

## Threat model
The boundaries are who may read and act on a page, take-down, publish keys and secrets, and what the public viewer serves.
- A person who is not a member of a space gets, for every route with that space's id or one of its pages or folders, the same answer as for an id that does not exist. No route tells a non-member that a space, a folder or a page exists, or its name.
- Role by role, through the session routes: a Viewer cannot make, rename or delete a folder, file a page, copy a template in, archive, put back, change visibility, share a page or turn visitor edits on; a Contributor cannot archive, put back or share a page with a person; an Admin can. Each refusal for a page that is not shown is the stranger's answer (B1).
- A folder id or page id from another space, or from the personal space, used with a space's id (and the reverse) is refused: nothing is filed, renamed or deleted across spaces.
- The personal space: every existing answer for a person's own pages and folders is unchanged; nobody else can name a person's account id as a space and get anything (the personal space has no members).
- `createMySpace` cannot be used to get a role on existing pages: the new id is fresh and is not an account id; the caps hold under two requests at once (the check is in the writing statement or batch).
- Limits: writes in a space count against the space; a space's rows never change a person's own allowance.
- The account join cannot be used to gain a role the two accounts did not already have between them.
- Nothing changes in what `speck.page` serves, in publish keys, MCP or `/v1`.
- No account id or sign-in name of another member is returned by these routes.

## Acceptance criteria
1. A signed-in person creates a space, sees it in `GET /_api/spaces` with role admin, makes a folder in it, copies a template into it (the page is restricted and in the space), files the page, pins it, and lists the space's pages and folders; the personal lists are unchanged by all of it.
2. With rows inserted by the test for a Viewer, a Contributor, a second Admin and a non-member: the role table of the threat model holds on every route, with refusals byte for byte the unknown answer where the threat model says so.
3. The fourth space is refused with words that say the limit; raising `accounts.limit_spaces` allows it; two creates at once cannot pass the cap.
4. The account join moves memberships and creator, keeping the higher role.
5. Tests in `workers/api/test/app-spaces.test.ts` (and the join test beside the existing join tests). The whole existing suite passes unchanged apart from the migration list in `rollback.test.ts`. `npm run check`, `npm run lint:react`, `npm run build:app`, `npx vitest run --project workers`, `--project view`, `--project smoke`, `scripts/deploy-guard` pass.

## Budget / stopping condition
About 110 tool steps. If the work does not fit, stop after scope items 1, 2, 5, 6 and 7 are complete and tested, and say exactly what is left (items 3 and 4 can become a follow-up). If a rule in R-0026 cannot be built as written, stop and report; do not edit R-0026. Do not use `git stash`. Never run `playwright install`, never reach the Cloudflare account.
Review rounds: 0
