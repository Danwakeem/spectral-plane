---
task: T-0051
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: ca22af0851be9453154b26295baf23fdda40c21e
verdict: pass-with-notes
---

## Round 2 (head `ca22af0851be9453154b26295baf23fdda40c21e`)

CI failed on PR #88 in `workers/view/test/state.test.mjs`, in the test "refuses what is not valid, with the limits of agents". The error was `TypeError: fetch failed`, caused by `write EPIPE`. The executive changed one line of that test. Since round 1 (`3dc85bb`), these files changed:

- `verification.md` (round 1, committed unchanged);
- the contract's `status:` line (`in-review` to `done`);
- `git diff 19d52bd ca22af0`, which touches only `workers/view/test/state.test.mjs`: the case `["a huge body", "x".repeat(2_000_000), 413]` became `["a body many times over the limit", "x".repeat(64_000), 413]`, with a comment saying why.

**The diagnosis is right.** `cappedBody` in `workers/view/src/index.ts` (lines 93-110) reads chunks only while `length <= MAX_STATE_BODY` (4,096). It then calls `reader.cancel()` and answers `413` without reading the rest. With 2 MB, the viewer answered and closed the connection while the client was still sending, so the client's write could fail with `EPIPE`. That is a race in the T-0047 test, not a product fault. The refusal of an unread body is the intended behaviour.

**The test still proves what it was for.** 64,000 bytes is about 15 times the cap, so the request still takes the path where the viewer stops reading early and cancels. The test still checks the `413` and its `error.code`. Neither the old size nor the new one could prove that the viewer leaves the rest unread: that is a property of `cappedBody`, which I read and which this commit does not change.

**Can 64,000 bytes still race?** Much less likely. Here the loopback TCP buffers are `tcp_wmem` default 16,384 and `tcp_rmem` default 131,072, so a 64 KB body normally fits in the receive side and the client finishes writing before the refusal arrives. A small risk remains in theory: if the viewer closes with unread bytes, the connection can be reset. I did not reproduce the failure, with either size.

**Runs.** No product code changed. Nothing outside the T-0051 records and this one test changed.

- `npx vitest run --project view`, 5 times: each run gave `Test Files 10 passed (10)`, `Tests 395 passed (395)`.
- `npx vitest run --project view workers/view/test/state.test.mjs`, 15 times: `15 passed runs, 0 failed runs`.

Round 1's findings, below, still apply unchanged. The verdict stays **pass-with-notes**, with no blocking findings.

## Verdict

**pass-with-notes.** Every acceptance criterion holds when I check it independently. Every suite the task touched passes, and `shellcheck` and `work-check lint` are clean. No file outside the scope changed. Nothing blocks. The notes below are suggestions only.

Reviewed in `.worktrees/T-0051` at `3dc85bb`. That head is the worker's commit `9b4896d` with `origin/main` (T-0049, `e4e6831`) merged in. I read the diff with `git diff origin/main HEAD`.

## Blocking findings

None.

## Acceptance criteria

### 1. Smoke: a guest flag that reads off fails at "state: guest change"; a guest flag that reads on passes

- **What changed in `scripts/smoke`:** the `if [ "$off" = yes ] … "guest writes OFF, not checked"` branch is gone, and the guest steps now always run. `revise guest_set "state: guest change"` still retries an answer of exactly "switched off" up to 5 times. After that, `guest_judged … 200` dies with `status 404, want 200 (attempt 5)`.
- **The whole-state skip is unchanged:** `revise state_set "state: create"`, `state_off=$off`, and `smoke: state: OFF, not checked` all remain. The guest steps still sit inside the `else` of that skip.
- **The T-0049 wait block** (`if [ "$state_off" = no ]`) comes after the guest steps and is untouched. The guest steps always run now, so the wait step reads `seq` 6, not 4. `wait: change` uses its own key `wait` with `baseSeq` 0, so the higher number does not affect it.
- `npx vitest run --project smoke` gives `Test Files 1 passed (1)`, `Tests 41 passed (41)`. The worker reported 38; the other 3 tests come from main's T-0049 merge. The run covers these cases:
  - **Full run** (all flags on): passes, including `smoke: ok: state: guest change` and the `wait:` lines.
  - **Revise, images and state all off:** `state: OFF, not checked`, then `PASS`. The whole-state skip is unchanged.
  - **Waiting off:** `wait: OFF, not checked`, then `PASS`.
  - **Guest flag off for the id `guest` only:** the output matches `smoke: FAIL: state: guest change: status 404, want 200 (attempt 5)`, has no `PASS`, and exits 1.
