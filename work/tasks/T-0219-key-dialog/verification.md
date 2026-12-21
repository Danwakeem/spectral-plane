---
task: T-0219
reviewer: independent-review
model: claude-opus-5-5
reviewed_head: 9d91a74f0c60ad4ac59341140040a3727b3a5dee
verdict: pass-with-notes
---

# T-0219 verification: Make a key in an in-app dialog

## Round 2: the browser test's poll timeout (commit `9d91a74`)

I reviewed `4194510..9d91a74` on branch `t-0219-r2`, in `.worktrees/T-0219`.

**What changed since round 1.**
- `21977b8` changes only the line `Review rounds: 1` in the contract.
- `9d91a74` changes only `workers/view/browser-test/app-comments-react.test.mjs`. Two `expect.poll` calls now pass `{ timeout: 10_000 }` instead of the default 1 s:
  - the frame moved by script to another frame address must be answered `404`;
  - the page framed by another site must be answered exactly `[404]`.
- `git range-diff` of the replay (`b34931c..7c34d9e` against the replayed `4194510`) shows the same patch; only context lines from main differ (the `makeSpaceInvite` import). So the code is still what round 1 reviewed.

**(1) The diagnosis is sound.** The CI failure on #274 says `expected undefined to be 404`.
- `undefined` means no response for that frame address had been recorded yet. A wrong answer would have shown its status, for example `expected 200 to be 404`. So the failure is about time, not content.
- The test's `response` listener records an answer only after it has read the body (`await r.text()` for `/_frame/` addresses), which adds time on a loaded runner. The step also takes three hops: the script moves the frame, the frame requests the address, and the answer arrives.
- Nothing this test depends on was changed by T-0219:
  - it makes its key through the founder's `POST /v1/accounts/<id>/keys`, not the removed `POST /keys` or the new route;
  - the `/_frame/` route (`frameRoute`, matched before the screen check in `handleReact`) is unchanged;
  - the only T-0219 edit near it in `handleReact` is a comment;
  - `app.ts` lost only the make-key handlers and their route line.
- Locally, the file passes 2 of 2 on the replayed branch, each in about 25 s.

**(2) The change does not weaken the test.**
- The matchers are unchanged: `toBe(404)` and `toEqual([404])`. They are followed by the same checks that the body does not contain `OTHER-PAGE-MARKER`.
- A poll with a longer timeout keeps retrying a mismatch and then fails. The only cost is that a real failure takes up to 10 s longer to report.
- **Mutation.** I changed both expectations to `200` and ran the file. Both tests failed after their timeout, with `expected 404 to be 200` and `expected [ 404 ] to deeply equal [ 200 ]`, so the polls really see the `404` and still fail on any other answer. The test that runs after them also failed, which is expected because it depends on them. I restored the file with `git checkout --`.
- A served page would also be caught: its status would not be `404`, and the marker check still follows.

**Commands (at `9d91a74`).** I linked `node_modules/@spectral` in the worktree, as the executive asked; the folder is ignored by git.

| Command | Result |
| --- | --- |
| `npm run build:app` | ok |
| `npx vitest run --config vitest.browser.config.ts app-comments-react`, run 1 | **12 passed** (26 s) |
| same, run 2 | **12 passed** (25 s) |
| the mutation above (both expectations changed to `200`) | 3 failed, as expected; restored |

**Blocking findings, round 2:** none. The verdict stays **pass-with-notes**. Round 1's suggestions stand as written.

## Round 1

I reviewed `b34931c..7c34d9e` (origin/main to the branch head) in `.worktrees/T-0219`. That range has the contract commit and `T-0219: Make a key in an in-app dialog`. I did not write this code. Before reading the diff I read `AGENTS.md` ("What matters now", the `app.ts`/`oauth.ts` row on a secret shown once, FDN-027), `work/README.md`, the contract with its threat model, and `result.md`. I reviewed it as an attacker against the publish-key boundary.

## What I checked

