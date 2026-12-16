---
id: T-0135
title: Bulk actions on Pages: make public, make restricted, archive
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: boundary
---

## Objective
The founder, 2026-12-16: "Could we add more bulk actions instead of just moving for example it would be nice to be able to bulk make some of them public or archive".

On the Pages view of the React app, ticking items shows a bar ("N selected") with Move and Clear. Add three actions to that bar for the ticked pages: **Make public**, **Make restricted** and **Archive**.

Read first: `AGENTS.md`; `workers/api/app/src/routes/pages.tsx` (the selection and the bar, about lines 217 to 470); `workers/api/app/src/components/visibility.tsx` (the one-page make-public dialog and its wording); how one page is archived today in the app; `workers/api/src/app-react.ts` (the `/_api/` routes); `workers/api/README.md`, the part on the app's routes.

## Scope
- **The bar.** With one or more pages ticked it offers Move (as today), Make public, Make restricted, Archive, Clear. Ticked folders are ignored by the three new actions; if only folders are ticked the three are disabled. An action that would change nothing for the ticked pages (all already public, for example) is disabled. On a phone the bar must still fit: put the actions in a menu if they do not.
- **Confirm first.** Make public and Archive each open one confirmation dialog (shadcn AlertDialog, the same wording family as the one-page dialogs) that says how many pages and lists their titles (scrolling if many). Make restricted needs no confirmation.
- **The work.** Prefer calling the existing one-page capabilities once per page, through the existing session-only `/_api/` routes or one new bulk route that loops over the same capabilities. No new capability logic that authorizes differently: every page is checked exactly as the one-page action checks it (AP-009). Archive is the existing take-down, unchanged. Making a page public stays something only a signed-in person in the app can do: no key, HTTP API or MCP tool gains it.
- **The result.** When all succeed: the selection clears and the list shows the new state without a reload. When some fail: the ones that succeeded stay done, the failed ones stay ticked, and a message says how many failed and why in plain words. No timers (FDN-027), no `useEffect`.
- **Every one-page action, in bulk (founder, 2026-12-16, after the first version of this contract: "Public/private you know. Really all options").** The bar offers, for the ticked pages, everything a page card's menu offers except Open: also **Pin** and **Unpin** (no confirmation; shown by the same "would change something" rule), and in the Archived view **Put back** (no confirmation; the existing put-back, unchanged, checked per page as the one-page action is). The Archived view offers only what a card offers there. Use the words the cards use for each action (if the card says Private rather than Restricted, the bar says the same). With this many actions, use a menu for the less common ones at every width where they do not fit.
- **Tests.** Browser tests in `workers/view/browser-test/` (a new `bulk-react.test.mjs` or added to `folders-react.test.mjs`): tick three pages, make public with the dialog, see all three marked public; make restricted; archive two with the dialog and see them leave the list and appear under Archived; a mixed selection with a folder; the partial-failure message (one page made to fail). If a new `/_api/` route is added, a workerd test in `workers/api/test/app-*.test.ts` that it refuses without a session, refuses a cross-site post the way the other routes do, and refuses another person's page.
- Document the change in `workers/api/README.md`.
- Tests also cover bulk pin, bulk unpin and bulk put-back.
- Out of scope: deleting pages, any change to take-down or put-back themselves, agents doing any of this.

## Threat model
- **What is protected:** who can make a page public (only its owner, signed in, in the app) and who can archive a page (its owner).
- **A bulk route as a way round the checks:** a new route that takes a list of page ids must check each id exactly as the one-page route does; an id belonging to someone else is refused for that id and does not stop or leak anything about the others beyond "not found".
- **Cross-site posts:** any new `/_api/` route refuses a request without the session cookie and a cross-site request, the same way the existing routes do.
- **Keys and agents:** no key, HTTP API route or MCP tool gains make-public or any bulk action.
- **Take-down:** unchanged; an archived page serves nothing, as today.

## Acceptance criteria
1. A signed-in person can tick several pages and make them all public, make them all restricted, archive them all, pin or unpin them all, or put archived ones back, each in one action, with a confirmation for public and archive that names the pages.
2. Each page is authorized exactly as the one-page action authorizes it; a page the person does not own is refused; nothing outside the signed-in app can make a page public.
3. A partial failure leaves the successes done, the failures ticked and a plain message.
4. Moving in bulk, one-page actions, pins and folders work as before.
5. `npm run lint:react`, `npm run test:browser`, `npx vitest run --project workers` and `scripts/work-check lint` pass.

## Budget / stopping condition
About 110 tool steps. Stop and report if the work seems to need a change to a capability's authorization, to take-down, or to any content security policy.
Review rounds: 2
