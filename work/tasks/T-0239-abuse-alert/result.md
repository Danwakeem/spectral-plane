# T-0239 result

## Built
A day record of the signs of abuse, a nightly check against thresholds, and notices on Access. The reference is `workers/api/README.md`, "Signs of abuse (T-0239)": what is counted, the thresholds, the cost and where it shows.

- `packages/core/src/abuse.ts`: the counting (`countAbuse`), `ABUSE_THRESHOLDS`, the nightly `checkAbuse`.
- `capabilities.ts`, `listMyAbuseNotices`; `GET /_api/notices`.
- `workers/api/src/abuse.ts`, `rate-limit.ts`, `app.ts` (failed sign-in callbacks), `index.ts` (cron).
- `workers/api/migrations/0030_abuse.sql` (add-only: two new tables, no other index).
- `workers/api/app/src/components/abuse-notices.tsx`, `routes/access.tsx`.

No new product, binding, charge or resource.

## Where the founder sees it, and why
On **Access**, which already lists each key and agent beside its Revoke. A notice for a key or agent shows only to its owner. The service-wide signs (callers with no credential, and the house keys, which have no row) are a **Service warnings** card there, only for the session of the house account (`HOUSE_GITHUB_ID`), which is the founder. So no new screen and no new way of saying who the founder is.

**Proposal, not built: email.** A notice is only seen by someone who opens Access. If the founder wants to be told without looking, that needs a way to send mail, which is a new product and theirs to decide (for example Cloudflare's Email Routing `send_email` to a verified address; its terms and price are not checked here).

## Writes a day (D1 allows 100,000)
One row per event while a day's count is under 40, then about one per twentieth of the count, at most one per 100. A credential with 300 requests in a day costs about 80 rows, so real traffic of one person is a few hundred rows at most. 100,000 events on one counter cost about 1,100 rows (held by a test). Refusals answered from memory write one row per 100. Not bounded by this: each new isolate writes once before it knows a count, so the worst case follows how many isolates Cloudflare starts, which was not measured. Each count also reads one row, and the write is awaited in the request (not measured in production).

## Decided where the contract was silent
- Refusals of signed-in browsers are kept by account (a session has no row to sit beside), shown to that person. A browser's ordinary requests are not counted, so "far above usual" is for keys and agents only.
- Thresholds: 20 limited (one credential), 100 limited (strangers), 100 failed checks, 20 failed sign-ins, unusual at 500 requests and 5 times the 7-day average. Chosen from the limits and from what one person does, not from measured traffic.
- `e2e` is never "unusual" (deploys decide how much smoke asks).
- A notice is shown for 7 days, the newest day of each sign. Days are UTC, so "yesterday" is the UTC day.
- No `scripts/smoke` step: a notice only appears after the nightly cron.

## Automatic revoke
Not advisable now. The signs are approximate counts of one day, and a busy honest agent (a bulk job, a retry loop) looks like a stolen key. Revoking is not reversible, so a wrong one stops the person's tools until they make and install a new key, or allow the agent again. The rate limit already slows a stolen key in the meantime.

## Proposed for `infra/MANUAL.md` (not edited)
> **When a warning shows on Access.** On a key: if the traffic was not yours, press **Revoke**, make a new key and give it to the one tool that needs it. On an agent: **Revoke** it (it may work for about a minute more), then connect it again. Then look over the rest of Access for keys or agents you do not know, and over your pages for changes you did not make (archive or restore a version). On your signed-in browser: check your ways to sign in on Account and remove any you do not know. Under **Service warnings**: strangers' refused keys and sign-ins are slowed already and need nothing unless they go on for days; a warning on a house key (`founder`, `agent:…`) means: replace that Worker secret (see "Credentials and rotation").

## Changed existing tests
- `rollback.test.ts`: `0030_abuse.sql` added to the list of migrations, as each migration is.
- `wait.test.ts`, "reads the same number of rows on every check": the request count's one write is left out of the measure (it read 7, not 6). It is once per request, not once per check.
- `access-account-react.test.mjs`: one step added (a notice on the key's row).

## Acceptance, by test (`workers/api/test/abuse.test.ts`, 10 tests)
| Scope | Test |
| --- | --- |
| 1, each sign; nothing secret | "what is counted" (6), "what counting costs" |
| 2, owner only, founder only | "who sees a notice"; the browser step for the screen |
| 3, the comparison and 30 days | "the nightly check" (2) |
| 4, beside Revoke | the browser step |

Without the change: with the per-credential count removed, 2 of the 10 failed; with the cron's call removed, 2; with the owner filter removed, 1. The file cannot run at all without the new module.

## Commands and results
- `npm run check`, `npm run lint:react`: passed. `scripts/deploy-guard`: `ok (2 wrangler config(s))`.
- `npx vitest run --project workers`: 72 files, 1813 passed.
- `npx vitest run --project smoke` (alone): 55 passed, 120 s.
- `npx vitest run --config vitest.browser.config.ts app-react access-account-react no-sideways`: 3 files, 56 passed.
- `npx vitest run --project view`: passed but for one test in `sdk.test.mjs`, which reads `node_modules/@ui-sdk` inside this worktree (not installed there). With a temporary link to the main checkout's copy, the `sdk` files passed. The viewer is not changed.

## Screens
Looked at, not committed: the Access screen with notices at 1280 px and at 390 px (×2); no sideways scroll at 390 px.

## Not done, not verified
- Nothing ran against production; the real D1 cost and latency are not measured.
- Not counted: unknown links refused by the viewer (it has no storage), and failed attempts to add a way to an account.
- An expired OAuth access token or session counts as a failed check; if ordinary use reaches 100 a day, raise the threshold.
- In the first week a new or newly counted credential has no history, so any day of 500 requests is "unusual".
- There is no "sign out everywhere", so the browser warning can only point to Account.
