---
id: T-0032
title: Let an agent find and read a published page by its link or ID
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-002, AP-007, AP-009, AP-014, AP-017]
---

## Objective
An agent with a publish key can look a page up by its link or ID, see its history, and read any version exactly as it was published, over HTTP and MCP. This is Task A of `docs/research/R-0005-init003-increment2-design.md` (§10), the first step towards updating a page at the same link.

## Rationale
INIT-003: "a different agent revises and republishes; history and URL survive." A different agent must be able to find and read a page before it can change it. The founder approved all six decisions in R-0005 §1 on 2026-12-08 (FDN-031).

## Relevant decisions
- FDN-031: any of our publish keys may act on any page whose link or ID its holder has. Every version is kept, and guests see only the newest.
- R-0005 §3.1 (capabilities, routes, results), §4 (the `e2e` rule) and §10 "For every task" and "Task A". Where this contract is silent, R-0005 decides. If they conflict, stop and report it.
- AP-009: one capability in `packages/core`, with HTTP and MCP as thin adapters. AP-014: files in R2, everything that changes together in D1. AP-017: tests exercise meaningful behaviour.
- R-0003 decision 7: the platform injects nothing, and pages are served byte for byte.
- R-0003 §3.5: D1 migrations only add, because a Worker rollback doesn't revert D1.
- FDN-027: no timers in product code. FDN-009: TypeScript. FDN-008: tooling in Bash.

## Scope
- Migration `0002`: the nullable column `versions.title`.
- `getArtifact` by ID or link, with the newest 100 versions, and `readArtifact`: both adapters.
- The `e2e` rule: that key acts only on pages it created, and other keys never act on those. Both refusals are `not_found`.
- `/healthz` reports the Worker version, and the smoke waits for the version it just deployed, for at most 60 seconds.
- Docs: `workers/api/README.md` and the R-0003 sections this changes.

## Non-goals
No updating, restoring, taking down or images (Tasks B, D and E), no agent command (Task C), no list of all pages, no sign-in, no feature flag, and no change to the viewer.

## Acceptance criteria
1. An artifact published by one label is found by another label, by ID, by full link on either host, and by bare link ID. `readArtifact` returns exactly the published bytes over both adapters, for a page with a leading byte order mark, non-ASCII text and a trailing newline, and for one without a trailing newline.
2. Unknown, malformed and not-permitted IDs and links get the same `not_found`. `e2e` can't read another label's artifact, and the reverse.
3. A row without a version title shows the artifact's title.
4. A revoked link is found with a key, and its `revokedAt` is shown.
5. The API never builds, repeats or adds a link to a response. A link that the publisher wrote in the HTML or title is returned as it is. No link appears in an API address or a log line.
6. The smoke finds its own page by link and reads its bytes over HTTP and MCP. With stubs, it waits for an old version and fails after the limit.
7. The code now in production works against the migrated database (the rollback case), shown by a test with its queries copied in.
8. `scripts/ci-local` passes, CI is green, and after the merge the deploy run's log shows that the deploy and the new smoke checks really ran.

## Dependencies
None. T-0030 changes only `scripts/deploy-guard.test.sh`. If this task must add cases there because `deploy-guard` changes, tell the executive first, so that the two PRs don't collide.

## Reviewer definition of done
Try to read across the `e2e` boundary, tell "not permitted" from "unknown" by status, body or headers, get a link into a log or an API address, and find bytes that don't survive the round trip. Check that the smoke can't pass against an old version. Blocking: any of these, a migration that does more than add, or an unmet criterion.

## Budget / stopping condition
One PR, at most three review rounds (LES-007). Merge only after the executive relays a passing verdict. Stop and report if a criterion needs a new Cloudflare resource, permission or credential.

## Changes
none
