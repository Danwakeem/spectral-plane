---
id: T-0179
title: Accepting an invite uses the name a person already has; the name step's field matches the app
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017]
risk: standard
---

## Objective
Founder, 2026-12-19, trying invites with a second account that was already signed in (shown as "Signed in as AI Writer"): the invite link opened "Choose the name others will see" with an unstyled text field. "The input box doesn't look like it fits with the main admin page on app.speck.page we should match styles here. Also we shouldn't have to enter a name if we are already logged in. It should just use the name we already have."

Cause, read from the code: an account has a sign-in name (`Session.name`, what the provider called the person at their last sign-in) and, separately, a chosen display name (`Session.displayName`), which is null until the person sets one. T-0176 asks for a name whenever `displayName` is null, although the person has a sign-in name. The server-rendered pages in `workers/api/src/app.ts` have no style for a text field.

AP-009: the rule lives in the capability, not the adapter. AP-017: test what matters.

## Scope
- `packages/core/src/capabilities.ts`, `readInvite` and `acceptInvite`: a person with no chosen display name whose sign-in name passes the display-name rules (`displayNameOf`) is not asked for a name. The offer says the name others will see. Accepting saves that name as their display name and accepts the invite, in one press. The name is saved only when the invite is accepted (an unusable, own, already-held or public link saves nothing).
- The name step remains only for a person whose sign-in name is empty or refused by the rules. It keeps working as it does now.
- `workers/api/src/app.ts`: the offer page shows one sentence naming what others will see (for example "People with access to this page will see you as NAME. You can change it in your profile."), only when the name is about to be taken from the sign-in name. The text field of the name step is styled to match the app's text fields (`workers/api/app/src/components/ui/input.tsx`: height, border, radius, padding, focus ring), in light and dark, in the stylesheet these pages already use. No script.
- `workers/api/README.md`: the invite bullet says this.
- Out: any change to who may accept, to limits, to how grants are stored; the profile screen; names shown elsewhere; the React app.

## Acceptance criteria
1. A signed-in person with a sign-in name and no chosen display name opens a usable invite link: they see the ordinary offer with Accept, not the name step, and a sentence that names what others will see.
2. They press Accept: they land on the page, they hold the grant, and their display name is now the sign-in name (trimmed and collapsed as `displayNameOf` does). The owner's Sharing list shows that name.
3. A person who already chose a display name: nothing about their name changes.
4. A person whose sign-in name the rules refuse (a reserved name, a refused character, too long, or empty) still gets the name step, and it works as before.
5. An invite that cannot be accepted (unusable, own, already held, public page) saves no name.
6. The name step's text field looks like the app's fields at phone and desktop width, light and dark. Shown by two screenshots in `result.md`'s folder or described from a real render; no automated test of appearance.
7. Tests in `workers/api/test/page-invites.test.ts` for 1 to 5. The existing invite tests pass; where a T-0176 test asserted the name step for a person who has a sign-in name, it is changed to match and the result says which.
8. `npx vitest run --project workers` passes. The app is rebuilt (`npm run build:app`) after the last source change, THEN the whole browser suite is run (`npx vitest run --config vitest.browser.config.ts`), and the result reports that order. Known here: the phone case of `app-comment-write-react` fails in this session's older Chromium on main too.

## Budget / stopping condition
About 80 tool steps. Stop and report if the fix would need a migration, or would change what `Session.name` is.
Review rounds: 2
