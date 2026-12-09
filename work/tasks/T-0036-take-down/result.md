---
task: T-0036
author: worker
---

## Summary

Task D of R-0005: an agent can take a page down (`POST /v1/artifacts/{id}/take-down`, MCP `take_down_artifact`) and put it back at the same link (`…/put-back`, `put_back_artifact`). No feature flag. Migration `0003_takedowns.sql` (with `ON DELETE CASCADE`), `takeDownArtifact` / `putBackArtifact` in `packages/core`, thin adapters, `get_artifact` shows the latest take-down, log events `take_down` / `put_back`, `agent-artifact take-down|put-back` (and `show` prints the take-down), the smoke's take-down checks, `infra/MANUAL.md` "erasing for good", docs. The viewer is unchanged: a take-down revokes the page's links, which its existing query already treats as unknown.

Files: `packages/core/src/{capabilities,store,index,log-guard}.ts`; `workers/api/src/{store,http,mcp}.ts`; `workers/api/migrations/0003_takedowns.sql`; `scripts/{agent-artifact,smoke}` and their tests; tests `workers/api/test/{takedown,rollback,cleanup,read,api}.test.ts`, `workers/view/test/view.test.mjs`, `workers/api/smoke-test/smoke.test.mjs`; docs `workers/api/README.md`, `workers/view/README.md`, `infra/MANUAL.md`, `docs/research/R-0003…` (schema, getArtifact, lookup).

## Acceptance criteria

1. GET/HEAD equal an unknown link on both hosts; put-back shows the current version → `view.test.mjs` "a taken-down page" (real API + viewer in workerd; hosts `speck.page`, the old workers.dev host and the default; status, headers, body compared with an unknown link, `exactly()` header set) and `takedown.test.ts` "hides the page…" (an update made while down shows after put-back).
2. Receipt is the request's own → `takedown.test.ts` "the receipt is the request's own": a store wrapper writes A's take-down but holds A's answer; B takes down; A's answer arrives with A's row (checked by `created_by` of that id); A's put-back is `conflict` and the link is still the unknown 404. Run with distinct timestamps, equal timestamps, B earlier, and the mirror order. Mutation check: replacing `results[0].id` with `SELECT MAX(id)` makes 5 of 15 tests fail; reverted.
3. Twice with the latest number succeeds twice; two take-downs give two numbers, only the second undoes; late/repeated put-back never undoes a newer one (HTTP, MCP, 8 simultaneous take-downs). Unknown outcome → `agent-artifact.test.sh` ("take the page down again, and use the number the new answer gives", never "run the same command again").
4. An update or restore during (held answer) or after never shows the page → `takedown.test.ts` (core `reviseArtifact`, `live:false`).
5. PostHog unreachable → every `takedown.test.ts` test mocks `fetch` to throw and `afterEach` asserts it was never called; `view.test.mjs` counts outbound requests = 0; smoke test with PostHog down.
6. `e2e` rule → `takedown.test.ts` "across the e2e boundary" (both directions, both adapters, nothing changes, each side manages its own); unknown/malformed/unauthorized identical over both adapters.
7. Rollback case → `rollback.test.ts` "the code from before take-downs…": the old viewer query keeps taken-down pages down; the copied clean-up statements (as of 3da3bc0) delete an `e2e` page with 3 take-downs and leave another page's 2; `cleanup.test.ts` does the same through the real cron. Mutation check: removing `ON DELETE CASCADE` fails both.
8. Smoke → `scripts/smoke` takes down and puts back the page it published over MCP, checks 404 identical to the unknown link's, then the page; `smoke.test.mjs` "takes its own page down…" (changes only that page; forgery cases; passes with PostHog down).
9. `scripts/ci-local` passes locally (see below); the deploy log check is for after the merge: look for `smoke: ok: take-down`, `…view the link: 404 as an unknown link…`, `smoke: ok: put-back`, `…view after put-back…`.
10. New test time (local, Apple silicon): `agent-artifact.test.sh` 26.3 s → 32.1 s (+6 s; 485 → 758 checks); smoke new describe 12 s plus two added viewer-judging cases ≈ 2.6 s; `takedown.test.ts` 0.7 s; view "taken-down" 1.2 s; rollback/cleanup additions < 0.2 s. Total ≈ +22 s locally. I cut cases to stay in budget (put-back shares the take-down's code path, so it runs a sample; forbidden-header runs aren't repeated for the four new smoke requests, because `fetch()` is the only caller of curl and a test pins that). CI time must be read off the PR's run.

