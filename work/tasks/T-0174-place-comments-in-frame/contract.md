---
id: T-0174
title: The app's page view no longer logs a style error: comment placing moves into the page's frame
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017]
risk: boundary
---

## Objective
Founder decision 2026-12-18 (FDN-085, closing DIS-031): get rid of the console error the app logs when it shows a page that has its own `<style>` block. T-0163 found the cause and left it (read `work/tasks/T-0163-page-view-style-error/result.md`, including the executive addendum): `setPage` in `workers/api/app/src/lib/comment-view.ts` parses the page's html with `DOMParser` in the app shell so that `finderOf` in `workers/api/src/page-comments-lib.js` can place comments on the full tree; the shell's security policy blocks the page's style, which is correct but logs an error on every such view. The founder reads the project's records in the app daily.

## Scope
- Stop parsing the page's html in the shell. The work that needs the page's tree (finding the part a comment is pinned to, picking a part) happens inside the page's frame, which already holds the real document, and the shell and frame exchange only small plain messages. Start from how picking already talks to the frame.
- Then restore `expect(violations).toEqual([])` (or the equivalent whole-console watch) that pull request #216 had to remove from `workers/view/browser-test/browse-react.test.mjs`.
- FDN-027: no `useEffect`, no timers in product code.
- Out: loosening any security policy; silencing the console; changes to what the public viewer (`speck.page`) serves; the chat preview unless it shares the code and must change with it (then keep its behaviour the same).

## Threat model
1. The frame shows a page written by an agent or another person: every message from the frame is untrusted. The shell must check the message's source is its own frame, treat every field as data (ids and numbers validated, text shown with textContent), and never let a page's script make the shell navigate, post, or show markup.
2. The shell's and the frame's security headers and sandbox must not get weaker. Say in result.md how you checked each header before and after.
3. A page must not be able to read other pages' comments or the person's session through the new messages: the shell sends the frame only what that page's own comments need.
4. What the public viewer serves is unchanged.

## Acceptance criteria
1. Opening a page with a `<style>` block in the app's page view logs no console error and no policy violation, shown by the Browse browser test with its whole-console watch restored.
2. Comments still work as before on the page view: existing comment browser tests (`app-comment-*-react`, `page-invites-react`) pass with no expectation removed; pins land on the same parts.
3. A workers or browser test shows a forged or malformed message from the frame is ignored (threat 1).
4. `npm run build:app`, `npx tsc --noEmit -p .`, `npm run lint:react`, `npx vitest run --project workers`, `npx vitest run --project view`, the browser test files you touched, and `scripts/work-check lint` pass. This session's Chromium is older than CI's and its dev servers are slow: CI is the real browser check; say what you could not run.

## Budget / stopping condition
About 120 tool steps. Stop and report if the frame cannot do the placing without a weaker policy or sandbox, or if it needs a new script the frame's policy does not already allow.
Review rounds: 3 (raised from 2 by the executive on 2026-12-18: round 2 fixed the blocking finding but left one existing browser test reading a removed export; the remaining fix is two lines, so a third short round is cheaper than restarting the task)
