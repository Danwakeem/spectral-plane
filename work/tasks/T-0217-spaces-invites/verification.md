---
task: T-0217
reviewer: independent-review
model: claude-opus-5-5
reviewed_head: 623bf72936c9756068efca712e83f2d522289786
verdict: pass-with-notes
---

# T-0217 verification: invites to a space, members, leave and remove, the public-pages setting

I reviewed `81e6ae5..cdb8b01`, which holds the contract commit and the build commit. First I read `AGENTS.md` ("What matters now", the code map, and the row on secrets shown once), `work/README.md`, the contract with its threat model, and `result.md`. Then I read the whole diff:

- the six capabilities, `spaceToManage`, `memberHandle`, `readSpaceInvite`, `nameStep` and the changes to `readInvite`/`acceptInvite` in `packages/core/src/capabilities.ts`;
- the store interface and its D1 SQL in `workers/api/src/store.ts`: `makeSpaceInvite`, `spaceInviteOf`, `acceptSpaceInvite`, `revokeSpaceInvite`, `liveSpaceInvites`, `spaceMembers`, `removeSpaceMember`, `setSpacePublicPages`, `listSpaces`, and the helpers `spaceAdminSql` and `creatorSuspendedSql`;
- the routes in `app-react.ts`, the accept pages in `app.ts`, `scripts/smoke`, the README and the new test file.

I also wrote 8 throwaway probe tests and made 4 mutations. The probes are not committed; a copy is in `/tmp/spectral-plane/T-0217-review/zz-review-t0217.test.ts`.

## What I ran (in the worktree, at the reviewed head)

| Command | Result |
| --- | --- |
| `npm run build:app` | built, exit 0 |
| `npm run check` | exit 0 |
| `npm run lint:react` | exit 0 |
| `scripts/deploy-guard` | `deploy-guard: ok (2 wrangler config(s))` |
| `npx vitest run --project workers` (without my probes) | 65 files, **1659 passed** |
| `npx vitest run --project smoke` | first run, under load from another reviewer's runs: 2 failed / 53 passed. The passing case failed in 1.2 s on the T-0213 line "space: publishing into an …", and one fault run printed `space: nothing was published: unexpected response body`. Both lines belong to a step this diff does not touch. Rerunning the passing case alone passed. A second full run gave **55 passed**. |
| `npx vitest run --project view` | 444 passed, 1 failed: the known `sdk.test.mjs` vendored-files failure in a worktree |
| My probes (`zz-review-t0217.test.ts`, removed afterwards) | 6 passed. P5 and P6 are observations written to fail so that they print the answer (below). |

`git diff 81e6ae5..HEAD --stat -- workers/api/test` shows only the new `app-spaces-invites.test.ts` (+835) and `app-spaces.test.ts` (4 lines). Those 4 lines are the two `toEqual` that gained `publicPages: true`; nothing else in an existing test changed. No migration, `mcp.ts`, `http.ts`, `view.ts` or `workers/view/` file is touched.

## Reading the writing statements

- **`makeSpaceInvite`.** It inserts with `INSERT … SELECT … FROM spaces`, only if `spaceAdminSql(sp.id, by)` holds (a live, unsuspended, unabsorbed account with an admin row in a real space), the creator is not suspended, and the count of live `kind='space'` invites is `< 50`. All of this is in one statement.
  - The secret is 32 bytes from `getRandomValues`. Only `sha256Hex` of it is stored, in a `fingerprint` column that is `UNIQUE`.
  - The route answers with `jsonAnswer` (`no-store`), with no cookie and no `Location`. It builds the link on `APP_ORIGIN`.
- **`acceptSpaceInvite`.** The first statement is an `UPDATE invites` filtered by `kind='space'`. It spends the invite only if all of these hold:
  - the invite is unused, not revoked and not expired;
  - its role is valid;
  - the person is not the maker, and is live;
  - the maker is still `spaceAdminSql` of the target space;
  - the creator is not suspended;
  - either the person is not a member and the member and membership counts are `< 50` and `< 20`, or the person is a member with a lower rank than the invite gives.

  The second statement upserts the membership only where the first spent the invite. Its `ON CONFLICT … WHERE rank(excluded) > rank(existing)` means a role is never lowered. So everything the contract asks for is re-checked in the writing statement.
- **Kinds are separate everywhere.**
  - The page-side `inviteOf`, `acceptInvite`, `revokeInvite`, `liveInvites` and their counts all filter `kind = 'page'`.
  - The space side filters `kind = 'space'`, and `revokeSpaceInvite` also filters `target_id = space`.
  - `readInvite` falls through to the space lookup only when the page lookup finds no row. A dead page invite stays "unusable" and is never retried as a space invite.
