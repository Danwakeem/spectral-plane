---
id: T-0175
title: Invites are for private pages only
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017]
risk: boundary
---

## Objective
Founder decision 2026-12-18 (FDN-086): limit invites to private pages. Today `makePageInvite` (T-0168) works on a page of any visibility. A page that is public ("Anyone with the link") is already open to everyone, so an invite to it confuses more than it helps.

## Scope
- `makePageInvite` in `packages/core/src/capabilities.ts` refuses when the page's visibility is not restricted, with one clear sentence (for example "This page is public: anyone with the link can already open it. Make it private to invite people."). Use the error code the neighbouring refusals use.
- `acceptInvite` refuses the same way while the page is public (the invite is kept and works again if the page is made private); `readInvite` shows that sentence on the invite page instead of the Accept button. Decline still works.
- Nothing is deleted: existing grants and pending invites stay as they are when a page is made public, and a grant made earlier keeps working (an edit grant still lets that person's agent revise a public page).
- App: in Sharing (`workers/api/app/src/components/sharing.tsx`), a public page shows that sentence in place of the invite form; the list of people and pending invites, with Remove and Revoke, stays.
- `workers/api/README.md` updated. HTTP form posts in `app.ts` and the `/_api/` routes answer through the capability only (AP-009).
- Out: changing visibility rules, removing grants, organizations.

## Threat model
1. The refusal must not reveal anything to a caller who could not already see the page: the authorization check (owner / manage) still runs first, and a stranger still gets the same "no such" answer as before.
2. The invite page must not reveal a page's title or owner to a person who has not accepted beyond what it shows today.
3. No existing grant gains or loses access through this change.

## Acceptance criteria
1. Making an invite on a public page is refused over the app's form post; on a private page it works as before. Workers tests show both, and that a stranger's answer is unchanged.
2. Accepting a pending invite while the page is public is refused with the sentence and creates no grant; after the page is made private again the same link works. A workers test shows it.
3. An existing grant on a page later made public still lists under "Shared with me" and still works. A workers test shows it.
4. Sharing on a public page shows the sentence and no invite form (one assertion added to the existing `page-invites-react` browser test, or a workers test of the `/_api/` answer if the browser cost is over 15 s).
5. Every existing test passes; any expectation you must change (a test that invites on a public page) is listed in result.md with the reason. `npm run build:app`, `npx tsc --noEmit -p .`, `npm run lint:react`, `npx vitest run --project workers`, `npx vitest run --project smoke` and `scripts/work-check lint` pass. If `scripts/smoke` makes an invite on a public page, stop and report rather than change the smoke's meaning.

## Budget / stopping condition
About 80 tool steps.
Review rounds: 1
