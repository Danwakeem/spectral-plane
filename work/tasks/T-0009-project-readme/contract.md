---
id: T-0009
title: Publish the project README and approved Prism Orbit banner
status: in-progress
objective: INIT-003
assignee: worker
reviewer: none
aps: [AP-017, AP-020, AP-024]
---

## Objective
Ship the founder-approved README and the final 8-bit Prism Orbit banner.

## Rationale
Give repository visitors an accurate introduction to Spectral Plane and its first planned product milestone.

## Relevant decisions
- AP-017: “Favor fast tests with meaningful behavioral confidence”; novel features need independent verification. This is a documentation and static asset change, not novel product functionality.
- AP-020: “Technical guidance belongs in the repository”; Notion is the temporary home for high-level context. The founder approved publishing organization records in the repository while keeping Notion private.
- AP-024: Agents merge in accordance with approved product direction; escalate uncertainty.
- FDN-001 / FDN-007: The assignee owns delivery through merge; use the bot wrappers for GitHub actions.

## Scope
- Deliver the prepared root `README.md` and `docs/brand/prism-orbit.svg` supplied in the task worktree.
- Add the required task result and complete the delivery workflow.

## Non-goals
- Shipping the unused design variants, changing product code, publishing Notion pages, or managing preview infrastructure.

## Acceptance criteria
1. README uses the approved Prism Orbit banner at the top and distinguishes the planned publish/view/revise loop from what the repo contains today.
2. README relative links resolve, the SVG parses and its internal references resolve, and only the selected banner is added under `docs/brand/`.
3. Local CI passes, the GitHub PR has passing required checks, and the assignee merges through normal branch protection.

## Dependencies
- Founder approval given in chat; final README and SVG are staged for handoff as working-tree files, not yet added to the index.

## Budget / stopping condition
One docs-only PR. Verify once locally, follow CI, and stop after merge or report a blocker. If required CI is absent for 15 minutes, follow the outage procedure without bypassing protections.

## Changes
None.
