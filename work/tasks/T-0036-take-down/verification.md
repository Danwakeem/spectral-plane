---
task: T-0036
reviewer: reviewer
verdict: pass-with-notes
---

## Criteria

Reviewed `6b32b66` against `origin/main` (`3da3bc0`). `git diff --check origin/main...HEAD` was clean, and `git status --short --branch` showed no changes before this report. Read the contract before the result, then checked R-0005 §§4, 6 and 10.

| # | Verdict | Evidence |
|---|---|---|
| 1 | Pass | `vitest run workers/view/test/view.test.mjs -t taken-down`: 1 passed. Real API and viewer under workerd, GET and HEAD on both hosts, full header comparison apart from transport `Date`, and matching bodies. The independent conditional/range/query variant also passed. The API take-down suite checks the current version, not the version originally hidden, after put-back. |
| 2 | Pass | The store returns the first batch statement's `RETURNING id` (`workers/api/src/store.ts:152–165`); `MAX(id)` is used only as an undo guard. My workerd test held A's D1 batch *after commit but before returning to the store*, committed B with the identical timestamp, then released A. The receipts matched their respective D1 authors; two concurrent stale undo requests returned 409 and the link still resolved like an unknown one. |
| 3 | Fail | Valid stale and repeat requests work as specified, and the shell suite passes the exit 0/1/2/3 and lost-receipt guidance checks. But malformed receipt numbers can restore a page (B1), and the CLI can print a valid receipt that its own put-back rejects (B3). |
| 4 | Pass | The API suite exercises the held-response window. My separate real Worker test ran HTTP update, then MCP restore, after take-down: versions 2 and 3 reported `live:false`; the viewer was 404 after each; explicit put-back showed version 3's bytes. |
| 5 | Pass | Both adapters ran with outbound disabled in the viewer suite (`workers/view/test/view.test.mjs:469–523`); its outbound counter was zero. The take-down smoke group also passed its PostHog-down case. Neither mutation adapter calls the flag provider (`workers/api/src/http.ts:80–97`, `workers/api/src/mcp.ts:123–153`). |
| 6 | Pass | `vitest run workers/api/test/takedown.test.ts workers/api/test/rollback.test.ts workers/api/test/cleanup.test.ts`: 24 passed. The checked-in test exercises both directions on both adapters; my batch-gate fixture also mixed an `e2e` put-back naming the exact current receipt with two stale ordinary-key requests. It got 404 and the page stayed down. |
| 7 | Fail — checked-in evidence gap, not a runtime failure | The current query set passes the committed rollback test. `git show c777525:workers/api/src/cleanup.ts` and `git show origin/main:workers/api/src/cleanup.ts` show different R2 selects; my scratch test exercised both on a taken-down `e2e` artifact with a restored version and passed 2/2. The committed test omits that combination for increment 1 (B4). |
| 8 | Fail | The nine checked-in take-down smoke tests passed, including the normal own-page flow. An independent local proxy test gave the MCP publish reply a previous run's `e2e` artifact ID but kept the fresh link. Smoke exited 1 and left the previous page at 404 (B2). |
| 9 | Not established | `scripts/agent-gh pr checks 60 --repo Danwakeem/spectral-plane` returned 8: both work-check jobs pending (`48358362909`, `48358380133`). The background `scripts/ci-local --no-merge` run subsequently exited 1, with 1342 passed and three smoke failures (37 vs 36 requests; an extra `find the page` log line). The shared checkout moved to `28a0e59` during the run: the output contains the new smoke lookup against the old expectations. This is not a clean result on either commit; rerun from a stable revision. Deploy-log proof is post-merge. |
| 10 | Pass on measured suite time | Timed the shell suite in scratch archives: 485/0 at 26.355 s on base; 758/0 at 34.900 s on PR (+8.545 s). Entire focused take-down smoke run: 13.53 s; focused viewer run: 1.24 s; all three focused API files: 1.17 s. Even billing those whole runs plus the ~2.6 s for two added viewer-judging cases reported in `result.md` totals ~27.1 s. Compared suite time, not whole-job variance. |

## Adversarial checks

