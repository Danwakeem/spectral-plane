---
task: T-0095
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: a3cff93613c5aa217acabfcd0211be3508db8fae
verdict: pass-with-notes
---

## Round 2 verdict (at a3cff93): pass with notes

Round 1's one blocking finding is fixed. The README's Comments section now matches the code. The only other changes are the CRLF normalisation in `noteOf` and a corrected comment in `page-preview.html`. Neither weakens a boundary. Every suite passes from this worktree. One unrelated timeout appeared in one of three `workers` runs (see below). No blocking findings.

Scope: `git diff 78506e3..a3cff93`. Five files changed: `workers/api/README.md`, `packages/core/src/comment-anchor.ts`, `workers/api/src/page-preview.html` (a comment only), `workers/api/test/comments.test.ts` (one added assertion) and `result.md`.

### 1. The README now matches the code

I checked each documented shape against `capabilities.ts` (`listComments`, `addComment`, `setCommentResolved` read `artifactId`, `include`, `afterSeq`, `text`, `version`, `anchor`, `threadId` and `resolved` through `field`), against `mcp.ts` (the advertised input schemas) and against `http.ts`:
- **`list_comments {artifactId, include?, afterSeq?}`**: matches.
- **`add_comment {artifactId, text, version, anchor?}` / `{artifactId, threadId, text}`**: matches. The schema requires `artifactId` and `text`.
- **`set_comment_resolved {artifactId, threadId, resolved}`**: matches. A value that is not a boolean is refused.
- **POST body `{text, version, anchor?}` / `{threadId, text}`**: matches. The address's id overrides any `artifactId` in the body.
- **The resolve and reopen routes take no body**: matches. The route ignores the body, and an empty body parses as `undefined` (not `tooLarge`).

A temporary workerd probe ran with the flag on (copy in `$TMPDIR/spectral-plane/T-0095/review2/zz-review2.test.ts`, deleted from the tree before the final runs). It passed 3 of 3:
- **MCP, each documented shape:** a new thread, a new thread with an anchor, a reply, `list_comments` with the defaults and with `include: "all", afterSeq: 0`, then resolve and reopen. All were accepted. The resolved thread leaves the open list and appears under "all".
- **The old shapes are refused:** `note`, and `set_comment_resolved` without `artifactId`.
- **HTTP:** a new thread (201), a reply (201), and resolve and reopen with **no body at all** (200). The list shows the thread resolved with 2 comments.

`founder-checks.md`, the interface (`page-preview.html` calls the three tools) and `scripts/smoke` already use `text` and `artifactId`.

### 2. The small extras

- **CRLF:** `noteOf` replaces `\r\n` with `\n` and only then validates. The replacement runs once and can only remove a CR, so it cannot create a refused character.
  - Probe, over HTTP: `"a\r\nb"` gives 201 and is stored as `"a\nb"`. It is also accepted over MCP and stored as LF.
  - These are refused with 400: `"a\rb"`, `"a\r\r\nb"` (a CR is left), `"a\r\n\rb"`, `"a\n\rb"`, `"\r\n"` (empty after trim), `"\r\n\r\n "`, CRLF followed by BEL, and U+2028.
  - The README line and the added test assertion agree with this.
- **The interface's header comment** now says the interface calls `preview_page` and the three comment tools, which is true. No code changed in the HTML.
- **No other behaviour changed** (diff read in full).

### 3. Runs (from `.worktrees/T-0095`, head `a3cff93`)

`node_modules/@spectral/{core,api,view}` resolve to this worktree's `packages/core`, `workers/api` and `workers/view` (`readlink -f`).

| Command | Result |
| --- | --- |
| `npx tsc --noEmit -p .` | exit 0 |
| `npx vitest run --project workers`, run 1 | 30 files passed, 1 failed; 1144 tests passed, 1 failed (see below) |
| `npx vitest run --project workers`, run 2 | 31 files, 1145 passed |
| `npx vitest run --project workers`, run 3 | 31 files, 1145 passed |
| `npx vitest run --project smoke` | 1 file, 144 passed |
| `npx vitest run --project view` | 13 files, 414 passed |
| `npx vitest run --config vitest.browser.config.ts` | 20 files, 182 passed |
| `shellcheck scripts/*` | exit 0 |
| `scripts/deploy-guard` | ok (2 wrangler configs) |
| `scripts/work-check lint` | ok (91 tasks) |