- **`removeSpaceMember`.** The `DELETE` re-checks, as it writes, that the caller is the person leaving or a live Admin (`spaceAdminSql`). It also refuses to delete an admin row when the space's admin count is `<= 1`. The other statements in the batch are guarded by "the row is gone": they revoke the person's space invites, revoke their page invites on the space's pages, and delete their pins and their `account` grants on the space's pages. D1 runs a batch as one transaction, so two leaves at once are serialized and the second sees the count after the first.
- **`setSpacePublicPages`.** The first `UPDATE spaces` is guarded by `spaceAdminSql`. The next two statements run only if `public_pages = 0` is now true *and* the caller is still an admin. They set `visibility = 'restricted'` and `visitor_edits = NULL` on public pages, then clear any other `visitor_edits`. `madePrivate` is the change count of the second statement.
- **Member handle.** It is `authorKeyOf("space:<id>", accountId, EMAIL_MATCH_KEY)`, through the same `personContext` as page handles. Remove resolves it only among `spaceMembers(space)`.
- **`createdBy` gives no role.** `roleOf` gives no rights to `createdBy` on a space-owned page. So a removed member who published pages into the space keeps nothing on them.

## Probes (my own tests)

- **P1. Non-member and suspended-creator Viewer, byte for byte, with headers.**
  - On all six routes (access, invite, revoke-invite, remove-member, leave, public-pages), a non-member got the same status, body text and headers (date excluded) for the real space as for a random UUID.
  - After the creator was suspended, a Viewer of that space got the same on all six. **Pass.**
- **P2. Kind confusion.** **Pass.**
  - A page-invite id sent to `/_api/spaces/revoke-invite` got 404.
  - A space-invite id sent to `/_api/pages/access/revoke-invite` got 404, both with the space's page and with the space id as `artifactId`. No row was revoked.
  - The page's access list (`GET /_api/pages/<id>/access`, 200) shows the page invite and not the space invite. The space's list does not show the page invite.
  - Accepting the space link gives a membership and no `page_grants` row.
- **P3. Cross-space handle.** Cy is in both A and B. Cy's handle differs per space, and B's handle sent to A's remove route is `404 no such person`. Both memberships remain. **Pass.**
- **P4. Contributor and dead links.** A Contributor's `/access` is 403 and carries no member name. A revoked link opened by a stranger shows the unusable page without the space's name. **Pass.**
- **P7. A page invite on a space page.** Accepting it redirects to `/pages/<id>` and gives no membership. **Pass.**
- **P8. A removed Admin's open session.** It gets 404 on invite, setting and list. At store level, the same account's `makeSpaceInvite` is `"none"`, `setSpacePublicPages` is `null`, and `removeSpaceMember` of the other Admin is `"refused"`. So the rule is in the statement, not only in the capability. **Pass.**
- **P5 (observation).** Ada and Bo are Admins, and Bo is suspended. Ada leaves: `200 {"left":true}`. The space is left with only a suspended Admin (S-1).
- **P6 (observation).** A Viewer of a space whose creator is suspended cannot leave it: `404 no such space` (S-2).

## Mutations (each restored with `git checkout`; `git status` is clean)

| Mutation in `workers/api/src/store.ts` | Result in `app-spaces-invites.test.ts` |
| --- | --- |
| Remove the last-Admin clause from the `DELETE` | 2 tests fail: "never the last Admin" and "two Admins at once" |
| Remove `spaceAdminSql(sp.id, invites.created_by)` from the accept `UPDATE` | 1 test fails: "is refused as one unusable page whatever the reason" |
| Remove the member-count cap `< ?4` from the accept `UPDATE` | 1 test fails: "takes at most 50 members" |
| Turn the make-private statement of `setSpacePublicPages` into a no-op | 1 test fails: "makes the space's public pages private in one action" |

## Checks against the brief

- **AP-009.** Every capability goes through `personOf` (with the form token on writes), then `spaceAccess`/`roleOf`, before any other field is judged. The store re-checks admin rights in every write. The routes are one case each, map `refused` to 403 and everything else through `errorAnswer`. They hold no logic of their own.
- **Invite secret.**
  - It is random, stored hashed, single use and expires after 7 days.
  - It is answered once, with `no-store`.
  - The success redirect is `/pages?space=<id>`, with no secret.
  - The name step re-renders without a redirect.
  - There is a cap of 50 live invites, counted in the statement.
  - Signed out, the secret travels in the same `invite=` authorize cookie that page invites already use. That is unchanged.