- All extra fixtures were in `$TMPDIR/spectral-plane/T-0036/reviewer.x9mj6G/`, using scratch git archives, local workerd/D1/R2, loopback proxies or stub curl, and synthetic credentials. No production endpoint or real credential directory was accessed.
- `vitest run workers/api/test/reviewer.test.ts`: 2 passed, 1 failed (`reviewer-workers.log`). Equal timestamps, delayed batch delivery, mixed concurrent stale/unauthorized puts and ten-digit API receipts behaved as above. The failing fixture demonstrated visible pages after ambiguous and fractional inputs.
- `vitest run workers/view/test/view.test.mjs -t taken-down` in the scratch archive with `Range: bytes=0-4`, `If-None-Match: *`, `Cache-Control: no-cache` and a query string added to real GET/HEAD requests: 1 passed (`reviewer-view.log`). `-t 'reviewer: update'`: 1 passed (`reviewer-revise.log`).
- `vitest run workers/api/test/reviewer-rollback.test.ts -t 'keeps down and cleans'`: 2 passed (`reviewer-rollback.log`). The old SELECT returned two references to one restored blob, the current SELECT returned one, and both clean-ups removed the expired take-down rows and left the other page down.
- Head `bash scripts/agent-artifact.test.sh`: 758 passed, 0 failed. The T-0035 update/restore acknowledgement checks, the pre-copy credential refusals, signal cleanup, no-body-output and shared key handling still held. The test's stubs also checked that the new commands never retried or exposed the synthetic key. The accepted T-0035 same-user directory replacement residual was not reopened.

## Alignment

The core and thin adapters follow AP-009. The write batches, unchanged viewer query and expand-only cascade migration fit AP-014 and the rollback design. No new resources, charges, flag, product timers or production calls (AP-025). Docs and the manual erasure/Time Travel guidance are present. The meaningful tests support AP-017, but the smoke's wrong-page write and the missing increment 1 regression case undercut the evidence that the control is safe to ship.

## Blocking issues

1. **B1 — Malformed put-back input can unhide a page (threat model; criterion 3).** `workers/api/src/http.ts:40–48,94` parses JSON to an object before validation, and `packages/core/src/capabilities.ts:73–74,335–342` validates only the resulting Number. My workerd probe sent two receipt fields (stale first, current second), and separately a current receipt with a nonzero fractional tail that rounds away. Both returned **200** and made the page **visible**. The checked-in duplicate fixture at `workers/api/test/takedown.test.ts:324–325` is truncated JSON, so it doesn't check duplicate fields in a complete document. I verified against the interpretation that a safety-sensitive undo must name one unambiguous whole-number receipt; the contract includes malformed input, even though it does not spell out duplicate-member policy.
2. **B2 — Smoke can leave a previous run's page offline (criterion 8).** `scripts/smoke:313–325` trusts the new MCP reply's ID without checking that lookup of the freshly published MCP link returns that ID; the by-link check there is for the HTTP page. At `scripts/smoke:603–618` the script mutates by that ID but checks visibility by the MCP link. In `vitest run workers/api/smoke-test/smoke.test.mjs -t 'reviewer: must not touch'`, a local proxy substituted only the previous `e2e` page's ID in the MCP publish reply. The prior page was 200 before smoke and 404 afterward; smoke exited 1 and did not put it back (`reviewer-smoke.log`). Check that the fresh link and ID agree *before* any mutation and pin the mismatch case.
3. **B3 — The CLI rejects its own valid put-back instruction (criterion 3).** `scripts/agent-artifact:22,102–105,392–404` accepts up to 15 digits in the take-down reply but limits `--takedown` input to nine digits. Local D1 issued `1000000000`, and HTTP put-back accepted it. The stub-curl CLI probe accepted that reply with exit 0, printed `put back with: … --takedown 1000000000`, then executing the printed argument form exited 2 without a request (`reviewer-cli.log`). The contract places no nine-digit restriction on the receipt. Use a consistent range between the API receipt and both CLI directions.
4. **B4 — The committed rollback test doesn't exercise increment 1 cleanup against take-downs (criterion 7).** `workers/api/test/rollback.test.ts:70–92,140–165` uses the old non-`DISTINCT` select on artifacts without take-downs; `:169–225` uses the current `DISTINCT` select on taken-down artifacts. The old viewer query is correctly shared. Both query sets worked in my scratch fixture, so this needs persistent test coverage, not a runtime change.