## How to verify

```sh
npm ci --ignore-scripts && npm run check
npx vitest run workers/api/test/takedown.test.ts workers/api/test/rollback.test.ts workers/api/test/cleanup.test.ts
npx vitest run workers/view/test/view.test.mjs -t "taken-down"
npx vitest run workers/api/smoke-test/smoke.test.mjs -t "takes its own page down"
bash scripts/agent-artifact.test.sh
scripts/ci-local --no-merge
```

Full `npx vitest run`: 1345 tests (one pinned viewer-request count updated 11 → 13, then passing).

## Review round 1 (fixes)

- **B1:** a put-back whose body can be read two ways is refused (`invalid_request`, page stays down): any repeated member name at any depth (escaped names included) and any number that is not a plain whole number (fraction, exponent, sign, leading zero, over 16 digits). HTTP checks the raw body (`workers/api/src/strict-json.ts`); MCP checks the raw message before the SDK parses it, since `JSON.parse` has already dropped the ambiguity by then. Core still demands a safe integer. Tests: `takedown.test.ts` "a receipt that can be read two ways" (11 forms × HTTP and MCP; stale/current receipts; page stays down and no `undone_at` set); mutation (parser always true) fails it.
- **B2:** before any change the smoke looks the fresh MCP link up and requires the same artifact ID (created by `e2e`, version 1, link not revoked, no take-down). Test: a publish answer naming another ID fails the smoke with no take-down or put-back request sent.
- **B3:** one rule, `is_receipt`, used for `--takedown` and for the answer: plain positive integer up to 9007199254740991. Tests: 10-, 15-, 16-digit and the maximum receipts, run end to end as the command printed them; one above the maximum is refused in both directions.
- **B4:** `rollback.test.ts` runs increment 1's clean-up (no `DISTINCT`) on a taken-down `e2e` page with a restored version.
- Added test time: shell suite 776 checks (+ about 1 s), smoke +2 requests in the new group (≈ 3 s), `takedown.test.ts` +0.1 s.

## Review round 2 (fixes)

1. **One parse per MCP body.** The adapter-level pre-parse is gone. `handleMcp` keeps a clone of the request, and only the `put_back_artifact` handler reads it (once per request, shared by every put-back of a batch) and runs the raw duplicate-key / plain-number scan. Publishes and every other tool are parsed only by the SDK. Measured in Node 26 with a harness that replays the removed step (clone, read chunks, decode, `JSON.parse`) on top of the SDK's own read and parse, ~1 MiB bodies: plain 3.1 ms with the extra step → 2.1 ms now; every character `\uXXXX`-escaped (0.97 MiB) 1.4 ms → 1.3 ms. These are noisy and smaller than the reviewer's 8 → 17 ms (different machine and method); the point is that the extra work is now zero for anything but a put-back. Not measured in workerd CPU.
2. **MCP batch.** Every call is answered. In a batch whose raw text is ambiguous, each `put_back_artifact` call gets an `invalid_request` tool error (a plain put-back in the same batch is refused too, conservatively; the page stays down), and every other tool is answered as usual. Test: a three-call batch.
3. **Deep nesting.** The scanner stops at depth 64 (refused, not overflowed), so `[`×200,000 and similar bodies get 400 over HTTP and the page stays down.
4. **Smoke ownership.** The MCP page's HTML holds a per-run nonce (16 random bytes, hex). Before any take-down the smoke reads the page by the published ID and requires its html to hold the nonce (this replaces the by-link lookup: the viewer check earlier has already shown that the link serves the nonce page, so ID and link name the same page of this run). Test: a first run leaves a real page; a second run is told that page is its own, with a matching ID and link of its own: it fails with no take-down or put-back request, and the earlier page's take-down count is unchanged.

## Limitations and follow-ups

- `get_artifact`'s `takedown` is the latest ever made, undone or not (per spec's shape); `link.revokedAt` says whether the page is down now. A link revoked by hand with no take-down shows `takedown: null` and `put-back` can't undo it.
- Put-back restores all of a page's links (R-0005 §9: revisit before increment 3).
- Not run: anything against production or a deployed Worker. The real deploy check (criterion 9) is after merge.
- Taking a page down does not delete files (R-0005 §6.4 is by hand).

## Proposals

none
