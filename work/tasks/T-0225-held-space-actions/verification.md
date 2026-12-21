---
task: T-0225
reviewer: independent-review
model: claude-opus-5-5
reviewed_head: d9b4cd7778a8f50c9b8e03ba62c4861a256c77bc
verdict: pass-with-notes
---

# T-0225 verification

Reviewed `git diff origin/main...HEAD` (contract 7fa4e17, code 730136b, result 48280d4) in `.worktrees/T-0225`. No product or test file was changed; the temporary mutations and the probe below were restored from copies, and `git status` was clean after each.

## What I checked

### 1. The four refusals, their order and the oracle (`packages/core/src/capabilities.ts`)
- `removeSpaceMember` (l. 3641), `setSpacePublicPages` (l. 3675, only when `publicPages === false`), `setSpaceMemberRole` (l. 3705), `deleteSpace` (l. 3728): each returns `fail("held", …)` right after `spaceToManage` succeeds and before any store call. `spaceToManage` gives a non-member the `spaceAccess` unknown-space answer and a non-Admin `refused`, so `held` only reaches a caller who is already an Admin of that space. No batch is involved before the check, so nothing is half written.
- `setSpaceMemberRole` checks the hold before it validates `role`, so a held Admin with a bad role gets `held`, not `400`. The caller is an Admin, so this tells them nothing new.
- `setSpacePublicPages`: a string `"false"` is not `=== false`, and it gets the `400 invalid_request` it got before. On then off: off is refused each time, so there is no bypass.
- The hold is read from the store on every call: `personOf` → `readSession` → `findSession`, with `held = inWindow && !establishedBefore(found)` (l. 2393). Nothing comes from the client or the screen.
- `app-react.ts` `spaceError` now maps `held` to `refusal("held", 403)`. Only the space routes use `spaceError`. Of the capabilities behind them, only `makeSpaceInvite` and the four above can return `held`, so access, revoke, leave and rename answer as before. `/_api/keys/make` keeps its own mapping, and the page invite (l. 4474) does not go through `spaceError`.
- Tests (section 5 of `app-spaces-settings.test.ts`): a held Admin gets `403 {"error":{"code":"held"}}` for role change, raise to Admin, remove, public pages off and delete, and the DB snapshot does not change. The same account through the older way gets 200. Turning public pages on while held gives 200. A held Sam (non-member), Vi (Viewer) and Cy (Contributor) get the same status and body as when unheld, and Sam's answer is also the same as for a space id that does not exist. These tests compare status and body text, not headers. I read the code instead: both answers come from the same `jsonAnswer` path, so the headers cannot differ.

### 2. Mutations (`npx vitest run --project workers app-spaces-settings`; baseline 18/18 passed)
| Removed / changed | Result |
| --- | --- |
| hold check in `removeSpaceMember` | 1 failed, 17 passed ("remove a member: expected 200 to be 403") |
| hold check in `setSpacePublicPages` | 1 failed, 17 passed ("public pages off: expected 200 to be 403") |
| hold check in `setSpaceMemberRole` | 1 failed, 17 passed ("role change: expected 200 to be 403") |
| hold check in `deleteSpace` | 1 failed, 17 passed ("delete: expected 409 to be 403") |
| hold check in `deleteSpace` moved **before** `spaceToManage` (would leak existence) | 1 failed, 17 passed, in the oracle test ("delete Sam: expected 403 to be 404") |

### 3. The changed invite answer (400 → 403 `held`)
- Before: `errorAnswer` default, i.e. `400 {"error":{"code":"invalid_request","message":"this session may not invite yet"}}`. The old README said "`400 held`", which was wrong about the code. Now: `403 {"error":{"code":"held"}}`, and the README is corrected.
- App: `lib/api.ts` `makeSpaceInvite` shows `heldWords("No link was made", "invite people")` for code `held`. Given the old 400 shape, it shows the server's words ("this session may not invite yet"). `space-invite-dialog.tsx` shows `done.message ?? FAILED`, so both shapes produce words. `setSpacePublicPages` and `said()` in `space-manage.tsx` use `heldWords`. The words are the same sentence as `make-key-dialog.tsx`, `account.tsx` and `app.ts` l. 679, with no second wording.
- Nothing else depends on the 400: grep of `scripts/smoke`, `workers/api/smoke-test`, `workers/view/browser-test` and the docs finds no use. The one changed assertion (`app-spaces-invites.test.ts`) is listed in the result with its reason, and it is tightened, not weakened (it now checks the whole body).

