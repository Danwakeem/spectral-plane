---
task: T-0245
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: 404df0b454704500574d742dcbbf78a630f87d33
verdict: pass
---

# T-0245 verification

**Re-confirmed after a rebase onto `535f5bc` (T-0246).** First reviewed at `11127236af380c606bbc81a548113db15a433431`; `git range-diff` shows the three task commits unchanged. T-0246 adds no counting call, and its new `POST /_api/pages/name` is a session route behind the same `rateLimit(request, env, ctx)`. Rerun on the rebased commit: `npm run build:app` exit 0, workers 73 files and 1866 passed, `access-account-react` 20 passed. The rest below was run before the rebase.

## Blocking findings

None. All five acceptance criteria hold.

## 1. The count is off the request path, and the write bound is not worse

Rows written, measured by driving the old and the new `countAbuse` side by side ("delay" is how many further events arrive before a write is answered):

| Events | delay 0 | delay 50 | never answered |
| --- | --- | --- | --- |
| 1 isolate, 100 | 61 → 61 | 94 → 61 | 100 → 61 |
| 1 isolate, 3,000 | 135 → 131 | 181 → 131 | 3,000 → 131 |
| 1 isolate, 100,000 | 1,105 → 1,101 | 1,151 → 1,101 | 100,000 → 1,101 |
| 50 new isolates × 2,000, one after another | 1,106 → 1,102 | 3,552 → 3,257 | 100,000 → 6,050 |
| 50 isolates × 2,000, interleaved | 1,229 → 1,229 | 1,229 → 1,229 | 100,000 → 6,050 |
| Memory lost every 40 events, 100,000 | 2,603 → 2,603 | 100,000 → 100,000 | 100,000 → 100,000 |

- The worker's table is right. With every write failing, 100,000 events make 1,101 attempts (before: 100,000), and no rejection escaped.
- The one case that can write more is real and small: with 1,000 already counted and 100 events, 2 rows if each write is answered within one event, 45 if 50 events arrive first. The old step wrote 50 in that second case, but the old Worker's `await` kept a one-at-a-time caller out of it.
- **Can a stranger multiply rows by varying something? No.** A caller with no valid credential has one subject (`""`) under three kinds, so three counters at most, whatever key, cookie or address is sent. 100,000 events over 3 counters: 1,305 rows. One stranger's request writes at most 2 rows (a failed callback that also carries a false cookie), as before.
- **Can a stranger use up D1's 100,000 rows a day? No practical way found, and none that this change adds.** It needs nearly every request of the day to land in an isolate with fewer than 40 events seen and no answer yet, and Workers Free stops at 100,000 requests. That row is the same before and after.
- Many counters do defeat the thinning (900 keys: 56,700 rows; over 1,000, one row an event), but each needs its own valid credential, a person may have 5 keys in use, and this is unchanged.
- **No `ctx`:** the runtime always passes one, and every counting path (`rateLimit`, the sign-in callback) receives it. The cron counts nothing. Only tests calling `fetch` by hand take the awaited branch. Nothing about a failed write is logged; the local Workers' log held no key.

## 2. `tasks/get` is left out of "unusual" only

Sent to local Workers: small, 100 KB and 2 MB publishes reached the handler with their body whole and counted 1 each (the 2 MB one was refused by the handler as too large). Malformed JSON and an empty body: 400, counted 1. `tasks/get`: 0. `tasks/get` padded to 20 KB: 1. A publish with the header `Mcp-Method: tasks/get`: 1. A body with two `method` members: 1, and the handler ran the second. A batch of two checks and one `tools/list`: 1. The rate limit is asked before the body is read and for every message of a batch, so labelling dodges neither it nor the refusal count.

**A stolen key that only sends `tasks/get`:** it can read the state of a page the key may already read, if the thief knows the page's id. It cannot list, publish, change or take down. It stays rate limited. The notice is a hint and not a boundary, so this does not matter at this stage.

## 3. Words

Looked at in Chromium at 390 px on local Workers with seeded notices, as a person and as the founder: every new line reads as the contract asks, a revoked key has no "Revoke it", and there is no sideways scroll (390 of 390). No migration: the `INTEGER` column of an ordinary SQLite table keeps 1/7 as a `real` (checked), and older whole numbers show as before. The first week, from the creation date and the browser's clock, is good enough: a wrong clock changes one phrase only.

## 4. Who sees what

Unchanged. Another account got empty lists and `service: null`; only the house account got the service's; a publish key got 403. The diff removes no assertion: the only lines removed from tests are three imports and the old comment. The new `wait.test.ts` comment is accurate.

## 5. README

It says the thresholds are untested guesses, and that the bound depends on isolates and on the Workers Free request limit and must be judged again before a plan change.

## Suggestions (none blocks)

1. A request that the limit refuses now has its body read, and a batch parsed (up to about 6 MB), before the `429`. Before, it was refused unread. Only a valid credential reaches this. Reading only when not limited, and counting a refused request as 1, would restore it; a refused check would then count as a request.
2. A notice stored before this change with an average rounded to 0 says "none in the days before" until it ages out (7 days). The worker says so too.
3. The failed-write test runs without a `ctx`, so no test covers a rejected write inside `waitUntil`. The code catches it.

## What was run

- `npm run build:app`, `npm run check`, `npm run lint:react`: exit 0. `scripts/deploy-guard`: exit 0, ok (2 wrangler configs).
- `npx vitest run --project workers`: exit 0, 72 files, 1832 passed.
- `npx vitest run --project smoke`: exit 0, 55 passed (203 s).
- `npx vitest run --config vitest.browser.config.ts access-account-react`: exit 0, 20 passed.
- Mutations on `abuse.test.ts` (19 tests), each restored, then 19 passed: write awaited again (1 failed), `tasks/get` counted (2 failed), "seen" removed from the step (1 failed: 3,000 writes against under 150).
- The write simulation and the local Workers trial, from scratch files outside the repository.

## Not verified

- Nothing ran against production: real D1 latency, how many isolates Cloudflare starts, and the size of a real client's `tasks/get` are not measured.
- That the account is still on Workers Free was taken from `infra/MANUAL.md`, not checked.
