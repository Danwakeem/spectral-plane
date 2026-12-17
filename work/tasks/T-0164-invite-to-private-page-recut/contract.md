---
id: T-0164
title: Design: the shortest build order to invite a person to a private page
status: done
objective: INIT-003
assignee: architect
reviewer: none
aps: [AP-003, AP-009, AP-017, AP-025]
risk: standard
---

## Objective
Founder, 2026-12-17: start on whatever is needed to invite people to a private page. `docs/research/R-0020-*.md` (revision 2, accepted: FDN-067 to FDN-069) already decides the model: invite by a single-use link shown once, `page_grants`, `roleOf`, view or edit, "Shared with me", every refusal the unknown answer. But its build order puts sharing a Personal page with a person at B5, after organizations (B3) and organization members (B4). B1 (restricted pages) is live. The founder has no organization and no second user yet; what they asked for is the B5 outcome.

AP-003: no competing pattern: this re-orders an accepted design, it does not redesign it. AP-009: capabilities in the core. AP-025: no charge, no new resource.

## Scope
- Read R-0020 revision 2 (§5, §7.3, §8.4, §10, §11, §13) and the code as it is on `main` (`mayActOn` / `mayReach` in `packages/core/src/capabilities.ts`, the store, migrations, `workers/api/src/app.ts` for form posts that show a secret once, the React app's routes).
- Write `docs/research/R-0024-invite-to-a-private-page.md`, at most about 250 lines: the smallest sequence of build tasks (aim for two or three) that ends with "the founder shares a Personal restricted page with a second account, view or edit, by an invite link", with organizations left for later. For each task: what it builds (capabilities, store, migration number, adapters, screens), its acceptance criteria as a person would observe them, its risk (`boundary` where it decides who reads or acts on a page), what it needs first, and the founder's steps to try it.
- Say exactly which parts of R-0020's B3 and B4 are pulled forward (for example `roleOf` rules for owner and grant, the `invites` table with kind `page`, the invite page, the hop and resume) and which stay behind, and show that building organizations later still fits without a migration that rewrites data or a second rule engine.
- Say whether B2 (pictures inline for restricted pages) must come first for an invited person to see a page's pictures, from the code, not from memory.
- List anything R-0020 left to decide that this order forces now, each as a question for the founder with options and a recommendation. Do not decide them.
- Out: writing product code; changing R-0020 itself; organizations; email.

## Acceptance criteria
1. The report exists, names every table, capability and screen each task touches, and each claim about the current code cites a file and function.
2. A worker could be given each task as a contract without reading R-0020 in full.
3. `result.md` lists the founder's open decisions, or says there are none.
4. `scripts/work-check lint` passes.

## Budget / stopping condition
About 60 tool steps. If the order cannot be cut shorter than R-0020's without contradicting a founder decision, say so and stop.
Review rounds: 0
