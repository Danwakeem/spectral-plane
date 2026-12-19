---
id: T-0178
title: Agents may no longer call Notion; the context skill says how to change a page
status: in-review
objective: INIT-003
assignee: executive
reviewer: founder
aps: [AP-020, AP-003]
risk: standard
---

## Objective
The clean-up T-0161 left for later (FDN-082: the project's records live on speck pages; Notion is a read-only backup that is no longer consulted), and the two additions the review follow-ups asked the context skill to carry (FDN-084, `edits`; FDN-083, `scope: "shared"`).

AP-020: Notion was the temporary store. AP-003: one way to read and write the records, not two.

## Scope
- `.opencode/agents/architect.md`, `reviewer.md`, `worker.md`: the three lines that allowed Notion's read tools are removed. The line that denies every Notion tool stays, so these agents can call none.
- `.claude/settings.json`: the five Notion tools are removed from the list allowed without a prompt.
- `.opencode/skills/spectral-context/SKILL.md`: a short section on changing a page with `edits`, and on `scope: "shared"`.
- Out: anything in Notion itself; product code; `AGENTS.md`.
- These are governance files: the executive proposes the change in this pull request and the founder merges it.

## Acceptance criteria
1. No agent file allows a Notion tool, and `.claude/settings.json` allows none.
2. `.claude/settings.json` is valid JSON.
3. `scripts/work-check lint` passes.

## Budget / stopping condition
About 20 tool steps. Stop before anything that writes to Notion.
Review rounds: 0
