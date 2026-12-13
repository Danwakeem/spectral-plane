# T-0072 result: the Allow page (R-0011 task 4)

## Files changed
- `workers/api/src/app.ts`: `GET /authorize` (the hop, `parseAuthRequest`, the sign-in page with the `__Host-authorize` cookie, the Allow page), `POST /authorize` (form checks, deny, allow), the resume in `finishSignIn`. The "Not available yet" page is gone. All of it behind `isOauthEnabled`.
- `workers/api/src/oauth.ts`: `cookiePrefix: "__Host-grant-"` for the library's consent cookies (apart from `__Host-oauth-state`).
- `packages/core/src/capabilities.ts`, `packages/core/src/index.ts`: `readFormSession` (session cookie plus the form token, both required), so the adapter cannot forget the token (AP-009).
- `scripts/smoke`: §8 step 5 (`GET /authorize` with an unknown client), only when the metadata shows the feature on.
- `workers/api/smoke-test/smoke.test.mjs`: the passing line, and two failing cases (an authorize that redirects, an authorize that sets a cookie).
- `workers/api/test/allow.test.ts` (new, workerd, 21 tests), `workers/view/browser-test/allow.test.mjs` (new, Chromium, 5 tests).
- `workers/view/test/fixtures/oauth-api-entry.mjs` (test-only entry): also answers the library's fetch of `https://client.example/agent.json` with a real client metadata document.
- `workers/api/test/oauth.test.ts`: ONE existing test replaced (see Limitations): it asserted the placeholder page this task removes.
- `workers/api/README.md`: "The Allow page", the smoke step, the residual risk of correction 4.
- `work/tasks/T-0072-allow-page/contract.md`: `status:` only.

## How each criterion is met
1. **Browser test** (`allow.test.mjs`, Chromium against both Workers): a loopback client (PKCE) sends the browser from its own page on another site, so the Strict session cookie really is not sent and the hop runs.
   - Signed out: hop, sign-in page naming the client, GitHub stand-in, the "Signed in" page refreshes back to `/authorize` with the query kept, the Allow page, Allow, the browser lands on the loopback address with the code and state, the client exchanges the code at `/oauth/token` and publishes a page at `/mcp`. `/keys` shows the agent (one row); "Your pages" shows the page.
   - Signed in: the same hop carries the session to the Allow page; a second Allow by the same client leaves one row and the new token works.
   - Deny: the client gets `error=access_denied` and its state, no code; the number of rows on `/keys` is unchanged.
   - An `https` redirect address (served to Chromium by a route; `client.example` is not on the network) lands on it with the code.
   - An unknown client: our error page, the browser stays on our origin.
2. **Workerd tests** (`allow.test.ts`): a POST without the form token, with a wrong one, with another `Origin`, with no `Origin`, as another content type, with an unknown decision or no handle makes no grant (and the page is not spent by any of it); without the session, or without the library's browser-bound cookie, or replaying a used handle, makes none; the request granted is the stored one even if the form names another client and redirect address; a suspended account gets `403` and no grant; an account with 10 other agents gets a `409` page (no redirect to the client) and no grant, while a repeat by a known client still works and stays at 10; a failing KV `list` gives `503` and no grant; an unknown client, an unknown document, a wrong redirect address (https and a loopback path), and an empty query are our `400` page with no `Location` and no cookie, signed in or not; a failure after the redirect address was checked (unsupported `response_type`) goes back to that address, as the library says; the resume cookie's target is always `/authorize?…` on our host (crafted values such as `//evil.example`, `https://evil.example/` and `"><script>` stay under `/authorize?`), and anything that is not what we wrote gives `/pages`.
3. **Flag off:** `/authorize` (GET with and without session, POST) is `404` with no cookie and a counting KV proxy records no operation; sign-in with a leftover `__Host-authorize` cookie goes to `/pages`, no cookie is set, no KV operation. With no cookie the "Signed in" page is asserted byte for byte as before. No existing assertion was weakened except the one described under Limitations (flag on, replaced behaviour).
4. See the commands below.
5. After merge: the executive and the founder (see "Before the flag goes on").

