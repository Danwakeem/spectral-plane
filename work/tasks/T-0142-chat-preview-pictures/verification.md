---
task: T-0142
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 96c3cfa8c55a305699d9e1d051d64563c4fcb753
verdict: pass-with-notes
---

# T-0142 verification

Risk `boundary`. The final commit is 96c3cfa, one commit on main e8921af (branch `t-0142-final`).

## How the review went
- **Full review** on 762945b, one commit on main d9cb161 (branch `t-0142-main`).
- **Final head 96c3cfa.** I compared `git diff d9cb161 762945b -- workers` with `git diff e8921af 96c3cfa -- workers`. The only changed line is `page-comments-lib.js`'s `html.startsWith("<!--", lt)`, now `html.startsWith("<!" + "--", lt)`, which was my suggestion 3. Apart from that, only the blob index lines differ, because the README's base moved with main; the hunk contents are identical.
- `result.md` gains an "After review (executive)" section. It records the clean `check`, `lint:react` and React browser runs after `npm ci`, and the literal change.

I changed no tracked file; the only change in the worktree is this file. Scratch probes are under `$TMPDIR/spectral-plane/T-0142-review/`. No test or check called a Cloudflare service.

## Criteria

1. **With a host that blocks the frame's `<base>`, a page's `/i/<imageId>` picture shows in the preview: pass.**
   - `compose` runs the page's html through `ownPictures(html, base)`. This writes an exact `/i/<26-char id>` value out as `<viewer origin>/i/<id>`, in `img src`, `img srcset` and `source srcset`.
   - The new browser test uses `blockBase`: the viewer's `resourceDomains` are kept and `baseUriDomains` is dropped. It asserts that `document.baseURI` is not the viewer's, then decodes a real stored picture (`naturalWidth > 0`), and checks `currentSrc` for the `srcset` and `<picture><source>` cases. It runs in both host shapes.
   - Both callers use the same `compose`. The chat view passes `BASE` (`__VIEW_BASE__/`, the viewer's origin filled in by `mcp.ts`). The app's `/_frame/pages/…` route passes `origin + "/"` (`app-react.ts`, `frameRoute`).
2. **With a host that allows the base, nothing changes for the person: pass.** The address resolves to the same URL either way, and a test in both shapes draws the picture with the base allowed.
3. **Comment anchors still land on the same parts: pass.**
   - Only attribute values inside start tags change. The test asserts that the composed document equals the page's html once the viewer origin is mapped back to the path.
   - The existing comment browser suites pass (see 4).
   - My probe parsed the input and output of 54 inputs in Chromium and compared the full DOM. In 50 of them the element structure and the text, comment and CDATA nodes are identical.
   - The 4 exceptions are suggestion 1 below. In each, only script or CDATA text changes. Only CDATA inside SVG `<text>` would be visible, and only on a page that literally writes `<img src=/i/…>` inside that CDATA after a `>`.
4. **Checks pass: pass.**
   - On 762945b:
     - `npm run check`: exit 0.
     - `npm run lint:react`: exit 0.
     - `scripts/work-check lint`: 135 tasks ok.
     - `npx vitest run --config vitest.browser.config.ts chat-preview comments save-comment app-comments-react app-comment-write-react`: 5 files, 120 passed, 3 skipped (the files' own skips).
     - `npx vitest run --project workers`: 49 files, 1321 passed.
   - On 96c3cfa:
     - `npm run lint:react`: exit 0.
     - `scripts/work-check lint`: 139 tasks ok.
     - `npx vitest run --config vitest.browser.config.ts chat-preview`: 42 of 42 passed. This also shows the chat interface still works with the library inlined in its `<script>`.
     - The executive reports that `npm run check` passes.
   - I did not run the full `npm run test:browser`; CI runs it on the pull request.

## The boundary (threat model)
- **Attribute breakout: not possible.** The replacement is `base + "i/" + id` and adds no quote, `<`, `>`, `&` or whitespace. `base` must match `^https?://host/$` with no quote, `<`, `>`, `&` or space. A base with a path, `javascript:`, a quote, a space, a query or an empty string leaves the html untouched (probe).
- **Address steering: none.** Every inserted address in the probe output matches `^https://speck.page/i/[id alphabet]{26}$`.
- **Shapes that must stay as written are not rewritten:** entities (`&#47;i&#47;…`), uppercase ids, a trailing `/` or `x`, a query, `//host/…`, a leading space, unquoted `src=/i/ID/`, `<image>`, and `<img` inside comments (including `<!-->` and `--!>`), bogus comments, `script`, `style`, `textarea`, `title`, `noscript`, `xmp`, `plaintext`, `iframe`, and svg `style`.
- **Tokenizing:** uppercase, mixed case with newlines, `<img/src=…>`, `>` inside attribute values, duplicate attributes, attributes on end tags, and unterminated tags all tokenize as the browser does.
- **No catastrophic backtracking.** 15 pathological inputs of 1 to 3.6 MB each ran in 1 to 117 ms.
- **Frame policy, sandbox and `_meta.ui.csp` are unchanged.** None of them is in the diff. Pictures stay limited by the frame's policy to the viewer's `/i/`, `/_sdk/`, `data:` and `blob:`, and the frame keeps `sandbox="allow-scripts"` only.

## Suggestions (not blocking)
1. **The scan can rewrite text the browser treats as text, in four rare cases** (the probe inputs listed below).
   - The causes:
     - It ends script data at the first `</script`, so it misses the browser's double-escaped script state.
     - After `<!-->` it ends the comment only at the next `-->`.
     - In svg/math it reads `<![CDATA[` as a bogus comment that ends at the first `>`.
   - The inputs:
     - `<script><!--<script></script><img src=/i/ID></script>-->x`
     - `<script>a<!--<script>b</script>'<img src=/i/ID>'</script>c`
     - `<!--><script>var a="-->";'<img src=/i/ID>'</script>`
     - `<svg><![CDATA[ > <img src=/i/ID> ]]></svg>`
   - In each, the script or CDATA text gets the fixed viewer address. No new reach.
2. **`srcset` is split on every comma, unlike the browser's parse.**
   - `data:image/png,/i/ID 2x` becomes `data:image/png,https://speck.page/i/ID 2x`.
   - `/a/x,/i/ID 1x` becomes `/a/x,https://speck.page/i/ID 1x`.
   - In both, part of an address that is not exactly `/i/<id>` is edited. The page already chose that address's origin and the policy still decides, so there is no new reach.
3. **The README mixes old and new tests.** The "Tests: …chat-preview.test.ts and look-in-chat.test.mjs (the text is the viewer's file…)" sentence now ends the T-0142 paragraph, but it describes the T-0096 look tests.
