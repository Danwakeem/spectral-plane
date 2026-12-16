---
id: T-0150
title: Audit: what each test protects and what it costs, and what to cut
status: in-progress
objective: INIT-003
assignee: architect
reviewer: reviewer
aps: [AP-017]
risk: standard
---

## Objective
Three of eight pull requests on 2026-12-16 needed a CI re-run for tests that assumed a fast machine (T-0144, T-0147, T-0149 fix the causes). The founder, the same day: "it seems like we're running into a lot of these lately. … Maybe we need to just prune the number of tests", and: "I think we should look into the importance of each of the tests. Every single time we add end-to-end tests or integration tests or whatever, it costs time, and we only want to do it for things that are absolutely critical."

Produce a measured audit and a cut list. This task is analysis only: it removes no test. The cuts are made by follow-up build tasks after the founder agrees to the list.

Read first: `AGENTS.md` ("What matters now": the three security boundaries are publish keys, take-down, and what the public viewer serves; tests of tests don't block; "Test the product end to end … No trivial or coverage-only tests"); `.github/workflows/work-check.yml`; `vitest.config.ts`, `vitest.browser.config.ts`; two CI logs with per-file and per-test times at `/tmp/spectral-plane/T-0150/ci193.log` (a normal runner, first attempt) and `ci194.log` (a slow runner). Use the logs for times; do not run the whole suite to measure (the machine is shared and loaded).

## Scope
Write `docs/research/R-0023-test-cost.md`, at most about 4 pages, plain words:
1. **Where CI time goes.** A table of the CI job's steps with minutes, and per test project (workers, view, smoke, browser) the number of files and tests and the time; then the 15 most expensive files, each with its time and its tests.
2. **What each file protects.** For every test file (group obviously similar ones), one line: what breaks for a person or which boundary opens if this file's protection is lost, and a class: **critical** (one of the three boundaries; sign-in and sessions; data loss; a deploy that cannot roll back), **core** (a feature the founder uses end to end), **detail** (appearance, wording, an edge case no real client sends), or **tooling** (tests of our own scripts and of tests). Say how you judged; where unsure, say so.
3. **The cut list**, ordered by minutes saved per risk taken. For each item: what to remove, merge or restructure; the minutes saved (from the logs); what protection is lost and whether something else still covers it (name it). Look hardest at: `workers/api/smoke-test/smoke.test.mjs` (about 200 cases that each run `scripts/smoke` from its start; propose a structure that keeps "each step can fail" without paying the whole script each time, or a sample), size and theme matrices in the browser tests (every size × light/dark × Normal/Arcade), tests that repeat the same rule through HTTP and MCP and the app, and tests added for review findings that no real client hits. Do not propose cutting a test that is the only cover of one of the three boundaries.
4. **Fragile by construction.** List the remaining kinds of test that depend on the machine's speed or on pixel positions (beyond what T-0144, T-0147 and T-0149 fixed), with a count and the cheapest cure for each kind.
5. **A rule for new tests**, as a proposal for `AGENTS.md` and for task contracts (the architect does not edit `AGENTS.md`): what earns an end-to-end or browser test from now on, what gets a unit test, what gets none; and a budget (for example a ceiling on CI minutes that a contract must justify exceeding). Keep it to a few sentences a worker can apply.
6. **Decisions for the founder**, numbered, each with options and your recommendation, including the target CI time.

Mark every recommendation as a proposal.

## Acceptance criteria
1. `docs/research/R-0023-test-cost.md` exists and covers the six points; every time and count is traceable to a named log line or command.
2. Every test file appears in point 2 (alone or in a named group) with a class.
3. The cut list gives minutes saved and the cover that remains for each item, and proposes nothing that leaves a security boundary uncovered.
4. `scripts/work-check lint` passes.

## Budget / stopping condition
About 60 tool steps.
Review rounds: 1
