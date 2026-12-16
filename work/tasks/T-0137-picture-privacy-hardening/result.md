# T-0137 result: picture metadata strip, the four gaps closed

## What changed
- `packages/core/src/jpeg.ts` (rewritten walk):
  - **N1 end of image.** After the start of scan the entropy-coded data is walked: the first `FF xx` where `xx` is not `00` (stuffed), not `D0` to `D7` (restart) and not `FF` (fill) is the next real marker. A table or another scan segment there is handled as before the first scan (APPn and COM dropped, the rest kept, scans copied byte for byte), so progressive and multi-scan files reach their true end. The output ends at the first real `FF D9`; everything after is cut. No end marker: input returned unchanged.
  - **N1 APP2.** Kept only when it starts `ICC_PROFILE\0`; MPF, FlashPix and others dropped.
  - **N2 APP0.** Kept only when it starts `JFIF\0` and is at least 16 long, rewritten to length 16 with thumbnail width and height 0 and no thumbnail bytes; JFXX and any other APP0 dropped.
  - **N3 orientation.** Read from the first APP1 that starts `Exif\0\0` (XMP first no longer hides it), before the first scan only.
- `packages/core/src/png.ts` (new, exported): **N4** `stripPngMetadata` keeps `IHDR PLTE tRNS IDAT IEND iCCP sRGB gAMA cHRM sBIT pHYs acTL fcTL fdAT` byte for byte (CRCs copied), drops the rest, stops at `IEND`. Unwalkable input (signature, length past the end, no IEND) or nothing to remove: same array; never throws.
- `shrunk()` in `capabilities.ts` runs the PNG strip where the JPEG strip runs.
- Docs and comments: `workers/api/README.md`, `workers/api/src/images.ts`, `packages/core/src/store.ts`, `jpeg.ts` header.

## Unchanged returns
Same array comes back for: not a JPEG/PNG, a length past the end, EOI or restart/TEM/SOI before the first scan, no scan, no end marker, hierarchical files (DHP/EXP), and anything with nothing to remove. Arithmetic-coded JPEGs are walked (same `FF 00` stuffing and markers), not refused.

## Tests
- `workers/api/test/picture-strip.test.ts` (new, 15 tests): second GPS image appended; hand-built progressive file with a comment and Exif between scans and a second image after; stuffed `FF00 D9`, restart markers and fill bytes inside scan data; no end marker, hierarchical, restart in header unchanged; clean file unchanged; MPF/FlashPix dropped and ICC kept; JFIF thumbnail removed (frame size unchanged) and JFXX dropped; short JFIF dropped; XMP-then-Exif orientation kept; Exif in a second image ignored; seeded fuzz (400 cuts and flips, JPEG and PNG, well under 2 s); PNG chunks dropped and kept chunks byte for byte; APNG kept; garbage and every truncation unchanged.
- `workers/api/test/jpeg-strip.test.ts`: one test adjusted ("nothing to take out" now has a clean JFIF and an end marker).
- `workers/api/test/images.test.ts`: one test through the capability (a PNG from the shrinker is stored without eXIf/tEXt and the trailing bytes; row size and sha256 match).
- Results: `npm run check` clean; `npx vitest run --project workers` 49 files, 1321 tests passed; `npx vitest run --project smoke --testTimeout=400000` 202 passed; `scripts/work-check lint` ok. No test calls Cloudflare.

## Not done / decisions for the founder
- A picture stored as sent (shrinker off or not answering) is still not stripped, JPEG or PNG: still the open founder decision from T-0136.
- `bKGD`, `hIST`, `sPLT` and other ancillary PNG chunks are dropped per the contract list; drawing is unaffected in browsers.
- No post-deploy smoke change: the existing "made small" step still proves the JPEG GPS strip on production.
