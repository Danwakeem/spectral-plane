---
task: T-0181
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 7df3be8aa2a543c9d25c97623f89849f682ef1a2
verdict: pass-with-notes
---

# T-0181 verification

One round, risk `boundary`. I read `AGENTS.md`, the contract (with its threat model) and then `result.md`, read the whole product diff (`git diff origin/main...HEAD`), ran the required checks, and drove the real Workers (`startStack` from the browser tests, a GitHub sign-in stand-in, Playwright with the pre-installed Chromium) from a scratch script under `$TMPDIR/spectral-plane/T-0181/`. The only file I changed is this one. No blocking finding.

## Which code ran

`node_modules/@spectral/{api,core,view}` in the worktree are symlinks that `readlink -f` resolves into `.worktrees/T-0181/…`; `git ls-files node_modules` is empty (ignored, nothing committed). The main checkout has no `takeName` in `packages/core/src/store.ts`, so the T-0181 store test that passes here ran this worktree's code. I removed `node_modules/.vite`, `.vite-temp` and `.vitest-cache` before the first run.

## Checks (this order, at the reviewed head)

1. `npm run lint:react`: clean.
2. `npm run build:app`: built. `npm run check` (both tsconfigs): clean.
3. `npx vitest run --project workers`: 58 files, 1518 passed.
4. `npx vitest run --config vitest.browser.config.ts` (whole suite): 35 files, 349 passed, 3 skipped (pre-existing skips). No sign-in timeout.
5. `npx vitest run --project smoke`: 1 file, 55 passed.
6. `scripts/work-check lint`: ok.

## Threat model, point by point (evidence from a real local run unless said otherwise)

**The route `POST /_api/pages/access/invite`** (`workers/api/src/app-react.ts`). It is in `KNOWN`, so `apiRoute` runs the shared guards before the case: any `Authorization` is refused first, then `jsonBody` (exact `Origin`, `Sec-Fetch-Site` absent or `same-origin`, `application/json`, unambiguous JSON), then the session; the form token and ownership are checked by `makePageInvite`, which is unchanged. Live results with fetch against the local app:
- Owner, right token: `200`, `Cache-Control: no-store`, JSON, no `Set-Cookie`, no CORS header, the secret in no header; the body is exactly `{link, role, expiresAt}` and `link` is `<app origin>/invite/<64 hex>`.
- Refused, nothing made (invite count unchanged): no cookie `401`; wrong, missing or another person's token `403`; no `Origin`, a foreign one, the viewer's origin, `Origin: null` `403`; `Sec-Fetch-Site` `cross-site`, `same-site`, `none` `403`; cookie plus `Authorization`, and a key alone `403`; a form or `text/plain` body (the CORS-simple shapes) `403`; a duplicate-key body `403`; a bad role `400` with the capability's sentence. Every refusal was `no-store` with no cookie and no secret. `GET` on the path is `404`.
- Non-owners: an invited viewer, an invited editor, a stranger, a stranger on a public page and an unknown page id all got the byte-identical `404 {"error":{"code":"not_found","message":"no such artifact"}}`. `errorAnswer(…, true)` only adds the capability's fixed message, which for `not_found` is the same for all of them, so the route adds no way to learn that a page exists.
- Owner on a public page: `409` with "This page is public: …"; 21st live invite: `429` "this page has 20 live invites already…" (the capability's words).

**The secret's lifetime in the browser.** After each of: Done (dialog still open), Escape, the dialog's Close button, browser Back while the link was shown, browser Forward (Sharing reopens, no link), navigating to `/pages` by address and Back, an in-app Back, an error after a link was shown (page made public, then Make a link again: the problem is shown and the earlier link is gone because `make()` clears `made` first), closing after that error, and an offline request ("No link was made. Please try again."), I checked for every secret made in the run: `document.documentElement.outerHTML` (all attributes), every `input`/`textarea` `.value`, `location.href`, `history.state`, `localStorage`, `sessionStorage`, `document.cookie` and the context's cookies, the selection, `document.title`, the Performance entries' URLs, the console and page errors of every tab, and every message the page's frame received. All clean. A heap snapshot (CDP, after a forced GC) taken after the dialog closed held 0 of 29 secrets: no reachable copy in React state, router data (loader/action/fetcher) or the fetch layer. The component does not use a fetcher for the make (`makeInvite` in `lib/api.ts` is a plain call that returns to the click handler), and the revalidated loader data is the access list, which holds ids only.

**The frame.** The frame received only `{"speckPlace":{…threads:[]}}`; `window.parent.document` from inside it throws `SecurityError` (the iframe is `sandbox="allow-scripts"`, an opaque origin). The dialog is in the app document and nothing in `sharing.tsx` posts to the frame.

**Nothing else returns a secret; no log has it.** Only `makePageInvite` yields a secret; `/_api/pages/<id>/access` was checked to hold none of the run's secrets (and a workers test asserts it holds the invite id). Product code in the diff has no `console.*`. Production has `invocation_logs: false` (`workers/api/wrangler.jsonc`). The only places a secret appeared in the local Workers' output were wrangler dev's own access lines `GET /invite/<secret> 200` and `POST /invite/<secret> 303`, i.e. the invited person opening and accepting the address; that is local dev output, pre-existing and unchanged by this task (the new route's `POST /_api/pages/access/invite` line carries no secret).