**The one failure:** `workers/api/test/state.test.ts > an agent's slots > keeps the last 1,000 changes, and numbers on`, in run 1 only. It took 5,486 ms against vitest's default 5,000 ms timeout.
- The test makes 1,005 state writes one after another. Alone it takes 1,278 ms, and it passed in runs 2 and 3. So this is load-dependent timing.
- It is not this branch's doing: this branch changes nothing on the state path (`changeSlot` in `workers/api/src/store.ts`, `state.ts`, the state capabilities), and `changeSlot` does not use the extended `guardSql`. The test dates from T-0044.
- I did not find it recorded as a known flake on main, and I did not run main's suite. Call it an existing timing flake, not a regression.

`git status` was clean after the probe was removed (only this untracked file remains).

### Suggestions (non-blocking)

1. Give `state.test.ts`'s 1,000-change test its own timeout, or batch its writes, so a busy machine does not trip the 5 s default. This is outside this task.
2. The README's Tools bullet still says the interface may call "nothing else beyond `preview_page`". Since T-0092, `show_page` is app-visible too (five tools, as round 1 found). This wording predates round 2.
3. Round 1 suggestions 1, 2, 4, 5, 7 and 8 still stand (picker granularity, the 100k text-position cap, the frame script injected while the flag is off, `alt` clean-up, unbounded reads, versions). Suggestions 3 (CRLF) and 6 (the stale comment) are now done.
4. A side note for whoever writes probes: a literal U+2028 in a test source file makes vitest's workerd transform fail with "SyntaxError: Invalid or unexpected token". Use `String.fromCharCode` instead, as `comments.test.ts` does for lone surrogates.

### Not verified (round 2)

The same as round 1: real chat apps, production and the deploy smoke, Firefox, Safari and mobile, and the `app.ts` `clientName` step.

## Round 1 (at 78506e3, fail)

Round 1's front matter: reviewer `reviewer`, model `claude-opus-5-5`, reviewed_head `78506e319a6801c906a7796b104ab457e3b79744`, verdict `fail`.


### Verdict

**Fail, on one blocking finding, which is documentation only:** the README's tool and route shapes for comments are wrong (`note` instead of `text`, `artifactId|link` where only `artifactId` is accepted, `set_comment_resolved` shown without `artifactId`). Criterion 5 requires an accurate README, and `workers/api/README.md` is the reference for HTTP clients (AGENTS.md). An agent that follows it gets `400 "text must be a string"` on every new comment. The fix takes three words. Round 2 needs to check only that.

Everything else holds:
- **Flag off** (what ships): nothing that worked before changes, apart from what `result.md` lists.
- **The three boundaries and the new one** hold against the author's tests and my own probes. Who may read and write, take-down, suspension, `e2e` crossings, text only, and a hostile frame are all covered.
- **Migration** `0013` is add-only and safe to roll back.
- **Suites:** every one passes from this worktree.

### What I ran (from `.worktrees/T-0095`, head `78506e3`)

`node_modules/@spectral/{core,api,view}` resolve to this worktree's `packages/core`, `workers/api` and `workers/view` (`readlink -f`).

| Command | Result |
| --- | --- |
| `npx tsc --noEmit -p .` | exit 0 |
| `npx vitest run --project workers` | 31 files, 1145 passed (run again after my probe file was deleted: same) |
| `npx vitest run --project smoke` | 1 file, 144 passed |
| `npx vitest run --project view` | 13 files, 414 passed |
| `npx vitest run --config vitest.browser.config.ts` | 20 files, 182 passed |
| `shellcheck scripts/*` | exit 0 |
| `scripts/deploy-guard` | ok (2 wrangler configs) |
| `scripts/work-check lint` | ok (91 tasks) |

These match `result.md`'s counts. `git status` was clean after my probes were removed. A copy of the probes is in `$TMPDIR/spectral-plane/T-0095/zz-review.test.ts`.

### Criteria

1. **Workerd acceptance list:** holds.
   - `workers/api/test/comments.test.ts` covers each item: round trip and labels (key, house key, grant with a name, older grant, host of the client, stubbed session); visibility; refusals; stale `conflict`; each limit storing nothing; take-down by the owner and by the founder, at the core and in the store; markup byte for byte; refused characters; comment bytes in storage; resolve twice; HTTP equal to MCP; existing tools.
   - I read the store's SQL. Every write is one D1 batch that re-checks, at write time, that the page is shown, the thread is on the page, the version and the limits. A reply's `t.artifact_id = ?3` stops thread ids crossing pages.
