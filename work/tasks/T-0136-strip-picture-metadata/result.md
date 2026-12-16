# T-0136 result: a picture made small keeps no location data

## What changed
- `packages/core/src/jpeg.ts` (new, exported from `packages/core/src/index.ts`): `stripJpegMetadata(bytes)`. Pure, no dependency, never throws. Walks the segments up to the start of scan. Dropped: APP1 (Exif, XMP), APP13 (IPTC), every other APPn except APP0 (JFIF), APP2 (ICC) and APP14 (Adobe), and COM. Kept: those three, every non-APPn segment, and everything from the start of scan on, byte for byte. If the dropped Exif held Orientation (0x0112 in IFD0, a SHORT) of 2 to 8 (either byte order), one minimal 34-byte Exif segment holding only that tag is written (after JFIF when that comes first). Anything it cannot walk (wrong start, length under 2 or past the end, EOI or restart before the scan, no scan) or nothing to remove: the same array comes back.
- `packages/core/src/capabilities.ts`: in `shrunk()`, every JPEG the shrinker returns goes through the strip before it is stored (so it covers any shrinker, and covers the PNG-to-JPEG retry). The adapter stays thin.
- Comments and docs no longer claim Cloudflare discards the metadata: `workers/api/src/images.ts`, `packages/core/src/store.ts` (port comment), `workers/api/README.md` (two paragraphs), `infra/MANUAL.md` (one new bullet), `scripts/smoke` (comments and the failure/warning wording of the "small photo" step).
- Contract line 4 set to `status: in-review`.

## Tests
- `workers/api/test/jpeg-strip.test.ts` (new, 23 tests, both GPS fixtures): GPS marks gone, frame segment identical, scan bytes identical, other segments identical; orientation 6, 8 (little-endian) and 2 in gives exactly that one minimal Exif out and the GPS pointer is gone; orientation 1, 9 or no Exif gives no Exif; XMP, IPTC and comments dropped, ICC and Adobe kept; truncations at 7 lengths unchanged; garbage, PNG, zero/one/overlong length, EOI before scan, no scan, nothing to strip: same array. Fixtures are read as Vite `?inline` data (workerd has no file system); `workers/api/test/jpg.d.ts` types that import.
- `workers/api/test/images.test.ts`: one test (HTTP and MCP) with a stand-in shrinker that returns the small GPS fixture: the stored (served) bytes hold no GPS and no Exif, are smaller, row size and sha256 match them, scan bytes equal.
- Results: `npm run check` clean; `npx vitest run --project workers` 48 files, 1304 tests passed; `npx vitest run --project smoke --testTimeout=400000` 202 passed; `scripts/deploy-guard .` ok; `shellcheck scripts/smoke` clean; `scripts/work-check lint` ok after this file.
- No test calls Cloudflare Images.

## Smoke
"Made small" step untouched and still judging (the GPS marks must be absent). "Small photo" step: left reporting, still a failure only with `SMOKE_EXPECT_IMAGE_SHRINK=1`; I did not make it judge unconditionally because when Images does not answer the picture is stored as sent and still holds GPS. Only the wording changed.

## What the shrinker can return besides JPEG
`ImageShrinker` is asked for `image/jpeg` or `image/png` only, and the capability rejects any output whose signature is not the asked format, so the only other output is a PNG. A PNG can carry metadata in principle (eXIf, iTXt/tEXt chunks, XMP); this task did not strip PNG (contract: JPEG; I did not check Cloudflare's documentation for PNG behaviour from here, and production showed nothing about PNG). The code comments say so. Suggestion: a PNG chunk strip as a follow-up if the founder wants it.

## Not done / decisions for the founder
- **A JPEG stored as sent can still carry GPS.** Yes: when Images is off or does not answer (allowance used, error), a picture up to 500,000 bytes is stored byte for byte, so Exif GPS, XMP and IPTC stay and are public with the page. Same for a PNG. Decision: run the strip on as-sent JPEGs too (a one-line change in the capability; it keeps orientation and the picture drawing the same). Not changed here, per the contract.
- The "made small: not checked" smoke message still says "IMAGE_SHRINK is off" (asserted by a smoke test, unchanged).