## Suggestions

- Clarify that the CLI's `link: live` / `link: down` describes the acknowledged operation, not a fresh read at print time: a subsequent valid action can commit before an earlier acknowledgement arrives (`scripts/agent-artifact:398–406`). There is no protocol promise of a fresh read after acknowledgement.

## Round 2 — `81d4abf` — fail

Reviewed against `origin/main` (`3da3bc0`) and the round-1 implementation (`6b32b66`). `git diff --check origin/main...HEAD` was clean; only this untracked report was present in `git status --short`. Tested with synthetic keys, local Workers/D1/R2 and loopback smoke proxies. Fixtures and negative controls live under `$TMPDIR/spectral-plane/T-0036/` (`reviewer-r2.xeqHVH`, `r2-controls.KyZ0Oj`). No production calls or local Spectral Plane credentials.

### Criteria and adversarial checks

| Round-1 item | Verdict | Independent evidence |
|---|---|---|
| B1 / criterion 3 | **Fail — ordinary inputs fixed, regressions remain** | A workerd test asserted the exact `invalid_request` code for fractions (including a fraction rounded to the live receipt), exponents, strings, zero, negatives and escape-equivalent repeated keys on both adapters. The link stayed down for every rejection and a plain receipt restored it. Disabling each adapter guard separately in scratch failed the same test: HTTP returned 200 for the fraction, and MCP returned no `invalid_request`. Two additional workerd probes failed on head (below). The checked-in take-down, rollback and cleanup suites passed 27/27. |
| B2 / criterion 8 | **Fail — mismatched ID fixed, origin of a matching pair not proven** | `vitest run workers/api/smoke-test/smoke.test.mjs -t 'takes its own page down'`: 10 passed. With the old script the ID-mismatch test failed and the script sent a take-down. In an independent test, a previous-run, live, unrevised `e2e` page had the same HTML as today's fixture. A loopback proxy replaced the MCP reply's ID **and** link with that page's corresponding pair, while forwarding the real publish. The smoke logged `PASS`, exited 0, sent both `take-down:PRIOR` and `put-back:PRIOR`, and left the prior page 200 after the run. No actual deploy was involved. |
| B3 / criterion 3 | **Pass** | `bash scripts/agent-artifact.test.sh`: 776 passed, 0 failed. It feeds the printed receipt back as the argument and checks the numeric request body, including `9007199254740991`. With the old CLI on the same test file: 766 passed, 10 failed, including exit 2 on the printed ten-digit receipt and exit 3 parsing the maximum. Independent workerd test seeded the D1 counter at `MAX_SAFE_INTEGER - 1`, received the maximum over HTTP, put it back with that receipt and verified that the page was live. |
| B4 / criterion 7 | **Pass** | `git show 81d4abf:workers/api/test/rollback.test.ts` includes lines 229–253, added in `28a0e59`: the non-`DISTINCT` query returns three rows for two blobs after a restore, the old viewer cannot see the taken-down page, and the old deletes remove the artifact and both take-down rows. The test passed on head. Removing `ON DELETE CASCADE` in scratch made that exact test fail with `SQLITE_CONSTRAINT_FOREIGNKEY`. |
| Criterion 9 | **Not yet established** | `npm run check` passed. `scripts/agent-gh pr checks 60 --repo Danwakeem/spectral-plane` returned 8, with both work-check jobs pending (runs `48362835901`, `48362853106`). A broad Vitest run in the pinned scratch archive passed 1,903 tests and failed only the intentionally adversarial stale-pair smoke test. `scripts/ci-local --no-merge` passed lint, but the shared worktree acquired subsequent edits before the Vitest stage ended, so that stage is not evidence for `81d4abf`. The actual deploy-log check is post-merge. |

### Publish CPU

