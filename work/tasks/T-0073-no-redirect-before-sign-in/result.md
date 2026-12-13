# T-0073 result

## Files changed
- `workers/api/src/app.ts`: `authorizeFailure` returns our error page for every `AuthorizationError`; the branch that answered `302` to `error.redirectTo` is gone. The stored `metadata.clientName` is `details.clientName.trim().slice(0, AGENT_NAME_MAX)` (no `...` added past the limit).
- `workers/api/test/allow.test.ts`: the test "goes back to that address, as the library says" became "is our error page too: no redirect, signed in or not".
- `workers/api/README.md`: the Allow page section and "Off means off" say the same thing; the KV delete a stranger can cause, and what it stops, is stated.

## Criteria
1. Met: the changed test in `allow.test.ts` (`response_type=token`, signed out and signed in): `400`, no `Location`, no `Set-Cookie`, "This cannot be allowed", no `http-equiv="refresh"`.
2. Met: `workers/view/browser-test/allow.test.mjs` unchanged and passing.
3. Met, output below.

## Verification (real output)
- `npx tsc --noEmit -p .`: exit 0.
- `scripts/deploy-guard`: `deploy-guard: ok (2 wrangler config(s))`.
- `npx vitest run --project workers`: `Test Files 23 passed (23)`, `Tests 729 passed (729)`.
- `npm run test:browser`: `Test Files 12 passed (12)`, `Tests 91 passed (91)`.

## Limitations
- One existing assertion changed on purpose: it asserted the behaviour this task removes.
- A client that sends a malformed request no longer receives an OAuth error at its redirect address; the person sees our page instead. Real clients (Claude) send well-formed requests; unproven until the founder's try.
- Not done from the T-0072 review: suggestion 2 (a stranger can use up the day's KV deletes; documented, fails closed) and suggestion 5 (the resume cookie outlives a failed sign-in for 10 minutes).
