---
id: T-0085
title: Pictures are made small when they are added (R-0014 task 3)
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017, AP-025]
risk: boundary
---

## Objective
An agent adds a photo of up to 3 MB and the page gets a web-sized picture, so nobody has to shrink files by hand. Founder decisions, 2026-12-14 and 2026-12-15 (FDN-053): **V2: a**, shrink at upload with the Cloudflare Images Worker binding on the Free plan, falling back to today's 500,000-byte rule; and "Yes, use Cloudflare Images." This is R-0014 §8 task 3.

Read `docs/research/R-0014-visuals-in-pages.md` §1, §3, §4, §5 (the tool's draft words) and §8 task 3; `work/tasks/T-0082-visuals-design/verification.md`, "Corrections the build contracts must carry", items 3 and 4, and its "could not verify" list. Read Cloudflare's own documentation for the Images binding before writing code, and mark in the result what you read and what you only inferred.

Start from `addPreviewImage` in `packages/core/src/capabilities.ts`, `workers/api/src/images.ts`, the store's image statements and `guardSql`, `ACCOUNT_LIMITS`, `workers/api/src/flags.ts`, `workers/api/wrangler.jsonc`, the image steps of `scripts/smoke`, and `scripts/deploy-guard`.

## Scope
- **The rule, in the capability (AP-009), exactly R-0014 §3:** accept PNG or JPEG, type read from the bytes, at most 3,000,000 bytes; fit inside 1,600 × 1,600 pixels, never enlarging; JPEG stays JPEG at quality 80, PNG stays PNG; a PNG result over 500,000 bytes is encoded once more as JPEG on white; still over is refused as too large, in words that say so. Store the result and count its bytes against the account. The stored picture carries no location data (set whatever option the binding needs; say what you read about its default).
- **Behind a new flag, off by default and failing closed** (`spectral-image-shrink`, with the existing flag helper): with the flag off, or when Images refuses or fails for any reason (allowance used up, product not enabled, an error, a timeout), behaviour is exactly today's: a file of at most 500,000 bytes is stored as sent, a larger one is refused with words that tell the agent to make it smaller itself. The feature never stops working and never bills. The executive turns the flag on after the founder's dashboard check; this task does not.
- **The storage port:** shrinking sits behind the core's ports as R2 and D1 do, so the capability stays free of Cloudflare types; workerd tests use a test double.
- **Limits (R-0014 §4):** at most 30 pictures on one page and 100 added by one account in a day, refused with `limit_reached`, held where the other limits are and enforced in the statement that writes. These apply with the flag on or off. `ACCOUNT_LIMITS` stays the one place the numbers are written.
- **Names:** `add_image` is the documented MCP tool and `addImage` the capability; `add_preview_image` keeps working unchanged for a caller that used it before (the same handler). The HTTP route does not change. Use R-0014 §5's draft words for the description, tuned and kept short, including: removing the `<img>` does not remove the picture; only add pictures the person has the right to publish (V5: a); if you cannot produce the file's bytes, do not invent them. Update `LOOK_WORDS` to name `add_image`.
- **The binding** in `workers/api/wrangler.jsonc`, accepted by `scripts/deploy-guard`. **Before you add it, find out from Cloudflare's documentation, and write under "Before the merge" in the result:** whether an account must enable or subscribe to Images before a Worker with the binding can deploy; whether the deploy token needs an extra permission; what a call returns when the product is not enabled or the free allowance is used up. If a deploy could fail on an account where Images was never opened, say so plainly: the executive holds the merge until the founder has checked the dashboard.
- **Review correction 3:** the smoke measures and prints how long a 2.5 MB upload takes on production ("not judged", as the largest-allowed step does); the README keeps its warning that a picture stored as sent (flag off or fallback) keeps its location data; note that the PNG-to-JPEG retry costs a second transformation.
- **Smoke:** with the flag on: a 2.5 MB, 4,000-pixel JPEG added over HTTP comes back from `/i/` at most 1,600 pixels a side and at most 500,000 bytes; a photo with GPS data comes back without it. With the flag off the step prints "not checked" and passes, so the first deploy cannot fail on it. One passing and one failing case in the smoke's tests.
- **Docs:** `workers/api/README.md` ("Preview images" becomes "Images"), `workers/view/README.md` where it describes `/i/`, and `infra/MANUAL.md`: the flag, the fallback, the free allowance (5,000 transformations a month, then refused, not billed, as read), and how to turn it off.
- Out: fetching a picture by address (task 4), HEIC, WebP, AVIF, SVG or GIF uploads, a `remove_image` capability, caching `/i/`, the viewer's policy, the look's frozen files, `.github/`, governance files, any `.tf` file. Never create a cloud resource, subscribe to a product or run a deploy (AP-025).

## Threat model
- What `/i/` serves is a boundary: still only PNG or JPEG, typed from the bytes, `nosniff`, `no-store`; with the flag on, the bytes stored are the encoder's output, never a format the caller chose.
- A caller cannot make us pay: Images is called at most twice for one upload, only after the caller's key, the page and the limits are checked; when the allowance is used up the fallback applies.
- A caller cannot fill storage or the day: 30 a page, 100 a day, and the account's 100 MB counts the stored bytes; a refused or failed upload leaves no file and no row.
- A huge or malformed picture (a decompression bomb, a truncated file, wrong magic bytes) is refused or falls back without an unhandled error; nothing about the picture or the Images answer is logged beyond the closed-set records.
- Take-down, put-back, suspension and the founder's reach cover pictures exactly as before; `add_preview_image` and `add_image` authorize identically (`mayActOn`).

## Acceptance criteria
1. With the flag on and Images answering (a test double in workerd): a large JPEG is stored at most 1,600 pixels a side and at most 500,000 bytes; a large PNG falls to JPEG when needed; the account's stored bytes count the small result.
2. With the flag off, and with Images failing while the flag is on: a 400,000-byte PNG is stored as sent and a 2 MB one is refused with words that say to make it smaller; nothing else changes from today and existing tests pass with no assertion weakened.
3. A 31st picture on one page and a 101st in a day are refused with `limit_reached`.
4. `add_preview_image` still works for a caller that used it before; `add_image` is the documented name in `tools/list`, the instructions and the READMEs.
5. `npx tsc --noEmit -p .`, the workers, view and smoke projects, `npm run test:browser`, `scripts/deploy-guard` and `scripts/work-check lint` pass; the result has a "Before the merge" section answering the three questions about the binding. After merge (the executive and the founder): the deploy succeeds with the flag off; the flag goes on after the founder's dashboard check; the smoke then proves the 2.5 MB picture and the GPS case on production.

## Budget / stopping condition
About 200 tool steps. Stop and report rather than widen: if the binding cannot be simulated or doubled in tests, if it would need a paid plan or a subscription call to work at all, if location data cannot be removed, or if the binding cannot be added without a deploy that fails on an account where Images is not enabled.
Review rounds: 1
