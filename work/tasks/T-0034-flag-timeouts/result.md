---
task: T-0034
author: worker
---

## Summary

A flag lookup now has 1,000 ms, a lookup without a complete answer says why, and the smoke asks again before it believes "switched off".

- **Timeout** (`workers/api/src/flags.ts`): `FLAG_TIMEOUT_MS` is 1,000. The cache, its time and the uncached failures are unchanged.
- **Log event** (`packages/core/src/log-guard.ts`, `log.ts`, `flags.ts`): `{"event":"flag","flag":…,"reason":…}`. The flag keys and reasons are closed sets in the guard. `FlagKey` is now that list, so a new flag cannot be read without being added to it.
- **Smoke** (`scripts/smoke`): a step answered exactly "switched off" (defined under Review round 1) is sent again, up to 5 attempts, with the existing retry pause (3 s, `SMOKE_RETRY_SECONDS`).
- **Docs:** `workers/api/README.md`, `workers/view/README.md` (logging), R-0003 (§3.4, §3.5, §7 Task E, revision 6.9), R-0005 §3.3 step 1 (revision 3).
- **Not changed:** who may do what, the flag, the cache, `deploy.yml`, `scripts/deploy-guard`, the Wrangler configs.

## Acceptance criteria

1. **Slow answers.** `workers/api/test/flags.test.ts`, with the real `AbortSignal.timeout` and a delayed stub: an answer after 500 ms saves the update; one after 5,000 ms is given up at about 1,000 ms, answers "switched off" and writes nothing. "bounds the whole request with a signal of exactly 1,000 ms". Every failure in `FAILURES` still reads as off and writes nothing ("writes nothing and says so on …"). Those cases no longer wait out a deadline: the test brings it forward.
2. **Smoke.** `workers/api/smoke-test/smoke.test.mjs`. The stand-in answers for the API, so like the real refusal it saves nothing:
   - switched off 4 times at any one of update, conflict, repeat or restore: every check runs and passes, the step sent the same request 5 times, and the history is `[3, 2, 1]`;
   - the first update always off: `OFF`, passes, 5 requests, with a pause between them;
   - conflict, repeat or restore always off: fails after 5;
   - near misses (see Review round 1): one request, judged at once;
   - the real Worker with a PostHog that fails 4 lookups: passes after 5 attempts.
3. **Log event.** `workers/view/test/log-guard.test.mjs` runs the real provider and guard in `workerd`: timeout, network, status, quota, errors, malformed (three shapes) and missing each print one line; the two complete answers print none; a marker planted in the token, caller, flag name and PostHog's answers never appears. The guard's closed-set test now also rejects other flags, other reasons, extra fields (an identifier included), a mix of the two record shapes and a getter that changes its answer.
4. **Documents:** above. The README says only the later update requests ask for the flag again, not viewing the link or reading the history. R-0005 §3.3 step 1 refuses a base beyond the page at once.
5. **`ci-local` and CI:** below. **The post-merge deploy log is still to be checked.** It should show the seven `smoke: ok: revise: …` lines and `smoke: PASS`, possibly with `… attempts` lines, and not `smoke: revise: OFF, not checked`.

## Review round 1

Three blockers, one class: the smoke compared a loosely parsed reply, and only the loop's normal end reported attempts.

**One definition** (`off_over_http` and `off_over_mcp` in `scripts/smoke`), used both to repeat and for `OFF`:

| | HTTP | MCP |
| --- | --- | --- |
| Status | `404` | `200` |
| Headers | `content-type: application/json`, `cache-control: no-store`, each once | `content-type: text/event-stream`, once |
| Framing | the body is the document | exactly `event: message`, one `data:` line, a blank line |
| Document | `{"error":{"code":"not_found","message":"updating pages is switched off right now"}}` | `{"jsonrpc":"2.0","id":1,"result":{"content":[{"type":"text","text":<that JSON as text>}],"structuredContent":<that JSON>,"isError":true}}` |