2. **Chromium list, both shapes:** holds.
   - Seven tests in `workers/view/browser-test/comments.test.mjs`, run in both shapes.
   - Waits are on locators and events only (grep: no `waitForTimeout`, `setTimeout` or `setInterval`).
   - The snapshot comes from the stored HTML: the page's script rewrites the live text, and the snapshot shows the stored text.
   - Forged picks climb to a real part or to the whole page.
   - "Tell the agent" sends exactly one message, and none when unticked or when the save is refused.
   - A hostile frame posts to `parent`, `parent.parent` and `top`, and nothing is saved, resolved or sent.
   - The frame's received messages never contain the note.
3. **Corrections 3, 4, 5, 6 and 8:** carried.
   - **3:** the label comes from `findAccountKey`'s name, from `props.clientName`, or from the host of an https `clientId`. Grants are never listed. The `app.ts` side that stores `clientName` is deferred to the executive, as `result.md` says. Until then, real grants are labelled by the host of their client. That is the correction's first option, so it is acceptable.
   - **4:** `anchorOf` validates field by field and rebuilds the stored JSON. The interface uses `getElementById` and a walk over child elements, and `chat-preview.test.ts` refuses `innerHTML`, `querySelector` and similar calls in the interface.
   - **5:** `founder-checks.md`, step A5.
   - **6:** the browser test "holds the text function".
   - **8:** each item has a test.
4. **Flag off:** holds.
   - The three tools and routes answer `not_found` "comments are switched off right now", whatever the page. My probe: an existing page and a made-up id give identical answers, and nothing is stored. The tools stay listed. The smoke prints "OFF, not checked".
   - Existing tools and routes: the MCP diff only appends `REVISE_ID_WORDS` to `revise_artifact` and `ID_WORDS` to `LOOK_WORDS` (so the `initialize` instructions and `publish_artifact` change too, as R-0016 §4.5 asks). It also registers three tools at the end.
   - The HTTP block matches only `/v1/artifacts/{id}/comments…`, which was a 404 on main.
   - `guardSql` adds a comment-bytes term, which is 0 when there are no comments.
   - The principal gains `name` only when it is known, and `whoami` still returns only `label` and `via`.
   - The changed existing assertions listed in `result.md` are extensions, not weakenings:
     - `others` is still 18 tools, all `["model"]`.
     - The interface's tool list grows by exactly the three.
     - The host's `refused`, `messages` and `other` stay empty.
     - The four forbidden tools are still refused.
   - I did not compare every old answer with main byte for byte.
5. **Partly fails:**
   - Suites, shellcheck, deploy-guard and work-check pass, and `founder-checks.md` is written.
   - **The README is not accurate** (blocking finding below).

### Adversarial checks (`risk: boundary`)

My workerd probes, all of which held:
- A thread id from another page of the **same** account, given with this page's id, for a reply and a resolve: `not_found`, nothing stored.
- An HTTP body naming another account's `artifactId`: the address wins. Another account's key with my page in the address: `not_found`.
- An account reading `e2e`'s page; the founder reading or writing `e2e`'s page: `not_found`.
- A suspended account's key: 401 over HTTP and MCP. The founder still reads and cannot write. After a restore the comments are back and writes work.
- Anchors that are all refused with 400 and store nothing:
  - a `__proto__` key, an unknown nested key, or an id with a space;
  - a `p[0]` step, an `nth-child` selector or a capital `P` tag;
  - `fx` 1.5 or NaN;
  - a bidi snapshot, an empty snapshot or a 101-character id;
  - only a tag;
  - a string anchor or an array anchor;
  - `nth` greater than `of`, or 33 steps;
  - more than 2 KB of emoji.
- Flag off: an existing page and a made-up page give the same answer, and nothing is stored.

What I checked by reading the code:
- **The frame cannot reach comments.** The interface acts on protocol messages only from `window.parent`. From the frame it accepts only `{speckPick}`, only while a person is picking, and only as a hint that it resolves again in the stored document. It sends the frame only `speckPick: on/off` and `speckMark: {from, steps}`. No note, label, thread id or snapshot goes in.
- **Comment text is never markup.** Every comment value reaches the interface's DOM through `textContent`.
- **Only five tools are app-callable:** `preview_page`, `show_page` and the three comment tools. The smoke checks this in production.
- **Take-down:** the viewer, take-down code and publish-key code are untouched (`git diff --stat` shows no `workers/view/src` change).