The duplicate-key scanner itself is already put-back-only: `workers/api/src/mcp.ts:168–180` first clones, reads, decodes and parses **every MCP POST**, then short-circuits before the scanner for a publish. The SDK reads and parses that body again (`@modelcontextprotocol/server/dist/index.mjs`, `handlePostRequest`). A local workerd integration test accepted both an ordinary 1 MiB HTML publish and the same decoded HTML with almost every byte sent as a `\uXXXX` escape. Local workerd did not establish the deployed CPU budget, so I used Node `v26.14.0` (arm64), `process.cpuUsage`, 25 warmups and the median of seven 60-operation batches:

| Publish body (1,048,576 bytes decoded HTML) | Plain `JSON.parse` | Scanner alone (not on publish path) | Preflight parse + SDK parse equivalent |
|---|---:|---:|---:|
| Ordinary; 1,048,709 wire bytes | 0.57 ms | 2.46 ms | 1.13 ms |
| Unicode-escaped; 6,290,879 wire bytes, within `MAX_BODY_BYTES` | 8.35 ms | 19.73 ms | 16.57 ms |

`node bench.mjs` and `node bench-double.mjs` produced `round2-cpu.log` and `round2-cpu-double.log`. These are CPU microbenchmarks, not production timings; the two-parse benchmark excludes the extra stream read, UTF-8 decoding and all publish work. The ordinary case is a note. The valid escaped case plausibly crosses the Free-plan 10 ms limit because of the extra parse alone (`R-0005` §12 Q3); see blocking issues.

### Alignment

The cascade test and CLI receipts now support the rollback and safe-retry design (AP-014/AP-017). No resource, billing or flag changes (AP-025). The smoke still tests consistency of two identifiers rather than ownership by this run. The MCP raw-body guard now controls transport dispatch in addition to input validation, which is broader than the thin-adapter role (AP-009).

### Blocking issues

1. **B1 — MCP preflight drops unrelated valid calls and the scanner can return 500 on malformed input.** In a supported legacy JSON-RPC batch containing `tools/list` (id 1) and a put-back with exponent receipt (id 2), head gave HTTP 200 with only id 2's error. The same batch with the preflight disabled included id 1. `workers/api/src/mcp.ts:176–188` returns only the put-back subset without dispatching the batch. Separately, a sub-cap HTTP body with an unrelated member nested 15,000 arrays deep followed by a fractional receipt returned 500 rather than `invalid_request`; the page stayed hidden (`round2-independent-api.log`; recursion at `workers/api/src/strict-json.ts:35–65`). This does not invalidate the passing single-call checks, but the fix has not preserved other MCP calls or consistently refused malformed receipts with the promised error.
2. **B2 — same-run proof is missing.** `scripts/smoke:605–609` accepts an old but otherwise valid `e2e` artifact and its real link. The scratch `coherent stale` test above proves the script writes both mutations to it, even though all smoke checks pass. Criterion 8 is about the creation event, not just agreeing identifiers. Bind the lookup/read-back to a value unique to the current publish (for example, verify a per-run marker in the artifact before either write) and pin the stale-pair case.
3. **Publish CPU — the additional full parse can push a valid 1 MiB publish past the Free Workers budget.** For the allowed escaped representation the measured two parses consumed 16.57 ms CPU vs. 8.35 ms for one, before any actual publish work. Reuse one parse or avoid the extra parse on publish traffic, then remeasure this accepted representation. This is a plausibility judgment, not a claim of a deployed failure.

### Suggestions

- Align the smoke's receipt validator with the CLI range: `scripts/smoke:615` still accepts at most 15 digits even though the API can return 16. That would abort an own-page smoke after it successfully takes the page down.

## Round 3 — `7f345a1` — pass-with-notes

Reviewed the final-round scope against `81d4abf` and `origin/main`. `git diff --check origin/main...HEAD` was clean and `git status --short` showed only this untracked report. Tests used pinned scratch archives under `$TMPDIR/spectral-plane/T-0036/` (`reviewer-r3.NWoabq` and `r3-controls.0X3JrH`), local workerd/D1/R2 and synthetic keys. No production calls or credential-directory access.

### Criteria

