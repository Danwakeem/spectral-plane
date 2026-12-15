---
task: T-0102
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: b72accd3d086ff313581bc8aa31c66bdd2437faf
verdict: pass-with-notes
---

# T-0102 verification

Round 1. HEAD b72accd, one commit on `origin/main` e6c3cb7. Risk `boundary`, so I probed it adversarially. I read the contract before `result.md`. No blocking finding.

## 1. Checks on this head (run by me)
- `npx tsc --noEmit -p .`: exit 0.
- `npx vitest run --project workers`: 36 files, 1234 passed. The 1,000-changes test did not time out.
- `npx vitest run --project smoke`: 1 file, 158 passed.
- `npx vitest run --project view`: 14 files, 416 passed.
- `npx vitest run --config vitest.browser.config.ts`: 24 files, 247 passed, 2 skipped (both were skipped before this task).
- `shellcheck scripts/*`: exit 0.
- `scripts/deploy-guard`: ok (2 wrangler configs).
- `scripts/work-check lint`: 99 tasks ok.

## 2. The server-side fetch (`packages/core/src/profile-picture.ts`, `fetch-image.ts`)
I bundled the core's `pictureHostAllowed`, `sizedPictureAddress` and `checkProfilePicture` with esbuild into a scratch script and ran them on hostile inputs.

**Refused (null):**
- a trailing dot (`avatars.githubusercontent.com.`, `lh3.googleusercontent.com.`)
- port 8443 or 444
- `http:`
- userinfo (`user@…`, `avatars.githubusercontent.com@evil.test`)
- look-alike suffixes (`avatars.githubusercontent.com.evil.test`, `x.googleusercontent.com.evil.test`)
- extra labels (`x.avatars.githubusercontent.com`, `a.b.googleusercontent.com`)
- the bare `googleusercontent.com`
- an IP number
- the other provider's host, both ways round

**Normalised to an allowed host:**
- uppercase input becomes lowercase (`URL.hostname`).
- `:443` is dropped by the URL parser.
- Ideographic full stops and `\@evil.test` are parsed by WHATWG URL to `avatars.githubusercontent.com` itself.
- IDN or punycode labels under `googleusercontent.com` are allowed. They are still one label under Google's own domain.

