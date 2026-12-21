---
id: T-0211
title: "Spaces S3: move a page between spaces, through the app's routes"
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017, AP-025]
risk: boundary
---

## Objective
Third build of Spaces (`docs/research/R-0026-spaces.md`; read all of it, and R-0020 §6.4 on moving). S1 (T-0209) added the tables and the rule, S2 (T-0210, this branch's base) the routes for a space's pages and folders. This build lets a signed-in person move pages from one space to another through one session route. No screen is added (the Move dialog is a later build).

Read first: `work/tasks/T-0210-spaces-api/verification.md`, the section "What the next builds must not forget", and `work/tasks/T-0209-spaces-rule/verification.md` finding B1. Binding: every authorization goes through `roleOf`/`roleOfState`, never a raw space role alone.

## Scope
1. A capability `moveMyPagesToSpace(session, pageIds, target)` in `packages/core/src/capabilities.ts` (AP-009), with what it needs in the store. `target` is a shared space's id, or absent for the caller's personal space. Up to the same number of ids as `bulkMyPages`, each page judged alone, answered per page like the bulk answer.
2. Who may move a page:
   - out of the caller's personal space (a page the caller owns) into a space where the caller is Contributor or Admin;
   - out of a shared space only as that space's Admin, into the caller's personal space or a space where the caller is Contributor or Admin.
   - A page that is archived or taken down is not moved (`roleOfState`). Moving to the space the page is already in changes nothing and says so.
3. What a move does, in one writing statement or batch that re-checks the caller's role on the source and the target and the target's limits (ownership changes, so a check before the write is not enough):
   - the page's owner becomes the target; its link, versions, comments, pictures, page data and grants to single people are kept;
   - its filing in the old owner's folders is removed (it lands unfiled in the target; never filed into another owner's folder);
   - if the target forbids public pages (`public_pages` off) and the page is public, it becomes private in the same statement; otherwise visibility is unchanged;
   - the page's invite links that are not yet accepted are ended (they were made under the old owner's authority);
   - it counts against the target's limits from then on and no longer against the source's; a move that would pass the target's page or byte limit is refused with words that say so;
   - pins are the person's and stay; make sure a pin never shows a page its person can no longer see (test it; fix only if it does).
4. Route in `workers/api/src/app-react.ts`: `POST /_api/pages/move-space`, session-only, with the same refusals as the other `/_api/` routes for no session, a bad form token, a foreign `Origin` and a held session.
5. `scripts/smoke`: add the route to the existing step that shows the Spaces routes refuse a caller with no session. `workers/api/README.md`: the Spaces section.
- Out of scope: any React screen; invites to a space, members; the public-pages setting's route; MCP tools and `/v1` (a key never moves pages); moving folders.

## Threat model
The boundaries are who may read and act on a page, take-down, publish keys and secrets, and what the public viewer serves.
- A move is a transfer of ownership. Nobody can use it to gain a page: a Viewer or Contributor cannot move a page out of a shared space; a person with only a grant on a page (view, comment or edit) cannot move it; a non-member cannot move anything of a space.
- Nobody can push a page into a space where they are not Contributor or Admin, or into another person's personal space (naming an account id as the target is the unknown answer).
- Every refusal for a page or a target the caller cannot see is byte for byte the answer for an id that does not exist; the answer never tells whether a page, a space or a folder exists.
- A page that is archived or taken down cannot be moved, so a move cannot undo or hide a take-down, and the founder's take-down still works on a moved page.
- A public page moved into a space that forbids public pages is not served by `speck.page` after the move; a private page never becomes public by a move.
- A role taken away between the check and the write does not let the move through (the write re-checks).
- Limits: the target's limits cannot be passed by moves, including two at once; the source's count goes down.
- Filing: after a move no `page_folders` row ties the page to a folder of another owner.
- Invite links made before the move do not open the page after it.
- Nothing changes in publish keys, MCP or `/v1`.

## Acceptance criteria
1. A person moves their own page into a space they created: it leaves the personal list, appears in the space's list unfiled, keeps its link and versions, and a single-person grant on it still works. As Admin they move it back.
2. With test rows for a Viewer, a Contributor, a second Admin, a grantee and a non-member: the table of scope item 2 and the threat model hold, with refusals the unknown answer where the threat model says so.
3. Public page into a space with `public_pages` off: private afterwards, and the viewer's RPC no longer serves it. Target at its page limit: refused, nothing changed.
4. A live invite link made before the move is refused after it. An archived page is not moved.
5. Tests in `workers/api/test/app-spaces-move.test.ts`. The existing suite passes unchanged. `npm run check`, `npm run lint:react`, `npm run build:app`, `npx vitest run --project workers`, `--project view` (the known `sdk.test.mjs` failure in a worktree aside), `--project smoke`, `scripts/deploy-guard` pass.

## Budget / stopping condition
About 90 tool steps. If a rule here or in R-0026 cannot be built as written, stop and report; do not edit R-0026. Do not use `git stash`. Never run `playwright install`, never reach the Cloudflare account. Commit on this branch; do not push.
Review rounds: 0