**The route `POST /_api/keys/make` (`workers/api/src/app-react.ts`).**
- It is one `case` over `makeMyKey`, which is in `KNOWN`, and goes through the shared prelude of `apiRoute` like every other `/_api/` change:
  - a request with `Authorization` is refused (`403`), so a bearer key cannot make a key;
  - `jsonBody` needs the exact `Origin` and `Sec-Fetch-Site` same-origin or absent, so a cross-site fetch is refused;
  - the body must be `application/json`, at most 2,048 bytes (`MAX_JSON_BYTES`), and one unambiguous object; anything else is `403 refused`;
  - no session cookie, or no session, is `401`.
- The form token goes from the body to the capability. `makeMyKey` calls `personOf(input, ctx, true)`, which checks the token, then refuses a held session, then validates the name with `keyName` and makes the key with `issueKey` (limit of 5). The adapter adds no rule. Its one extra line maps the capability's `held` to `403 held` rather than the default `400`. That is only a mapping of the answer.
- `GET /_api/keys/make` is not in `KNOWN`, so it is an unknown route (`404`). The test asserts it.
- The answer is `jsonAnswer({ key })`: `Cache-Control: no-store`, the JSON policy, no `Set-Cookie`. Nothing in `app-react.ts` logs (no `console.`).
- `packages/` is unchanged, so the capability, hashing and every key check on `/v1` and MCP are untouched.
- **Mutation 1.** I changed the route to pass the session's own `csrf` instead of the body's, so the form token was no longer checked. Two tests failed: `my-keys.test.ts` "refuses a wrong, missing, speck.page or look-alike Origin; a missing or another session's token; …" and `app-access-account.test.ts` "holds for each POST route: … a wrong form token". I restored the file with `git checkout --`.

**The key in the browser.**
- `make-key-dialog.tsx` holds the key in `useState` only. The dialog is mounted only while `making` is true in `access.tsx` and `pages.tsx`, so Done, the X or Escape unmount it and drop the key.
- `lib/api.ts` `makeKey` returns the key and keeps no copy. `post()` uses `fetch` with `cache: "no-store"` and does not log.
- On success, `onMade` only calls `revalidator.revalidate()`. The loader reads `getKeys`, `getAgents` and `getLanding`, which hold no key. The loader no longer reads `?done=`.
- I searched the dialog, `api.ts`, `access.tsx` and `pages.tsx` for `localStorage|sessionStorage|document.cookie|indexedDB|console.|history.|navigate(|serviceWorker`. The only hits are the existing tab and search `navigate` calls in `pages.tsx`, which do not involve the key. The only `localStorage` in the app is `lib/appearance.ts`, which stores the theme. No service worker exists anywhere in `app/src`, `src` or `app-dist`.
- The key and the typed name are React text children, so they are escaped. Copy calls `navigator.clipboard.writeText` only in its own click handler. The app's other Copy link actions never see the key.
- An outside click does not close the dialog while a key is shown. That is a sensible choice.
- **Mutation 2.** I added `sessionStorage.setItem("k", done.key)` after `setMade`, rebuilt the app and ran `access-account-react`. The main-path test "makes a key in a dialog: …" failed, along with the tests after it that depend on it. I restored the file, rebuilt, and the file passed again (19/19).

**Removal of the old route.**
- `POST /keys`, `makeKey`, `shownKey`, `top` and `mcpAddress` are gone from `app.ts`. Nothing in `workers`, `scripts` or `packages` still posts to `/keys` or links to it as a form.
- `GET /keys` still redirects to `/access`, or to `/` with no session. That is in `MOVED` and tested.
- Sign-in, Allow, the join question, the invite pages and sign-out are untouched. Their tests pass in `--project workers` and in `stay-signed-in`.
- Each deleted or changed assertion has an equivalent or a reason:
  - the form page's `no-store`, no-cookie, no-redirect and only-place-it-appears checks moved to the JSON answer;
  - the HTML escaping of a hostile name moved to two checks: the list returns it as a plain string, and the answer does not contain it. React draws it as text;
  - the shown-key page's header test was deleted with the page and replaced by "POST /keys is 404 and makes nothing";
  - `app-design.test.ts` lost the icons only that page drew, and its 403 sample is now a wrong-Origin sign-out;
  - the held, limit and name outcomes moved from `303 /access?done=…` to `403 held`, `409 conflict` and `400 invalid_request`.

  I found no lost coverage of a boundary.