### 4. Other ways to the same effect (threat model: the attacker holds a held session on the victim's account)
- MCP and `/v1`: grep shows no space-management capability outside `app-react.ts`, and `app.ts` only has `acceptInvite`. There is no path from those surfaces.
- Rename: relabels only. Acceptable (see S-3).
- Revoke an invite: only reduces access, and an older way can undo it. Acceptable.
- Leave: affects only the victim's own membership. The last live Admin is refused. If another Admin exists, the victim can be re-invited. Recoverable, acceptable.
- Create a space: harmless.
- Public pages on: not refused, by contract. Making pages public is already possible to a held session for the account's own pages and is not what FDN-096 holds back.
- **Accepting a space invite plus moving pages: a real gap in the spirit of FDN-096. It is explicitly outside this contract and existed before this change, so it is a suggestion, not a block (S-1).** I proved it with a temporary probe appended to `app-spaces-settings.test.ts` (restored afterwards):
  1. Ada, the attacker's own account, is Admin of a space and makes a Contributor invite.
  2. Sam's held session accepts it: `303 /pages?space=<id>`.
  3. The held session posts `/_api/pages/move-space {artifactIds:[samPage], target: space}` and gets `200 … "moved":true`. The page's owner becomes the space.
  4. After the hold ends, Sam's unheld session, as a Contributor, cannot move it back: `"not_found","no such artifact"`.
  5. Ada reads the page: `GET /_api/pages/<id>?space=<id>` returns 200.

  The same works for a held Admin of the victim's own space moving that space's pages into a foreign space. The worker's argument that moving pages "does not change who has access" is wrong when the target space has other members.

### 5. Runs (in the worktree, at 48280d4)
- `npm run check`: exit 0.
- `npm run lint:react`: exit 0.
- `npm run build:app`: exit 0.
- `scripts/deploy-guard`: "ok (2 wrangler config(s))".
- `npx vitest run --project workers`: 66 files, **1679 passed**, 0 failed. `images.test.ts` "101st picture" did not fail in my run, so I did not need to compare with `origin/main`. Nothing in this diff touches pictures.
- `npx vitest run --project smoke` (alone): **55 passed**.
- `npx vitest run --config vitest.browser.config.ts spaces-manage-react`: **1 passed**.

### 6. FDN-027
The added lines contain no `useEffect`, `useLayoutEffect`, `useInsertionEffect`, `setTimeout`, `setInterval`, `eslint-disable` or `ts-ignore`/`ts-expect-error` (grep of `+` lines; the only hit is the contract's own text), and `lint:react` passes with `--no-inline-config`.

## Blocking findings
None. Every acceptance criterion holds, nothing that worked before breaks except the one invite assertion, which was deliberately changed and is listed, and the three boundaries (publish keys, take-down, what the viewer serves) are untouched.

## Suggestions
- **S-1 (worth a follow-up contract and a founder decision):** a held session can accept a space invite from someone else (`acceptInvite`, `capabilities.ts` l. 4618, no hold check) and move the account's pages into that space (`moveMyPagesToSpace`, l. 3746, no hold check). This transfers ownership of the pages to a space whose Admin may be the attacker, and the owner cannot take them back after the hold (probe above). This is the same lasting hand-over that FDN-096 refuses for keys and page invites. Possible rules: refuse `moveMyPagesToSpace` for a held session when the target is a shared space, or refuse accepting a space invite while held. Both are small. The first keeps joining possible.
- S-2: when an old cached app meets the new server, the invite dialog shows "No link was made. Please try again." for `held` (the old code read only `message`). This lasts only until the shell reloads. No action is needed.
- S-3: a held Admin can still rename a space, for example to mislead its members. That is cosmetic and an older way can undo it. If S-1 becomes a contract, rename could be reconsidered with it.
- S-4: the byte-equality test compares status and body. Adding `content-type` and `cache-control` to the comparison would match the contract's "status, body, headers" literally. By reading the code, the headers are already the same.

## Note from the executive

After this review the branch was replayed onto `origin/main` (T-0226 #281 and T-0224 #282, which change two React menu files and the browser test harness); no conflict and no file of this task changed. `reviewed_head` now names the replayed commit (d9b4cd7778a8f50c9b8e03ba62c4861a256c77bc; it was 48280d4). The checks were run again on the replayed branch. S-1 (a held session can accept a space invite and move the account's pages into that space) is being closed by T-0227.
