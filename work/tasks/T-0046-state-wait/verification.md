---
task: T-0046
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: c986cad47a0e70f26499229c659fe262ee66ab78
verdict: pass-with-notes
---

## Criteria

I reviewed head `c986cad47a0e70f26499229c659fe262ee66ab78` (`git rev-parse HEAD`). `git status --short` was empty before I wrote this file. `git diff origin/main...HEAD --stat`: 5 files, +259/−23 (`scripts/agent-artifact`, `scripts/agent-artifact.test.sh`, `workers/api/README.md`, the contract and `result.md`). I read the contract before `result.md`. Nothing was run against the production API.

Commands run in the worktree:

```
PATH=/usr/bin:/bin bash scripts/agent-artifact.test.sh </dev/null 2>&1 | tail -3
  -> agent-artifact.test: 1007 passed, 0 failed   (29 s)
shellcheck scripts/agent-artifact scripts/agent-artifact.test.sh
  -> no output, exit 0
```

I also ran the script by hand against my own stubs in `/tmp/spectral-plane/T-0046/review.wJZLtG/`: a fake `curl` that logs its argv, its stdin and the request file and plays answers from files, a fake `sleep` that adds its argument to a clock file, and a fake `date` that reads that clock. `HOME` pointed at a scratch home with a fake 64-hex key, mode 0600. Results are quoted below as "stub".

1. **Prints the changes and exits 0 once an answer has changes, asking once per interval: met.** Suite tests "wait: change on the first ask" (1 ask, no pause, body `{"afterSeq":4}`) and "wait: no change, then a change" (5 asks, four pauses of 30). Stub: empty, 503, curl exit 7, empty, then a change gave exit 0 after 5 asks, sleeps `30 30 30 30`, the fake clock at +120 s, one "an ask failed" note on stderr. The output of `state ID wait 4` and `state ID --after 4` on the same answer was byte-identical (`cmp`). The request goes to `…/state/read` with `{"afterSeq": 4}`.
2. **Its own exit code at the limit with empty stdout; no key fails with one line and sends nothing: met.** Stub: `--limit 3` with no change gave exit 4, 7 asks (0 to 180 s), 0 bytes on stdout, stderr `agent-artifact: no change after 4 in 3 minutes`. With no `--limit`, exit 4 after 221 asks at +6,600 s (110 minutes); the same when every ask failed (curl exit 28), with one note for the whole run. No key file: exit 1, stderr `agent-artifact: no key file (see --help)`, 0 asks, empty stdout. `--limit` is validated: missing value, `0`, `111`, `05`, `1.5`, a misspelt `--limt`, an extra argument, and a missing or bad N (`x`, `-1`) are all exit 2 with no request.
3. **A refusal ends the wait with exit 1 and the API's message; a failed ask does not: met.** Stub: a 403 gave exit 1, `agent-artifact: state refused (HTTP 403): forbidden: key refused`, 1 ask, no pause. A 200 in the wrong form also ends it with exit 1 (`check_state_answer`, the same check as `state`). A 5xx, a curl failure (exit 7, 28) and a 301 do not end it; the next ask follows 30 seconds later.
4. **Shellcheck clean and the whole suite passes: met** (see above).
5. Not checked here: the executive's, after merge.

**Key handling.** The key is passed to curl only on stdin, as a `--config -` header (the existing `request` function). In every stub run I grepped the curl argv log, the request bodies, the script's stdout and stderr for the key: no match. It appears once per ask on curl's stdin only. The suite's own key-leak check (`run`) also covers the new tests.

**Real `sleep` and `date` when not stubbed.** With only `curl` stubbed (`/usr/bin/sleep`, `/usr/bin/date`), `wait 4 --limit 1` with no change took 60 s of wall time, made 3 asks and exited 4 with empty stdout. A `TERM` during the pause ended the run at once with exit 143 and left no temporary files (the pause runs in the background and the script `wait`s on it, so the signal trap runs immediately).

**The loop cannot spin under normal conditions.** Every pass ends in `sleep min(30, time left)`, and the limit is measured with `date`, so slow asks cannot stretch it beyond one more ask (curl's `--max-time 60`). See Suggestions for the one way it can spin.

**The seq-0 fix for `remove`.** `workers/api/src/store.ts` `changeSlot`: with `value === null` and no slot held, it returns `{kind: "unchanged", seq: MAX(seq) of state_changes ?? 0}`, and `packages/core/src/capabilities.ts` `setState` maps `unchanged` to `200 {artifactId, key, seq}`. So on a page with no change at all the API answers `seq: 0`. The script now accepts `seq >= 0` only for `remove` (`least=0`); `set` keeps `least=1`, which matches the API (`done` comes from an insert numbered `MAX+1 >= 1`, and a set's `unchanged` returns the held slot's seq, which is at least 1). Suite tests "state remove: seq 0" (exit 0) and "state set: seq 0 is not a receipt" (exit 3) cover both. The jq check of the answer's form (exact fields, plain integer) is unchanged.

**Docs.** `workers/api/README.md` adds the command line, a `state ID wait` bullet that says how an agent in any harness uses it (start in the background, read the output and exit code when it ends, restart with the last `seq`) and exit code 4. It matches the code. The script has no dependency on Claude Code.

## Adversarial checks

not applicable

## Alignment

- **AP-003:** the wait uses the existing `request`, `load_key`, `check_answer`/`refusal` and `die` paths; the answer check moved into `check_state_answer`, shared with `state`. No new pattern.
- **AP-017:** tooling, with light tests on the main path; the pause and clock are replaceable on PATH, so the tests do not sleep for real.
- **Scope:** no change to the API, the viewer, MCP or `scripts/smoke`.
- **FDN-027:** the 30-second pause is in repository tooling, which R-0008 §5.4 places outside the timer rule.

## Blocking issues

None. Every criterion 1 to 4 holds when the command is used as an agent would use it, existing `state`, `set` and `remove` behaviour is unchanged apart from the intended fix, and the publish key never reaches argv, a file or the output.

## Suggestions

- **A `sleep` that fails at once makes the loop spin.** The exit status of `wait "$!"` is not checked. With a stub `sleep` that exits 1, the script made 138 asks in 3 seconds. A missing `sleep` (exit 127) would do the same. Coreutils `sleep` does not fail like this, so it does not block. A cheap guard: if `wait` returns non-zero and below 128, die with "cannot pause".
- **A `TERM` leaves the background `sleep` running** until its 30 seconds end. It is harmless (it holds nothing), but `kill "$!"` in the signal path would tidy it.
- **Usage text order:** "Exit codes: 0 done, 1 refused, 2 usage error, 4 … , 3 …" lists 4 before 3. The README lists them correctly.
- **"in 1 minutes"** on stderr with `--limit 1`.
- **The limit can be passed by up to one ask** (curl's 60-second timeout) plus the check; at 110 minutes this stays under the cloud tool's two hours, as R-0008 intends.
