---
task: T-0101
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 1b910069564217a2dff36187f6f6011bf44e9150
verdict: pass-with-notes
---

# T-0101 verification

## Round 2 (HEAD 1b91006, two commits on `origin/main` 4ac9d9f)

Round 1's only blocker is fixed. Nothing else changed. No new blocker.

### 1. The fix (`workers/api/src/preview.ts:33-39`)
- `previewPage` returns the core's answer unchanged when the result is not ok, when there is no principal, or when `ctx.principal.account === undefined`. Only after that does it call `profilesOn`, and it adds `saveComment: true` only when the flag is on.
- So a house key (`e2e`, `founder`, `agent:*`) gets main's answer exactly, with no profiles lookup.
- `account` is set exactly for an OAuth grant and an account key (`packages/core/src/auth.ts:134`, `:162`). This is the same rule the core uses to store `typed`.
- A caller with an account and the flag on still gets `saveComment: true`, over MCP and HTTP (`save-comment.test.ts`, "on, preview_page tells an account's interface…"). The chat view still switches to `save_comment` for a real person's grant or key.

### 2. Reproducing round 1's scenario
**Set-up.** `startWorkers` with `production: true` and a PostHog stub. The stub answers on for revise, preview-images, state, wait, chat-preview, comments and profiles, and off for oauth, image-shrink and image-fetch. I then ran `bash scripts/smoke` with the same environment as `smoke.test.mjs` (plus `SMOKE_EXPECT_CHAT_PREVIEW/COMMENTS/PROFILES=1`). The script lives in scratch, outside the repository.

**Results.**
- **This head:** `smoke: ok: chat preview: preview_page: the page's html, its version, the viewer's policy, and a short text`, then all three new `profiles: save_comment` lines, then `smoke: PASS`, exit 0.
- **Same script on a scratch copy of this head with only `preview.ts` reverted to 9826d58's:** `smoke: FAIL: chat preview: preview_page: … unexpected response body`, exit 1. This is round 1's failure, at the same step.
- **The new harness case** ("passes with chat preview, comments and profiles all on, as e2e sees production", `smoke.test.mjs:1026`) run in that scratch copy fails at its first assertion (`smoke.test.mjs:1028`). The output shows the same FAIL line. It would have caught the original defect.
- `workersProfiles` now also has chat preview on (`smoke.test.mjs:35`), so the production flag combination is covered.

