---
task: T-0045
author: architect
---

## Summary

`docs/research/R-0008-push-delivery.md` answers which harnesses an MCP server can wake, and proposes how an agent learns of a state change without checking by the hour. It informs founder decisions P1 to P3 and decides nothing.

- No harness we use starts a turn because a server sends it a standard MCP notification. Tried here with Claude Code 2.1.345: five notifications to an idle agent caused one `tools/list` and no turn.
- Claude Code does start a turn when an MCP *task* finishes. Tried here over stdio: the agent ended its turn, the toy server reported the task done 20 seconds later, and a new turn began with nobody typing. Claude Code does the asking (`tasks/get`), so the server holds nothing open.
- In a cloud session, a server from `.mcp.json` gets no tasks (documented, and seen here). The documented way is a claude.ai connector; not tested.
- PROP-004's claim about OpenCode is true in OpenCode's source (MCP Events, push mode, feeding automations; experimental, off by default) and unproven as behaviour: OpenCode wasn't run.
- Recommendation: don't build push. Build a wait: first a script, then one MCP tool, `wait_for_state`, answered as a task. No new Cloudflare resource, no new charge, at most 30 seconds' delay. Nothing can be built before R-0007's task S1.

## Acceptance criteria

1. **A table of harnesses against features, each cell marked, and one clear answer per harness** → R-0008 §2.1, with the marks explained above it ([E] experiment, [V] documentation, [S] source, [M] the MCP project's table, [D] tool description, [A], [U]); the last row is the answer. Detail in §2.2 to §2.4; evidence in §3 and `experiments/T-0045/results.txt`.
2. **A recommendation with options and a reply to type; nothing undecided presented as decided** → §1, decisions P1 to P3, each with choices, a recommendation and a reply such as `P1: A`. The front matter and §1 say that nothing is decided.
3. **If push is possible: capabilities, who may subscribe, what crosses the wire, the three boundaries. If not: what would have to change, and what we do meanwhile** → both halves apply. Push by a server's own message isn't possible with our harnesses: §4 and §5.5 say what would have to change (a held stream for OpenCode's Events; Events support in Claude Code). The substitute is specified in §5: the tool and its use of the existing `readState` capability (§5.1), who may wait and what is returned, never a link (§5.2), the three boundaries (§5.3), and the script for the meantime (§5.4).
4. **Cost with arithmetic from cited public pricing, with dates** → §6, with the prices and their sources (§8, read 2026-12-11). One figure is missing and said to be: PostHog's free allowance for flag requests.
5. **A build plan of small tasks with observable criteria, or "do not build yet" with the condition** → §7: nothing before S1; then W1 (script), W2 (tool), W3 (connector, needs P2), each with criteria, and the conditions that would change the plan.

## How to verify

```sh
# The report and its sources
sed -n 1,60p docs/research/R-0008-push-delivery.md

# The experiment's record
cat experiments/T-0045/results.txt

# Repeat the experiment (needs the `claude` program signed in; three short model turns; nothing leaves the machine
# except Claude Code's own requests to its model). Logs go under "$TMPDIR/spectral-plane/T-0045/run/".
bash experiments/T-0045/run.sh notify       # five notifications after the turn: expect no second turn
bash experiments/T-0045/run.sh task         # a task that finishes after 20 s: expect a second turn with TOY-ANSWER-7421
bash experiments/T-0045/run.sh task-cloud   # in a cloud session: expect TOY-NO-TASKS (tasks are not offered)

# Recompute §6
echo $((86400 / 30)) $((2 * 2880)) $((5760 * 5)) $((5760 * 105)) $((5760 + 1261)) $((200 * 2880 * 30))

# The record lints
scripts/work-check lint
```

Sources a reviewer can re-read are listed in R-0008 §8 with the commits used: the MCP specification repository at `f440e1e`, OpenCode at `12e2d54`, and Cloudflare's documentation repository (branch `production`).

## Limitations and follow-ups

- **The task wake was tested over stdio, not HTTP,** in Claude Code's streaming mode without a terminal, with the cloud-session variables removed inside a cloud container, one run. W2's first criterion is the real proof (R-0008 §3.4, §9 U1).
- **Nothing about a claude.ai connector was tested:** that a connector's task wakes a cloud session, that a static key header works for our API, that the connector's requests pass T-0043's check (§9 U2, U3).
- **OpenCode was read, not run** (§9 U5).
- **Three hosts couldn't be reached:** modelcontextprotocol.io, opencode.ai, developers.cloudflare.com. I used each project's GitHub repository instead. The Cloudflare figures are from the documentation's source files, not the rendered pages.
- **Whether our MCP library can answer with a task on Workers** is untried (§9 U4).
- **PostHog's flag allowance** was not read (§9 U7).
- The session's tools for webhooks, scheduled tasks and later messages were described from their descriptions only, as the task asked. The toy server's `subscriptions/listen` handling is minimal: it acknowledges and never closes the stream.
- `experiments/T-0045/run.sh` passes `--model haiku`; the raw logs were left in the scratch folder because Claude Code's start-up lines carry account details.

## Proposals

- **Founder decisions P1 to P3** (R-0008 §1).
- **PROP-004's wording** (executive log, not mine to edit): it could say "OpenCode's source has experimental automations triggered by MCP Events in push mode; not run by us" instead of stating that a harness accepts event triggers.
- **Governance, only if P1: A is taken and W1 or W2 is built:** `.claude/commands/team-resume.md` and the OpenCode resume command would tell the executive to wait with the script or the tool instead of setting an hourly check. The text belongs to those tasks' results.
- **A gap in standards:** the rule that both adapters "must answer the same way" (`AGENTS.md`, code map) has no words for behaviour only one protocol can express, such as a task. If W2 is built, a sentence there would help: "an MCP-only wrapper is allowed when it calls the same capability and adds no authority".
- **For the cloud environment's settings (founder):** allowing `modelcontextprotocol.io` and `developers.cloudflare.com` would let research sessions read specifications and prices at their source.
