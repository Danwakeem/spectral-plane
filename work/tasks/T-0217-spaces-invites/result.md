---
id: T-0217
status: in-review
---

# T-0217 result: invites to a space, members, leave and remove, the public-pages setting (routes)

## What I built

- **Capabilities** (`packages/core/src/capabilities.ts`, exported from `index.ts`): `makeSpaceInvite`, `listSpaceAccess`, `revokeSpaceInvite`, `removeSpaceMember`, `leaveSpace`, `setSpacePublicPages`. Each goes through `spaceAccess` / `roleOf` first (helper `spaceToManage`): a person who cannot see the space gets the one "no such space" answer before any other input is judged; a member who is not an Admin gets `refused` with words ("only an Admin of a space can …."). All are session-only (`personOf`, form token on every write). `makeSpaceInvite` also refuses a `held` session.
- **Accepting** reuses the page-invite machinery: `readInvite` / `acceptInvite` / `declineInvite` and the `/invite/<secret>` pages. They look for a page invite first and then a space invite with the same fingerprint, so the signed-out page, the sign-in hop and resume (`invite=<secret>` cookie), Accept / No thanks, the display-name step (`nameStep`, now shared), secret generation (`INVITE_SECONDS`, 32 random bytes hex, SHA-256), `INVITE_SECRET`, the `invites` table and the account join's `created_by` move are the same code. New view kinds: `space_offer`, `space_own`, `space_already`, `space_full`. Server-rendered pages are in `workers/api/src/app.ts` (`offerPage`, `spaceFullPage`).
- **Store** (`packages/core/src/store.ts` interface, `workers/api/src/store.ts` on D1): `makeSpaceInvite`, `spaceInviteOf`, `acceptSpaceInvite`, `revokeSpaceInvite`, `liveSpaceInvites`, `spaceMembers`, `removeSpaceMember`, `setSpacePublicPages`; `listSpaces` also returns `publicPages`. New SQL helpers `spaceAdminSql` (live account with an admin row in a real space) and `creatorSuspendedSql`.
- **Routes** (`workers/api/src/app-react.ts`, one case each, session-only): see the shapes in `workers/api/README.md` ("Invites, members and the setting"). `GET /_api/spaces` now carries `publicPages`.
- `workers/api/README.md`, `scripts/smoke` (the existing Spaces step: the six new routes refuse no session with 401, a foreign Origin with 403, a key with 403; the step's "ok" line is unchanged, so `smoke.test.mjs` needed no edit).
- Tests: `workers/api/test/app-spaces-invites.test.ts` (29 tests).

## Decisions where the contract left room

- **No migration.** `invites` already holds `kind` free text, `target_id` and a role; the member handle needs no column. So `rollback.test.ts` is untouched and `0028` is still free.
- **Member handle.** HMAC-SHA-256 under the Worker's author-key secret over `space:<spaceId>:<accountId>`, 32 hex (the page grant handle's function `authorKeyOf`, with `space:<id>` in the place of the page id). It is not the account id, differs in every space, is not a page author key, and resolves only inside the space it was listed for (Remove looks the handle up among that space's own members). Same weakness as the page handle: if the secret is empty it is guessable only by someone who already knows an account id.
- **One list route.** `GET /_api/spaces/access?space=<id>` returns members, live invites, `publicPages` and the maxima together (as `listPageAccess` does), rather than separate members and invites routes. It adds `you: true` on the caller's own row so a screen can say "leave".
- **Invite lifetime:** `INVITE_SECONDS`, 7 days, the same constant as page invites (R-0026 also says 7 days).
- **Pins of a removed member (T-0211 S-5):** deleted in the same batch as the member row (also on leaving).
- **Grants of a removed member** on the space's pages are deleted too, so that "reads nothing of the space at the next request" is true also for a person who once accepted a page invite there. Not in the contract; say if you want it left.
- **Page invites** a removed member made on the space's pages are revoked explicitly (`revoked_at` set) as well as being dead by `mayShare`; invites on their own personal pages are untouched. Their live space invites are revoked in the same batch.
- **Already a member:** accepting a link that gives no more than the person has spends nothing ("You already belong"); a link that gives a higher role raises the role and is spent; a person never lowers a role. Maker accepting their own link: "your own invite link", nothing spent (as page invites).
- **Caps on accept** apply only to a person new to the space; a role raise needs no new place.
- **A space whose creator is suspended** takes no invite (`409`) and no accept. Its Admins keep management of members and the setting (consistent with S-7, still the founder's decision). A Viewer or Contributor there gets the stranger's answer (not a refusal), because they cannot see the space.
- **Wording.** Refusals: `only an Admin of a space can <invite people | see who belongs to it | revoke an invite | remove a member | change whether it allows public pages>.` (403 `refused`); last Admin: `this is the last Admin of the space, and a space needs one. Invite someone as an Admin first.` (409, since changing a role is out of scope); full: `This space has 50 members, the most there can be. Ask an Admin of the space to make room, then use the link again.` and `You belong to 20 spaces, the most there can be. Leave one, then use the link again.` (said only on the accept page and in the accept refusal, to a person holding a live link).
- **After accepting:** `303` to `/pages?space=<id>`, never the secret.
- **Public-pages setting off:** besides the public pages (counted in `madePrivate`), every other visitor edit of the space's pages is cleared in the same batch.
- **`whoami.spaces` is unchanged** (`{id, name, role}`): `publicPages` is added only to `GET /_api/spaces`.

## Acceptance criteria

1. **Flow:** `app-spaces-invites.test.ts` "an Admin invites a person, who accepts and works as a Contributor": Admin makes a Contributor link, a second person accepts through the pages, sees the space with role contributor in `GET /_api/spaces`, copies a template into it, is refused the members list, and the link does not work a second time. Pass.
2. **Threat model, line by line** (the test file's eight groups): link as a secret (hash, 7 days, single use, revoke, expiry, maker demoted, maker removed, creator suspended, deleted space, no replay; no secret in any other answer); roles and non-member answers (byte-for-byte stranger's answer on all five routes, 403 for Viewer and Contributor, no session / bad token / foreign Origin / key refused, `held` refused); caps under requests at once (50 invites, 50 members, 20 memberships); no role by accepting twice, accept racing revoke, or the join (two join tests: links follow the survivor and cannot be used by the survivor on themself; higher of two roles; a dead maker's link stays dead); last Admin (leave, remove, two at once); removed member's reads by the app, `/v1`, MCP and publish by key, pins, grants and invites; the setting; no account id, sign-in name, token or key in any answer. Pass.
3. **Setting:** off makes three public pages private in one action and answers `madePrivate: 3`, clears visitor edits, the viewer RPC (`viewArtifact`, `viewPage`) refuses them, `writeState` refuses a visitor write, other spaces and personal pages are untouched, a make-public by single route, bulk or move is refused while off, a make-public at the same moment leaves no public page; `publicPages` shows on `GET /_api/spaces` for Viewer, Contributor and Admin. Pass.
4. **Checks** (in the worktree `T-0217`, at the head of this branch):
   - `npm run check`: pass. `npm run lint:react`: pass. `npm run build:app`: pass. `scripts/deploy-guard`: ok (2 wrangler configs).
   - `npx vitest run --project workers`: 65 files, **1659 passed** (before: 1630; +29 new).
   - `npx vitest run --project view`: 444 passed, 1 failed: the known `sdk.test.mjs` environment failure in a worktree.
   - `npx vitest run --project smoke`: 55 passed. (A first run under heavy load from other sessions' runs on the same machine failed on timeouts and port crowding, with several of my own runs overlapping; the clean run is the one counted.)

## Edits to existing tests

Only `workers/api/test/app-spaces.test.ts`: two `toEqual` on the exact list of `GET /_api/spaces` gained `publicPages: true` (lines 131 and 382). This follows from the contract's own scope item 4 (`publicPages` on that route); no expectation was weakened. `rollback.test.ts` and `smoke.test.mjs` are unchanged.

## Not done / not verified

- The React manage screen and the invite dialog (T-0218), changing a member's role, renaming or deleting a space, MCP and `/v1` (out of scope).
- **Not run:** `npm run test:browser` (no screen changed). Production, the Cloudflare account and Browser Run were not reached.
- True concurrency on D1: tests run in Miniflare, where batches are serialized; every cap and the last-Admin rule are in the first statement of a batch, which holds the same way on D1.
- The deleted-grants rule above and the creator-suspended behaviour are my reading; both are easy to change.
- A `held` session is simulated by writing `accounts.email_joined_at` and a later identity time, not through a real join flow.
