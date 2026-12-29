---
id: T-0278
title: "The chat view says what the chat app answered when it cannot load the page"
status: in-review
objective: INIT-003
assignee: executive
reviewer: reviewer
aps: [AP-017]
risk: standard
---

# T-0278: show the host's error when the page cannot be loaded

## Objective

The founder tried `show_page` in Grok (2026-12-29): the view's shell drew, then "The page could not be loaded." That text has one cause in `workers/api/src/page-preview.html`: the view received the tool result with the page's id, called `preview_page` through the host, and the host answered with a JSON-RPC error. The view throws that error's words away, so we cannot tell why (the host not forwarding an app-only tool, the host's own request failing, something else). The API writes no log of tool calls.

Make the view show what the host answered, so the founder's next try in Grok names the cause.

## Scope

- In `load()`'s catch, after "The page could not be loaded.", add " The chat app answered: <message> (code <n>)." from the host's JSON-RPC error: the message as text (`textContent`), white space collapsed, cut to 200 characters; the code when it is an integer. Nothing is added when the error did not come from the host.
- A refusal by our own server (a page that is not there or not the caller's) keeps saying "This page is not available." and nothing more.
- One browser test: a host that refuses `preview_page` shows the host's words.
- `workers/api/README.md`.

Out of scope: any fallback for loading the page; any change to which tools are visible to whom.

## Acceptance criteria

1. With the test host refusing `preview_page`, the status reads "The page could not be loaded. The chat app answered: … MCP Resource not found …".
2. The host's words are shown as text, never as markup, and are cut to 200 characters.
3. Existing chat-view tests pass unchanged; `npm run check`, the workers and smoke projects and `scripts/deploy-guard` pass.

## Budget / stopping condition

None beyond the scope.

Review rounds: 1
