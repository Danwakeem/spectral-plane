---
task: T-0148
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 21b718104999acf6da902a311b7bfcea4f383a5f
verdict: pass-with-notes
---

# T-0148 verification

Risk `boundary`: publish keys, and what the public viewer accepts. I reviewed it adversarially, in three rounds:
- **Round 1:** 55ebd1b, the full review.
- **Round 2:** 3540559, the answer to round 1's suggestions.
- **Round 3:** 21b7181, the final head. It is round 2 rebuilt as one commit on main 2153f4e, on branch `t-0148-final`.

I changed no tracked file other than this one. I did not call production, and no check called a Cloudflare service.

My throwaway attack tests are kept under `$TMPDIR/spectral-plane/T-0148-review/`:
- the round-1 file is `zz-review-attack.test.ts` (with `zz2.test.ts`);
- the round-2 file is `zz3.test.ts`.

Each was copied into `workers/api/test/` only to run it, then removed.

## Round 3: the merge

- **Core and API code:** `git diff 3540559 HEAD -- packages/core workers/api/src workers/api/migrations` shows only two things:
  - the executive's swap of the `setVisibility` / `setVisitorEdits` doc comments in `packages/core/src/store.ts`;
  - main's `app-style.ts` and `skeleton.ts` (T-0145).
- **Same files changed:** `git diff 7637766 3540559` and `git diff 2153f4e 21b7181` change the same set of files.
- **Auto-merged files:** for each of these, the T-0148 change is the same, line for line, before and after the rebuild:
  - `workers/api/app/src/routes/pages.tsx`
  - `scripts/smoke`
  - `workers/api/smoke-test/smoke.test.mjs`
  - `workers/view/src/index.ts`
  - `workers/view/README.md`
- **Main's side is also present:**
  - the root redirect: `workers/view/src/index.ts:190`, and the "viewer root" steps in `scripts/smoke`;
  - the always-drawn Home crumb in `pages.tsx`.

  Both sides sit beside each other: the visitors menu and `setVisitorsCanChange` in `pages.tsx`, and the guest-refused steps next to the root step in the smoke.

## The seven "must hold" points

1. **Off means no keyless change, by any route: holds.**
   - `changeSlotAsGuest` puts `visitorsMayEdit` in both the `live` and `artifact` conditions, so all three statements of the batch need it (`workers/api/src/store.ts`).
   - With the setting off, a guest write was `refused` in every case I tried, and the slot was unchanged:
     - the body carried `visitorsCanChange: true` / `visitor_edits: "on"`;
     - a missing slot, the same value, and `null`.
   - `/v1/artifacts/{id}/state` with no key: POST is 401; PUT, DELETE and PATCH are 404.
   - MCP `set_state` with no key is `unauthorized`.
   - No `/_api/` route writes state.
   - The chat preview has no state path of its own: its page calls the viewer's `/s/`.
2. **Only the session route turns it on: holds.**
   - On `POST /_api/pages/visibility`, these were all refused and the column stayed NULL:
     - a Bearer key, with or without the session: 403;
     - no session: 401;
     - another account: 404;
     - a wrong or missing form token: 403;
     - an Origin of `https://evil.example`, or no Origin: 403;
     - `Sec-Fetch-Site: cross-site`: 403;
     - a `text/plain` body: 403;
     - GET: 404;
     - a non-boolean value: 400.
   - Publish and revise ignore the field, over `/v1` and MCP, and no MCP tool schema names it.
   - Bulk Make public sends no field, so a page keeps what it has; the New pages default never sets it.
3. **Restricted or taken-down pages answer as an unknown link: holds.**
   - I compared the core's write and read answers for four links: unknown, taken down with the column `'on'`, restricted with the column `'on'`, and public with the setting off.
   - The first three are identical: `not_found` "no such link", which the viewer turns into its plain 404.
   - Only the live public page answers 403 `refused`, and a GET already shows that page exists. So `refused` adds no way to tell a restricted or taken-down page from an unknown link.
   - An invalid body on a restricted page also answers like an unknown link, because the live-link check comes first.
   - The 403 passes through `STATE_ANSWER_HEADERS` and `withSecurityHeaders`, so caching, CORS and the fixed header set are unchanged.
4. **Making a page restricted clears it: holds.**
   - `setVisibility` sets the column to NULL whenever visibility becomes restricted.
   - Making the page public again with no field keeps it off.
   - Take-down then put-back keeps the setting. I tested it: the column is still `'on'` after put-back, and a guest change saves. The contract does not cover this, and I judge it acceptable: put-back restores the page as its owner left it, and while taken down the page answers as unknown whatever the column holds.
5. **No race: holds.** The check is in the write's own statements. The fallback read after a write that wrote nothing only chooses the answer.
6. **Cap and existing slots: hold.** With the setting on, a guest cannot create a slot, cannot remove one (`null` is stored as a value), and stops at 200 changes a day.
7. **Rollback: holds.**
   - The migration is `ALTER TABLE artifacts ADD COLUMN visitor_edits TEXT`: nullable, with no default.
   - The rollback test runs the old publish and the old guest write against the migrated database.
   - The rollback notes in `result.md` are accurate:
     - the old code reopens guest changes on public pages;
     - a page the old code makes restricted keeps `'on'`, but every read ignores the column while the page is restricted.

