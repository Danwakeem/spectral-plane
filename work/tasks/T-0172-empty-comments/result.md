---
task: T-0172
author: worker
---

## Summary
`tagEnd` in `packages/core/src/sdk.ts` now ends the empty comments `<!-->` and `<!--->` where a browser does (abrupt closing of an empty comment). It searched for `-->` from `at + 4`, so it ran past them to a `-->` inside the next tag's quoted value and dropped that tag's attributes as text. It now searches from `at + 2`. `--!>` is still searched from `at + 4`, because `<!---!>` does not end a comment in a browser. No other change to what the check allows; the viewer is untouched; no dependency.

## Files changed
- `packages/core/src/sdk.ts`: the comment branch of `tagEnd`, and its comment.
- `workers/api/test/sdk-prose.test.ts`: new tests only (no existing test or expectation changed).

## Comment endings (HTML tokenizer states) and what the scanner does
| Input | Standard | Scanner now |
| --- | --- | --- |
| `<!-->` | comment start state, `>`: abrupt closing, ends | ends at once (changed) |
| `<!--->` | comment start dash state, `>`: abrupt closing, ends | ends at once (changed) |
| `<!---->`, `<!-- x -->` | comment end state, `>` | ends at the first `-->` (as before) |
| `--!>` after content | comment end bang state, `>` ends | ends (as before) |
| `<!---!>` | start dash, `!` goes on in the comment: does not end | does not end (`--!>` counted from `at + 4`) |
| `<!--!>` | start state, `!` is text: does not end | does not end |
| nested `<!--` inside a comment | parse error only; ends at the next `-->` or `--!>` (a `<!--` followed by `>`, `->` or `!>` also ends it, and each of those contains `-->`/`--!>`) | same: ends at the first `-->` or `--!>` |
| end of input inside a comment | comment ends at end of input | the rest of the document is kept and judged (fails closed) |
| `<!-` , `<!x>`, `<?x>` | bogus comment, ends at the first `>` | unchanged (first `>`) |

Comment content is still kept and judged, not dropped (T-0162 design), so a loading reference inside a real comment is still refused.

## Threat model
1. Loading element after an empty comment is refused as without the comment: `sdk-prose.test.ts`, "a loading element after <!-->/<!--->/… , over /v1 and MCP" (four cases, both adapters, identical errors). The tail is `<img title="--> " src=BAD>`, or with `--!>`, the shape the review found.
2. No opposite hole: "still judges the content of a real comment…, and fails closed on an unterminated one", and the existing "a comment" and "a comment holding > and quotes" cases. Also "a nested <!--", "--!> ends a comment", "<!--!> does not end a comment" (a later `-->` ends it, then the img is judged) and "a bogus comment ends at its first >".
3. Viewer headers: nothing under `workers/view` changed.

## Acceptance criteria
1. The four refusal cases above. Against the old `sdk.ts` they fail (checked by stashing the fix: 5 failures), against the new they pass.
2. "publishes an empty comment followed only by allowed markup" (`<!-->` and `<!--->`, prose naming `/_sdk/` and the served file): 201.
3. All 34 earlier tests in `sdk-prose.test.ts` pass unchanged. `sdk.test.mjs` (282) also passes.
4. See Verification.

## Verification
- `npx tsc --noEmit -p .`: no output.
- `npx vitest run --project workers sdk-prose`: 1 file, 39 tests passed.
- `npx vitest run --project workers`: 57 files, 1468 tests passed. `--project smoke`: 1 file, 55 passed. `--project view sdk.test`: 1 file, 282 passed.
- `scripts/work-check lint`: `work-check: 166 task(s) ok`.

## Limitations
The scanner still builds no tree and is a help to publishers; the viewer's CSP and file list are the control. Not compared against a real browser here (no browser run in this environment); the table is from the tokenizer states.
