# T-0119 result: the commenting view in the app, read-only, and the frame address (R-0019 B2)

## What was built
- **Core** (`packages/core/src/capabilities.ts`): `previewMyPage` and `listMyComments`, each `personOf(...)` then the existing `previewArtifact` / `listComments` with that principal (the latter with `include: "all"`, `profiles` on). No new rule. `PersonContext` gains an optional `authorKeySecret` (set by `personContext(env)` from `EMAIL_MATCH_KEY`, as the comment adapter does). Exported from `packages/core/src/index.ts`.
- **`framePolicy(viewOrigin)` and `frameHeaders(viewOrigin)`** in `packages/core/src/preview-policy.ts`, beside `previewPolicy`. **Which constant:** both start from the viewer's `CSP` (the constant `previewPolicy` starts from), **not** `PAGE_CSP` (the live page's policy with the two favicon addresses, T-0117). `framePolicy` differs from `CSP` (with the viewer's origin filled in) by exactly three directives: `connect-src 'none'`, `base-uri https://speck.page/`, `frame-ancestors 'self'`. `frameHeaders` is that policy plus `Content-Type` and the viewer's `SECURITY_HEADERS` less `Cross-Origin-Opener-Policy` (so `Cache-Control: no-store, no-transform`).
- **Routes** (`workers/api/src/app-react.ts`): `GET /_frame/pages/<id>?v=<n>`, `GET /_api/pages/<id>/preview`, `GET /_api/pages/<id>/comments`, and the shell at `/pages/<uuid>`. The frame address is served only on the app host (the handler is only reached there; other hosts give their own unknown route), needs a `GET`, no `Authorization`, `Sec-Fetch-Dest` exactly `iframe` and `Sec-Fetch-Site` exactly `same-origin` (each absent is refused; the `jsonBody` line that tolerates an absent `Sec-Fetch-Site` is not copied), the session cookie, exactly `?v=<current version>` and nothing else in the query, and `previewMyPage`. Every refusal is `null`, so the caller's ordinary unknown-route answer, byte for byte. The body is the library's own `compose` (our part at byte 0), then the stored bytes unchanged; the look is not inlined.
- **Shell policy:** `shellPolicy(nonce, appOrigin)` now has `frame-src <APP_ORIGIN>/_frame/` after `connect-src 'self'`, on every shell answer. Nothing else changed.
- **The view:** `workers/api/app/src/routes/page-comments.tsx` (loader, restore action, frame, list, switches), `app/src/lib/comment-view.ts` (the store, read with `useSyncExternalStore`; imports `workers/api/src/page-comments-lib.js`, whose `.d.ts` is tightened for `finderOf`, `placeThreads`, `bubbleItems`, `acceptPress`, `pathOf`, `compose`), API reads in `lib/api.ts`, the route in `main.tsx`. Bubbles on by default, Show resolved, Show bubbles, Show on page, Reload (revalidates, then changes the iframe's `key` from the parent: S6), Open page, back link, the caption outside the frame. Everything from a page or a note is rendered as React text; no parsed node is ever adopted (S8). No effect hook, no timer; `npm run lint:react` is clean. The frame's script comes from the Worker; the app never calls `toString` on the library.
- **Getting there:** "Comments" item on the card menu (published and archived), and the "n open" badge is a link above the stretched card link.
- **Archived or removed page:** the list read-only with "This page is archived. Restore it to see it and to comment." and Restore for your own archive; no frame, no Reload; a page removed by Spectral Plane has the words and no Restore.
- **Labels:** your comments ("person" authors) read "You", with an "in <app>" badge when `author.in` is set (typed in a chat view); a comment written on the app's own origin has no badge. Agents keep their names.
- **Smoke:** one step in `scripts/smoke`, four failing cases and one passing line in `smoke.test.mjs`.
- **Docs:** `workers/api/README.md` (new section; the shell's policy line), `workers/api/DESIGN.md` (the caption rule).

## Decisions of mine, and what could not be met exactly
- **The smoke cannot check the shell's exact policy.** The shell is served only to a session and the smoke has none (a visitor gets `303 /`), so the exact `frame-src` value is held by `workers/api/test/app-react.test.ts` and `app-access-account.test.ts` and the Chromium suite instead. The smoke checks the two things a visitor can see (frame address, comments read).
- **Smoke line wording.** `smoke.test.mjs`'s `comments()` helper keeps every smoke line that contains "comment", so my step's line avoids that word.
- **No `people` in the preview answer.** `previewMyPage` does not ask for the authors' pictures; "You" uses the session's own picture from `/_api/session`, agents have none.
- **The view loads the page list** (`GET /_api/pages`, all pages) to learn the state, title and restore number of this page; the preview and comments reads are made in parallel with it. An id that is not the person's is a 404, shown as "There is nothing at this address."
- **At narrow widths the list sits below the frame** (B3 does the tabs and Sheet).
- **WebSocket probe:** the hostile page tries one; it is blocked by `connect-src 'none'` and nothing reached the other site. WebRTC is not tested (accepted, below).

## Existing tests changed
- `workers/api/test/app-react.test.ts`: the written-out `shellPolicy` gains `frame-src ${APP}/_frame/; `, and the "nothing loose" assertion (`not.toMatch(/unsafe-|\*|https?:/)`) first removes that one directive, since it now holds the app's own origin.
- `workers/api/test/app-access-account.test.ts`: the `SHELL` regex gains the same `frame-src` directive.
- `workers/view/browser-test/app-react.test.mjs` (lines 174 and 190): the card's title link is found by its name (`getByRole("link", { name: /Back garden plan/ })`), because the card now holds a second link, the "n open" badge. The assertions are unchanged.
- No viewer test, chat-view suite or `workers/view/src` file changed.

## Evidence
- `workers/api/test/app-comment-view.test.ts` (workerd, 11 tests): `framePolicy` against the imported constant (exactly the three changes); the frame address's exact header set, body (our part at byte 0, stored bytes to the last byte, no look inlined, no key or secret); stale and malformed `v`; every wrong `Sec-Fetch-Dest` and `Sec-Fetch-Site`, each **and absent**; no session, a gone session, `Authorization` alone and beside a session, another account's, archived, founder-removed, unknown and malformed ids, a `POST`, another host, a suspended account: each answer identical (status, headers, body) to the unknown-route answer. The two `/_api/` reads: owner's answer, no session 401, `Authorization` 403, another account and an unknown id the same 404, archived (preview unknown, list works), removed, suspended (401), and no key or secret in any answer. The shell at `/pages/<id>` and `frame-src` on every shell.
- `workers/view/browser-test/app-comments-react.test.mjs` (Chromium against the real Workers, 10 tests): from the badge and from the menu; bubbles by default; bubble to thread and "Show on page" to bubble; Show resolved; Show bubbles; Reload; a browser reload; a revised page (Reload to v2, a comment found again, "Not on this version"); "You" and "in Claude" and agent labels; light, dark and a phone (390 px, no sideways scroll, 40 px controls, list under the frame); an archived page (words, list, Restore, no frame, preview and frame answer 404, Restore brings the frame back); a page that is not yours. A hostile page in the view: origin `null`; its own `<base>` refused; no cookie, no `localStorage`/`sessionStorage`, no `parent.document`, no `top.location`; no window opened; no fetch to `/_api/`, the other site or the viewer's state; no beacon, no form submission, no WebSocket; the top page not moved; forged bridge messages change nothing and write nothing; leaving the frame by script, by `<meta refresh>` and by a clicked link (including `target="_top"`) stays put and nothing reaches the other site; moving to another frame address gets a cross-site, cookieless 404; the frame address opened as a page of its own, or framed by another site, is 404 and the page is not in it; and the shell reports no policy violation of its own (the only ones during a script navigation are `frame-src`).

## Checks run (in this worktree)
- `npm run check`: clean. `npm run lint:react`: clean.
- `npx vitest run --project workers`: 42 files, 1221 tests passed (11 of them new, in `app-comment-view.test.ts`).
- `npx vitest run --project view`: 15 files, 432 passed (unchanged suites).
- `npx vitest run --project smoke` (alone): 1 file, 189 passed (a first run failed one existing test because the new smoke line contained the word "comment", which that test's filter collects; the line was reworded and the run passed).
- `npm run test:browser`: 28 files, 314 passed, 3 skipped (the skips are not this task's; 11 of the passed are the new `app-comments-react.test.mjs`).
- `bash scripts/deploy-guard.test.sh`: 560 passed, 0 failed. `scripts/work-check lint`: 115 tasks ok.

## Not verified
- **Firefox and Safari** are untried (R-0019 review S10): the header sandbox, the parent's `frame-src` on a frame's own navigation, focus, `execCommand("copy")` and `Sec-Fetch-*` there.
- **HTTPS on the real hosts:** the tests use `localhost` (a secure context); that `app.speck.page` sends the cookie and `Sec-Fetch-Site: same-origin` on the frame's request is inferred until the founder opens it.
- **A frame that shares the app's process** (a busy loop freezes the tab) is accepted, not tried.
- The look's stylesheet loading in the frame through `<base>` is shown only in Chromium (the test asserts a stylesheet is loaded).

## Accepted and stated in the README, not fixed here
The page can take keyboard focus (B3 handles it while composing); overwrite the clipboard on a click inside it; reach the network through WebRTC in Chromium (as on `speck.page` today; its own task); imitate the app inside its labelled box; freeze the tab with a busy loop.

## The three boundaries
No publish key appears in any new answer (asserted in the workerd tests). Take-down is unchanged: an archived or removed page gets no frame and no preview, only its list. What `speck.page` serves is unchanged: `workers/view/src` is untouched and the viewer's suites pass unchanged.

## Screenshots (the Chromium suite writes them when `T0119_SHOTS` is set)
- `view-wide-light.png`, `view-wide-dark.png`, `view-narrow.png` in this folder.

## Founder's steps
1. On a computer, sign in at the app, open a page that has comments from its card's menu ("Comments") and from its "n open" badge. See the page with numbered bubbles beside the list; press a bubble and see its thread; press "Show on page" and see the part light up; try Show resolved, Show bubbles and Reload. Do it in light and dark. Archive a page and open its comments: the list and Restore, no page.
2. In Safari on the phone, open the same view (the list sits below the page; the two tabs and the Sheet come in B3). Note anything that does not load: Safari is untried.
3. Then open the hostile probe page the executive will publish to your account, in the view, and see that the app still works: the list shows, the buttons work, the top bar works, and nothing in the browser's console shows a request leaving the frame.

## Merge with folders (T-0118)

Rebuilt on main after folders (a9be59c). The card keeps the tick box, grip and "Move to…", and gains the Comments item and the badge link. The view's back link returns to the page's folder (`/pages?folder=…`). One new Chromium test covers opening from a card inside a folder and the way back.

## Founder proof

2026-12-16, the founder on production, in Safari on the phone, with the probe page (a page that tries to reach the app from inside the Comments view frame) open in the app's Comments view: "Got it all say blocked".