- **Accept.** Every condition in the brief is in the writing statement (see above).
  - Two accepts of one link give one membership (test "accepted by one of two people at once"). An accept racing a revoke is also tested.
  - A role is never lowered.
  - A held session may accept, as for page invites. It may not make an invite (tested).
  - The account join is tested both ways.
- **Remove and leave.**
  - The last-Admin rule is in the statement and holds for two requests at once (tested, and confirmed by mutation).
  - The handle cannot be used in another space (P3). It is an HMAC under the Worker secret, so it cannot be reversed to an account id.
  - A removed member loses membership, pins, grants on the space's pages and the invites they made, in one batch.
  - The next request by app route, `/v1`, MCP `get_artifact` or publish by key is refused (test, and P8).
  - The viewer serves no restricted page to anyone, so there is nothing more to check there.
- **Public-pages setting.**
  - Turning it off makes N pages private and clears visitor edits in one batch, and the answer says N.
  - Afterwards `viewArtifact` and `viewPage` refuse those pages and `writeState` refuses a visitor write.
  - Making a page public is refused by the single route, bulk and move. The writing statement of `setVisibility` refuses too.
  - A make-public that races the switch leaves no public page.
- **`nameStep` and page invites.** `nameStep` only lifts out the existing code. All page-invite test files pass unchanged.
  - `inviteAnswer` now maps a `limit_reached` to the space-full page. The page path never returns `limit_reached`, so page invites behave as before.
- **`scripts/smoke`.** The diff only adds lines, in the existing Spaces step: 401 with no session, 403 for a foreign Origin, 403 for a key, and a fixed body on the read. It reads no state, so I see no new source of flakiness. The first run's failure was in an earlier, unchanged step under machine load, and passed on rerun.
- **README.** The "Invites, members and the setting" section matches the code: shapes, status codes, words, the handle construction, and the batch contents including the deleted grants and pins.

## Findings

No blocking findings. No acceptance criterion fails in real use, no existing behaviour breaks, and the boundaries hold: who may read and act on a page, publish keys, take-down, and what the viewer serves.

## Suggestions

- **S-1. Last Admin and suspended Admins.** The last-Admin count includes suspended Admins (P5). A live Admin can therefore leave, or remove the other live Admin, so that the only Admin left is a suspended account, and nobody can manage the space until that account is restored. This opens no boundary. Consider counting only live Admins (`spaceAdminSql`) in the `DELETE`'s guard when T-0218 or build 7 touches this.
- **S-2. Leaving a suspended creator's space.** A Viewer or Contributor of a space whose creator is suspended cannot leave it (P6, the stranger's answer). The membership still counts toward their 20. It is consistent with "they cannot see it", and S-7 is still the founder's to decide. Note it for that decision.
- **S-3. Choosing the full page by its wording.** `inviteAnswer` picks the full page with `done.error.message.startsWith("You belong")`. It is correct today but depends on wording. Carrying `why` as data would be sturdier.
- **S-4. Concurrency is only shown in Miniflare.** The concurrency tests run where batches are serialized, so true parallelism on D1 is argued from the "check in the writing statement" design (which I confirmed by reading) rather than shown. The worker says the same in `result.md`.
- **S-5. Smoke flakiness under load.** The smoke suite was flaky under load in the unchanged T-0213 "space: publishing" step: `nothing was published: unexpected response body`, and the passing case failing after 1.2 s. This is not caused by this diff. If it recurs in CI it deserves its own look.

## Not verified

- Real D1 concurrency, production, the Cloudflare account and Browser Run were not reached.
- `npm run test:browser` was not run, because no screen changed.
- A held session was only exercised through the worker's own test, which writes the hold columns by hand.

## Note from the executive

The branch was reviewed at `cdb8b01408a8a2586f953b16293fc54a781c501f` on base `81e6ae5`. Before shipping it was replayed onto `main` after #270, #271 and #272 merged; the code commit is now `623bf72936c9756068efca712e83f2d522289786` and `reviewed_head` points to it. One conflict, in `workers/api/README.md`: T-0214 and T-0217 each added a paragraph before the "Not yet" line. Both paragraphs are kept, with T-0217's "Not yet" line, in which "the manage screen (T-0218)" now reads "the manage screen" (T-0218 became the page view bar; the screen is T-0220). No code differs from what was reviewed. Checks were run again on the replayed branch (see the pull request).

Suggestion S-1 (the last-Admin count includes suspended Admins) is kept for the build that adds role changes.