### Blocking issues

1. **The README documents request shapes the server refuses** (criterion 5; real use by an HTTP or README-reading agent).
   - **Where:** `workers/api/README.md`, "Comments", the **Tools** bullet: ``**`add_comment`** `{artifactId|link, note, version, anchor?}` … or `{threadId, note}` to reply``, ``**`list_comments`** `{artifactId|link, …}` ``, and ``**`set_comment_resolved`** `{threadId, resolved}` ``.
   - **What the code takes:** the core reads `text` (`noteOf(field(input, "text"))`) and only `artifactId` (no `link`), and `set_comment_resolved` needs `artifactId`.
   - **Reproduction** (a probe in workerd):
     - `POST /v1/artifacts/{id}/comments {"version":1,"note":"by README"}` answers 400 `{"error":{"code":"invalid_request","message":"text must be a string"}}`. MCP `add_comment` with `note` gives the same answer.
     - MCP `list_comments {"link": …}` answers `invalid_request "artifactId must be a string"`.
   - **Fix:** in the bullet, write `{artifactId, text, version, anchor?}` / `{artifactId, threadId, text}`, `list_comments {artifactId, include?, afterSeq?}`, and `set_comment_resolved {artifactId, threadId, resolved}`. Alternatively, accept `link` in the core as `getArtifact` does. The first is the smaller change.

### Suggestions (non-blocking)

1. **The picker picks the exact element clicked, not "the part" of R-0016 §4.3.** That rule is the nearest element with an id, or one of `section`, `p`, `li`, `figure`, `svg` and the like.
   - The frame script posts `pathOf(document, event.target)` (`page-preview.html`, `frameScript`), and the interface does not climb either.
   - Effects:
     - A click on a bold word pins a `<strong>`.
     - A click on a chart's bar pins a `<rect>` with the snapshot `<rect>`.
     - A click inside an SVG `<foreignObject>` or `<textPath>` yields a camel-case tag or step. The core's `[a-z]…` patterns refuse it, so Save fails with "anchor.tag is not valid".
   - The person sees the snapshot and can press **Larger part**, so this is friction, not a broken boundary. Climbing to the §4.3 part on click, and lowercasing or stopping at SVG internals, would match the specification.
2. **A part far into a long page cannot be pinned.** `anchor.text.position` is capped at 100,000 code points (`MAX_COUNT` in `comment-anchor.ts`), but the interface sends the real position.
   - Probe: position 150,000 gives 400 "anchor.text.position is not valid".
   - Effect: on a page with more than 100k characters of text before the part (pages may be up to 1 MB), Save fails with that message. "Comment on the whole page" still works.
   - Fix: raise the cap to the page size, or drop the text layer when the position is over the cap.
3. **`\r\n` in a note is refused** (CR is a C0 control). The interface's textarea sends `\n`, but an agent on Windows or a client that sends CRLF gets 400. Consider normalising CRLF to LF before the check.
4. **The frame script is injected into every chat preview, flag off included** (`compose` adds `FRAME_SCRIPT`). It is inert until picking starts, and the existing browser tests pass. It is still a change to what the page in the chat runs while the flag is off. Inject it only once `list_comments` has answered, or note it in the README.
5. **An image's `alt` text goes into the snapshot without `textOf`'s clean-up** (`describe`: `cut(alt, …)`). An `alt` with a bidi control makes the core refuse the anchor. Pass `alt` through the same character rule.
6. **A stale comment in the interface:** the top of `page-preview.html` still says "this interface calls nothing but preview_page".
7. **Unbounded reads and scans:**
   - `list_comments` is unbounded at the limits, as `result.md` notes.
   - The new-comment change insert checks `NOT EXISTS (… comment_changes WHERE comment_id = …)` with no index on `comment_id`, so it scans the table on every write. That is fine at this stage.
8. **The interface hides comments of later versions only by listing them all.** This is task 2's re-finding work and is noted for completeness.

### Not verified

- The real chat apps (Claude, ChatGPT, OpenCode). These are the founder checks: picker, "Tell the agent" and the hostile page.
- Production: the deploy's smoke with the flag off, and D1 under real concurrency.
- The `app.ts` one-line `props.clientName` step: not done in this task, by contract.
- Firefox, Safari and mobile.
- A byte-for-byte comparison of every existing answer against main. I relied on the diff and the unchanged existing tests.
