---
id: T-0046
title: A script that waits for a page's state to change (R-0008 Task W1)
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-017]
risk: standard
---

## Objective
An agent in any harness that can run a background command can wait for a change to a page's state without asking again and again itself. The founder accepted R-0008's decisions on 2026-12-11 (P1: A, P2: A, P3: A) and added that this script must be ready as the fallback for harnesses that have no access to claude.ai.

## Scope
- Build R-0008 Task W1 as designed: read `docs/research/R-0008-push-delivery.md` §5.4 and §8 "Task W1" only. Add `scripts/agent-artifact state ID wait AFTER_SEQ` (keep to the argument style `state` already has): it asks `state/read` with `afterSeq` every 30 seconds, prints the changes in the form `state ID --after N` prints them and exits 0 when there are some, and exits with a distinct code, printing nothing that looks like a change, at a time limit of 110 minutes. An optional `--limit MINUTES` shortens the limit (the tests need it, and so does an agent with a short session).
- Nothing in the script may depend on Claude Code. Document in `workers/api/README.md`, next to the `state` command, how an agent in any harness uses it: start it in the background, and read its output when it ends.
- Fix one defect found in the T-0044 review while here: `state ID remove KEY --base N` on a page whose answer has `seq: 0` is reported as an unknown outcome. Find out from `workers/api/src` what the API answers in that case and make the script report it correctly.
- Tests: `scripts/agent-artifact.test.sh`, main path only (AGENTS.md): a change on the first ask; no change, then a change; the time limit; a refusal (4xx) ends the wait at once with exit 1. The tests must not sleep for real: make the pause something the test can replace, as the suite already replaces `curl`.
- Run the suite before you report. In a Claude Code cloud session run it as `PATH=/usr/bin:/bin bash scripts/agent-artifact.test.sh </dev/null` (the session wraps `rm`, which breaks the suite's sandbox). If you cannot run it, say so in the first line of your result.
- Out: the API, the MCP tool `wait_for_state` (Task W2), the viewer, `scripts/smoke`.
- AP-003: follow the patterns already in `scripts/agent-artifact` (one request function, refusal and unknown-outcome handling, the key on stdin). AP-017: this is tooling; light tests on its main path.
- The rule against timers (FDN-027) covers product code, not this tooling (R-0008 §5.4).

## Acceptance criteria
1. With a stubbed API, `state ID wait N` prints the changes and exits 0 as soon as an answer has changes after N, having asked once per interval until then.
2. With nothing changed it exits with its own exit code at the limit, and standard output is empty. With no key it fails with one clear line and sends nothing.
3. A refusal from the API ends the wait with exit 1 and the API's message. A network failure on one ask does not end the wait.
4. `shellcheck scripts/agent-artifact scripts/agent-artifact.test.sh` is clean and the whole suite passes.
5. The executive checks, after merge, criteria 1 and 2 of R-0008's Task W1 in a cloud session (a real change wakes a waiting agent); the worker does not.

## Budget / stopping condition
About 40 tool steps. If the wait cannot be tested without real sleeping, stop and report.
Review rounds: 1
