---
id: T-0221
title: "Spaces: rename a space, delete an empty space, change a member's role"
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: boundary
---

## Objective
FDN-091: "admin can do everything". The last build of Spaces (R-0026, build 7): an Admin renames a space, changes a member's role and deletes a space that has no pages. It also closes review notes of T-0217, T-0219 and T-0220 (`verification.md` of each).

## Scope
1. Capabilities in `packages/core/src/capabilities.ts` (the only place that validates and authorizes, AP-009), store functions, session-only routes in `workers/api/src/app-react.ts` in the shape of the T-0217 routes (`POST`, JSON `{csrf, space, …}`, `Origin` check, `no-store`; a non-member gets byte for byte the unknown-space answer; a member who is not an Admin gets the 403 the other Admin routes give):
   - `renameSpace`: an Admin; the same name rules as creating a space.
   - `setSpaceMemberRole`: an Admin sets another member (by the opaque handle of `GET /_api/spaces/access`) to viewer, contributor or admin. An Admin may lower themselves only when another live Admin remains. The check is in the writing statement.
   - `deleteSpace`: an Admin, only when the space owns no page in any state (shown, archived, taken down) and no stored picture; checked in the writing statement, so a page moved in at the same moment cannot be lost. One batch removes the space, its memberships, live invites, folders and pins. The creator gets the slot back (the limit of 3 created spaces counts existing spaces). Refused with `conflict` and plain words when pages remain.
2. T-0217 S-1: the last-Admin rule (leave, remove, and the new role change) counts only live Admins (not suspended accounts), in the statement.
3. The manage screen (`workers/api/app/src/routes/space-manage.tsx`, T-0220): for an Admin, rename (a small form or dialog), a role select on each other member's row (and on their own row only when allowed; a refusal is shown in the server's words), and "Delete space…" with a confirm step that names the space and says what happens; when pages remain the screen says to move or delete them first. After delete the person lands on Personal and the space is gone from the picker.
4. T-0220 S-1: add `/spaces/<id>` to the `screens` and `never` lists in `workers/api/test/stay-signed-in.test.ts` and one shell check in `app-react.test.ts`. T-0220 S-4: a Viewer or Contributor leaving is not told about invite links they made. T-0220 S-2 if it is small: a signed-out person opening `/spaces/<id>` returns there after sign-in, as `/pages/<id>` does; otherwise say why not.
5. T-0219 S-1: fix the four stale places in `workers/api/README.md` (a held session making a key now gets `403 held`, not `/access?done=held`; the list of redirects; the dangling "and"; `held` missing from the fixed error codes). README Spaces section: the three new routes and the screen; remove them from "Not yet".
6. Tests: the rules in the workers project (a new `workers/api/test/app-spaces-settings.test.ts`: each role and a non-member on each route, the last live Admin, delete with a page in each state, the slot freed, two requests at once where a batch decides). Extend the browser test `spaces-manage-react.test.mjs` with the main path only: rename, change a role, delete the empty space. Say the added browser time; more than 15 s in total for the file needs a reason. `scripts/smoke`: add the three routes to the existing no-session/foreign-Origin loop for Spaces routes, nothing more.
- Out of scope: MCP and `/v1` (no agent renames, deletes or changes roles), deleting a space with pages, transferring a space, paid limits.

## Threat model
- A member who is not an Admin, or a non-member, renames, deletes or changes roles: refused in the capability and again in the writing statement; no existence oracle for non-members.
- Privilege escalation: a Contributor or Viewer raising themselves; an Admin of space A using a handle or id from space B; a role value outside the three.
- Lock-out: the last live Admin lowering themselves or being lowered, including two Admins lowering each other at once.
- Data loss: deleting a space that still owns a page or picture, including one that arrives during the delete; a deleted space's id must then answer exactly like an unknown one everywhere (app routes, `/v1?space=`, MCP `whoami.spaces`, invite links to it).
- A removed or lowered member's open session keeps nothing it should not: roles are read at each call (`roleOf`).
- Names are written by people: drawn as text; the name rules of create apply to rename.

## Binding rules
FDN-027: no `useEffect`, `useLayoutEffect` or `useInsertionEffect`; no `setTimeout` or `setInterval`; no lint suppressions. A migration only if truly needed (add-only, the next free number is `0028`; then `rollback.test.ts` must stay right). Do not weaken or delete an existing test; if an existing assertion must change, list it with the reason.

## Acceptance criteria
1. Each rule of scope items 1 and 2 has a test that fails when the rule is removed (say which you tried).
2. The browser main path of item 6 passes.
3. `npm run check`, `npm run lint:react`, `npm run build:app`, `scripts/deploy-guard`, `npx vitest run --project workers`, `npx vitest run --project smoke`, and the browser tests `spaces-manage-react`, `spaces-react`, `stay-signed-in`, `app-react`, `no-sideways-scroll-react` pass.
4. A screenshot (2x) of the Admin screen with the new controls at a wide and a phone width in `/tmp/claude-0/s/646247094658/scratchpad/t0221-*.png`.

## Budget / stopping condition
About 130 tool steps. Do not use `git stash`. Never run `playwright install` or `npm run test:browser`, never reach the Cloudflare account. Commit on this branch; do not push.
Review rounds: 0
