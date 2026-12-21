# T-0220 result

## What changed
- New screen `/spaces/<id>` (`workers/api/app/src/routes/space-manage.tsx`, route in `main.tsx`), loaded through the router (`getSpaces`, and `getSpaceAccess` for an Admin only).
- Entry: the space picker on Pages (`space-picker.tsx`) offers "Manage space" (Admin) or "Leave space…" (Viewer, Contributor) when a shared space is chosen. Both lead to the same address; Personal has none.
- Admin: Invite someone (`components/space-invite-dialog.tsx`: role radios with one line each, link shown once in a dialog with Copy, "works once, for 7 days", "cannot be shown again"; state only in the dialog, mounted only while open, outside-click does not close while the link shows), Live invites with Revoke, Members (text names, "No name", role, since, "You", Remove with a confirm), Public pages switch (confirm when turning off; afterwards says how many were made private), Leave space. Other roles see only Leave space.
- Server refusals (last Admin) are shown in the server's words and the dialog stays open. Remove/Revoke/switch revalidate through the router; Leave navigates to `/pages`, whose loader reads the space list again.
- `lib/api.ts`: `SpaceData.publicPages`, `getSpaceAccess`, `makeSpaceInvite`, `revokeSpaceInvite`, `removeSpaceMember`, `leaveSpace`, `setSpacePublicPages`.
- S-1: `canIn` hides the visibility controls (Make public…/private, visitors, bulk bar entries) where `publicPages` is false; the page view hides "Make public…" for a private page in such a space.
- README: Spaces section updated.
- **Touched outside the app:** `workers/api/src/app-react.ts` (new exported `SPACE_VIEW`, served as a shell address) and `workers/api/src/app.ts` (`SPACE_VIEW` added to `HOP_ADDRESSES`, so a link from another site still arrives signed in). No capability, route, MCP or core change.

## Acceptance criteria
1. `spaces-manage-react.test.mjs` passes (Admin makes a space, moves a page in, opens Manage space, invites, guest accepts via `/invite/…`, appears as member, Admin removes them, guest then sees "not among yours").
2. Viewer and Contributor: the same test sets the guest's role to viewer, then contributor (SQL update) and asserts the screen shows only "Leave space" (no Invite, Remove, switch, members) and the picker says "Leave space…" and not "Manage space". Admin: the whole test.
3. Same test: after Done the secret is in no DOM, `location`, `history.state`, local/session storage or cookie; the DB holds only the hash.
4. Same test: "Make public…" is offered with public pages on, and gone after the switch is turned off.
5. `npm run check`, `npm run lint:react`, `npm run build:app`, `npx vitest run --project workers` (65 files, 1659 tests) pass. Browser (`npx vitest run --config vitest.browser.config.ts`): spaces-react, stay-signed-in, app-react, page-view-react, page-invites-react, no-sideways-scroll-react (53 tests, 51 s) and spaces-manage-react (1 test, about 11 s) pass. Added browser time: about 11–13 s, under 15 s.
6. Screenshots (2x, test data only): `/tmp/claude-0/s/646247094658/scratchpad/t0220-wide.png` (1280 wide), `t0220-phone.png` (390 wide, arcade theme), `t0220-link-dialog.png`, `t0220-picker.png`. I saw: stacked cards for invite/members/public pages/leave, no sideways scroll at 390 (checked with scrollWidth), buttons 40 px high on the phone. The first screenshots showed the switch's thumb misplaced (missing `left-0`); fixed and re-shot.

## Decisions beyond the contract
- Native radios in the invite dialog (as the page-share dialog does); the switch is a `role="switch"` button, since there is no switch component.
- Hid all visibility controls (not only "Make public…") in a space with public pages off, as its pages cannot be public.
- Added `SPACE_VIEW` to `HOP_ADDRESSES`.

## Not done / not verified
- Leave and the last-Admin refusal have no browser test (the server rules are tested in T-0217); I did not run them by hand in a browser.
- The dark theme and the arcade theme at wide width were not looked at; arcade only at phone width.
- `workers/view/test/sdk.test.mjs` was not run (known worktree failure).
