---
id: T-0161
title: Leave Notion: agents read the project's records from speck pages
status: in-review
objective: INIT-003
assignee: executive
reviewer: founder
aps: [AP-020, AP-009]
risk: standard
---

## Objective
Founder, 2026-12-17 (FDN-082): stop using Notion and run the project on Spectral Plane itself, through its MCP connector. Chosen: the executive log and the principle records live on restricted pages in the founder's account; Notion is kept read-only as a backup.

AP-020: Notion was the temporary store. AP-009: nothing here changes a capability.

## Scope
- Done outside the repository, by the executive with the founder's connector: every Notion record the instructions name is copied to a restricted speck page, and the log copy is checked against Notion by an agent that did not write it.
- In the repository: `AGENTS.md` ("Sources of truth"), `.opencode/agents/executive.md`, `.opencode/commands/resume.md`, `.claude/commands/team-resume.md` and `.opencode/skills/spectral-context/SKILL.md` point at those pages by artifact ID instead of Notion. No view link is written (the repository is public; a restricted page cannot be opened by its ID alone).
- Out: deleting or changing anything in Notion; the `notion_*` permission lines of the agent files and the Notion tools allowed in `.claude/settings.json` (harmless once nothing asks for them; removing them is a later clean-up); product code.
- These are governance files: the executive proposes the change in this pull request and the founder merges it.

## Acceptance criteria
1. Every page the changed instructions name exists, is restricted, and is read with the founder's connector.
2. All 163 log entries and all 25 AP records are on the pages, and an independent check of the log against Notion is recorded in `result.md`.
3. No instruction file tells an agent to read or write Notion.
4. `scripts/work-check lint` passes.
5. After the merge (the founder): a new executive session started with `/team-resume` reads the log's current page without touching Notion.

## Budget / stopping condition
About 60 tool steps and six subagents. Stop before anything that deletes from Notion.
Review rounds: 0