## Verification (real output)
```
scripts/deploy-guard             -> deploy-guard: ok (2 wrangler config(s))
npx tsc --noEmit -p .            -> (no output, exit 0)
shellcheck scripts/*             -> (no output, exit 0)
npx vitest run --project workers -> Test Files 23 passed (23); Tests 729 passed (729)
npx vitest run --project view    -> Test Files 11 passed (11); Tests 397 passed (397)
npx vitest run --project smoke   -> Test Files 1 passed (1); Tests 85 passed (85)
npm run test:browser             -> Test Files 12 passed (12); Tests 91 passed (91)
scripts/work-check lint          -> work-check: 69 task(s) ok
```
Not run: the real Claude app and Claude Code (criterion 5), and anything against speck.page or PostHog (a cloud session cannot reach them).

## Choices the contract left open
- **Leaving the page after the POST:** correction 7c, a `200` page of ours with `<meta http-equiv="refresh">` and a Continue link, same policy. The browser test proves it for a loopback and an `https` address in Chromium. I did not measure whether a plain `302` under `form-action 'self'` would have been blocked, so the policy is not widened and the alternative stays unused.
- **At the limit:** a `409` page on our host that says to revoke one under Keys. No redirect to the client (an `access_denied` redirect could be taken for a person's refusal, and the agent has no use for the reason). The agent's flow simply times out. A suspended account is a `403` page, an unreachable KV or D1 a `503` page.
- **Replacing earlier grants:** `revokeExistingGrants: true` on `completeAuthorization`, which does what `mayAllowAgent`'s `replace` list names (this account's grants of this client and this resource) in one call.
- **The loop guard** is a `_hop=1` query marker, removed before the library sees the request. The hop is skipped for `Sec-Fetch-Site` `same-origin` and `none` (a typed address sends the Strict cookie).
- **A request the library rejects after checking the redirect address** is sent back to the client (`302`, the library's `redirectTo`), as its documentation says; this also happens before sign-in.
- **A query over 1,500 bytes** (encoded under 2 KB) is refused with an error page rather than cut.
- **Client metadata document in tests:** the library fetches `https://…`; the local stack cannot serve it. The test-only entry already stands in for `fetch` (PostHog flags), so it also answers that one address with a real document, and the library's document path (validation, CIMD domain, redirect-address matching with a loopback port that differs from the document's) is what runs. The workerd test does the same with the test's own `fetch` mock.

## Limitations
- **One existing test was replaced** (`oauth.test.ts`, "answers /authorize with a page that says it is not available…"): it asserted the "Not available yet" placeholder that this task removes by contract. It now checks an unknown client gets our `400` error page with no redirect and no cookie, `POST /authorize` without a session is `403` (was `404` while it did not exist), and the workers.dev host still has no `/authorize`. Reviewer: please confirm this is the intended replacement.
- **Unfinished grants** count toward the limit of 10 for up to 10 minutes (the limit page and the README say so); nothing is built around it.
- The Continue link on the "Back to your agent" page carries the library's `redirectTo` (restricted to `http(s)`), the only link with a client-influenced address; it is the library's, checked against the client's document, and escaped.
- A person who presses Allow twice in different tabs for the same client gets one grant (the later replaces the earlier); not tested.
- Not measured: the real Claude clients' behaviour with the hop (cross-site arrival from `claude.ai`'s own page and its in-app browser). The test uses a page on another site in Chromium.
- A suspended account's session is refused before the rule runs, so in the page tests `403` is shown by the session check; `mayAllowAgent`'s own `suspended` answer is covered by T-0071's tests.

## Proposals
- None that need a decision. If the founder wants fewer KV writes per Allow page load later, correction 4(b) (a page that does not call `beginConsent`, re-parsing on POST) is the way; not needed now.

