---
task: T-0100
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: c8ae7a24fac9b848fa157c9b024d366ed07e69bb
verdict: pass-with-notes
---

# T-0100 verification

## What I ran (worktree `.worktrees/T-0100`, HEAD c8ae7a2, one commit on `origin/main` da450c3, which has the T-0098 bubbles)
- `npx tsc --noEmit -p .`: exit 0.
- `npx vitest run --project workers`: 34 files, 1200 passed. No timeout.
- `npx vitest run --project smoke`: 148 passed. `--project view`: 14 files, 416 passed.
- `npx vitest run --config vitest.browser.config.ts`: 21 files, 226 passed, 2 skipped (the screenshot describes, gated on env vars). This includes `profiles.test.mjs` and the T-0098 bubble tests in `comments.test.mjs`, on this head.
- `shellcheck scripts/*` (as `.github/workflows/work-check.yml:60`): clean. `scripts/deploy-guard`: ok (2 wrangler configs). `scripts/work-check lint`: 97 tasks ok.
- The worker's browser count (210) came from the older base. The numbers above are from this head.

## Criteria
1. **Save, top bar, card, clear, refusals: pass.** `profileNameRequest` (`workers/api/src/account.ts:251`) checks the session, then the flag, then `formOf` (exact Origin, form content type, 2 KB), then `setDisplayName` (`packages/core/src/capabilities.ts:2260`). That calls `personOf(..., true)`, which checks the session token and csrf. These are the same checks `matchingRequest` and `dismissRequest` use. The rules live in the core, in `displayNameOf` (`:2220`):
   - the length is counted in code points after trimming and collapsing spaces;
   - `\p{Cc}`, lone surrogates (`isWellFormed`), U+202A–202E, U+2066–2069, U+2028/2029, U+200B–200F and U+FEFF are refused, and the message names the character;
   - reserved names are compared after NFKC, lower-casing and removing `\p{P}\p{Z}\s`, and all 13 names of R-0017 §2.2 are listed;
   - an empty name stores NULL.

   `top()` (`app.ts:221`) prints `esc(displayName ?? name)`. Every page reaches it through `sessionOf`, which uses `withProfiles`, or through `makeKey`, which was also updated. Tests: `profiles.test.ts:91-179`.
2. **A key or grant cannot set it: pass.** I looked for a way round and found none:
   - `setDisplayName` has one caller, `account.ts`.
   - No `/v1` route and no MCP tool reaches it. `http.ts` and `mcp.ts` change only the `whoami` call.
   - `personOf` needs a session token, which is a different secret from a key and a grant. It also needs the session's csrf.
   - The route lives in `handleApp` (the app host) behind `formOf`'s exact-Origin check.
   - Tests (`profiles.test.ts:184-215`) try a bearer key with and without Origin, PUT, POST and PATCH on five `/v1` paths, MCP tool names, and a direct core call with a key as the token or a missing or wrong csrf.
3. **`author` and `whoami.name`: pass.**
   - `toCommentView` (`capabilities.ts:1021`) builds `author` only from `via`, `viaName` and the display name looked up for the `user:<uuid>` in the label. It never includes an address, provider, subject or id.
   - The lookup is one `displayNames` call over the distinct ids (`:1057`) at list time, so a rename shows on old comments.
   - HTTP and MCP both go through `readComments`, and `whoamiAnswer` is shared between them.
   - Tests: `profiles.test.ts:220-282` check HTTP equal to MCP, rename and clear, and no id-shaped value inside `author`. They also check that a house key's `whoami` is unchanged.
4. **Chat view header: pass.** `writer()` (`page-preview.html:944`) sets everything with `textContent`. It uses the existing `icon("bot")` from the fixed `ICONS` set. `initialsMark` (`:969`) chooses its class from `c0`–`c5` in code. `profiles.test.mjs` passes in both host shapes, and the hostile name and hostile `for` show as text.

   **On the harness rewrite (focus 5):** the person rows inject exactly the `CommentAuthor` shape the core emits (`{kind:"person", name}`). The view is a pure function of that JSON. The server side of that shape is proved in workerd: a session comment written through the core, then listed through both real adapters (`profiles.test.ts:228-253`). The agent row with the server's own answer is also tested unrewritten (`profiles.test.mjs:210`). Together these genuinely prove criterion 4.

   No real adapter writes `via: "session"` comments today, so a person's header cannot occur in production until `save_comment` exists. That limit is honest and stated in `result.md`.
