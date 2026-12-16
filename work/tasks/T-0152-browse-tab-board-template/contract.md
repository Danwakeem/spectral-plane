---
id: T-0152
title: A Browse tab in the app, with the board as the first template to copy
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017, AP-025]
risk: boundary
---

## Objective
A signed-in person opens **Browse** in the app, picks the board template and gets a page of their own made from it, with no agent involved. Design: `docs/research/R-0022-templates.md` (revision 4; read it in `/home/user/spectral-plane/.worktrees/T-0146/` until it merges), section 7 "Build 2", with sections 1, 3, 4 and 5. Build 1 of that document shipped as T-0148 (view only by link, the "visitors can change data" setting); read `workers/api/README.md` for what it does.

Founder decisions that bind this task (2026-12-16): templates live in the repository; the list is curated, and only the founder adds a template; copying asks public or private; the board's data is state; Browse ships first with **Private disabled for the board**, saying why in one line; no landing page in the app; no agent guide.

## Scope
- **Screen `/browse`** in the React app: a **Browse** link in the top bar beside Pages (and in the phone menu); a grid with one card per template (picture or stand-in, title, description); a card opens a dialog with Public (and under it the T-0148 checkbox "Anyone with the link can change its data", unticked) or Private, and **Make my copy**; then the person lands on the new page in the app. For a template that needs state (the board), Private is shown disabled with one line of why. Signed out, `/browse` behaves as `/pages` does.
- **Capabilities** `listTemplates` (session) and `copyTemplate` (session and form token) in `packages/core/src/capabilities.ts`, exported from `index.ts`. All validation and authorization live there (AP-009):
  - no key, `/v1` route or MCP tool can copy a template (only a signed-in person in the app can make a page public);
  - `copyTemplate` itself refuses `restricted` for a template that needs state, and refuses `visitorsCanChange: true` with `restricted`, as `setMyPageVisibility` does;
  - account limits apply as for a publish (pages, writes a day, storage); an unknown template id answers `not_found`;
  - the order of writes is stated in the code and `result.md` (the page, then the setting, then the starting slots), with what a failure partway leaves: an ordinary page the person can archive.
- **Routes** `GET /_api/templates` and `POST /_api/templates/copy` `{csrf, templateId, visibility, visitorsCanChange}` in `workers/api/src/app-react.ts`, under every existing `/_api/` rule (session only, Origin, form token). `/browse` joins the app's screens.
- **The template** `packages/core/src/templates/board.ts`: the board page (five lanes: Backlog, Figuring out, Waiting on you, Working on, Done; cards open a dialog of details; refresh icon; refresh on return to the tab; Done shows the last five and a count) with a few example cards as its starting state, and words in the page itself saying how to use it with an agent (ask the agent to read and change the cards with the page's state tools). The source of our own board is in `/tmp/spectral-plane/T-0146/board/` (and `/tmp/claude-0/s/723811970401/scratchpad/board/`): take its page and generator as the base, remove everything specific to Spectral Plane's own tasks, and never copy a task, link, id or name from our board's data into the template. The page must pass the same checks as any published page (share metadata, size, no outside resources).
- Decide and say in `result.md` whether the store's `create` gains `visitor_edits` or `setVisitorEdits` is called after creating the page. **No migration, no MCP change.**
- **Tests, under the rule for new tests (R-0023 section 5, founder approved):** the rules in workerd, `workers/api/test/app-templates.test.ts` (the refusals above, limits, unknown id, a key refused, another person's session cannot see or change the copy's ownership; a direct keyless `POST` to the copy's state is refused with the box unticked and accepted with it ticked); **one** browser test of the main path at one width and one scheme, `workers/view/browser-test/browse-react.test.mjs` (browse, copy as public, the board shows its example cards at its link, no policy violation); one `scripts/smoke` step that both routes refuse a request with no session, with its line in the passing case and one failing case (it guards a boundary). The smoke tests are being restructured in T-0151 (not yet merged): expect a small rebase of the failing case into its table form. `npm run lint:react` (no effects, no timers).
- Docs: `workers/api/README.md` (routes, capabilities), `workers/api/DESIGN.md` (the Browse screen), the code map line in… do not edit `AGENTS.md`; propose the line in `result.md`.
- Out of scope: the owner's state inside the app (Build 3), private boards, invited editors, integrations, a second template, changing the public viewer.

## Threat model
1. **A key or agent makes a public page through the new route.** Only a session with the form token may call `copyTemplate`; test a key alone, a key beside a session, no session, wrong Origin, missing or wrong token.
2. **The copy lands in, or exposes, another account.** The copy is owned by the session's account only; ids in the request cannot name another owner; `GET /_api/templates` shows nothing about any account.
3. **Template content as an attack on the viewer or the app.** The template is our own static source, drawn in the app as text and pictures (title, description) never as markup; the copy is an ordinary page served by the viewer under its fixed header set and policy, unchanged.
4. **Visitors' changes turned on without the owner asking.** The checkbox is unticked by default; the setting is on only if the request says so and the copy is public; never for a restricted copy.
5. **Limits and charges.** Copying counts against the same limits as publishing; no new binding, no Browser Run or Images call beyond what a publish already does (say what a copy does about the screenshot, and that the daily cap in D1 still counts it before the call; tests use the stand-in).
6. **A restricted or archived copy** answers at its link exactly as an unknown link, as any page.

## Acceptance criteria
1. A signed-in person opens Browse, picks the board, chooses Public and lands on a new page of their own that is listed in Pages; its link shows the five lanes and the example cards. With the box unticked a keyless change is refused; ticked, it is accepted.
2. Private is shown for the board but disabled, with one line of why; the capability refuses it too.
3. With the owner's key, `set_state` changes a card and the open board shows it after its next refresh (state read), without a new version of the page.
4. Signed out, `/browse` sends the visitor where `/pages` does.
5. Every point of the threat model has a test or a stated reason in `result.md`.
6. `npm run build:app`, `npm run check`, `npm run lint:react`, `npx vitest run --project workers`, `--project view`, `--project smoke`, the new browser file plus `no-sideways-scroll-react`, `shellcheck scripts/*`, `scripts/deploy-guard`, `scripts/work-check lint` pass.
7. The template's page as text is in the repository where the founder can read it; `result.md` says how to preview it. **Merging waits for the founder's go-ahead on this template** (a preview is shown to them first); the worker does not push.

## Budget / stopping condition
About 120 tool steps. Stop and report if the board cannot work as a public page without a change to the viewer, or if a migration or a new binding seems needed.
Review rounds: 2
