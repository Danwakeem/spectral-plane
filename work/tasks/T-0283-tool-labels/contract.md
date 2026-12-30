---
id: T-0283
title: "Every MCP tool says what kind of tool it is"
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: standard
---

# T-0283: every MCP tool carries honest annotations

## Objective

T-0282 marked two tools `readOnlyHint: true`, and the founder then saw Grok load a page with no tap (2026-12-29). Chat apps use these labels to decide what a tool may do without asking. The founder asked: "Could we make sure that all of our MCP tools are labeled correctly?" Give every tool in `workers/api/src/mcp.ts` the MCP tool annotations, each one true to what the capability does.

## Scope

- Every tool declares `annotations` with a short human `title` and all four hints stated outright (no reliance on defaults): `readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`.
- The rules, judged from the capability's code, not the tool's name:
  - `readOnlyHint: true` only if a call changes nothing a person or agent could later observe (rows, files, state, comments, keys, pictures, screenshots, visibility). Request counting for abuse limits does not count. For a read-only tool the other three follow the specification's meaning (not destructive; idempotent).
  - `destructiveHint: true` for a tool that can remove, overwrite or cut off something: taking a page down, revising a page (it replaces what the link shows), removing a state slot or overwriting its value, revoking a key, suspending an account. Resolving a comment is not destructive. Say for each why.
  - `idempotentHint: true` only if repeating the same call with the same arguments leaves the same result (read the capability: `set_state` with `baseSeq`, take-down, put-back, resolve; publishing twice makes two pages, so no).
  - `openWorldHint: true` only for a tool that reaches outside Spectral Plane (a picture fetched from a web address; a screenshot is our own service). Everything else `false`.
- `preview_page` (reads and writes) is labelled as a writer. `read_page` and `list_comments` keep `readOnlyHint: true`.
- One table in `workers/api/README.md`: tool, title, the four hints, one line of why. `result.md` carries the same table with the code line each judgment rests on.
- Nothing else about any tool changes: names, descriptions, input schemas, `_meta` (visibility), answers. `scripts/smoke` and its test are updated only if they compare what changed.
- A workers-project test that pins the whole table (tool → four hints), so a new tool without annotations, or a changed hint, fails.

Out of scope: changing what any tool does; the view; splitting tools.

## Acceptance criteria

1. `tools/list` shows, for every tool, a `title` and the four hints, equal to the README table.
2. Each `readOnlyHint: true` is shown true by the capability's code (name the lines), and no tool that writes carries it.
3. Compared with main, `tools/list` differs only by `annotations`.
4. `npm run check`, `scripts/deploy-guard`, the workers, view and smoke projects and `workers/view/browser-test/chat-preview.test.mjs` pass.

## Budget / stopping condition

If a tool's nature is unclear from the code (for example a read that records something a person can later see), stop on that tool, label it as a writer, and say so in `result.md`.

Review rounds: 0
