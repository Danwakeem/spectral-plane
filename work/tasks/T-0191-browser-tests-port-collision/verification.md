---
task: T-0191
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 22b02c37088ec1c3bad4430a12d9694f3cc8cf59
verdict: pass-with-notes
---

# T-0191 verification

## What I ran (worktree `.worktrees/T-0191`, head `1fff3f8`)

- `ls -la node_modules/@spectral`: `api`, `core`, `view` are symlinks into `.worktrees/T-0191/` (this worktree's own code is tested, not the main checkout's). The worktree's `node_modules` has nothing else; other packages resolve from the main checkout's `node_modules` by Node's upward lookup.
- `git diff origin/main...HEAD --name-only`: only `workers/view/browser-test/*`, `workers/view/test/workers.mjs` and the task folder. No product code. No added `.skip`/`.todo`/`skipIf`, no `setTimeout`/`setInterval`, no changed timeouts.
- `npx vitest run --project view`: 16 files, 15 passed, 1 failed; 445 tests, 444 passed, 1 failed. The failure is `sdk.test.mjs` › "the vendored files" › "are byte for byte…": `ENOENT … .worktrees/T-0191/node_modules/@ui-sdk/web/browser/`. The test reads the package by the fixed path `../../../node_modules/@ui-sdk/web` (from `workers/view/test`), i.e. the worktree root's `node_modules`, where the package is not installed (it is in the main checkout's). Neither the test nor `@ui-sdk` is touched by this change, so it fails the same way without it.
- `npm run build:app`: built.
- Whole browser suite, `npx vitest run --config vitest.browser.config.ts`, twice (machine load average 16–20 from other agents' runs):
  - Run 1: 35 files, 34 passed, 1 failed; 352 tests, 347 passed, 2 failed, 3 skipped. Both failures in `visitors-react.test.mjs` (`expect.poll(() => column(id))` timed out, lines 141 and 164). Rerun alone: 1 file, 4/4 passed.
  - Run 2: 35 files passed; 349 passed, 3 skipped.
  - No `ERR_ADDRESS_IN_USE` / `EADDRINUSE` in either log.
- Criterion 2 by hand (below), and a scratch script `$TMPDIR/spectral-plane/T-0191/review/rethrow.mjs` calling the real `onFreePort`.

## Criteria

1. **Met.** `grep -rn freePort workers/` now finds it only in `stack.mjs`: its definition, `onFreePort`'s default picker, and `startStack`'s own (already retried, T-0138) uses. Each former caller: retry with `onFreePort` around `startWorkers` in comments, chat-preview, save-comment, profiles, sizing, images, state, fetched-image; `listenOnFreePort` (binds port 0, reads `server.address().port`, so no gap) for the host/sandbox servers in comments, chat-preview, save-comment, profiles, sizing, `stateServer` in isolation, and the host server in app-comment-write-react. Every other `listen` in `browser-test/` already used port 0. Cleanup on a failed try: `startWorkers` now disposes its Miniflare when `ready` rejects; the `start` closures create nothing else before failing (the `node:http` servers are made after `onFreePort` returns), and the reassigned `viewOrigin`/`view` follow the port of the try that succeeded. `onFreePort` swallows only `isPortTaken` errors: my scratch script showed another error rethrown after 1 call, and a taken port given up after 3 tries with the original `EADDRINUSE`.
2. **Met, shown by me.** Temporary edit of `stack.mjs` (reverted with `git checkout`; `git status` clean afterwards): a `net` listener held a port, and `onFreePort`'s picker returned it first. `fetched-image.test.mjs` printed `pick 42759 (held by another listener)`, `attempt 1 failed: ERR_ADDRESS_IN_USE Address already in use (socket "direct:1:default")`, `pick 39355`, then the test passed (1/1) and vitest exited (no workerd left keeping it alive).
3. **Met, with one load failure noted.** Two full runs above; run 2 fully green, run 1 failed only `visitors-react`, which passes alone. That file uses `startStack` and none of the changed helpers (it imports `stack.mjs`, whose change only adds exports), and polls D1 through `stack.query`; its failure is load timing, not this change. The worker's run 1 failed the same file the same way. `app-comment-write-react` passed in both runs.
4. **Met as far as this change goes.** The one failure is the missing `@ui-sdk/web` in this worktree, unrelated (above).
5. **Met.** No waits added on the passing path. The one new wait, `finished("2 pages made public.")`, waits for a notice the action always shows.

## Blocking findings

None.

## Suggestions

- S1. `bulk-react.test.mjs` phone case, archive step: after "Archive" it waits for the bar to go, the card to go and the link to answer 404, then switches to the Archived tab and re-ticks, without waiting for the archive notice. The tab switch and the 404 poll make losing the ticks unlikely, but it is the same shape T-0183 fixed; a `finished(...)` on the archive notice before the tab switch would close it. The restore step does not re-tick afterwards, so it has no race. Not a blocker: no acceptance criterion fails and nothing breaks.
- S2. `visitors-react.test.mjs` failed under load in both this review's run 1 and the worker's run 1 (its `expect.poll(() => column(id))` calls use vitest's default 1 s timeout). Worth a look as its own flake task if it shows up in CI.
- S3. `listenOnFreePort` leaves its `once("error", reject)` listener attached after success; harmless.

## Note from the executive

Main moved while this was in review (#242, T-0188, merged). The gate refuses a merge of main into the branch, so the three task commits were replayed onto main without conflict. The reviewed commit `1fff3f84f854bbeca6fddad3e1c37c246841bdc9` is now `22b02c37088ec1c3bad4430a12d9694f3cc8cf59`; `git diff 1fff3f8 22b02c3` shows only #242's own 13 files, none of which this task touches. Re-run on the replayed tree: `bulk-react`, `sizing` and `app-react` browser files, 3 files and 20 tests passed.
