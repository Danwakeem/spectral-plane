---
id: T-0166
title: One rule for who may do what on a page, and the grants table (invite build 1)
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017, AP-025]
risk: boundary
---

## Objective
Founder, 2026-12-17: invite people to a private page, in the order of `docs/research/R-0024-invite-to-a-private-page.md`; its questions answered "Q1 a, Q2 a, Q3 a" (and for build 3, "Shared with me" is a tab beside the Archived tab on Pages). This task is R-0024's **I1**: the access rule and the table that a later task (I2) fills through invites. After it, nothing changes for the founder: there is still no way to make a grant except in a test.

AP-003: one rule engine, no competing pattern. AP-009: authorization only in `packages/core/src/capabilities.ts`. AP-017: test what matters. AP-025: no charge, no new resource.

## Scope
Build exactly what R-0024 §2 "I1" lists (read that section in full first; read R-0020 revision 2 §5.1, §5.3 and §5.4 for the table, the rules and the role table, and no more of it than you need):
- Migration: `page_grants` and its index as R-0020 §5.1 writes them, with the next free migration number (add-only).
- Store: the caller's grant and `ownerSuspended` read in the same queries; the account join carries grants to the survivor.
- Core: `roleOf(principal, page)` returning `manage | edit | view | null` with R-0020 §5.3 rules 1, 2, 3, 5 and 7 (account grants only), used at every call site R-0024 lists, each asking the role R-0020 §5.4's table requires. `mayReach` stays for the founder key.
- `readMyPage` by role, with `role` and `ownerName`; `getArtifact` gains `role`; a viewer's reduced answers as R-0024 says.
- Limits count against the page's owner.
- Labels without account ids for anyone but the label's own account. **Q3 a (decided):** the founder key keeps seeing `user:<id>` labels.
- Both adapters answer the same; `workers/api/README.md` gets a short "Roles" paragraph.
- Out: any way to create, list or remove a grant outside tests; invites; "Shared with me"; organizations; pictures inline (Q2 a: not first); the React app beyond what `readMyPage`'s new fields need to keep compiling.

## Threat model
1. **A grantee does more than its role.** Every capability asks `roleOf` for exactly the role in R-0020 §5.4; a view grant cannot revise, set state, add images, resolve comments, read old versions or see the version list; no grant reaches take-down, put-back, visibility, pin or folders.
2. **A stranger learns a page exists.** Every refusal to a non-role caller is the existing unknown-page answer, byte for byte, over HTTP and MCP, for keys, connections and sessions alike.
3. **Access outlives its reason.** Deleting the grant row ends access on the next request; an archived or taken-down page and a suspended owner's page answer a grantee as unknown.
4. **The owner's account id leaks to a grantee** through labels, `createdBy`, state `by`, or any new field. Only the founder key and the account itself see `user:<id>`.
5. **The refactor weakens an existing check.** Owner, founder-key, public-viewer, guest-state and restricted-page behaviour is unchanged; every existing test passes without edits to its expectations (list any you had to touch and why).
6. **The account join moves or drops access wrongly.** Grants follow the absorbed account to the survivor; a clash keeps the survivor's grant; no grant is left pointing at the absorbed account.
7. **Limits are dodged through a grantee.** A grantee's writes count against the owner's allowance, not the grantee's.

## Acceptance criteria
1. Every existing test passes with its expectations unchanged; `scripts/smoke`'s test project passes.
2. With a grant row put in by a test, a second account's key, connection and session can each do exactly what the view column (view grant) or the edit column (edit grant) of R-0020 §5.4 allows; everything else gets the unknown-page answer, byte for byte, over both adapters.
3. A grantee gets the unknown answer on an archived page and on a suspended owner's page.
4. Deleting the grant row ends access on the next request.
5. A grantee's revise and comment count against the owner's limits.
6. Nothing a grantee reads contains the owner's account id; the founder key still sees it.
7. The account join carries grants as the threat model says.
8. `npx tsc --noEmit -p .`, `npx vitest run --project workers`, `npx vitest run --project smoke`, `npm run lint:react` and `scripts/work-check lint` pass. CI is the browser check: this session's browser is older than CI's.

## Budget / stopping condition
About 120 tool steps. Stop and report, with what is done committed, if R-0020's rules and R-0024 disagree, if a call site cannot be moved to `roleOf` without changing what an existing test expects, or if the D1 batch for the account join exceeds a limit.
Review rounds: 2
