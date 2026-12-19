---
task: T-0178
author: executive
---

## Summary
A proposal for the founder to merge. The worker, reviewer and architect agents can no longer call any Notion tool, Claude Code sessions no longer have Notion tools allowed without a prompt, and the `spectral-context` skill says how the executive changes a record page.

## What changed
- `.opencode/agents/architect.md`, `reviewer.md`, `worker.md`: removed the `allow` rules for `notion_notion-fetch`, `notion_notion-search` and `notion_notion-query-data-sources`. The `notion_*` `deny` rule is kept.
- `.claude/settings.json`: removed `mcp__Notion__notion-fetch`, `-search`, `-query-data-sources`, `-update-page` and `-create-pages`.
- `.opencode/skills/spectral-context/SKILL.md`: new section "Changing a page (the executive)".

## Checks run
- `grep -rni notion .opencode/agents .claude/settings.json`: only the three `notion_*` deny rules and one sentence in `executive.md` about the archive pages remain.
- `.claude/settings.json` parses as JSON.
- `scripts/work-check lint`: passes.

## Not checked
- No OpenCode session was started with the changed agent files, so that the deny rule alone refuses a Notion call there is read from the files, not shown.

## Effect to expect
A Claude Code session that calls a Notion tool is now asked for permission first. Nothing should call one.
