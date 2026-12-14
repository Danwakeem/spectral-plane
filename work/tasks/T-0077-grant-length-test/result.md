# T-0077 result

## What changed
`workers/api/test/oauth.test.ts`: the check that an Allow lasts 30 days now accepts 30 days or 30 days and one second. No product code changed.

## Why
The OAuth library reads the clock separately for a grant's `createdAt` and for its `expiresAt` (its built file calls `Date.now()` in 24 places and keeps no single "now" per request). When a second ticks over between the two reads, the difference is 2592001. CI failed this way on T-0074 once and on pull request #118 (`expected 2592001 to be 2592000`), which changes only documents.

## Checks
- `npx vitest run --project workers workers/api/test/oauth.test.ts`: 23 passed.
- `scripts/work-check lint`: passes.

## Not done
The failure was not reproduced on demand; the cause is read from the failure message and the library's code.