The document must equal that value **and** be its own compact form, so a repeated member, other spacing, a byte order mark or anything after it is refused (parsing alone keeps only the last of two members, which was blocker 1). Member order is free. `id` 1 is the one the smoke sends.

**Attempts:** while a step is past its first attempt, every `smoke: FAIL:` line ends with `(attempt N)`, whether it comes from the headers, a transport failure or the step's own check. The note ends when the step's check passes.

**Also tightened:** the four update steps' success checks now require exactly one JSON document, and the restore's requires the JSON-RPC `2.0` reply to id 1. Without this, a refusal followed by a success in one MCP stream would not be repeated but would pass.

**Tests** (`smoke.test.mjs`, "updates its page at the same link"):

- the stand-in replies equal what the real Worker sends with the flag off, on both adapters;
- 19 HTTP and 23 MCP near misses against the definition taken from the script, without a smoke run each;
- nine of them through a full smoke: sent once and failed at once, although the next answer would have been the real API's. The reviewer's member given twice, wrong id, wrong version and contradicting text are among them;
- a failure on a later attempt names it: forbidden header, no answer, a wrong id, a wrong status and the refusal every time; and a later, unrelated failure names none.

Against the script of `7d39f98`, nine of the full-run tests fail: the reviewer's four near misses and the five attempt cases. No test waits in real time.

## How to verify

```sh
npm ci --ignore-scripts
npm run check
npx vitest run --project workers --project view
npx vitest run --project smoke        # about 6 minutes
scripts/agent-git fetch origin && scripts/ci-local
```

Local `scripts/ci-local` at `d0cf4e7` (base `a6247f6`), under `caffeinate -is`:

```text
deploy-guard.test: 535 passed, 0 failed
 Test Files  17 passed (17)
      Tests  1266 passed (1266)
 Test Files  4 passed (4)        (browser)
      Tests  45 passed (45)
ci-local: PASS
```

After review round 1, at `cfa9e2f` (same base):

```text
deploy-guard.test: 535 passed, 0 failed
 Test Files  17 passed (17)
      Tests  1315 passed (1315)
 Test Files  4 passed (4)        (browser)
      Tests  45 passed (45)
ci-local: PASS
```

GitHub CI results are on the PR. At the first round, the smoke test project took 345 s for 493 tests (337 s for 477 before).

Run against deliberately broken code, each restored afterwards:

| Break | Tests that failed |
| --- | --- |
| timeout back to 300 ms | 3 |
| no flag log | 2 |
| every thrown error logged as `network` | 1 |
| smoke never repeats / repeats 6 times | 13 / 8 |
| smoke repeats any 404 | 6 |
| smoke ignores the HTTP status | 1 |
| smoke repeats any MCP tool error | 6 |
| smoke does not pause | 1 |

## Limitations and follow-ups

- **The cause is still not proven.** A timeout fits the evidence. If the deploy prints `OFF` again, five refusals over about 12 seconds make a single slow lookup an unlikely cause.
- **The new log line may not be readable after the fact.** `spectral-api`'s `wrangler.jsonc` does not enable Workers Logs, and the dashboard's setting has not been checked. Without stored logs, the line is seen only by someone watching the live stream while the request happens. The deploy log does not carry it.
- **While PostHog is slow or down**, each flagged request can now take up to 1,000 ms longer instead of 300. That includes the public `/healthz`, and the smoke's API gate asks it several times (inside its 60 s limit). Each such lookup also logs one line.
- **A flag that is really off** now costs the smoke 4 extra requests and about 12 s on each deploy until Task F.
- **A complete "off" is cached for 30 s per isolate**, so the repeats do not re-ask PostHog in that case; they only ride out failed lookups and reach other isolates by chance.
- A complete "off" and no project token log nothing: neither is a failed lookup.

## Proposals

- If the cause must be read from production, decide whether `spectral-api` should keep logs (Workers Logs). It is a configuration and privacy choice (R-0003 §1.4: request logs hold URLs, which for the API carry artifact IDs), so it is not made here.
