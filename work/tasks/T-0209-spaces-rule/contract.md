---
id: T-0209
title: "Spaces S1: the tables and the access rule"
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017, AP-025]
risk: boundary
---

## Objective
First build of Spaces (`docs/research/R-0026-spaces.md`, in this branch; read all of it, it is short). Add the tables and teach the one access rule about a caller's role in the space that owns a page. No screen, no route and no tool is added: after this build nothing a person or agent can do creates a space, so behaviour for every existing page and caller is unchanged. Rows exist only in tests.

Background, read only if needed: R-0020 §5.1, §5.3, §6.3 (`docs/research/R-0020-*.md`) and how page grants were added (`workers/api/migrations/0024*`, `work/tasks/` records of the invite builds).

## Scope
1. Migration `0026_spaces.sql`, add-only: `spaces` and `space_members` as R-0026 §2 gives them, with an index on `space_members(account_id)`.
2. The fact: wherever the store reads what the rule needs about a page (`stateOf`, `previewOf`, `find`, `screenshotTargetOf`, and any other read that feeds `roleOf`/`roleOfState`), also read the caller's `space_members.role` for the page's `owner`, and whether public pages are allowed there.
3. The rule in `packages/core/src/capabilities.ts` (AP-009), as R-0026 §3: admin → manage, also on an archived page; contributor → edit; viewer → view (and so comments, FDN-093); the better of the space role and a page grant; a non-member gets what they get today. Capabilities that go through `roleOf` follow. Archive and put back (`actableState` "reach") accept manage from a space Admin; a founder take-down stays the founder's to undo.
4. Visibility: a Contributor or Admin may change a space page's visibility only when the space allows public pages (FDN-094); a Viewer never. Where the existing session capability tests `owner = account`, leave it for S2 unless the rule cannot be tested without it, and say which in the result.
5. Suspension: a page whose owner is a space is not served, and reads as not shown, when the space's creator is suspended (`suspended()` in `workers/api/src/store.ts`). A suspended member's pages in another person's space stay.
6. Limits: a write to a space's page counts against the space; overrides come from the `spaces` row, else `ACCOUNT_LIMITS` (`guardSql`, `limitsOf`). `limitRefusal` says it is the space's limit, with no account id and no name of another person.
7. `listShared` (Shared with me): a page in a space the caller is a member of is not listed there; a granted page in a space the caller is not in still is (the inner join on `accounts` must not drop it).
8. Docs: a short "Spaces" section in `workers/api/README.md` saying what exists so far (tables, the rule) and that nothing creates a space yet.
- Out of scope: creating, listing or managing spaces; invites to a space; moving pages; `/_api/` routes; MCP or HTTP parameters; the app; `listMyPages` by space; folders of a space.

## Threat model
The boundaries are who may read and act on a page, take-down, publish keys, and what the public viewer serves.
- With no rows in `spaces` and `space_members` (production after this deploy), every answer of every capability, route and tool is what it is on `main`. Show this by the whole existing suite passing unchanged.
- A person who is not a member of a space gets the unknown-page answer for its restricted pages, exactly as for a stranger today; membership in one space gives nothing in another. A role is read for the page's own space only.
- A Viewer cannot revise, set state, add pictures, resolve, archive, change visibility or read a take-down record. A Contributor cannot archive, put back, or share a page with a person. Check each through MCP and `/v1` with a key, and through the session capabilities that exist.
- An archived or taken-down space page answers unknown to Viewers and Contributors; an Admin still manages it; a founder take-down is not undone by an Admin.
- A publish key gains nothing by itself: it acts as its person, with that person's role. A key of a Viewer is refused every write.
- The viewer (`speck.page`): a space's public page is served like any public page; a restricted one is not; a space whose creator is suspended is not served. Nothing else it serves changes.
- No account id, sign-in name or limit number of another person reaches a member through a refusal or a label.
- Removing a member's row removes every role at once (no cached role).

## Acceptance criteria
1. The migration applies on top of the existing ones, and the existing workers, view and smoke projects pass unchanged.
2. `workers/api/test/space-roles.test.ts` (rows inserted by the test) shows the role table of R-0026 §3 for Viewer, Contributor, Admin and a non-member, over MCP and `/v1`, for a restricted and a public page, and for an archived page.
3. Tests for: a suspended creator (not served, not shown); a suspended member whose page stays; limits counted against the space and the override on its row; the refusal's words; `listShared` (scope item 7); a member who also holds a page grant gets the better of the two; removing the membership row.
4. `npm run check`, `npm run lint:react`, `npm run build:app`, `npx vitest run --project workers`, `--project view`, `--project smoke` pass. `scripts/deploy-guard` passes unchanged.

## Budget / stopping condition
About 100 tool steps. If the rule cannot be added without changing an answer for an existing page or caller, or the migration cannot be add-only, stop and report. Do not use `git stash`. Never run `playwright install`, never reach the Cloudflare account.
Review rounds: 1