## Round 2: the visitors-only change (3540559)

- **The new path:** `POST /_api/pages/visibility` with `{csrf, artifactId, visitorsCanChange}` and no `visibility` calls `store.setVisitorEdits`. That is one `UPDATE … SET visitor_edits` with `WHERE <owner's page> AND visibility IS NULL`, and it never assigns visibility. The authorization (session, form token, owner scoping) stays in the capability and the store's WHERE clause (AP-009).
- **Stale tab:** I made the page private, then sent the flag-only form with true and with false. Both answered 409 `conflict`. The column stayed NULL, visibility stayed `restricted`, and the viewer read is still "no such link". Round 1's stale-tab path is closed.
- **409 vs 404 tells a non-owner nothing:** 409 is possible only when the owner clause matches. Another account gets the one 404 `not_found` for its restricted page, its public page, its taken-down page and an unknown id.
- **Taken-down page:** the owner's flag-only `true` answers 200 and sets the column. The page stays taken down: its read and a guest write are identical to an unknown link.
- **Form token and Origin on the new form:**
  - missing or wrong csrf, a hostile Origin, `Sec-Fetch-Site: cross-site` and a Bearer key each answered 403;
  - no session answered 401;
  - both fields absent, `"true"` as a string and `visibility: null` each answered 400;
  - nothing changed in any of these cases.

## Other checks

- **`refused` mapping:** 403 in `http.ts`, in the viewer's `STATE_STATUS` and in app-react. MCP and `/v1` have no keyless path that can produce it. Its body is one fixed sentence: no key, id or internal detail.
- **The React app:**
  - The box starts unticked: its state lives in a body that is mounted only while the dialog is open.
  - Requests carry the form token.
  - No key reaches JSON or script.
  - There is no `useEffect` and no timer, and `npm run lint:react` passes.
- **Agent words:** the words in `mcp.ts` for `publish_artifact` and `set_state` are accurate.
- **Existing tests the worker changed:** each change was needed by the new behaviour, and none weakened a protection.
  - The helpers that check that a guest change saves now turn the setting on first.
  - In `isolation.test.mjs`, the probe write's expected 403 still proves the request arrives, without a preliminary request, and that the page can read the answer.
- **Old page scripts:** a script written before this change gets a 403 on a click and reads the state again. There is no crash and no data loss.

## Criteria

1. **On a public page with the setting off, a guest change is 403 `refused` and changes nothing; GET says `visitorsCanChange: false`: pass.**
2. **With the setting on, a guest change saves, up to 200 a day: pass.**
3. **Only the signed-in owner can turn it on; a restricted page refuses guest changes; making a page private turns it off: pass.**
4. **Existing pages start off; turned on in the app, the page's own button saves again: pass** (browser tests `state` and `visitors-react`).
5. **`set_state` with a key works as before, and a page sees the change on its next read: pass.**
6. **Tests and checks: pass.**

| Command | Round 1 (55ebd1b) | Round 2 (3540559) | Round 3 (21b7181) |
| --- | --- | --- | --- |
| `npm run build:app` | pass | pass | pass |
| `npm run check` | pass | pass | pass |
| `npm run lint:react` | pass | pass | pass |
| `shellcheck scripts/*` | no findings | no findings | no findings |
| `scripts/work-check lint` | 140 tasks ok | 140 tasks ok | 144 tasks ok (with this file) |
| workers, targeted (`visitor-edits guest-state restricted-pages rollback limits`; round 2 adds `app-react`) | 62/62 | 79/79 | not run (full suite instead) |
| `npx vitest run --project workers` (full) | not run | not run | 1348/1348, 50 files |
| `npx vitest run --project view` | 16/16 (`state`) | 16/16 (`state`) | 443/443, 15 files |
| `npx vitest run --project smoke` (90 s limit per test) | not run | not run | 209/209 |
| Browser: `state` | 6/6 | 6/6 | included below |
| Browser: `visitors-react` | 4/4 | 4/4 | included below |
| Browser: `isolation` | 35/35 | 35/35 | included below |
| Browser: `visitors-react pins-react folders-react state isolation` together | not run | not run | 66/66, 5 files |

No run timed out, so nothing was re-run.

## Findings

None blocking.

## Suggestions

1. **The flag-only answer on a taken-down page** says `visibility: "public"`. It is cosmetic and owner-only, and the page stays taken down. The executive kept it as it is.
2. **Put-back keeps "visitors can change data".** I judge this acceptable, as explained under point 4. If the founder wants a take-down to reset it, clear the column in take-down.
3. **There is no production check for the setting turned on.** The contract leaves it as a follow-up: a standing page that the founder sets up after the deploy.
