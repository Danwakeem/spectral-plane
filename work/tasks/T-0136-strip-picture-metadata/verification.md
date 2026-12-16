---
task: T-0136
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: fd831d8cb303b161c8e09d913a016547a53b45e0
verdict: pass-with-notes
---

# T-0136 verification

Round 1. Risk `boundary` (what the public viewer serves). I reviewed commit fd831d8, which is one commit on main 1af2157 (branch `t-0136-main2`).

How the review went:
- I first did the full review on 4e03a2b, the same work on the earlier main e1c5691.
- **fd831d8 (on main 1af2157).** I compared `git diff e1c5691 4e03a2b` with `git diff 1af2157 fd831d8`. Apart from blob indexes, the only difference is one trailing space removed in `workers/api/README.md` (my nit, N6 below).
  - The main it sits on adds only T-0135: bulk actions in the React app, a dialog component, a browser test, a README section and the T-0135 task files.
  - On fd831d8 I re-ran `npm run check`, `npx vitest run --project workers` and `scripts/work-check lint`.

How I tested:
- I changed no tracked file. After the mutation I restored the tree with `git checkout --`.
- The only change left in the worktree is this file.
- My scratch harnesses ran against a copy of `jpeg.ts` under `$TMPDIR/spectral-plane/T-0136-review/`.
- No test, local run or check called a Cloudflare service.

## Criteria

1. **A JPEG the shrinker returns with GPS is stored and served without it: pass.**
   - In `shrunk()` (`packages/core/src/capabilities.ts`), `once()` runs `stripJpegMetadata` on every JPEG output after the signature check and before the bytes are returned to be stored. This covers the PNG-to-JPEG retry, which calls the same `once()`.
   - Both smoke fixtures, after the strip, no longer contain the smoke's `gps_marks`.
   - The new test in `workers/api/test/images.test.ts` checks the stored and served bytes over HTTP and MCP.
   - APP1 (Exif and XMP), APP13 (IPTC), COM and every APPn except 0, 2 and 14 are dropped.
2. **The picture draws the same: pass.**
   - SOF segments are identical: 4000x3000 and 800x600.
   - The bytes from SOS on are identical.
   - sharp decodes the input and the output of both fixtures to identical raw pixels.
   - ICC (APP2) and Adobe (APP14) are kept (covered by the worker's tests).
   - **Orientation, checked by hand.** The 34-byte segment is `FFE1 0022 "Exif\0\0" 4D4D 002A 00000008 0001 0112 0003 00000001 00vv0000 00000000`. That is a valid big-endian TIFF with a single IFD0 entry of type SHORT, count 1, value inline, and no next IFD.
   - I fed in Exif with Orientation 1 to 9, in both MM and II order, each beside GPS and Make tags. For 2 to 8, sharp reads that same orientation from the output. For 1 and 9 the output has no Exif.
3. **Input it cannot walk comes back unchanged and nothing throws: pass.**
   - Fuzz: 18,010 inputs built from both fixtures:
     - 8,000 truncations;
     - 8,000 multi-byte flips with 0xFF, D8, D9, DA, E1, 00 and random bytes;
     - 2,000 inputs with 0xFF fill bytes inserted;
     - 10 crafted cases: zero and one length, RSTn or TEM before the scan, fill before SOS, all 0xFF, an IFD offset of 0xFFFFFFFF, an IFD count of 0xFFFF, empty input, SOI only.
   - Results: 0 threw, 0 slow. 1,951 came back identical. 16,059 were stripped. Every stripped output starts with SOI, has bytes from SOS identical to the input's, and holds no APPn but 0, 2, 14 or the 34-byte APP1.
   - Reading the code agrees:
     - every read is bounded (`pos + 4 > length`, `end > length`, and Exif reads bounded by the segment's end);
     - `length < 2` is refused, so the walk always moves forward;
     - EOI, SOI, RSTn, TEM and 0x00 before the scan make it give the input back;
     - a `try/catch` returns the input.
4. **A picture that does not go through the shrinker is stored exactly as before: pass.** Only `once()` changed. The as-sent fallback is untouched, and the existing as-sent tests pass.
5. **Checks pass and the docs are corrected: pass.**
   - On fd831d8:
     - `npm run check`: clean.
     - `npx vitest run --project workers`: 48 files, 1304 tests passed.
     - `scripts/work-check lint`: 131 tasks ok.
   - On 4e03a2b:
     - `npx vitest run --project smoke --testTimeout=400000`: 202 tests passed.
     - `scripts/deploy-guard .`: ok.
     - `shellcheck scripts/smoke`: clean.
   - The comments in `workers/api/src/images.ts` and `packages/core/src/store.ts`, `workers/api/README.md` and `infra/MANUAL.md` no longer claim that Cloudflare discards the metadata. A grep found no claim left.
   - The `scripts/smoke` change is comments and messages only. The "made small" step still fails the deploy on GPS (`scripts/smoke`, `! has_gps "$tmp/body" || die …`).

**Mutation.** I made `once()` store `out` without the strip. The new images test failed over HTTP and over MCP (2 failed, 75 passed). I restored the file.

## Findings

None blocking.

## Suggestions (for the follow-up task)

- **N1. Data after EOI survives, and a non-ICC APP2 (MPF, FlashPix) is kept.**
  - Where: `packages/core/src/jpeg.ts`; the SOS branch copies everything to the end, and `KEPT_APP` keeps every APP2.
  - What I showed: a JPEG with a second GPS-bearing JPEG appended after EOI still holds GPS after the strip. MPO files, gain maps and phone previews store secondary images this way.
  - Why it does not block: it reaches a viewer only if Images returns the source unchanged, which I could not show for a real client.
  - Fix: keep APP2 only when it starts with `ICC_PROFILE\0`; end the output at the first `FFD9` after SOS that is not stuffed (`FF00`) and not RSTn; drop APPn/COM between progressive scans, which also survive today.
- **N2. Any APP0 is kept,** including JFXX or JFIF thumbnails, which may show an uncropped picture. Keep APP0 only when it starts with `JFIF\0`, with the thumbnail size set to 0.
- **N3. Only the first APP1 is read for orientation.** If XMP comes before Exif, the orientation is lost. This affects drawing only, not privacy.
- **N4. A PNG the shrinker returns is not stripped.** Images was shown to carry JPEG Exif through a re-encode, so it could plausibly also write an input PNG's `eXIf`, `iTXt` or `tEXt` (XMP) chunks into its output. This was not shown. A chunk strip is suggested: keep `IHDR`, `PLTE`, `tRNS`, `IDAT`, `IEND`, `iCCP`, `sRGB`, `gAMA`, `cHRM`, `sBIT` and `pHYs`.
- **N5. JPEGs stored as sent keep their GPS** (out of scope, as `result.md` says). Running the strip on them too is a one-line change; that is the founder's decision.
- **N6. A trailing space in `workers/api/README.md`.** Fixed in fd831d8.
