---
task: T-0210
reviewer: independent-review
model: claude-opus-5-5
reviewed_head: 307605a375d2856485036e3ce8f425ff4eb8006d
verdict: pass
---

# T-0210 verification (independent review, `risk: boundary`)

Reviewed `git diff origin/main..307605a` in `.worktrees/T-0210`: the contract and its threat model, R-0026, T-0209's verification ("What S2 must not forget (updated)", B1), `result.md`, the migration, `capabilities.ts`, both `store.ts`, `app-react.ts`, the new and changed tests, `scripts/smoke` and the README. Probes ran as a throw-away file `workers/api/test/zz-review-t0210.test.ts` (9 cases, removed after the run; a copy is kept outside the repository). Nothing of the reviewer's is committed but this file.

## What I ran (at the reviewed head)

| Command | Result |
| --- | --- |
| `npm run check` | pass |
| `npm run lint:react` | pass |
| `npm run build:app` | pass |
| `npx vitest run --project workers` (full) | 62 files, 1592 tests, all pass |
| `npx vitest run --project view` | 15 files pass, 444 tests pass; 1 failure `sdk.test.mjs` (`ENOENT … node_modules/@ui-sdk/web/browser/` in a worktree: the known environment matter, not touched here) |
| `npx vitest run --project smoke` | 55 pass (includes the new step's line) |
| `scripts/deploy-guard` | ok (2 wrangler configs) |
| `bash scripts/deploy-rollback.test.sh` | 32 passed, 0 failed |
| browser, one file at a time: `app-react`, `folders-react`, `pins-react`, `bulk-react`, `page-invites-react`, `restricted-pages`, `browse-react` | 12, 12, 7, 7, 1, 7, 4 pass (no re-runs needed) |
| reviewer probes R1–R9 (below) | all pass; recorded answers noted below |

Edits to existing tests: only `rollback.test.ts` (one line, `0027_space_limit.sql`) and `smoke.test.mjs` (one expected line for the new step). `page-roles.test.ts` gains a new `describe` beside the existing join test, which the contract asks for; no existing expectation in it changed. `git diff --stat` touches nothing in `workers/view/`, `http.ts`, `mcp.ts`, `view.ts`, `app.ts` or `oauth.ts`.

## Probes

- **R1** A member of a different space (Admin of their own space) and an outsider holding an Admin-made edit grant on one page of the space: 14 routes each (space list, folders, another page of the space read with and without `space`, filing the granted page with and without `space`, pinning another page, copying in, comments and preview of another page, the access list, invite, take-down, visibility) are byte for byte the answer for ids that do not exist. `GET /_api/spaces` does not list the space; the person's own list and "shared with me" hold only the granted page, with `ownerName: null`, `folderId: null`, no link. Nothing written.
- **R2** A `space_members` row with role `owner`, `Admin`, `ADMIN`, ` admin`, `""`: lists, folders, read, pin, take-down and invite are all the unknown answer; `GET /_api/spaces` empty; nothing written. (The synthetic page in `spaceAccess` gets no role: `memberSpace` maps an unknown role to null and returns before `roleOf`.)
- **R3** Bulk with pages of space A, space B and the personal space in one request: with `space=A` only A's page is acted on (`[true,false,false]`); with no space each page by the rule (Cy: Contributor in A → `private` done, Viewer in B → not_found, own → done, another's → not_found; `archive` done only on Cy's own page); `pin` with `space=B` only B's page. Every refused item is `not_found`.
- **R4** 8 parallel creates from zero → exactly 3 spaces and 3 Admin rows; a person in 18 spaces with `limit_spaces = 100` and 6 parallel creates → exactly 2 made, 20 memberships; `limit_spaces = 0` → 429; no `spaces.id` equals an `accounts.id`.
- **R5** A suspended member has no session (`GET /_api/spaces` and `POST /_api/spaces/make` → 401). Creator suspended: a second Admin's page invite → 409 (refused); the Viewer's read and pin are the unknown answer; the second Admin can still copy a template into the space (200; S1's "Admin keeps manage", see S-7).
- **R6** An invite made by an Admin who is then demoted to Contributor → `readInvite` `unusable`, accept fails; promoted again but the creator suspended → still unusable. The access list carries no account id. The invite's secret is not stored (only its hash). A space Viewer accepting an Admin's `edit` page invite gets the grant (rule step 5) but still cannot make a folder, change visibility or file in the space (unknown answers).
- **R7** `spaces.limit_pages = 2`: the second copy into the space → 429 "this space has reached its limit of pages, so nothing was published." (no number); the Contributor's own copy still works; `visitorsCanChange: true` in a space → 400; `space: null` → 404 "no such space".
- **R8** A Viewer pins a space page, is removed from the space: their own list is empty, unpinning is the unknown answer, the pin row remains (invisible). Personal page into a space folder, space page into a personal folder, personal folder into a space folder and the reverse, delete/rename/make-under of the space folder with no space, make under a personal folder with the space: all 404, nothing filed, folder count unchanged.
- **R9** The person's own account id and another person's account id named as `space` on list, folders, make, copy and move, by the person and by a stranger, and an upper-cased space id: byte for byte the unknown answer.

## Acceptance criteria

| # | Criterion | Result | Evidence |
| --- | --- | --- | --- |
| 1 | Create a space, list it as admin, folder, copy a template in (restricted, in the space), file, pin, list pages and folders; personal lists unchanged | pass | worker's "a person makes a space and works in it" (personal JSON compared byte for byte; the copy is restricted although the person's New pages is public); R7 |
| 2 | Viewer / Contributor / second Admin / non-member: the role table on every route, refusals byte for byte the unknown answer | pass | worker's "a person who is not a member" and "role by role" (archived, founder take-down, suspended creator, invites); R1, R2, R3, R6 |
| 3 | Fourth space refused with words of the limit; `limit_spaces` raises it; two creates at once cannot pass | pass | worker's caps tests; R4 (8 parallel from zero, 6 parallel at 18 memberships). The cap counts and the account check are in the `INSERT … SELECT … WHERE`, and the Admin row is written in the same batch only if the space row was |
| 4 | Join moves memberships and creator, keeping the higher role | pass | worker's join test in `page-roles.test.ts` (five shapes incl. an unknown role, no duplicates, other rows untouched); SQL read: steps 14–17 are inside the join's batch and guarded by `marked` |
| 5 | Tests where asked; suite unchanged but the migration list; check, lint, build, workers, view, smoke, deploy-guard | pass | table above (the `sdk.test.mjs` failure is the known worktree matter) |

## Threat model, point by point

| Point | Result | Evidence |
| --- | --- | --- |
| Non-member gets the unknown answer for every route with the space, its pages or folders; no name, count or existence | pass | worker's 15-route comparison; R1 (member of another space, grantee outsider), R9 (account ids as space). Space-level refusals are one string "no such space", page-level the existing unknown-page answer, folder-level "no such folder"/"no such page or folder"; each is the same for a real and a made-up id |
| Role table: Viewer only sees and pins; Contributor folders, filing, copy in, visibility and visitor edits (public only where allowed), not archive/put back/share; Admin all; refusals on not-shown pages are the stranger's (B1) | pass | worker's tests; R3, R6. Every page-level decision goes through `roleOfState` (`spacePageOf`, `setMyPin`, `moveMyItems`, `pageToShare`, `readMyPage`); `shownOnly` filters lists and folder counts. Visitor edits for a Contributor match R-0026 §3 ("edits pages", public/private) and the contract's "visibility as S1 built it" |
| The synthetic page in `spaceAccess` | pass | `roleOf(principal, {createdBy: "space", owner: <space id>, shown: !creatorSuspended, grant: null, space})`. Step 1 (`mayActOn`) cannot fire: `memberSpace` returns nothing for a `spaces` row whose id is an account's, so `owner` is never the caller's account; `createdBy` is not `e2e`; `grant` is null so a page grant never lifts a space role; an unknown role is null before `roleOf` (R2). Creator suspended: Admin keeps `manage` (S1's rule), Viewer/Contributor get nothing (worker's test, R5). It grants nothing the real rule would not give a page of that space |
| Ids from another space or the personal space are refused, nothing written across | pass | worker's snapshot test (both directions, every route); R3, R8 |
| Personal space unchanged; nobody can name an account id as a space | pass | whole existing suite unchanged; `listMine`/`listFolders` with the new parameters left out bind `viewer = owner`, `shownOnly = 0` (the added `?9 = 0 OR …` is a no-op); R9 |
| `createMySpace` cannot give a role on existing pages; caps hold under concurrency | pass | fresh `crypto.randomUUID()`, `NOT EXISTS accounts` in the writing statement; R4 |
| Limits: writes in a space count against the space; never the person's | pass | `writeGuard(…, into)` → `guardSql` by `owner = space`; R7 and the worker's test |
| Join gains no role the two accounts did not hold | pass | `roleRank` max of the two; unknown role ranks 0; a space neither belonged to is untouched (worker's test). `created_by` grants nothing by itself (roles come only from `space_members`) |
| Nothing changes in `speck.page`, publish keys, MCP, `/v1` | pass | no file of those adapters or the viewer changed; the capabilities changed are session-only (`personOf`); the only shared SQL change is `mayShare` (below) |
| No account id or sign-in name of another member | pass | `GET /_api/spaces` is `{id, name, role}`; worker's scan of every recorded answer; R6 access list |

### Sharing one page (`mayShare`), reviewed as a secrets-and-access change

- **Personal pages, SQL equivalence:** `mayShare(a, by)` is `a.owner = by OR EXISTS (space_members … space_id = a.owner AND account_id = by AND role = 'admin' AND NOT EXISTS (accounts with id = space_id))`. For a personal page `a.owner` is an account id, so the second branch is always false; for a house page (`owner` NULL) both are false. Each of the five statements (make, the reason read, `inviteOf`, accept, revoke, remove) keeps every other condition as it was (`created_by <> 'e2e'`, live link, `NOT suspended(a.id)` where it was, `visibility IS NOT NULL` at accept, the grant and invite caps). Pass.
- **Not-shown state:** the old checks consulted the live link (make, read, accept) and `suspended()` (read, accept); the new ones consult exactly the same. `suspended()` already includes "the space's creator is suspended" (S1), so a creator suspension makes every invite of the space's pages unusable (R6). `makePageInvite` now also refuses `ownerSuspended` before writing. Revoke and remove never checked shown-ness and still don't (they only narrow access). Pass.
- **Maker stops being an Admin:** the role is read inside the read and the accept statements by `invites.created_by`, so a demoted or removed Admin's invites stop working at once (worker's test, R6). Pass.
- **Contributor / Viewer:** cannot make, list, revoke or remove (worker's test, byte for byte); `pageToShare` requires `roleOfState === "manage"`, which only the owner or an Admin can have (grants are view/edit). Pass.
- **Outsider:** gets the one page grant and nothing of the space (R1). Pass.
- **FDN-086 / FDN-087:** a public page → `invitePublic` conflict (worker's test); the secret is 32 random bytes, only its SHA-256 fingerprint is stored (R6), and the link is answered once to the app by the unchanged route. Pass.

## Blocking findings

None.

## Non-blocking suggestions

- **S-1** `limit_spaces = 0` gives "you have made 0 spaces your account may make, so nothing was made" (R4). Better words for 0 if the column is ever used that way.
- **S-2** A body with `"space": null` is a named space and answers "no such space" (R7). Safe (it fails closed), but S3 must leave the field out for the personal space, or the core should read `null` as "none".
- **S-3** The read sub-routes `/_api/pages/<id>/preview|comments|state|access` receive `?space=` but ignore it (they answer by the rule only). No leak; unlike `GET /_api/pages/<id>?space=`, a mismatched space is not refused there.
- **S-4** An outsider with a grant gets 200 from `GET /_api/pages/<id>?space=<the right space id>` and 404 with a wrong one: it confirms a space id only to someone who already holds the id. Negligible.
- **S-5** Pins stay as rows on a page the person can no longer see (R8). They are never shown; S4's remove/leave may delete them.
- **S-6** A Contributor's view of a public space page has `openUrl: null` (`seenWith`), although they may make it public. A screen question for S3.
- **S-7** With the creator suspended, a second Admin keeps managing and can still copy pages into the space (R5): S1's decision, still open for the founder. The refusal of an invite there says "this page is archived", which is not the reason.
- **S-8** A session inside the join hold (`held`) may make a space. Harmless (it is the person's own); S4's space invites must honour `held` as page invites and keys do.
- **S-9** After a join the survivor may exceed the 3-created and 20-membership caps (both counted at create time only), and the absorbed account's pins are not moved (the join never moved pins). Acceptable at this stage.
- **S-10** A space Viewer who accepts an Admin's `edit` page invite has `edit` on that page (R-0026 §3 step 5, "the better of"). By design, but S4's screens should say it.

## The known window (point 11)

The role is read (`memberSpace`, `stateOf`) in one statement and the write runs in a later one for: folder make/rename/delete, filing (`moveItems`), pins, visibility (only `public_pages` is re-checked in the `UPDATE`), visitor edits, the copy into a space, and S1's take-down/put-back. It is re-checked in the writing statement for page invites (`mayShare`) and the creation caps. The window is one request's time between two D1 statements (milliseconds). It can only matter if a membership is removed or lowered during that request, and no route removes or demotes a member yet (S4), so it cannot be reached in production now. Recommendation for S4: re-check membership in the writing statement for the writes that widen access or create content (visibility → public, visitor edits on, copy/publish into a space); filing, folders and pins can keep the window.

## What the next builds must not forget

- **Moving pages between spaces:** `page_folders` and `folders` rows are keyed by `owner`, so a moved page must leave its old filing (and the move must not file into the other owner's folders); decide what happens to pins, grants and live invites of the page; respect the target's `public_pages` (make the page private if forbidden, in the same statement); count limits against the target, in the writing statement; only an Admin moves a page out, a Contributor may move their own personal page in; every refusal the stranger's answer. Re-check the role in the writing statement (it moves ownership).
- **The app screens (S3):** omit `space` for the personal space (S-2); draw space names as text; take the role from `GET /_api/spaces`; show no member's account id or sign-in name.
- **Invites to a space and the public-pages setting (S4):** a space invite link is not covered by FDN-087 (R-0026 §5): server-rendered unless the founder extends it; `held` sessions may not invite (S-8); the 50-member, 50-invite and 20-membership caps in the accepting statement; removing an Admin ends their page invites already (`mayShare`), and should end their space invites too; turning public pages off makes the space's public pages private in the same action; decide the window (above) and pins of a removed member (S-5).
- **Agents (S5):** a key publishes into a space only where `roleOf` gives edit, new pages restricted, counted against the space; `whoami.spaces` carries no other member's id; MCP and `/v1` answers for non-members must be the unknown answer as here.
- **Rollback:** from this deploy on, real `spaces` rows and space-owned pages can exist. Rolling back past T-0209 leaves space pages owned by an id no account has: nobody manages them and the creator-suspension stop is lost (T-0209's S-4). Rolling back only T-0210 is safe (T-0209's code reads the rows by the rule; `0027` is a nullable column).
- **Still a founder decision:** whether a suspended creator also silences the other Admins (S-7).

## What I could not verify

- Production and the Cloudflare account (not reached, by rule). No Browser Run call was made.
- `sdk.test.mjs` in the worktree (environment matter).
- True concurrency on D1 in production: the probes run in Miniflare, where statements are serialized; the cap logic is in one `INSERT … SELECT … WHERE` inside a batch, which holds the same way on D1.

## Note from the executive
The branch was rebased onto `main` after T-0209 merged, before this review; the reviewed head is the rebased one. The worker's addition beyond the scope (`mayShare`, so that a page invite made by a space's Admin can be accepted) is kept: the review found it equivalent to the old statements for personal pages. Suggestions S-1 to S-10 are not done here; the reviewer's list for the next builds goes into their contracts. Whether a suspended creator also silences a space's other Admins is still open with the founder.
