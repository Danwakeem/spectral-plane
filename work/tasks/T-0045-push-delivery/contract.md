---
id: T-0045
title: Find out which agent harnesses can be woken by an MCP server, and specify push delivery of state changes
status: in-progress
objective: INIT-003
assignee: architect
reviewer: reviewer
aps: [AP-003, AP-009, AP-014, AP-017, AP-025]
risk: standard
---

## Objective
A report, `docs/research/R-0008-push-delivery.md`, that tells the founder whether an agent can learn of a change to a page's state (an inbox answer) without polling, by events from our MCP server, and what it would take. The founder accepted hourly checks for now (R-0007 decision 7) and asked on 2026-12-11 for push delivery over MCP events to be specified, noting that it is unclear which harnesses support them.

## Scope
- **Investigate first.** For each harness we use or could use (Claude Code local, Claude Code cloud sessions, Claude desktop and claude.ai connectors, OpenCode, and one or two others worth naming), find out from public documentation and, where free and local, by trying: which MCP server-to-client messages it acts on (resource subscriptions and `notifications/resources/updated`, list-changed notifications, logging and progress, sampling, elicitation, tasks), over which transports (stdio, Streamable HTTP with a standing GET stream, the older SSE), and above all whether any of them can start or continue a model turn while the agent is idle. Say which MCP specification revision each claim rests on. Separate verified facts (URL and retrieval date, or the local experiment) from assumptions.
- Also cover the ways around MCP that our harnesses offer for waking a session: scheduled tasks, webhooks into a session, PostHog or other hooks. Name them only as far as they bear on the recommendation.
- **Then specify.** The smallest push design that would work with at least one harness we use, on Cloudflare within the $15 budget (FDN-004, FDN-006): what part of the API holds a connection or calls out (R-0007 §7 names a Durable Object or a stored webhook address), what a subscriber may subscribe to and with which authority (AP-009), what a message contains (never a page's link), what happens when nobody is connected, and cost with arithmetic. If no harness can be woken, say so plainly and specify the best available substitute instead.
- A local, free experiment is welcome if it settles a question documentation leaves open: a toy MCP server under `experiments/T-0045/` that sends a notification, and what a harness available in this session does with it. No request to our production API or to speck.page from any experiment.
- Out: building it; browser notifications (R-0007 decision 8: not now); changes to governance files (propose them).
- The stage (AGENTS.md, "What matters now"): one user. Design for that.

## Acceptance criteria
1. A table of harnesses against MCP server-to-client features, each cell marked verified (with source), assumed or unknown, and one clear answer to "can our MCP server wake an idle agent in this harness?".
2. A recommendation the founder can act on, with options and a reply to type; nothing undecided is presented as decided.
3. If push is possible: the design names the capabilities, who may subscribe, what crosses the wire, and how the three boundaries (publish keys, take-down, what the public viewer serves) hold. If it is not: the report says what would have to change in which harness, and what we do meanwhile.
4. Cost is shown with arithmetic a reviewer can recompute from cited public pricing, with retrieval dates.
5. A build plan of small tasks with observable criteria, or a plain "do not build yet" with the condition that would change that.

## Dependencies
- R-0007 §4 (slots, `baseSeq`), §7, and `workers/api/README.md` (the MCP endpoint is stateless Streamable HTTP).

## Budget / stopping condition
About 70 tool steps. A partial, honest report beats a complete-looking guess.
Review rounds: 1
