---
task: T-0073
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 5e96b8d6321d7f8488c8c2711d35fb2bc3654059
verdict: pass-with-notes
---

# T-0073 verification

Reviewed in `.worktrees/T-0073`, `git rev-parse HEAD` = `5e96b8d6321d7f8488c8c2711d35fb2bc3654059`, diff `git diff origin/main...HEAD` (5 files: contract, result, `workers/api/README.md`, `workers/api/src/app.ts`, `workers/api/test/allow.test.ts`). Contract read before result. `risk: boundary`, so the threat model was probed by reading every path out of `/authorize`.

## Threat model: can `/authorize` send the browser to another site?

Every response of `GET /authorize` and `POST /authorize` on the app host, traced in `workers/api/src/app.ts` (HEAD):

- Routing: `/authorize` is not in `isOauthPath` (`workers/api/src/oauth.ts:150`), so the library's own `fetch` never handles it; `index.ts:31` sends it to `handleApp`, which matches only the exact routes `GET /authorize` and `POST /authorize` with the flag on (`app.ts:674-675`); anything else is `notFound()`, any throw is our `500` page.
- `authorize` (`app.ts:529-583`) answers only with: `hopPage` (refresh to `next.pathname + next.search`; the pathname is exactly `/authorize`, the query is reserialized by `URLSearchParams.set`, which percent-encodes `;`, `:` and `/`, then `esc`; same origin only); `authorizeFailure`; `authorizeError` (too-large query); the sign-in page (a link to our fixed `/auth/github`, followed only on a click); the Allow page (a same-origin form and a `/keys` link). No `redirect(...)` call remains between lines 480 and 650.
- `authorizeFailure` (`app.ts:507-511`): `AuthorizationError` is now always `authorizeError(cut(error.description, 200))`; `CimdFetchError` is a fixed sentence; anything else is rethrown to the `500` page. The `302` to `error.redirectTo` is gone.
- The library (`@cloudflare/workers-oauth-provider` 1.4.2, `dist/oauth-provider.js`): `parseAuthRequest` (line 5733) returns an `AuthRequest` object or throws `AuthorizationError`/`CimdFetchError`; the only redirect it produces is the `redirectTo` string carried on the thrown error (line 46), which we no longer use. `describeConsent` (6097, 2335) returns a plain description object; `beginConsent` (6107, 2350) returns `{handle, headers}` with only `Set-Cookie`, `Cache-Control`, CSP and `X-Frame-Options`, and we copy only the cookies and `X-Frame-Options`. None of the three returns a `Response` or a `Location`. The CIMD fetch does not follow redirects (line 1686), and it is server-side anyway.
- `decide` (`POST`, `app.ts:603-651`): reaches `backToClient` only for `decision=deny` after `denyConsent` or for `approve` after `approveConsent`, `mayAllowAgent` and `completeAuthorization`, each after the session cookie, exact `Origin`, form type and size (`formOf`), the session's `csrf`, and the library's handle bound to this browser's `__Host-grant-consent-…` cookie that only `beginConsent` on the Allow page sets. Every failure is our page (`refusedPage`, `authorizeError` with `409`/`403`/`503`, or `AuthorizationError` → fixed text). So the only way off-site is a signed-in person pressing Allow or Deny on the page for that request.

Result: the threat model holds. No blocking issue.

## Acceptance criteria

1. **Met.** `workers/api/test/allow.test.ts:315-327` sends `response_type=token` with a known client and its exact redirect address, signed out and signed in: `400`, `location` null, `getSetCookie()` empty, "This cannot be allowed", no `http-equiv="refresh"`. Ran: `npx vitest run --project workers workers/api/test/allow.test.ts` → `Tests 21 passed`. Error page text is `esc(cut(description, 200))` (`app.ts:500, 508`).
2. **Met.** `workers/view/browser-test/allow.test.mjs` is unchanged by the diff and passes: Allow on loopback (signed out via GitHub stand-in, and signed in from another site, lines 143, 179), Deny on loopback (`error=access_denied`, `state`, no `code`, no grant, line 197), Allow on `https` (lands on `HTTPS_BACK` with `code` and `state`, line 212).
3. **Met.**
   - `npx tsc --noEmit -p .` → exit 0
   - `scripts/deploy-guard` → `deploy-guard: ok (2 wrangler config(s))`
   - `npx vitest run --project workers` → `Test Files 23 passed (23)`, `Tests 729 passed (729)`
   - `npm run test:browser` → `Test Files 12 passed (12)`, `Tests 91 passed (91)`

## Other checks

- Stored client name: `details.clientName.trim().slice(0, AGENT_NAME_MAX)` (`app.ts:639`), `AGENT_NAME_MAX = 100` (`packages/core/src/capabilities.ts:1244`): at most 100 UTF-16 units, no `...` appended. The display (`whoAsks`, `app.ts:515`) still uses `cut` with `...`, which is fine for display.
- README: step 2 of the Allow page section now matches the code. The KV-delete statement matches the library: a redirect (line 1686-1688) or a `410` (line 1694) calls `deleteLastGoodDocument`, a `store.delete` before sign-in; "Off means off" now points to it instead of contradicting it.
- Weakened assertions: `git diff origin/main...HEAD -- '*.test.*'` touches only the one `it` in `allow.test.ts`; it replaced the `302` assertion (the behaviour removed) with stronger ones and added the signed-in case. No other test changed.
- No request to production was made.

## Suggestions (not blocking)

1. The error page shows the library's description, which for three errors interpolates request text (`response_type`, `code_challenge_method`; `oauth-provider.js:187, 188, 193`). It is escaped and cut to 200, so no markup or link, but a stranger's link can put up to ~150 characters of their own plain text on a `app.speck.page` page titled "This cannot be allowed". Mapping `error.code` to fixed sentences of ours would remove that. Pre-existing, inside the contract's stated model.
2. The browser test covers Deny only on a loopback address; Deny to an `https` address uses the same `backToClient` path, so a test would be cheap but adds little.
3. `.slice(0, 100)` can cut a surrogate pair in half, leaving a lone surrogate in the stored name. Harmless (it renders as a replacement character).
4. As the result says, a malformed request no longer reaches the client as an OAuth error at its redirect address. Real clients send well-formed requests; confirm on the founder's try.

## Not verified

- Behaviour in production or with a real Claude connector (no production requests, per the brief).
- Browsers other than the Chromium of the browser tests.
