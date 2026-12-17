---
task: T-0162
author: worker
---

## Summary
The SDK publish check now judges only what a browser loads or resolves an address from. `loadingPositions` (new, `packages/core/src/sdk.ts`) takes the text a person reads out of the document, and `sdkRefusal` runs its existing rules on what is left. A paragraph that says "served under /_sdk/" or "the @ui-sdk/web package" now publishes and revises over `/v1` and MCP. No dependency was added; the viewer, its policy and the file list are untouched.

## What the check protects
From `sdk.ts`'s own header, `workers/view/README.md` ("Publish check") and the tests: the viewer serves only the exact listed `/_sdk/` files, and its CSP (`script-src`/`style-src` from `/_sdk/` only) blocks anything else. The header calls the check "a help to publishers, not a security control". Without it, a page naming a version we do not serve (`@ui-sdk/web@0.0.1`, `latest`, a CDN URL, an unlisted file, the old `workers.dev` host) would publish fine and then silently break in the browser (404, or blocked by the CSP), and a page pinned to an old version would keep loading only while that version happens to be served (R-0003 §4). The check turns that into an error at publish time with the version to use. All of that concerns a reference the browser acts on. Text a person reads is never fetched, so it needs none of it. Boundaries 1-3 (publish keys, take-down, what the viewer serves) are not touched: the viewer still serves only listed files.

## Files changed
- `packages/core/src/sdk.ts`: `loadingPositions`, `tagEnd`; `sdkRefusal` calls them first.
- `packages/core/src/capabilities.ts`: refusal message says where the rules apply and that text a person reads is not checked (every substring the tests assert is kept).
- `workers/api/test/sdk-prose.test.ts` (new): acceptance 1 and 3, plus the hidden forms of threat 2.
- `workers/view/test/sdk.test.mjs`, `workers/api/test/revise.test.ts`: four and two expectations moved to a loading position (below).
- `workers/api/README.md`, `workers/view/README.md`: the refusal now described as applying to loading positions.

## What is kept and what is dropped (threat 3)
Dropped: only each run of text outside every tag in the data state, replaced by one space. Kept as is: every tag with all its attributes, comments, declarations and `<!`/`<?` constructs, and the content of `script`, `style`, `title`, `textarea`, `xmp`, `iframe`, `noembed`, `noframes`, `noscript`; `<plaintext>` and anything after a construct not understood (end tag never found, a script holding `<!--`) keeps the rest of the document.
Why each choice is safe:
- A `<` followed by a letter, `/`, `!` or `?` always begins a tag or comment in a browser, so every other `<` is text.
- A tag ends at the first `>` outside a quoted value, where every `=` is taken to open a value (a browser only does so after an attribute name). The result can only end later than a browser's, and kept text longer than needed is refused more, never less.
- A comment or declaration ends at its first `>`: a browser's ends at or after that, and what lies between is not loaded anyway.
- Raw-text content is kept to its own end tag (`</name` followed by whitespace, `/` or `>`), as a browser ends it. `title` and `textarea` are kept, not treated as text, because inside an SVG `<title>` is markup and in some modes the tree builder ignores the start tag; I cannot tell here, so they are loading positions. Cost: prose inside `<title>` or `<textarea>` is still refused.
- Script `<!--` (the double-escaped state) keeps the rest of the document.
No tree is built: there is no stack, no insertion mode and no foreign-content rule, so the check cannot disagree with a browser about structure, only be stricter.

## Existing tests whose expectation changed (acceptance 2)
All were refusals of plain text outside any tag, now accepted because a browser fetches nothing from it. Each test now puts the same text in a loading position and expects the same refusal:
1. `revise.test.ts`, "an unsupported SDK version": `${html}/_sdk/@ui-sdk/web@9.9.9/x.js` is now in a `<script src>`.
2. `revise.test.ts`, "holds new html to the publish checks": `${html}@ui-sdk/web@9` is now `<script src="@ui-sdk/web@9">`.
3. `sdk.test.mjs`, "names the decode limit when percent-escapes are nested too deeply": the deep escape was in a `<p>`; now `<p title="…">`.
4. `sdk.test.mjs`, same for "character references".
5. `sdk.test.mjs`, "refuses a longer path whose first 2048 characters…" and "judges 1 MiB…": they passed a bare string as the whole document; the same bytes now follow `<a href=` / `<a href="` (an unterminated tag, so the reference still ends with the document and the 2048 boundary is unchanged).
Everything else in `sdk.test.mjs` (282 tests, every encoding) passes untouched.

## Acceptance criteria
1. `sdk-prose.test.ts`, "publishes and revises over /v1 and MCP": prose naming `/_sdk/`, `_sdk/@ui-sdk/web@9.9.9/x.js`, `@ui-sdk/web`, `@speck/look@9.9.9`, a CDN URL, an import line in `<pre>`, a `>` in an attribute: published and revised both ways.
2. See above.
3. `sdk-prose.test.ts`, "a reference in a place a browser loads from is still refused": script `src`, stylesheet `href`, `import` in a script, `url()` in a style, plus inline style, `srcset`, meta refresh, `srcdoc`, SVG `href`, entity-encoded attribute, `>` inside an attribute, unclosed tag, comment, `noscript`, `template`, `<svg><title>`, text after a `textarea`, a script holding `<!--`, a fake `</scripts>`, upper-case tags and an import map; each over `/v1` and MCP with identical errors.
4. Commands below.

## Verification
- `npx tsc --noEmit -p .`: no output (pass).
- `npx vitest run --project workers`: 53 files, 1395 tests passed.
- `npx vitest run --project view`: 15 files, 443 tests passed (includes all of `sdk.test.mjs`).
- `scripts/work-check lint`: see the final report.

## Limitations / proposals
- Prose inside `<title>`, `<textarea>`, `<noscript>` or a comment is still refused (kept on purpose, above). A page that needs that can still break the word the old way; none was reported.
- `npx vitest run --project smoke` was started but not waited for; the smoke tests do not touch the check.
- No browser test: nothing the viewer serves changed.
