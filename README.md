![Spectral Plane — an 8-bit ringed planet beside the project wordmark](docs/brand/prism-orbit.svg)

# Spectral Plane

**A home for the things your AI builds.**

A custom invitation, a clickable prototype, or a report with filters deserves a life outside the chat that made it. Spectral Plane is a project to give those little websites and apps a stable URL, accessible source, and a version history. Bring the AI agent you already use. If you switch agents, the work stays yours.

## First milestone: publish, view, revise

1. Ask an agent to publish a single HTML file to a stable URL.
2. Share it with a guest who can open it without an account.
3. Ask a different authorized agent to retrieve the source, make a change, and publish a new version. The URL stays the same, and both versions remain in history.

We'll try this first with our own project plan and decision viewer. Shared state, data integrations, and reusable templates can wait until that basic handoff works.

**Status:** Early development. This repository contains research, experiments, and the tooling we use to run the project. The publishing workflow described above is the first product milestone, not a feature you can install today.

## Building the project is part of the experiment

Can a founder describe what they want and let agents turn it into reviewed software without giving up control of the important decisions? Here, agents plan, implement, and verify bounded tasks. The founder owns product direction, foundational technology choices, and spending. The [task records](work/tasks/) show what was asked for, what shipped, and how it was checked.

## Explore the repo

- [Work tracking](work/README.md) — how tasks, reviews, and CI work.
- [Research](docs/research/) — evidence behind technology decisions.
- [Experiments](experiments/) — cost modeling and the backend language benchmark.

From the repo root, use Bash 5 and Git to inspect the work board and validate task records:

```sh
scripts/work-check board
scripts/work-check lint
```

For the full local CI suite, install ShellCheck and run `scripts/ci-local --no-merge`.
