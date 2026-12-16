# T-0123 result: stay signed in from a link elsewhere, renew a session while it is used, and the planet on the pages that wait

## Reproduction
Chromium against the real Workers (`workers/view/browser-test/stay-signed-in.test.mjs`): sign in through the GitHub stand-in, then from a page on another site (127.0.0.1; the app is at localhost) click a link to `/pages?q=Plan`. With the hop switched off (the one line in `handleApp` temporarily disabled) the browser never reaches `/pages?q=Plan`: the first request arrives without the `Strict` cookie, the app answers `303 /`, and the person is on the signed-out home page. This is the cause the T-0120 reviewer named (probe r1, S1). With the hop on, the same click lands signed in on `/pages?q=Plan`. I did not need another explanation, but another browser or an app's built-in browser with its own cookies is not fixed by this.

## What was built
- **The hop** (`workers/api/src/app.ts`): `HOP_ADDRESSES` is the one list a later task adds to (`/`, `/pages`, `/access`, `/account`, `/keys`, a page's Comments view `/pages/<id>`, `/next/…`). `wantsHop` is checked first in `handleApp`, before any account or session is read: `GET`, no session cookie, `Sec-Fetch-Mode: navigate`, `Sec-Fetch-Dest: document`, `Sec-Fetch-Site` of `cross-site` or `same-site`, an address in the list. The answer is `hopPage(url, false)`: the planet, a refresh to the request's own path and query (unchanged: no `_hop` marker), the link; no cookie; the same headers as every app page. The `/authorize` and add-a-way hops keep `_hop=1` and their own logic (they hop on a missing `Sec-Fetch-Site` too) and now show the planet.
  - `cross-site` in: the chat, mail or other-site arrival the founder has. `same-site` in: a sibling host such as speck.page; browsers send the cookie there already, so it is a harmless extra step that does not rest on each browser's reading of "same site". `same-origin` out: that is the second request, begun by our own document, and what ends the hop (no loop). `none` out: a typed address or bookmark carries the cookie. No header (old browser, a program): today's answer.
  - Never given for `/_api/`, `/_frame/`, `/_app/`, files, `POST`, `HEAD`, a non-navigation or a frame (`Sec-Fetch-Dest: iframe`); the address is matched exactly (`/pages/not-an-id`, `/pagesx`, `//evil.example` are not hopped), and `/next//evil.example/x` hops to itself, a path of this origin.
- **Renewal**: core `renewSession` and `SESSION_RENEW_WITHIN_SECONDS` (29 days) in `packages/core/src/capabilities.ts`; store `extendSession` (interface in `packages/core/src/store.ts`, D1 in `workers/api/src/store.ts`): one `UPDATE sessions SET expires_at = ? WHERE fingerprint = ? AND expires_at > now AND expires_at < now + 29 days AND the account is not suspended AND has an identity`. No migration. It runs in `handleApp` after the answer is made, for every request of the app host that carries a session cookie, except `/_frame/`, `/_app/`, `/favicon.*`, `/app.css`; an answer that already sets the session cookie (sign-in, sign-out, way removed) is left alone. The hop has no cookie, so it never reaches it. On a renewal the answer adds the same cookie with `Max-Age=2592000` and the unchanged attributes (`Secure; HttpOnly; Path=/; SameSite=Strict`). A deleted, expired or suspended session matches nothing, so sign-out, way removal and suspension end sessions as before.
- **The planet** (`waitingPage` in `app.ts`, `workers/api/src/planet.ts`, the end of `app-style.ts`): the page after sign-in (`signedInPage`), the hop and the `/authorize` hop show only the logo's planet, inline SVG, centred, spinning (`planet-spin`, stepped `rotateY`) and wobbling (`planet-wobble`) by CSS animation; no heading, no visible button; the Continue link is in the page and shows itself after 3 s by an animation delay (`.later`); `prefers-reduced-motion` stills the planet; light and dark use the same colours on the page background. No script, no timer, no new file, and the policy header is byte-identical (tests compare it with the home page's and with the literal string). "Back to your agent" is untouched.
- **Docs**: `workers/api/README.md` (Sessions, a new Renewal bullet, a new bullet on the hop with the safety argument).
- **Smoke** (`scripts/smoke`, `workers/api/smoke-test/smoke.test.mjs`): `/pages?q=smoke` with `Sec-Fetch-Site: cross-site` gets the hop (200, headers, no cookie, refresh to the same address, the planet); with `same-origin` it gets today's `303 /`. One passing case and 5 failing cases (not hopped, hop sets a cookie, hop to another address, no planet, a follow-up that hops again).

