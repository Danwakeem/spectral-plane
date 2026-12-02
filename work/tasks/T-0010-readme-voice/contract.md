---
id: T-0010
title: Use first person in the project README
status: in-progress
objective: INIT-003
assignee: worker
reviewer: none
aps: [AP-017, AP-024]
---

## Objective
Ship the approved first-person project description without a role title.

## Rationale
Make the README sound like the person writing it while preserving who decides what.

## Relevant decisions
- AP-017: “Favor fast tests with meaningful behavioral confidence”; novel features need independent verification. This copy-only change needs no separate reviewer.
- AP-024: Agents merge in accordance with approved product direction.
- FDN-001 / FDN-007: The assignee owns delivery through merge, using the bot wrappers for GitHub actions.

## Scope
- Publish the prepared one-paragraph edit to `README.md` and complete task records.

## Non-goals
- Renaming roles in governance, Notion, or other files; changing the banner.

## Acceptance criteria
1. The supplied README paragraph is unchanged; it uses first person, contains no role title, and retains the split between human decisions and agent execution.
2. The existing GitHub checks pass before merge through normal branch protection.

## Dependencies
- The approved README edit is already present in the worktree.

## Budget / stopping condition
One docs-only PR. Check the diff, run CI, and stop after merge or report a blocker per the outage procedure.

## Changes
None.
