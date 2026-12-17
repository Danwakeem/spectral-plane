---
task: T-0165
author: architect
---

## Summary

Wrote `docs/research/R-0025-edit-part-of-a-page.md`. It compares four ways to change one part of a page and recommends one. No product code was written.

- **(a) Edit by element `id`:** not recommended now. The runtime's `HTMLRewriter`, the only HTML parser the core has, lost data in a local experiment whenever an element's end tag was implied.
- **(b) Exact text replacement:** recommended. `edits: [{ oldText, newText }]` become a third input of `reviseArtifact`. They are applied to `baseVersion`'s html, each `oldText` must occur exactly once, and the result is saved through the existing save path as a normal version.
- **(c) Records as state slots:** does not fit records (2,048 bytes a value, 100 slots, not in the html).
- **(d) Smaller pages:** costs nothing and works alongside (b), but does not remove the whole-page send.

The build task for (b) is in R-0025 §5: core, refusals, HTTP, MCP and `agent-artifact edit`, tests, a smoke step and docs.

## Evidence

- Current code is cited by file and function in R-0025 §1: `reviseArtifact`, `htmlBytesOf`, `readArtifact`, `setState`, `writeGuard` and `ACCOUNT_LIMITS` in `packages/core/src/capabilities.ts`; `store.addVersion` in `workers/api/src/store.ts`; `anchorOf` in `comment-anchor.ts`; `previewSlotOf`; `shareMetadataRefusal`; `screenshotAfterWrite`; the `revise_artifact` tool and the `/versions` route; `scripts/agent-artifact`.
- Experiment `experiments/T-0165/` (`run.sh`, `worker.mjs`, `by-id.mjs`, `config.capnp`, `results.txt`) runs `HTMLRewriter` in local workerd. It costs nothing. Correct cases: a closed `section` or `ol`, an id that appears only in a comment or script text, and a duplicate id (counted). Data lost or edit dropped: `<ol>` with no end tag (the append was silently dropped); `<li>` and `<p>` with implied ends (everything after the target was deleted). Run: `WORKERD=<repo>/node_modules/.bin/workerd experiments/T-0165/run.sh` from a checkout that has `node_modules`.

## Acceptance criteria

1. The report exists, and every claim about current code names a file and a function (§1–§4).
2. R-0025 §5 is written as a contract body: title, risk, inputs, refusals, adapters, tests and docs.
3. The founder's decisions are listed below.
4. `scripts/work-check lint` passes (see "How to verify").

## Decisions for the founder

- **D1. A conflict on an edit:**
  - (i) re-read and redo, as today;
  - (ii) as today, but the refusal says the same edits may be sent again with the new base if every `oldText` is still what is meant (recommended);
  - (iii) the server applies the edits to the current version itself.
- **D2. Where it lives:**
  - (i) `edits` on `revise_artifact` and the same route (recommended);
  - (ii) a separate `edit_artifact` tool over the same core function.
- **D3. Also cap the size of the records pages (option d):**
  - (i) yes, for example 50 KB with monthly archives (recommended), because an MCP agent still reads the whole page to find its anchor;
  - (ii) no.

## How to verify

Run `scripts/work-check lint`. Read R-0025 and follow its references. To repeat the experiment, run `experiments/T-0165/run.sh` as above.

## What I could not verify

- The restricted AP and log pages were not reachable. I worked from the contract and the code.
- The Free plan figures in R-0025 §4 were not re-read for this report (marked [assumed]). The CPU time of an `HTMLRewriter` pass was not measured; only wall-clock time locally (15 to 23 ms for 879 KB, request included).
- Whether the records pages are owned by an account (and so counted against 100 MB and 200 writes a day) or by a house key.

## Proposals

- After the build, the executive's record-keeping instructions (skill `spectral-context`, the handoff procedure) should say to use `agent-artifact edit` for a new entry. Those are governance files, so I did not change them.
- A later option, not proposed now: a read of part of a page, so that an MCP agent need not read the whole page to find its anchor.
