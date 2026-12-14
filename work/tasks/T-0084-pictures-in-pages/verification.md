---
task: T-0084
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 57c96dadba934be3026b8d5bb61b94c95a683292
verdict: pass-with-notes
---

## Criteria
1. **A page shows its own picture under the real headers; the smoke proves it on production** → pass.
   - `browser-test/images.test.mjs` "shows its own picture under the real headers…" passes (`<img src="/i/<id>">`, loaded 1×1, no violation). My own Chromium probe against both Workers in workerd showed the same: `/i/<id>` loaded and so did `?q=1` and `#frag`.
   - Smoke step `scripts/smoke:832-855`: it revises the run's MCP page (version 1 → 2, which no earlier step revised) to show the picture. It then judges the page's bytes and full header set, greps the `img-src … $view_origin/i/;` line and re-reads the picture. The local run prints `smoke: ok: image: a page that shows its picture: …`.
   - Failing case: `smoke.test.mjs:345` strips ` <origin>/i/` from the page's CSP, and the smoke fails with `image: the page that shows it: header content-security-policy is missing or differs`.
   - I added a throwaway smoke case (since removed) with updating OFF and images ON. It prints `smoke: image: show it in the page: updating is OFF, not checked` and then `smoke: PASS`, so a flag that is off does not fail a deploy.
2. **Take-down makes the picture a 404 on the next request, in another page too; put-back restores it** → pass. The author's test "follows its own page…" passes. My own probe gave `{"ownBefore":"loaded","otherBefore":"loaded","downStatus":404,"ownDown":404,"otherDown":"failed","putBack":200,"ownAfter":"loaded","otherAfter":"loaded"}`. Suspension is unchanged code (`readImage` joins `suspended_at`), and `test/suspension.test.mjs` (/i/ answers 404 while suspended) passes.
3. **No picture from another site, no canvas read, no `/a/` or API** → pass. The author's tests pass, and so does `isolation.test.mjs` (unchanged). For my own probes see Adversarial checks.
4. **Header sets differ only by the one `img-src` source; `/i/` never redirects** → pass.
   - Code: `header-constants.ts:16` adds `{images}`. `security-headers.ts:12` fills it from `artifactOrigin`, and `index.ts:166` passes `env.ARTIFACT_ORIGIN`, never the request's host.
   - Running: I started both Workers (production config, `ARTIFACT_ORIGIN=https://speck.page`, viewer on 127.0.0.1) once from an export of `origin/main` and once from HEAD. I dumped every header of GET and HEAD for 15 paths: `/a/` live and unknown, `/i/` live, unknown, bare and odd, `/_sdk/` file and miss, `/s/` live and unknown, `/robots.txt`, `/`, a 404, and traversal shapes.
   - The status and every header are identical. The one exception is the CSP line, which differs in 28 of 30 answers, exactly by ` https://speck.page/i/`. The two `/_sdk/` 200 answers carry their own unchanged asset CSP.
   - Because the CSP names `https://speck.page/i/` while the request came to 127.0.0.1, the source does not come from the host.
   - No `/i/` variant answered 3xx (see Adversarial checks).
5. **Words, READMEs, checks** → pass, with notes (Suggestions 2 and 3).
   - `LOOK_WORDS` says how to show a picture (`<img src="/i/<imageId>" alt width height>`) and that pictures from other sites do not load. `add_preview_image` says to add the picture to the page that shows it, how to write the `<img>`, and that removing the `<img>` does not remove the picture. Both READMEs are updated.
   - Runs at `57c96da`:
     - `npx tsc --noEmit -p .`: OK
     - `npx vitest run --project workers`: 25 files, 766 passed
     - `--project view`: 13 files, 414 passed
     - `--project smoke`: 1 file, 94 passed
     - `npm run test:browser`: 14 files, 127 passed, first try
     - `scripts/work-check lint`: `81 task(s) ok`
   - Not run: `bash scripts/deploy-guard.test.sh` (no ruby in this sandbox; CI runs it).

## Adversarial checks
Throwaway Vitest and Playwright file, now removed. Both real Workers ran in local workerd, Chromium opened published pages (sandboxed, null origin), and `ARTIFACT_ORIGIN` was the viewer's real origin.
- **Reading the bytes:** every attempt failed.
  - `drawImage` then `getImageData` threw `SecurityError`. So did `createImageBitmap` then a canvas, `OffscreenCanvas`, and `toDataURL` on the tainted canvas.
  - `<img crossorigin=anonymous>` and `use-credentials` both fail to load, because there is no ACAO.
  - `fetch` with `cors`, `no-cors` and `same-origin` throws `TypeError`, and sync XHR throws `NetworkError`. Each attempt is reported as a `connect-src` violation.
