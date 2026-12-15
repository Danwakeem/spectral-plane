---
id: T-0116
title: Saving a comment in ChatGPT fails with "MCP Resource not found"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017]
risk: standard
---

## Objective
The founder reported on 2026-12-15, with a screenshot from the ChatGPT phone app: every time he presses Save on a comment in the chat view (`workers/api/src/page-preview.html`), a red box says "MCP Resource not found" and nothing is saved. The production database confirms no comment of his arrived. Since T-0109 removed the flags, `preview_page` always answers `saveComment: true`, so the view always calls the tool `save_comment`, which is registered with `_meta.ui.visibility: ["app"]` (`workers/api/src/mcp.ts`). The words in the red box are the host's, not ours: our server has no such message. The working explanation, not proven: ChatGPT does not let its widget call a tool it does not list to the model (or holds an older tool list), and refuses the call before it reaches us. In Claude the same Save works.

Make Save work in every host, and make a failure say something a person can act on.

Read first: `AGENTS.md`; `docs/research/R-0017-*.md` §4 (why `save_comment` exists: what a person typed is marked `typed`, and a host keeps the tool from the model); `page-preview.html` around `writeComment`, `rpc`, `checked` and `say`; `mcp.ts` where `save_comment`, `add_comment` and `preview_page` are registered; the chat-view browser tests and their host stand-in under `workers/view/browser-test/`.

## Scope
- In the chat view, when the call to `save_comment` is refused **by the host** (the JSON-RPC request is rejected: an `error` answer, not a tool result from our server), retry the same write once through `add_comment`, and remember for the rest of that view's life that `save_comment` is not there. A refusal that came from our server as a tool result (bad input, page archived, too long) is shown as today and never retried. The comment must be written at most once: never retry when the first call may have reached the server (decide how you know, and say so; if you cannot tell a host refusal from a lost answer, stop and report).
- A comment saved through the fallback is labelled as `add_comment` labels it today. Do not change what either tool does on the server, and do not widen `save_comment`'s visibility in this task (R-0017 §4 keeps it from the model on purpose); say in `result.md` whether widening it would be the better fix and what it would cost, as a proposal.
- When a write still fails, the red box says in our words that the comment was not saved and that the person can try again or ask the agent in the chat to add it, followed by the host's message. The typed text stays in the box.
- Look for the same fault on the other app-only tools the view calls, and treat them the same way where a fallback exists; list the ones with no fallback.
- Tests: the browser host stand-in gains a mode that refuses app-only tools the way a host would; one test saves a new comment and one a reply in that mode, each ending with exactly one comment on the server; one test shows a server-side refusal is not retried. Existing chat-view tests pass unchanged.
- `workers/api/README.md`: one paragraph on the fallback.
- Out of scope: logging or telemetry, the React app, `workers/view/src`, `infra/`, governance files. Another task (T-0115) is moving comment logic out of `page-preview.html` into a library: keep your change small and inside the view's bridge code (`writeComment` and what shows errors) so the two combine easily.

## Acceptance criteria
1. With a host that refuses `save_comment`, Save and Reply each store exactly one comment and the view shows it, tested in a browser against the real Worker.
2. With a host that allows `save_comment`, nothing changes: the comment is stored through `save_comment` and marked as today, tested.
3. A refusal from our server is shown once and not retried, tested.
4. `npm run lint:react` (if the view is in its list), the type-check, `npx vitest run --project workers`, `npm run test:browser` and `scripts/work-check lint` pass.
5. `result.md` gives the founder steps: in ChatGPT, open a page, add a comment with "Ask the agent to do this now" ticked and unticked, and see it saved.

## Budget / stopping condition
About 100 tool steps. Stop and report if a host refusal cannot be told apart from a call that may have reached the server.
Review rounds: 2
