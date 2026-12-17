---
task: T-0167
author: worker
---

## Summary
`revise_artifact` and `POST /v1/artifacts/{id}/versions` take `edits`: 1 to 20 `{oldText, newText}` applied in order to version `baseVersion`, each `oldText` occurring exactly once at its turn. The result goes through `htmlBytesOf` and then the one existing save path, so the write limit, removal of the file on refusal and the retry rule are those of `html`. `scripts/agent-artifact edit ID --base N EDITS_FILE` is the CLI. Design: R-0025 (D1 ii, D2 i, D3 i).

## Files changed
- `packages/core/src/capabilities.ts`: `editsOf` (shape check), `editedHtml` (read version, apply, `htmlBytesOf`), both next to `reviseArtifact`; in `reviseArtifact` the exactly-one-of-three check, one block after the `base > currentVersion` check, and `conflict(…, edits)` adds the "send the same edits again" words. The authorization lines of `reviseArtifact` are untouched. No second save path: the existing one takes `checked` whether it came from `html` or from `edits` (so nothing was copied or moved).
- `workers/api/src/mcp.ts`: `edits` in the `revise_artifact` schema and description; `advertised` may now describe an array.
- `workers/api/src/http.ts`: no change needed (the route passes the body's fields to the capability).
- `scripts/agent-artifact`: `edit` command and usage text. `scripts/agent-artifact.test.sh`: main path, an API refusal, a non-array file.
- `scripts/smoke`: one step on the smoke's own page (the e2e key's `$id`, version 3 → 4): edit, then view it and compare bytes. `workers/api/smoke-test/smoke.test.mjs`: its two lines in the passing case, and one expected failure in the "failing update" fault (`revise: edit: status 500, want 201`).
- `workers/api/test/revise-edits.test.ts` (new), `workers/api/README.md`.

## Acceptance criteria
1. "add an entry over /v1 and over MCP" reads each version back byte for byte; also a chained pair of edits and an empty `newText`.
2. "refuse text that is not there…" (0 and 2 matches), "refuse an edit whose result fails a page check, and bad input" (missing share metadata, unsupported SDK version, empty / 21 edits, bad item, none or two of the inputs), "answer a stale base as a conflict…" (also base past the current version; an `html` conflict keeps the old words), each compared over `/v1` and MCP, with the version count unchanged. `not_found` for an unknown page/version and `limit_reached` come from the existing paths ("count one write…" shows the limit with edits).
3. `revise.test.ts` and the rest unchanged and passing.
4. Commands below.

## Verification
- `npx tsc --noEmit -p .`: no output (pass).
- `npx vitest run --project workers`: 54 files, 1407 tests passed.
- `npx vitest run --project smoke`: 1 file, 55 tests passed (a first run failed on the fault test, which needed the added expected line; fixed).
- `PATH=/usr/local/bin:/usr/bin:/bin bash scripts/agent-artifact.test.sh`: 1081 passed, 0 failed. (The cloud session's `rm` guard shadows `rm` on PATH, which the test's narrowed PATH cannot link; the test was run with the plain system PATH.)
- `scripts/work-check lint`: see the final report.
- No browser test run (not asked; nothing the viewer serves changed).

## Existing tests whose expectation changed
None changed. One addition to an expectation list: the smoke fault test "a failing update" lists the checks it must fail; the new `revise: edit` step is also a POST to `/versions`, so its failure was added.

## Limitations / notes
- The edits are applied to version `baseVersion` even when it is no longer current; the stale case is then a conflict from `addVersion`, and a repeat of a saved call gives the same bytes and is answered as saved.
- A refusal for a bad edit result says "html must be …" where the page check's own words are used (shared with `html`).
- The CLI does not take `--title` for `edit`.
- The `spectral-context` skill needs a line on `edits` (proposal, later).
