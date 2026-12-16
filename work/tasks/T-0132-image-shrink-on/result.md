# T-0132 result: making pictures small is on

## What changed
- `workers/api/src/images.ts`: `IMAGE_SHRINK = { on: true }` (comment rewritten: founder's check 2026-12-16, Free plan only, paid plan never activated, off is a one-line PR).
- Comments only: `workers/api/src/env.ts`, `packages/core/src/capabilities.ts`, `scripts/smoke` (header and photo-step comments), `workers/view/test/fixtures/shrink-api-entry.mjs`.
- Docs: `workers/api/README.md` (Images section, "deliberately off" note now says it is on, smoke paragraph), `infra/MANUAL.md` "Cloudflare Images" (switch is the code constant, no PostHog flag; founder's check and date; never press "Activate Cloudflare Images & Stream"; off is a one-line PR; how to read the smoke output).
- MCP/tool descriptions already say up to 3 MB is accepted and made smaller: unchanged. `scripts/smoke` requirements, `deploy.yml` (`SMOKE_EXPECT_IMAGE_SHRINK` unset), binding, wrangler, deploy-guard: untouched.

## Tests changed and why
- `workers/api/test/images.test.ts`: the file reset `IMAGE_SHRINK.on` to false after each test and turned it on in the shrinking tests. It now resets to the default (true); the shrinking tests no longer set it, so they run on the default configuration (criterion 1: a 2.9 MB photo goes to the stand-in with 1,600-pixel scale-down and is stored at the stand-in's size; failing/absent Images gives today's behaviour, tested). The "with shrinking off" block sets it to false itself.
- `workers/api/smoke-test/smoke.test.mjs`: one test title reworded (no Images binding, not "shrinking off, as in the product"). No assertion changed.
- No test calls the real Images service (stand-in only; the smoke test uses the Miniflare simulator, as before).

## Checks (criterion 3), all pass
`npm run check`; `npx vitest run --project workers` (47 files, 1279 tests); `npx vitest run --project smoke --testTimeout=400000` (202 tests); `scripts/deploy-guard .` (ok); `shellcheck scripts/*` (clean); `scripts/work-check lint` (127 tasks ok).

## Reading the deploy's smoke output
- Images answered: `smoke: ok: image: made small: …` (and `smoke: image: small photo: …` says whether GPS survived on an already-small JPEG).
- Images did not answer (e.g. product not activated): `smoke: image: made small: not checked (the photo was refused as before: IMAGE_SHRINK is off, or Images did not answer)` then `smoke: image: small photo: not checked`. The deploy passes; pictures are stored as sent up to 500,000 bytes. The message's "IMAGE_SHRINK is off" wording is now stale, left unchanged because a smoke test asserts it (suggestion: reword later).
- Either way: `smoke: image: … took N ms, not judged`. A 5xx adding the photo prints `not judged`.

## Founder's step
None required. Do NOT press "Activate Cloudflare Images & Stream" (paid plan). If the smoke says "not checked", Images does not answer on the free default and pictures are stored as sent; decide whether anything more is wanted.

## Founder proof (2026-12-16)
The founder had an agent in the Claude app add a picture over the limits (a 2,400 × 1,607 JPEG of 2.39 MB, by address) to a page. Checked on the public page: the stored picture is a JPEG of 1,600 × 1,071 and 233,099 bytes, with only JFIF, quantisation, frame and Huffman segments before the scan, no Exif, XMP or GPS, ending at the end marker. Shrinking and the metadata strip (T-0136, T-0137) work in production for a real picture.
