---
task: T-0179
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: e45e89b04eb9eb144d6155e21db9fc0cbf56239d
verdict: pass
---

# T-0179 verification

One round, risk `standard`. I read the contract before `result.md`, read the code change myself and drove the real Workers (`startStack` from the browser tests, with a GitHub sign-in stand-in) from a scratch script under `$TMPDIR/spectral-plane/T-0179/render/`. The only file I changed is this one.

Note on the diff: the local `main` ref in this checkout is stale (`3960a69`), so `git diff main...HEAD` shows 131 files of already-merged work. The task's own change is `05cec25..e45e89b` (the commit before the contract): 10 files, of which the product code is `packages/core/src/capabilities.ts` (+16/-8), `workers/api/src/app.ts` (+3/-2), `workers/api/src/app-style.ts` (+8), plus `workers/api/README.md`, the two tests and the task folder.

## Which code the tests ran

The worktree has an ignored `node_modules/` with only `@spectral/{api,app,core,view}` symlinks, each resolving (`readlink -f`) into `.worktrees/T-0179/…`, not the main checkout. `git ls-files node_modules` is empty and `git status --ignored` lists `node_modules/` as ignored: nothing of the workaround is committed. The main checkout (`/home/user/spectral-plane`, another branch) has no `takesName` in `capabilities.ts` (`grep -c` = 0), and the two new T-0179 tests (which expect no name step for "Gus-Gee") pass here, so the tests ran this worktree's core. My real-Worker render showed the new sentence, which also only exists in this worktree.

## Criteria

1. **Met.** `readInvite` sets `takesName = displayNameOf(session.name)` when `displayName` is null and the rules accept it; `needsName` only when there is no chosen name and no acceptable sign-in name. Real render (login `gus-guest`, no display name): h1 "Dana invited you to view the page Plan", the sentence "People with access to this page will see you as gus-guest. You can change it in your profile.", Accept and No thanks, 0 textboxes.
2. **Met.** Accept → 303 to `/pages/<id>`; `accounts.display_name` went `null` → `gus-guest` (D1 query before and after). The workers test checks the grant row and the owner's `/access` list showing the name. Trim/collapse: a sign-in name `"  Tom &   <b>Jerry</b> "` is offered as `Tom & <b>Jerry</b>` (collapsed, trimmed, escaped) — the value shown is exactly what is saved (`takesName` from `displayNameOf`).
3. **Met.** `takesName` is computed only when `displayName === null`; the sentence is absent and `display_name` stays "Chosen" after Accept (test "a chosen display name is left alone…").
4. **Met.** Empty name → `displayNameOf` returns `ok(null)` → name step. Real render: login `admin` (reserved) and a 300-character sign-in name both get "Choose the name others will see". The T-0176 name-step tests now use `person("Admin", false)` with unchanged assertions and pass (they cover: name first, Accept posted without a name spends nothing, then the same link accepts; decline needs no name; dead link one page).
5. **Met.** `setDisplayName` is called only inside `if (spent !== null)`, i.e. only when the store batch spent the invite and wrote the grant (`meta.changes === 1` for both). The unusable, own, already and public paths all return before or without that branch; the test checks `display_name` stays null for a random secret, the maker's own link, a held page and a public page.
6. **Met.** Rendered from the real Worker: name step at 390 px light/dark and 1280 px light/dark. The field is full width, 36 px high, 1 px `--input` border, 8 px radius, 12 px horizontal padding, 14 px text from 48rem, dark background `--input` at 30 %, label above it; on focus (dark, desktop) the 3 px ring around it is visible. It matches `input.tsx`'s shape. Worker's two screenshots are in the task folder.
7. **Met.** Two new tests in `page-invites.test.ts` cover 1–3 and 5; 4 by the three T-0176 tests changed to a reserved sign-in name (named in `result.md`). Not separately tested: refused-character / too-long sign-in names (same branch; I checked too-long in the real render).
8. **Met, rerun by me in the stated order:** `npm run build:app` (built) → `npx vitest run --project workers`: 58 files, **1517 passed** → `npx vitest run --config vitest.browser.config.ts`: 34 files, **348 passed, 3 skipped, 0 failed** (the phone case of `app-comment-write-react` passed this time).

## Boundary and security questions from the brief

- **Name saved without an accept:** no (criterion 5). A failed accept (`spent === null`) saves nothing.
- **Renamed by another path:** the only new write is `store.setDisplayName(account, …)` inside `acceptInvite`, for the caller's own `accountId`, after `personOf(input, ctx, true)` (session plus csrf). `acceptInvite` is called only from `inviteAnswer` (`POST /invite/<secret>`, after `readFormSession` with the form's csrf); no HTTP API or MCP route calls it. The value is the caller's own sign-in name, never request input.
- **Attacker-chosen sign-in name:** it goes through `displayNameOf` (refused characters, length, reserved names, collapse) before it can be offered or saved, and the sentence uses `esc()`. With `identities.display_name` set to `<img src=x onerror=alert(1)>` the page source shows `&lt;img src=x onerror=alert(1)&gt;` and `main img, main b` count 0; `Tom & <b>Jerry</b>` is shown as `Tom &amp; &lt;b&gt;Jerry&lt;/b&gt;`. (Such a name has no refused character, so it can be saved as text, as it could if typed in the name step; where it is shown elsewhere is unchanged by this task.)
- **Sentence shown only when the name will be taken:** it is drawn only when `takesName !== null`, which is only on the `offer` kind with no chosen name and an accepted sign-in name; not on the name step, own, already, public or unusable pages.
- **CSS on other pages:** `/app.css` (`STYLE`) is served only to the server-rendered pages of `app.ts`; the React app uses its own `app/src/app.css`. The only `<label>` and non-hidden `<input>` in `workers/api/src` is the name step's (grep), so the new `label` and `input[type=text]` rules touch nothing else. Rendered the sign-in page (phone, light) and the invite link shown once (desktop, light): unchanged in look, no stray rules.

## Blocking findings

None.

## Suggestions (non-blocking)

- The name is written after the accept batch, unconditionally (`UPDATE accounts SET display_name = ?`). If the person sets a display name in another tab between the read and the write, the sign-in name would overwrite it; if the write fails, they hold the grant with no display name (the worker notes this). A `WHERE display_name IS NULL` guard, or putting the write in the batch, would close both; not worth a round at this stage.
- The first new test's title mentions "a sign-in name the rules refuse still gets the name step", but that case is covered by the changed T-0176 tests, not by this test.

## Not checked

- Phone-light focus state and the Allow screen / join question pages (they have no label or text input, so the new rules cannot match there).
- Sign-in providers other than the GitHub stand-in (an email or other provider's name reaches `Session.name` the same way; I set it directly in `identities.display_name`).
- `npm run lint:react` and the smoke project (no React code or smoke step changed).
