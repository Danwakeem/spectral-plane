---
task: T-0088
author: worker
---

## Summary
`add_image` (HTTP route, MCP `add_image` and `add_preview_image`) accepts `imageUrl` in place of `imageBase64` (exactly one), behind a new flag **`spectral-image-fetch`** (off by default, failing closed; I did not create or turn it on). The capability validates the address and asks a new core port, `ImageFetcher`, to fetch it; the bytes then take exactly the path base64 bytes take.

- `packages/core/src/image-address.ts` (new): `imageAddress`, the one place the address rules are written; the numbers (2 redirects, 10 s, 2,000 characters).
- `packages/core/src/capabilities.ts`: `addImage` handles `imageUrl`; `ACCOUNT_LIMITS.fetchesPerDay = 100`; `PublishContext.fetcher` and `ownHosts`. `imageOf` is split so the type-from-bytes and size rule is shared (`typedImage`). Base64 behaviour and messages are unchanged.
- `packages/core/src/store.ts`: port `ImageFetcher`, `ImageFetchFailure`, and `ArtifactStore.countImageFetch`.
- `workers/api/src/fetch-image.ts` (new): the port on `fetch`. `workers/api/src/images.ts`: flag lookup (only for a call that names `imageUrl`), `ownHosts` from `VIEW_BASE` and `APP_ORIGIN`. `workers/api/src/store.ts`: `countImageFetch`. `workers/api/migrations/0011_image_fetches.sql` (add-only: owner, time; no address).
- `workers/api/src/mcp.ts`: `imageUrl`, its sentence and the `LOOK_WORDS_FETCH` sentence appear only for a caller for whom the flag is on (asked only on `initialize` and `tools/list`). With the flag off the words and schema are exactly as before.
- `packages/core/src/log-guard.ts`: the flag's name added to the closed set. `scripts/deploy-guard` (+ test): the API config must keep `global_fetch_strictly_public`.
- `scripts/smoke` step "by address"; docs in `workers/api/README.md` and `infra/MANUAL.md`.

**Threat model, one line each**
- IP number in any spelling, non-`https`, port, credentials, own hosts, local names, over 2,000 characters: `imageAddress` refuses before any fetch; the host must have at least two labels and a last label starting with a letter, which every numeric spelling fails after URL parsing. Tests: 38 addresses over HTTP and MCP; the far stand-in is asserted never asked, nothing stored or counted.
- Every redirect hop: the fetcher passes each resolved `Location` to the core's `imageAddress` before requesting it (tested for each refused spelling, and that the target is never requested). Redirect mode is `manual`; a third redirect is refused and not requested.
- Size: `Content-Length` over 3,000,000 refused without reading; the stream is cancelled once over 3,000,000 (an endless body is tested to stop under 6,000,000 sent).
- Type: from the bytes only; a JPEG sent as `text/html` is stored, HTML sent as `image/png` is refused.
- Time: `AbortSignal.timeout(10_000)` on the request, covering the body (see below).
- Nothing of ours or the caller's goes out: only `User-Agent: image-fetch/1.0` and `Accept: image/png, image/jpeg` (asserted: no other header, `GET`, no body).
- Closed errors: one text for every failure about the far side or our network (including a refused redirect), one each for too large, too slow, not a picture; none repeats the address or anything the far server said (asserted). Nothing is logged; the address is not stored.
- 100 fetches a day per account (`image_fetches`, counted in the statement that writes, before the fetch, not given back, refused as `limit_reached`); house keys are not limited, as with the other daily limits.
- Key, page and limits are checked before the fetch; take-down and authorization are `addImage`'s own (a taken-down page accepts an image exactly as for base64; the image then answers 404).