- **Could the new failure fire wrongly in production?** I could not confirm the flag's production state myself: `scripts/agent-flags list` answered `agent-flags: no key file`. I took the brief's statement that `spectral-state` is on for `guest` as given. With that flag on:
  - **PostHog down for the whole run:** flags fail closed, so the first state change reads off. The whole-state skip then passes and the guest steps never run. A full outage does not roll a deploy back.
  - **PostHog failing between the agent state steps and the guest change:** this is the only new way to fail. It takes 5 refusals in a row, about 12 s at the default 3 s pause. The flag is cached for 30 s per isolate, and PostHog answered for `e2e` a few seconds earlier, so this is unlikely.
  - **Not a new kind of risk:** the later guest steps and the later revise steps could already fail this way before this change. The README already documents that for revise, with a remedy (re-run the deploy).
  - **The contract asks for exactly this behaviour,** and a real "guest writes off" in production is a real regression. Not blocking. See suggestion 1.

### 2. A failing `sleep` ends `state ID wait` with one line and a non-zero exit

- **The new test:** the `sleep` stub fails when `sleep-fails` exists. The run makes 1 ask, prints exactly `agent-artifact: cannot wait: sleep failed`, writes nothing to stdout, and exits 1. All the existing wait tests are unchanged and pass.
- **A healthy wait does not end early.** I ran the real script with a stub `curl` that returns an empty state. I sent each signal to the script while it waited in `sleep`:

  | Signal | Result |
  | --- | --- |
  | INT | exit 130, stderr empty |
  | TERM | exit 143, stderr empty |
  | HUP | exit 129, stderr empty |
  | WINCH, CHLD, CONT | still waiting 0.5 s later; then TERM gave exit 143 |
  | TERM sent only to the `sleep` child | exit 1, `agent-artifact: cannot wait: sleep failed` (the intended path) |

  - **Why the handled signals never reach `die`:** the traps for HUP, INT and TERM call `exit`, so the script ends before `|| die` is evaluated.
  - **SIGPIPE sent to the script** ends it with exit 141. That is the default action, and it was the same before this change: `trap '' PIPE` is set only around the final `printf`. This was not changed here, and nothing realistic sends it.
- The existing interrupt tests in `agent-artifact.test.sh` (take-down, image, update and read, under TERM, INT and HUP) all pass.

### 3. `--help` works with `SPECTRAL_AGENT_PROXY=yes`, and a bad value still sends nothing

- `SPECTRAL_AGENT_PROXY=yes bash scripts/agent-artifact --help` printed the usage and exited 0. `agent-publish --help` did the same.
- **`agent-artifact`:** `setup_curl_env` moved from before the argument `case` to just after it. The only code in between is argument parsing (`usage`, `usage_error`, regex checks and `jq -s` on the value). `CURL_ENV` and `curl` are used only in `request…` functions, which are called after line 229. So no request can go out before the proxy value is validated.
- **Checked by hand:** I put a stub `curl` on `PATH` that records each call, then ran with `SPECTRAL_AGENT_PROXY=yes`:
  - `state ID wait 4` and `show ID` each printed `agent-artifact: SPECTRAL_AGENT_PROXY must be exactly 'session' (or unset)`, exited 1, and made 0 calls.
  - The suite's own proxy cases, `sent_nothing "proxy SPECTRAL_AGENT_PROXY=yes"` and `"…=Session"`, still pass. The T-0048 guarantee holds.
- **`agent-publish`:** `--help` is handled at line 47, before `setup_curl_env` at line 61. No code changed there; a test was added.

### 4. The `5.0` case

It is split out of the bad-answer loop. `says` compares the whole output: the plain-integer line followed by the two unknown-outcome lines. It also checks exit 3 and empty stdout. It passes.

### 5. The deploy-guard cases

- **`header-constants.ts` naming `Access-Control-Allow-Origin` passes.** This tests the exemption at `scripts/deploy-guard:627`. Without that exemption the file would be rejected.
- **`workers/view/src/state.ts` naming it is rejected** with the exact message `names an SDK-only header or value`, from line 629.
- `EXPECTED_CHECKS` went from 535 to 537, and the suite reports `537 passed, 0 failed`.

### 6. Documents

