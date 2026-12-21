---
task: T-0209
reviewer: independent-review
model: claude-opus-5-5
reviewed_head: be418921ba3e58b3a9c73ba39a3ce29f7285392b
verdict: pass
---

# T-0209 verification, round 3 (test-only commit)

Reviewed `be41892` (the executive's commit on `b1d757e`). It changes only `workers/view/browser-test/comments.test.mjs`: before the search, the page's own id is removed from the text the frame was sent (`data-got`). No product code changed.

- **The diagnosis is right.** Since T-0207 (`12f177d`, on `main`), the chat view posts `{ speckPageId, speckTitle }` to the page (`page-preview.html`). The page id is random hex, so it can contain the commenter's label `e2e`, and the CI run's id `…-a481-e2ed276f75d0` did. T-0209 cannot be the cause: on the view side, the only file the branch changes relative to `origin/main` is this test. `page-preview.html`, `workers/view` and the app are untouched.
- **The test is not weakened.** Only the exact id string is removed. The note (`PRIVATE-NOTE-7731`, which contains non-hex letters) can never be part of it. The thread id and comment id are separate UUIDs. The label and the words `viaName`, `threadId`, `comments` and `body` are still searched across everything else that was sent. Mutation: adding `"speckBubbles"` (sent in another message) to the list of secrets made the test fail in both modes (`expected '{"speckPageId":"","speckTitle":"hosti…' not to contain 'speckBubbles'`). This also shows the id was taken out and nothing else. The file was restored afterwards.
- **No other place has the same chance collision.**
  - `comments.test.mjs` line ~418 searches `data-got` only for `SECRET-NOTE-4821` and `seeded thread`, which contain uppercase letters, a space or non-hex letters, so a hex id cannot contain them.
  - `save-comment.test.mjs` records `data-got` but never searches it.
  - `chat-preview.test.mjs`: its negative checks are `/X\d|Y1/` (uppercase), words containing non-hex letters, and a font regex.
  - `comments.test.mjs` line ~868 compares a whole thread id.
  - None needs the fix.
- **Ran:** `npx vitest run --config vitest.browser.config.ts workers/view/browser-test/comments.test.mjs` passed: 40 passed, 3 skipped.
- **Verdict:** pass. Rounds 1 and 2 stand. Nothing new for S2.

# T-0209 verification, round 2

Reviewed `git diff 1499134..b1d757e` (code: `capabilities.ts` and `workers/api/src/store.ts`; tests: two new describes in `space-roles.test.ts`). I re-ran all of my round-1 probes, extended for round 2: 16 cases in a temporary test file, removed after the run, with a copy kept outside the repository.

## What I ran (at `b1d757e`)

| Command | Result |
| --- | --- |
| `npm run check`, `npm run lint:react`, `npm run build:app` | pass |
| `npx vitest run --project workers` (full) | 61 files, 1574 tests, all pass |
| `npx vitest run --project view` | 444 pass; 1 failure `sdk.test.mjs` (`@ui-sdk/web` missing in a worktree, the known environment matter) |
| `npx vitest run --project smoke` | 55 pass |
| `scripts/deploy-guard` | ok |
| browser, one file at a time: `restricted-pages`, `page-invites-react`, `app-react`, `folders-react` | 7, 1, 12, 12 pass |
| reviewer probes | all pass, except the one informational assertion of P5 that also "failed" in round 1: `/i/` of a *restricted* page is served by its unguessable id, which is `main`'s behaviour and not this task's |

## Round-1 findings

- **B1: fixed, pass.** For a space page, `setMyPageVisibility` now requires a Contributor or Admin row **and** `atLeast(roleOfState(...), "edit")`. Probes P1a–P1d: a Contributor's single and bulk `public` request on a page that is archived, taken down by the founder, or whose creator is suspended now gets a byte-for-byte copy of the stranger's answer (404 `not_found` / the bulk result), and `visibility` stays `restricted`. P1g: an Admin on an archived page changes it (single, and bulk `private`), as an owner does today. P1f: a Viewer, a Viewer who also has an edit grant, a person with only an edit grant, and a non-member each get the stranger's answer, single and bulk, and nothing is written. A Contributor on a shown page still may change it. The extra raw-row test only narrows access: a grant alone never changes a space page's visibility, which matches R-0026 §3.
- **S-1: fixed, pass.** Every SQL that reads a space now ignores a `spaces` row whose id is also an `accounts` id: the space fact (`space_public` and `space_role`), `suspended()`, `guardSql`, `commentLimitsSql`, `limitsOf`, and the public check in `setVisibility`. In `listShared`, member exclusion applies only when the owner has no account row. P2b, with a colliding row: the colliding space's Admin gets the stranger's answer on Bob's personal page and cannot take it down. Bob's revise is not limited by the row's `limit_per_day = 1` (it succeeds). Bob's public page stays served when the space's "creator" is suspended, and Bob keeps `manage`. The worker's new test also covers `limitsOf` and `setVisibility`.
- **S-5: fixed.** `roleOf`'s `space` is required; `npm run check` passes, so every caller passes it.
- S-2, S-3 and S-4 are unchanged and remain non-blocking suggestions (see round 1).

## Query plans and empty tables

- `EXPLAIN QUERY PLAN` (P8) with the new conditions: the viewer's `suspended()` is `SEARCH sb (artifacts pk) | SEARCH sp (spaces pk) | SEARCH ac USING COVERING INDEX (accounts pk) | SEARCH sd (accounts pk)`. The space fact is `SEARCH sp (spaces pk) | SEARCH ac covering | SEARCH sm (space_members pk) | SEARCH ac covering`. There is no scan. The new `NOT EXISTS` is correlated to a matched `spaces` / `space_members` row, so with empty tables it is never evaluated.
- With empty tables every answer is unchanged: the whole existing suite passes, and the only edit to an existing test is still the one line in `rollback.test.ts`.

## Direct reads of the space role (grep of `origin/main..HEAD`)

`space.role` / `spaceRole` is read in two places only:
- `roleOf` itself.
- `setMyPageVisibility`, where it is joined with `&& atLeast(roleOfState(...), "edit")`. It can only narrow access.

In `workers/api/src/store.ts`, `spaceRole` is only the parser of the stored string. There is no other authorization on the raw role.

## Findings

- Blocking: none.
- Non-blocking: S-2, S-3 and S-4 from round 1. Also, the visibility answer for a space page reads `listMine` with the space id as owner. That is fine now, but S2 should keep it under the rule when listing by space arrives.

## What S2 must not forget (updated)

- Space ids must stay distinct from account ids. S1's SQL now ignores a colliding row, but generate fresh UUIDs and check against `accounts` anyway, so that a space is never silently disabled.
- Every remaining `owner = account` check must go through `roleOfState`, never a raw `space.role` alone: `listMine`/`readMyPage` (404 to members today), `pageToShare` (an Admin cannot share yet; a Contributor must still be refused), pins, folders, `setVisitorEdits` (404 to every member today), `listMyPages` by space.
- Publishing into a space (`limit_pages` by a real publish); new pages start restricted.
- Turning `public_pages` off makes the space's public pages private in the same action.
- The account join (T-0094) must move `space_members` rows and `spaces.created_by`.
- Decide whether a suspended creator also silences other Admins. Today they keep `manage`, and nothing is served.
- No code rollback past T-0209 once a space exists, without re-checking suspensions (S-4).

## What I could not verify

- Production and the Cloudflare account (not reached).
- No Browser Run call was made.
- `sdk.test.mjs` in the worktree.
- Browser files beyond the four named.

---

# Round 1 (head `1499134b2c13a54ef0e258bbc08689959456063b`, verdict fail)

# T-0209 verification (independent review, `risk: boundary`)

Reviewed `git diff origin/main..1499134` in `.worktrees/T-0209`: contract, R-0026, `result.md`, the migration, `capabilities.ts`, both `store.ts`, the new test and the edit to `rollback.test.ts`. Probes were run as a throw-away test file (`workers/api/test/zz-review-probe.test.ts`, removed after the run; a copy is kept outside the repository). Nothing of the reviewer's is committed but this file.

## What I ran (at the reviewed head)

| Command | Result |
| --- | --- |
| `npm run check` | pass |
| `npm run lint:react` | pass |
| `npm run build:app` | pass |
| `npx vitest run --project workers` (full) | 61 files, 1569 tests, all pass (includes the 27 of `space-roles.test.ts`) |
| `npx vitest run --project view` | 15 files pass, 444 tests pass; 1 failure `sdk.test.mjs` (`readdir` of the missing `@ui-sdk/web` in a worktree: the known environment matter, not touched by this task) |
| `npx vitest run --project smoke` | 55 pass |
| `scripts/deploy-guard` | ok (unchanged) |
| `bash scripts/deploy-rollback.test.sh` | 32 passed, 0 failed |
| browser, one file at a time: `restricted-pages`, `page-invites-react`, `app-react`, `folders-react` | 7, 1, 12, 12 pass |
| reviewer probes (14 cases, below) | 4 show the blocking finding; the rest pass or record facts |

## Empty tables (production after this deploy)

- **Pass.** The full existing suite passes; the only edit to an existing test is one line adding `"0026_spaces.sql"` to the migration list in `rollback.test.ts` (checked in the diff).
- Code reading: with no `spaces` row, `spaceFacts` is `null` for every page (it keys on `space_public`, a subquery on `spaces`), so `roleOf` step 3 and step 5's space part never fire, `limitRefusal`/`commentLimitRefusal` never take the space wording, `setMyPageVisibility` takes its old path plus one `stateOf` read, `guardSql`/`commentLimitsSql`/`limitsOf` fall through to the default exactly as before (an `accounts` row is read first), and `listShared`'s `LEFT JOIN accounts … AND (oa.id IS NOT NULL OR EXISTS spaces)` plus `NOT suspended(a.id)` is the old inner join plus `oa.suspended_at IS NULL` for every existing row.
- Cost: the viewer hot path (`/a/`, `/i/`, `/s/`, previews) gets one more `EXISTS` in `suspended()`. `EXPLAIN QUERY PLAN` (probe P8): `SEARCH sb USING INDEX artifacts pk | SEARCH sp USING INDEX spaces pk | SEARCH sd USING INDEX accounts pk`; `spaceOf`: `SEARCH sp … spaces pk`, `SEARCH sm … space_members pk (space_id=? AND account_id=?)`. No scan anywhere.
- Migration: add-only (two `CREATE TABLE`, one `CREATE INDEX`, no FK, no change to existing tables). Code before the migration never names the tables; code after it needs them, which the "migrations before code" order guarantees. A rollback of the code with the tables present is harmless while they are empty (the old code ignores them).

## Acceptance criteria

1. Migration applies; workers, view, smoke unchanged — **pass** (above).
2. `space-roles.test.ts` role table over MCP and `/v1`, restricted and public, archived — **pass** (present and passing; I checked the table against R-0026 §3 and the byte-equal refusal comparison against a stranger).
3. Suspended creator, suspended member, limits and override, refusal words, `listShared`, role + grant, removing the row — **pass** (tests present and passing; probes P4, P5, P2a confirm the viewer side independently).
4. check, lint, build, workers, view, smoke, deploy-guard — **pass** (view's `sdk.test.mjs` as above).

## Threat model, point by point

| Point | Result | Evidence |
| --- | --- | --- |
| No rows → every answer as on `main` | pass | full suites; code reading above |
| Non-member gets the unknown answer; one space gives nothing in another; role read for the page's own space only | pass | worker's tests; `spaceOf` keys `space_members.space_id = a.owner`; P2a: a `space_members` row naming Bob's account id with no `spaces` row gives Eve exactly the stranger's answer and no take-down |
| Viewer cannot revise, set state, add pictures, resolve, archive, change visibility, read a take-down record; Contributor cannot archive, put back, share | pass | role tables (HTTP, MCP, session); P6: Viewer gets `takedown: null`; Contributor sees the record as an edit grantee does today (labels hashed, no account id) |
| Archived or taken-down space page answers unknown to Viewers and Contributors; Admin manages; founder take-down not undone by an Admin | **fail** (one route) | every MCP/`/v1` path passes, and P7 confirms an Admin's take-down over the founder's is `conflict` and put-back is `taken_down_by_founder`. But `POST /_api/pages/visibility` (and `bulk` `public`/`private`) answers a **Contributor** 200 and writes, on an archived, a founder-taken-down and a suspended-creator page: blocking finding B1 |
| A key gains nothing by itself; a Viewer's key is refused every write; founder/house key unchanged | pass | worker's tests; code: `mayReach`/`mayActOn` unchanged, a space role needs `principal.account` |
| Viewer: space public page served, restricted not, suspended creator not | pass | worker's tests; P5: `/i/` picture and `/s/` state of a public space page stop when the creator is suspended and come back; a suspended non-creator member leaves both served. (`/i/` of a *restricted* page is served by its unguessable id — that is `main`'s behaviour, unchanged here) |
| No account id, name or limit number of another person in a refusal or label | pass | worker's tests; P6 (no account id or space id in Viewer's or Contributor's `get_artifact`); the space refusal words carry no number |
| Removing a row removes every role at once | pass | worker's test; no cache in the code (role read per request) |

### Specific questions of the brief

- **Id confusion (3).** A role counts only when a `spaces` row exists whose `id` is the page's `owner` (P2a). But if a `spaces` row ever had the same id as an account (P2b, rows inserted by hand): the space's Admin gets `manage` on that person's **personal** pages, the space's limit override applies to the person's own writes (refused with the space wording), and suspending the space's creator would stop that person's pages being served. Nothing writes `spaces` yet and account ids are random v4 UUIDs, so this is not reachable now: suggestion S-1 and an S2 must.
- House pages and NULL owners: `roleOf` returns before the space step for `owner === null` and `e2e`; `spaceOf` with a NULL owner matches nothing (P2c). Pass.
- **Admin keeps `manage` while the creator is suspended (4).** P4: a second Admin can put back, revise and add a picture, but `viewArtifact`, `viewState` and the preview stay refused and nobody else gets a role. It is management of a page nobody is served, as an owner manages an archived page; R-0026 §3 orders "admin → manage" before "not shown". **Not blocking.** Their writes count against the space. If the founder wants suspension to silence the space entirely, that is a decision for S2/the executive.
- **Limits (6).** Precedence `accounts`, then `spaces`, then default: a personal account's row is always found first for a personal page, and a space id has no `accounts` row, so one cannot apply to the other unless the ids collide (S-1). Comment `day`/`storage` and picture refusals carry the space wording, without numbers. Pass.
- **Visibility (7).** Public only where `public_pages` allows; the store's `UPDATE` re-checks `public_pages = 0` as it writes (race covered: a stale read gives `false` → the unknown answer rather than the 409 wording, acceptable). Viewer and non-member get the unknown answer. Private is always allowed. Personal path unchanged but for one `stateOf` read. `setVisitorEdits` untouched. But see B1.
- **`listShared` (8).** Pass per the worker's test and code reading; `ownerName` comes from `accounts` only, so it is null for a space page.

## Blocking findings

**B1. A Contributor changes the visibility of a space page that is archived, taken down by the founder, or whose space's creator is suspended — and gets a 200 where the threat model says the unknown answer.**

`setMyPageVisibility` (`packages/core/src/capabilities.ts`, the new block) tests `state.space.role` directly instead of the rule, so step 4 of R-0026 §3 ("the page is not shown → nothing") is skipped for Contributors:

```ts
if (state.space.role !== "contributor" && state.space.role !== "admin") return noSuchArtifact();
```

Reproduction (rows as `space-roles.test.ts`'s `setup()` makes them; restricted page in a space with `public_pages = 1`, Ada Admin, Cy Contributor, Sam stranger):

1. Ada: `POST /v1/artifacts/<id>/take-down` → 200.
2. Cy's session: `POST /_api/pages/visibility {"artifactId":"<id>","visibility":"public"}` → **200** `{"artifactId":…,"visibility":"public","visitorsCanChange":false}`; Sam's same request → 404 `{"error":{"code":"not_found","message":"no such artifact"}}`. The page's `visibility` is now public.
3. Same with the founder key's take-down instead (step 1): 200 and the page is made public, so when the founder puts it back it is served publicly. Same with the creator suspended. `POST /_api/pages/bulk {"action":"public","items":[{"artifactId":"<id>"}]}` does the same (`{"ok":true}`).

Why it blocks: it is an explicit threat-model point ("An archived or taken-down space page answers unknown to Viewers and Contributors") and the boundary "who may act on a page": a Contributor acts on, and learns the existence of, a page the rule gives them nothing on, and can pre-stage a founder-taken-down page to come back public. Not reachable in production today (no rows), but this build's job is the rule when rows exist.

Fix (small): for a space page use the rule, e.g. `if (!atLeast(roleOfState(principal, state), "edit")) return noSuchArtifact();` (an Admin's `manage` still reaches an archived page, as an owner does today), and add the archived / founder-taken-down case for a Contributor to the visibility tests in `space-roles.test.ts`.

## Non-blocking suggestions

- **S-1 (id confusion, defence in depth).** Make `spaceOf`, `suspended()`'s second branch and the `spaces` fallback in `guardSql`/`commentLimitsSql`/`limitsOf` ignore a `spaces` row whose id is also an account id (`AND NOT EXISTS (SELECT 1 FROM accounts WHERE id = …)`), or guarantee it in S2 when a space is created. Probe P2b shows what a collision would give.
- **S-2.** The visibility write keys on `owner = <space id>` only; a member removed between `stateOf` and the `UPDATE` still writes once. Same window as other writes; fine at this stage, note for S2 if the role check moves into the statement.
- **S-3.** When the store's `public_pages` re-check refuses (setting turned off mid-request) the answer is the unknown-page 404 rather than the 409 words. Harmless; could re-read and say 409.
- **S-4 (rollback).** Once rows exist, rolling the code back to before T-0209 makes a suspended creator's public space pages served again (old `suspended()` knows only accounts) and drops members' roles. Worth a line in `infra/MANUAL.md` or the S2 contract: no code rollback past T-0209 once a space exists without re-checking suspensions.
- **S-5.** `roleOf`'s `space?:` parameter is optional, so a future caller that forgets to pass it silently drops space roles (fail-closed, but quiet). Making it required would let `tsc` catch it.

## What S2 must not forget

- Space ids must never equal an account id (S-1); generate them as fresh UUIDs and check, or harden the SQL.
- Every capability that still tests `owner = account`: `listMine`/`readMyPage` (404 to members today), `pageToShare` (an Admin cannot share yet; a Contributor must still be refused), pins, folders, `setVisitorEdits` (404 to every member today), `bulkMyPages`, `listMyPages` by space. Route each through `roleOfState`, not through `state.space.role` (B1's lesson).
- Publish into a space (`limit_pages` by a real publish, not only `store().breach`); new pages start restricted.
- Turning `public_pages` off must make the space's public pages private in the same action (R-0026 §3).
- The account join (T-0094) must move `space_members` rows and `spaces.created_by` of an absorbed account.
- Decide whether a suspended creator also silences other Admins (see point 4 above).

## What I could not verify

- Production and the Cloudflare account (not reached, by rule). No Browser Run call was made; screenshots were judged by code reading (`takeScreenshot` skips a not-`live` target and `live` includes `NOT suspended(...)`).
- `sdk.test.mjs` in the view project (environment matter in a worktree).
- Browser tests other than the four named files were not run.

## Note from the executive
Open notes, carried to the next builds and not done here: S-2 (a member removed between the read and the visibility write still writes once), S-3 (the 404 in place of the 409 wording when the setting changes mid-request), S-4 (no code rollback past this task once a space exists without re-checking suspensions). An Admin who is not the creator keeps managing a space's pages while its creator is suspended; nobody is served them. The reviewer's list for S2 goes into the S2 contract.
