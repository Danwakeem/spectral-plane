---
id: T-0042
title: Design shared state for a page, serving the founder action inbox and the wish list
status: in-progress
objective: INIT-003
assignee: architect
reviewer: reviewer
aps: [AP-002, AP-003, AP-007, AP-009, AP-014, AP-017, AP-020, AP-025]
risk: boundary
---

## Objective
A design, `docs/research/R-0007-shared-state-design.md`, that lets a published page keep a small amount of shared state that visitors and agents can read and change, split into small build tasks, with the founder's decisions separated from recommendations. The founder asked on 2026-12-11 to build PROP-004 (a founder action inbox on speck.page) and, if possible at the same time, PROP-003 (living artifacts), and to move off Notion.

## Scope
- One state mechanism that serves both use cases (FDN-030): the action inbox (the executive posts items, the founder answers on the page, the agent sees the answer) and the wish list (guests mark a gift as taken, ideally hidden from the list's owner).
- Answer PROP-003's questions: who may write (anyone with the link, a per-page secret, or sign-in), abuse and limits, how a sandboxed page reaches its own state without gaining any other access (R-0003 §1.5 says to revisit the isolation model first), storage (AP-014), privacy, and cost within the $15 budget (FDN-006) on Cloudflare (FDN-004).
- How an agent learns of a change: say what is possible now (reading on demand, or an hourly check in a cloud session) and what push delivery would need. Browser notifications are optional: say what they would require, and do not design them unless they are nearly free.
- Whether the inbox needs founder-only sign-in pulled forward from increment 3, or can start with something smaller. The inbox holds the founder's decisions, so say plainly who could read and who could answer under each option.
- A staged plan to leave Notion (AP-020: Notion is temporary): the executive handoff, then the executive log, then the AP records. For each, say what it needs from this design, what it can do with today's features (publish, read by link, update at the same link, history), and how export and backup work before the move.
- The build plan: small tasks in order, each with observable criteria and its flag, the smallest first slice that the founder can use for real, and which tasks are `risk: boundary`.
- Out: writing product code; sign-in design beyond what the inbox needs; changes to AP records or governance files (propose them).
- The stage (AGENTS.md, "What matters now"): one user, no outside users. Design for that; list scale and edge cases as open questions, not requirements.

## Acceptance criteria
1. The report states, for each use case, what a person does and sees, step by step, and which capability each step calls (AP-009: capabilities validate and authorize; adapters stay thin).
2. Every founder decision is listed in one section with options, a recommendation and a reply the founder can type; nothing undecided is presented as decided.
3. The isolation section says exactly which guarantee of R-0003 §1.5 changes, what a hostile page could now do that it could not before, and how each of the three boundaries (publish keys, take-down, what the public viewer serves) still holds.
4. Cost is shown with arithmetic a reviewer can recompute from cited public pricing, with retrieval dates.
5. The Notion plan says which of the three moves can start before any shared-state code exists, and what each still lacks.

## Threat model
A page is written by an agent and may be hostile or simply wrong; a guest may be hostile; anyone may obtain a link. The design must consider: a page reading or changing another page's state; a page or guest using the state channel to reach the API with more authority than the state itself; state used to carry out what a guest types; unbounded writes (cost, storage); state surviving take-down; and the owner learning what guests asked to hide. Out of scope: attacks on Cloudflare or PostHog themselves, and denial of service beyond simple limits.

## Dependencies
- R-0003 (§1.5 isolation), R-0005 (§11 "Pages with shared state come next", §12), `workers/api/README.md`, `workers/view/README.md`. Read only the sections you need.
- The AP wordings are quoted in R-0005 and in earlier design contracts (`work/tasks/T-0029-*/contract.md`, `work/tasks/T-0011-*/contract.md`).

## Budget / stopping condition
About 80 tool steps. If the isolation question has no acceptable answer, stop and report the options instead of forcing one.
Review rounds: 1
