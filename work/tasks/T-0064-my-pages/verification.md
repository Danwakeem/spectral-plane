---
task: T-0064
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: d15066f4b8a539bcaec54548b28f5a993ad4e1d4
verdict: pass-with-notes
---

## Round 1 (2026-12-13), at d15066f4b8a539bcaec54548b28f5a993ad4e1d4

Scope: `git diff origin/main..HEAD` (base 203122c, 17 files), with risk class `boundary`. I read the contract before `result.md`, then probed the code adversarially in workerd and re-ran every suite.

**No blocking issues.** All three boundaries hold:
- **Take-down:** nobody can take down or put back a page that is not theirs, and the founder's take-down cannot be undone from the app.
- **Publish keys:** the house rule never reaches a key.
- **What the public viewer serves:** the stored link appears only in the owner's own `/pages` list.

## Acceptance criteria

1. **Pass.** `workers/view/browser-test/my-pages.test.mjs` runs in Chromium. A person signs in through a stand-in Authorize page. A personal key made by the founder key publishes a page whose title is full of markup. `/pages` lists that title as text: no `<b>` or `<script>` element is made, `document.scripts.length` is 0 and `window.pwned` stays undefined. The row says "Shown.". **Open** has `href` equal to `viewUrl` and `rel=noreferrer`, and clicking it loads the page on the local viewer (`#hello`). Passed in my run, 77/77.
2. **Pass.** The same file tests the round trip:
   - **Take down** lands on `/pages?done=down`, still signed in.
   - The row says "Taken down." and has no Open.
   - The viewer answers 404 for the link.
   - **Put back** lands on `?done=up`, and the viewer answers 200.

   In workerd, `my-pages.test.ts` ("takes the page's link down…") checks the viewer's own `viewArtifact` read before and after.
3. **Pass.**
   - Browser test: the house account (GitHub number 1753824) sees the "browser test" page made with a house key, takes it down and puts it back, and does not see the person's page. A second person sees "You have no pages here yet".
   - Workerd: the house sees `house page`, `founder page` and its own account's page, and never `e2e page` or the person's page. It is refused on e2e's page and on a person's page, and look-alike GitHub numbers and an unset `HOUSE_GITHUB_ID` give no house rule.
   - My probe: the house session cannot put back a founder take-down of a house page (`done=founder`, the link stays revoked).
4. **Pass.** In `my-pages.test.ts`, all of the following give one identical answer (`303 /pages?done=refused`) and change nothing:
   - another account's id, a house page's id, e2e's id, a made-up UUID, a malformed id and an empty id;
   - another page's take-down number on someone else's page.

   The following are refused with 403 and change nothing:
   - an `Origin` that is missing, `null`, `https://speck.page`, another site, a look-alike, `http:`, a trailing slash or uppercase;
   - a token that is missing, empty, wrong or another session's;
   - no cookie, a `text/plain` or JSON body, or an oversized body.

   `GET` with the form's fields changes nothing. A crafted cursor still lists only the caller's pages. In the browser, a form posted from another site with the real id and token gets 403.

   My own probes (workerd; the file is kept at `/tmp/claude-0/s/274225900630/scratchpad/spectral-plane/T-0064/zz-review-probe.test.ts`, copied into `workers/api/test/` only while it ran, then removed):
   - Duplicate fields `artifactId=<theirs>&artifactId=<mine>` give `refused`, and their page stays live.
   - B's session cookie with A's `csrf` gives 403.
   - A 2049-byte body gives 403.
   - The form route posted to the API host with a valid session gives 404.
   - Reflection: `?done=<script>`, `__proto__`, `constructor`, `toString` and `?before=<script>` / `"><b>` reflect nothing (`Object.hasOwn` over a fixed table).
5. **Pass.**
   - **Suites:** every suite passes (see Commands).
   - **Changes to existing tests:** I read the diff of each.
     - `api.test.ts` "link secrecy": it now reads `links` by its five original columns (`link_hash, artifact_id, pinned_version, created_at, revoked_at`), which are all the columns `0001_init.sql` defines. It still dumps `artifacts` and `versions` in full, and it adds a positive assertion on `link_id`. This is exactly what the stored link requires: nothing else was weakened.
     - `rollback.test.ts`: only the migration name list changed.
     - `stack.mjs`: it only adds a founder key and `query()` when a stand-in is used.
   - **No link anywhere else:** `my-pages.test.ts` checks that `/v1` (list, get, version, whoami, lookup, take-down, put-back, unknown id), `/mcp` (`list_artifacts`, `get_artifact`, `read_artifact`, `tools/list`), the app's redirects and refusals, and console output hold no link id. My probe adds the founder's `list_artifacts {all:true}`, `?all=true`, `?account=`, `get_artifact` and the account endpoints: no link id.
   - **Code reading:**
     - The only `SELECT` of `link_id` is `listMine` (`workers/api/src/store.ts:181`).
     - `find` and `list` name their columns explicitly, and there is no `SELECT *` in `workers/api/src`.
     - No new `logEvent` or `console.*` call was added, and PostHog is not called on these routes.
     - The browser test checks that the API Worker's dev log holds no link.
   - **Guards and smoke:** both guards pass, and the smoke's tests pass (60/60, including the new step's passing and failing case).

