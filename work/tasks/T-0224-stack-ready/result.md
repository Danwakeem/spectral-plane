# T-0224 result

## Experiment (criterion 1)
Two `npm run dev:view` on the same `--port` (scratch script, deleted). A printed "Ready on http://127.0.0.1:PORT" at 1.8 s and answered on the port. The second, started later, printed "Address already in use (127.0.0.1:PORT)" about 1 s after its start and exited with code 1; it never printed "Ready on". The first kept answering. So the second fails, both do not bind, and a stranger's server answers fine on the port while the loser is still starting up.

So the race is possible: `ready()` polls from the first moment, a stranger on the port answers `/healthz` ok and 404 for `/a/…` at once, and Wrangler's own error comes about 1 s later (more on a loaded CI runner). `taken` is only checked at the top of each poll, so `ready()` can return before it is set. For the API that is partly covered because the view's `ready` still checks `taken`, but the view's own first answer can be the stranger's and nothing checks after it. I did not reproduce the CI failure itself, only the race.

## Change
`workers/view/browser-test/stack.mjs`: each dev server's output is scanned for its own `Ready on http://127.0.0.1:<its port>` line (matched across chunk edges); `ready(url, ok, script)` only accepts an answer once that script's line was seen. When the port was someone else's, that line never comes, Wrangler reports the address in use, `taken` is set, and the existing `PortTaken` retry (three tries) applies. No fixed wait.
`log-guard.test.mjs`: the `x-tried` assertion carries the stack's logs in its message.

## New test
`workers/view/browser-test/stack-stranger.test.mjs`: two stand-in servers (ok for `/healthz`, 404 otherwise) are the first API and viewer ports; `startStack` must retry on other ports, and its own stack must publish and serve a page.
- Without the fix (old stack.mjs): fails, "expected 2 to be greater than 2" (the stranger's address was returned after under 1 s).
- With the fix: passes, 9.1 s for the file alone (test about 7 s).

## Commands
- `npx vitest run --config vitest.browser.config.ts log-guard stack-stranger artifact app-react state sizing`: 6 files, 23 tests passed, 26.5 s together (stacks side by side).
- `npm run check`: passes.
- Not run: `npm run test:browser` (forbidden here), `sdk.test.mjs` (environment).
- Not verified: that this was the cause of the CI failure on #280; the log message will show it if it recurs.
