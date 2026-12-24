---
task: T-0266
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: d8e5240c197187b83864fa925648e83fe25b839f
verdict: pass
---

# T-0266 verification

## Blocking findings

None.

## Suggestions (none needs another round)

1. **`result.md` is slightly wrong about a wrong token.** It says the domain screen "refuses to connect". In fact **Connect succeeds**: it saves the claim and shows the DNS record, because a failed quota read is ignored there. The refusal comes at **Check again** (`503`, Cloudflare did not answer), after the person has added the record. So at step 6 of "Going live", a refusal at the first Check with the DNS record right points to the token's permission. No log line says so: a `403` is swallowed without a trace. Reading the quota once with the token would settle it.
2. **A token that can read but not write looks different.** Check answers "issuing", the refused create is swallowed, and the next cron run at least 5 minutes later finds no such hostname, frees the place and marks the domain failed. That is correct (nothing exists at Cloudflare), but "issuing, then failed" is the sign to look for.
3. **The nightly worst case is above 50 outside requests** (existing code, not this change). `workers/api/README.md` says the row limits keep a run within Workers Free's 50. Measured with the stand-in: 20 live domains whose DNS answers with no record make 61 calls (1 quota, then 3 a row). The ordinary live row costs 2, so 41. It needs at least 17 live domains in that odd state, so it does not matter with one user. Lower the nightly limit to 16, or correct the sentence, before many domains exist.
4. The token's expiry is still not recorded in `infra/MANUAL.md` (the change says so). After it expires, live domains stay served, but checks and removals stop finishing, silently.

## What I checked

**The change.** The id is the same in `workers/api/wrangler.jsonc`, `infra/MANUAL.md` "Public identifiers" and `infra/dns.tf`. The config parses, and the only difference is this var (plus the comma before it). Outside the task's records, only one line of the manual was added. No secret or account detail was added.

**Fail closed.** From the code, and from 15 probe cases in a scratch clone (the Worker's real client and cron, with a stand-in for Cloudflare):

| Case | What happens |
| --- | --- |
| Var set, secret absent | `/_api/domain` answers 503; `/_api/spaces` and `/healthz` answer 200. The existing test covers both crons making no call. |
| Refused token (403, 401, or a 404 that is not code 1436), Connect | The claim is saved as waiting. No place is taken. |
| Same, Check again | One Cloudflare call, then `unavailable`. No place taken, state unchanged. The cron does not pick the row up. |
| 403, Remove of a live domain | It stops being served at once. The row stays "removing" and keeps its place. It is deleted once the token works. |
| 403, crons | A removing row: one call per 10-minute run. A live row stays live and keeps its place. 50 removing rows: 10 calls a run, all 50 places kept. No retry loop inside a run, and no error reaches the cron's other work. |

**Calls with no domain rows.** The 10-minute cron makes none. The nightly one makes one (the quota read). So one Cloudflare call a day, with a good or a refused token.

**Tests and the network.** `env.CF_ZONE_ID` is now the real id in the workers tests, but the token is absent, so `domainClients` returns nothing. With a token and no `DOMAIN_FETCH` the client would use the global `fetch`, which the test config answers with a local 599; a probe confirmed it. The domain tests replace the zone, token and fetch with stand-ins.

**Local runs.** The browser harness and `npm run dev` do start a Worker with this var. Neither sets the token, and no `.dev.vars` or `.env` exists in the repository root or `workers/api`, so they cannot call Cloudflare's API through this feature. The domain browser test sets its own token together with the stand-in fetch. The local smoke tests answer all outside requests themselves, and `scripts/smoke` has no domain step. Someone who put a real token in a git-ignored `.dev.vars` would reach the real zone.

**Rollback.** Going back to the recorded version removes the var, which returns to "not available" (503, cron idle). No harm expected: no rows exist until someone connects. If someone connected between the deploy and the rollback, the row would wait untouched, and a live domain would stay served. That the recorded version keeps the secret is expected but not checked against Cloudflare.

**Runs** (scratch clone of the reviewed head, after `npm ci`):

| Command | Result | Exit |
| --- | --- | --- |
| `npx vitest run --project workers` | 80 files, 2042 passed | 0 |
| `npx vitest run --project view` | 19 files, 517 passed | 0 |
| `npx vitest run --project smoke` | 1 file, 55 passed | 0 |
| `scripts/deploy-guard` | ok, 2 configs | 0 |
| `bash scripts/deploy-guard.test.sh` | 723 passed, 0 failed | 0 |
| `npm run check` | clean | 0 |
| `wrangler deploy --dry-run` for `workers/api` | lists `CF_ZONE_ID` with the right id | 0 |
| Probe file (scratch only, not committed) | 15 passed | 0 |

## Not checked

- Anything live: that the secret exists in production under the right name, that its permission is enough, that the two routes exist and survive the deploy, and the real shape of Cloudflare's answers. These are steps 5 to 7 of "Going live".
- `npm run test:browser` was not run; the harness was read.