**Publish keys untouched.** `app.ts` loses only the invite form post and its page (−40 lines); `makeKey`, `shownKey` and `POST /keys` are unchanged, and `routes/access.tsx` still posts the plain form to `/keys`. No `/_api/` route returns a key; the route refuses any `Authorization`.

**Old route and accept pages.** `POST /pages/<id>/invite` with a valid session, token and Origin is `404` and makes nothing; nothing in `workers/api/app/src` references it. Links made by the dialog's route were opened at `GET /invite/<secret>` and accepted with the server form as two other signed-in people (one view, one edit): both grants written with the right roles. The browser suite's invite test does the full hop/resume/accept path.

**The name save (`store.acceptInvite` with `takeName`).** The fourth statement in the D1 batch is `UPDATE accounts SET display_name = ?4 … WHERE id = ?2 AND display_name IS NULL AND EXISTS (invites WHERE fingerprint = ?1 AND used_by = ?2 AND used_at = ?3)`. A D1 batch runs in one transaction, sequentially, so the EXISTS sees the first statement's spend. `fingerprint` is `UNIQUE` (migration 0025), so the EXISTS matches only this invite, spent by this account, at this `at`. A failed accept (another account, already spent, public page, grant limit) leaves `used_by`/`used_at` not equal to this account and instant, so nothing is written. The only case where the EXISTS is true without this batch spending is the same account accepting the same invite twice within the same millisecond; then the first batch already wrote the name (or a name was set), and `display_name IS NULL` stops a second write, so it is harmless. A name set between the capability's session read and the batch is never overwritten (workers test "Chosen Late"; read and agree). Live: a nameless guest whose sign-in name passes the rules got it saved on accept; the browser suite's invite test still shows the T-0179 offer sentence; the workers project (with the T-0179 name-step tests) passes.

**`scripts/smoke`.** The three removed checks posted a form to `/pages/<id>/invite` and expected the refusal page; that route is now an unknown route, so they would fail against the new deploy and are obsolete. The new route joins the existing access-routes loop: `{}` with the app Origin and no session gives `401` (guards run before the session, `{}` parses), a foreign Origin `403`, a dummy key `403`, each with `json_headers_are`. These depend only on the deployed code, as the two sibling routes already in that loop do in production; I see no way for them to fail in production except a real fault. The smoke test's mutations were updated to match (55 pass).

**Dialog UX.** The link is shown without leaving the page view (the URL stayed `/pages/<id>?sharing=1`); Copy put exactly the link on the clipboard; Live invites showed the new invite after the revalidation (without a reload); reopening Sharing shows no link. With `navigator.clipboard.writeText` made to reject, the dialog says "Your browser did not let this page copy. Select the link above and copy it by hand." and focusing the field selects exactly the whole link. At 390 px wide with the link shown: document scrollWidth 390 = viewport, the dialog's scrollWidth equals its clientWidth, right edge at 374 px: no sideways scroll.

**FDN-027.** No `useEffect`/`useLayoutEffect`/timers in the diff (lint passes). The render-time reset (`if (access === null && (made||problem||copy)) set…(null)`) is React's documented "adjust state when a prop changes" pattern: guarded by a condition the updates make false, so it settles in one extra render with no loop. A request still in flight when the dialog closes resolves into `setMade`, and the next render of a closed dialog clears it again (the Radix content is not mounted while closed, so it is never drawn). The heap result above shows no secret kept after close.

## Criteria

1. Pass (link in place, Copy exact, Live list, not shown again). 2. Pass. 3. Pass (each refusal live and in `page-invites.test.ts`; the tests live in that file rather than an `app-*.test.ts`, which is fine). 4. Pass (browser test asserts it; I checked more stores and paths). 5. Pass. 6. Pass (store test). 7. Pass (the existing invite browser test updated, nothing deleted or skipped). 8. Pass (results above). 9. Present (`dialog-desktop.png`, `dialog-phone.png`).

## Suggestions (none blocking)

- S1. A make still in flight when the person closes and reopens Sharing quickly will show its link in the reopened dialog. It is the same person's own link in their own dialog, so no leak; resetting `made` by a request counter would make it exact if ever wanted.
- S2. The smoke could also check that `POST /pages/<id>/invite` answers the unknown route, so a revert of the removal is caught in production. Not needed now.
- S3. `docs/research/R-0020`/`R-0024` still describe the old form post (left as history, as the worker said); the AGENTS.md `app.ts` row needs the wording proposed in `result.md` (governance file, for the executive).
- S4. Wrangler dev prints `/invite/<secret>` addresses in its local access log (pre-existing, local only; production has invocation logs off). Worth remembering if production request logging is ever turned on.

## Note by the executive, 2026-12-19: the reviewed commit was replayed
The reviewer reviewed `5411c0545082e162a6cddeee437c79525bee609d`. That commit sat on top of T-0180's commits from before #234 was squashed, so CI's review gate counted T-0180 as part of this pull request and failed. The executive replayed this task's commits onto main. `reviewed_head` above now names the replayed commit `7df3be8aa2a543c9d25c97623f89849f682ef1a2`, whose tree is identical to the reviewed one (`git diff 5411c05 7df3be8` is empty). Nothing the reviewer saw changed.
