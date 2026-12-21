---
id: T-0220
title: "Spaces: the app's screen to manage a space (invite, members, leave, public pages)"
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: boundary
---

## Objective
FDN-091: "We will need a way to create and manage spaces. The manage spaces page should just allow you to invite people." The routes exist since T-0217 (`workers/api/README.md`, Spaces section; `workers/api/test/app-spaces-invites.test.ts`): `POST /_api/spaces/invite`, `GET /_api/spaces/access`, `POST /_api/spaces/revoke-invite`, `remove-member`, `leave`, `public-pages`, and `publicPages` on `GET /_api/spaces`. This build adds the screen. No capability or route changes.

## Scope
1. A way into the screen from the space picker on Pages when a shared space is chosen ("Manage space" for an Admin; for a Viewer or Contributor an entry that offers only "Leave space"). Its own address in the app (for example `/spaces/<id>`), loaded through the router, with a link back to the space's pages. Personal has no such screen.
2. Admin, invite: choose a role (Viewer, Contributor, Admin, each with one plain line saying what it may do: Viewer sees and comments; Contributor also edits pages; Admin does everything and invites), press a button, and the link is shown once in a dialog with Copy, the words that it works once, for seven days, and cannot be shown again. FDN-095 (`AGENTS.md`, the `app.ts` row): the link is held in component state only, never in browser storage, the address, history state, a router cache or a log, and is gone when the dialog closes. Follow `workers/api/app/src/components/make-key-dialog.tsx` (T-0219) if it is on your base, otherwise the page invite dialog, for the pattern.
3. Admin, live invites: role, made and expiry dates, Revoke. The list never shows a link.
4. Admin, members: name (drawn as text; "No name" when null), role, since, "You" on the caller's row, Remove with a confirm step that says what removing does (they lose the space's pages at once, and invite links they made stop working). The server's refusal for the last Admin is shown in its own words.
5. Leave space, for every role, with a confirm step; afterwards the person lands on Personal and the space is gone from the picker. The last Admin's refusal is shown in the server's words.
6. Admin, the public-pages setting: a switch with one line of explanation. Turning it off asks first, saying that public pages of the space become private; afterwards it says how many were made private (`madePrivate`).
7. Where `publicPages` of the current space is false, the app does not offer "Make public…" (or its equivalent) for that space's pages, on Pages and in the page view; this closes T-0212's note S-1. The server already refuses it.
8. One browser test of the main path in `workers/view/browser-test/` (a new `spaces-manage-react.test.mjs` or an extension of `spaces-react.test.mjs`): an Admin makes an invite and sees the link once (and it is not in the address, history state, local or session storage after the dialog closes), a second person accepts it through `/invite/…` and appears in the members list, the Admin removes them. One width. Say the added browser time in the result; more than 15 s needs a reason.
9. `workers/api/README.md`: the screen, in the Spaces section.
- Out of scope: renaming or deleting a space, changing a member's role, any capability, route, MCP or `/v1` change, email.

## Threat model
- The invite link is a secret that gives membership. It must exist in the browser only in the open dialog's state: not in storage, the address, history, a loader result that is revalidated or cached, an error message, a log, or anything "Copy link" copies elsewhere.
- Names of members and spaces are written by people: draw them as text only.
- The screen must not show a non-Admin what the server would not answer; it reads only what the routes answer and treats a refusal as the server's word. Hiding a button is never the protection: every action stays refused by the server (already tested in T-0217; do not weaken those tests).
- After Remove or Leave, nothing of the space stays on screen from an earlier load (revalidate through the router).

## Binding rules
FDN-027: no `useEffect`, `useLayoutEffect` or `useInsertionEffect`; no `setTimeout` or `setInterval`; no lint suppressions. The Pages heading row and the rows below it must stay where the loading shapes draw them (`workers/view/browser-test/stay-signed-in.test.mjs` checks it; run it). Use the app's existing components (shadcn/ui dialogs, tags, menus) and both themes' conventions (the arcade theme is boxy); look at your screen at a phone width and a wide width and say what you saw.

## Acceptance criteria
1. The main path of scope item 8 works in a browser.
2. A Viewer and a Contributor see only Leave; an Admin sees everything; say how you checked each role.
3. The link is shown once and leaves no trace (the test of item 8 checks it).
4. With public pages off, "Make public…" is not offered in that space.
5. `npm run check`, `npm run lint:react`, `npm run build:app`, `npx vitest run --project workers`, and the browser tests `spaces-react`, `stay-signed-in`, `app-react`, `page-view-react`, `page-invites-react`, `no-sideways-scroll-react` and your new one pass.
6. Screenshots (2x) of the screen as Admin at a wide and a phone width, and of the link dialog, saved to `/tmp/claude-0/s/646247094658/scratchpad/t0220-*.png`; no real invite link of production in them (test links only).

## Budget / stopping condition
About 110 tool steps. Do not use `git stash`. Never run `playwright install` or `npm run test:browser` (use `npx vitest run --config vitest.browser.config.ts <names>`), never reach the Cloudflare account. Commit on this branch; do not push.
Review rounds: 0