5. **Flag off: pass.**
   - The card is hidden, the route answers 404 when a session is present, `author` and `whoami.name` are absent, the top bar shows the sign-in name, and PostHog being down counts as off (`profiles.test.ts:286-326`).
   - The browser test checks that the old two-span header comes back. The `else` branch of `writer()` is byte-equivalent to main: name, then badge.
   - The stand-in change in `comments.test.ts`, `accounts.test.ts` and `oauth.test.ts` is one expression each. It answers `spectral-profiles` off and leaves every other flag as before. No assertion changed, so those suites now prove "flag off = as on main". That is honest. The two `expect(asked).toEqual([])` assertions in `comments.test.ts` (`:406`, `:465`) are untouched and pass.
6. **Suites, docs: pass** (above). In the README, "A display name", the Comments bullet, `whoami` and the flag paragraph match the code.

## Focus checks
- **Migration** `0015_profile_name.sql`: two `ALTER TABLE … ADD COLUMN`s, add-only. `rollback.test.ts` gains the one file name.
- **CSP** unchanged: there is no diff to any header constant, and every new response is asserted against `SECURITY` (`profiles.test.ts:51`).
- **The three boundaries:**
  - publish keys: `auth.ts` is unchanged, and `whoami` only adds `name`;
  - take-down: untouched;
  - the public viewer: `workers/view/src` and `workers/view/test` have no diff, and no author is served on speck.page.
- **No timers:** the diff adds no `setTimeout` or `setInterval` outside tests.
- **Bubbles coexist (focus 7):** the `page-preview.html` change is two local hunks (the avatar CSS, and `writer` plus `initialsMark`). The T-0098 browser tests (comment header, "Show on page", the bubble highlight) pass on this head.
- **work/tasks:** only `T-0100-display-name/` is touched.
- **Smoke as `e2e` after deploy (focus 8):** `flagDistinctId` sends `e2e`, and the flag is on for it, so the "on" branch runs. The e2e key is a house key (`via` key-secret or legacy-list, with no `name`), so `viaName` = `"e2e"` (`credentialOf`, `capabilities.ts:989`) and `author` = `{kind:"agent", name:"e2e"}`, which is exactly what the check expects. `deploy.yml` sets no `SMOKE_EXPECT_*`, so if PostHog fails for both listings the step prints "OFF, not checked" and passes. Smoke tests cover on, off, expected-on-but-off, and a tampered `for`.

## Blocking issues
None.

## Suggestions (not blocking)
1. **The smoke can roll back for a reason that is not a product defect.** The HTTP and MCP listings each evaluate `spectral-profiles` separately. The 30 s cache is per isolate, and failures are not cached. If PostHog answers one call and times out on the other, `cmp` fails with "comments: list: HTTP and MCP differ" (`scripts/smoke`, just above the profiles step) and the deploy rolls back. The same class of risk already exists for `spectral-comments`; this change adds one more independent evaluation. A possible fix: when the two listings differ only by `author`, say "profiles flag answered differently" and continue.
2. **Founder step 3 will report a false fail.** It says "a name with … a line break pasted in". An `<input type="text">` strips CR and LF from its value (the HTML value sanitization algorithm), so the browser removes the line break and the name saves. The core does refuse a newline (covered in the tests). Change the step to tab only, or say that a pasted line break is removed by the browser.
3. **The route answers 403 instead of 404 when the flag is off and there is no session.** `profileNameRequest` returns `refusedPage()` before it asks the flag. On main, the same request is a 404. No real client sends this.
4. **R-0017 §2.5 differs in two small ways.** An unnamed person gets a "Y" initials mark rather than Lucide `user-round`, and the colour is a hash of the name, not of the account id. Both are allowed by the contract's wording. Revisit them with pictures.
5. **The `whoami` tool description still says "Reveals nothing else."** With the flag on, it now also returns `name`. Update the description when the flag goes to everyone (the worker noted this).
6. **Reserved names do not catch homoglyphs** (for example, a Cyrillic "С" in "Сlaude") or symbol suffixes. This is not required by R-0017 and is fine at this stage.
