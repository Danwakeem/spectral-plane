---
id: T-0171
title: Two review follow-ups: the shared list starts from the grants, and an edit against an old version answers conflict
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017]
risk: standard
---

## Objective
Two notes from the independent reviews of T-0169 and T-0167, neither blocking then, both cheap now.

## Scope
1. `listShared` in `workers/api/src/store.ts` tests the grant with a subquery against every page row, so it cannot start from the `page_grants_grantee` index, and every Pages load runs it. Rewrite the query to start from the caller's `page_grants` rows and join the pages. It must return exactly the same rows, in the same order, with the same search and cursor.
2. `reviseArtifact` with `edits` and a base version that is no longer the current one answers `invalid_request` (T-0167 verification). Make it answer the way a whole-page revise against an old base answers (read the code to see what that is; if a whole-page revise has no such answer, stop and report). HTTP and MCP must answer alike. Update `scripts/agent-artifact edit` only if it reads that answer, and `workers/api/README.md` if it documents it.
- Out: any change to who sees what, new features, the other notes on the board card.

## Acceptance criteria
1. Every test in `workers/api/test/shared-with-me.test.ts` passes unchanged, and `EXPLAIN QUERY PLAN` for the new query (shown in result.md, run in a test or a scratch probe) uses `page_grants_grantee`.
2. A workers test shows an edit against an old base gets the same code and status as a whole-page revise against an old base, over HTTP and MCP; an edit against the current base still works.
3. `npx tsc --noEmit -p .`, `npx vitest run --project workers`, `npx vitest run --project smoke`, `bash scripts/agent-artifact.test.sh` (if the script changed) and `scripts/work-check lint` pass.

## Budget / stopping condition
About 60 tool steps. Stop and report if the rewritten query cannot give identical rows without a schema change.
Review rounds: 1
