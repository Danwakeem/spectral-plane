---
task: T-0093
author: architect
---

## Summary
`docs/research/R-0016-comments-on-a-page.md` designs comments stored on a page (founder P4 b of R-0015), with bubbles you can show, hide and resolve, inside the chat interface of T-0092.

- **How others do it:** Claude artifacts, Google Docs, Figma and Notion share one pattern: pick a part, write a note; a thread of flat replies; markers with one show/hide switch and an open count; resolve hides and keeps, reopen restores; commenting is its own permission. The agent's side in Claude was read from this session's `claude-artifacts` tool descriptions (list threads briefly, read one in full, reply up to 4 KB, resolve after a complete small fix, never reopen; comment text is data). Notion's agent tool takes the opposite line on resolving (only when a human asks).
- **Proposal:** two D1 tables (threads, comments) with a per-page comment change number; capabilities `listComments`, `addComment`, `setCommentResolved` in the core (AP-009); five MCP tools split by visibility so the role is recorded (person's tools app-only, agent's tools model-only, listing both); HTTP routes; flag `spectral-comments`; nothing on the public `speck.page`, no header change, no new product, $0.
- **Anchors across revisions:** quote with 32 characters of context each side and a position hint, re-found by the interface over the stored HTML (not by the page); at least one side of context must match, otherwise the thread is listed under "Not on this version", never deleted and never moved. Tried in a plain-text sketch: accepting the quote alone pins the comment to the wrong sentence when the words occur elsewhere; the recommended rule makes it an orphan instead.
- **Decisions C1 to C8** with a reply line; **three build tasks** (plus one later) with risk, acceptance and founder steps.

## Acceptance criteria
1. The study exists, cites what was read with links and dates, and separates read, tried and inferred → R-0016, every outside claim marked [read: …], [tried] or [inferred]; §15 Sources (all read 2026-12-15, with the W3C and Hypothesis dates); the one [tried] item is `anchor-sketch.mjs` with `anchor-sketch-output.txt`.
2. It answers each bullet of the scope, including one stated way to keep anchors across revisions with its failure case →
   - how others do it: §1.1 (person, Claude), §1.2 (agent, Claude: the tool descriptions), §1.3 (Google Docs, Figma, Notion, Hypothesis, W3C), §2 (common pattern, smallest version);
   - data: §3; anchors: §4 (the way, §4.1; alternatives, §4.2; failure case tried, §4.3);
   - capabilities, routes, tools and visibility under T-0087's corrections: §5;
   - where a person sees and writes them, show/hide, resolve, and the public page with its cost to the header set and the third boundary: §6;
   - how the agent uses them, the tool words, and `wait_for_state`: §7;
   - who may comment, reply, resolve and delete, now and with a second person: §8;
   - take-down, suspension, erasure: §9; abuse and safety (escaping, no markup, lengths, hostile page, breached bridge): §10;
   - limits and cost against the Free plan and the $15: §11; the flag: §12.
3. It ends with numbered founder decisions (options, recommendation, reply line) and ordered build tasks with acceptance criteria → decisions table and reply line near the top, detail in §14; build tasks in §13.
4. It names what could not be read or verified → §16.
5. `scripts/work-check lint` passes → "work-check: 87 task(s) ok" before the commit.

## How to verify
```sh
cd .worktrees/T-0093
node work/tasks/T-0093-comments-design/anchor-sketch.mjs   # compare with anchor-sketch-output.txt
scripts/work-check lint
git diff --stat 88d2e4b HEAD                                # only R-0016 and this task's folder
```

## Not verified
- Claude artifacts' own comment interface was not opened or used (the contract forbids touching artifacts); the person's side is from documentation, and the anchor format in `read_comments` is undocumented.
- claudeissues.com could not be reached from this session.
- Figma's Shift+C shortcut is from a search summary only.
- The anchoring rule was tried on plain text, not on rendered pages.
- Costs are estimates from R-0001's Free-plan limits, not measurements.
- Everything R-0015 §12 lists about the real chat apps still applies.

## Notes for the executive
- The T-0092 contract was read from its branch (`1addc76`); it is not on `main`. R-0015's build task 2 ("comment to the chat") is folded into R-0016's task 1 if C1 a is chosen.
- No governance file, AP record, `.github/` or product code was touched. No artifact was created, read, commented on or resolved; only the read-only `guide` tools and tool descriptions were used.
