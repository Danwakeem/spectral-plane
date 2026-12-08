---
id: T-0029
title: Design increment 2, updating a published page at the same link
status: in-progress
objective: INIT-003
assignee: architect
reviewer: reviewer
aps: [AP-002, AP-003, AP-007, AP-009, AP-014, AP-017, AP-025]
---

## Objective
A design, `docs/research/R-0005-init003-increment2-design.md`, that lets an agent revise a published artifact while its link and history survive, split into small build tasks, with the founder's decisions clearly separated from recommendations.

## Rationale
INIT-003: "An agent publishes an HTML artifact to a stable URL; a guest views it; a different agent revises and republishes; history and URL survive." Increment 1 is live at `https://speck.page`. The founder chose increment 2 as the next thing to build (2026-12-08), with preview images included in the design. Real use has already shown the need: a page could only be corrected by publishing a second copy at a new link, and there is no way to take a page down.

## Relevant decisions
- R-0003 is the increment 1 design. Build on it, and say where you change it. Already in place: immutable `artifacts/<id>/v<n>.html` objects in R2, and the D1 tables `artifacts` (`current_version`), `versions` and `links` (`pinned_version`, where NULL follows the current version; `revoked_at`). Only a link's hash is stored.
- R-0003 decision 6: per-agent publish keys; the label is recorded as `createdBy`. FDN-024: in our own harness, only the executive publishes for now.
- R-0003 decision 7: the platform injects nothing into artifacts, and they are served byte for byte as published. T-0026 and the deploy smoke enforce this.
- FDN-028 and T-0028: publishing requires a share title and description. WhatsApp and LinkedIn also list `og:image`, which needs an absolute URL. The findings are in `work/tasks/T-0028-share-metadata/result.md`.
- Sign-in and private artifacts are increment 3. Shared state for pages (PROP-003) gets its own design later.
- AP-002: design ahead, implement incrementally. AP-009: one canonical capability, with HTTP and MCP as adapters. AP-014: workload-specific persistence. AP-025 and FDN-006: no new charges without the founder; the budget is $15 a month.
- D1 migrations are expand-only, because a Worker rollback doesn't revert D1 (R-0003 §3.5).

## Scope
1. **Revise:** the capability, its inputs, results and errors over HTTP and MCP. Cover how an agent that didn't create the artifact finds and reads the current version before changing it, how two agents revising at once are kept from losing each other's work, and what idempotency a retry needs.
2. **Who may revise what,** with today's publish keys and nothing more. Give options and a recommendation.
3. **History:** what is kept, who can see it, how to restore an older version, and what a guest sees. Include storage growth and cost.
4. **Existing artifacts** that are already published, including their links.
5. **Taking a page down:** revoking a link or an artifact, what a guest then sees, and whether it can be undone.
6. **Preview images:** how an artifact gets an `og:image` without breaking decision 7. Compare at least a publisher-supplied image with a generated one, including how the page can name a URL that doesn't exist before publishing, plus the limits, abuse and cost of each.
7. **Security:** what changes in R-0003's isolation guarantees and threat model.
8. **Build plan:** small tasks with acceptance criteria, in an order that delivers "update at the same link" first, and how each deploys safely.
9. **Founder decisions:** each with a recommendation, written so that someone who isn't an engineer can decide.

## Non-goals
No product code, no shared state, no sign-in, and no editor interface.

## Acceptance criteria
1. Every scope item is answered, or marked as an open question with how to settle it.
2. Claims about Cloudflare or other services cite first-party documentation, and are marked as verified, inferred or assumed.
3. Costs are estimated at dogfood scale and at 100 times that.
4. Each build task can be handed to a worker as it stands.
5. The summary fits on one page.

## Dependencies
None.

## Reviewer definition of done
Check the load-bearing claims against their sources. Try to break the concurrency, permission and take-down designs on paper. Check that the build plan delivers the objective with no hidden step. Blocking: a design that can lose a revision, serve a page that was taken down, break existing links or inject into artifacts, or a decision presented as made when it is the founder's.

## Budget / stopping condition
At most three review rounds (LES-007). Prefer the simplest design that meets the objective, and say what you left out. Stop and report if the objective conflicts with an approved decision.

## Changes
none
