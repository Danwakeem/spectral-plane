---
task: T-0085
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 334c1be76256af9d3e2b73918d8ec6ce14ad5380
verdict: pass-with-notes
---

Reviewed `git diff origin/main...HEAD` (base `e52f8bd`), HEAD `fae29cc` (be0291b plus the commit that moves the smoke fixture to `workers/api/smoke-test/fixtures/`). I read the contract before result.md.

## Criteria

1. **Flag on, Images answering: large JPEG stored small; large PNG falls to JPEG; stored bytes counted. Met.** `workers/api/test/images.test.ts` ("a picture made small", over HTTP and MCP `add_image`) uses a double of the binding. It asserts the exact call (`{width:1600,height:1600,fit:"scale-down"}`, `{format:"image/jpeg",quality:80,background:"#ffffff"}`), that the stored row and the R2 bytes are the double's output, that the PNG retry goes PNG→JPEG with the first result as input, and that the account's `limit_bytes` counts the small result. Through the real Worker with Miniflare's sharp simulator, the smoke test turns the 4000×3000 fixture into 1600×1200, under 500,000 bytes, with no GPS (`smoke.test.mjs` "passes when the picture comes back small…").
2. **Flag off, or Images failing: today's 500,000 rule. Met.** In `capabilities.ts:886-933`, `shrunk()` returns null on a rejection, an empty body, or bytes that don't start with the signature of the type asked for, and then the original is stored only if it is at most 500,000 bytes. The cap passed to `imageOf` is 500,000 unless a shrinker is present, and `images.ts` passes a shrinker only when the key is valid, `env.IMAGES` exists and the flag is on, so a failing shrinker can never store bytes today's rule refuses. Every failure path returns `too_large` (413), never a 5xx: the shrinker's `try/catch` also covers a throw from `.response()`/`arrayBuffer()`. Tests cover 9422, HTML bytes, the wrong type, empty, a failure only on the second call, no binding, and PostHog down. Existing tests: only `api.test.ts` (tool list: `add_image` at the old index, `add_preview_image` appended) and `limits.test.ts` (the `ACCOUNT_LIMITS` equality gains two keys) changed. Nothing was weakened. The flag-off `too_large` message gained ": make it smaller yourself (…)", as the contract asks.
3. **31st on a page, 101st in a day → `limit_reached`. Met.** `guardSql` (`workers/api/src/store.ts`) adds `pagePictures` and `dayPictures` to `all`, inside the INSERT that writes the row. Tested over HTTP and MCP, for both `add_image` and `add_preview_image` (same handler, so neither name gets around the limits). Yesterday's pictures don't count. With the flag on, the check runs before Images is asked (an early `breach` with `bytes: 0`, then the real guard in the write). House keys and `e2e` get `writeGuard → null`, unchanged.
4. **`add_preview_image` unchanged for old callers; `add_image` documented. Met.** Same input schema, same handler, same `{imageUrl}` output. Its description text changed (it now says "The first name of add_image; …"). `tools/list`, `LOOK_WORDS`, both READMEs and `infra/MANUAL.md` name `add_image`.
5. **Suites, deploy-guard, lint, "Before the merge". Met.** Results below. All three questions are answered. Each claim is marked read or inferred, and none is overstated (I checked them, below).

## Adversarial checks