- **`workers/view/README.md`:** unchanged, which is right. Line 48 already says: "**`/s/` never redirects:** a browser stops checking the path of a CSP source after a redirect, so a redirect would let a page reach any path on the origin."
- **R-0008 line 112:** now says on by default (`automations` defaults to true). This matches T-0045 `verification.md` suggestion 1 (`config.ts` 59-61, `automation.ts` 391), and the source tag credits that reviewer. The change is supported by the evidence.
- **R-0007, two places:** "a request with an `Origin` or a `Sec-Fetch-Site` header is treated as having no key, on `/v1` and on MCP", and "the rule doesn't look at the body's content type". Both match `workers/api/src/context.ts:16` (`principalOf`, used by `http.ts` and `mcp.ts` through `context()`) and T-0043 `result.md` line 7. Two small wording points are listed as suggestions 2 and 3.

## Scope

`git diff --name-only origin/main...HEAD` lists only these files:

- `docs/research/R-0007…`, `R-0008…`
- `scripts/agent-artifact` and the three suites, `scripts/smoke`
- the T-0051 records
- `workers/api/README.md`, `workers/api/smoke-test/smoke.test.mjs`

Nothing changed under `packages/`, `workers/api/src/`, `workers/view/src/` or `.github/`, and no governance file changed (the grep found no match). The README paragraph matches the new smoke behaviour.

## Suggestions (not blocking)

1. **README remedy for the guest step.** `workers/api/README.md` says the smoke fails if `spectral-state` is not on for everyone, but gives no remedy for a short PostHog outage. The update steps have one ("if only a later step failed after 5 attempts and the flag is still on, re-run the deploy"). Adding the same sentence for `state: guest change` would let whoever reads a rollback log tell a flag that is really off from a PostHog blip.
2. **R-0007 line 126: "(`401 unauthorized`)" is true for `/v1` only.** Over MCP, a missing key is a `200` with `isError: true` and code `unauthorized` (T-0043 `result.md` line 7). "answers as for a missing key" alone is accurate.
3. **R-0007 line 126: "`Sec-Fetch-Site` on every request it makes"** goes further than the named evidence. T-0043 says only that browsers add these headers themselves. Browsers send `Sec-Fetch-*` only to secure (HTTPS) origins. That is true of the API, so the conclusion stands; "on every request to the API" would be exact.

## Commands run

All commands were run in `.worktrees/T-0051` at `3dc85bb`.

```text
$ PATH=/usr/bin:/bin bash scripts/agent-artifact.test.sh </dev/null | tail -1
agent-artifact.test: 1025 passed, 0 failed
$ PATH=/usr/bin:/bin bash scripts/agent-publish.test.sh </dev/null | tail -1
agent-publish.test: 488 passed, 0 failed
$ bash scripts/deploy-guard.test.sh </dev/null | tail -2
deploy-guard.test: running 535 cases, 4 at a time (4 CPUs)
deploy-guard.test: 537 passed, 0 failed
$ npx vitest run --project smoke
 Test Files  1 passed (1)
      Tests  41 passed (41)
$ shellcheck scripts/smoke scripts/agent-artifact scripts/agent-publish scripts/agent-artifact.test.sh scripts/agent-publish.test.sh scripts/deploy-guard.test.sh
(no output), exit 0
$ scripts/work-check lint
work-check: 47 task(s) ok
$ SPECTRAL_AGENT_PROXY=yes bash scripts/agent-artifact --help | head -3   -> Usage: … exit 0
$ SPECTRAL_AGENT_PROXY=yes bash scripts/agent-publish --help | head -3    -> Usage: agent-publish --title TITLE FILE … exit 0
# stub curl counting calls; HOME with a dummy key file
$ SPECTRAL_AGENT_PROXY=yes agent-artifact state ID wait 4  -> "SPECTRAL_AGENT_PROXY must be exactly 'session' (or unset)", exit=1 calls=0
$ SPECTRAL_AGENT_PROXY=yes agent-artifact show ID          -> same line, exit=1 calls=0
# stub curl answering an empty state; a signal sent while the wait sleeps
INT exit=130 stderr=[]   TERM exit=143 stderr=[]   HUP exit=129 stderr=[]
only the sleep child killed: exit=1 stderr=[agent-artifact: cannot wait: sleep failed]
WINCH, CHLD, CONT: still waiting; then TERM exit=143 stderr=[]
$ git diff --name-only origin/main HEAD | grep -E '^(packages/|workers/api/src/|workers/view/src/|\.github/|AGENTS\.md|opencode\.jsonc|\.opencode/)'
(no match)
$ bash scripts/agent-flags list
agent-flags: no key file (see --help)   # the production flag state was not checked by me
```

I did not run the deploy-guard suite under the reduced `PATH`. The worker reports `536 passed, 1 failed` there, and the one failure is the known ruby case.
