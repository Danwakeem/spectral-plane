---
id: T-0027
title: Build a delivery-metrics dashboard page from the founder's request
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-007, AP-017]
---

## Objective
Answer this request from the founder (2026-12-07), quoted word for word:

> Could you analyze our git ops and put together a dashboard for Dora metrics? I am mostly curious how many iterations PRs have and how long CI runs for and how it has grown as we have added code and features. It's okay if the site uses a snapshot of static data.

## Rationale
This is the first page a person has asked an agent to make for Spectral Plane. It should be useful, and it is also an experiment: the founder wants to see how an agent responds to a plain request. The executive deliberately gives no design advice and no metric definitions. Those choices are yours.

## Relevant decisions
- The page is published as a Spectral Plane artifact. What an artifact can do, and how to use the self-hosted UI SDK, is in `workers/api/README.md` and `workers/view/README.md`.
- FDN-024: only the executive publishes. You deliver the file, and the executive publishes it.
- The repository is public and the page will be too. Use only public repository data: git history and GitHub's record of pull requests, reviews, comments and workflow runs. Nothing from Notion.
- AP-017: numbers come from a deterministic script, not from reading and estimating.

## Scope
In `work/tasks/T-0027-dora-dashboard/`:
1. `dashboard.html`, the page.
2. The script that collects the data, and the data snapshot it produced.
3. `result.md`, including an **experience report**: how you read the request, what you assumed, where you got stuck, and what our instructions were missing or got wrong. Be frank; this is half the point of the task.

## Non-goals
No live data, no product code, no CI change and no new dependency.

## Acceptance criteria
1. The page answers the founder's questions, and a reader can tell how each number was defined and what the data can't show.
2. Every number on the page can be reproduced from the snapshot, and the snapshot from the script.
3. The page works under the viewer's restrictions, checked in a local browser through the local stack, with no errors caused by the page.
4. Nothing private is in the page, the data or the script.
5. `scripts/ci-local` passes, and CI is green.

## Dependencies
None.

## Reviewer definition of done
Recompute the headline numbers independently from GitHub and git. Check that definitions are stated and fair, and that the page works in a browser at desktop and phone widths. Blocking: a wrong or misleading number, anything private, or a page that breaks in the viewer.

## Budget / stopping condition
One PR, at most three review rounds (LES-007). Use read-only GitHub calls and keep the number reasonable. Merge only after the executive relays a passing verdict.

## Changes
none
