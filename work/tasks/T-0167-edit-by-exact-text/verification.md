---
task: T-0167
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 317a6ffc62c2daacfdf326afdecc58dc8522b5c0
verdict: pass-with-notes
---

# T-0167 verification

One round, risk `standard`. I reviewed `git diff 83b4006..317a6ff` (the merge base with `origin/main`) on branch `t-0167-revise-edits`. I read the contract before `result.md`. I changed no tracked file except this one. I ran my own probes from a test file kept in `$TMPDIR/spectral-plane/T-0167/review/zz-review-t0167.test.ts`. I copied it into `workers/api/test/` only for the run, removed it afterwards, and `git status` was clean before I wrote this file.

## Criteria

1. **One small edit over MCP and `/v1` gives the old version with exactly that change, byte for byte: pass.** `revise-edits.test.ts`, "add an entry over /v1 and over MCP", compares the version it reads back against `START.replace(...)` with `toBe`. It does this over HTTP, over MCP (two edits plus a title), and for a pair of chained edits. In my own probes, the result matched exactly in four cases: `newText` containing `oldText` followed by a second edit on the result; `oldText === newText`, which saves an identical new version, as an identical `html` would; a page with a leading BOM, which was kept; and a non-BMP character (🙂) in the page.
2. **Each refusal, with nothing saved, the same over both adapters: pass.** The worker's tests cover 0 and 2 matches, the page checks (share metadata and an unsupported SDK), an empty list, 21 items, bad items, none of the three inputs and two of them, and a stale or future base (`conflict` with the added sentence). Each case compares the HTTP error with the MCP `structuredContent.error` and checks the version count. My probes compared both adapters with `toEqual` and also passed for these cases:
   - `newText` that makes the page larger than 1 MiB: `too_large`.
   - The blocked old SDK origin: `invalid_request`.
   - An edit that removes the whole page: `invalid_request` (empty html).
   - A lone surrogate in `oldText` (`"\ud83d"`) or in `newText` (`"\udc00"`): `invalid_request`.
   - Overlapping text (`"aa"` in `aaa`): occurs 2 times.
   - A non-object item: `invalid_request`.
   
   The version count stayed at 1.
3. **`html` and `fromVersion` unchanged: pass.** `git diff --stat 83b4006 HEAD -- workers/api/test/revise.test.ts` shows no change. The only change on the `html` path is `const` → `let checked`. For `html` and `fromVersion` calls, the `conflict` message is unchanged (`edits !== null` is false). The worker's test asserts that an `html` conflict has no added words. The full workers project passes.
4. **Commands: pass** (below).

## The points I was asked to check