## Threat model, as probed

- **Authorization stays in the core (AP-009).** `personOf` (`packages/core/src/capabilities.ts:1058`) checks the session and the CSRF token. The actions call the existing `takeDownArtifact` / `putBackArtifact`, which apply `mayActOn`. The adapter (`workers/api/src/app.ts:216-231`) only parses, calls and renders.
- **The `house` flag stays with the session.** It is set only in `personOf`: `authenticate` (`packages/core/src/auth.ts:96`) never sets it.
  - My probe: a personal key of the house account gets 404 on `/v1/artifacts/<house page>/take-down` and on `GET /v1/artifacts/<house page>`, and the page stays live.
  - The author's test: that key lists no house pages.
- **The founder's take-down:** `store.putBack` refuses whenever any founder take-down is still in force, not only the latest one. The list offers no Put back, and taking the page down again does not open a way round it (tested).
- **A suspended account:** `findSession` excludes it, so `/pages` gives `303 /` and a form gives 403 with nothing changed (tested).
- **Markup in a title:** every value is escaped by `esc`, and the CSP is `default-src 'none'`. The tag set of `/pages` is fixed and every `href` matches `^https://speck\.page/a/[0-9a-z]{26}$` (tested with seven hostile titles). The stored id is also checked against `LINK_ID` before a URL is built from it.
- **Migration `0009_link_id.sql`:** a single `ALTER TABLE links ADD COLUMN link_id TEXT` (add-only, nullable). The rollback tests run the old `INSERT INTO links (link_hash, artifact_id, created_at)` against the migrated schema and pass. NULL rows show "the link to this page was not kept" and no Open (tested).
- **Rules:** no `setTimeout` / `setInterval`, `<script>` or `console.*` was added in `packages/` or `workers/api/src`, and there is no React.

## Mutation checks (protection switched off, then restored byte for byte from a copy; `git status` clean afterwards)

| Mutation | Result of `npx vitest run --project workers workers/api/test/my-pages.test.ts` |
| --- | --- |
| M1: Origin check in `formOf` removed (`app.ts:212`) | 1 failed: "refuses take-down and put-back without the exact Origin…" |
| M2: CSRF check in `personOf` disabled | 1 failed: "refuses them without the session's form token…" |
| M3: `createdBy !== "e2e"` dropped from the house clause of `mayActOn` | 1 failed: the house account test (it could take down e2e's page) |
| M4: house clause given to every account (`principal.house` check dropped) | 1 failed: "takes nobody else's page down, by changing the page id…" |

## Commands (at d15066f)

- `scripts/deploy-guard && scripts/infra-guard`: ok (2 configs), ok
- `npx tsc --noEmit -p .`: exit 0
- `shellcheck scripts/*`: exit 0
- `npx vitest run --project workers`: 19 files, 645/645
- `npx vitest run --project smoke`: 60/60
- `npx vitest run --project view`: 11 files, 397/397
- `npm run test:browser`: 9 files, 77/77
- Grep of the four outputs for `gho_`, `test-client-secret`, `__Host-session=` and `access_token`: 0 hits
- The reviewer probe (5/5) and the four mutations above
- `scripts/work-check lint`: run after writing this file

## Suggestions (non-blocking)

- **Wording of the founder refusal.** `?done=founder` is chosen by matching the core's refusal text (`app.ts:229`). A distinct error code from `putBackArtifact` would be sturdier, as the author proposes. Today a reworded message falls back to "stale", which is safe.
- **Repeated take-downs.** A crafted POST can take down a page that is already taken down, including one the founder took down: each such POST adds another `takedowns` row. It is harmless, because the founder's take-down stays in force and the list offers no Take down for such a page. The core could refuse a take-down of a page that is already down.
- **Wrong sentence on an expired session.** If a session expires between `sessionOf` and `listMyPages` in one request, the page says "That list address is not valid" instead of redirecting to `/`. This is a cosmetic race.
- **Duplicated stand-in.** The stand-in GitHub is duplicated in `sign-in.test.mjs` and `my-pages.test.mjs` (the author notes this).
- **Not run against production.** The new smoke step will first meet production in CI after merge. Firefox and Safari are unverified, as in T-0063.
