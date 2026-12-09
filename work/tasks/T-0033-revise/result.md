---
task: T-0033
author: worker
---

## Summary

An agent with a publish key can now save a new version of a page at the same link, or restore an older one, over HTTP and MCP, behind the flag `spectral-revise`.

- **Core** (`packages/core/src/capabilities.ts`): `reviseArtifact`, the `conflict` code. The publish checks for title and HTML moved into two functions that publishing and revising share.
- **Storage** (`workers/api/src/store.ts`): the batch of R-0005 §3.3, random file names for new versions, and the artifact's state (`creatorOf` became `stateOf`). No migration.
- **Adapters:** `POST /v1/artifacts/{id}/versions` (`http.ts`), `revise_artifact` (`mcp.ts`); both call `revise.ts`, which asks the flag after the key.
- **Clean-up:** `SELECT DISTINCT r2_key`.
- **Logs:** `revise` added to the closed set in `log-guard.ts`.
- **Smoke:** update checks at the end of `scripts/smoke`.
- **Docs:** `workers/api/README.md`, R-0003 (§1.1 to §1.3, §3.4, revision 6.8), `infra/MANUAL.md` (no database restore; the two expiry answers), root `README.md` status line.
- **Not changed:** the viewer, publishing's behaviour, existing file names, `deploy.yml`, `scripts/deploy-guard`, `scripts/deploy-guard.test.sh`.

## Acceptance criteria

Test files are under `workers/api/test/` unless said otherwise.

1. **Same link, new bytes; version 1 unchanged.** `revise.test.ts`, "shows a different key's bytes at the same link": published by `agent:test`, updated by `agent:other` over HTTP and again over MCP, with a byte order mark, non-ASCII text, U+2028, NUL and trailing newlines. The link is read through `viewArtifact`, which the viewer calls; version 1 is read back unchanged. The smoke tests view the link through the real viewer in local `workerd`.
2. **Forced overlap.** "two updates from the same base": a store wrapper holds each request's database write on a promise. Both files are written before either write is released; released in both orders, one is saved and the other gets `conflict`. `intact()` checks every version's bytes against its stored hash and size. Also: a request and its retry held together (one copy, both succeed), and an update held across a restore.
3. **Sent again.** "sending the same update again": saved with the answer lost (the real store over a database that commits, then throws); failed with nothing saved, so the retry saves; A saved 2, B saved 3, A's retry gets `version: 2, currentVersion: 3`; link revoked in between gives `live: false`; a restore sent again. Different bytes, title or author get `conflict`. Each success-again and refusal leaves rows and files exactly as they were.
4. **Restore.** "restoring a version": version 3 has version 1's bytes and title and the file list is unchanged. The page without share metadata is restored in "updates a page that increment 1's code created". A missing file (and a missing version) gives `not_found` and changes nothing.
5. **Refused.** "refused": 24 bad inputs, each with the same answer from both adapters and nothing written; new HTML gets publishing's own status and message. A `baseVersion` beyond the page is `conflict` at the first read, before the retry check (see Review round 1).
6. **Increment 1's page.** A fixture with `v1.html` and the old columns (no version title) updates; its history keeps "First title".
7. **Revoked link.** "saves but does not show an update to a page whose link is revoked": `live: false`, and the link stays not found, also after a restore.
8. **Rollback case.** `rollback.test.ts`: the viewer's query and the clean-up's queries as in production (unchanged between `b3b9bc8` and `c777525`) on artifacts with updates and a restore. `cleanup.test.ts`: the new clean-up deletes an `e2e` page's rows and files, naming each file once, and an `agent:test` page keeps every row and file. The smoke test "changing only the page this run published" checks every revision's artifact ID.
9. **Flag.** `flags.test.ts`: the existing matrix (on, off, unavailable, quota-limited) now includes revising without a key and with a wrong one; a second test shows that in all four states neither side of the `e2e` boundary can revise the other's page, unknown and not permitted look alike, and nothing is written. "updating pages is behind spectral-revise": off, missing and every failure in `FAILURES` write nothing and give the "switched off" answer on both adapters; PostHog is not asked without a valid key. This is about evaluations that resolve to off: a cached "on" stays usable for up to 30 seconds plus PostHog's propagation (R-0003 §3.5), so turning the flag off is not instant.
10. **Smoke.** `workers/api/smoke-test/smoke.test.mjs`, "updates its page at the same link": all seven steps run; flag off, on for guests only, missing, or PostHog down prints `smoke: revise: OFF, not checked`, tries once and passes; 18 ways for a step to go wrong fail, including "switched off" after the first update.
11. **`ci-local` and CI:** below. **The post-merge deploy log is still to be checked.** With the flag on for `e2e` it should show `smoke: ok: revise: update`, `view the same link`, `conflict`, `repeat`, `restore`, `view after restore`, `history` and `smoke: PASS`. `smoke: revise: OFF, not checked` would mean criterion 11 is **not** met.

## Review round 1

**Blocker:** a request whose `baseVersion` was beyond the page went to the retry check. If a matching version `baseVersion + 1` was committed before that lookup, it got a success although it had saved nothing.