- **Loading `/i/` as something other than an image:** the browser blocked each attempt with the matching violation.
  - `<script src>` and dynamic `import()`: `script-src-elem`
  - `<link rel=stylesheet>`: `style-src-elem`
  - `@font-face`: `font-src`
  - `<iframe>`: `frame-src`
  - `<object>` and `<embed>`: `object-src`
  - `<video>` and `<audio>`: `media-src`
  - `new Worker`: `SecurityError`
  - `sendBeacon`: `connect-src`
  - CSS `background-image` is allowed, since it is an image.
- **Path tricks (in the page):** the only shapes that loaded were the real `/i/<id>`, `?q=1` and `#frag`. Everything else failed:
  - `/i/..%2fa%2f<link>`, `/i/%2e%2e/a/<link>`, `/i/../a/<link>` and `/i/x/../../a/<link>`
  - `/i//a/<link>`, `/i/<id>/`, `/i/<id>/x`, `/i/<id>%2f..%2f..%2fa%2f<link>`, `/i/%2fa%2f<link>`, `/i/..%5ca%5c<link>`, `/i/<id>;x`
  - `/i/<a page's link id>` and `//host/a/<link>`

  The dot-segment shapes are normalized by Chromium to `/a/…` before the policy check, and are reported as `img-src /a/…` violations. The encoded shapes reach the Worker as one segment and get a 404.
- **Raw requests from Node:** for every `/i/…` shape above, plus `/I/<id>`, `/i` and `/i/<id>/index.html`, the status is 200 or 404, never 3xx. There is no `Location` and no `Access-Control-Allow-Origin`, every answer is `no-store, no-transform`, and the 200s are `image/png`.
- **Another site:** `https://example.com/x.png`, another local port and the API's own origin are blocked by `img-src`, and so are `/a/<link>` and `/s/<link>` on the viewer itself. `/i/` cannot redirect, so a redirect cannot be used to escape.
- **Take-down and put-back:** see criterion 2.

## Alignment
- Matches FDN-053 V1 (a) and R-0014 §2: one source on our own origin, nothing from other sites. No new capability and no rename of the tool (AP-009).
- `{images}` follows the existing placeholder pattern (AP-003).
- Proven in Chromium and by a production smoke step (AP-017).
- The two places left unchanged on purpose are right.
  - `test/fixtures/before-images/view.mjs` is a frozen pre-images bundle. Editing it would make the rollback test lie.
  - `deploy-guard.test.sh:635` is a synthetic `img-src https://a.example/`, not our policy.
- The rollback story holds: `origin/main`'s viewer serves the old `img-src` (confirmed in the header dump). A page that now has `<img src="/i/…">` still renders under it, and only the picture is blocked.
- Test diffs do not weaken anything. "A page cannot load `/i/`" became "can load its own picture", and the "another site is still blocked" case gained a control page and a sink-hit check. `origin.test.mjs` pins the exact list of https sources, `security-headers.test.mjs` adds a before/after diff, and `look.test.ts` asserts that the old sentence is gone.

## Blocking issues
None.

## Suggestions
1. **Smoke viewer-ready gate (`scripts/smoke:480-503`).** `previous_version` only recognises the T-0026 shape of the previous viewer. If the old viewer still answers the first gate request, its old CSP fails `view_headers` at once and production rolls back. This is a safe failure: retry the deploy. It is the same exposure T-0047's `connect-src` change had, and that deploy passed: in run 48837152078 the first viewer request came about 35 s after `wrangler deploy` of the viewer. A later task could let the gate also wait on the previous CSP.
2. **`workers/view/README.md` (/i/ rules)** says "the source matches exactly one path segment". The CSP source `<origin>/i/` matches any path under `/i/`; it is the route that matches one segment. Separately, R-0014 and the `/s/` notes say matching is "on the raw path", but the Worker matches `new URL(request.url).pathname`. That pathname resolves dot segments: a raw request for `/i/../a/<link>` sent with Node's `http` is served the `/a/` page.
   - This is not reachable from a page. Browsers normalize the path before the CSP check, the Cloudflare edge normalizes too, and the probe above confirms it.
   - It predates this change, but the README words should match the code.
3. **The words.** `LOOK_WORDS` (the MCP instructions) does not repeat "removing the `<img>` does not remove the picture" or "add it to the page that shows it". Criterion 5 could be read as asking for that. `add_preview_image`'s description says both, and that is where an agent reads them when it adds a picture.
4. The explicit `grep` in the smoke step repeats what `judge_artifact`'s full header-set check already enforces. It is harmless.
5. No smoke test covers "updating off, images on" for the new step. I ran the case myself (it passes, as noted under criterion 1); a permanent case would pin it.
