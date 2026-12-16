---
task: T-0139
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 8b9bd5919ad51ef317670d5a5edb3da34720184e
verdict: pass-with-notes
---

# T-0139 verification

Two rounds. Risk `boundary` (what the public viewer serves). The final commit is 8b9bd59, one commit on main 6e87fe1 (branch `t-0139-final`).

How the review went:
- **Round 1** was the full review on 07e0128, which is one commit on main ef4a562.
- **Round 2, 8b9bd59.** I compared `git diff ef4a562 07e0128` with `git diff 6e87fe1 8b9bd59`. Apart from blob indexes and hunk offsets, the only change is the executive's edit taking my suggestion 1: in `workers/api/test/image-fetch.test.ts`, the test "strips what it fetched…" imports `IMAGE_SHRINK` and turns it off around the add (`try`/`finally`).
  - Main 6e87fe1 adds only T-0138 (the browser-test port fix in `workers/view/browser-test/`), an executive agent line, and appended lines in old tasks' `result.md` files. None of it touches the picture code.
  - On 8b9bd59 I re-ran `workers/api/test/image-fetch.test.ts` (194 passed), the mutation below, and `scripts/work-check lint` (135 tasks ok).

How I tested:
- I changed no tracked file. After each mutation I restored the tree with `git checkout --`.
- The only change left in the worktree is this file.
- No test, local run or check called a Cloudflare service.

## Criteria

1. **A JPEG or PNG with GPS, text or trailing data is served without it, by every path: pass.**
   - `ctx.store.addImage` has one caller: `addImage` in `packages/core/src/capabilities.ts`.
   - `image = stripped(image)` runs there after validation, after any shrinking and its too-large judgement, and before the write guard and the store.
   - Every way a caller's picture reaches storage goes through it:
     - by bytes or by address;
     - `add_image` or `add_preview_image` (the same function), over HTTP or MCP;
     - with the shrinker working, absent (`IMAGE_SHRINK` off, or no binding), failing, or returning nothing usable.
   - New tests cover each path:
     - `images.test.ts`: a JPEG with GPS and a PNG with `eXIf`, `tEXt` and trailing bytes, for both tools, with shrinking off, no binding, and Images failing;
     - `image-fetch.test.ts`: by address, now with shrinking off.
   - The other R2 writes in `workers/api/src/store.ts` are the page screenshot (out of scope) and the account profile picture.
   - **Profile pictures:** fetched only from GitHub or Google at 96 px, never uploaded by the person, and served only to the owner's own session (`GET /account/picture/<id>`, private), never on speck.page. So they do not carry location to the public today.
   - Drawing and orientation are unchanged from what the T-0136 and T-0137 reviews showed: same strip functions, fuzzed and compared pixel for pixel there.
2. **A picture with nothing to remove is stored exactly as sent: pass.**
   - A clean PNG, and bytes the strip cannot walk, are stored byte for byte with the same SHA-256 (new tests).
   - The smoke's "the bytes added" steps pass.
3. **The smoke's small-photo step judges: pass.**
   - It now runs whether or not Images answered. It wants 201, `content-type: image/jpeg`, and no GPS values in the served bytes.
   - `smoke.test.mjs` has the passing case (with and without Images) and the failing case (GPS served, with and without Images).
   - In production a small JPEG goes shrinker, then strip. That is the path that last printed "small photo: 5283 bytes served, no GPS", so the step will pass there.
4. **Checks pass (round 1, 07e0128): pass.**
   - `npm run check`: clean.
   - `npx vitest run --project workers`: 49 files, 1335 tests passed. A first run under a load average of about 25 timed out the existing 101-pictures-a-day test at 5 s. It takes 1.1 s alone, and the full re-run passed.
   - `npx vitest run --project smoke --testTimeout=400000`: 201 tests passed.
   - `shellcheck scripts/smoke`: clean.
   - `scripts/deploy-guard .`: ok.
   - `scripts/work-check lint`: ok.

**Limits.**
- The sent-size limits still judge the bytes sent (`imageOf` and `typedImage`, the early guard, the 500,000 vs 500,001 test).
- A shrunk result is judged too large on its stripped bytes, as before T-0139.
- The final guard, the recorded `bytes` and the `sha256` are of the stored bytes, and the viewer serves exactly those.
- No picture accepted before is refused now.

**Tool description.** The `add_image` text in `workers/api/src/mcp.ts` is true for real pictures (see S3 for the exception), and no wording test failed.

**Mutations.** In both rounds I replaced `image = stripped(image)` with a comment:
- Round 1: 10 tests failed in `images.test.ts` and `image-fetch.test.ts` (4 earlier shrinker tests and 6 new as-sent tests). The address test still passed, because the local Images simulator drops metadata by itself; that became suggestion 1.
- Round 2, on 8b9bd59: the address test now fails over both HTTP and MCP (2 failed, 192 passed).

## Findings

None blocking.

## Suggestions

- **S1. The address-path test did not prove the strip.** Taken in 8b9bd59: shrinking is off for that test.
- **S2. The PNG-to-JPEG retry decision uses the unstripped PNG size** (`shrunk()`). A PNG result just over 500,000 bytes only because of text chunks now gets a second transformation and is stored as a JPEG, where before it stayed a PNG. Nothing is refused because of it. A possible fix is to compare `stripPngMetadata(first.bytes).byteLength`. Backlog.
- **S3. Not every picture is stripped.** The tool description says every picture has its metadata removed, but a JPEG with no end marker (truncated) or a hierarchical JPEG is stored unchanged, Exif included. This is rare and no worse than before. A possible fix: when no EOI is found, still drop the header APPn/COM segments and keep the rest byte for byte. Backlog.
- **S4. Pre-existing: the 101-pictures-a-day test** is close to its 5 s timeout under heavy load and could flake in CI. Backlog.
- **For the founder:** pictures stored before this change are not rewritten (see `result.md`).
