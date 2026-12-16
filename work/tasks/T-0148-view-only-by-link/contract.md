---
id: T-0148
title: A link gives view only; a public page can let visitors change its data
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017, AP-025]
risk: boundary
---

## Objective
Founder decisions, 2026-12-16: "Anyone with a link should be able to view the board, but should not be able to edit the state of a page. That should be true regardless of if you're looking at a board or any page. You should be explicitly invited to edit a page to be able to change anything about the state or really the design." And, for pages that want visitors' clicks: "maybe it's worth it to have like a option to say anonymous visitors can edit the data on this site … a little checkbox next to the make it public option".

This is Build 1 of `docs/research/R-0022-templates.md` (§2, §2.1, §7). That report is not on `main` yet: read it, read-only, at `/home/user/spectral-plane/.worktrees/T-0146/docs/research/R-0022-templates.md`. Its proposals for this build are adopted by this contract except where this contract says otherwise.

Read first: `AGENTS.md`; `packages/core/src/capabilities.ts` (`writeState`, `viewState`, `setMyPageVisibility`, the guest cap); `workers/api/src/store.ts` (the guest write batch, about line 1563); `workers/view/src/index.ts` (`/s/`); `workers/api/src/mcp.ts` (the words about state in `publish_artifact` and `set_state`); `packages/core/src/state-example.ts`; `scripts/smoke` (the guest state steps, about lines 1313-1347); `workers/api/README.md` (Page state; Restricted pages).

## Scope
- **Migration** `workers/api/migrations/0023_visitor_edits.sql`: one add-only, nullable column `artifacts.visitor_edits` (NULL is off, `'on'` is on). Code deployed before it never reads it.
- **Core (the only place that decides, AP-009).** A change to state with no key (a guest) is refused with `refused` unless the page is public, live and has the setting on; the check is in the same D1 batch as the write, as the live-link check is. With the setting on, the guest path is exactly as today (existing slots only, the 200-a-day cap). A change with a key is exactly as today. Reads are unchanged, and the read answer gains `visitorsCanChange: true|false`.
- **The setting.** `setMyPageVisibility` takes an optional `visitorsCanChange` for a public page; it is set only by a signed-in person for their own page through the existing `POST /_api/pages/visibility` (session and form token), never by a key, a `/v1` route or an MCP tool; a publish or a revision ignores any such field. Making a page restricted clears it. A restricted page refuses guest changes whatever the column holds. `GET /_api/pages` and the one-page answer gain `visitorsCanChange`.
- **The viewer** maps `refused` on `POST /s/<linkId>` to 403 with `error.code "refused"`; a taken-down, restricted or unknown link answers exactly as today (no new way to tell them apart).
- **The app.** In the confirmation of **Make public…** on one page: an unticked checkbox "Anyone with the link can change its data" with the sentence "They can change what the page saves, such as ticks and votes, but not how it looks." On a page that is already public, one menu item: **Let visitors change data…** (with the same sentence and a confirm) / **Stop visitors changing data**. Not on bulk Make public and not on the New pages default. shadcn components, no `useEffect`, no timers.
- **Agent words.** `publish_artifact` and `set_state` say that a page reads its state and that its own buttons save for visitors only when the owner has allowed it in the app; `STATE_PAGE_EXAMPLE` reads `visitorsCanChange` and, with it false, hides its button and says "View only".
- **Smoke.** The smoke's own page (setting off): a guest read works and says `visitorsCanChange: false`; a guest change is refused (403 `refused`) and changes nothing; a change with the key still works and a read sees it. Replace the old guest steps that expected a guest change to save. **Not in this task:** checking "on" in production (the smoke cannot sign in; a standing page set up by the founder comes as a follow-up after this ships). Each changed step has a passing and a failing case in `workers/api/smoke-test/smoke.test.mjs`.
- **Docs.** `workers/api/README.md` (Page state, Restricted pages, the `/_api/` route), `workers/view/README.md`, `workers/api/DESIGN.md` if the dialog is described there.
- **Existing pages.** Every existing page starts with the setting off. Say so in `result.md`, with the three of the founder's pages that have guest changes ("Spectral Plane: founder task list", "Wish list (test copy)", "Spectral Plane: founder inbox"): the founder turns it on where wanted after the deploy.

## Threat model
- **What is protected:** a page's state against change by anyone who only holds its link; and the rule that only the signed-in owner widens what the public viewer accepts.
- **Who attacks:** a visitor with the link; a key holder (an agent) trying to turn the setting on; a page's own script; a request forged from another site against the signed-in owner.
- **Must hold:** (1) with the setting off, no request without a key changes state, by any route (`/s/` on the viewer, `/v1`, MCP, the chat preview's proxy); (2) the setting is turned on only through the session route with its form token and `Origin` check, never by a key, a publish, a revision or an MCP tool; (3) a restricted or taken-down page refuses guest changes whatever the column holds, and answers as an unknown link exactly as today; (4) making a page restricted clears the setting, so making it public again does not reopen it; (5) turning the setting off cannot race a write (one batch); (6) the 200-a-day cap and "existing slots only" still bind a guest when the setting is on; (7) rollback: the Worker before this change runs against the migrated database without error.
- **Tests must show each of the seven.**

## Acceptance criteria
1. On a public page with the setting off, `POST /s/<linkId>` is refused (403, `refused`) and changes nothing; `GET` works as before and says `visitorsCanChange: false`.
2. With the setting on, a guest change saves as today, up to 200 a day.
3. Only the signed-in owner can turn it on, from **Make public…** or the page's menu; a key, `/v1` and MCP cannot. A restricted page refuses guest changes whatever the column holds, and making a page private turns the setting off.
4. Every existing page starts with it off; turned on in the app, a page's own button saves again (browser test with the state example).
5. An agent's `set_state` with a key works as before, and a page sees the change on its next read.
6. Tests: workerd (`guest-state`, `limits`, `restricted-pages` and the app route), viewer (`state.test.mjs`), Chromium (`state.test.mjs` for the example in both settings; the checkbox and the menu item in the React app), the smoke cases. `npm run lint:react`, `npm run check`, `npx vitest run --project workers`, `--project view`, `--project smoke`, `npm run test:browser`, `shellcheck scripts/*`, `scripts/work-check lint` pass.

## Budget / stopping condition
About 90 tool steps. Stop and report if any of the seven "must hold" points cannot be met without changing how a taken-down or restricted page answers, or if a new cloud resource or charge would be needed.
Review rounds: 2