- **(1) An edit's result goes through every page check.** `editedHtml` ends with `return htmlBytesOf(text)`. `checked` then flows into the one existing save path: `writeGuard`, `putFile`, `addVersion`, `removeOwnFile` and the retry comparison (`packages/core/src/capabilities.ts`, `reviseArtifact`). An edit therefore cannot store anything that `html` could not. My probes of `too_large`, the old origin, an unsupported SDK, missing metadata and an empty result were all refused.
- **(2) Authorization comes before any page text is used.** `editsOf` runs before the state lookup, but it checks only the shape of the edits and reads nothing from the page. `editedHtml`, which reads the stored version, runs only after `if (!state || !mayActOn(...)) return noSuchArtifact()` and the `base > currentVersion` check. My probe used `E2E_KEY` on a page made with `KEY`. I sent four edit sets (text present, text absent, text twice, a result that fails the SDK check), each with base 1 and base 5, over HTTP and MCP. All 16 answers were identical (`not_found`), and nothing was saved. Note that `OTHER_KEY` can act on `KEY`'s pages (`mayActOn`: both are ownerless agent keys), so it is not a probe of a key without access. For a taken-down page, an `edits` call saves and answers `live: false`, exactly as an `html` call does (probe). The authorization lines themselves are untouched.
- **(3) The retry rule.**
  - Sending the same call twice saves one version, with the same answer (worker's test).
  - The same call sent again after a later save by another edit answers `201` for version 2 with `currentVersion: 3` (probe). The edits are applied to version 1 again, give the same bytes and the same sha, and the same label wrote version 2, so this is correct.
  - A different edit on stale base 1 gets `409 conflict` and is never applied to the newer version (probe).
  - The write count is unchanged by the repeat (worker's test).
- **(4)** See criterion 3.
- **(5) Edge cases.** All are covered above. Stored bytes that are not valid UTF-8 cannot arise: every write encodes a well-formed string, and a restore reuses an existing file. If such bytes ever existed, `editedHtml` would throw (a 500), exactly as `readArtifact` already does.
- **(6) Both adapters answer the same.** The HTTP route passes the body's fields through, and MCP `advertised` uses `z.unknown()`, so the core decides everything. Every refusal I probed matched across the two.
- **(7) The smoke step uses only the smoke's own page.** `$id` is the page this run publishes with `E2E_PUBLISH_KEY` (`scripts/smoke` line 343). Version 3 is the restore of version 1, which is `http_html`. The step edits it to version 4 and judges the viewed bytes against `$tmp/want-edited`. The change to the fault test is legitimate: the "a failing update" fault makes every `POST …/versions` return 500, the new step is such a POST, so its line `revise: edit: status 500, want 201` belongs in the expected list.
- **(8) `scripts/agent-artifact edit`.**
  - The test covers the main path (exit 0 and the exact body sent), an API refusal (exit 1) and a file that is not an array (exit 1).
  - The check that refuses a file containing the key runs for `edit` too: it is above the `edit`/`update` branch in `change()`.
  - Nothing from the key or the page is printed.

## Blocking issues

None.

## Suggestions (non-blocking)

1. **Counting occurrences takes time quadratic in the length of `oldText`.** `editedHtml` counts overlapping matches (`indexOf(oldText, at + 1)`). With a long, repetitive `oldText` against a repetitive page, that is O(n·m). My measurement in Node (`$TMPDIR/spectral-plane/T-0167/review/count.mjs`), on a 1,000,000-character page of `a`:
   - an 8,000-character `oldText`: 2.3 s
   - 32,000 characters: 9.5 s
   - 128,000 characters: 30.9 s
   
   A request can carry up to 20 such edits. Only a key that may already revise the page can trigger it; the Workers CPU limit ends the request, and CPU costs very little, so this does not block. A fix: stop at the second match, or step by `oldText.length`. Either would lose the exact count K or change it to a count of non-overlapping matches.
2. **An edit that does not apply on a stale base gets `invalid_request`, not `conflict`.** The edits are tried on the base version before `addVersion` runs. A real agent copies its `oldText` from the version it read, so this case is unlikely. The refusal also names the version.
3. **The CLI's UTF-8 check can miss replaced bytes.** `scripts/agent-artifact edit` refuses replaced bytes only when the file has no U+FFFD of its own. A file with both a real U+FFFD and invalid UTF-8 would go through with its bytes changed. This is tooling hardening.
4. **No test sends an `edits` call with a key that has no access.** I checked it by probe above. The ordering puts the authorization check first, so this is a suggestion only.

## Commands (run in the worktree)

- `npx tsc --noEmit -p .`: no output, exit 0.
- `npx vitest run --project workers revise`: `Test Files 3 passed (3)`, `Tests 74 passed (74)`.
- `npx vitest run --project workers`: `Test Files 54 passed (54)`, `Tests 1407 passed (1407)`.
- `npx vitest run --project smoke`: `Test Files 1 passed (1)`, `Tests 55 passed (55)`.
- `PATH=/usr/local/bin:/usr/bin:/bin bash scripts/agent-artifact.test.sh`: `agent-artifact.test: 1081 passed, 0 failed`.
- `scripts/work-check lint`: `work-check: 161 task(s) ok`.
- My probes (`zz-review-t0167.test.ts`, run temporarily in the workers project): `Tests 4 passed (4)`.
