---
id: T-0281
title: "A Load the page button when the chat app wants a press first"
status: in-review
objective: INIT-003
assignee: executive
reviewer: reviewer
aps: [AP-017]
risk: standard
---

# T-0281: Load the page, for a chat app that wants a press first

## Objective

In Grok the chat view shows "The page could not be loaded. The chat app answered: "preview_page" needs a click in the app. (code -32000)." (the founder's screenshot, 2026-12-29, with T-0278's words). Grok lets the view call a tool only after a press inside the view. The founder confirmed that after ⋯ → Reload the page loads and its later calls (its saved data) go through: one press is enough. The founder decided: a button only; no `readOnlyHint`, no html in `show_page`'s answer.

## Scope

- When the host answers the load (`preview_page`) with an error, the view shows a **Load the page** button under the words. Pressing it loads again. It is hidden while loading, once the page shows, and for our own server's refusals ("This page is not available.").
- For the "needs a click" answer the words are "This chat app shows a page after one press." Any other host error keeps T-0278's words.
- One browser test: a host that refuses the first call that way; the button shows; one press loads the page.
- `workers/api/README.md`.

Out of scope: any change to the tools, their annotations, or what `show_page` answers.

## Acceptance criteria

1. With the test host refusing the first call with Grok's words, the view shows the words and the button; pressing the button loads the page, and the button and words go away.
2. A host error of another kind shows T-0278's words and the button. Our own server's refusal shows no button.
3. Existing chat-view tests pass; `npm run check`, the workers and smoke projects and `scripts/deploy-guard` pass.

## Budget / stopping condition

None beyond the scope.

Review rounds: 0
