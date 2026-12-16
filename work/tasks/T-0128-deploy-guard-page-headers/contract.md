---
id: T-0128
title: The deploy guard covers the page security headers
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-017]
risk: standard
---

## Objective
The founder, 2026-12-16: "Can we also swarm sub agents on low hanging fruit in the back log to start clearing things out?" `scripts/deploy-guard` checks, before a deploy, that settled security properties of the Workers are still in the source. T-0117 added `withPageSecurityHeaders` and `PAGE_CSP` in the viewer (the policy a page is served with, which adds exactly two favicon addresses to `img-src`), and its review noted the guard does not cover them. Add that.

Read first: `AGENTS.md`, "Repository tooling"; `scripts/deploy-guard` and `scripts/deploy-guard.test.sh` (how existing checks and their tests are written); `workers/view/src/index.ts` (`withPageSecurityHeaders`, `PAGE_CSP`, the fixed header set); `work/tasks/T-0117-*/verification.md`.

## Scope
- In `scripts/deploy-guard`, in the style of the checks already there (Bash, POSIX utilities, `git`, `jq`): refuse a deploy when the viewer's page policy has changed from the settled one: every directive of `PAGE_CSP` as it is today, `img-src` holding exactly the sources it holds today (so a wider `img-src`, a new source in any directive, `unsafe-` anything, or a missing directive is refused), and every page answer still going through `withPageSecurityHeaders`. Follow how the guard pins the other header sets; do not invent a new mechanism if one exists.
- Tests in `scripts/deploy-guard.test.sh`, main path: the current source passes; one failing case each for a widened `img-src`, a removed directive, and a page answer that skips the function.
- A line in the guard's documentation (wherever the existing checks are listed).
- No product source changes. No governance files.

## Acceptance criteria
1. The guard passes on the current source and fails, with a message naming the property, on each of the three broken cases.
2. `bash scripts/deploy-guard.test.sh`, `shellcheck scripts/*` and `scripts/work-check lint` pass.
3. `result.md`: what the guard now pins and how to change it on purpose.

## Budget / stopping condition
About 80 tool steps. Stop and report if pinning the policy would need the viewer's source to change.
Review rounds: 1
