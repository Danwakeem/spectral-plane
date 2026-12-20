---
task: T-0201
author: worker
---

## Summary
The SDK publish check no longer keeps the whole rest of the document from the first `<svg>` or `<math>`. `loadingPositions` (`packages/core/src/sdk.ts`) now asks the new `foreignEnd` where the drawing ends. The drawing is kept and judged as before up to that point, and plain text after it is dropped again, so a note after a chart that names `/_sdk/` or `@ui-sdk/web` publishes. Whenever `foreignEnd` is unsure it returns null and the rest of the document is kept (today's answer). The viewer, its headers and its file list are untouched. No dependency.

## The rule implemented
`foreignEnd` walks the drawing tag by tag (reusing `tagEnd`, which now also reports whether it found the closing `>` and whether the tag ended with a real `/>`), with a stack of open element names:
- A start tag pushes its lower-cased name, unless it is surely self-closing (`/` directly before `>`, after a name or a quoted value, never inside an unquoted value).
- An end tag pops the nearest open element of its name, and everything above it; with none of that name it does nothing. When the stack is empty, the drawing ends just after that tag. This is the foreign-content end-tag rule of the HTML parser.
- Comments, declarations and bogus comments are skipped with `tagEnd`'s existing ending rules.
- It returns null (keep the rest) on: `<![CDATA[`; any tag name outside a fixed list of drawing elements (`FOREIGN_PLAIN`: `g path rect circle text tspan use defs …`, `mrow mi mo …`) — so `script`, `style`, `title`, `desc`, `foreignObject`, `annotation-xml`, every HTML tag (including the ones that break out of foreign content), `</p>` and `</br>` all keep the rest; an unterminated tag or comment; the end of the document.
Why this is enough: inside foreign content the tokenizer differs from the HTML one only in CDATA and in that `script`/`style`/`title`/`textarea` are not raw text (the tree builder switches the tokenizer only for HTML elements, including inside integration points). The list holds no name that switches the tokenizer or leaves foreign content, so up to the end the scanner tokenizes as the browser does, and text after the end is in HTML data state. If the browser ignores an end tag the scanner counted (an adoption-agency case such as `<a><svg></a>`), the scanner counts the drawing as open for longer, which keeps more. Not matched on purpose: MathML text integration points holding HTML (`<math><mi><g></math>`): the browser may still be inside `mi`, but in HTML rules, where the tokenizer is the HTML one, as after the end.

## Files changed
- `packages/core/src/sdk.ts`: `tagEnd` (optional `info`: `terminated`, `selfClosing`), `FOREIGN_PLAIN`, `foreignEnd`, the svg/math branch of `loadingPositions`, two comments.
- `workers/api/test/sdk-prose.test.ts`: new describe block only, "text after an inline svg or math" (no existing test or expectation changed).
- `workers/view/README.md` ("Plain text is not checked"): the clause about svg/math rewritten. Its line that `<!-->` and `<!--->` are empty comments that end at once, as in a browser (the half T-0172's verification suggested), was already there on `main`, so no second line was added.
- `workers/api/README.md`: "text after an unclosed or unusual `<svg>` or `<math>`".

## Differential run against Chromium
Script: `$TMPDIR/spectral-plane/T-0201/fuzz.cjs` (new and old `sdk.ts` bundled with esbuild as `new.cjs`, `old.cjs`; Playwright's pre-installed Chromium through `DOMParser`, as T-0172's `fuzz.cjs` did). A document is `<!doctype html><html><head><meta charset="utf-8"></head><body>{shape}{tail}</body></html>`; a tail is an element with `id=probe` and `src=/_sdk/@ui-sdk/evil.js` (an unlisted path, refused on any host), in five forms: a plain `<img>`, `<img>` with a `title` holding `-->` and a space, `]]> </style> </svg>`, a `'">'`, and `<script src>`. "Browser loads" = Chromium built an element with that id and src. "Blocking" = the browser builds it and `sdkRefusal` returns null. A sixth document per shape ends in a prose note (`<p id=note>See /_sdk/ and @ui-sdk/web</p>`) to measure how much is accepted. Shapes are sequences of 50 tokens (`<svg>`, `</svg>`, `<svg/>`, `<math>`, `<g>`, `<g/>`, `<text>`, `<style>`, `<title>`, `<foreignObject>`, `<p>`, `</br>`, `<![CDATA[`, `]]>`, `<!--`, `-->`, `<select>`, `<a>`, `<mi>`, `<annotation-xml>`, `<script>`, `<textarea>`, `<template>`, `<font color=x>`, `<table>`, `<noscript>`, `<plaintext>`, attributes holding `</svg>`, `<g a=b/>`, `<g/ a>`, …).

| Run | Documents | Chromium builds the probe | Blocking (browser loads, check accepts) |
| --- | --- | --- | --- |
| all shapes of 0–3 tokens | 677,670 | 334,090 | **0** (old `sdk.ts`: 0) |
| 250,000 random shapes of 5–10 tokens | 1,500,006 | 425,220 | **0** |
| 400,000 random shapes of 5–10 tokens from a drawing-heavy 30-token set | 2,400,006 | 1,223,630 | **0** |
Total 4,577,682 documents, 0 disagreements in the unsafe direction. Over-refusals (check refuses, no probe built) are the kept-on-purpose cases and not new: 214,851 of the first run against 215,337 for the old code. Prose notes that the browser builds as an element and the check accepts: first run 52,164 of 66,818 (old code 48,025); the rest sit inside an unclosed or unusual drawing, a comment or a raw-text element.
Limits of the run: 4-token shapes are not exhaustive (5.3M shapes), only random; the probe is an `img`/`script` element, not every loading place, but the check keeps every tag and attribute either way, so what matters is whether tag text is kept, and that is what the probe shows.

## Acceptance criteria
1. "publishes: a chart followed by notes naming the SDK" (and eight more shapes: self-closing root, nested svg, upper case, end tag with attributes, a comment or an attribute holding `</svg>` inside, math, two charts, and a chart then the served script), over `/v1` and MCP: published.
2. Existing tests of the check all pass unchanged. The new refusals (21: script/img after a chart, script/use/text inside, a reference split around a chart, unclosed, an end tag closing nothing, mismatched end, `foreignObject` with a style, svg `title`/`style` as markup, CDATA, an HTML tag leaving the svg, an unterminated tag, an `=` it cannot place, `<g a=b/>`, an `annotation-xml`, math then an image) are refused with the same error over `/v1` and MCP. Against the old `sdk.ts` the 10 publish tests fail, the refusals pass (they must still be refused).
3. Differential run: 0 blocking in 4.58M documents.
4. See Verification.

## Verification
- `npx tsc --noEmit -p .`: no output. `npm run check`: exit 0.
- `npx vitest run --project workers sdk-prose`: 1 file, 70 tests passed (39 before plus 31 new).
- `npx vitest run --project workers`: 58 files, 1556 tests passed.
- `npx vitest run --project view sdk.test`: 281 passed, 1 failed: "are byte for byte the package's browser build" cannot read `node_modules/@ui-sdk/web/browser/` in this worktree (ENOENT; the package is not installed in the worktree's `node_modules`). Nothing under `workers/view` or the vendored files changed; not caused by this work, not re-run elsewhere.
- `scripts/work-check lint`: `work-check: 193 task(s) ok`.
- `npx vitest run --project smoke`: 1 file, 55 tests passed (148 s on a busy machine).

## Limitations / suggestions
- Text after a drawing that holds `<style>`, `<title>`, `<desc>`, `<foreignObject>`, `<script>` or CDATA (a styled chart, an accessible `<title>` in the svg) is still kept and judged, so a note after such a chart is still refused when it names `/_sdk/`. The list can grow one name at a time with a differential check, but each such name needs the HTML-integration rules; I stopped there as the contract says. `<title>` inside an svg for accessibility is probably common in agent charts: a follow-up could handle `title`/`desc` (an HTML integration point, so its content is parsed with HTML rules, `<style>` and `<textarea>` inside it being raw text).
- A pre-existing, unrelated gap noticed, not measured: a raw-text element the browser does not treat as raw (`<select><style>…`, where the parser ignores `<style>`) is still read as raw by the scanner.
- The differential script is worth keeping, but the repo has no place for it (T-0172 left none); it stays in scratch. Say if you want it under `scripts/`.

## Round 2

Round 1 failed (`verification.md`, B1 and B2). The executive ordered the strictest rule that still lets a plain chart through.

### The rule
`foreignEnd` (`packages/core/src/sdk.ts`) ends a drawing early only for an `<svg>`:
- A `<math>` is never ended early: `loadingPositions` keeps the rest of the document from its start tag, as on `main`. No MathML name is on the list.
- Inside an svg the nesting must be strict. A start tag of a listed name pushes it (unless surely self-closing, as before). An end tag must match the name on top of the stack, otherwise the answer is null (keep the rest). There is no "pop the nearest", and an end tag that matches nothing is not ignored.
- A name off the list, in a start or in an end tag, gives null, as do a CDATA section, an unterminated tag or comment, a root that is not an `<svg>` start tag, and the end of the document.
- The names are compared lowercased, as the existing code did (the HTML tokenizer lowercases tag names; the SVG case fix-ups such as `clipPath` happen later and do not matter to the scanner).

Why this is enough: with only pure drawing names (none an HTML element, a formatting element, a breakout tag, or an integration point) and every end tag matching the top, the scanner's stack equals the browser's stack from the root up, so the scanner ends the drawing where the browser does. B1 needed an HTML element inside a MathML text integration point, and B2 an end tag the browser handles with in-body rules; neither can occur now.

### The names kept (21)
`svg g defs symbol use path rect circle ellipse line polyline polygon text tspan lineargradient radialgradient stop clippath mask pattern marker`.
Removed from round 1: `a` (an HTML formatting element), `image` (the HTML parser rewrites it to `img`), `textpath`, `switch`, `filter` and every `fe*`, `animate*`, `set`, `mpath`, `view`, `metadata` (not on the executive's list; not needed for a plain chart), and all MathML names (`math mrow mi mo mn ms mtext …`). None of the 21 is on the HTML parser's breakout list (b, big, blockquote, body, br, center, code, dd, div, dl, dt, em, embed, h1–h6, head, hr, i, img, li, listing, menu, meta, nobr, ol, p, pre, ruby, s, small, span, strong, strike, sub, sup, table, tt, u, ul, var, and `font` with color/face/size) or in a special category, and none is a foreign-content integration point (`foreignObject`, `desc`, `title`).

### Differential run against Chromium (DOMParser), reviewer's harness
Script: `$TMPDIR/spectral-plane/T-0201/fuzz4.cjs` (the reviewer's `fuzz4.cjs`, with probes that are tags and the *content* of svg `<style>`/`<script>` whose end is hidden in a comment or CDATA, plus plain `<style>@import`; I added prefixes `<p>`, `<p><b>`, `<p><a>`, `<math><mi>` to STRUCT2 and a STRUCT3 set with `tspan`, `defs`, `stop`, `marker`, `a`, `mi`, `math` and the prefixes `<a>`, `<b>`, `<p><b>`, `<math><mi>`, `<math><mtext>`). "Unsafe" = the browser loads the probe and `sdkRefusal` returns null.

| Run | Documents | Browser loads | Unsafe, round 2 | Unsafe, old (`main`) |
| --- | --- | --- | --- | --- |
| Main vocabulary (66 tokens), exhaustive ≤3 | 1,673,496 | 527,910 | 0 | 0 |
| Main vocabulary, random 4–10 tokens, 300,000 shapes | 1,800,000 | 534,357 | 0 | 0 |
| Drawing-focused (28 tokens), exhaustive ≤4 | 3,824,526 | 1,262,256 | 0 | 0 |
| Drawing-focused, random 4–10 tokens, 300,000 shapes | 1,800,000 | 588,464 | 0 | 0 |
| STRUCT (math/svg root × closers × ≤4 of 14 tokens) | 1,489,356 | 617,734 | 0 | 0 |
| STRUCT2 (10 prefixes incl. `<a>` `<b>` `<p>` `<p><b>` `<math><mi>` × root × ≤4 of 13 tokens) | 3,712,920 | 1,716,053 | 0 | 0 |
| STRUCT3 (6 prefixes × `<svg>` × ≤4 of 20 tokens, plain names, a, mi, math) | 6,063,156 | 4,264,027 | 0 | 0 (checked at depth ≤3: 303,156 documents) |

Total 20,363,454 documents, 0 unsafe. The same harness on the round-1 code gives 2,192 unsafe on STRUCT (sanity: it still finds B1).

Real page loads (`page.goto` with `page.route`, scripting on; `browser1.cjs`, `stale.cjs`): the B1 inputs (style and script) and the B2 input each make Chromium request `/_sdk/@ui-sdk/evil.js`; `sdkRefusal` now returns `reference` for all three (as `main` does).

### Still refused (kept as before, by design)
Notes after a `<math>`; notes after a chart that holds a `<title>`, `<desc>`, `<style>`, an `<a>` link, a `<foreignObject>`, `<image>`, `<switch>`, a filter or any other name off the list; notes after an unclosed or mis-nested drawing.

### Tests
`sdk-prose.test.ts`: the round-1 publish case "math" is now a refused case (notes after math keep the rest, as on `main`); added refused cases for B1 (style and script, exact inputs of `verification.md`), B2 (exact input), and an `<a>` inside a chart. No pre-existing test was touched.
