---
id: T-0033
title: Let an agent update a published page at the same link, and restore an older version
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-002, AP-007, AP-009, AP-014, AP-017]
---

## Objective
An agent with a publish key saves a new version of a page, and everyone with the link sees it the next time they open the page. No update is ever lost, and an older version can be restored. This is Task B of `docs/research/R-0005-init003-increment2-design.md` (§10), behind the flag `spectral-revise`.

## Rationale
INIT-003: "a different agent revises and republishes; history and URL survive." T-0032 (#53) is live since 2026-12-09: agents can find and read a page, and the smoke waits for the API version it deployed. On the first deploy, Cloudflare's version ID matched Wrangler's and the gate took about 7 seconds.

## Relevant decisions
- FDN-031: any of our publish keys may act on any page whose link or ID its holder has. Every version is kept, and guests see only the newest.
- R-0005 §3 (revising), §4 (the `e2e` rule), §5 (history and restoring), §6.5 (no database restore) and §10 "For every task" and "Task B". Where this contract is silent, R-0005 decides. If they conflict, stop and report it.
- AP-009: one capability in `packages/core`, with HTTP and MCP as thin adapters. AP-014: files in R2, everything that changes together in D1. AP-017: tests exercise meaningful behaviour.
- R-0003 decision 7: the platform injects nothing, and pages are served byte for byte. R-0003 §3.5: migrations only add, and flags fail closed.
- FDN-027: no timers in product code. FDN-009: TypeScript. FDN-008: tooling in Bash.

## Scope
- `reviseArtifact` in the core, with `html` or `fromVersion`, the `conflict` code, and random file names for new versions. Both adapters.
- The flag `spectral-revise`, checked in the adapters after the key.
- The nightly clean-up lists each file once, because a restored version shares one.
- The smoke's update checks.
- `infra/MANUAL.md`: the rule of R-0005 §6.5. Also the founder's answers on expiry: `spectral-state-token` keeps 2027-12-06, with a lifetime of one year by the founder's choice, and the PostHog management key now expires after one year (about 2027-12-08, reported by the founder on 2026-12-08; the exact date isn't verified).
- Docs: `workers/api/README.md` and the R-0003 sections this changes.

## Non-goals
No agent command (Task C), take-down (Task D), images (Task E), sign-in or list of pages. No change to the viewer, to publishing, or to existing file names. No idempotency keys, and no sweep of unused files.

## Threat model
In scope: two or more agents updating at once, in any order; retries after a lost answer or an unclear database result; a Worker rollback at any point; a key used on a page it may not touch; a flag service that is down; and malformed input. Out of scope: a stolen key used on a page whose link or ID the thief has (accepted in FDN-031), changes made by hand in Cloudflare, and a database restore (§6.5).

## Acceptance criteria
1. After an update by a different label, the **same link** shows exactly the new bytes, and version 1 can still be read unchanged.
2. Two updates from the same base, forced to overlap between the file write and the database write, in both orders: one is saved and the other gets `conflict`. Every version's bytes match its stored hash.
3. The same request sent again gets `201` with the `version` saved the first time and adds no version. `currentVersion` and `live` are the present ones. Tested: the database saved but the answer was lost; the database call failed and nothing was saved, so the retry saves it; A saved version 2, B saved version 3, and A's retry gets `version: 2, currentVersion: 3`; the page's link was revoked in between, so the retry says `live: false`. Different bytes, title or author get `conflict`.
4. Restoring version 1 over version 2 gives version 3 with version 1's bytes and title, without a new file. It works for a page without share metadata. A missing file gives `not_found` and changes nothing.
5. Refused: both or neither of `html` and `fromVersion`; a `baseVersion` that is missing, not a whole number, or in the future. New HTML is held to the publish checks.
6. A page created by increment 1's code (fixture: `v1.html`, no version title) updates correctly, and its history keeps its first title.
7. Updating a page whose link is revoked saves the version, answers `live: false`, and the link stays a 404.
8. The rollback case: the viewer's and the clean-up's queries now in production, copied into a test, work on updated artifacts. The clean-up tests check the files in R2 as well as the rows, and that a page not created by `e2e` keeps all of both. The smoke changes only pages made in the same run.
9. The flag can't change authorization (extend the existing matrix). With it off or unreachable, nothing is written, and the answer is the "switched off" one of R-0005.
10. The smoke, when the flag is on for `e2e`: publish, update, view the same link, get a conflict, repeat, restore. If the **first** update answers "switched off", it prints `smoke: revise: OFF, not checked` and passes. After the first update has worked, every later step must pass.
11. `scripts/ci-local` passes, CI is green, and after the merge the deploy run's log shows that the update checks really ran.

## Dependencies
The executive creates the flag (off) and targets `e2e` before the merge, and rolls it out after criterion 11. T-0030 (#52) is rewriting `scripts/deploy-guard.test.sh`: tell the executive before changing that file.

## Reviewer definition of done
Work through the threat model. Try to lose an update, show one agent's bytes as another's, get two versions from one request, tell "not permitted" from "unknown", update across the `e2e` boundary, or write anything with the flag off. Blocking: any of these, a break in an existing link, or an unmet criterion. A failure outside the threat model is a note.

## Budget / stopping condition
One PR, at most three review rounds. Merge only after the executive relays a passing verdict and confirms the flag. Stop and report if a criterion needs a new Cloudflare resource, permission or credential.

## Changes
none
