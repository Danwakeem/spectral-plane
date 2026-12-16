---
task: T-0138
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 494af4003da010822900cca086a19332089d93ca
verdict: pass-with-notes
---

# T-0138 verification

There was one round, on risk `standard`. The final head is 494af40, one commit on main ef4a562 (branch `t-0138-main`).

- The full review was on 4f333da, the same work on main f2885f6.
- The diffs match: `git diff ef4a562 494af40` and `git diff f2885f6 4f333da` are byte for byte the same. Since then, main has gained only T-0137, which touches `packages/core`, its tests and docs, and nothing in `workers/view/browser-test/`.
- On 494af40 I re-ran the named browser tests and the lint (below).

I changed no tracked file. The only change left in the worktree is this file. Probes and the mutation were done in scratch files or undone with `git checkout --`.

## Checks

On 4f333da:

- `npx vitest run --config vitest.browser.config.ts stack-port-taken pins-react folders-react`: 3 files, 22 tests pass.
- `npm run test:browser`: 35 files pass; 397 tests pass, 3 skipped (400).
- `scripts/work-check lint`: 133 tasks ok.

On 494af40:

- `npx vitest run --config vitest.browser.config.ts stack-port-taken pins-react`: 2 files, 10 tests pass.
- `scripts/work-check lint`: 134 tasks ok.

## Probes

- **No leaked processes or directories.**
  - `pgrep -fa 'workerd|wrangler'` was empty before and after running `stack-port-taken` alone (about 16 s). It was also empty after the broken-entry probe, the mutation and the full suite. On 494af40, every `workerd`/`wrangler` process still running belonged to other worktrees (T-0139, T-0140, T-0141); none belonged to T-0138.
  - No new `/tmp/view-browser.*` directory was left behind.
  - In the code, a failed try goes through the `catch` in `startStackOnce`. That calls `stop()`, which kills each process group with SIGKILL and removes the directory, before `startStack` starts the next try.
- **A real failure still fails quickly, with its cause shown.**
  - Probe: an API entry with a syntax error (scratch test, deleted). Wrangler exits on the build error, so all three tries run. Together they took 5.5 s.
  - The final error carries Wrangler's `Build failed … Expected "}" but found "new"` with the file and line.
  - A build failure that leaves Wrangler running throws a plain `Error`. It is not retried and waits once (up to 55 s), as before.
- **Mutation.** With `const tries = 1`, `stack-port-taken` fails with Wrangler's `Address already in use (127.0.0.1:…)`. The file was restored.

## Acceptance criteria

1. **Met.** With the first try's API port held by another socket, `startStack` returns a stack on new ports. That stack publishes a page and answers `/healthz` (`stack-port-taken.test.mjs`).
2. **Met.** `npm run test:browser` passes in full, and `scripts/work-check lint` passes (counts above).

Scope:

- No test's assertions changed: the only test file in the diff is the new one.
- `startStack`'s options and what it returns are unchanged, and `pickPort` defaults to `freePort`.
- No product code changed.
- `result.md` covers the other test projects.

## Notes (not blocking)

- `PortTaken` is also thrown when a dev server exits for another reason, such as a build error. A name like `NotStarted` would fit better. The message already says "or it exited".
- `expect(KEY).toBeTruthy()` in the new test checks nothing about this change.
- The inspector port still comes from `freePort()`, not from `pickPort`. If it is taken, the output or exit check should still lead to a retry.
- As `result.md` says, browser files that use `freePort()` with `startWorkers` or an `http` stand-in have the same gap, with no retry. Not in scope here.
