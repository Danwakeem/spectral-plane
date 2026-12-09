---
id: T-0036
title: Let an agent take a published page down and put it back at the same link
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-002, AP-009, AP-014, AP-017, AP-025]
---

## Objective
An agent with a publish key can take a page down, so that its link answers exactly like a link that never existed, and can put it back later at the same link. A late or repeated request can never bring back a page that someone has taken down since. This is Task D of `docs/research/R-0005-init003-increment2-design.md` (§10), designed in §6.

## Rationale
INIT-003's first milestone is met (DIS-026), and agents can now show, read, update and restore pages from the shell (T-0035, #59). There is still no way to hide a page that should not be public, short of a founder editing the database by hand. Taking down is a safety control, so it ships without a feature flag (§6.3).

## Relevant decisions
- R-0005 §6 (6.1 to 6.5) and §10 "For every task" and "Task D" are the design. Where this contract is silent, R-0005 decides. If they conflict, stop and report it.
- **The receipt is the request's own** (§6.2): `takedownId` is `batchResult[0].results[0].id`, the `RETURNING id` of the batch's first statement, never a later `SELECT MAX(id)`. Put-back succeeds exactly when its `UPDATE links` changes a row; otherwise `conflict`.
- `takedowns.artifact_id` uses `ON DELETE CASCADE` (§6.2): D1 enforces foreign keys, and the nightly clean-up must keep working after a Worker rollback.
- §6.3: never behind a feature flag. Both capabilities must work while PostHog is unreachable.
- §6.5: nobody restores the production database. Already in `infra/MANUAL.md` (T-0033).
- FDN-031: any of our publish keys may act on any page whose link or ID its holder has. The `e2e` rule of R-0005 §4 still applies.
- FDN-031 decision 2: only the executive runs `scripts/agent-artifact` against production (harness rule merged in #58). The worker never calls production.
- AP-009: one capability in `packages/core`, HTTP and MCP as thin adapters. AP-014: files in R2, everything that changes together in D1. AP-017: tests exercise meaningful behaviour. R-0003 §3.5: migrations only add, and run before the new code.
- FDN-027: no timers in product code. FDN-009: TypeScript. FDN-008: tooling in Bash.

## Scope
- Migration `0003` (`takedowns`, with its index), as in §6.2.
- `takeDownArtifact` and `putBackArtifact` in the core, with `POST /v1/artifacts/{id}/take-down`, `POST /v1/artifacts/{id}/put-back` and the MCP tools `take_down_artifact` and `put_back_artifact`.
- `get_artifact` (HTTP and MCP) shows the latest take-down as `{id, createdAt, createdBy}`, or none.
- `scripts/agent-artifact take-down ID` and `put-back ID --takedown N`, with the existing exit codes (0 done; 1 refused, nothing changed; 2 usage; 3 unknown outcome). After an unknown take-down outcome, the message says to take the page down again and use the new number. Keep the protections T-0035's review established (key handling, strict 201/200 shape checks, no response bodies printed).
- New log events `take_down` and `put_back` in `log-guard.ts`'s closed set, with no values from requests.
- The smoke's take-down checks (criterion 8).
- `infra/MANUAL.md`: the "erasing for good" steps of §6.4.
- Docs: `workers/api/README.md`, the viewer's README if it changes, and the affected R-0003 sections.

## Non-goals
No preview images (Task E), no flag removal (Task F), no separate links per page, no sign-in or list of pages, no database restore procedure. No changes to how pages are served other than the take-down check. Don't take down any real page: the executive does that after the deploy.

## Threat model
In scope: two or more agents taking down and putting back at once, in any order, including delayed answers and equal timestamps; a late or repeated put-back undoing a newer take-down; an update or restore bringing a page back; a taken-down page being distinguishable from an unknown link to a guest (status, headers, body, `HEAD`, either host); a Worker rollback to before this task; PostHog unreachable; the `e2e` boundary; malformed input; and the agent command misreporting an outcome. Out of scope: a stolen key used on a page whose link or ID the thief has (accepted in FDN-031), changes made by hand in Cloudflare, and a database restore (§6.5).

## Acceptance criteria
1. After a take-down, `GET` and `HEAD` of the link equal an unknown link's answer in status, headers and body, on both hosts. After putting back, the same link shows the current version.
2. **The receipt is the request's own.** In the Workers runtime: A takes the page down, and its answer is held back; B takes it down; A's answer arrives. It holds the number of the row that A created, not B's. A's put-back with it gets `conflict`, **and** the link is still a 404. The same with equal timestamps.
3. Putting back twice with the latest number succeeds twice. Taking down twice gives two numbers, and only the second can be undone. After an unknown outcome, the command says to take the page down again and use the new number.
4. An update or restore during or after a take-down never shows the page.
5. Both work while PostHog is unreachable.
6. The `e2e` rule applies to both.
7. Increment 1's viewer and clean-up queries, and the ones now in production, copied into a test, keep the page down and delete an `e2e` page with take-downs (the rollback case).
8. The smoke takes its own page down, sees the 404, puts it back, and sees the page. It changes only pages made in the same run.
9. `scripts/ci-local` passes and CI is green. After the merge, the deploy run's log shows the take-down checks really ran (a green run alone isn't proof).
10. The work-check job doesn't grow by more than 30 seconds of new test time (it is already 9 to 13 minutes against a 15-minute limit). Report the new suites' own times in `result.md`.

## Dependencies
None. T-0035 is merged. Deploy order is the usual one: migration first, then the API, then the viewer.

## Reviewer definition of done
Work through the threat model. Try to bring back a page someone else took down, get another request's receipt, tell a taken-down page from an unknown link, make an update show a taken-down page, cross the `e2e` boundary, break the clean-up after a rollback, or get the agent command to report the wrong outcome. Blocking: any of these, a break in an existing link, or an unmet criterion. A failure outside the threat model is a note.

## Budget / stopping condition
One PR, at most three review rounds. Stop and report if a criterion needs a new Cloudflare resource, permission or credential.

## Changes
none
