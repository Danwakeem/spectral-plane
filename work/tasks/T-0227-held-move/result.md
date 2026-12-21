# T-0227 result

Code commit: 6b5aafd.

## What changed
- `packages/core/src/capabilities.ts` `moveMyPagesToSpace`: a held session gets `fail("held")` at the point just before `store.movePage`, i.e. only after every check that tells a caller nothing new (target space access, page known and allowed, already-there, archived/taken down). So a non-member, Viewer, Contributor, grantee, unknown page/space and a page already in the target get exactly today's bytes; only a caller who would have moved a page gets `held`. Personal and shared spaces alike, both directions.
- `workers/api/src/app-react.ts`: the move route uses `spaceError`, so `held` is `403 {"error":{"code":"held"}}`. Other codes map as before.
- `workers/api/app/src/lib/api.ts` `movePagesToSpace`: on `held` the message is `heldWords("Nothing was moved", "move pages between spaces")`. Both callers (Pages bulk bar/menu and the page screen) already show the answer's message in the Move dialog, so one page and bulk both show the app's held sentence. No React effect or timer added.
- `workers/api/README.md`: the move route lists `held`.
- Tests: `workers/api/test/app-spaces-move.test.ts`, new group at the end (2 tests). No existing assertion changed.

## Scope answers
1. **One answer for the whole call**, not per page. A held caller returns `held` at the first page that would move; nothing was written before (earlier pages in the loop were only no-op or refused), so no partial write. It leaks nothing: the answer only says "at least one page of yours is movable", which the caller learns from an unheld session anyway.
5. Accepting a space invite while held: I agree it stays allowed. It adds access and the harm was the move; with the move closed the hand-over of S-1 is shut (the attacker can no longer receive the account's pages, nor strip a space).
7. Out of scope question: an agent key cannot move a page between spaces. `POST /_api/pages/move-space` is session and form token only; there is no `/v1` or MCP route (existing test asserts `/v1/pages/move-space` answers ≥ 400, and `spaces-agents.test.ts` checks the app routes refuse a key). A held session cannot make a key (T-0225-era check in `makeMyKey`), so no route around.
2. Moving between folders inside one space is untouched.

## Acceptance
1. Removed the `held` line in `moveMyPagesToSpace`, ran `npx vitest run --project workers app-spaces-move`: 1 failed, 14 passed (the held refusal test); restored. The byte-equality test passes with or without the check by design (it guards the order). I did not separately remove the route mapping; the refusal test asserts 403 and the exact body, which `errorAnswer` would not give.
2. `npm run check`, `npm run lint:react`, `npm run build:app`, `scripts/deploy-guard`: pass. `npx vitest run --project workers`: 66 files, 1681 passed. `npx vitest run --project smoke`: 55 passed. Browser `spaces-react bulk-react`: 2 files, 9 passed.

## Not verified / not done
- No browser test of the held wording in the Move dialog (contract: none); it is the same message path the dialog uses for any server refusal.
- Rename and the length of the hold untouched.
