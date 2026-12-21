---
task: T-0224
reviewer: independent-review
model: claude-opus-5-5
reviewed_head: 0f9dfa3de9d18fb648e51e75088d24822f24859c
verdict: pass-with-notes
---
# T-0224 verification

Reviewed `git diff origin/main...HEAD` (`workers/view/browser-test/stack.mjs`, `log-guard.test.mjs`, new `stack-stranger.test.mjs`) at the head above. No product file is touched.

## What I checked

### 1. The readiness signal
- **What Wrangler 4.170.0 prints.** A scratch script (`/tmp/spectral-plane/T-0224-review/capture.mjs`) spawned each dev server the way `stack.mjs` does (`--ip 127.0.0.1 --port P --inspector-port Q`) and logged each raw stdout and stderr chunk.
  - Viewer (`npm run dev:view -- …`): stdout gets `"[wrangler:info] Ready on http://127.0.0.1:34695\n"` as one chunk, 2.8 s after start.
  - API (`npx wrangler dev --config workers/api/wrangler.jsonc …`): stdout gets `"[wrangler:info] Ready on http://127.0.0.1:40443\n"` as one chunk, 3.2 s after start.
  - The line has no ANSI codes and names exactly the `--ip` and `--port` given, so the literal `Ready on http://127.0.0.1:${port}` in `stack.mjs:138` matches. I used the real API config only to see what is printed. Nothing called Browser Run.
- **Port already in use.** I put a node stranger on port P that answers 200 to `/healthz` and 404 to everything else, then started the viewer on P. Wrangler printed no `Ready on`. At 1.25 s it wrote `✘ [ERROR] Address already in use (127.0.0.1:P)…` to stderr and exited with code 1. This matches the worker's experiment.
- **Lines split across chunks.** Each stream keeps its own `tail`, the last 300 characters of what it sent, and searches that (`stack.mjs:134-138`). A line split between two chunks is still found. The line is ASCII, so a Buffer chunk cut inside a multibyte character elsewhere cannot hide it. stdout and stderr are kept apart, and the line comes on stdout.
- **Hangs and speed in the normal case.** The gate (`bound.has(script) && …`, `stack.mjs:155`) only delays the first fetch until the child's own Ready line has arrived, which is about when the server can answer anyway. The extra wait is at most one 200 ms poll. If a future Wrangler changes the wording, every stack fails after the existing 55 s deadline with `not ready: …` and the logs. It fails loudly; it does not hang forever.
- **Failing fast, and the retry limit.** `taken` is still checked at the top of every poll, and both triggers are unchanged: the address-in-use regex and the child's exit. So the losing stack throws `PortTaken` about 1 s after its dev server starts, as before. `startStack` is unchanged and still allows three tries.

### 2. The new test fails without the fix and passes with it
- I wrote `git show origin/main:workers/view/browser-test/stack.mjs` into the worktree and ran `npx vitest run --config vitest.browser.config.ts stack-stranger`. It **failed**: `AssertionError: expected 2 to be greater than 2` at `stack-stranger.test.mjs:35`, after 1.2 s. The old code returned the stranger's addresses before Wrangler had reported anything.
- I restored the file with `git checkout -- workers/view/browser-test/stack.mjs`; `git status` was clean afterwards.
- With the fix the test **passed**: 1 file, 1 test, 8.85 s for the file alone, under the 15 s budget.
- **Does it prove the stack is not the stranger's?** Yes:
  - The test requires a third port pick, which only happens after a retry.
  - Both returned addresses must differ from the stranger ports.
  - The stack must publish and serve a page with 200. The stranger answers 404 to everything but `/healthz` and cannot publish.

### 3. Type check and browser tests side by side
- `npm run check`: exit 0.
- `npx vitest run --config vitest.browser.config.ts log-guard stack-stranger artifact app-react state sizing comments profiles`, as one command, twice:

  | Run | Files | Tests | Duration |
  | --- | --- | --- | --- |
  | 1 | 9 passed | 79 passed, 3 skipped (82) | 172.7 s |
  | 2 | 9 passed | 79 passed, 3 skipped (82) | 104.4 s |

  Other workers' test runs were active on the machine, which probably explains the gap between the two durations.
- `vitest list --filesOnly` with the same filters shows the 9 files: `app-comments-react`, `app-react`, `comments`, `log-guard`, `page-state-react`, `profiles`, `sizing`, `stack-stranger`, `state`. The `artifact` filter matches no file, because no browser test with that name exists (see S-1).

### 4. Other callers
- `ready` is internal to `stack.mjs`. The `ready()` in `comments.test.mjs` is a different, local function.
- `startStack` is imported by about 38 browser-test files and by no file in `scripts/` or `workers/api/smoke-test/`. The smoke tests use their own `startWorkers`.
- Callers that pass `entries` (`log-guard`, `allow`, `access-account-react`, `screenshots`) only replace the Worker's entry script. Wrangler prints the same Ready line for them, and `log-guard` passed in both runs above.
- No other caller passes `pickPort`, and the `onFreePort` users are untouched.
- So the only change for callers is the extra wait for the Ready line.

### 5. The log-guard failure message
- `stack.logs` includes Wrangler's own request lines, and those name the path `/a/<secret>`. If the `x-tried` assertion fails, CI output would show the test's link id.
- That id comes from `newLinkId()` for a throwaway local stack. It reaches no production data, and the stack is deleted when the test ends. It does not matter.
- The message is built even when the test passes, which costs nothing.

## Blocking findings
None.

## Suggestions
- **S-1.** The contract's criterion 3 and `result.md` name a browser test `artifact`. No such file exists, so that vitest filter silently matches nothing. The result's "6 files" are `log-guard`, `stack-stranger`, `app-react`, `state`, `page-state-react` and `sizing`. Future contracts should name existing files.
- **S-2.** In `stack-stranger.test.mjs`, the first attempt fails on the API stranger, so the viewer's gate (`ready(…, "dev:view")`) is never tested on its own against a stranger. It uses the same code path, so a second test is not needed. The comment could say that only the API port is exercised.
- **S-3.** The whole fix depends on the exact text Wrangler prints. A one-line comment at `stack.mjs:138` could say that a Wrangler upgrade that changes "Ready on" shows up as every stack failing with `not ready` after 55 s.
- **S-4.** The address-in-use regex (`stack.mjs:139`) still tests a single chunk, not the `tail`. The child's exit with code 1 covers it, as it did before; this is a possible tidy-up, not a defect.
- **S-5.** The cause of the CI failure on #280 is still unproven, as the result says. The new log message is what would show it if it happens again.

## Note from the executive

After this review the branch was replayed onto `origin/main` (T-0226, #281, which changes only two React files); no conflict and no file of this task changed. `reviewed_head` now names the replayed commit (0f9dfa3de9d18fb648e51e75088d24822f24859c; it was 9895447). S-1 is the executive's slip in the contract: no browser test is named `artifact`.