## The `GET` addresses hopped, and why each is safe
Each is a `GET` that, with a session, answers the React shell or a redirect, and without one answers `303 /` or the home page. None writes anything; I read each route in `handleApp` and `handleReact`:
- `/`: signed in `303 /pages`, otherwise the home page (static, reads nothing of the visitor except the `signin` note word from a fixed table). No write.
- `/pages`, `/access`, `/account`, `/pages/<uuid>` (Comments view): the shell HTML only (a nonce and the built files); the data comes later from `/_api/` GETs, which are not hopped and still need the cookie. No write.
- `/keys`, `/next`, `/next/…`: a redirect to a fixed path with the query kept. No write.
Not hopped, although they answer by session: `/account/picture/<id>` (an image request, not a navigation a person follows from a link), `/_api/*`, `/_frame/*`. `GET /auth/*` and `/authorize` have their own handling.
Writes are all `POST`s that need the form token, the exact `Origin` and `Sec-Fetch-Site`; the hop never reaches them.

## The founder's "24 hours"
The session's idle life stays 30 days (from the last renewal), which is longer than the 24 hours asked; I did not shorten it. Someone who visits at least monthly is never signed out.

## Tests and evidence (in this worktree)
- `npm run check`: clean. `npm run lint:react`: clean.
- `npx vitest run --project workers`: 44 files, 1244 tests passed (15 new in `workers/api/test/stay-signed-in.test.ts`: the hop per address, per `Sec-Fetch-Site` value, with and without cookie, non-navigations, never `/_api/` or `/_frame/`, no loop, identical bytes with and without an account, own-address target, headers, planet CSS; renewal: fresh, extended once a day with the cookie re-set, expired, deleted, suspended, sign-out, `/_frame/` and files). One existing assertion changed on purpose: `allow.test.ts` "with no such cookie the sign-in page..." compared the old page byte for byte; it now checks the refresh target and the planet.
- `npx vitest run --project view`: 15 files, 432 passed. `--project smoke`: 196 passed (190 before + 6).
- `npm run test:browser`: 30 files, 326 passed, 3 skipped (not this task's), including the 3 new tests of `stay-signed-in.test.mjs`: signed in, links from another origin to `/pages?q=…`, a page's Comments view `?thread=…`, `/account?x=1` and `/` land signed in on that screen with the query kept; the planet page (no heading or button, link at opacity 0 then 1 after the delay, reduced motion `animation-name: none`, dark background, centred); signed out, the same links end on the home page.
- `bash scripts/deploy-guard.test.sh`: 560 passed, 0 failed. `scripts/work-check lint`: run last, see the commit.

## What was not verified
- Safari, Firefox and in-app browsers (chat apps' own web views): the hop relies on `Sec-Fetch-*` and on a refresh begun by our own page being same-origin, both standard and tested only in Chromium. A browser that sends no `Sec-Fetch-Site` gets today's answer (the founder stays signed out there on such a link).
- The planet's look on a real phone, and HTTPS on the real hosts (tests use localhost).
- In the browser test the page that waits is fetched with the three `Sec-Fetch-*` headers set by the test (Playwright's `route.fetch` cannot reproduce the browser's cookie rules) and its refresh tag removed to hold it; the real refresh and cookie are what the first browser test follows.
- Renewal and the deployed D1: tested in workerd's D1, not against production.

## Suggestions (not blocking)
- A brief hop page shows for a signed-out visitor arriving from a link to `/` (the home page): one extra navigation; the contract lists `/`.

## The founder's step
Signed in at app.speck.page, open the app from a link in a chat or a mail (for example a link to `https://app.speck.page/pages`): you should see the spinning planet for a moment and land on the Pages list, signed in. After signing in with Google or GitHub the same planet shows, then the list.

## Founder proof

2026-12-16, the founder, after the deploy: "The sign-in fix works, I landed signed in".

2026-12-16, the founder: "The spinning planet shows up after Google sign-in too".