| Final-round item | Verdict | Evidence |
|---|---|---|
| MCP publish CPU | **Pass with note** | `workers/api/src/mcp.ts:154–180` leaves the clone unread unless an authenticated put-back handler needs the raw body. The real SDK hands its parsed body down instead of parsing again. Instrumented transport benchmark counted one whole-body parse for round 3 and two with the round-2 preflight. Both 1 MiB encodings published successfully in local workerd. Numbers and qualification below. |
| MCP batch | **Pass** | In local workerd, the checked-in three-call batch answered both put-backs with `invalid_request`, answered `get_artifact` normally, and kept the page hidden. The scratch `mixed MCP` test also got a normal `tools/list` result plus an `invalid_request` result for the exponent receipt, with exactly the two expected IDs. Substituting the round-2 MCP adapter failed that probe: id 1 was missing. |
| Deep nesting over HTTP | **Pass** | Scratch `deep unrelated` sent valid JSON with 15,000 nested arrays before a fractional receipt. It got HTTP 400 / `invalid_request`, the page stayed down, and a subsequent plain receipt restored it. Substituting the round-2 scanner reproduced 500. The bound is at `workers/api/src/strict-json.ts:35–38`. |
| Smoke ownership | **Pass** | `vitest run workers/api/smoke-test/smoke.test.mjs -t 'takes its own page down'`: 10/10. In both independent `stale coherent` cases the second run received a real earlier run's matching ID **and** link. Unaltered stale viewer HTML failed the earlier byte check. Even when the proxy supplied fresh HTML to the viewer check, the ID-based read of the old version failed the nonce check and **neither mutation was sent**. The old page retained its original bytes and one take-down row. Removing only `contains("$nonce")` in scratch let that second case exit 0, send both mutations, and leave two take-down rows. |
| Ordinary behavior and CI | **Pass for this head** | `vitest run workers/api/test/reviewer-r3.test.ts workers/api/test/api.test.ts workers/api/test/revise.test.ts workers/api/test/rollback.test.ts workers/api/test/cleanup.test.ts`: 132 passed. This covers HTTP and MCP publish, update and restore at the same link (`revise.test.ts:97–131,200–224`), and ordinary put-back over both transports, including repeats and stale conflicts. `npm run check` passed. `scripts/agent-gh pr checks 60 --repo Danwakeem/spectral-plane` showed both jobs passing in 11m10s and 8m44s (runs `48368376248` and `48368394499`). Deploy-log proof remains post-merge. |

### Publish CPU

`node --expose-gc bench-r3.mjs` in scratch measured Node `v26.14.0` arm64 process CPU, median of seven 25-operation groups after warmup. The transport harness used the actual MCP SDK and a stub publish tool, with a fresh `Request` per call. The round-2 path replayed the removed clone read, decode and parse before invoking the same SDK. Both representations hold 1,048,576 decoded HTML bytes. The benchmark excludes product HTML validation, authentication, D1 and R2, and does not establish production CPU.

| Body | Plain `JSON.parse` | Round 2 transport | Round 3 transport |
|---|---:|---:|---:|
| Ordinary JSON (1,048,709 wire bytes) | 0.58 ms | 1.92 ms | 1.38 ms |
| Unicode-escaped JSON (6,290,879 wire bytes) | 7.46 ms | 21.93 ms | 12.95 ms |

The escaped case still merits tracking against the Free Workers 10 ms budget (`R-0005` §12 Q3). It is **not blocking under the final-round ruling**: the publish does not perform the avoidable second parse or run the raw scanner. The SDK still has to read, decode and parse the escaped body once.

### Alignment and findings

The SDK again owns batch dispatch, leaving the adapter to validate just the take-down receipt (AP-009). The nonce check gates mutations on evidence from the current publish, and the negative controls show the tests distinguish the fixes from the round-2 behavior (AP-017). No resource or billing changes (AP-025).

**Blocking issues:** None in final-round scope. **New findings outside the four scoped items:** None.

**Suggestion within smoke scope:** `workers/api/smoke-test/smoke.test.mjs:1419–1434` describes a matching stale ID/link pair, but the fixture substitutes only the ID. That is useful coverage of the nonce check; rename the test or also pin the actual stale pair. The independent loopback cases above exercised both.