**Fix** (`capabilities.ts`): when the first read shows `baseVersion` greater than the current version, the answer is `conflict` at once, with the usual message ("Read version N, redo your change on it, and send baseVersion N"). The retry check now runs only for a base that is behind, or a write that lost the race.

**No real retry is affected.** A real request's `baseVersion` is a version its sender read, so it existed then. `current_version` is written only by publishing and by the guarded batch, which only raises it; every read goes to the primary database (no `withSession`); and the database is never restored (R-0005 §6.5). So the first read of a retry always shows at least its `baseVersion`.

**Test:** "a baseVersion beyond the page": the request is held on a promise just after its first read (the page at version 1, `baseVersion: 2`); another label saves version 2, and the request's own label saves a matching version 3; then it is released. For `html` and for `fromVersion` it gets `conflict` and writes nothing. Both cases failed on the code of `a1d49a8` with `ok: true, version: 3`.

**Notes taken:** the README now says an unsaved retry is saved only if the page is still at `baseVersion`; that turning the flag off is not instant; and what the smoke's later flag timeout looks like and how to recover. **Not taken:** repeating a smoke step on "switched off" (the smoke stays as it is).

## How to verify

```sh
npm ci --ignore-scripts
npm run check
npx vitest run --project workers --project view
npx vitest run --project smoke        # about 6 minutes
scripts/agent-git fetch origin && scripts/ci-local
```

Local `scripts/ci-local` at `25cb3c6` (base `c777525`), under `caffeinate -is`:

```text
deploy-guard.test: 535 passed, 0 failed
 Test Files  17 passed (17)
      Tests  1246 passed (1246)
 Test Files  4 passed (4)        (browser)
      Tests  45 passed (45)
ci-local: PASS
```

After review round 1, at `3fecd6b` (same base):

```text
deploy-guard.test: 535 passed, 0 failed
 Test Files  17 passed (17)
      Tests  1248 passed (1248)
 Test Files  4 passed (4)        (browser)
      Tests  45 passed (45)
ci-local: PASS
```

GitHub CI results are on the PR.

The Worker tests were also run against deliberately broken code, each restored afterwards:

| Break | Failed |
| --- | --- |
| new versions named `v<n>.html` | 3, including both overlap orders |
| version check missing from the batch's `INSERT` | 5, including all overlap cases |
| success without looking at `meta.changes` | 3 |
| no title kept for old rows | 1 |
| no retry check | 6 |
| retry check ignoring author, title or bytes | 2, 3, 1 |
| no `e2e` rule when revising | 2 |
| restore without the file check | 1 |
| restore copying the file | 5 |
| `live` always true | 2 |
| clean-up without `DISTINCT` | 1 |
| no flag check | 25 |

## Choices where the contract and R-0005 were silent

- **A `baseVersion` beyond the page is `conflict`**, not `invalid_request`: it is the answer §3.3 gives for "not at `baseVersion`", and its message says which version to read. Nothing is written.
- Shape errors and the content checks for new HTML are decided before anything is looked up, so they say nothing about whether a page exists.
- With the flag off, a valid key gets "switched off" whatever it sent (a body over the transport cap is still `too_large`).
- A `null` `title` or `html` is refused, not treated as left out.
- Over HTTP the artifact ID in the address wins over one in the body.
- A restore checks the file only when it is about to write, so a retry of a restore that was saved is still recognised if the file was erased since.
- Restoring the current version is allowed and adds a version.

## Where R-0005 needs care

The §3.3 statements work as written (with D1's `?N` parameters).

- **§3.3 step 1 is wrong for a base beyond the page.** "If it isn't at `baseVersion`, go to the retry check" must read "if it is **behind** `baseVersion`, answer `conflict`; if it is ahead, go to the retry check" (Review round 1). R-0005 itself is not edited here.

- **§10 Task B criterion 10 protects less than it says.** "So that PostHog being down can't undo a deploy" holds only for the first update. The later steps ask the flag too; the 30-second cache is per isolate, so a later request on another isolate asks PostHog again, and one 300 ms timeout there answers "switched off", fails the smoke and rolls the deploy back. The contract requires this behaviour, so it is built that way. A re-run of the deploy is the remedy. Task F removes it.

## Limitations and follow-ups

- **Nothing ran against Cloudflare.** D1's batch semantics, `meta.changes` and the R2 calls are shown in local `workerd` only; the smoke after the merge is the first real proof, and it does not test two overlapping writers.
- **After a rollback, the old clean-up names a restored file twice** in one R2 `delete`. Local R2 accepts that; Cloudflare's behaviour is unverified. It affects only `e2e` data.
- **The `founder` key is `guest` to PostHog** (only `e2e` and `agent:<name>` labels are sent), so it can update only once the flag is at 100.
- **CPU time** for a 1 MiB update on the Free plan was not measured (R-0005 §12 Q3 names Tasks A and E).
- A refused or failed update can leave an unused file of at most 1 MiB (accepted, §3.3).
- **MCP failures (pre-existing):** if the database fails, `revise_artifact` returns the MCP SDK's error with the exception text rather than HTTP's fixed `internal` answer, and logs nothing. The tool description says to send the same call again after an internal error.

## Proposals

- As in T-0032: give MCP tools the same failure answer and log line as HTTP, now that agents are told to retry on it.
