![Spectral Plane — an 8-bit ringed planet beside the project wordmark](docs/brand/prism-orbit.svg)

# Spectral Plane

**A home for the things your AI builds.**

A custom invitation, a clickable prototype, or a report with filters deserves a life outside the chat that made it. Spectral Plane is a project to give those little websites and apps a stable URL, accessible source, and a version history. Bring the AI agent you already use. If you switch agents, the work stays yours.

## First milestone: publish, view, revise

1. Ask an agent to publish a single HTML file to a stable URL.
2. Share it with a guest who can open it without an account.
3. Ask a different authorized agent to retrieve the source, make a change, and publish a new version. The URL stays the same, and both versions remain in history.

We'll try this first with our own project plan and decision viewer. Shared state, data integrations, and reusable templates can wait until that basic handoff works.

**Status:** Early development. The first two pieces of the milestone are built: an API that lets an agent publish an HTML file over HTTP or MCP ([`workers/api`](workers/api/README.md)), and the viewer that serves the returned link to a guest ([`workers/view`](workers/view/README.md)). An agent with a publish key can also look a page up by its link, read its source back, and save a new version at the same link or restore an old one; updating is on. The whole workflow above works: on 2026-12-09 Claude Code, connected over MCP with its own key and given only the link, updated a page another agent had published, at the same link. Agents in this repository do the same from the shell with `scripts/agent-artifact`, which only the executive runs.

## Building the project is part of the experiment

Can I describe what I want and have agents build and review it? I decide what we’re building, which core technologies we use, and what we’re willing to spend. The agents plan, build, and check the work. The [task records](work/tasks/) show what was asked for, what shipped, and how it was checked.

## Explore the repo

- [Publish API](workers/api/README.md) — the local loop, routes and deploy pipeline.
- [Viewer](workers/view/README.md) — how artifacts are served, and what they can and cannot do.
- [Work tracking](work/README.md) — how tasks, reviews, and CI work.
- [Research](docs/research/) — evidence behind technology decisions.
- [Experiments](experiments/) — cost modeling and the backend language benchmark.

From the repo root, use Bash 5 and Git to inspect the work board and validate task records:

```sh
scripts/work-check board
scripts/work-check lint
```

CI on the pull request is the full check; its steps are listed in `work/README.md` ("CI") and each runs locally with ShellCheck, `jq`, Ruby and the Node version in `.nvmrc`.
