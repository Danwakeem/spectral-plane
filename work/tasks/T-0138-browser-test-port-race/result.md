# T-0138 result

## What changed (criterion 1)

`workers/view/browser-test/stack.mjs`: `startStack` is now a loop of up to three tries over the old body (`startStackOnce`). A try that fails because a dev server could not bind throws `PortTaken`; the pair (API and viewer, with the other's address in its config) is stopped, its directory removed, and the next try picks new ports for both. After three tries the error carries the logs, as before. `startStack` takes a `pickPort` option (default `freePort`) so a test can hand the first try a taken port.

How a taken port is detected, from the process itself and not a fixed wait: each dev server's output is watched for `Address already in use` / `EADDRINUSE`, and its `exit` event before the stack is stopped also counts. `ready()` checks that flag on every poll (every 200 ms), so the retry starts as soon as Wrangler says so instead of after the 55 s wait. A real build failure that makes Wrangler exit is retried too, up to three times, then fails with the logs.

## Test

`workers/view/browser-test/stack-port-taken.test.mjs`, one test: a socket holds a port, the first try's API port is that one, and `startStack` returns a stack that publishes a page and answers `/healthz` on other ports. With the retry turned off (one try) it fails with Wrangler's `Address already in use`.

## Checks (criterion 2)

- `npm run test:browser`: 35 files, 397 tests pass, 3 skipped (as before; 34 files and 396 before this task plus the new one).
- `scripts/work-check lint`: ok.

## Other test projects

- `workers` (workerd, no sockets) and `smoke` (its stand-in listens on port 0, so the OS picks the port): no gap.
- `view` project tests (`workers/view/test/`): no `freePort`; they take no port from outside.
- Browser files that do not use `startStack` (`comments`, `favicon-policy`, `images`, `state`, `sizing` and others): they call `freePort()` and hand the port to `startWorkers` (`workers/view/test/workers.mjs`, Miniflare in process) or to an `http` stand-in. The same window exists; a taken port there throws `EADDRINUSE` at once, with no retry. Not fixed here; no failure seen yet.
