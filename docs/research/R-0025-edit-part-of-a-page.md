---
id: R-0025
task: T-0165
title: Changing one part of a page without resending all of it
author: architect
date: 2026-12-17
revision: 1
status: design (one recommendation, three questions for the founder)
aps: [AP-003, AP-009, AP-017, AP-025]
---

# R-0025 Changing one part of a page without resending all of it

## The answer in short

- **Recommended: (b) exact text replacement**, built as a third way to call `reviseArtifact`: `edits` beside `html` and `fromVersion`. The core applies each edit to the stored html of `baseVersion`, then saves the result through the path a whole-html revise already uses. It is a normal version, it passes every page check, and it keeps history, restore, retries and the conflict rule. No HTML parsing, no migration, $0.
- **Not recommended now: (a) edit by element `id`.** The parser the core already has, the runtime's `HTMLRewriter`, deleted the rest of a page, or dropped the edit without saying so, when the element's end tag was implied (§3, experiment). Doing it safely needs the tree rules that T-0162 showed are hard to get right without a parser.
- **(c) records as state slots** does not fit records: 2,048 bytes a value, 100 slots a page, and the text is not in the page's html. **(d) smaller pages** costs nothing, and it is useful with (b), but by itself it does not stop the page being sent whole.

Code is cited at `60bfec3` (`origin/main` plus this task's contract). Statements about today's code name a file and a function. **[measured]** marks the local experiment in `experiments/T-0165/`, and **[assumed]** marks figures I did not re-read for this report.

## 1. How a version is made today

- **Input.** `reviseArtifact` (`packages/core/src/capabilities.ts`) takes `artifactId`, `baseVersion`, an optional `title`, and exactly one of `html` (the whole document) or `fromVersion` (a restore). HTTP: `POST /v1/artifacts/{id}/versions` (`workers/api/src/http.ts`, the `revised` route). MCP: `revise_artifact` (`workers/api/src/mcp.ts`). CLI: `scripts/agent-artifact update ID --base N FILE`, which sends FILE whole.
- **Page checks.** New html goes through `htmlBytesOf`: a non-empty, well-formed string of at most `MAX_HTML_BYTES` (1 MiB) of UTF-8, then `sdkRefusal` (`sdk.ts`), then `shareMetadataRefusal` (`share-metadata.ts`, which reads the page with `HTMLRewriter`). A restore is not checked again ("was accepted once").
- **Conflicts.** If `baseVersion` is not the current version, the answer is `conflict` ("Read version N, redo your change on it"). `store.addVersion` (`workers/api/src/store.ts`) checks this again, inside the same D1 batch that writes the version, so two writers cannot both win.
- **Retries.** If version `base + 1` already has the same sha256, the same `createdBy` and the same title, the request is answered as saved, not saved twice (`reviseArtifact`, after the `addVersion` branch).
- **Storage.** Each version is a whole file. `store.putFile` writes it to R2 before the row is added. `previewSlotOf` (`preview-slot.ts`, a second `HTMLRewriter` pass) decides the preview slot. `writeGuard` counts the version's full bytes against the account's 100 MB and one write against its 200 a day (`ACCOUNT_LIMITS`). A house key is not counted.
- **History.** `getArtifact` lists the newest 100 versions. `readArtifact` returns one version's exact html. A restore is `fromVersion`.
- **Comments** are stored with an anchor (`anchorOf`, `comment-anchor.ts`: `id`, `path`, `text`). "The core never looks for the part on the page" (that file's header). A comment survives a revision when the revision keeps the element's `id`, as the MCP instructions ask.
- **State slots** (`setState`) change one JSON value of at most `MAX_STATE_VALUE_BYTES` (2,048), at most `MAX_STATE_SLOTS` (100) a page, with their own `baseSeq`. They make no version. They are read with `readState`, not `readArtifact`.
- **After a write,** both adapters call `screenshotAfterWrite` (`workers/api/src/screenshot.ts`), which calls `takeScreenshot` with `oncePerPage: true`, inside `SCREENSHOT_CAP`.

## 2. The options

For every option, the comparison is with today: to add one entry to a page of size P, an agent reads P and sends P.

### (a) Edit the element with a given `id` (replace, append to, remove)
- **Agent sends:** `artifactId`, `baseVersion`, `[{ id, op, html }]`.
- **Stored:** a normal new version, the whole new file.
- **Checks:** `htmlBytesOf` runs on the result, as for a revise.
- **Comments and history:** as for a revise. An edit that replaces an element and drops its `id` orphans that element's comments.
- **Conflicts:** `baseVersion`, unchanged.
- **Cost:** one R2 read of the base version, one extra `HTMLRewriter` pass, then the same as a revise. [measured] One pass over 879 KB took 15 to 23 ms wall clock on this machine, including the local HTTP request; CPU time was not measured.
- **What it needs:** a selector built safely from the id, a count of matches (refuse 0 or 2 or more), and a refusal when the parser misjudges where the element ends. §3 shows this last refusal cannot be written without HTML's tree rules.

### (b) Exact text replacement — recommended
- **Agent sends:** `artifactId`, `baseVersion`, `edits: [{ oldText, newText }]`. To append an entry, `oldText` is a short anchor the agent knows, such as `<ol id="log">`, and `newText` is that anchor followed by the new entry.
- **Stored:** a normal new version, the whole new file, made from the bytes of `baseVersion`.
- **Checks:** `htmlBytesOf` on the whole result, so every refusal a revise gives applies. The bytes outside each `oldText` are not changed.
- **Comments and history:** as for a revise. The edited version is listed, readable and restorable like any other.
- **Conflicts:** `baseVersion`, as today. An `oldText` that occurs 0 times, or more than once, is refused and nothing is saved.
- **Cost:** one R2 read (Class B) of at most 1 MiB, then string searches (`indexOf`), which are linear in the page's size, then the same as a revise. The Worker does slightly more work than for a revise. The agent sends the anchor and the entry instead of P.
- **What it needs:** no parser. Matching is on the decoded string `readArtifact` returns (fatal UTF-8, BOM kept), so what the agent read is what it matches. Line endings are not changed.

### (c) Keep records as state slots
- **Agent sends:** `setState` with one slot per entry.
- **Stored:** a D1 row; no version.
- **Checks:** none apply. A value is JSON "stored and never interpreted".
- **Comments and history:** comments cannot anchor to text that is not in the html. The history is the slot's change list, which keeps at most `MAX_STATE_CHANGES` (1,000).
- **Conflicts:** `baseSeq` for each slot, so two agents writing different slots never conflict.
- **Cost:** the lowest: one small D1 write.
- **Why it does not fit:** a log entry can be longer than 2,048 bytes; an archive page would need more than 100 slots; `readArtifact`, `agent-artifact read` and the page's screenshot do not show slots; and the page would need a script to show them. This is a second way to keep records (AP-003).

### (d) Do nothing; split records into smaller pages
- **Agent sends:** the whole page, as today, but the page is small (for example under 20 KB, with an archive page per month).
- **Stored, checks, comments, history, conflicts:** as today.
- **Cost:** no code. More pages count against the account's 200 if a person's key owns them, and the index of archive pages has to be kept up to date by hand.
- **Limits:** the edit still rewrites the whole page, so an accidental change elsewhere is still possible, and a large handoff page stays large. This is a process change for the executive, which works with any option.

## 3. Why not by `id` with the parser we have [measured]

The core already uses `HTMLRewriter` (`share-metadata.ts`, `preview-slot.ts`, `own-image.ts`, `preview-tags.ts`). It is a streaming rewriter and builds no tree. `experiments/T-0165/run.sh` runs it in local workerd; the output is in `results.txt`:

| Case | Result |
| --- | --- |
| `<section id=log>…</section>`, replace; `<ol id=log>…</ol>`, append | correct |
| id only in a comment or in script text | not matched (correct) |
| id twice | 2 matches (can be refused) |
| `<ol id=log><li>a</li><p>after</p>` (no `</ol>`), append | **edit silently dropped**, 1 match reported |
| `<ul><li id=x>one<li>two</ul>`, replace | **`<li>two</ul>` deleted** |
| `<p id=x>a<div>b</div><p>c</p>`, replace or remove | **everything after the target deleted** |
| id inside `<template>`, `<select>`, `<svg>` | matched and changed |

A browser ends that `<p>` at the `<div>`, and that `<li>` at the next `<li>`. `HTMLRewriter` does not. A refusal for "end tag implied" means writing HTML's tree rules, which T-0162 needed two review rounds to approximate for a narrower question (`sdk.ts`, `loadingPositions`). An agent that wants to replace a whole element can already do it with (b), by quoting the element as `oldText`. It then sees the exact bytes it replaces.

## 4. Free plan cost (AP-025)

- [assumed, Cloudflare pricing pages, not re-read for this report] Workers Free: 10 ms CPU per request, 100,000 requests a day. R2: 10 GB-month, 1 million Class A and 10 million Class B operations a month free. D1: 5 million rows read and 100,000 rows written a day free. On the Free plan, going past a limit is refused, not charged.
- (b) adds one R2 read per edit to what a revise costs. At the account's 200 writes a day, that is at most 6,000 Class B a month, 0.06% of the free 10 million. CPU: one `indexOf` per edit over at most 1 MiB, next to the two `HTMLRewriter` passes, `sdkRefusal` and the sha256 that every revise already runs. No Browser Run call is added: `screenshotAfterWrite` is called as for a revise.
- Storage is the same for all version options: a 100 KB page edited 200 times is 20 MB of versions, a fifth of an account's 100 MB. Only (c) avoids this. It is a limit to watch, not a charge.

## 5. The build task (for the recommendation)

**Title:** Edit part of a page by exact text (`edits` on `reviseArtifact`). **Risk:** standard (no boundary changes: `mayActOn` and `htmlBytesOf` are reused unchanged). **Reviewer:** one.

- **Core** (`capabilities.ts`, `reviseArtifact`). Give exactly one of `html`, `fromVersion` or `edits`. `edits` is an array of 1 to 20 `{ oldText, newText }`. Each `oldText` is a non-empty, well-formed string, and each `newText` a well-formed string, possibly empty. When the artifact is at `baseVersion`, or for the retry check when it is past it, read version `baseVersion` with `store.readVersion` and decode it as `readArtifact` does. Apply the edits in order: each `oldText` must occur exactly once in the text as it stands at that point. Pass the result to `htmlBytesOf`, then save it exactly as `html` would be saved, including the `writeGuard`, the removal of the file on refusal, and the retry answer (the sha256 is the result's). Factor the shared save into one internal function; do not copy it. `title` works as today.
- **Refusals** (all `invalid_request` unless stated, nothing saved): more or fewer than one of the three inputs; `edits` empty, over 20, or a bad item; "`edits[i].oldText` is not in version N" and "`edits[i].oldText` occurs K times in version N; include more of the text around it"; every refusal `htmlBytesOf` gives, on the result; `conflict` as today; `not_found` as today; `limit_reached` as today.
- **Adapters.** HTTP: the same route accepts `{"baseVersion","edits"}`. MCP: `revise_artifact` gains `edits` in its schema; its description says to use `edits` for a small change and that each `oldText` must be copied exactly from the version read and occur once. CLI: `agent-artifact edit ID --base N EDITS_FILE`, where EDITS_FILE is the JSON array, with the same exit codes as `update`.
- **Tests** (`workers/api/test/revise-edits.test.ts`, workers project): append an entry over `/v1` and over MCP, and read the version back byte for byte; 0 matches and 2 matches are refused; an edit that removes `<title>` is refused by the page check; a stale base is a conflict; the same call sent twice saves one version; one write is counted against the limit. Smoke: one step that edits the standing smoke page and reads it back (the founder uses this end to end). `scripts/agent-artifact.test.sh`: the `edit` main path.
- **Docs:** `workers/api/README.md` (the route table and "Updating a page") and the `agent-artifact` usage text.
- **Not in it:** edit by id, a partial read, automatic rebasing on a newer version.

## 6. Questions for the founder

- **D1. A conflict on an edit.** (i) As today: read the new version and redo the change. (ii) As today, but the refusal adds: "if every `oldText` is still what you mean, send the same edits with baseVersion N". (iii) The server applies the edits to the current version itself whenever every `oldText` still occurs once. Recommended: **(ii)**. It keeps one rule, makes no silent merge, and lets two agents appending to one log retry without reading 100 KB again.
- **D2. Where it lives.** (i) `edits` on `revise_artifact` and the same route (one tool, one save path). (ii) A separate `edit_artifact` tool over the same core function, which a model may find more easily. Recommended: **(i)**, revisited if agents are seen to miss it.
- **D3. Splitting the records pages (option d).** (i) Also cap the handoff and archive pages at a size, for example 50 KB. (ii) Leave the pages as they are. Recommended: **(i)**, decided by the executive with the founder, because with (b) reads are still whole: an MCP agent still reads the whole page to find its anchor.
