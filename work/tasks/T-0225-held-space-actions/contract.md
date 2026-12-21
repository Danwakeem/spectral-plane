---
id: T-0225
title: "Spaces: a held session cannot manage a space"
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: boundary
---

## Objective
FDN-096 (the founder, 2026-12-21, on the board card "Decide: limit a freshly joined sign-in on space management?": "I agree with the recommendation on joining accounts"). For 7 days after a second way to sign in is joined to an account because its address matched, a session that came in by the new way is held (`Session.held` in `packages/core/src/capabilities.ts`): it makes no key, allows no agent, makes no page or space invite and removes no other way, so that a wrong join cannot take the account over before its owner notices. The space actions of T-0217 and T-0221 do not check the hold (T-0221 verification, S-1). The recommendation the founder agreed to: refuse them for a held session, the way keys and invites are refused.

## Scope
1. In `packages/core/src/capabilities.ts` (AP-009), a held session is refused with the existing `held` error (as `makeSpaceInvite` does) in:
   - `setSpaceMemberRole` (every role change, not only raising to Admin: lowering another Admin harms as much),
   - `removeSpaceMember`,
   - `deleteSpace`,
   - `setSpacePublicPages` when it turns public pages off (turning them back on is not refused, as with the address-matching setting).
   Order: a non-member and a member who is not an Admin get exactly the answers they get today (no new existence or role oracle); only a caller who would otherwise be allowed gets `held`.
2. `workers/api/src/app-react.ts`: those routes answer `403` with code `held`, as `POST /_api/spaces/invite` and `/_api/keys/make` do.
3. The manage screen (`workers/api/app/src/routes/space-manage.tsx`): when the server answers `held`, the screen says so in the plain words the app already uses for a held session elsewhere (find them; reuse, do not invent a second wording), and nothing else changes. No disabling of controls beforehand unless the screen already knows the session is held without a new request.
4. Not refused, on purpose: rename, leave, revoke an invite, moving pages, creating a space. Say in the result if you think one of them should be, with the reason; do not build it.
5. Tests in the workers project (extend `workers/api/test/app-spaces-settings.test.ts` or the file where the invite's hold is tested; follow how an existing test makes a held session): for each of the four actions, a held Admin session is refused and nothing is written; the same account's session that came in by the older way succeeds; a held non-member and a held non-Admin get the same bytes as an unheld one. No new browser test; `scripts/smoke` unchanged unless an existing step breaks.
6. `workers/api/README.md`: the four routes list `held`.
- Out of scope: MCP and `/v1` (agents cannot do these), the length of the hold, any other screen.

## Threat model
- An attacker who controls a provider account whose address matches the victim's joins it to the victim's account and, inside the hold, uses the victim's Admin role to raise an accomplice member to Admin, remove members, delete an empty space or switch public pages off (making the space's public pages private). After this task each is refused until the hold ends or the owner acts from an older way.
- Oracle: the `held` answer must not tell a non-member that a space exists, nor tell a Viewer or Contributor anything new.
- The hold is read from the session at each call (`personOf`), not cached in the screen.
- The refusal must come before any write, including inside batches.

## Binding rules
FDN-027: no `useEffect`, `useLayoutEffect` or `useInsertionEffect`; no `setTimeout` or `setInterval`; no lint suppressions. No migration. Do not weaken or delete an existing test; if an existing assertion must change, list it with the reason.

## Acceptance criteria
1. Each of the four refusals has a test that fails when the check is removed (say which you tried).
2. `npm run check`, `npm run lint:react`, `npm run build:app`, `scripts/deploy-guard`, `npx vitest run --project workers`, `npx vitest run --project smoke` (alone, not together with other projects) and the browser test `spaces-manage-react` pass.

## Budget / stopping condition
About 70 tool steps. Do not use `git stash`. Never run `playwright install` or `npm run test:browser`, never reach the Cloudflare account. Scratch files only under `/tmp/spectral-plane/T-0225/`. Commit on this branch; do not push. Write `result.md` next to this contract and set `status: in-review`.
Review rounds: 0