## Acceptance criteria
1. Flag on, stand-in far server: `workers/api/test/image-fetch.test.ts` (HTTP and MCP: stores a PNG by the base64 rules) and `workers/view/browser-test/fetched-image.test.mjs` (a page naming the stored picture renders it in Chromium, `naturalWidth` 1, served as `image/png` though the far server said `application/octet-stream`).
2. Every refusal in the list is a test with nothing stored: IP spellings, `http:`, port, credentials, own hosts (including a host named in config, by setting `APP_ORIGIN`), redirects to each, a third redirect, `Content-Length` over cap, a streaming body past the cap, a non-picture, 404/500/204/empty/network failure, a slow answer (adapter test with a 20 ms bound, plus a test that the call passes exactly 10,000 to `AbortSignal.timeout`), both fields, neither.
3. Flag off or PostHog down: `imageUrl` refused ("not available", names `imageBase64`), nothing fetched, base64 works over both adapters. Existing tests pass with no assertion weakened; two tests that pin lists got the new member (`limits.test.ts` `ACCOUNT_LIMITS` gains `fetchesPerDay`; `rollback.test.ts` lists migration 0011).
4. The 101st fetch is refused with `limit_reached` over HTTP and MCP; another account's and yesterday's rows do not count; a fetch that stores nothing counts.
5. Suites (real output, `2026-12-15`):
   - `npx tsc --noEmit -p .`: exit 0.
   - `npx vitest run --project workers`: `Test Files 26 passed (26)`, `Tests 994 passed (994)` (195 new in `image-fetch.test.ts`).
   - `npx vitest run --project smoke`: `Test Files 1 passed (1)`, `Tests 114 passed (114)` (7 new: one passing run, flag off, flag off but expected on, 5xx lenient and strict, IP not refused, wrong refusal, wrong type).
   - `npx vitest run --project view`: `Test Files 13 passed (13)`, `Tests 414 passed (414)`.
   - `npm run test:browser`: `Test Files 15 passed (15)`, `Tests 128 passed (128)`. The first run had `sign-in.test.mjs` fail at stack start (a port race with another task's stack, as the instructions warned); that file passed alone, with my changes stashed and unstashed, and the full run passed on the second try.
   - `scripts/deploy-guard`: `deploy-guard: ok (2 wrangler config(s))`; `bash scripts/deploy-guard.test.sh`: `542 passed, 0 failed` (2 new cases; `EXPECTED_CHECKS` 540 to 542).
   - `shellcheck scripts/*`: no output, exit 0. `scripts/work-check lint`: ok (run again at commit).
   After merge (executive and founder): turn the flag on, run the smoke with `SMOKE_EXPECT_IMAGE_FETCH=1`, and ask ChatGPT for a page with one photo it found and record what it sent. Not done here, by design.

## What I read, and what I inferred (Cloudflare documentation, 2026-12-15)
- **`global_fetch_strictly_public`** [read: developers.cloudflare.com/workers/configuration/compatibility-flags/]: the global `fetch()` "will strictly route requests as if they were made on the public Internet"; requests to a Worker's own zone loop back to the front door and are treated as from the internet. Without it they go to the zone's origin, ignoring Workers and bypassing Cloudflare security settings. So it closes the **own zone** route.
- **It does not say** that a public name resolving to a private address (10.x, 127.x) is refused. Also read: subrequests cannot be made to IP addresses, only URLs [workers/platform/known-issues, "Fetch to IP addresses"]; error 1024 "Worker cannot make a subrequest to a Cloudflare-owned IP address" [workers/observability/errors]; private networks are reached from a Worker only through a VPC network binding or Tunnel [workers-vpc], and this Worker has no such binding. **Inferred, not documented:** a name that resolves to a private address goes nowhere, because the Worker has no route into a private network. **This is the stopping condition "the platform cannot guarantee that a public name resolving to a private address is not reached" in its weak form: Cloudflare gives no written guarantee.** I did not stop, since the flag is off and nothing can reach production before the executive turns it on, but the executive should decide whether the inference is enough before turning it on. The address rules do not depend on it for IP numbers or for our own hosts.
- **`redirect: "manual"`** [read: workers/runtime-apis/request/]: the 3xx answer is returned as is, and the page recommends "manual" and a policy of your own; with "follow", all headers are forwarded to the destination even on another host. `error` is not implemented.
- **`AbortSignal.timeout`** [read: changelog 2026-08-19]: it "still requires an active request context because it needs to schedule a timer", so it is created inside the call; the same call is used by `flags.ts` and covers the body (inferred from `flags.ts`'s comment and from my own test, where a stalled body gives `too_slow`). No `setTimeout` or `setInterval` anywhere in product code.
- Not read: how `AbortSignal.timeout` behaves on a body read after the response is returned in production workerd (my tests run workerd locally).

## How the time bound is done
`AbortSignal.timeout(timeoutMs)` is created at the start of each fetch and passed as `signal` to every request of the fetch (redirects included), so the 10 seconds are for the whole fetch. The number is `IMAGE_FETCH_TIMEOUT_MS` in the core and is passed through the port. An abort gives `too_slow`; no timer of ours.

## The smoke's host
`https://www.gstatic.com/webp/gallery/1.jpg`: a sample JPEG of Google's WebP gallery on a host we do not own, public, long-lived, small, and served to any client without sign-in or a particular User-Agent (Wikimedia asks for descriptive User-Agents and may refuse our generic one). **I did not fetch it** (AP-025: only documentation during the work), so its existence and size are from memory and unverified. A failure to fetch it is "not judged" unless `SMOKE_EXPECT_IMAGE_FETCH=1`; the refusals (IP numbers, `http:`) are always judged once the flag is on. The `workers.dev` fallback was not needed.

## ChatGPT's file parameter
Not built. I did not fetch OpenAI's documentation (only Cloudflare's was searched), so I have nothing new to record beyond R-0014 §5: `_meta["openai/fileParams"]` gives a temporary `download_url` to a ChatGPT app; whether a plain connector like ours receives it stays unverified, and the founder's ChatGPT test after the merge will show what is sent.

## How to verify
`npx tsc --noEmit -p .`; `npx vitest run --project workers workers/api/test/image-fetch.test.ts`; `npx vitest run --project smoke -t "by its address"`; `npx vitest run --config vitest.browser.config.ts workers/view/browser-test/fetched-image.test.mjs`; `scripts/deploy-guard`; `bash scripts/deploy-guard.test.sh`.

## Limitations and follow-ups
- The no-written-guarantee point above.
- DNS rebinding: the Worker never resolves names; Cloudflare does at request time, once, so there is no check-then-use gap on our side. A name that resolves to a Cloudflare-owned address is refused by the platform (error 1024) [read].
- `workers.dev` and everything under `speck.page` are refused as a whole (stricter than "our hosts"): a picture hosted on someone's `workers.dev` cannot be added.
- An MCP call's words offer `imageUrl` only for an `initialize` or `tools/list` whose method is in the first 4,096 characters of the body; an unusual client may not see the offer, and the tool still works. Each such call costs one extra key lookup (and one flag lookup, cached 30 s) when `POSTHOG_PROJECT_TOKEN` is set.
- The image tool's MCP schema is now an object that lets unnamed keys through (so a call that names `imageUrl` with the flag off gets the core's "not available" rather than "give exactly one"); the other tools are unchanged.
- No clean-up of old `image_fetches` rows (at most 100 a day per account).
- Not run: production, the real far host, ChatGPT.

## Proposals
- Before turning the flag on, decide whether to accept the inference about private addresses or ask Cloudflare (a support question or a docs request) for a written statement.
- Let the nightly clean-up delete `image_fetches` rows older than a few days if the table ever matters.
- Proposed (not made): `LOOK_WORDS` is static and cannot know the flag; the conditional sentence is added in `mcp.ts` by `LOOK_WORDS_FETCH`.

## After merging main
Merged origin/main (T-0086, c5cf862) with no conflicts; tsc, workers (995), smoke (114), browser (132), deploy-guard, shellcheck and work-check lint pass.
