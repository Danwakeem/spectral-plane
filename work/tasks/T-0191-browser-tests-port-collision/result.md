# T-0191 result

## Remedy
Two shared helpers in `workers/view/browser-test/stack.mjs`:
- `onFreePort(start, {pickPort, tries = 3})`: calls `start(port)` with a free port; if it fails with a taken port (`ERR_ADDRESS_IN_USE`, `EADDRINUSE`, "Address already in use"), retries on a new port, up to three tries (as `startStack`). Used where the port must be known first (the viewer's origin goes into its own CSP).
- `listenOnFreePort(server, host)`: the `node:http` server binds port 0 itself and the test reads the port it got: no gap.
`startWorkers` (`workers/view/test/workers.mjs`) now disposes its Miniflare when `ready` fails, so a retry does not leave workerd running. No product code, no timers.

## Criterion 1: every `freePort` caller outside `startStack`
- Retry (`onFreePort` around `startWorkers`): comments, chat-preview, save-comment, profiles, sizing, images, state, fetched-image.
- No gap (`listenOnFreePort`): host/sandbox servers in comments, chat-preview, save-comment, profiles, sizing; `statePort` stand-in in isolation; host server in app-comment-write-react.
- `stack.mjs` itself (inspector port, and the pair in `startStack`) is unchanged: already retried by T-0138.
- `bulk-react.test.mjs` phone case: `await finished("2 pages made public.")` after clicking "Make public", before the re-tick.

## Criterion 2 (by hand)
Scratch script (deleted): held a port with a `net` listener, `pickPort` returned it first, then a free one, around the real `startWorkers`. Output: `pick 46393 (held by another listener)` / `starting on 46393` / `pick 46561` / `starting on 46561` / `started, viewer at http://127.0.0.1:46561`. So Miniflare's failure was recognised and the second try started.

## Criterion 3: browser suite (`npm run build:app`, then `npx vitest run --config vitest.browser.config.ts`)
- Run A (first, with a bug of mine in images.test.mjs, fixed after): not counted.
- Run 1: 35 files, 34 passed, 1 failed; 346 tests passed, 3 failed, 3 skipped. Failures: three cases of `visitors-react.test.mjs` (poll on `column(id)` timed out). That file uses `startStack` and none of the changed files, and it passed in run 2; I could not run it on main (other worktrees off limits), so "load flake" is likely, not proven.
- Run 2: 35 files passed; 349 tests passed, 3 skipped.
- No `ERR_ADDRESS_IN_USE` in any run, before or after the change (so no real collision observed here). `app-comment-write-react` passed in both runs.

## Criterion 4
`npx vitest run --project view`: 15 files passed, 1 failed (444 passed / 1 failed of 445). The failure is `sdk.test.mjs` ("vendored files"): `node_modules/@ui-sdk/web` is missing in this worktree (it exists in the main checkout), unrelated to this change.

## Criterion 5
No waits added on the passing path.

## Not done
No permanent test of the retry (as contracted). Archive/restore steps of the bulk phone case have the same "re-tick before notice" shape; left alone (out of scope).
