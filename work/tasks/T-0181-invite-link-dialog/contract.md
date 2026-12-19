---
id: T-0181
title: A new invite link is shown in a dialog in the app; the sign-in name is saved only where no name is set
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-003, AP-017]
risk: boundary
---

## Objective
Founder, 2026-12-19 (FDN-087): "I also think this should be a modal rather than a totally different page… so you don't loose your spot in pages." Asked how, given the rule that anything that creates or shows a secret stays a plain server-rendered form post with no script, the founder chose "Modal, invite links only": the rule is relaxed for invite links only (they work once, expire in 7 days, can be revoked). Publish keys stay server-rendered form posts.

Today `workers/api/app/src/components/sharing.tsx` posts a plain form to `POST /pages/<id>/invite` (`workers/api/src/app.ts`), which answers with a separate page, "Your invite link".

Also the one suggestion from T-0179's review: the sign-in name is saved just after an accept with an unconditional update.

AP-009: the capability decides; the adapter only carries. AP-003: one way to make an invite from the app, not two. AP-017: test what matters.

## Scope
- `workers/api/src/app-react.ts`: a session-only `/_api/` route that makes an invite through the existing `makePageInvite` capability and answers with the link once. It follows the rules every other `/_api/` write follows (the person's session, the form token, `jsonBody`'s origin and `Sec-Fetch-Site` checks) and is answered `Cache-Control: no-store`. No key and no allowed agent can call it. The capability is not loosened.
- `sharing.tsx`: making a link no longer leaves the screen. The link appears in a dialog (or in place inside the Sharing dialog) with a Copy button, the role it gives, and the same facts as today's page (shown this once; works once, for 7 days; whoever opens it first, signed in, can accept; revoke from Sharing). Closing it forgets the link: it is held only in the component's memory, never in the URL, history state, router data that survives navigation, `localStorage`, `sessionStorage`, a cookie, a log or an error message. The live-invites list updates without a reload. A refusal (public page, limit reached, not the owner) is shown in the dialog in the capability's words.
- Copy uses `navigator.clipboard.writeText` in the click handler; if it is refused, the link stays selectable and the person is told to copy it by hand. No `useEffect`, no timers (FDN-027).
- The old path is removed: `POST /pages/<id>/invite` and its "Your invite link" page in `app.ts`, with their tests moved to the new route. `GET`/`POST /invite/<secret>` (opening and accepting) are untouched.
- `packages/core` and `workers/api/src/store.ts`: when an accept takes the sign-in name (T-0179), the name is written only if the account still has no display name, and in the same batch as the accept if the store's batch allows it without a migration; otherwise a conditional update right after. A name the person set in the meantime is never overwritten.
- `workers/api/README.md`: the invite bullets. `AGENTS.md` is NOT edited (governance): put the proposed new wording of its `app.ts` row in `result.md`.
- Out: publish keys and every other secret (unchanged, server-rendered); who may invite; limits; the accept pages.

## Threat model
The invite link is a bearer secret for one grant on one page.
- A page's own content (the frame) must not be able to read it: the dialog is in the app document, never passed to the frame, never in a message to it.
- Another site must not be able to make or read one: the route refuses cross-site and no-origin writes as the other `/_api/` writes do, and needs the form token.
- It must not persist or leak: not in a URL, history, storage, cache (`no-store`), logs, or analytics; not rendered into the DOM after the dialog closes.
- A non-owner (a stranger, an invited viewer or editor) gets the same answer as before from the capability; the route adds no new way to learn that a page exists.
- The link is returned once, in the response to the request that made it; no route returns an existing invite's secret (only its fingerprint is stored).
- Publish keys: nothing in this change makes a key reachable from script.

## Acceptance criteria
1. Owner, private page, Sharing: choose a role, make a link: the link is shown without leaving the page view; Copy puts exactly that link on the clipboard; the Live invites list shows the new invite; closing and reopening Sharing does not show the link again.
2. Opening that link as another signed-in person and accepting works as before.
3. Public page, limit reached, a non-owner, a missing or wrong form token, a cross-site request: each refused; tests in `workers/api/test/app-*.test.ts` for the route, including that the response is `no-store` and that a key cannot call it.
4. After the dialog closes, the secret is not in the DOM, the URL, `history.state`, `localStorage` or `sessionStorage` (one browser test asserts this on the main path).
5. `POST /pages/<id>/invite` no longer exists (404 or the app's unknown-route answer), and nothing in the app posts to it.
6. The sign-in name is never written over a display name set in the meantime (a workers test).
7. One browser test of the main path (criteria 1 and 4), at one width. Existing invite browser tests are updated, not deleted or skipped.
8. `npm run lint:react` passes. After the LAST source change: `npm run build:app`, then `npx vitest run --project workers`, then the whole browser suite `npx vitest run --config vitest.browser.config.ts`, in that order, reported. The smoke project is run if a smoke step uses the old route.
9. Two screenshots of the dialog (desktop, phone) in the task folder, made with a throwaway local link.

## Budget / stopping condition
About 120 tool steps. Stop and report if the route cannot follow the existing `/_api/` write rules, if a migration would be needed, or if anything would make a publish key reachable from script.
Review rounds: 2
