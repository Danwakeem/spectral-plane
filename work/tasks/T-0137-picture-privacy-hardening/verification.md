---
task: T-0137
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: bac548a7ecbe66f073f7ca0adc4e5cef3f5548f3
verdict: pass-with-notes
---

# T-0137 verification

Round 1. Risk `boundary` (what the public viewer serves). I reviewed commit bac548a, which is one commit on main f2885f6 (branch `t-0137-main`).

How I tested:
- I read the contract, the result and `git diff f2885f6 HEAD`.
- I changed no tracked file. After each mutation I restored the tree with `git checkout --`.
- The only change left in the worktree is this file.
- My harnesses ran against copies of `jpeg.ts` and `png.ts` under `$TMPDIR/spectral-plane/T-0137-review/`.
- I made real test pictures with Pillow 13 (python3) and decoded them with Pillow.
- No test, local run or check called a Cloudflare service.

## Criteria

1. **A JPEG from the shrinker with extra data is stored without it, draws the same and keeps its orientation: pass.**

   Real pictures made with Pillow, each with Exif (Orientation 6 and a GPS IFD), and some also with ICC, a comment and noise so the scan data holds stuffed `FF00`:
   - baseline with restart markers (DRI);
   - progressive (10 scans);
   - progressive with DRI and restart markers (10 scans, DRI between scans);
   - greyscale progressive;
   - CMYK progressive with Adobe APP14.

   Variants built from them:
   - the GPS fixture appended after EOI;
   - an MPF APP2 and a FlashPix APP2;
   - a JFIF APP0 with a 2x2 thumbnail, plus a JFXX APP0;
   - XMP (holding a GPS string) before the Exif.

   What came out, for every picture and variant:
   - It decodes to identical pixels.
   - Orientation is 6 and the only Exif tag is 274. ICC and Adobe APP14 are kept.
   - The output ends at the first image's EOI.
   - None of these strings is left in it: "GPS", the XMP latitude, the camera make, the comment, `MPF`, `FPXR`, `JFXX`.
   - The rewritten JFIF is a valid 16-byte segment.
   - Every table, DRI, frame and scan segment, and the entropy data of all 10 progressive scans, are kept.
2. **A PNG from the shrinker is stored without text, Exif or time chunks and without bytes after IEND, and draws the same: pass.**
   - A real RGBA PNG with `eXIf`, `tEXt`, `zTXt`, `iTXt` (XMP), `tIME`, `bKGD`, `iCCP` and trailing bytes comes out as `IHDR`, `iCCP`, `IDAT`, `IEND` with identical pixels.
   - A palette PNG keeps `PLTE` and `tRNS`.
   - A 3-frame APNG keeps `acTL`, `fcTL` and `fdAT` in order; all 3 frames are identical.
   - The fuzz oracle (below) confirms that kept chunks are byte for byte.
3. **Unwalkable input comes back unchanged; nothing throws or hangs: pass.**
   - Fuzz with independent reference walkers: 18,910 JPEG inputs and 4,507 PNG inputs.
   - **JPEG inputs:** truncations, multi-byte flips (with 00, FF, D0, D7, D8, D9, DA, DC, DD, E0 to E2, FE, C4 and random bytes), and inserted `FFFFFF`, `FF00`, `FFD3`, `FFD9`, `FFDA0002` and `FFE10000`. They came from both fixtures and seven of the files above.
   - **JPEG crafted cases:**
     - `FF00` or RSTn in the header;
     - SOS with no data, or ending in FF or in fill;
     - EOI first; a zero length; a short JFIF;
     - 5,000 fill bytes;
     - 200,000 stuffed `FF00` pairs.
   - **JPEG results:** 0 threw, 0 slow, 0 bad. 8,541 came back as the same array. In each of the 10,369 stripped outputs, the sequence of non-APPn/COM segments and scan data equals the input's up to its first real EOI. Only JFIF, Exif, ICC or Adobe APPn are left, and the output ends in `FFD9`.
   - **JPEG decode check:** of 400 sampled stripped inputs, 398 decode, and all 398 decode to identical pixels after the strip. The other 2 inputs were already undecodable.
   - **PNG inputs:** truncations, flips, a length of 0xFFFFFFFF, a length of 2^31, a length near 2^32 on IDAT, no IEND, a garbage chunk type, IEND only, the signature only.
   - **PNG results:** 0 threw, 0 bad. 1,534 came back unchanged, and none of those had anything the reference would remove. 2,973 were stripped, each exactly the reference's output.
   - Reading the code agrees:
     - all reads are bounded;
     - every loop moves forward (`length < 2` is refused; `nextMarker` steps on every byte);
     - PNG lengths are read unsigned and compared as JS numbers, so there is no overflow;
     - both functions have a `try/catch` backstop.
4. **A picture not going through the shrinker is stored exactly as before: pass.** Only `once()` in `shrunk()` changed. The as-sent path is untouched, and the existing as-sent tests pass.
5. **Checks pass: pass.**
   - `npm run check`: clean.
   - `npx vitest run --project workers`: 49 files, 1321 tests passed.
   - `npx vitest run --project smoke --testTimeout=400000`: 202 tests passed.
   - `scripts/work-check lint`: 133 tasks ok.

**Mutations.**
- In `nextMarker`, I made `FF00` count as a marker. 10 tests failed in `picture-strip.test.ts` and `jpeg-strip.test.ts`: the appended image, the progressive walk, stuffed bytes and restart markers, APP2, JFIF, orientation, and the T-0136 GPS test.
- In `shrunk()`, I skipped `stripPngMetadata`. The new PNG test in `images.test.ts` failed over HTTP and over MCP (2 failed, 77 passed).

I restored both files.

## Findings

None blocking.

## Suggestions

- **S1. `bKGD`, `hIST` and `sPLT` are dropped.** This does not change drawing. Browsers (Chrome, Firefox, Safari) ignore `bKGD` and draw a transparent PNG over the page; `hIST` and `sPLT` are hints for quantizers. No change needed.
- **S2. `cICP`, `mDCv` and `cLLI` (PNG Third Edition HDR and colour signalling) are dropped as unknown chunks.**
  - Chrome and Safari honour `cICP`, so an HDR or wide-gamut PNG could draw with different colours after the strip.
  - Not shown to come from Cloudflare Images. If it ever does, add those three chunks to `KEPT` in `packages/core/src/png.ts`; they carry no location.
- **S3. The README paragraph "A JPEG that is made small with it on does not"** (`workers/api/README.md`, the `IMAGE_SHRINK.on` false paragraph) still names only JPEG. It could also say a PNG made small is stripped; the next paragraph already says so.
- **S4. Pictures stored as sent still keep their metadata** (founder decision, unchanged from T-0136).
