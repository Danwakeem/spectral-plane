# T-0208 result: pictures inline for restricted pages

## What changed
- `packages/core/src/capabilities.ts`: `previewArtifact` now calls `inlinePictures` when the page is restricted. New exported constant `MAX_INLINE_PICTURE_BYTES = 2_000_000` (also exported from `packages/core/src/index.ts`). Internal `MAX_INLINE_LOOKUPS = 100`.
- `packages/core/src/store.ts`, `workers/api/src/store.ts`: `PreviewState.restricted`, read in the existing `previewOf` statement (no migration). The existing `readPageImage(artifactId, idHash)` (a row of this artifact only) does the reads.
- `workers/api/README.md`: the restricted-pages section says what is inline, the budget, the fallback and what it gains and does not gain.
- Tests: new `workers/api/test/inline-pictures.test.ts` (7 tests); second test in `workers/view/browser-test/page-view-react.test.mjs`; a stale test title in `restricted-pages.test.ts` reworded.

## How it works
Candidates are found in the html by the exact forms `/i/<26-char id>` and `<viewer origin>/i/<id>` (not preceded by a path/host character, not followed by an id character). Each distinct id, in order of first appearance, is looked up only among this artifact's pictures. Matched ones become `data:<stored content type>;base64,<bytes>`; everything else is returned as written. All adapters (frame, `/_api/pages/<id>/preview`, `preview_page`, `GET /v1/artifacts/<id>/preview`) go through `previewArtifact` / `previewMyPage`, so nothing in the adapters changed.

## Acceptance criteria
1. Owner, three forms (`src`, full address, CSS `url()`): `inline-pictures.test.ts` "puts the pictures into the html for the owner…" compares HTTP and MCP html to the exact expected text, and the frame body contains the data addresses and no `/i/<id>`; the stored version still has `/i/`.
2. Invited viewer: same html as owner; stranger and removed person: answer identical to an unknown page, no `data:`.
3. Budget (3 x 700,000 bytes: first two in order of appearance inline, the third keeps its address); R2 object deleted and a store whose read throws: the address stays and the page draws; script-built address `"/i/" + "x"` untouched.
4. Another page's id (same account and another account), an unknown id, and `https://evil.example/i/<id>` are returned as written.
5. Public page: html equals the stored text exactly, no `data:image`.
6. Browser test: restricted page with a picture in the app's frame: the frame's `<img>` has a `data:image/png;base64,` src, loads (naturalWidth 1), and no request whose path starts `/i/` was made.

## Threat model
- Only readers: the inlining sits after the `previewArtifact` role/reach and `shown` checks; the stranger, removed grantee and a revoked-link (not shown) page get the unchanged 404 (tests).
- Only this page's pictures: lookup is `readPageImage(artifactId, hash)`; cross-page and cross-account tests above.
- Type from the row, not the page: the page only supplies an id matched by a fixed pattern; the output is `data:` + row type (also checked against `^image/[a-z0-9.+-]+$`) + base64 text.
- Public and `speck.page` unchanged: `restricted` false returns the stored text before any read; `workers/view` untouched; no key is touched.
- Cost: one R2 read per inlined picture; bytes bounded by the 2 MB budget (a picture over the budget is read once, then not used); at most 100 ids looked up so a page naming many fake ids cannot cause many D1 reads.

## Commands (all in the worktree)
- `npm run check`: pass. `npm run lint:react`: pass. `npm run build:app`: pass.
- `npx vitest run --project workers`: 59 files, 1539 tests, all pass.
- `npx vitest run --config vitest.browser.config.ts workers/view/browser-test/page-view-react.test.mjs`: 2 passed. `.../chat-preview.test.mjs`: 42 passed.
- `scripts/work-check lint`: see the final report.

## Not done / uncertain
- Criterion 5 of scope ("an older version shown to a person who may read it"): no capability draws an older version of a page (the frame and previews show the current/pinned version only). The only place an older version's html is returned is `read_artifact`, which agents use to revise a page; inlining 2 MB of `data:` text there would be republished into the page, so I did not change it. Please confirm that reading is intended.
- No `scripts/smoke` step: a picture check needs a restricted page, a person key and a session, which smoke has no standing secret for.
- workerd CPU for 2 MB of base64 is not measured (R-0020 §17); tests use 1.4 MB and 70 bytes.
- Decision beyond the contract text: a candidate must not be preceded by a path/host character, so `https://other.example/i/<id>` is not touched.

## Round 2
- S1: the budget is charged per place a picture is named (`bytes x occurrences`). The size comes from the row (new store method `pageImageSize`, no migration), so a picture that would pass the budget is never read. Pictures are still considered in order of first appearance and read once; the first that does not fit stops the rest (all its places keep their address).
- S2: an address followed by `?` or `.` is left as written.
- S3: only `image/png` and `image/jpeg` are inlined.
- S5: README cost sentence now says a picture is read twice per app view (preview route and frame).
- Tests: two new in `inline-pictures.test.ts` (9 in the file): 400,000 bytes named 6 times keeps every address and the html stays under 2,000 characters; named twice, inlined twice; `?v=2`, `.png` and an `image/svg+xml` row left alone.
- Commands: check, lint:react, build:app pass; workers project 59 files, 1541 tests pass; page-view-react 2 tests pass.