**FDN-027.** The changed React files use no effect hooks and no timers. `npm run lint:react` passes.

**Smoke.**
- The old step "POST /keys with no session and no Origin → 403 Refused" is gone.
- `/_api/keys/make` joins the existing loop, which checks "no session with our Origin → 401" and "a stranger's Origin → 403", each with the fixed JSON header set and no cookie. The boundary is still checked in production, now on the route that matters.
- The step makes two plain requests that create nothing, so it adds no flakiness.
- The two fault cases in `smoke.test.mjs` now target the new route ("a make that answers 200 without a session", "a make refusal that sets a cookie"), and both are still caught.

**Screenshots.** I looked at `t0219-name-wide.png`, `t0219-key-wide.png` and `t0219-key-phone.png`.
- The name step and the key step are clear.
- The words "shown this once and cannot be shown again" are present.
- The 52-character key wraps inside the dialog at phone width, with no sideways scroll.
- The `/mcp` address is the page's origin. It shows `localhost` in tests and will be `app.speck.page` in production.

## Commands (at `7c34d9e`)

| Command | Result |
| --- | --- |
| `npm run build:app` | ok |
| `npm run check` | ok (both `tsc` projects) |
| `npm run lint:react` | ok, 0 warnings |
| `scripts/deploy-guard` | `ok (2 wrangler config(s))` |
| `npx vitest run --project workers` | **63 files, 1605 passed** |
| `npx vitest run --project smoke` | **55 passed** (247 s) |
| `npx vitest run --config vitest.browser.config.ts access-account-react account no-sideways-scroll-react app-react stay-signed-in` | **5 files, 72 passed** (55 s) |
| Mutation 1 (form token not checked), `--project workers my-keys app-access-account` | 2 failed, as expected; restored |
| Mutation 2 (key put in `sessionStorage`), browser `access-account-react` | main path failed, as expected; restored, then 19/19 passed |

I did not run `--project view`. The change touches nothing under `workers/view/test`, and the worker reports the one known worktree failure (`sdk.test.mjs`). Nothing reached Cloudflare.

## Findings

**Blocking:** none. Every acceptance criterion holds when the feature is used as a person would use it. Nothing that worked before is broken, and the publish-key boundary is closed on every path I tried.

## Suggestions (not blocking)

- **S-1. Stale README text** (`workers/api/README.md`):
  - line 156 still says a held session cannot "make a key (`/access?done=held`)"; it now answers `403 held`;
  - line 222 still lists `/access?done=held|full|name` among the redirects to a screen; no server step redirects there now, and the screen ignores `?done=`;
  - line 228 reads "the callbacks and stay server-rendered", with a dangling "and" left where the shown-once key page was removed;
  - line 220 lists the fixed error codes of `/_api/` without the new `held`.
- **S-2.** `workers/api/test/my-keys.test.ts:160` says the refusal words are covered by a browser test ("answers a name that is not allowed …"). No such browser test exists, before or after this change. Either fix the comment or drop the reference. The dialog's refusal words have no automated test; that is acceptable under AGENTS.md (wording).
- **S-3.** `my-keys.test.ts:294` loosened the suspended-account case to `[401, 403]`. A suspended account has no session, so pinning `401` would say exactly what happens.
- **S-4.** The `.top` and `pre` rules in `src/app-style.ts` are now unused, as `result.md` says. They could go in a later clean-up of the style sheet.
- **S-5.** Smoke no longer sends a make with no `Origin` at all. Production still checks a stranger's `Origin` and no session; the missing-`Origin` case is covered in workerd (`my-keys.test.ts`, `{ origin: null }`). No change needed; noted for completeness.

## Note from the executive

The branch was reviewed at `7c34d9e4f1c1cc3446ceb3e68289c97924a301d7` on base `b34931c`. Before shipping it was replayed onto `main` after #270 to #273 merged, with no conflict; the code commit is now `419451008e03304f25040a11fb68dec97b0b5718` and `reviewed_head` points to it. No code differs from what was reviewed. Checks were run again on the replayed branch (see the pull request). Suggestion S-1 (four stale lines in `workers/api/README.md`) is taken up in a follow-up.
