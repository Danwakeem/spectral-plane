---
task: T-0085
author: worker
---

## Summary

A picture of up to 3,000,000 bytes is now made small when it is added: fitted inside 1,600 x 1,600 pixels (never enlarged), JPEG at quality 80, PNG kept PNG, a PNG still over 500,000 bytes encoded once more as a JPEG on white, still over refused as `too_large`. The result is what is stored, and its bytes are what count against the account. All of it is behind the new flag `spectral-image-shrink` (off by default, failing closed, made with the existing flag helper). With the flag off, or whenever Images fails or answers wrongly, behaviour is exactly the earlier one (at most 500,000 bytes stored as sent; larger refused with words that tell the agent to make it smaller). Nothing in this task turns the flag on, creates a resource or deploys.

How it is built:
- `packages/core/src/store.ts`: a port `ImageShrinker` (no Cloudflare types), beside `ArtifactStore`. New `LimitName`s `pagePictures` and `dayPictures`; `WriteGuard.picture`.
- `packages/core/src/capabilities.ts`: `addImage` holds the whole rule (AP-009). `addPreviewImage` is the same function under its first name. `ACCOUNT_LIMITS` gains `picturesPerPage: 30` and `picturesPerDay: 100`. The limits are checked before Images is asked; Images is called at most twice per upload; what it returns is never taken on its word (it must be non-empty and start with the signature of the type asked for, else it counts as a failure and the fallback applies).
- `workers/api/src/images.ts`: fits the port on the `IMAGES` binding (`input(stream).transform({width: 1600, height: 1600, fit: "scale-down"}).output({format, quality, background: "#ffffff"})`) only while `spectral-image-shrink` is on (asked after the key and after `spectral-preview-images`) and the binding is present.
- `workers/api/src/store.ts`: `guardSql` counts pictures on the page and in the account's UTC day inside the statement that writes, beside the 100 MB.
- `workers/api/src/mcp.ts`: tool `add_image` (new description, from R-0014 §5), `add_preview_image` registered last with the same handler (so the list's other positions are unchanged). The HTTP route is unchanged.
- `workers/api/wrangler.jsonc`: `"images": {"binding": "IMAGES"}`. `scripts/deploy-guard` accepts it (no change to the script).
- `LOOK_WORDS` names `add_image` and says pictures from other sites are blocked.
- `scripts/smoke`: a photo step (below). New fixture `workers/api/smoke-test/fixtures/photo-with-gps-4000x3000.jpg` (220 KB, 4,000 x 3,000 pixels, with GPS data).
- Docs: `workers/api/README.md` ("Preview images" is now "Images"), `workers/view/README.md`, `infra/MANUAL.md` (new section "Cloudflare Images").

## Before the merge

What I read in Cloudflare's own documentation (fetched with the docs search, which returned nothing, then by fetching the pages; all treated as data) and what I inferred.

1. **Must the account enable or subscribe to Images before a Worker with the binding can deploy?** Not stated. READ: the binding "is enabled on a per-Worker basis" and "By default, all users are on the Images Free plan" (developers.cloudflare.com/images/transform-images/bindings/, /images/pricing/). The binding pages do not say whether the product must be opened in the dashboard first, and the transformations page's "enable for each zone or Worker" sentence is about the URL interface, not the binding. READ (troubleshooting, error 9432): "An account on the legacy Image Resizing subscription using the binding ... switch to the Images subscription in the dashboard." INFERRED: a deploy does not need the product opened (the binding is a per-Worker setting like R2's), and a call on an account where it is not open rejects at call time, which this code turns into the fallback. **NOT VERIFIED, and I could not verify it without deploying (AP-025): if a deploy could fail on an account where Images was never opened, it fails at the deploy, not at a call, and the rollback restores the earlier version. The executive holds the merge until the founder has checked in the dashboard that Images is on the Free plan with no payment method attached.**
2. **Does the deploy token need an extra permission?** Not stated. READ: none of the binding pages lists a permission. INFERRED: no extra one (the token holds Workers Editor on the two Workers and D1 Write, and a binding is part of a Worker's settings). If the deploy fails on a permission, the error will name it; `infra/MANUAL.md` says what to do.
3. **What does a call return when the product is not enabled, or the free allowance is used up?** READ: past 5,000 unique transformations a month on the Free plan, "new transformations will fail with an error code 9422" and "You will not be charged for exceeding the limits in the Free plan" (images/pricing); 9422 is "The usage limit was reached" (images/reference/troubleshooting). The binding's TypeScript types (`ImagesError` with a numeric `code`; `info` rejects with 9412 for a non-image) are read from `@cloudflare/workers-types`. The page for the binding names no error class and does not document the shape of the rejection. INFERRED: for the not-enabled case I found nothing; the code treats any rejection, any empty answer and any answer of another type the same way (fallback), so the shape does not matter. Used-up allowance and not-enabled therefore both end as today's rule.

Also read and used:
- Binding shape and API: `images: {binding: "IMAGES"}` in wrangler; `.input(stream)`, `.transform(...)`, `.output({format, quality, background?, anim?})`, `.response()`; "no default output format"; input up to 20 MB (images/transform-images/bindings/). The types confirm `fit: "scale-down"` and `output.background`.
- `fit=scale-down` "never upscales the image" and is the default; `quality` default 85 for JPEG; `background` default white (images/optimization/features).
- Billing: "When using the Images binding ... $0.50 for every 1,000 unique transformations" on the paid plan; `.info()` is not billed (images/pricing). Each call, including the PNG-to-JPEG retry, is a transformation (see "the PNG-to-JPEG retry" below).
- Local development and the vitest pool: "The Workers Vitest integration uses the offline version by default"; the offline simulator supports `.info()`, resizing, rotation (bindings page). In this repository the simulator is Miniflare's, backed by sharp (I read `node_modules/miniflare/dist/src/index.js`, `imagesLocalFetcher`).

**How location data is removed.** I set no metadata option, because the binding's `transform` type has none and an unknown key could make the call reject. READ (images/optimization/features, `metadata`): the default is `copyright`, which "keeps C2PA metadata and the EXIF copyright tag" and "discards all other EXIF, XMP, and IPTC-IIM metadata"; `none` discards all, `keep` keeps supported EXIF. That page is about the URL and fetch interface. INFERRED, not read: that the binding applies the same default. Consequences: (a) GPS is in EXIF and so should be discarded; (b) a photo that carries an EXIF copyright tag keeps that tag, which is not location data. **This is proven only on production** by the smoke's GPS check, which looks for the fixture's latitude values in the served bytes. Locally the simulator uses sharp, which writes no metadata unless asked, so local runs prove the pipeline and the check, not Cloudflare's behaviour. A picture stored as sent (flag off or fallback) keeps its location data; the README keeps that warning.

**The PNG-to-JPEG retry costs a second transformation.** One upload is one transformation, or two for a PNG still over 500,000 bytes after the first. On the Free plan 5,000 a month is therefore between 2,500 and 5,000 uploads.

## Acceptance criteria

1. Flag on, Images answering (test double in workerd). `workers/api/test/images.test.ts`, "a picture made small", over HTTP and over MCP `add_image`: a 2.9 MB JPEG is stored as the double's 300,000-byte JPEG, asked for 1,600 x 1,600 `scale-down`, quality 80; a PNG that comes back at 200,000 bytes stays a PNG in one call; one that comes back at 700,000 is re-encoded once as JPEG on white (`background: "#ffffff"`) and that is stored; a PNG still over as a JPEG and a JPEG still over are refused `too_large` with "still over 500000 bytes after it was made smaller", two calls and one call, nothing stored; the stored bytes counted for the account are the small result's (a limit that the large input would break and the small one fits). Also against real code: the smoke test below with Miniflare's simulator (sharp) turns the 2.5 MB, 4,000 x 3,000 fixture into 1,600 x 1,200 JPEG under 500,000 bytes through the real Worker.
2. Flag off, and Images failing with the flag on: `images.test.ts`, "with the flag off, Images is never asked" and the `it.each` over Images refusing with 9422, answering with HTML, answering with another type, answering empty, and failing only on the second call: a 400,000-byte PNG is stored as sent, a 2,000,000-byte one is `too_large` with "at most 500000 bytes: make it smaller yourself", nothing stored, and with the flag off Images is never called. All pre-existing tests pass; no assertion was weakened (see "Changes to existing tests").
3. `images.test.ts`, "pictures on a page and in a day": the 31st picture on a page and the 101st in an account's UTC day are `limit_reached` with the limit named, over HTTP and MCP, nothing stored; another page and another account are unaffected; yesterday's do not count; the check runs before Images is asked even with the flag on.
4. `add_preview_image` is exercised by the unchanged pre-existing tests (`images.test.ts` MCP cases, `limits.test.ts`, `accounts.test.ts`); a new test shows `add_image` and `add_preview_image` answer alike for every key (`mayActOn`); `api.test.ts` lists `add_image` at the old position and `add_preview_image` last; the READMEs, the tool description and `LOOK_WORDS` name `add_image`.
5. The suites, below. The post-merge items belong to the executive and the founder.

**Smoke.** With adding on, after the image checks: a 2.5 MB JPEG (4,000 x 3,000 with GPS, padded with 35 comment segments, built by the script from the fixture) is added over HTTP. With the flag on: `/i/` must give a JPEG, at most 500,000 bytes, at most 1,600 a side, with none of the fixture's GPS values; it prints `smoke: ok: image: made small: …`. If the API refuses it as too large the step prints `smoke: image: made small: not checked …` and passes (flag off: the first deploy cannot fail on it); `SMOKE_EXPECT_IMAGE_SHRINK=1` turns that into a failure, for a run after the flag is on. Either way it prints how long the add took, not judged (review correction 3). Tests (`workers/api/smoke-test/smoke.test.mjs`, "a photo made small"): one passing case against a real Worker with the simulated binding and the flag on, the flag-off case ("not checked", PASS), the expect-flag failure, and five failing cases (the photo returned large, over 500,000 bytes, served as PNG, GPS present, an unexpected answer to the add). A "not checked" caused by Images failing (not only by the flag being off) looks the same: that is the cost of "the feature never stops working".

## How to verify

```
npm ci
npx tsc --noEmit -p .
npx vitest run --project workers
npx vitest run --project view
npx vitest run --project smoke
npm run test:browser
scripts/deploy-guard
scripts/work-check lint
shellcheck scripts/smoke
```

## Results (run in this worktree, 2026-12-15)

```
npx tsc --noEmit -p .                      (no output, exit 0)
npx vitest run --project workers           Test Files 25 passed (25); Tests 799 passed (799)
npx vitest run --project view              Test Files 13 passed (13); Tests 414 passed (414)
npx vitest run --project smoke             Test Files 1 passed (1); Tests 102 passed (102)
npm run test:browser                       Test Files 14 passed (14); Tests 127 passed (127)
scripts/deploy-guard                       deploy-guard: ok (2 wrangler config(s))
scripts/work-check lint                    work-check: 82 task(s) ok
shellcheck scripts/smoke                   no findings
```
`scripts/deploy-guard` itself was not changed, so `scripts/deploy-guard.test.sh` was not run. The browser stack did not report "Address already in use". Not run: anything against the real Images service, Cloudflare or production (AP-025).

## Limitations and follow-ups

- Not verified against the real Images service (AP-025): the binding's metadata default, whether `background: "#ffffff"` and `quality: 80` are accepted exactly so (9432 is the documented error for an invalid output, background or quality value; if so, JPEG shrinking falls back and the smoke on production will print "not checked"), the call's latency and CPU, the shape of a refusal, and whether a deploy needs Images opened. All are checked by the founder's dashboard check, the deploy and the smoke after the flag is on.
- No time bound on the Images call: the contract forbids a timer in product code. A slow call holds the upload; the Workers request limits are the only bound. See the proposal.
- The per-page and per-day picture limits bind keys of a person's account only, like the other account limits; the founder's house keys and `e2e` are not limited (the same `writeGuard` rule). The 3 MB size cap applies to everyone.
- `add_preview_image` is listed in `tools/list` beside `add_image` (last). A client sees two tools that do the same; its description says so.
- The photo step uses `base64` (not POSIX; present on the CI runners and macOS) because jq cannot encode binary. `AGENTS.md` allows only POSIX utilities, `git` and `jq` for tooling: this is a small deviation to accept or to change.
- `workers/api/test/state.test.ts` "keeps the last 1,000 changes" was not touched.

## Changes to existing tests (none weakened)

- `workers/api/test/api.test.ts`: the tool list names `add_image` where `add_preview_image` was and ends with `add_preview_image`.
- `workers/api/test/limits.test.ts`: the `ACCOUNT_LIMITS` equality adds the two new numbers.
- `workers/api/test/images.test.ts`: the PostHog stub answers `spectral-image-shrink` from its own variable (off unless a test sets it), so the existing cases still run with it off; existing cases are otherwise unchanged. (In `limits.test.ts` every flag is on, so the real local simulator is asked with 48-byte fake PNGs, rejects them, and the fallback keeps those tests' behaviour.)
- `workers/view/test/workers.mjs`: an `images` option adds the simulated binding to the API worker; off by default.
- `workers/api/smoke-test/smoke.test.mjs`: the PostHog stub also answers `spectral-image-shrink` (off unless given), a third worker with the binding and the flag on, and the test proxy drops the `expect` header that curl adds to bodies over 1 MB.

## Proposals

- **A time bound on the Images call** (not added: no timers in product code, FDN-027). If the call can hang, an `AbortSignal` is not supported by the binding; the proposal is to decide after the first production numbers from the smoke's printed time whether a bound is needed, and which mechanism (the binding has none documented).
- **A distinct smoke signal** for "flag on but Images failing" versus "flag off": today both print "not checked". A flag-state read in the smoke (the executive's `scripts/agent-flags`) in the post-merge check, or running `SMOKE_EXPECT_IMAGE_SHRINK=1 scripts/smoke` by hand after the flag is on, covers it.
- If the CPU time of a 3 MB upload on Workers Free is over 10 ms in production (read from the smoke's time and the Workers metrics), the fallback in T-0082's correction 3 is a lower accepted size; the constant is `MAX_IMAGE_UPLOAD_BYTES` in `packages/core/src/capabilities.ts`.
- Allow `base64` in tooling, or encode binary in the smoke another way.

## Change after CI (fixture moved)

CI's `shellcheck scripts/*` failed on the directory `scripts/smoke-fixtures`. The fixture now lives at `workers/api/smoke-test/fixtures/photo-with-gps-4000x3000.jpg`; `scripts/smoke`, `smoke.test.mjs` and the API README name the new path.

## After review

- **What the capability does with a small JPEG when the flag is on:** it is sent to the shrinker like every picture (`addImage` calls `shrunk` whenever a shrinker is present; there is no size or dimension shortcut), so it passes through Images once, as a JPEG at quality 80, and the result is stored. The code does not itself remove metadata. Whether Cloudflare re-encodes a JPEG already within 1,600 px and under 500,000 bytes, or returns it unchanged (which, per its docs, keeps all embedded metadata, GPS included), is not known: the binding has no `metadata` option and I read nothing that says. The README's location-data warning now says so.
- **Smoke, 5xx:** a 5xx or no answer to the 2.5 MB add is now "not judged" with the status and passes (the largest-allowed step's treatment); with `SMOKE_EXPECT_IMAGE_SHRINK=1` it fails. Tests added.
- **Smoke, small JPEG with GPS:** new fixture `workers/api/smoke-test/fixtures/small-photo-with-gps-800x600.jpg` (11 KB, same latitude values). With the flag on, after the large photo, it is added and served: "ok ... no GPS", or "WARNING: ... STILL HOLDS the GPS values", a FAILURE only with `SMOKE_EXPECT_IMAGE_SHRINK=1`; flag off or 5xx: "not checked". Tests added for all three outcomes.
- **Proposal (not done; behaviour unchanged):** if production shows a small JPEG keeps its GPS, always re-encode in the capability: for example ask the shrinker for a width one pixel under the picture's own, or re-encode a JPEG through PNG, or refuse a JPEG whose EXIF holds a GPS tag by scanning its APP1 segment before storing. The choice needs a measurement on production first.
