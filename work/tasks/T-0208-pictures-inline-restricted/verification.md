---
task: T-0208
reviewer: independent-review
model: claude-opus-5-5
reviewed_head: 0d5c3c13e057d5c3ed2be37087a75b2c8563dfba
verdict: pass
---

## Summary
The change does what the contract asks, and the boundaries hold. `previewArtifact` inlines a restricted page's pictures only after the reader checks it already made (`shown`, then `roleOf`/`mayReach`). It looks pictures up only through `readPageImage(artifactId, hash(id))`, so it reads only this page's `images` rows. The address is built only from the row's content type and base64 text. Public pages take the unchanged `stored` branch. `workers/view`, `/i/`, the policies, migrations and bindings are untouched. No Browser Run or Images call is added.

I found nothing that blocks. One finding is worth fixing soon: the 2,000,000-byte budget is charged once for each picture, not for each place the page names it. A page that names one large picture many times makes the Worker build a response many times larger than the budget. Only someone who can already write the page can trigger it, and they only break their own page's open, so per AGENTS.md it is a suggestion, not a boundary (see S1). The threat model's cost line ("the budget bounds the bytes held in memory and sent") is not true as built.

## What I ran (in the worktree, at the reviewed head)
- `npm run check`: pass. `npm run lint:react`: pass. `npm run build:app`: pass.
- `npx vitest run --project workers`: 59 files, 1539 tests, all pass.
- `npx vitest run --project view`: 444 pass, 1 fail: `sdk.test.mjs`, ENOENT on `node_modules/@ui-sdk/web/browser/`. This is the known worktree environment matter, unrelated to this change.
- Browser, one file at a time (`npx vitest run --config vitest.browser.config.ts <file>`):
  - `page-view-react` 2/2
  - `chat-preview` 42/42
  - `app-comments-react` 12/12
  - `app-comment-write-react` 13/13
  - `restricted-pages` 7/7
  - `images` 7/7
  - `page-invites-react` 1/1
  - `page-state-react` 1/1
- My own probe tests: two temporary files in `workers/api/test/`, run in workerd, then moved out to `/tmp/spectral-plane/T-0208-review/`. Nothing of them is committed. One Chromium check of `data:` addresses with a suffix. Results are below.

## Acceptance criteria
1. **Pass.** The worker's test compares the exact html for `src`, the full address and CSS `url()`, over HTTP and MCP. The frame body contains the data addresses and no `/i/<id>`. My probe also covers single-quoted `src`, `url('…')` in a `<style>`, and both forms in `srcset` (correct output: each address becomes the data address, and `srcset` keeps working because a `data:` URL's inner comma is part of the URL).
2. **Pass.** A grantee, over HTTP, MCP `preview_page` and the app's `/_api/pages/<id>/preview`, gets the same inlined html as the owner. A stranger and a removed grantee get the unknown-page answer, identical to the answer for a non-existent id.
3. **Pass.** The budget follows first-appearance order and stops at the first picture that does not fit. A deleted R2 object and a throwing store both leave the address, and the page draws. `"/i/" + "x"` is untouched.
4. **Pass.** These keep their text: another page's id (same account and other account), an unknown id, and `https://evil.example/i/<id>`.
5. **Pass.** In the public-page test, the html equals the stored text. In code, the public path is `stored`, the same value `main` returned. `previewOf` only gained a column that is not copied into `Preview`. `frameRoute` and the adapters are unchanged.
6. **Pass.** The tests are present. The browser test checks a `data:image/png` src, `naturalWidth` 1, and no `/i/` request. The commands pass as listed above. The worker gave a reason for adding no smoke step (it would need a session and a person key, with no standing secret); I agree.

## Threat model
- **Only readers get bytes: pass.** The inlining runs after the `shown` and `roleOf`/`mayReach` checks, in the same function.
  - Probes: with the owner suspended, the grantee's HTTP answer is byte-identical to the unknown-id answer, with no `data:`. The founder's preview and the grantee's frame are both 404 with no `data:`. With the link revoked (archive or take-down), the app preview and the owner's frame are both 404 with no `data:`.
  - Every caller of `previewArtifact`: `frameRoute` and `/_api/pages/<id>/preview` (through `previewMyPage`), MCP `preview_page`, and HTTP `GET /v1/artifacts/<id>/preview` (through `previewPage`). None of them serves the result anywhere public.
  - `show_page` returns no html (probe: no `data:`).
  - `preview_page` puts the html in `structuredContent` only, so it stays out of the model's context as before.
  - A key holder who gets inlined bytes over `/v1/…/preview` (owner, grantee, founder reach) could already fetch the same bytes from `/i/<id>`, whose address was in the html they got before. No key reaches anything new.
  - One SQL row gives `restricted`, `shown`, the version and the grant together. A visibility switch during a request can only mean an authorized reader gets inlined or un-inlined html. Neither leaks anything.
- **Only this page's pictures: pass.** The lookup is `SELECT … FROM images WHERE id_hash = ?1 AND artifact_id = ?2`.
  - Probes that keep their text: `/I/<id>`, an upper-case id, `//speck.page/i/<id>`, `http://speck.page/i/<id>`, `https://speck.page.evil.example/i/<id>`, `https://SPECK.PAGE/i/<id>`, percent-encoding, `&#x2f;i/<id>`, `./i/<id>`, `/x/i/<id>`, `<id>0` (the id running on).
  - Even if any of these had matched, the lookup is scoped to this artifact, so no other page's picture could be read.
  - One id named 50 times is read once (51 occurrences replaced). 150 fake ids cause exactly 100 reads (`MAX_INLINE_LOOKUPS`).
