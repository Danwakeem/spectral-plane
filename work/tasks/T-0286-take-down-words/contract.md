---
id: T-0286
title: "The take-down tool's description says what a repeat call really does"
status: in-review
objective: INIT-003
assignee: executive
reviewer: reviewer
aps: [AP-003]
risk: standard
---

# T-0286: a wrong sentence in `take_down_artifact`'s description

## Objective

The description of the MCP tool `take_down_artifact` tells an agent: "If you get no answer, call this again and use the number of the new answer: every call is a new take-down." That is false. A second call on a page that is already down is refused with `conflict` and gives no number (`takeDownArtifact` in `packages/core/src/capabilities.ts`: "this page is already taken down, so nothing was changed. Run get_artifact to see its take-down."). An agent that follows the description after a lost answer is left without the number `put_back_artifact` needs. Found by the worker and confirmed by the reviewer of T-0283. The founder asked for the fix on 2026-12-30.

## Scope

- `workers/api/src/mcp.ts`: that sentence is replaced by one that says the truth: after no answer, run `get_artifact`; if the page is down, its `takedown.id` is the number; a repeat call on a page that is already down changes nothing and is refused.
- Nothing else about the tool changes (name, annotations, schema, answers). No capability changes.
- `workers/api/README.md` only if it repeats the wrong sentence.

## Acceptance criteria

1. The description no longer says a repeat call gives a new take-down, and what it says instead matches the code: `get_artifact` on a taken-down page answers `takedown.id` to a caller who manages the page, and a repeat take-down answers `conflict`.
2. `tools/list` differs from main only in that description. `npm run check` and the workers project pass.

## Budget / stopping condition

Wording only. If `get_artifact` does not give the number to the caller who took the page down, stop and report.

Review rounds: 0
