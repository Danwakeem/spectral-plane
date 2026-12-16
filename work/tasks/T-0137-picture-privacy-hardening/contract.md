---
id: T-0137
title: Picture metadata strip: trailing data, thumbnails, non-ICC APP2, PNG chunks
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017, AP-025]
risk: boundary
---

## Objective
T-0136 strips metadata from every JPEG the picture shrinker returns (`packages/core/src/jpeg.ts`, called from `shrunk()` in `packages/core/src/capabilities.ts`). Its review (`work/tasks/T-0136-strip-picture-metadata/verification.md`, notes N1 to N4) found four ways data could still ride along. None was shown to reach a viewer from a real upload, but each is cheap to close. Close them.

Read first: `AGENTS.md`; that verification record's notes; `packages/core/src/jpeg.ts`; `workers/api/test/jpeg-strip.test.ts`; the PNG handling around `shrunk()`.

## Scope
- **N1, data after the end of the picture.** Everything from the start of scan is copied today, including bytes after the image's end marker; phones append second images there (MPO, gain maps, previews), which can hold their own Exif and GPS. Cut the output at the end of the first image: the first `FFD9` after the scan data that is a real marker (not a stuffed `FF00`, not a restart marker `FFD0` to `FFD7`), walking multi-scan (progressive) files correctly: between scans, table and scan segments are kept and APPn/COM segments are dropped. If the end marker cannot be found, return the input unchanged, as today.
- **N1, APP2.** Keep an APP2 only when it is an ICC profile (starts with `ICC_PROFILE\0`); drop MPF, FlashPix and any other APP2.
- **N2, thumbnails in APP0.** Keep APP0 only when it is JFIF (starts with `JFIF\0`), with its thumbnail removed (thumbnail width and height set to 0, the thumbnail bytes dropped, the segment length corrected); drop JFXX and any other APP0.
- **N3, orientation.** Read the orientation from the first APP1 that is Exif, not only the first APP1 (XMP may come first).
- **N4, PNG.** A pure `stripPngMetadata(bytes)` in `packages/core`: walk the chunks and keep only `IHDR`, `PLTE`, `tRNS`, `IDAT`, `IEND`, `iCCP`, `sRGB`, `gAMA`, `cHRM`, `sBIT`, `pHYs`, and for an animated PNG `acTL`, `fcTL`, `fdAT`; drop the rest (`eXIf`, `tEXt`, `zTXt`, `iTXt`, `tIME` and unknown ancillary chunks); stop at `IEND` (nothing after it survives). Chunk CRCs are copied, not recomputed, since kept chunks are unchanged. Bytes that are not a walkable PNG (bad signature, a length past the end, no `IEND`) come back unchanged; it never throws. Run it on every PNG the shrinker returns, where the JPEG strip runs for JPEGs.
- **Not in scope:** a picture stored as sent without the shrinker (a founder decision still open); any call to Cloudflare Images; any new dependency.
- **Tests:** unit tests for each item (a JPEG with a second GPS-carrying image appended; a progressive JPEG built or taken from an existing fixture if one exists, otherwise a hand-built multi-scan structure; stuffed `FF00` and restart markers inside scan data are not mistaken for the end; MPF APP2 dropped and ICC kept; JFIF thumbnail removed and the picture still decodes to the same size; XMP-then-Exif orientation kept; PNG with `eXIf`/`tEXt`/`iTXt` and bytes after `IEND`: gone, and the kept chunks byte for byte; APNG chunks kept; garbage and truncations unchanged). A small fuzz in the test (a few hundred seeded truncations and byte flips: never throws; output is the input or a valid structure) is welcome if it runs in under two seconds.
- Update the comments and `workers/api/README.md` where they describe what the strip keeps.

## Threat model
- **What is protected:** what the public viewer serves: no location, no second hidden image, no stale thumbnail in a picture the shrinker returned.
- **Crafted input:** every length comes from the file. All reads are bounded by the buffer; every loop moves forward; the scan walk cannot be fooled by `FF00` or restart markers; anything unwalkable returns the input unchanged.
- **A broken picture:** a kept picture must decode exactly as before: the first image's tables, frame and scan data, and a PNG's critical chunks, are byte for byte.
- **Availability:** no change when Images does not answer.

## Acceptance criteria
1. A JPEG from the shrinker with a second image after its end marker, an MPF APP2, a JFIF or JFXX thumbnail, or XMP before Exif is stored without the extra data, draws the same and keeps its orientation.
2. A PNG from the shrinker is stored without text, Exif or time chunks and without bytes after `IEND`, and draws the same (animated PNGs still animate).
3. Unwalkable input comes back unchanged; nothing throws or hangs.
4. A picture that does not go through the shrinker is stored exactly as before.
5. `npm run check`, `npx vitest run --project workers`, `npx vitest run --project smoke --testTimeout=400000`, `scripts/work-check lint` pass.

## Budget / stopping condition
About 80 tool steps. Stop and report if a real-world JPEG shape (for example an arithmetic-coded or hierarchical file) cannot be walked safely: returning the input unchanged for it is acceptable, say which.
Review rounds: 2
