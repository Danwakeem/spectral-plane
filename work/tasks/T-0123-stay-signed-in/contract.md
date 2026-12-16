---
id: T-0123
title: Stay signed in when arriving at the app from a link elsewhere, and renew a session while it is used
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017]
risk: boundary
---

## Objective
The founder, 2026-12-16: "when I visited app.speck.page I am logged out very frequently. Could we have browsers sessions last 24 hours and automatically refresh for another 24 hours if you revisit. You know just however most sites set that up."

What the executive found in production: sessions do not expire early. A session lasts 30 days (`SESSION_SECONDS`), and the founder's account has 12 live sessions, 7 of them made in the last day, none ended. So each "logged out" visit was a browser that still held a valid session but did not send it. The working explanation, shown once by the reviewer of T-0120 (probe r1 in `work/tasks/T-0120-sharing-design/verification.md`, S1): the session cookie is `SameSite=Strict`, so a visit that starts from a link on another site or in another app (a chat, a mail, a page on `speck.page`, GitHub) arrives without the cookie, the app answers `303 /`, and the person sees the signed-out home page and signs in again. Other causes are possible (another browser or an app's built-in browser has its own cookies; nothing here fixes that).

Make a person who is signed in stay signed in when they arrive from a link elsewhere, without weakening what `SameSite=Strict` protects, and renew a session while it is used so that someone who visits regularly is never signed out.

Read first: `AGENTS.md`; `workers/api/README.md` on sessions, the `/_api/` rules and the `/authorize` hop page; `workers/api/src/app.ts`, `oauth.ts`, `app-react.ts`; `readSession` and `SESSION_SECONDS` in `packages/core/src/capabilities.ts`; `findSession` in `workers/api/src/store.ts`; T-0120's verification S1 (probes r1 and r2).

## Scope
- **First reproduce** in Chromium against the real Worker (the browser-test stack): signed in, a click on a link to the app from a page on another origin lands signed out. If it does not reproduce, stop and report what you saw.
- **The hop.** For a top-level `GET` navigation to one of the app's own screens (`/`, `/pages`, `/pages/<id>`, `/access`, `/account`, and any other address that today answers differently with and without a session, such as the redirect targets after sign-in) that arrives **without** a session cookie and **not** from the app itself (decide which `Sec-Fetch-Site` values count, among `cross-site`, `same-site` and `none`, and say why each is in or out), answer a tiny server-rendered page with no script that sends the browser to the same address again, as `/authorize` already does. The second request is same-origin, so the browser sends the cookie; if there is still no session it is answered exactly as today. It must not loop, must keep the path and query unchanged, must never be given for `/_api/`, `/_frame/`, `/_app/assets/`, a `POST`, or a request that is not a navigation, and must send no cookie of its own. A browser that sends no `Sec-Fetch` headers gets today's answer.
- **The cookie stays `Strict`.** No route starts to accept a session on a cross-site request: the hop only causes a second, same-origin navigation. Say in the README why this is safe (a cross-site `GET` to a screen has no side effect; every write still needs the token, the exact `Origin` and `Sec-Fetch-Site`), and check that no `GET` in the app changes anything when reached this way (list them in `result.md`).
- **What the hop reveals.** It must be the same answer whether or not the visitor has an account or a session, so a cross-site observer learns nothing; cache headers `no-store`.
- **Renewal.** A session's life stays 30 days from its last renewal rather than from sign-in: when a session is used and its end is less than 29 days away (so at most one write a day per session), the store extends `expires_at` to now + 30 days in one conditional statement, and the response re-sets the same cookie with the full `Max-Age`. Decided in the core (AP-009), written by the store; no migration if `expires_at` suffices. A suspended account's or a deleted session is never renewed; sign-out, way removal and suspension end sessions exactly as today. Say where the renewal runs (which requests), and keep `/_frame/` and the hop out of it.
- **The founder's "24 hours":** the session life stays 30 days idle, which is longer than asked; say so in `result.md` and do not shorten it.
- **Invite and shared links (R-0020) will rely on this hop:** write it so a later task can add addresses to the list in one place.
- **The in-between pages show the planet, not a button** (founder, 2026-12-16: "I also see a brief flash of a page that says sign in with a continue button after I return from the Google login. Could we fix that so we either go direct to the pages list or if we must have the Page in between have a loading spinner that is our 8bit planet that is warbling and spinning?"). The page after sign-in (`signedInPage`) cannot become a redirect while the cookie is `Strict` (its own comment says why), so it stays, and so does the hop. Both, and the hop this task adds, show only the 8-bit planet from the app's logo, centred, spinning and wobbling by a CSS animation, with no heading and no visible button at first, in light and dark. No script, no timer, no new outside resource, and no content security policy loosened: if the planet or its animation cannot be shown under the policy these pages have today, stop and report. The Continue link stays in the page for a browser that ignores the refresh, and for screen readers, and becomes visible only after about three seconds (a CSS animation delay). With `prefers-reduced-motion` the planet is still. The "Back to your agent" page is out of scope.
- **Tests:** workerd tests for the hop's conditions (each header value, with and without cookie, each address class, no loop, byte-identical answer for a visitor with and without an account) and for renewal (extends once a day, not for suspended or deleted, cookie re-set). A Chromium test: sign in, follow a link from another origin to `/pages`, to a page's Comments view and to `/account`, and land signed in on that screen with the query kept; signed out, the same links land on the home page as today. Smoke (no session there): a cross-site navigation to `/pages` gets the hop, and its same-origin follow-up gets today's `303 /`; one passing and one failing case each.
- **Docs:** `workers/api/README.md`.
- **Out of scope:** changing `SameSite`, the session's storage or length, sign-in providers, `workers/view`, governance files, `infra/`.

