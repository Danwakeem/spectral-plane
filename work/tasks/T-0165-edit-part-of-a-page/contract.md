---
id: T-0165
title: Design: change one part of a page without resending all of it
status: done
objective: INIT-003
assignee: architect
reviewer: none
aps: [AP-003, AP-009, AP-017, AP-025]
risk: standard
---

## Objective
Found by using the product (2026-12-17, FDN-082, LES-031): the project's own records now live on speck pages, and to add one log entry an agent must read the whole page (the current log page is small, the archives and the handoff page are 100 KB and more) and send all of it back through `revise_artifact`. That costs tokens on every entry, invites accidental changes to the rest of the page, and makes two agents writing the same page overwrite each other more often. The founder asked for the clean-up items from this dogfooding to be worked on.

AP-003: no competing pattern. AP-009: validation and authorization stay in the core. AP-025: no charge.

## Scope
- Read how a version is made today (`reviseArtifact` and `htmlBytesOf` in `packages/core/src/capabilities.ts`, the store, `workers/api/src/http.ts`, `mcp.ts`, `scripts/agent-artifact`), the page checks every version passes, version history and restore, comments pinned to element ids, and the page-state slots (which already change small pieces without a new version).
- Write `docs/research/R-0025-edit-part-of-a-page.md`, at most about 150 lines: two to four options with their cost, for example (a) an edit capability that replaces, appends to, or removes the element with a given `id` and stores the result as a normal new version; (b) exact text replacement in the stored html (old text must occur once), as code editors do; (c) keep records as state slots instead of html; (d) do nothing and split pages smaller. For each: what an agent sends, what is stored, how the page checks still apply to the whole result, what happens to comments and history, how conflicts are refused (base version), what it costs in Worker CPU and D1/R2 on the Free plan, and what an HTML-aware option would need given there is no HTML parser in the core today.
- Recommend one, with the smallest build task for it written so a worker could take it as a contract (capability name, inputs, refusals, adapters, tests, docs).
- List the choices that are the founder's, each with options and a recommendation. Do not decide them.
- Out: product code; changing how versions are stored; collaborative editing.

## Acceptance criteria
1. The report exists; each claim about current code cites a file and function.
2. The recommended build task could be handed to a worker as written.
3. `result.md` lists the founder's open decisions, or says there are none.
4. `scripts/work-check lint` passes.

## Budget / stopping condition
About 40 tool steps.
Review rounds: 0
