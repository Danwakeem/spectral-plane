---
id: T-0212
title: "Spaces S4: the app lets you pick a space on Pages and make a new one"
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: standard
---

## Objective
Fourth build of Spaces (`docs/research/R-0026-spaces.md`; read §1 to §3). The routes exist since T-0210 (this branch's base; `workers/api/README.md`, Spaces section, and `workers/api/test/app-spaces.test.ts` show them). This build is the first the founder sees: on the Pages screen of the React app a person picks a space and can make a new one (FDN-091: "On our pages page it should allow you to select a space. You should always be attached to one personal space and that is what you see by default when you first log in.").

## Scope
1. A space picker on the Pages screen (`workers/api/app/`), near the screen's title, in the app's existing style (shadcn/ui, both themes including arcade, phone width). It lists "Personal" first, then the person's spaces from `GET /_api/spaces`, then "New space…". With no shared space the picker still shows, with Personal and New space.
2. The chosen space lives in the address: `/pages` is the personal space; `/pages?space=<id>` a shared space. Loading goes through the router's loader, as the screen does today. For the personal space the `space` parameter is omitted from every request (never sent empty or null: the server reads that as naming a space and answers 404). An id the person has no role in, or that does not exist, shows the app's not-found state with a way back to Personal.
3. In a shared space every existing action of the Pages screen sends the space with it (folders, filing, pin, archive, put back, bulk, visibility, template copy, tabs) and is offered by role, taken from `GET /_api/spaces`: a Viewer sees and pins; a Contributor also folders, filing, new page from a template, and visibility where the space allows public pages; an Admin also archive, put back and sharing a page with a person. An action the role does not allow is not offered (the server refuses it anyway). The "Shared with me" tab belongs to the person and shows only in Personal.
4. "New space…" opens a dialog (a modal, like the app's other dialogs) with a name field; on success the app goes to the new space. The server's refusals (the 3-space limit, a bad name) are shown in the dialog in the server's words.
5. Space names are drawn as text only. No account id or sign-in name of another member is shown anywhere.
6. One browser test in `workers/view/browser-test/spaces-react.test.mjs`, main path only, one width: make a space, land in it, make a folder there, go back to Personal and see the personal pages unchanged. If it adds more than 15 s of browser time, say why in the result.
- Out of scope: moving a page between spaces (its route arrives with T-0211; the dialog is a later build); invites, members, a manage screen, the public-pages setting; rename and delete of a space; any change to capabilities or routes. If a route is missing something the screen needs, stop and report rather than change it.

## Binding rules
FDN-027: no `useEffect`, `useLayoutEffect` or `useInsertionEffect`; no `setTimeout` or `setInterval`. `npm run lint:react` checks it. No secret is shown or created by this build.

## Acceptance criteria
1. Signed in with no shared space: Pages looks and works as before, plus the picker showing Personal.
2. New space from the picker: the dialog, then `/pages?space=<id>` with the space's name in the picker and an empty list; a folder made there is in the space, not in Personal; reloading the address keeps the space.
3. Roles (rows inserted by a workers or browser test are not required; check by reading the code against scope item 3 and say how you checked): actions not allowed by the role are not offered.
4. The fourth space shows the server's limit words in the dialog.
5. `npm run check`, `npm run lint:react`, `npm run build:app`, `npx vitest run --project workers`, the new browser test and the existing `app-react`, `folders-react`, `pins-react`, `bulk-react` browser tests pass.

## Budget / stopping condition
About 90 tool steps. Do not use `git stash`. Never run `playwright install`, never reach the Cloudflare account. Commit on this branch; do not push.
Review rounds: 0