## Threat model
The session cookie is `Strict` so that no request another site causes carries it. The hop turns a cross-site arrival into a same-origin navigation of the top window to the same address, which then carries the cookie. This must not: let another site cause any change (only `GET` screens with no side effect are hopped); reach `/_api/`, `/_frame/` or any write; let another site frame the result (the screens keep `frame-ancestors 'none'`) or read it; be an open redirect (the target is always the request's own path and query on the app's own origin, never taken from a parameter); loop; or differ for visitors with and without a session. Renewal must not revive an ended session or extend one for a suspended account, and must not let a stolen cookie outlive sign-out, way removal or suspension.

## Acceptance criteria
1. Signed in, arriving from another origin at `/pages`, a page's Comments view and `/account` lands signed in on that screen with path and query kept; tested in Chromium against the real Worker. Signed out, the same arrivals end on today's answers.
2. The hop is given only under the conditions in Scope, is byte-identical for every visitor, cannot loop, never targets anything but the request's own address, and no `/_api/`, `/_frame/`, asset or `POST` request ever gets it; tested.
3. The cookie's attributes are unchanged and every existing `/_api/` rule and test passes unchanged.
4. A session used after a day is extended to 30 days from then and its cookie re-set; an unused one ends 30 days after its last renewal; suspended, signed-out and removed sessions are never renewed; tested.
5. `npm run check`, `npm run lint:react`, `npx vitest run --project workers`, `--project view`, `--project smoke`, `npm run test:browser`, `bash scripts/deploy-guard.test.sh` and `scripts/work-check lint` pass.
6. After sign-in and on a hop, the page shows the spinning planet and no heading or button for the first seconds, the link appears later, reduced motion stills it, and the pages' security headers are byte-identical to today's; tested in Chromium (a held refresh is fine) and in workerd.
7. `result.md`: the reproduction, what was built, the list of `GET` addresses and why each is safe to hop, what was not verified (Safari, Firefox, in-app browsers), and the founder's step: signed in, open the app from a link in a chat or a mail and land signed in.

## Budget / stopping condition
About 200 tool steps. Stop and report if the arrival does not reproduce, if any `GET` screen has a side effect, or if staying signed in would need the cookie to be anything but `Strict`.
Review rounds: 2
