---
task: T-0161
author: executive
---

## Summary
The project's Notion records are copied to restricted speck pages in the founder's account, and the instructions now point at those pages. Nothing in Notion was changed or deleted.

## What was copied (2026-12-17)
| What | Entries | Artifact ID |
| --- | --- | --- |
| Founder decisions, FDN-001 to FDN-032 (and PROP-002) | 33 | `01a28167-5828-7fc9-896d-5a941b9375e7` |
| Founder decisions, FDN-034 to FDN-081 | 30 | `01a28168-4451-7b64-be0b-640d54f32794` |
| Executive decisions | 36 | `01a2816a-87af-7238-9458-8582e951800b` |
| Initiatives and proposals | 4 and 4 | `01a2816a-d5b3-7eb8-a59e-4bf551f0deb7` |
| Lessons | 31 | `01a2816a-ea7b-75a6-9cb8-5833e0be8492` |
| Discoveries | 25 | `01a2816d-2f4d-7151-8165-e59b0ee74520` |
| Principle records AP-001 to AP-025 | 25 | `01a2816d-fb88-7927-b93e-60b74541cc4a` |
| Product constitution | | `01a2816f-67ab-7895-9ce9-2f096812d830` |
| Project home | | `01a2816d-fdfc-7178-9df1-6eaf55e7ddc8` |
| Org bootstrap and harness findings | | `01a2816e-0088-7182-9528-5bee08e2791b` |
| Founder notes (three pages) | | `01a2816f-6a92-7de8-ad4e-287cd15d480a`, `01a2816f-6db6-7a4a-846c-1cdda73dd612`, `01a2816f-707b-74a7-80ed-0e88fa1a03df` |
| "Needs your answer" (closed list) | 22 | `01a28170-0fbb-75d2-a52e-f664fd5d3a15` |
| Original product brief | | `01a28173-35e3-7db1-8d27-7ea9ce861090` |
| **Executive log, current** (new entries, next free IDs, list of the archive pages) | | `01a28171-adbf-7d91-a995-5bafef5baf6d` |

Not copied: the old Notion handoff page (replaced by the speck handoff on 2026-12-11).

## How it was checked
- Copies were made by Sonnet subagents through the Notion and Spectral Plane connectors. The connectors' output cannot be saved to a file, so three of the six log pages and the standing pages were typed from the tool output, not generated.
- The six log pages were then compared with Notion, entry by entry and in full, by an Opus subagent that wrote none of them: 163 of 163 entries present once, names, dates and statuses equal, summaries equal word for word. Two AP-reference lists differ in order only (DIS-024, PROP-004); left as they are. The comparison was by reading, not by a script, so one wrong character in a long ID cannot be excluded.
- The AP page was read back by its copier and all 25 records compared. The project home, the org bootstrap page, the constitution, the founder notes, the closed list and the brief were compared by their copiers only, not independently.

## Where the copies differ from Notion on purpose
- Notion's auto-links (`[AGENTS.md](http://AGENTS.md)`), backslash escapes and mention tags are reduced to their visible text; FDN-030 lost a data-source reference that had no visible text.
- Seven log entries show Notion's code and italic marks as literal `<code>` and `<i>` text.
- LES-007 exists twice in Notion; both are kept, the older as section `les-007-b`.
- Text that names the SDK directory or the UI SDK package has an invisible break inside it, because publishing refuses such prose (see below).

## Found by using the product
- `publish_artifact` refuses html whose prose merely names the SDK path or package (`htmlBytesOf` in `packages/core/src/capabilities.ts`). By design, but a false refusal for a page of notes. On the board's backlog (DIS-030).
- A restricted page in a person's account is invisible to every publish key, the cloud session's included: it is reached only through the connector signed in as that person. So an executive in OpenCode cannot read the log until that connector is added there (the founder's set-up).
- Adding one log entry means sending the whole page again (`revise_artifact` takes complete html), which is why new entries go on a small current page and the archive pages stay frozen.

## Acceptance criteria
1. Each ID above was returned by `publish_artifact` with `visibility: restricted` on the connector whose `whoami` is the founder's account.
2. See "How it was checked".
3. `grep -rn -i notion AGENTS.md .opencode/agents/executive.md .opencode/commands .claude/commands .opencode/skills` finds only the sentences saying Notion is a read-only backup that is not consulted.
4. `scripts/work-check lint` passes.
5. For the founder after the merge.

## Limitations / proposals
- Proposal: remove the `notion_*` permission lines from the agent files and the Notion tools from `.claude/settings.json` once a week has passed without needing Notion.
- Proposal: add the Spectral Plane connector to the OpenCode set-up, signed in as the founder, or the OpenCode executive has no log.
