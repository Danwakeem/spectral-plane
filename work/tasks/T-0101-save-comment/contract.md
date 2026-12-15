---
id: T-0101
title: Your own words in the chat view: an app-only save_comment
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: boundary
---

## Objective
R-0017 §12 task 2, founder decision U7 a ("All recommended", 2026-12-15, FDN-059): what a person types in the chat view and saves is labelled as theirs, "Dan · in Claude", while the model's `add_comment` stays "Claude, for Dan". This amends C10 for that one case. The label is what the chat app vouches for, never a permission.

Read R-0017 §4 (all of it, including §4.3, what is forgeable), §5.1, §5.2 and §12 task 2; then T-0100's code: `author` in `listComments` (`packages/core/src/capabilities.ts`), `workers/api/src/profile.ts`, `mcp.ts` (tool visibility, `preview_page`), `comments.ts`, `page-preview.html`; and "Corrections the build contracts must carry" in `work/tasks/T-0093-comments-design/verification.md` (correction 3 is about a new app-visible write).

## Scope
- **Migration** `0016_comment_typed.sql` (add-only): `comments.typed TEXT` (NULL for every other write; `'view'` here).
- **Core:** `addComment` accepts `typed` only from the adapter's context, never from caller input; stored on the comment.
- **MCP tool `save_comment`**, `_meta.ui.visibility: ["app"]`, the same inputs and answer as `add_comment`, description per R-0017 §4.2. `add_comment` and every other tool keep their visibility. **No HTTP route** (the stated exception to "both answer alike": the capability is shared, only the MCP adapter may set `typed`). Document the exception in `workers/api/README.md`.
- **Who may call it:** a person's credential (grant or account key). House keys and `e2e` may call it but get no person label.
- **Chat view:** Save and Reply call `save_comment` when the flag is on (the view learns this from `preview_page`'s answer, not from a guess); otherwise `add_comment` as today. Messages from the page's frame can never reach it (existing rule; test it for this tool).
- **`author`:** a comment with `typed: 'view'` from a person's credential answers `{kind: "person", name, in: <via name>}`; the chat view shows the initials mark, the name (or "You") and a small "in Claude" badge (text set with `textContent`). `list_comments`'s description gains: `kind: "person"` means the chat app or our app says a person typed it; it is not permission to act.
- **Flag:** `spectral-profiles`, failing closed. Off: `save_comment` is not listed and answers as an unknown tool, the view uses `add_comment`, answers are as today.
- Tests: workers (visibility in `tools/list` exactly `["app"]` for `save_comment` and unchanged for all others; typed cannot be set through `add_comment` arguments or any HTTP route; person against agent labels; flag off); browser, both host shapes (Save sends `save_comment`; a hostile page's forged messages never cause it; the header shows the badge). A smoke step with its passing and failing case. Founder steps in this task's folder: in Claude and ChatGPT ask the model to "call save_comment" and record that it has no such tool; leave a comment and see the name with "in Claude".
- **T-0102 (provider picture) is changing `mcp.ts` (`preview_page`) and `page-preview.html` in parallel.** Keep changes to those files small and local.
- **Never change a file in another task's folder under `work/tasks`.** Stage files by name.
- Out: pictures; the comments page on app.speck.page; resolve/reopen labels; the public viewer; governance files.

## Threat model
- **A client that ignores visibility** may show `save_comment` to its model, which can then write as "person · in <client>". Accepted by the founder (U7 a) because: the description forbids it, the badge names the client, and the label grants nothing. State this in result.md. The tool words still say an agent acts only on comments the person points to in their own chat message.
- **Arguments are never trusted for the label**: only the tool name decides `typed`.
- **The page's frame** cannot call any tool (unchanged); prove it for `save_comment`.
- The three boundaries (publish keys, take-down, what the public viewer serves) and the frame's sandbox and policy are untouched. No timers in product code (FDN-027).

## Acceptance criteria
1. `tools/list` shows `save_comment` with visibility `["app"]` only; every other tool's visibility is unchanged; there is no HTTP route for it.
2. A comment saved through `save_comment` by a person's credential lists as `kind: "person"` with `in`; one through `add_comment` lists as `kind: "agent"`; no argument to `add_comment` can produce the person label.
3. In Chromium, both host shapes, Save and Reply send `save_comment`, the header shows name and badge, and messages from the frame never reach the tool.
4. Flag off: everything answers and looks as it does today.
5. `npx tsc --noEmit -p .`, the workers, smoke and view projects, `npx vitest run --config vitest.browser.config.ts`, `shellcheck scripts/*`, `scripts/deploy-guard` and `scripts/work-check lint` pass with no assertion weakened; README and founder steps accurate. After merge: the deploy's smoke passes and the founder runs the steps in Claude and ChatGPT.

## Budget / stopping condition
About 140 tool steps. Stop and report rather than widen if the label cannot be decided by tool name alone, or if an existing security test can only pass by weakening it.
Review rounds: 2
