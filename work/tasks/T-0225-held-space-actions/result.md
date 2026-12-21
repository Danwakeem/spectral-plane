# T-0225 result

Code commit: 730136b.

## What changed
- `packages/core/src/capabilities.ts`: `removeSpaceMember`, `setSpaceMemberRole`, `deleteSpace` and `setSpacePublicPages` (only when turning off) return `held` for a held session. The check comes after `spaceToManage`, so a non-member and a non-Admin get today's answers, and before any write.
- `workers/api/src/app-react.ts`: `spaceError` maps `held` to `403 {"error":{"code":"held"}}` for all space routes. **Existing assertion changed:** the invite's hold test in `app-spaces-invites.test.ts` expected `400` with "this session may not invite yet". The contract said the invite already answered 403 held; it answered 400 (it went through `errorAnswer`). It is now 403 held, one answer for all space routes, so the screen can tell the cases apart.
- Screen: `lib/api.ts` has `heldWords` (the same sentence as the key and account screens, "…address matched less than 7 days ago… Sign in with an older way to …"). `space-manage.tsx` uses it for `held`; the public-pages and invite calls do too. No control is disabled beforehand.
- `workers/api/README.md`: the invite, remove-member, public-pages, member-role and delete routes list `held`.
- Tests (`app-spaces-settings.test.ts`, section 5): held Admin refused with 403 held and nothing written, for role change, raise to Admin, remove, public pages off and delete; the same account with a session of the older way succeeds; turning public pages on is not refused; a held non-member, Viewer and Contributor get the same bytes as unheld (and the non-member the same as an unknown space).

## Acceptance
1. Removed each check in turn and ran `npx vitest run --project workers app-spaces-settings`: without the remove, role, delete and public-pages-off check, the held test failed each time (1 failed, 17 passed). Restored after.
2. `npm run check`, `npm run lint:react`, `npm run build:app`, `scripts/deploy-guard` pass. Workers project: 1678 passed, 1 failed (`images.test.ts` "101st picture", unrelated; passes alone, 91/91, so a flake under load). Smoke alone: 55 passed. Browser `spaces-manage-react`: 1 passed.

## Not verified / not done
- No browser test of the held wording on the screen (contract says none).
- Not refused on purpose (rename, leave, revoke an invite, move pages, create a space): I think none needs it. Rename and revoke only reduce or relabel; leave only affects the caller; moving pages needs Contributor or Admin and does not change who has access.
