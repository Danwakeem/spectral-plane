---
id: T-0115
title: One comment library for the chat view and the app (R-0019 B1)
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: standard
---

## Objective
Build task B1 of `docs/research/R-0019-comments-in-the-browser.md` (decisions E1 to E5 all "a", FDN-066): move the comment logic of the chat view into one library that the chat view uses now and the app's commenting view (B2, B3) will use next, so there is never a second implementation (AP-003). No behaviour changes for a person, except the link-click rule of §6.6.

Read first: `AGENTS.md`; R-0019 §6.6, §7 (all of it) and §10 item 1; `workers/api/src/page-preview.html`; how `workers/api/src/mcp.ts` fills in `__VIEW_BASE__` and `__LOOK_STYLES__`; the chat-view browser tests under `workers/view/browser-test/`.

## Scope
- `workers/api/src/page-comments-lib.js` as R-0019 §7.1: plain JavaScript, no imports, no DOM rendering, one exported function `pageCommentsLib()` returning the functions listed there. The listed functions are **moved, not rewritten**. The new controller helpers (`placeThreads`, `bubbleItems`, `acceptPick`, `acceptPress`) hold the logic the chat view keeps in globals today, without its DOM.
- `page-preview.html` uses the library through a placeholder `__PAGE_COMMENTS_LIB__`, filled in by `mcp.ts`. The view keeps its own DOM code, bridge and words. R-0019 marks "one function's source survives bundling with its inner names intact" as inferred and not tried: try it first against the built Worker, and if it does not hold, stop and report with what you saw, before building around it.
- The link-click rule of §6.6 in the frame script.
- The library is in the ESLint file list of `npm run lint:react` (the timer rule of FDN-027 applies to it; it is product code).
- `workers/api/README.md`: the chat-view section names the library.
- Out of scope: any React view, any new route or capability, `workers/view/src`, `infra/`, governance files.

## Acceptance criteria
1. Every existing chat-view browser test passes with its assertions unchanged (list any test file you had to touch and why; a changed assertion needs a reason a reviewer can check).
2. A new browser test shows that a click on a link to another site leaves the frame on the page, and that a `#fragment` link still scrolls.
3. The resource text the MCP server serves contains no placeholder (`__PAGE_COMMENTS_LIB__` or any other), tested.
4. `npm run lint:react`, the type-check, `npx vitest run --project workers`, `npm run test:browser` and `scripts/work-check lint` pass; `npx vitest run --project view` and `--project smoke` still pass.
5. `result.md` says what moved, what is new, what could not be verified, and gives the founder one step: open a page in the chat view and see that comments work as before.

## Budget / stopping condition
About 150 tool steps. Stop and report if the placeholder approach does not survive the build, or if moving a function forces a behaviour change.
Review rounds: 1