- **No markup from the text: pass.**
  - The only part of the text that reaches the lookup is the 26-character id class.
  - The output is `data:` plus the row type (also checked against `^image/[a-z0-9.+-]+$`) plus base64 text. Base64 has no `<`, `>`, `"`, `'` or `-`, so it cannot close a `<script>`, an attribute, a CSS string or an HTML comment.
  - Probes inside `<script>` strings, JSON, a comment, an attribute and CSS all keep the document's structure.
  - SVG: `add_image` accepts only PNG and JPEG (`IMAGE_SIGNATURES`, with an explicit comment that SVG can hold scripts), and `/i/` serves only `image/png` and `image/jpeg`. No row can be SVG, so `data:image/svg+xml` cannot arise. As belt and braces, see S3.
- **Public pages and `speck.page`: pass.** The diff touches nothing in `workers/view`, `view.ts`, `readImage`, policies (`preview-policy.ts`, `header-constants.ts`), `wrangler.jsonc` or `migrations/`.
- **Cost: partly.** Each inlined picture costs one R2 read per open, and the distinct bytes stay within the budget. The bytes sent do not stay within it (S1). The app opens a page through both `/_api/pages/<id>/preview` and the frame, so a restricted page with pictures costs two reads per picture per open, not one (S5).

## Scope item 5 (older versions)
I agree with the worker.
- The frame answers only `?v=` equal to `previewOf`'s version, which is the pinned version of a live link, else the current one. Nothing in the app draws any other version.
- Probe: with the link pinned to version 2 (which has the picture) and version 3 current, `/_frame/…?v=2` is 200, inlined, with no `/i/<id>` left. `?v=3` is 404, as on `main`.
- I also agree with leaving `read_artifact` unchanged:
  - It does not draw a page. It is the source an agent revises from, and inlined `data:` text would be written back into the stored page on the next revision, likely past `MAX_HTML_BYTES`.
  - Its callers already hold the addresses.
  - R-0020 §9.1 names only the frame and `previewArtifact`.

## Blocking findings
None.

## Suggestions (non-blocking)
- **S1. The budget is per picture, not per occurrence: the bytes sent are unbounded.** Probe in workerd: one stored 500,000-byte picture, and a restricted page whose html is `<img src="/i/<id>">` repeated n times. The frame response size:

  | n | html bytes | frame response |
  | --- | --- | --- |
  | 10 | 560 | 6.7 MB |
  | 40 | 1,790 | 26.7 MB |
  | 150 | 6,300 | 100 MB |
  | 400 | 16,550 | 267 MB |

  The worst stored page (1 MiB of repetitions) would ask for gigabytes. In production, that passes the 128 MB isolate memory limit and the per-request CPU limit, so that open fails (and an isolate killed for memory may take its other in-flight requests with it).
  - Who can do it: only someone who can already write the page (its owner, an editor, the owner's agents). They can already break their own page in other ways, and no one gains access to anything. So I judge it non-blocking.
  - Real use is a logo in the header and the footer, or one picture in `<img>` and in `og:image`: two or three repetitions, well within limits.
  - Fix, a few lines: add `bytes × occurrences` to `used`, or stop inlining a picture once the running total of replaced bytes would pass the budget.
  - The README's "Budget" line and the contract's cost line should then be true as written.
- **S2. A suffix after the id breaks a picture that loaded on `main`.** `/i/<id>?v=2` (a cache-buster an agent might write) becomes `data:…;base64,…?v=2`. Chromium does not decode it (my check: `naturalWidth` 0 with `?v=2`, 1 without, 1 with `#x`). On `main` the viewer ignored the query and served the picture.
  - `/i/<id>.png` gets the same treatment, but it was already a 404 on `main`.
  - Fix: add `?` and `.` to the negative lookahead, so these keep their address (the fallback).
- **S3. Accept only `image/png` and `image/jpeg` when inlining,** the set `/i/` serves, instead of `image/*`. No row can be anything else today; this just keeps the two paths identical if that ever changes.
- **S4. Pictures used as links.** `<a href="/i/<id>">` now becomes a `data:` link inside the sandboxed frame. It still opens the picture in the frame, but it no longer gives a speck.page address. That is harmless, and arguably the point. The same applies to an id inside an unrelated URL (`https://other/?u=https://speck.page/i/<id>` is rewritten): harmless, because that page cannot reach other sites and the bytes are its own.
- **S5. Cost.** Each open of a restricted page in the app reads every inlined picture twice: once for `/_api/pages/<id>/preview` (whose html the comment view only compares for change) and once for the frame. This is within the R2 free allowance at this stage, but the README's "one R2 read per inlined picture per open" is off by a factor of two.
- **S6. Size in a chat host.** `preview_page` can now carry up to about 2.7 MB of `structuredContent` (without S1). I could not check whether chat hosts limit the size of an app-only tool result. The `chat-preview` browser tests pass with the local host stand-in.

## What I could not verify
- CPU time in production workerd for a normal page with 2 MB of pictures, against the Free plan's 10 ms (R-0020 §17). Local timings include I/O, and `Date.now()` does not measure CPU in workerd.
- How real chat hosts (MCP Apps) handle a multi-megabyte `preview_page` result.
- What production does past the memory limit in S1. My probe ran in local workerd, which completed the 267 MB response.