- **What `/i/` serves.** In both paths the stored `contentType` is derived from the stored bytes: from `imageOf`'s signature check when stored as sent, and from `startsAs(out, format)` when shrunk. Nothing comes from the caller. A GIF or an `<svg` is refused `invalid_request` before Images is asked (tested). The viewer is unchanged: `image/png|jpeg`, `nosniff`, `no-store`.
- **3,000,000 cap.** HTTP and MCP both go through `imageOf`. The base64 string length is checked before decoding, for every key. The body itself is still buffered up to the existing `MAX_BODY_BYTES` (6 MiB + 64 KiB, unchanged), and 3 MB as base64 fits inside it, as R-0014 §3 planned.
- **Authorization.** Only the capability authorizes (`actableState`/`mayActOn` before any Images call; tested with a wrong key, no key, another key's page and a bad id: `calls` stays empty). `packages/core` has no Cloudflare types: `ImageShrinker` is a plain port, and `ImagesBinding` appears only in `workers/api/src`.
- **Out of scope untouched.** No changes in `.github/`, `.tf`, frozen look files, `AGENTS.md`, `opencode.jsonc` or `.opencode/`. `wrangler.jsonc` adds only `"images": {"binding": "IMAGES"}`. No `setTimeout`/`setInterval` in the product diff.
- **Smoke step.** Flag off prints "not checked" and passes (tested). `SMOKE_EXPECT_IMAGE_SHRINK=1` turns that into a failure (tested). Five failing cases (too large in pixels, over 500,000 bytes, PNG type, GPS present, unexpected status) all fail. With the flag on, it really reads the SOF dimensions, the size, and the fixture's GPS rationals in both byte orders. The fixture path after the move (`$(dirname "$0")/../workers/...`) works in `deploy.yml`, which does a full checkout.
- **Cloudflare docs (fetched, treated as data).** images/transform-images/bindings says "The Images binding is enabled on a per-Worker basis". It names no permission and no subscription step. images/pricing says the Free plan is the default, that after 5,000 "new transformations will return a 9422 error", and "You will not be charged for exceeding the limits in the Free plan". The result reports these accurately. images/optimization/features says the `metadata` default is `copyright`, which discards GPS, and **"The Images binding does not expose this parameter."** The result's "inferred, not read" for the binding's default is honest. The binding page documents output options `format`, `quality` and `anim`, but `background` only for the local simulator. `@cloudflare/workers-types` does type `ImageOutputOptions.background`, and the result already notes that a 9432 rejection would fall back.

## Alignment

The work serves INIT-003 and R-0014 §3, §4 and §8 task 3. AP-009 holds: the rule is only in `addImage`. AP-003: one kind of picture, one address. AP-025: nothing deployed, no flag created. Review correction 3 is carried: time printed and not judged, the location warning kept for the fallback path, and the second transformation counted (`infra/MANUAL.md`, README).

## Follow-up commit 334c1be (after this review)

I read `git diff fae29cc..334c1be`. It touches only `scripts/smoke`, `workers/api/smoke-test/smoke.test.mjs`, a new 11 KB fixture `small-photo-with-gps-800x600.jpg`, one README line and result.md. There is no product code and no existing assertion was changed (the one edit to an existing test adds an expectation).

- **Suggestion 1, addressed.** The photo add uses `fetch`, not `request`. No answer or a 5xx prints "not judged (… status N)" and passes, and fails only with `SMOKE_EXPECT_IMAGE_SHRINK=1`.
- **Suggestion 2, addressed.** A small JPEG with GPS is checked. It runs only in the success branch (flag on, large photo stored). It warns without failing, unless `SMOKE_EXPECT_IMAGE_SHRINK=1`. result.md and the README say the code itself removes no metadata from a small JPEG, which is accurate.
- **Flag off cannot fail a deploy:** the large photo gets the 413 "make it smaller yourself" answer, so the step prints "not checked" twice and the small-photo request is never sent. A no-answer or 5xx is also "not judged". Only a real regression fails, such as another 4xx or a 2xx without a valid image.
- At 334c1be: `shellcheck scripts/*` exit 0, no findings. `npx vitest run --project smoke`: 107 passed (107), with 5 new cases (5xx passes and fails as expected, small photo clean, warns, fails as expected).

## Results (run by me, at fae29cc unless noted)

```
npx tsc --noEmit -p .                 exit 0 (be0291b; the later commit touches no TS source)
npx vitest run --project workers      Tests 799 passed (799) (be0291b)
npx vitest run --project view         Test Files 13 passed; Tests 414 passed
npx vitest run --project smoke        Test Files 1 passed; Tests 102 passed (rerun at fae29cc)
npm run test:browser                  Test Files 14 passed; Tests 127 passed
scripts/deploy-guard                  deploy-guard: ok (2 wrangler config(s))
scripts/work-check lint               work-check: 82 task(s) ok
shellcheck scripts/*                  exit 0, no findings (fae29cc)
```

## Not verifiable without a deploy

- Whether `wrangler deploy` with an `images` binding succeeds on an account where Images was never opened, and whether the deploy token needs an extra permission. The docs are silent on both. If it fails, it fails at `wrangler deploy` before the new version is live (no migration in this PR), or in the smoke, and the rollback applies.
- Whether the real binding strips GPS by default (the docs say the binding doesn't expose `metadata`). It accepts `background`/`quality: 80` as typed. Its latency and the Worker's CPU for a 3 MB body.

## Blocking issues

None.

## Suggestions

Suggestions 1 and 2 are addressed in 334c1be (see above); the text is kept as originally written.

1. **(Addressed in 334c1be.) The photo step can still fail a deploy with the flag off** (`scripts/smoke:933-937`). Any answer that is not "413 + make it smaller yourself" goes to `want … 201` and dies. Examples: a Workers CPU-limit error (1102/503) on the ~3.4 MB request, or a gateway error. The "largest allowed" step at 500,000 bytes is deliberately not judged for exactly this CPU reason (R-0005 §12 Q3), and its last production run was `status 200 after 0.45 s`, which says nothing about a body seven times larger. A failure only rolls back, so production is not harmed. The cheap fix is to print 5xx answers of the add as "not judged". Otherwise the executive should expect that a red first deploy may come from this step, not from the binding.
2. **(Addressed in 334c1be: checked and warned on; whether production keeps GPS on a small JPEG is still unknown until the flag is on.) GPS when Images returns the source unchanged.** The features page says "When Images returns the source file unchanged, all embedded metadata … remains intact". A JPEG already within 1,600 px might be passed through. The smoke checks only a 4000 px photo, which is always resized. Either add a small (≤1,600 px) GPS fixture to the smoke after the flag is on, or keep the README's warning general.
3. **Flag on, a file of at most 500,000 bytes whose re-encode comes out over 500,000 bytes** (e.g. an already optimized PNG whose JPEG retry also stays over) is refused, though today's rule takes it. This follows R-0014 §3 literally. Storing the original when it was within 500,000 bytes would be kinder, but it keeps the location data.
4. There is no time bound on the Images call (FDN-027). Decide after the first production timings, as the result proposes.
5. `scripts/smoke` now uses `base64`, which is not POSIX. Accept it or replace it, as the result proposes.

## Is deploying the binding before the founder's dashboard check safe?

With the flag off, nothing calls Images: `images.ts` asks for the flag first, and the smoke's photo step is refused by the 500,000 rule before Images. So a deploy cannot make a transformation or a charge. On the Free plan, overage is refused (9422), not billed. The only charge risk is an account that already has an Images Paid subscription, and the founder's check covers that before the flag goes on. The remaining deploy risk is a failure at `wrangler deploy` (product not opened, or a missing permission) or suggestion 1. Both end in a failed or rolled-back deploy with production unchanged. Holding the merge for the dashboard check, as planned, is reasonable but not required for safety.
