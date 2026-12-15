---
task: T-0116
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: cf2586a98dc09f1de9819f9b61f4c963a94586a9
verdict: pass-with-notes
---

# T-0116 verification

Round 2 (head cf2586a) is below Round 1. B1 is fixed, and Round 2 found nothing that blocks.

## Round 1 (head c6767ca, verdict fail)

Round 1. HEAD c6767ca is one commit on origin/main (1180e08). I read `AGENTS.md`, the contract, then `result.md` and the whole diff (6 files). I also read `mcp.ts` (the registration of `save_comment` and `add_comment`, `toolResult`, `handleMcp`), `comments.ts`, `index.ts`, and the `tools/call` handler of `@modelcontextprotocol/server` 2.4.0. I ran every suite myself in this worktree and wrote my own review tests. I kept those tests in `$TMPDIR/spectral-plane/T-0116-review/`, copied them in only to run them, and then removed them. The worktree is clean.

One finding blocks: the comment can be written twice. The contract's rule "written at most once", and its stopping condition, cover this case.

## 1. Checks on this head (run by me)

| Command | Result |
| --- | --- |
| `npm run build:app` | built (only Vite's usual chunk-size warning) |
| `npm run check` (both `tsc` projects) | exit 0 |
| `npm run lint:react` | clean (the view is not in its list) |
| `npx vitest run --project workers` | 40 files, 1187 passed |
| `npm run test:browser` | 24 files passed; 282 passed, 3 skipped. There was no flaky file on this run. |
| `save-comment.test.mjs` alone | 10 passed (the 4 new tests are 2 per shape) |
| `scripts/work-check lint` | 111 tasks ok |

The worker reports 28 browser files and 298 tests. This worktree and the main checkout both have 24 browser test files, so that count probably came from another checkout. I did not see the unidentified failing browser file.

**The new tests run this worktree's code.** I broke the change twice and restored it after each run.
- With `refusal.fromHost = true` removed (line 214), both "a host that refuses save_comment" tests fail (2 failed, 8 passed).
- With `if (!error.fromHost) throw error;` removed (line 1007), so that every error retries, both "a refusal from our server" tests fail (2 failed, 8 passed).

## 2. Acceptance criteria

| # | Criterion | Result |
| --- | --- | --- |
| 1 | Refusing host: Save and Reply each store exactly one comment, and the view shows it | Passes for a host that refuses before it sends anything (tested in both shapes). **It fails when the host's answer is lost after our server has written: see B1.** |
| 2 | Allowing host: unchanged, stored through `save_comment`, `typed: "view"` | Passes (the existing test is unchanged and passes) |
| 3 | A refusal from our server is shown once and not retried | Passes (4001 characters: one `save_comment`, no `add_comment`, nothing stored, text kept) |
| 4 | The type-check, lint, workers, browser and work-check runs pass | Passes |
| 5 | Founder steps in `result.md` | Present |

## 3. Blocking finding

### B1. A lost answer after the write is retried, so the comment is stored twice (`workers/api/src/page-preview.html:214`, `:1003-1012`)

`rpc` marks every JSON-RPC `error` answer from the host as `fromHost`, and `writeComment` retries every such error through `add_comment`. A JSON-RPC error does not prove that the call never reached the server. A host that forwarded the call can also answer the view with an `error` after our server has written. This happens when the host's own request times out, the connection drops, or the edge returns a 5xx. With the official AppBridge, a failure of `oncalltool` always becomes a JSON-RPC `error` to the view. Our test host is built the same way: if `window.mcp` rejects, the view gets an `error`.

The claim in `result.md` (line 11) and in the README paragraph (line 184), "a lost answer never settles", is true only for a loss between the view and the host. It is not true for a loss between the host and our server.

On the server side, the claim holds. A handler that throws becomes a tool result with `isError` (the `createToolError` in SDK `tools/call`), and the error that "Tool … not found" returns comes before any write. So our server itself never causes a retry after a write. The host can.

**Reproduction** (review test, both shapes). Wrap `window.bridge.oncalltool` so that it forwards `save_comment` to the real Worker, then throws `"Request timed out"` once. Save one note. The result in both proxy and direct shape:

```
toolCalls: ["preview_page","list_comments","save_comment","add_comment","list_comments"]
stored:    [{"body":"one note","typed":"view"},{"body":"one note","typed":null}]
status:    "Saved as comment #2."
```

The note is stored twice: once marked typed and once not. The view reports success. `saveGone` is now true, so in a host that allows `save_comment` (Claude), every later Save in that view loses its "typed" label. Before this change, the same lost answer showed an error and wrote once. This breaks existing behaviour in Claude and breaks the contract's rule "written at most once".

**Possible fixes, for the worker to choose from:**
- (a) Before the retry, call `list_comments` with `afterSeq` and do not retry if this thread or this text already shows a new comment from this connection.
- (b) Retry only on a refusal that cannot have been sent: the error ChatGPT is known to give ("MCP Resource not found"), and only while `save_comment` has never succeeded in this view. Any other error is shown, not retried.
- (c) Do not retry. Remember `saveGone` and say "press Save again". This costs the person one more press in ChatGPT.

Option (a) or (b) keeps AC1 for ChatGPT. If no fix can tell the two cases apart, the contract says to stop and report.

## 4. Other checks (no finding)

- **Double press, Reply, no answer.** Save (`$("save").disabled`) and Send reply (`send.disabled`) stay disabled while a write is open, so a double press makes one call. An answer that never arrives never settles, so nothing is retried; the button stays disabled, as it did before. Reply goes through the same `writeComment` function. In the refusing-host test, the reply goes straight to `add_comment` (`refused` is `["save_comment"]` once).
- **Nothing new can be written.** `add_comment` is visible to both the model and the app (`_meta: BOTH`), and the view already called it with the same arguments when `saveComment` was false. Fallback comments are stored with `typed: null`, as `add_comment` stores them (tested). The diff changes no server code; the only `workers/api/src` file it touches is the view's HTML.
- **Error words.** `say` sets the text with `textContent`. In a review test, a host error of `<img src=x onerror=…><b id="evil">x</b>` showed as literal text, and no `img` or `b` element appeared in the box. The typed note stayed in the field in both shapes. The words come first: "The comment was not saved. You can try again, or ask the agent in the chat to add it." Then comes the message.
- **How the view reaches the host.** The view never uses `window.openai`. It speaks MCP Apps JSON-RPC over `postMessage` to `window.parent` in both test shapes. "Proxy" (Claude's shape) and "direct" (OpenCode's shape) differ only in framing, and the error path is the same in both.
  - **Known from the code:** before this change, the red box could show a host's own words only through `msg.error.message`, a JSON-RPC `error`. A host's `isError` result without our `structuredContent.error.message` would have shown "That did not work." So the founder's "MCP Resource not found" almost certainly arrived as a JSON-RPC `error`, which the new code treats as `fromHost`.
  - **A guess:** that ChatGPT refuses before it sends anything to us. The founder's report that nothing arrived in production supports this. I also guess that ChatGPT lets the view call `add_comment`. Neither has been tried in ChatGPT.

## 5. Suggestions (not blocking)

- S1. Fix the wording in `result.md` and the README paragraph once B1 is fixed: say which losses can still produce an `error` answer.
- S2. Add a browser test for B1 (a host that forwards the call and then throws), with exactly one stored comment as the expected result. My review test, described above, is a template.
- S3. After a refusal, the view tries `save_comment` again on every new view (each `preview_page`). The cost is one refused call per view, which is fine.

## Round 2 (head cf2586a, verdict pass-with-notes)

HEAD cf2586a is one commit on origin/main (1180e08). I read the new `writeComment`, `landed`, `snapshot`, `unsettled` and `commentSeq` in `page-preview.html` and the new test host options (`hostLoses`, `listFailsAfterLoss`). I also read how `listComments` and the store handle `afterSeq`. They return the threads that changed after that number with all of their comments, plus the page's `seq`. As before, my review tests stayed in `$TMPDIR/spectral-plane/T-0116-review/` and were copied in only to run. The worktree is clean apart from this file.

### R2.1 Checks on this head (run by me)

| Command | Result |
| --- | --- |
| `npm run build:app` | built |
| `npm run check` (both `tsc` projects) | exit 0 |
| `npm run lint:react` | clean |
| `scripts/work-check lint` | 111 tasks ok |
| `npx vitest run --project workers` | 40 files, 1187 passed |
| `npm run test:browser` | 24 files, 286 passed, 3 skipped. No flaky file appeared. |

**The new tests catch these breakages.** I broke the change three ways and restored it after each run.
- With `landed` made to always find nothing, the 4 new B1 tests fail (2 per shape).
- With a failed check made to retry anyway, the 2 "check fails too" tests fail.
- With `fromHost` no longer set, 6 tests fail: refusing host, lost answer and failed check, in both shapes.

### R2.2 Trying to get two comments, or a lost one (review tests, both shapes, same results)

| Case | Calls the host saw | Stored | Shown |
| --- | --- | --- | --- |
| A. Round-1 B1 reproduction: `save_comment` forwarded, then an error | save_comment, list_comments (check), list_comments (reload) | one, `typed: view` | Saved as comment #1. |
| B. Refusing host; `add_comment` lost during the retry | list_comments (check), add_comment, list_comments (check), list_comments | one, `typed: null` | Saved as comment #1. |
| C. Like B, and the check after the loss fails; Save again | first try: no retry; second try: the check finds it | one | first "not saved" with the text kept, then "Saved as comment #1." |
| C2. Allowing host; lost answer; the check fails twice; Save pressed three times | one save_comment in all | one, `typed: view` | "not saved" twice, then "Saved as comment #1." |
| D. Reply "same" in a thread that already has a reply "same" (refusing host; losing host) | the old "same" is not counted | exactly one new "same" (`typed: null` / `typed: view`) | Reply saved. |
| E. The same words saved as a new thread twice on purpose (allowing, refusing and losing host) | — | two, as intended | Saved as comment #2. |

**The normal path makes no extra calls.** In case E with a host that allows `save_comment`, the calls are save_comment then list_comments (the reload that was already there) for each Save. `snapshot` is local and calls nothing.

**Stale `afterSeq` or stale `threads`.** An older `seq` only makes the check return more threads, and the known-thread set and the held count still exclude old comments. The one way to get a wrong match is a stale held list after a reload of the comments failed. I tried it (review test G), and a person cannot reach it: a failed `list_comments` hides the whole comment panel, Comment button included, so no second Save can start.

**Switching page or version between the attempt and the second press.** The key holds `artifactId`, so another page never matches. The key does not hold the anchor or version. Take an unsettled attempt whose check failed, then a Save of the same words on another part: the view reports the earlier comment, which is stored, as saved, and writes no second one. Nothing is lost that the person did not already get, but it sits on the first part. Not blocking.

**The remembered-attempt map.** An entry is added only after a host `error`, and it is deleted once the attempt is found, written or refused by our server. Only attempts whose check failed stay, one per page, thread and text, for the life of the view. The map stays tiny.

### R2.3 Notes (not blocking)

- **N1. A write still running when the check reads.** If a host gives up while our server is still writing, the check can miss the comment, and the retry through `add_comment` then writes a second copy. Host timeouts are tens of seconds and a D1 write takes milliseconds, so I judge this unlikely in real use. If it matters later, the check could be repeated once before the retry.
- **N2. Another writer with identical words.** Someone else posting identical words to the same thread, or as a new thread, in the moment between the error and the check would be taken for ours, and our write would not be retried. `result.md` states this.
- **N3.** The key ignores the anchor (see above). It would be simple to add the anchor to the key, but it is not needed.
- **N4.** `result.md` and the README now describe the behaviour and its limits correctly. The 24-file browser count matches.
