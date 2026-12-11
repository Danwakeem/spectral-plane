---
task: T-0046
author: worker
---

All of this was run in the worktree, in a Claude Code cloud session, against the stubbed `curl` of the suite. Nothing was run against the real API (criterion 5 is the executive's).

## Summary

`scripts/agent-artifact state ID wait N [--limit MINUTES]` (R-0008 Task W1, §5.4), plus the `remove ... --base N` seq-0 fix.

- **Wait:** asks `state/read` with `afterSeq: N` every 30 seconds (one request function, the key on stdin, as the other commands). With changes in an answer it prints exactly what `state ID --after N` prints and exits 0. At the limit (110 minutes; `--limit` 1 to 110 shortens it) it exits 4, with nothing on standard output and one line on standard error. A 4xx or an answer in the wrong form ends it with exit 1 and the API's message (the existing `refusal` and `check_answer`). A failed ask (curl failure, 5xx, redirect) does not end it; one note on standard error per run of failures. No key: `load_key`'s one line, nothing sent. Nothing depends on Claude Code. The pause is `sleep` and the clock is `date`, both looked up on PATH, so the test replaces them as it replaces `curl`; the limit is measured by `date`, so slow asks cannot stretch it.
- **Shared code:** the state answer's check moved from `show_state` into `check_state_answer`, used by both.
- **The defect:** `workers/api/src/store.ts` `changeSlot`: removing a slot that is not there answers `unchanged` with the page's newest change number, which is 0 on a page that has had no change (200 `{..., "seq": 0}`). `change_state` required seq >= 1 for both operations. Now `remove` accepts 0; `set` still requires >= 1 (a set always gets a number of 1 or more).
- **Docs:** `workers/api/README.md` (command list, a `state ID wait` bullet that says how an agent in any harness uses it, exit code 4) and the script's usage text.

## Acceptance criteria

1. Test "wait: no change, then a change": five asks (two empty, a 502, a curl failure, then a change), four pauses of 30 seconds, output equal to `state --after`'s; "wait: change on the first ask": one ask, no pause, body `{"afterSeq":4}`, key on stdin only.
2. "wait: time limit" (`--limit 2`): exit 4, empty standard output, 5 asks (at 0, 30, 60, 90, 120 s of the fake clock). "wait: no key": exit 1, `agent-artifact:` one line, no request, empty output. Also `--limit 0` and `--limit 111` are usage errors.
3. "wait: refusal": HTTP 404 gives exit 1 with `agent-artifact: state refused (HTTP 404): not_found: no such page`, one ask, no pause. A 502 and a curl exit 6 inside the longer test do not end the wait.
4. `shellcheck scripts/agent-artifact scripts/agent-artifact.test.sh` printed nothing. `PATH=/usr/bin:/bin bash scripts/agent-artifact.test.sh </dev/null` printed `agent-artifact.test: 1007 passed, 0 failed` (986 before; the suite's key-leak check applies to the new tests too).
5. Not done by the worker, as the contract says.

The remove fix is covered by "state remove: seq 0" (exit 0, `state: wish.1 removed, seq 0`) and "state set: seq 0 is not a receipt" (exit 3).

## Not done / suggestions

- Not run against the real API or in a real harness; R-0008 W1 criterion 4 (how long a cloud session lives with only this script running) is for the executive's check.
- The script prints a final "no change" line on standard error only; a harness that shows only exit codes shows 4. The README says so.
- Suggestion: the viewer-side or MCP `wait_for_state` (W2) can reuse the same answer rules; nothing here blocks it.