## Before the flag goes on
For the executive and the founder, before `spectral-oauth-connectors` is turned on in production:
1. **The deploy:** flag off, the smoke must pass as before (the off branch is unchanged: `/authorize` is `404` with the app's header set). Turn the flag on only after that deploy is green.
2. **The flag:** create `spectral-oauth-connectors` in PostHog and roll it out to 100% (`scripts/agent-flags rollout spectral-oauth-connectors 100`); it is evaluated for `guest`, so it is all or nothing, and each Worker isolate keeps its answer for up to 30 seconds. A smoke run that straddles the change can fail once.
3. **With the flag on, the next deploy's smoke runs §8 steps 1 to 7**, including the new step 5: `GET /authorize` for an unknown client must be `400`, no `Location`, no cookie. It sends `Sec-Fetch-Site: same-origin` itself; without it the first answer is the hop page.
4. **The founder's try (criterion 5), in this order:** in the Claude app: Customize, Connectors, Add custom connector, URL `https://app.speck.page/mcp`, no key; sign in with GitHub if asked; check the page names `claude.ai` first and the redirect host `claude.ai`; press Allow; ask Claude to publish a page. Then `claude mcp add --transport http speck-oauth https://app.speck.page/mcp`, `/mcp` in Claude Code, Allow, publish. Open `/keys`: both agents are listed; revoke one and expect it to stop within about a minute (KV is eventually consistent), not instantly.
5. **What was never proven against the real clients:** that Claude's apps send `resource` and use the client metadata document for a custom connector; that the in-app browser keeps the `__Host-authorize` cookie through GitHub's sign-in and the Strict cookie across the hop; that `claude.ai`'s redirect address is accepted. If the Allow page loops or shows our error page, the flag can be turned off at once and keys are unaffected.
6. **Residual risk, accepted:** about 1,000 signed-in loads of the Allow page in a day stop OAuth until 00:00 UTC on the Free plan (the page and README say it). Nothing but OAuth uses KV, so keys, sessions, take-down and the viewer are unaffected.
7. **No new charge, no new permission, no new resource.** The KV namespace and the compatibility flag came with T-0070.

## After the merge (added by the executive, 2026-12-13)
- Deploy 49150669271 of `5e8975d` succeeded; the smoke printed "oauth: OFF, the app answers as before" and PASS.
- T-0073 (#113, `d7c3226`) closed review suggestion 1 before the flag went on: a failed `/authorize` request is always our error page. Its deploy 49151724623 succeeded with the same smoke lines.
- The flag `spectral-oauth-connectors` was created in PostHog (id 1227222) at 2026-12-13 19:23 UTC, active, one condition at 100%. It did not exist before, so that is when OAuth came on in production.
- A cloud session cannot reach `app.speck.page`, so the first production check with the flag on is the smoke of the deploy that carries this note (R-0011 §8 steps 1 to 7). The founder's try (criterion 5) is still open.
- The founder's try, 2026-12-13 about 20:20 UTC (a screenshot from the Claude app on an iPhone, sent to the executive): asked to "create a wacky webpage at spectral plane", Claude used the Spectral Plane connector and published "The Department of Unnecessary Ghosts" at a `speck.page/a/…` link. The founder reported "Success". This is the first publish by a real Claude client through the Allow page. Not yet reported: the same from Claude Code, both agents listed on `/keys`, and a revoked one stopping within about a minute.
- Checked on the server by the executive right after, through the same connector (it appeared in the executive's cloud session as the MCP server "Spectral Plane"): `whoami` answered `{"label":"user:<the founder's account id>","via":"oauth"}`, and `list_artifacts` returned one page, "The Department of Unnecessary Ghosts", created 2026-12-13T20:19:04Z, `createdBy` that same `user:` label, `live: true`. So the publish was made with an OAuth token as the founder's account, with no key.
