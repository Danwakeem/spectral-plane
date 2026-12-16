# T-0139 result: a picture stored as sent keeps no location data either

## What changed
- `packages/core/src/capabilities.ts`: one function, `stripped()`, called once in `addImage`, after validation (signature, size limits on what was sent), after any shrinking and its too-large judgement, and before the write guard and the store. `shrunk()` no longer strips (so there is one place). `stripped()` wraps the T-0136/T-0137 functions in a `try` that returns the picture unchanged, so no path can turn a throw into a 500.
- Storing paths through it: `addImage` is the only caller of `store.addImage`; `add_image` and `add_preview_image` (the same function), over HTTP and MCP, by bytes (`imageBase64`) or by address (`imageUrl`), shrunk, shrinker absent (`IMAGE_SHRINK` off, no Images binding), or shrinker failing. Not through it, by design: the page's own screenshot (Browser Run) and account profile pictures, neither a caller's picture added through `addImage`.
- Formats: only PNG and JPEG can be stored (signature check); nothing added. Both are now stripped.
- Order and limits unchanged: the size limits judge what was sent (500,000, or 3,000,000 with a shrinker); a shrunk result is judged on the stripped bytes, as before. No limit changed.
- Same picture added twice: still two images at two addresses (every add makes a new image, no de-duplication existed). What changes is the stored bytes: the recorded `bytes` and `sha256` are of the stripped bytes, so a photo with GPS is recorded smaller and with another hash than the file sent. A picture with nothing to remove is stored exactly as sent, with the same hash. Addresses of pictures already published are untouched.
- Smoke (`scripts/smoke`): the small-photo step moved out of the "photo made small" branch and is judged always: the 800 x 600 JPEG with GPS must be served as image/jpeg without the fixture's GPS values, else `FAIL: image: small photo: FAILURE ...`. It no longer depends on `SMOKE_EXPECT_IMAGE_SHRINK`. The "the bytes added" steps (PNG with no metadata, largest allowed) are unchanged and still pass.
- Tool description (`workers/api/src/mcp.ts`, add_image): the sentence "stored as sent, location data included ... do not use a photo with location data" now says every picture has its metadata removed when stored, so the agent need not strip it first. No wording-budget test failed.
- Docs: `workers/api/README.md` (pictures section, the strip paragraph, the "Strip location data first" bullet, new smoke paragraph), comments in `capabilities.ts` and `images.ts`.

## Tests
- `workers/api/test/images.test.ts`: new describe, run with shrinking off, no Images binding, and Images failing: for `add_image` and `add_preview_image`, a JPEG with GPS (the smoke fixture) and a PNG with eXIf/tEXt/trailing bytes are stored stripped, with size and sha256 of the stored bytes; a clean PNG and unwalkable JPEG/PNG bytes are stored exactly as sent; the 500,000 / 500,001 limit still judges the sent bytes.
- `workers/api/test/image-fetch.test.ts`: by address, a JPEG with GPS is stored without it.
- `workers/api/smoke-test/smoke.test.mjs`: passing case (small photo clean, with Images and without); failing case (GPS served, with and without Images answering); the old "warn" case removed; two other tests adjusted to the new view order.
- Results: `npm run check` clean; `npx vitest run --project workers` 49 files, 1335 tests passed; `npx vitest run --project smoke --testTimeout=400000` 201 passed; `shellcheck scripts/smoke` clean; `scripts/deploy-guard .` ok; `scripts/work-check lint` ok. No test calls Cloudflare.

## Not done / decisions for the founder
- Pictures stored before this change are not rewritten; any with GPS or other metadata stay as they were and are still served. Decision for the founder: is a one-time pass over stored pictures (read each, strip, write back, update size and hash) wanted? It rewrites stored bytes, so it was not built.
- Profile pictures of accounts are a separate path and were not changed.
