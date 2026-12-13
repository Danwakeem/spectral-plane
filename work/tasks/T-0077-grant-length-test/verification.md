---
task: T-0077
reviewer: reviewer
reviewed_head: 57ebc59932a35e45613c9155abf214a27dd0c753
verdict: pass
---

# T-0077 verification

Reviewed in `.worktrees/T-0077`, `git rev-parse HEAD` = `57ebc59932a35e45613c9155abf214a27dd0c753`, diff `git diff origin/main...HEAD` (3 files: contract, result, `workers/api/test/oauth.test.ts`). Contract read before result.

## Where the extra second comes from

The library (`@cloudflare/workers-oauth-provider` 1.4.2, `dist/oauth-provider.js`) stamps the two times in two separate operations, each with its own `Math.floor(Date.now() / 1e3)`:

- `createdAt`: in `completeAuthorization` (line 5832 `const now = ...`, line 5844 `createdAt: now`).
- `expiresAt`: in the code exchange at `/oauth/token` (line 3815 `const now = ...`, line 3825 `now + refreshTokenTTL`, line 3830).

The test calls these one after another (`allow()` in `oauth.test.ts`), so when a second boundary falls between them the floored difference is `refreshTokenTTL + 1`. Our code (`workers/api/src/oauth.ts`) only passes the constant `refreshTokenTTL: ALLOW_SECONDS` (lines 22, 89-90) and sets neither time. The cause is the library's, not ours.

## Acceptance criteria

1. **Met.** `expect([30 * 24 * 3600, 30 * 24 * 3600 + 1]).toContain(lasts)` accepts exactly 2592000 or 2592001.
2. **Met.** `npx vitest run --project workers workers/api/test/oauth.test.ts` → `Tests 23 passed (23)`.

## Other checks

- Can the looser check hide a real bug? Only a one-second error, which no person would notice. A wrong TTL (for example the 3600-second access-token TTL, or a missing `refreshTokenTTL`) still fails.
- Nothing else changed: only that one assertion (plus a comment) in the test file, and the task's own contract and result. No product code.
- `scripts/work-check lint` → `work-check: 72 task(s) ok`, exit 0.

## Not verified

- The flaky failure was not reproduced on demand; the cause is confirmed by reading the library's code.
