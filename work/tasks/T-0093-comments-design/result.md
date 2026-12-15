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

## Amendment 1 (2026-12-15)
R-0016 is now revision 2. It folds in two founder requests and the reviewer's findings (`verification.md`, pass with notes); its "Amendment 1" section lists every change.

- **Anchors on any element (founder):** §4 rewritten as three layers tried in order: `id`; a path from the nearest unique `id`, accepted only if the element looks the same and has as many identical twins; then text with context and nth of count. A click position as a fraction of the element's box places the bubble. Page coordinates alone are refuted as an anchor. A plain-text snapshot (200 code points) is stored, computed from the stored HTML and never from the page. The picker takes the nearest part, with "Larger part". Agents are asked for stable `id`s (C9; the server never stamps them).
- **Tried:** `anchor-layers-sketch.mjs` (output `anchor-layers-sketch-output.txt`) runs 5 comments through 11 revisions. With ids: 49 of 55 right, 3 wrong parts (2 from ids the agent put on another part, 1 from identical twins removed and added in one revision), 1 false orphan. Without ids: 45 right, 1 wrong part (the same twin case), 6 false orphans. `anchor-sketch.mjs` (text layer) now implements step 3, cuts context on code points, uses nth of count for identical rows, and prints a tally.
- **Labels by credential (founder):** the person/agent `role` is dropped; comments carry `label`, `via` and `via_name` ("via Claude", "via key laptop"); "You" only from a session on `app.speck.page`. There are three tools, all `["model","app"]`, and HTTP is the same (§5.2). New C10, and C11 (a comments view in the app, task 3).
- **Reviewer findings adopted:**
  - the false "never jumps" claim corrected (§4.4);
  - correction 4: the agent acts only on comments named in the person's own chat message (§7.1; narrows C4);
  - writes refused on a taken-down page (C7);
  - C1 and bidi controls refused (§10.2);
  - comment bytes count toward storage (C8);
  - the next free migration number and a `comment_changes` table (§3);
  - task 1 slimmed (§13);
  - the hostile-page founder check extended (§10.3).

## Acceptance criteria
1. The study exists, cites what was read with links and dates, and separates read, tried and inferred → R-0016, every outside claim marked [read: …], [tried] or [inferred]; §15 Sources (all read 2026-12-15, with the W3C and Hypothesis dates); the [tried] items are `anchor-sketch.mjs` and `anchor-layers-sketch.mjs`, with their output files.
2. It answers each bullet of the scope, including one stated way to keep anchors across revisions with its failure case →
   - how others do it: §1.1 (person, Claude), §1.2 (agent, Claude: the tool descriptions), §1.3 (Google Docs, Figma, Notion, Hypothesis, W3C), §2 (common pattern, smallest version);
   - data: §3; anchors: §4 (why layers, §4.1; what is stored, §4.2; the picker, §4.3; the layers and their failure cases, tried, §4.4; ids, §4.5; alternatives, §4.6);
   - capabilities, routes, tools, visibility under T-0087's corrections, and labels: §5;
   - where a person sees and writes them, show/hide, resolve, and the public page with its cost to the header set and the third boundary: §6;
   - how the agent uses them, the tool words, and `wait_for_state`: §7;
   - who may comment, reply, resolve and delete, now and with a second person: §8;
   - take-down, suspension, erasure: §9; abuse and safety (escaping, no markup, lengths, hostile page, breached bridge): §10;
   - limits and cost against the Free plan and the $15: §11; the flag: §12.
3. It ends with numbered founder decisions (options, recommendation, reply line) and ordered build tasks with acceptance criteria → decisions table (C1 to C11) and reply line near the top, detail in §14; build tasks in §13.
4. It names what could not be read or verified → §16.
5. `scripts/work-check lint` passes → "work-check: 87 task(s) ok" before the commit.

## How to verify
```sh
cd .worktrees/T-0093
node work/tasks/T-0093-comments-design/anchor-sketch.mjs          # compare with anchor-sketch-output.txt
node work/tasks/T-0093-comments-design/anchor-layers-sketch.mjs   # compare with anchor-layers-sketch-output.txt
scripts/work-check lint
git diff --stat 88d2e4b HEAD                                # only R-0016 and this task's folder
```

## Not verified
- Claude artifacts' own comment interface was not opened or used (the contract forbids touching artifacts); the person's side is from documentation, and the anchor format in `read_comments` is undocumented.
- claudeissues.com could not be reached from this session.
- Figma's Shift+C shortcut is from a search summary only.
- The anchoring layers were tried with a toy parser on made-up HTML samples in Node, not on rendered pages or with `DOMParser`; the counts describe those samples only. Whether agents keep ids when asked is untested.
- That a grant's client name is available in the token lookup is inferred from the README, not read in the code.
- Costs are estimates from R-0001's Free-plan limits, not measurements.
- Everything R-0015 §12 lists about the real chat apps still applies.

## Notes for the executive
- The T-0092 contract was read from its branch (`1addc76`); it is not on `main`. R-0015's build task 2 ("comment to the chat") is folded into R-0016's task 1 if C1 a is chosen.
- No governance file, AP record, `.github/` or product code was touched. No artifact was created, read, commented on or resolved; only the read-only `guide` tools and tool descriptions were used.
