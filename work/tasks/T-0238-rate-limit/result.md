# T-0238 result

## The counter (scope 1), decided from the documentation read on 2026-12-23

**The Workers Rate Limiting binding.** Built.

| Fact | State | Source |
| --- | --- | --- |
| Generally available since 2025-09-19, "recommended for all production workloads" | verified | https://developers.cloudflare.com/changelog/post/2025-09-19-ratelimit-workers-ga/ |
| Declared as `ratelimits: [{name, namespace_id, simple: {limit, period}}]`; `namespace_id` is an integer we choose, unique in the account; Wrangler 4.36.0 or later (we have 4.176.0) | verified | https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/ |
| `period` is 10 or 60 seconds only | verified | same |
| Approximate, eventually consistent, counted per Cloudflare location | verified | same ("Accuracy", "Locality") |
| Nothing to create: no API endpoint for such a namespace; the binding is part of the Worker's upload | verified in the API specification (the only rate-limit paths are the zone's `rate_limits`); the upload has a `ratelimit` binding kind | Cloudflare OpenAPI specification |
| No meter or price for it on the Workers pricing page | verified (absence) | https://developers.cloudflare.com/workers/platform/pricing/ |
| **Available on Workers Free, at no charge** | **not stated by Cloudflare's documentation.** Community and third-party pages say so (e.g. https://community.cloudflare.com/t/are-workers-rate-limiting-api-bindings-free-on-the-workers-free-plan/971323, read only as a search summary: the page itself answered 403) | not verified |

Why it is still safe to build (AP-025): the account is on **Workers Free** (founder, 2026-12-15, `infra/MANUAL.md`), which has no usage billing: past an allowance Cloudflare refuses, it does not charge. So adding the binding cannot cost money. If Free did not allow it, the deploy would be refused, which is a failed deploy and not a bill. No founder action, no resource, no change to `scripts/deploy-guard` or `infra/`, no migration. **On any move to Workers Paid**, check the price again (no meter is published today).

**Against a counter of our own in D1.** Free allows 100,000 rows written and 5 million read a day, enforced: past it queries fail until 00:00 UTC (https://developers.cloudflare.com/d1/platform/pricing/, and the changelog of 2026-09-01). One row per window per request is 2 writes a request: 50,000 requests, from anyone, guesses included, would stop every write of the service for the day. The limiter would be the attack. Rejected. Durable Objects would give a strict global count, but are a new product in the code and were not considered further.

**What this costs the design.** The "long window" is 60 seconds, the binding's longest. It caps the rate of sustained reading (400 a minute for a key), not a total over an hour or a day. A daily cap would need D1 writes or a Durable Object; not built.

## The numbers (`RATE_LIMITS`, `packages/core/src/rate-limit.ts`)

| Limit | 10 s | 60 s | Why |
| --- | --- | --- | --- |
| Key or allowed agent | 200 | 400 | An agent publishing a page with its most pictures (30) and revising it is under 50 calls. The whole of `scripts/smoke` sends about 106 requests with the `e2e` key in 12 s locally (the first try, 100 per 10 s, was too low for a runner that fast). |
| Session | 300 | 900 | The Pages screen asks for a picture for each card (an account holds at most 200 pages) beside a few lists; an open page view asks for data at most 120 times a minute (T-0206). |
| Refused credentials or unknown links, by address | | 60 | Smoke makes 1 or 2 refused-credential requests and 18 404s. Keys, sessions and links are too long to guess at any rate; this stops hammering. |
| Sign-in, invite, Allow, token, by address | | 30 | Smoke makes 8. A person signs in a handful of times. Connectors reach `/oauth/token` from their vendor's addresses, shared by their users: with one user this is far off, and it must be judged again before others are invited. |

## What is counted, and by which identity
- `/v1`, `/mcp` with a bearer value: `key:<key id>` (account key), `agent:<grant id>` (allowed agent), `label:<label>` (house key, which has no id). Never the secret. Both hosts share the counters. A JSON-RPC batch counts each message; more than 10 is `400`.
- App-host requests with a session cookie (except static files): `session:<SHA-256 of the cookie>`, which is the id the store keeps the session under.
- A presented bearer value or cookie that is refused: `address:<cf-connecting-ip>`. `/auth/…`, `/invite/…`, `/authorize`, `/oauth/token`: the same identity, its own counter, however they end.
- Viewer: `404` for `/a/…`, `/a/…/preview.jpg`, `/i/…`, `/s/…`, by address. Pages that exist are never counted.
- Not counted: requests with no credential (nothing is looked up), `/healthz`, static files, and the cron.

**Order (scope 5).** For a counted credential the only storage read before the count is its own lookup, and the route reuses that lookup (memoised per request), so a key or session is still looked up once. An address past the guess limit is refused before the lookup: the binding cannot be asked without counting, so the refusal is remembered in the isolate's memory for 60 s. Another isolate looks one more credential up first.

**Behaviour to know.**
- An address past the guess limit is refused even with a right key, for up to 60 s. People behind one NAT share that.
- A missing or failing limiter lets the request through.
- A limited publish stores nothing; the answer is the same for a known and an unknown key.

## Changed existing assertions and test setup
- `workers/view/test/view.test.mjs`, "spectral-view has the RPC binding and no storage or other binding": the expected config gains the one `ratelimits` entry. The assertion is still the whole config.
- `workers/api/smoke-test/smoke.test.mjs`, the passing run: it now runs against its own instance with both configs' limits at 60%, through the proxy, from one address (title changed; every expected line unchanged). It also shows the run fits inside the limits: it failed with `429` at half of the first numbers (100 per 10 s).
- `workers/view/test/api-test-config.mjs`: the test copy of the API config also drops `ratelimits`. `workers/view/test/workers.mjs`: a new `limits` option, off by default.

## Commands and results
- `npm run build:app`: built.
- `npm run check`: passed. `npm run lint:react`: passed.
- `scripts/deploy-guard`: `ok (2 wrangler config(s))`.
- `npx vitest run --project workers`: 68 files, 1729 passed.
- `npx vitest run --project view`: 17 files, 446 passed.
- `npx vitest run --project smoke` (alone): 55 passed, 189 s.
- `npx vitest run --config vitest.browser.config.ts app-react`: 12 passed.
- Without the change (the gate and the viewer's guard switched off): 10 of the 11 tests in `rate-limit.test.ts` failed, and the view test failed. The 11th holds the configs to the core's numbers and cannot pass without them.

## Not done, not verified
- Not verified: that Cloudflare accepts the binding on this account's plan and with the deploy token (the first deploy shows it), and its real behaviour; only Miniflare's simulation and the stand-in ran. Nothing was run against production.
- Not tested: the app's new sentences on a `429` (the Pages loading error, the template copy) in a browser; only `app-react` of the browser tests was run.
- Suggestions, not built: group IPv6 addresses by /64 (a caller with a /64 can change address to escape the address limits); a daily cap on reading (above); a note in `infra/MANUAL.md` ("Rate Limiting bindings: free on the current plan as far as is known; check the price before moving to Paid").