**Redirects.** The fetcher uses `redirect: "manual"` and asks `allowed` (the provider's own host check) before every hop, at most 2 hops. The worker's test "never fetches a host off the list…" shows a redirect from GitHub's host to another host is refused before it is requested.

**Deadline and size.**
- The deadline is `AbortSignal.timeout(8 s)`, passed to `fetch`, so it covers the body too.
- A `content-length` over 16 KB is refused at once.
- `read()` cancels the stream as soon as more than 16,384 bytes have arrived. Nothing unbounded is buffered.
- Headers sent: only `User-Agent` and `Accept`. No cookie or key.

**Who controls `picture_url`.**
- Only `keepProviderPicture` writes it.
- It is called in `finishSignIn` (`app.ts`) after `signInOrAsk` succeeded, and in `finishAddWay` (`account.ts`) unless the add was refused.
- The value is GitHub's `avatar_url`, from the API with the user's token, or Google's verified ID-token `picture` claim.
- It is filtered by `sizedPictureAddress` when it is stored, and checked again when it is fetched.
- No HTTP or MCP route writes it.

## 3. The bytes
Results of `checkProfilePicture`:

**Refused, each with words:**
- SVG, GIF, empty input
- an APNG with `acTL` before `IDAT`
- 257 px (PNG, and the JPEG SOF height)
- a width of 0xFFFFFFFF
- 16,385 bytes
- a PNG truncated to 20 bytes
- a JPEG with no SOF
- a JPEG with a zero-length segment. It terminates.

**Accepted:**
- 96 px, 256 px, 16,384 bytes
- a progressive JPEG (SOF2)

**Stored and served type.** The stored type is the one found in the bytes, and `readPicture` serves the stored type. The worker's test "takes a JPEG…" covers a header that claims the wrong type.

**Accepted but harmless (suggestions):**
- A PNG truncated just after `IHDR` (33 bytes, no `IDAT`).
- A PNG with HTML appended after `IEND`.
- `acTL` placed after `IDAT`. Browsers do not animate that.

All three are bytes from the provider's own host. They are served only as `image/png` with `nosniff` and `default-src 'none'`, or put in a `data:image/png` `<img>`. A file that does not decode fires `error` in the chat view, where the initials show. On the Account page it shows a broken image.

## 4. Serving in the app
**The picture route.** `pictureRequest` (`account.ts`) returns `notFound()` in every case but one: a session cookie, a session, a stored picture and the flag on, and then `readPicture` compares the id with the row's own key. The id is never used to build a key.

The answer carries:
- the stored type
- the app's header set (so `nosniff` and the policy)
- `Cache-Control: private, max-age=86400`
- `Vary: Cookie`

The worker's tests cover another session, none, a wrong id, an uppercase id, a trailing slash, a key in `Authorization` and the flag off.

**The policy.** I compared the strings:
- main `app.ts:75`: `default-src 'none'; style-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`
- head `app.ts:76`: `default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`

The only difference is `img-src 'self'`.

**Anything else on the app's origin that loads as an image?** On the app host, `index.ts` sends everything except `/healthz`, `/mcp` and `/v1/*` to `handleApp`. Its only non-HTML GETs are `/app.css` and the picture route. `/v1/*` answers JSON and needs `Authorization`, which an `<img>` cannot send. Nothing else matters.

## 5. Session-only writes
- `setPictureFromProvider` and `removePicture` call `personOf(…, true)`: the session token plus its form token.
- `readPicture` calls `personOf(…, false)`.
- No MCP tool names a picture. The worker's test also tries guessed tool names and 16 guessed `/v1` paths.
- Both POST handlers check, in order: cookie, session, flag, then `formOf` (exact `Origin`, a form body), then csrf in the core.
- A key in `Authorization` with no cookie gets `refusedPage` (403).

## 6. What agents and others receive
**`author.key`** is `HMAC-SHA-256(key = "author-key:" + EMAIL_MATCH_KEY, msg = artifactId + ":" + accountId)`, cut to 32 hex characters. It is per page and does not reveal the account id.

**`people`:**
- Only in `preview_page`, which is `visibility: ["app"]`, with the flag on, for a caller with `principal.account`.
- The HTTP preview route calls `previewPage(…, people = false)`.
- The MCP text content is only "Version N of the page, for the interface."
- `list_comments`, `whoami`, `get_artifact` and `show_page` carry no picture (worker's test).

**A key holder with an account who calls `preview_page` by hand.** I judged that this does not block.
- `preview` requires `mayReach`. For a caller with an account, that is `mayActOn`: its own account's pages. The founder key has no account, so it never gets `people`.
- A comment counts as a person's only if `via === "session"` or `typed === "view"`.
- A view comment is stored only for a caller who may act on the page, so its label is the page owner's account. No route exists today for another account's session to comment on someone else's page.
- So `people` can only ever hold the caller's own account's name and picture, which that account already has.
- Nothing crosses to another person, and none of the three boundaries is involved.
- It does contradict the letter of "agents never get a picture" for this one hand-made call. This is suggestion 1.

## 7. Chat view (`page-preview.html`)
- `setPeople` believes only `^data:image/(png|jpeg);base64,[A-Za-z0-9+/]{1,22000}={0,2}$`, and at most 20 people.
- `pictureOrMark` creates an `<img>` with its `src` set to that address. An `error` listener (`once`) swaps in `initialsMark`.
- Nothing from `people` reaches `innerHTML`.
- `compose(body.html, body.policy, …)` and the frame's sandbox and policy are untouched. The hunk changes no byte-0 or frame code.
- The "in <app>" badge from `save_comment` is still appended after the name.
- The browser tests cover both host shapes, our origin blocked, `data:` blocked (initials), bad addresses, and a comment typed in the view.

## 8. Production smoke as `e2e`, reproduced
**Set-up.** `startWorkers({ production: true })` with a PostHog stub:
- on: revise, preview-images, state, wait, chat-preview, comments, profiles
- off: oauth, image-shrink, image-fetch

Then `bash scripts/smoke` with the harness's local variables. The script is in scratch, outside the repository.

**Results.**
- **As `deploy.yml` runs it (no `SMOKE_EXPECT_*`):** `smoke: PASS`, exit 0. Chat preview, comments and profiles all ran. Only image-shrink, image-fetch and oauth printed "not checked", and those are off in production.
- **With `SMOKE_EXPECT_CHAT_PREVIEW/COMMENTS/PROFILES=1`:** `smoke: PASS`, exit 0.

**The new and changed steps:**
1. **`chat preview: preview_page`** (exact key list, unchanged). `e2e` has no account, so `previewPage` returns `previewArtifact(input, ctx)` before any profiles lookup. Prints `smoke: ok: chat preview: preview_page: the page's html, its version, the viewer's policy, and a short text`. The T-0101 defect class does not recur.
2. **`chat preview: route: never carries people…`**: `has("people") | not` on the HTTP route. That route never asks for people, for any caller. It fails only if the route starts carrying them, which would be a defect. Prints its ok line.
3. **The app header set** now names `img-src 'self'`. This is fixed text, the same for every caller.
4. **`app picture without a session`**: 404, the header set, no cookie, the unknown-route body. Then use and remove with no session: 403 "Refused", no cookie. No cookie means `refusedPage` or `notFound` before any flag or store is read, so flags and `e2e` play no part. Prints `smoke: ok: app picture without a session: …`.
5. **The profiles steps** as `e2e`: `author` on agent comments has no `key` (agent comments are not a person's). Their exact checks still pass.

**Migration 0017.** It applies before the deploy (`deploy.yml:71` before `:84`).
- Main's still-running code names only explicit columns: `INSERT INTO accounts (id, created_at…)`, no `SELECT *`. It is unaffected by new columns, and so is a rolled-back deploy.
- With the columns NULL, the new code behaves:
  - the session query gives `picture: null`
  - `listWays` gives `hasPicture` false (`picture_url IS NOT NULL`)
  - `smallPictures` filters `picture_key IS NOT NULL AND picture_bytes <= ?`
  - `readPicture` returns null on a NULL key

## 9. Flag off
**Off:** the card, the buttons, the routes (404 with a session), `people` and `author.key` are all absent. Nothing is fetched (worker's test "with the flag off…").

**What still changes with the flag off:**
- **The app's policy string.** `SECURITY_HEADERS` is a constant, so `img-src 'self'` is on every app answer whatever the flag says. The contract's Scope says "`img-src 'self'` is added to the app's policy and nothing else in it changes" and does not tie it to the flag. Its acceptance criterion 3 compares the policy with main without condition. The smoke and ten test files pin the new string for every answer.
  - I judge this acceptable: U6 a accepted this exact relaxation, the header is invisible, and with the flag off nothing on the origin serves an image except `/app.css`, which is not one.
  - Gating it on the flag would make the policy differ per person, which is worse.
- **`keepPicture` at sign-in.** It writes `identities.picture_url` with the flag off too. This is never shown, and the result says so. It is not visible to anyone.

## 10. Scope and the boundaries
- **No new cloud resource or charge:** `wrangler.jsonc` and `infra/` are unchanged. The existing R2 bucket and D1 are used.
- **`workers/view`:** `src/` and `test/*.test.mjs` are unchanged. One new fixture, `workers/view/test/fixtures/profiles-api-entry.mjs`, is an API entry for the browser test. It stubs only PostHog and the avatar host, and it is not a viewer change.
- **The three boundaries hold:**
  - publish keys and take-down are untouched;
  - the public viewer serves nothing new;
  - the picture is never on `speck.page`.
- **No timers:** `setTimeout` and `setInterval` appear in no changed product file. The chat view's fallback is an event.
- **Under `work/tasks/`,** only `T-0102-provider-picture/` changed.
- **Edited existing tests are honest spec changes:**
  - the policy constant in 10 files gains exactly `img-src 'self'`;
  - `author` gains `key: stringMatching(/^[0-9a-f]{32}$/)` in `profiles.test.ts` (4) and `save-comment.test.ts` (3), with the other fields still exact;
  - `rollback.test.ts` adds `0017_profile_picture.sql`.
  - No assertion is weakened.

## Blocking issues
None.

## Suggestions (non-blocking)
1. **Hand-made `preview_page` calls.** An account's key or grant calling `preview_page` by hand gets `people` with its own account's picture as `data:`. To meet "agents never get a picture" literally, give `people` only to an OAuth-granted caller, or move it to a separate app-only tool. Today it exposes nothing the account does not own.
2. **The author key's secret.** Without `EMAIL_MATCH_KEY`, the author key is an HMAC under a public label. Anyone who knows an account id and a page id could then confirm that the person commented there. Production has the secret (`infra/MANUAL.md`), but a dedicated secret, or refusing to emit `key` without one, would be cleaner.
3. **`checkProfilePicture` gaps.** It accepts a PNG with no `IDAT` and one with bytes after `IEND`. Requiring an `IDAT` and an `IEND` at the end would make "truncated or polyglot refused" literal. A broken picture on the Account page has no initials fallback.
4. **Orphaned R2 objects.** An absorbed account's (`absorbed_into`) picture row and its R2 object are not cleaned up when the account is joined into another. The object stays private, but it is no longer reachable by anyone.
5. **Flag leak on cross-site posts.** The POST handlers check the flag before `formOf`. A cross-site post with a session cookie therefore gets 404 (flag off) or 403 (flag on), which shows the flag state. `SameSite=Strict` makes this moot today.
