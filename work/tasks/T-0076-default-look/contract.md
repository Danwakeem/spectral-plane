---
id: T-0076
title: Design a default look, so a page made without a style request still comes out pretty
status: in-progress
objective: INIT-003
assignee: architect
reviewer: reviewer
aps: [AP-003, AP-009, AP-014, AP-017]
risk: standard
---

## Objective
The founder asked (2026-12-13): when people make sites on Spectral Plane with their agents and name no particular style, the result should default to "some very pretty UI style". Design how the product makes that happen, for any agent (Claude, ChatGPT, Cursor and others now connect through `https://app.speck.page/mcp`). This is a design task: it writes a research report and may add local, free experiments; it changes no product code.

The founder will send example sites they find clean. They have not arrived yet: design the mechanism so that the look itself is a small, replaceable thing, and say exactly what you need from the examples.

## Scope
- Write `docs/research/R-0013-default-look.md`, short (aim for under 200 lines): purpose first, plain language, a recommendation with every decision, and the reply the founder can type. Mark claims about outside products **[read]** or **[inferred]**.
- Start from the code map in `AGENTS.md`, `workers/api/src/mcp.ts` (the tool descriptions and any server instructions agents see), `workers/view/src/index.ts` and `workers/view/README.md` (the security headers and what a page may load: the Content-Security-Policy, `/_sdk/`), `docs/research/R-0003-init003-increment1-design.md` only for the section on the UI SDK and the isolation model, and how the three real pages published today were written (the executive can read them; ask in your result if you need their HTML: "The Department of Unnecessary Ghosts", "Intergalactic Department of Unnecessary Decisions", "Sir Quacksworth, Senior Rubber Duck Engineer").
- Compare the ways the product could set a default look, with what each costs and where it fails:
  1. **Words to the agent:** guidance in the MCP server's instructions or in `publish_artifact`'s description (a short style guide the agent follows when the person named no style). What agents actually read, how long it may be, and how reliably different agents follow it.
  2. **A tool the agent calls first:** for example a `get_style_guide` or starter-template tool that returns a stylesheet, tokens and one or two page skeletons, with `publish_artifact` saying to call it when no style was asked for.
  3. **A stylesheet we serve:** a versioned default stylesheet under `/_sdk/` on the artifact origin that a page links in one line, so pages stay small and the look can improve later; what the viewer's Content-Security-Policy allows today, and what changing a served stylesheet does to pages already published (AP on durable artifacts: a published page must not change under its reader unless that is the stated behaviour; propose versioned, immutable addresses).
  4. **Styling applied by the viewer** to pages that bring no style of their own. Say why this is or is not acceptable against the isolation model and the promise that we serve what the agent published.
  Combinations are allowed; recommend one path and the smallest first step.
- **How "no style was specified" is decided**, and by whom (the agent, from the person's request; never the server guessing from HTML).
- **How a person or an account could later choose a different default** (a named theme, or their own), without building it now.
- **What the look needs to cover** to be useful for the pages people really make: type scale, colour in light and dark, spacing, buttons and form controls, cards, tables, a small set of layout skeletons, motion kept modest, and accessibility floors (contrast, focus, reduced motion, phone widths). Fonts: system fonts or self-hosted under `/_sdk/`, and why not a third-party font host (privacy, the CSP).
- **How we would know it worked:** a cheap, repeatable check (for example the same three prompts given to an agent with and without the default, the pages opened in the browser test stack and captured), and what the smoke could check.
- **What you need from the founder's examples**, as a short list of questions (which of type, colour, density, corners, shadows, imagery they like in each), so the examples turn into tokens without a long back-and-forth.
- The build tasks that follow, in order, each one reviewable pull request with acceptance criteria checkable end to end. The first should be small enough to ship without the examples (the mechanism with a plain, careful placeholder look), the second swaps in the look from the examples.
- Decisions that are the founder's, numbered L1…, few.
- Out: writing product code, choosing the final look, building themes or a theme picker, React or any framework choice (still open, AGENTS.md).

## Acceptance criteria
1. The four approaches are compared with their failure modes, and one path is recommended with its smallest first step.
2. The report says what the viewer's current policy allows a page to load and what, if anything, must change, and that already published pages do not change under their readers.
3. The questions for the founder's examples and the check that shows the default works are both concrete enough to run.
4. The build tasks are ordered with acceptance criteria; `scripts/work-check lint` passes; no file outside the report, `experiments/T-0076/` and this task's directory changes.

## Budget / stopping condition
About 70 tool steps. If the viewer's isolation model rules out every approach but words to the agent, say so with the evidence and design that one well.
Review rounds: 0
