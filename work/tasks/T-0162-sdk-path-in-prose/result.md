---
task: T-0162
author: worker
---

## Summary
The SDK publish check no longer reads plain text outside markup. `loadingPositions` (new, `packages/core/src/sdk.ts`) takes plain text outside markup out of the document, and `sdkRefusal` runs its existing rules on what is left. A paragraph that says "served under /_sdk/" or "the @ui-sdk/web package" now publishes and revises over `/v1` and MCP. No dependency was added; the viewer, its policy and the file list are untouched.

## What the check protects
From `sdk.ts`'s own header, `workers/view/README.md` ("Publish check") and the tests: the viewer serves only the exact listed `/_sdk/` files, and its CSP (`script-src`/`style-src` from `/_sdk/` only) blocks anything else. The header calls the check "a help to publishers, not a security control". Without it, a page naming a version we do not serve (`@ui-sdk/web@0.0.1`, `latest`, a CDN URL, an unlisted file, the old `workers.dev` host) would publish fine and then silently break in the browser (404, or blocked by the CSP), and a page pinned to an old version would keep loading only while that version happens to be served (R-0003 §4). The check turns that into an error at publish time with the version to use. All of that concerns a reference the browser acts on. Text a person reads is never fetched, so it needs none of it. Boundaries 1-3 (publish keys, take-down, what the viewer serves) are not touched: the viewer still serves only listed files.

## Files changed
- `packages/core/src/sdk.ts`: `loadingPositions`, `tagEnd`; `sdkRefusal` calls them first.
- `packages/core/src/capabilities.ts`: refusal message says where the rules apply and that text a person reads is not checked (every substring the tests assert is kept).
- `workers/api/test/sdk-prose.test.ts` (new): acceptance 1 and 3, plus the hidden forms of threat 2.
- `workers/view/test/sdk.test.mjs`, `workers/api/test/revise.test.ts`: four and two expectations moved to a loading position (below).
- `workers/api/README.md`, `workers/view/README.md`: the refusal now described as applying to loading positions.

## What is kept and what is dropped (threat 3)
Dropped: each run of plain text outside every tag, comment and raw-text element, replaced by one space. Kept and judged as before: every tag with all its attributes, every comment (ending only at `-->` or `--!>`) and declaration, and the content of `script`, `style`, `title`, `textarea`, `xmp`, `iframe`, `noembed`, `noframes`, `noscript`, each to its own end tag.
Fail closed (fix round, after review found five inputs read as text that Chromium loads): from the first `<svg` or `<math` start tag, `<plaintext>`, an unterminated construct, an `=` that does not follow an attribute name (a browser reads it as the start of a name), or a script holding `<!--`, the rest of the document is kept. A tag is read attribute by attribute: a quote opens a value only after `=`. `title` and `textarea` are kept, not dropped.
Not claimed: that this matches every browser. It builds no tree and has no insertion modes; it keeps more where it is unsure, and it was tested on the inputs listed below, not proven. Like the whole check it is a help to publishers; the viewer's CSP and file list are the control.
Consequence: text after an inline `<svg>` or `<math>` element is still checked, and so is prose inside `<title>`, `<textarea>`, `<noscript>` and comments. Acceptance 1 (ordinary prose) does not need those.

## Existing tests whose expectation changed (acceptance 2)
All were refusals of plain text outside any tag, now accepted because it is plain text outside markup. Each test now puts the same text in a loading position and expects the same refusal:
1. `revise.test.ts`, "an unsupported SDK version": `${html}/_sdk/@ui-sdk/web@9.9.9/x.js` is now in a `<script src>`.
2. `revise.test.ts`, "holds new html to the publish checks": `${html}@ui-sdk/web@9` is now `<script src="@ui-sdk/web@9">`.
3. `sdk.test.mjs`, "names the decode limit when percent-escapes are nested too deeply": the deep escape was in a `<p>`; now `<p title="…">`.
4. `sdk.test.mjs`, same for "character references".
5. `sdk.test.mjs`, "refuses a longer path whose first 2048 characters…": it passed a bare string as the whole document; the same bytes now follow `<a href=` (an unterminated tag, so the 2048 boundary is unchanged).
6. `sdk.test.mjs`, the two performance tests ("a 1 MiB document built to repeat work", and "1 MiB of vendored…", all three lines): their input is now inside an attribute (`<a href="…`, `<a href=FILE …`), so they measure the path judging again; the first version of this task left some of them as bare text, which now passes without judging anything.
Everything else in `sdk.test.mjs` (282 tests, every encoding) passes untouched.

## Acceptance criteria
1. `sdk-prose.test.ts`, "publishes and revises over /v1 and MCP" (it reads each version back and compares it with what was sent): prose naming `/_sdk/`, `_sdk/@ui-sdk/web@9.9.9/x.js`, `@ui-sdk/web`, `@speck/look@9.9.9`, a CDN URL, an import line in `<pre>`, a `>` in an attribute: published and revised both ways.
2. See above.
3. `sdk-prose.test.ts`, "a reference in a place a browser loads from is still refused": script `src`, stylesheet `href`, `import` in a script, `url()` in a style, plus inline style, `srcset`, meta refresh, `srcdoc`, SVG `href`, entity-encoded attribute, `>` inside an attribute, unclosed tag, comment, `noscript`, `template`, `<svg><title>`, text after a `textarea`, a script holding `<!--`, a fake `</scripts>`, upper-case tags and an import map, and the five review inputs (a comment holding `>` and quotes, an `=` starting an attribute name, svg `<style>` and `<script>` content, svg CDATA); each over `/v1` and MCP with identical errors.
4. Commands below.

## Verification
- `npx tsc --noEmit -p .`: no output (pass).
- Fix round: `npx tsc --noEmit -p .` no output; `npx vitest run --project workers sdk-prose revise`: 3 files, 97 tests passed; `npx vitest run --project view sdk.test`: 1 file, 282 tests passed.
- First round: `npx vitest run --project workers`: 53 files, 1395 tests passed.
- `npx vitest run --project view`: 15 files, 443 tests passed (includes all of `sdk.test.mjs`).
- `scripts/work-check lint`: see the final report.

## Limitations / proposals
- Text after an inline `<svg>`/`<math>`, and prose in `<title>`, `<textarea>`, `<noscript>` or a comment, is still refused (kept on purpose). A page with an svg and a prose mention afterwards still needs the old workaround.
- `npx vitest run --project smoke` (first round): 1 file, 55 tests passed. Not re-run in the fix round.
- No browser test: nothing the viewer serves changed.