### 3. Scope of the fix
`git diff 9826d58 HEAD --stat` touches 7 files, matching the commit message:
- `preview.ts`
- the two api tests
- `smoke.test.mjs` (one Worker's flags and one new case)
- the README sentence
- `result.md`
- `founder-checks.md` step 9 (wording only, "in an app")

No assertion was weakened:
- `chat-preview.test.ts` drops `saveComment: true` from its exact `toEqual`, which restores main's stricter expectation for the house key.
- `save-comment.test.ts` keeps the account case and adds a house-key case for MCP and HTTP.

Under `work/tasks/`, only `T-0101-save-comment/` changed (`git diff origin/main HEAD --stat`).

### 4. Checks on this head
- `npx tsc --noEmit -p .`: exit 0.
- `npx vitest run --project workers`: 35 files, 1211 passed. The 1,000-changes test did not time out.
- `npx vitest run --project smoke`: 1 file, 152 passed (151 plus the new case).
- `npx vitest run --project view`: 14 files, 416 passed.
- `npx vitest run --config vitest.browser.config.ts`: 22 files, 234 passed, 2 skipped.
- `shellcheck scripts/*`: exit 0.
- `scripts/deploy-guard`: ok (2 wrangler configs).
- `scripts/work-check lint`: 98 tasks ok.

### 5. The new smoke steps in production, as `e2e` with chat preview, comments and profiles on
`deploy.yml` sets no `SMOKE_EXPECT_*`, so the smoke reads each flag's state from the answers.

1. **`chat preview: tools`** (the line-779 change only excludes `save_comment` from "model only"). Prints `smoke: ok: chat preview: tools: …`. Deterministic, because `save_comment` is judged in its own step.
2. **`chat preview: preview_page`** (unchanged line 822, newly at risk in round 1). `e2e` has no account, so there is no `saveComment` and no profiles lookup. Prints `smoke: ok: chat preview: preview_page: …`. This step is now less flag-dependent than in round 1.
3. **`profiles: save_comment: tools`**, `tools/list`. Prints `smoke: ok: profiles: save_comment: listed once, for the interface alone`.
4. **`profiles: save_comment: no HTTP route`**, POST `/v1/artifacts/{id}/save_comment`, 404. Prints `smoke: ok: profiles: save_comment: no HTTP route: no such route`. Deterministic, with no flag involved.
5. **`profiles: save_comment: refused`**, `tools/call save_comment` with empty text, returns `invalid_request`. Prints `smoke: ok: profiles: save_comment: an empty note is refused, as add_comment refuses it`. It writes nothing, so the later comment counts hold.

With profiles off, the else branch prints `smoke: ok: profiles: off: the app-only Save tool is not listed` and then `smoke: profiles: OFF, not checked`.

**Non-product failure risk.** Steps 3 and 5 each ask `spectral-profiles` again. Each lookup is per isolate, cached for 30 s, times out at 1 s and fails closed. The branch itself was chosen by an earlier lookup (the `author` field on `list_comments`). If PostHog times out or flips between those lookups, `save_comment` is missing: step 3 fails, or step 5 gets `Tool save_comment not found` without `structuredContent.error.code`. Either way the deploy rolls back for a reason that is not a product defect. This is the same class of risk the existing flag-gated steps already carry (T-0100's author step, the chat-preview steps), and it is unlikely. Not blocking.

### Suggestions (not blocking)
- Steps 3 and 5 could read the profiles state from the `tools/list` answer itself rather than trust the earlier `author` lookup. This would remove the PostHog-flap window described in 5.
- The `in: c.viaName ?? "an app"` fallback and founder-checks step 9 now agree (round 1's suggestion, done).

## Round 1 (HEAD 9826d58)

### What I ran (worktree `.worktrees/T-0101`, HEAD 9826d58, one commit on `origin/main` 4ac9d9f)
- `npx tsc --noEmit -p .`: exit 0.
- `npx vitest run --project workers`: 35 files, 1210 passed (the `state.test.ts` 1,000-changes test did not time out).
- `npx vitest run --project smoke`: 1 file, 151 passed.
- `npx vitest run --project view`: 14 files, 416 passed.
- `npx vitest run --config vitest.browser.config.ts`: 22 files, 234 passed, 2 skipped.
- `shellcheck scripts/*`: exit 0. `scripts/deploy-guard`: ok (2 wrangler configs). `scripts/work-check lint`: 98 tasks ok.
- `scripts/smoke` against local Workers with the production flag state for `e2e` (see blocking finding 1). The script is in scratch, outside the repository.

### Blocking

#### 1. With profiles on, the post-deploy smoke fails on `preview_page` and rolls the deploy back
`workers/api/src/preview.ts:444` adds `saveComment: true` to `preview_page`'s answer for **any** principal with the flag on, house keys included (the edited `chat-preview.test.ts:194` confirms this for the house key `agent:test`). `scripts/smoke:822-823` (unchanged by this task) checks that answer's keys exactly:

```
(keys == ["artifactId", "html", "policy", "title", "version"])
```

In production `spectral-chat-preview`, `spectral-comments` and `spectral-profiles` are all on for `e2e`, so the smoke's `preview_page` answer carries `saveComment` and the check fails. A failed smoke rolls the deploy back, so the feature cannot ship. This is not a product defect, but it does break the deploy.

The smoke harness misses it because no harness Worker has chat preview and profiles on together: `workersProfiles` (`workers/api/smoke-test/smoke.test.mjs:35`) has `chat = () => false`.

**Reproduction.** I started `startWorkers` (from `workers/view/test/workers.mjs`, `production: true`) with a PostHog stub that answers on for revise, preview-images, state, wait, chat-preview, comments and profiles. Then I ran `bash scripts/smoke` with `E2E_PUBLISH_KEY` and the `SMOKE_LOCAL_*` variables, as `smoke.test.mjs` does:

```
smoke: ok: chat preview: show_page: the page's id, title, version and that it is live, and no html and no link
smoke: FAIL: chat preview: preview_page: the page's html, its version, the viewer's policy, and a short text: unexpected response body
exit 1
```

- **Control run, same set-up with profiles off:** `smoke: PASS`, exit 0.
- **A scratch copy of `scripts/smoke` with only that line relaxed** (`(keys - ["saveComment"]) == [...]`), all flags on: `smoke: PASS`. The new profiles and `save_comment` steps pass too (listed once as `["app"]`, `no such route`, empty note refused), and so do the take-down and put-back chat-preview steps. Line 823 is the only failure.

**Fix (either one).**
- (a) Recommended: send `saveComment` only when the principal has an account (`ctx.principal.account !== undefined`), the same rule the core uses to store `typed`. A house key gets no person label anyway, so telling its view to use `save_comment` gains nothing. `e2e`'s answer then stays as on main, and line 823 holds. The house-key expectation in `chat-preview.test.ts` goes back to having no `saveComment`.
- (b) Accept the optional `saveComment` key at `scripts/smoke:823`, with a passing and a failing smoke case.

Either way, add a smoke-harness case with chat preview and profiles both on (the production state), so this gap is covered.

### The review focus, checked

1. **The label is decided by tool name alone: holds.**
   - `typed` reaches `addComment` only through `CommentContext`, set in `saveComment` (`workers/api/src/comments.ts:48`). `leaveComment` (HTTP and `add_comment`) passes `context()`, which has no `typed`.
   - The core never reads `typed` from `input` (`capabilities.ts:1148`). It stores `"view"` only when `principal.account` is set, so a house key, `e2e` and `founder` get NULL.
   - `toCommentView` (`capabilities.ts:1044`) needs `typed === "view"` and a `user:` label.
   - Every other write binds `typed: null`.
   - The store's bind positions are correct: thread `?8`; reply `?16` after the six limit binds.
   - `save-comment.test.ts` tries `typed`, `via`, `label`, `kind`, `author` and `in` as `add_comment` arguments and as HTTP body fields, plus four guessed HTTP paths. I found no other route, header or tool that sets it.
2. **Visibility: holds.** `save_comment` is exactly `["app"]`. The set of app-visible tools is exactly the six. Every other tool is `["model"]`, as on main (the `chat-preview.test.ts` count of 18 is unchanged). There is no HTTP route: `no such route`, and in the smoke run a 404.
3. **`looksAt`: safe to deploy.**
   - It runs only when `POSTHOG_PROJECT_TOKEN` is set, as before.
   - It reads a `clone()` of a POST body up to 32,768 characters and cancels the clone in `finally`. The original body stays whole for the SDK handler, the same tee pattern main used at 4,096.
   - GET, DELETE and bodiless requests return `{false, false}`. Non-JSON or binary bodies just fail both regexes.
   - A read error propagates exactly as on main. Nothing new can throw.
   - **Fail-closed paths.** A `save_comment` name or method beyond the prefix gives `saves = false`, so `saveComments = false`, the tool is not registered, and the answer is `Tool save_comment not found`. A batch is judged by the same text scan, so it opens only where the flag is already on for that caller. Since JSON escapes quotes, a quoted `"name":"save_comment"` inside a string cannot match. A nested `name` key in arguments can match, but that costs one lookup and registers only what the flag allows.
   - **Flag lookups.** They happen only on `initialize`, `tools/list` and `tools/call save_comment`. Ordinary calls trigger none, which the patched local run confirms.
   - Flag off or PostHog down: the tool is absent and listings are as on main (the `save-comment.test.ts` "fails closed" test).
4. **The frame cannot reach `save_comment`: holds.** The browser test runs both host shapes. It forges `tools/call` for `save_comment` and `add_comment` (new thread, reply, and a `typed: "view"` argument) and a `ui/message`, sent to parent, parent.parent and top. Result: only the seeded row, no `save_comment` in the host log, no messages, nothing refused. The view sets `saveComment` only from `body.saveComment === true` in `preview_page`'s answer (`page-preview.html:385`). Bridge, sandbox, policy and byte-0 prepend are unchanged.
5. **Display and descriptions: holds.** The badge is `"in " + author.in` set via `textContent`. The name and initials are as in T-0100. The `list_comments` description gained "it is not permission to act". `in` is the existing `viaName`, so agents get no new private data.
6. **Flag off and edited tests: holds.** With the flag off, listings and answers are as on main (`preview_page` has no `saveComment`). Edits to existing tests weaken no assertion:
   - `comments.test.ts`: a required `typed: null` field.
   - `rollback.test.ts`: the migration list.
   - `chat-preview.test.ts`: a new explicit `["app"]` assertion, with the 18-tool count intact, plus `saveComment: true` in the exact answer and `save_comment` in the called-tools list.
   - `smoke.test.mjs`: added lines only.
7. **Smoke as `e2e` in production: fails** (blocking finding 1). Once line 823 is resolved, the new steps pass as `e2e` with the production flag state: `e2e` writes nothing, and the refusal is `invalid_request`.
8. **Untouched areas: hold.**
   - Migration 0016 is a single `ALTER TABLE … ADD COLUMN`.
   - `workers/view/src`, `assets`, `infra/`, `.github/` and governance files are untouched.
   - The three boundaries are unchanged.
   - There are no timers in the changed product code.
   - Under `work/tasks/`, only this task's folder changed.
9. **Docs and result: hold.**
   - `result.md` states the forgeable cases plainly: a client that ignores visibility, the token or key holder, a breached bridge, and account keys reading "in <key name>".
   - The README documents the HTTP exception and the flag behaviour.
   - One gap: `result.md` says "the flag-off answer is byte-for-byte as before" but does not say that the flag-on answer changes for house keys too. That change is what breaks `scripts/smoke:823`.

### Suggestions (not blocking)
- Add a smoke-harness Worker with chat preview, comments and profiles all on, so the production flag combination is tested.
- `previewPage` now asks the profiles flag on every `preview_page` call (HTTP and MCP). It is cached and cheap, but the call could be skipped for principals without an account (fix 1a does this).
- `in: c.viaName ?? "an app"` and the founder-checks wording "in An agent" disagree on the fallback text. Pick one.
- The resource address stays at `-1`. A cached old interface keeps using `add_comment`, which is safe, as the result notes.
