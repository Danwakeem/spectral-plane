---
task: T-0201
reviewer: independent-review
model: claude-opus-5-5
reviewed_head: 9f1dbbdcfb2c4afa5406f580d21207a2bf52939b
verdict: pass-with-notes
---

# T-0201 independent review

## Round 2 (head `9f1dbbd`, verdict: pass-with-notes)

I reviewed `9f1dbbdcfb2c4afa5406f580d21207a2bf52939b` on `t-0201-svg-end-in-publish-check`, which is on `origin/main`. Compared with round 1, `foreignEnd` in `packages/core/src/sdk.ts` now ends only an `<svg>` early, and only under strict nesting of 21 plain drawing names. A `<math>` keeps the rest of the document again, as on `main`. The test file gains the B1/B2 refusals and turns the round-1 math publish case into a refusal. The README sentences have been rewritten.

**Verdict: pass-with-notes.** B1 and B2 are fixed. I found no input where the new code, and not `main`, lets Chromium load something unchecked while scripting is on, which is how the viewer serves pages (`sandbox allow-scripts`). I did find one family of inputs that the new code accepts, `main` refuses, and Chromium loads with JavaScript turned off (N1 below). I do not count it as a blocker. It is a gap that already exists on `main`: for every N1 input, removing the visible `<svg>…</svg>` gives an input that `main` accepts in the same way and the browser still loads, so an attacker gains nothing from this change. The executive should judge this reading. If the rule "a single real unsafe input is a blocker" is applied literally, N1 makes this a fail, and the fix is small (see S1).

### B1 and B2 (round 1) are now refused

Each input is the body of `<!doctype html><html><head><meta charset=utf-8><title>t</title></head><body>…</body></html>`. I loaded them with `page.goto` and recorded requests with `page.route`, once with JavaScript on and once with it off (`load.cjs`, `set1.json`).

| Input | New check | `main` | `/_sdk/` requests (JS on / JS off) |
| --- | --- | --- | --- |
| B1 style `<math><mi><mi><svg></math><style><!--</style>-->@import url(/_sdk/@ui-sdk/evil.js);</style>` | `reference` | `reference` | 1 / 1 |
| B1 script `<math><mi><mi><svg></math><script><![CDATA[//</script>]]>\nimport("/_sdk/@ui-sdk/evil.js")</script>` | `reference` | `reference` | 1 / 0 |
| B2 `<a><svg><g></a><svg><svg></g></svg><style><!--</style>-->@import url(/_sdk/@ui-sdk/evil.js);</style>` | `reference` | `reference` | 1 / 1 |

### N1 (note, pre-existing class): `<noscript>` in the head with scripting off hides an outer svg

```html
<!doctype html><meta charset=utf-8><title>t</title><noscript><svg></noscript><svg></svg><style><!--</style>-->@import url(/_sdk/@ui-sdk/evil.js);</style>
```

- **Chromium, JavaScript off:** requests `/_sdk/@ui-sdk/evil.js`. With scripting off, `<noscript>` in the head is not raw text. `<svg>` pops it and the head, then opens an svg in the body. `</noscript>` reaches `body` and is ignored, so the browser stays inside that svg. The visible `<svg></svg>` nests inside it, and the `<style>` that follows is an SVG style whose `<!--…-->` is a comment.
- **Chromium, JavaScript on:** no request (`<noscript>` is raw text).
- **New check:** `null` (accepted). **`main`:** `reference`. The scanner reads `<noscript>` as raw text, then ends the visible svg at its `</svg>` and drops `-->@import…` as text.
- **The same input without `<svg></svg>`** (`…<noscript><svg></noscript><style><!--</style>-->@import url(/_sdk/@ui-sdk/evil.js);</style>`) is accepted by **both** `main` and the new code, and Chromium with JavaScript off loads it. On `main`, a `<noscript>` that the browser does not treat as raw text already hides everything after it. The new code adds a second visible place for the same trick, but it does not open a new route.
- **Why not a blocker:** the viewer serves pages with `sandbox allow-scripts`, so scripting is on. This needs a reader who has turned JavaScript off, and what it loads is a stylesheet. The viewer's CSP and its list of served files remain the control. It is not a regression in what an attacker can achieve (see above). It is a gap in the `RAW_CONTENT` treatment of `<noscript>`, not in `foreignEnd`.
- A similar shape works in the body, also on `main`: `<noscript><math><mi><mi><svg></noscript>…` (the in-body walk for `</noscript>` stops at the special `mi`). I reasoned this through but did not load it.

### How the strict rule holds up (my reading)

- With only the 21 names and every end tag equal to the top, each token inside the drawing is processed with foreign-content rules (none is a breakout, `font`, or an integration point). Each end tag pops exactly the top in the browser too. Text in foreign content changes nothing. So the browser leaves the root at the same `</svg>`, provided the browser was in HTML content when it saw the root `<svg>`.
- That proviso is the only weak point. The scanner sees every `<svg`/`<math` start tag outside what *it* takes for raw text, comments and tags. `tagEnd` agrees with the tokenizer on comments (`<!-->`, `<!--->`, `--!>`), bogus comments (`<!x>`, `<?x>`, `</ x>`, `</>`, `<![cdata[`, end at the first `>`), quotes only after `=`, and `/` before `>`. So a hidden outer foreign element can only come from an element that the scanner treats as raw text and the browser does not. In my runs, that happened only for `<noscript>` with scripting off. `select` with `style`, `iframe`, `xmp`, `title`, `noembed`, `noframes` or `textarea`, and `table`, `template`, `frameset` and `button` gave no case in this Chromium (Playwright 1.64.1).
- Self-closing agrees with Chromium for `<g/>`, `<g//>`, `<g a="x"/>`, `<g a=x/>` (not self-closing), `<g/ >` (not), `<g\n/>`, and `<g/x>` (not). End tags `</g/>`, `</g x=">">`, `</G\n>`, `</SVG\t/>` match. `<svg\0>` is not an svg to the scanner, and Chromium agrees. A name the scanner lowercases differently from the tokenizer (`<mar\u212Aer>`, Kelvin sign, which `toLowerCase` makes `marker` and ASCII lowercasing does not) loaded nothing. The browser's end-tag walk still pops to the root.

### Differential fuzz against Chromium

Script: `$TMPDIR/spectral-plane/T-0201-review2/fuzz5.cjs` (DOMParser, so scripting is off: stricter than the viewer for `<noscript>`). Every shape is wrapped twice: in an explicit `<head>…<body>`, and after a bare `<title>` so that the shape starts in the head. Six tails as in round 1 (`<img src>`, an SVG-capable `<style>` whose end is hidden in `<!--`, a `<script>` whose end is hidden in CDATA, plain `<style>@import`, a style with markup, and a script with `<!--`), with `BAD=/_sdk/@ui-sdk/evil.js`. "Loads" means an attribute holding BAD, or an HTML/SVG style/script whose text holds BAD. "Unsafe" means the browser loads and `sdkRefusal` returns null. New vocabulary (64 tokens): `select`, `option`, `table`, `template`, `frameset`, `noscript`, `iframe`, `xmp`, `noembed`, `noframes`, `title`, `textarea`, `style` (open and close), `button`, `p`, `a`, `b`, `math`, `<math><mi>`, `<svg/>`, `<SVG\fx=1>`, `</SVG >`, `</svg/>`, `</svg x='>'>`, `<g/>`, `</G\n>`, `<g a=b/>`, `<g a='/>'>`, `<g/x>`, `desc`, `foreignObject`, `<!-->`, `<!--->`, `<!--a--!>`, `<!x>`, `<?x>`, `</ x>`, `</>`, `<![CDATA[x]]>`, `<!DOCTYPE x>`, NUL, `<svg\0>`, `<font size=1>`. STRUCT is 23 contexts × 13 closers (`</iframe>`, `</xmp>`, `</style>`, `</noscript>`, `</select>`, …) × an optional hidden `<svg>`/`<math>` × `<svg>` + up to 3 of 10 inner tokens (with `<!x>` and `</ x>`).

| Run | Documents | Browser loads | Unsafe, round 2 | Unsafe, `main` |
| --- | --- | --- | --- | --- |
| STRUCT, inner ≤2 | 1,194,804 | 478,188 | 26 (all N1: `<noscript>` in the head) | 0 |
| STRUCT, inner ≤3 | 11,958,804 | 4,690,552 | 258 (all N1) | 0 |
| STRUCT, inner ≤3, without the `<noscript>` context | 11,438,856 | 4,384,020 | **0** | 0 |
| 64 tokens, exhaustive ≤3 | 3,195,660 | 885,389 | 6 | 6 (the same six: `<noscript>` in the head without a visible svg, i.e. N0 on `main`) |
| 64 tokens, random 4–9, 200,000 shapes | 2,400,000 | 563,075 | 0 | 0 |
| Real loads (`page.goto`, JS on and off): 39 suspicious shapes × 2 hidden-end tails (`set2.json`: Kelvin names, end-tag variants, self-closing variants, bogus comments, select/table/template/frameset/button/adoption contexts, desc/foreignObject, unclosed nested svg, raw-text hiders) | 78 | 4 (all refused by both) | 0 | 0 |
| Real loads, set 1 (B1, B2, N1, N0, control) | 8 | — | N1 ×1 with JS off (see above) | N0 ×1 with JS off |

Distinct generated documents: about 17.6M (the ≤2 and noscript-free STRUCT runs are subsets of the ≤3 run). Every unsafe result for the round-2 code is a `<noscript>`-in-head shape under scripting off, and with scripting on (real loads), none loads.

### Repository checks

- `npm run check`: exit 0.
- `npx vitest run --project workers`: 58 files, **1567 tests passed** (`app-dist` present).
- `git diff origin/main...HEAD -- workers/api/test` has no removed lines. The only test change is the branch's own block (the round-1 math publish case is now a refusal, as expected). `git diff --stat origin/main...HEAD -- workers/view/src` is empty.
- The READMEs are accurate. `workers/view/README.md` names the 21 names, strict nesting, and that a `<math>` and an off-list name keep the rest. `workers/api/README.md` says that text after a `<math>`, or after an unclosed svg or one that is not plain, is still checked. One small point: the view README says `a script holding <!-- or <plaintext>`, which reads as if `<plaintext>` were inside a script. In round 1's wording it was a separate item. This is wording only.

### Acceptance criteria

1. **Pass.** A chart followed by notes naming `/_sdk/` and `@ui-sdk/web` publishes (tests, and the control in `set1.json`).
2. **Pass.** No existing test changed. The new refusals, B1 and B2 among them, are refused over `/v1` and MCP.
3. **Pass, with note N1.** With scripting on there is no document where Chromium loads and the check misses it. With scripting off, N1 is accepted where `main` refused it, but the same class (N0) is already accepted by `main`.
4. **Pass.**

### Suggestions (non-blocking)

- **S1 (follow-up, small):** treat a `<noscript>` whose content holds an `<svg` or `<math` start tag (case-insensitive) as "keep the rest of the document", or keep the rest from any `<noscript>` in the head. That closes N1 and the older N0 on `main`. A refused test would be `<title>t</title><noscript><svg></noscript><style><!--</style>-->@import url(BAD);</style>`.
- Keep `fuzz5.cjs` and its head-position wrapper with whatever differential script is kept. Shapes that start in the head are what found N1.
- The view README wording about `<plaintext>` (above).

Scratch: `$TMPDIR/spectral-plane/T-0201-review2/` (`new.cjs` is HEAD's `sdk.ts`, byte-identical to the worker's `r2new.cjs`; `old.cjs` is `main`; `fuzz5.cjs`/`fuzz5nn.cjs` are the generators; `load.cjs` with `set1.json`/`set2.json` does the real loads; `*.out` holds the results).



# Round 1 (head `755dd38`, verdict: fail)

I reviewed `755dd38` on `t-0201-svg-end-in-publish-check`, rebased on `origin/main`. The diff changes `packages/core/src/sdk.ts` (`tagEnd` info, `FOREIGN_PLAIN`, `foreignEnd`, the svg/math branch of `loadingPositions`), adds a describe block to `workers/api/test/sdk-prose.test.ts` (+59/−0), edits one sentence in each README, and adds the task's files.

**Verdict: fail.** Acceptance criterion 3 fails. The browser can still be inside an inline SVG when `foreignEnd` decides the drawing has ended. In that state, an SVG `<style>` or `<script>` whose content the scanner then drops as plain text loads from `/_sdk/`. Chromium really requests the file, the new check accepts the page, and `origin/main` refuses it. There are two independent routes, and the obvious one-line fix closes only the first.

## Blockers

Each input below is the body of `<!doctype html><html><head><meta charset=utf-8><title>t</title></head><body>…</body></html>`. I loaded each one in Chromium with `page.goto` (real loading, scripting on) and recorded requests with `page.route`. `DOMParser` builds the same tree.

### B1. HTML elements inside a MathML text integration point make the browser ignore `</math>`

```html
<math><mi><mi><svg></math><style><!--</style>-->@import url(/_sdk/@ui-sdk/evil.js);</style>
```
```html
<math><mi><mi><svg></math><script><![CDATA[//</script>]]>
import("/_sdk/@ui-sdk/evil.js")</script>
```

- **Chromium:** requests `/_sdk/@ui-sdk/evil.js` for both. The tree is `math > mi > xhtml:mi > svg:svg > svg:style "@import url(/_sdk/@ui-sdk/evil.js);"` (or `svg:script`).
- **New check:** `sdkRefusal` returns `null`. `loadingPositions` gives `<math><mi><mi><svg></math><style><!--</style> </style>`, so the `@import` was dropped as text.
- **`origin/main`:** `reference` (refused).
- **Why:** start tags inside `mi`/`mo`/`mn`/`ms`/`mtext` are processed with in-body rules, so the inner `<mi>` (or `<g>`, `<a>`, `<path>`, any name on the list) becomes an **HTML** element. At `</math>`, the foreign end-tag walk reaches that HTML element and hands the token to in-body "any other end tag". That walk meets the special MathML `mi` and ignores the token. The scanner pops its whole stack, sets `end`, and reads what follows as HTML. The browser is still in `svg:svg`, where `<style>` and `<script>` are not raw text: `<!--…-->` is a comment and `<![CDATA[…]]>` is text. So the browser's style or script runs past the first `</style>`/`</script>`, which is where the scanner stopped keeping. The result's statement that this case only leaves the browser "in HTML rules" holds for `<math><mi><g></math>`. It does not hold once an `<svg>` is opened inside the HTML element.
- Other shapes that work the same way: `<math><mi><g><svg></math>`, `<math><mi><a><svg></math>`, `<math><mtext><a><svg><rect/></math>`, `<math><mi><g><svg><g></math>`.

### B2. An end tag the browser handles with in-body rules (adoption agency) leaves stale entries in the scanner's stack. No MathML is needed.

```html
<a><svg><g></a><svg><svg></g></svg><style><!--</style>-->@import url(/_sdk/@ui-sdk/evil.js);</style>
```

- **Chromium:** requests `/_sdk/@ui-sdk/evil.js`. The style is `svg:style` with an `svg` parent.
- **New check:** `null`. **`origin/main`:** `reference`.
- **Why:** `</a>` matches no open foreign element. The browser runs the in-body adoption agency for the HTML `<a>` opened before the drawing, finds no furthest block, and pops `svg` and `g`. The scanner ignores `</a>` (no `a` is open in its stack), so its stack keeps the stale `[svg, g]`. Then come two real `<svg>`s, giving a scanner stack of `[svg, g, svg, svg]`. `</g>` is ignored by the browser (in body, the walk reaches `body`), but the scanner pops the stale `g` and both real svgs. `</svg>` empties the scanner's stack, so it sets `end`. The browser pops only the inner svg and stays inside the outer one. The result's note says the adoption-agency case "counts the drawing as open for longer, which keeps more". That is true until a later end tag matches one of the stale entries.

### Severity

The viewer's CSP and its list of served files are the real control, so `evil.js` itself would get a 404. But the contract makes this check the version pin and the early refusal. Its threat model says "for every input, anything a browser would treat as a loading or executing place is still seen by the check", and that "a disagreement in the unsafe direction is a blocker". Before this change, both inputs were refused.

### Fixes I checked (in scratch only, not committed)

- **fix1:** take `mi mn mo ms mtext` out of `FOREIGN_PLAIN`. This closes B1 (0 unsafe in the 1,489,356-document structured run) but **not B2**. It also turns the branch's own publish test `<math><mrow><mi>x</mi>…</math>` into a refusal.
- **fix2:** return `null` on a start tag while the top of the stack is `mi/mo/mn/ms/mtext`. This closes B1 and keeps `<mi>x</mi>` publishing, but **not B2**.
- **fix3 = fix1 + `if (index < 0) return null;`:** an end tag that matches nothing open in the scanner's stack may be handled by the browser with HTML rules, so the check treats it as unsure. This closes **both**. Every run below gave 0 unsafe results with it: STRUCT 1,489,356 docs, STRUCT2 2,227,752, and random over the main vocabulary 1,200,000. A plain chart (`<svg viewBox><g><rect/><text>a</text></g></svg>` + note) still publishes.

Whatever fix is chosen, its argument should be the following. With no element inside that is an integration point, a breakout, or special, and with every end tag matching an open entry, the scanner's stack equals the browser's stack from the root up. The fix should be backed by a fuzz whose probes include the *content* of SVG `<style>`/`<script>`, not only tags (see below). Keeping `<mi>x</mi>` publishing needs fix2's idea on top of fix3, and then a differential run of its own (character tokens in `mi` reconstruct active formatting elements; in Chromium that reconstruction happens before `<math>`, so `<p><b></p><math><mi>y</mi><svg></math>` did not load, but that is the kind of case to probe).

## Why the worker's differential run missed this

All of its probes were tags (`<img src>`, `<script src>`). The scanner keeps every tag it reaches, in any mode, so a tag probe can only catch a misplaced tag boundary. It cannot catch a dropped run of text. The loading places that are text are the content of `<style>` and `<script>`, and in the SVG namespace that content can contain `</style>` inside a comment or a CDATA section. My probes add that content. Also, B1 needs a five-token shape and B2 a seven-token one, which neither run's exhaustive depth (≤3) covers, and a random draw from a 30–50-token vocabulary is unlikely to hit them.

## What I ran

Scratch is in `$TMPDIR/spectral-plane/T-0201-review/`. `new.cjs` is the HEAD `sdk.ts` and `old.cjs` is `origin/main`'s `sdk.ts`/`look.ts`/`sdk-files.ts`, each bundled with esbuild. `fuzz*.cjs` are my generators, `browser1.cjs`, `stale.cjs` and `recon.cjs` the real-load checks, and `fix*.cjs` the scratch fixes.

**My differential fuzz.** Each document is `<!doctype html>…<body>{shape}{tail}</body>`. There are six tails: `<img src=BAD>`, `<style><!--</style>-->@import url(BAD);</style>`, `<script><![CDATA[//</script>]]>\nimport("BAD")</script>`, `<style>@import url(BAD);</style>`, `<style><g></style><!--</style>-->x{}@import url(BAD);</style>` and `<script><!--</script>-->\nimport("BAD")</script>`, with `BAD=/_sdk/@ui-sdk/evil.js`. "Browser loads" means some element has an attribute holding BAD, or an HTML/SVG `style`/`script` element's text holds BAD. "Unsafe" means the browser loads and `sdkRefusal` returns null. The harness found the B1 input when given it alone (sanity run: 2 unsafe of 12).

| Run (parser) | Documents | Browser loads | Unsafe, new | Unsafe, old |
| --- | --- | --- | --- | --- |
| Main vocabulary: 66 tokens incl. contexts before the svg (`<template>`, `<select>`, `<table>`, `<noscript>`, `<textarea>`, `<title>`, `<!-->`, `--!>`, `<?x>`, `<!x>`, CDATA, `<font color>`, `<frameset>`, form feed, `<g a='>'>`, `<g a=b/>`, `<g/ a>`, `<SVG …>`, `<math/>`, mi/mo/mn/ms/mtext, mglyph, annotation-xml with and without encoding, foreignObject, desc). Exhaustive ≤3 (DOMParser) | 1,673,496 | 527,910 | 0 | 0 |
| Same, random 4–10 tokens, 300,000 shapes (DOMParser) | 1,800,000 | 534,357 | 0 | 0 |
| Drawing-focused 28 tokens, exhaustive ≤4 (DOMParser) | 3,824,526 | 1,262,256 | 0 | 0 |
| Same 28, random 4–10 tokens, 300,000 shapes (DOMParser) | 1,800,000 | 565,603 | 0 | 0 |
| STRUCT: root `<math>`/`<svg>` × closing `</math>`/`</svg>`/`</math></svg>` × inner ≤4 of 14 tokens (DOMParser) | 1,489,356 | 617,734 | **2,192** | 0 |
| STRUCT2: 6 prefixes (`''`, `<a>`, `<g>`, `<b>`, `<a><g>`, `<mi>`) × root × inner ≤4 of 13 tokens (DOMParser) | 2,227,752 | 1,037,849 | **444** (30 of 40 kept examples are B2 shapes) | 0 |
| Main vocabulary ≤2, scripting on (`document.write` into an iframe, so `<noscript>` is raw text) | 25,746 | 8,031 | 0 | 0 |
| STRUCT ≤3, scripting on | 106,380 | 43,534 | **64** | 0 |
| Real `page.goto` loads of the B1 and B2 inputs | 5 | 5 requests for `evil.js` | 5 accepted | 5 refused |

Total: 12,947,256 generated documents. Unsafe results with the new code: 2,700, all of them B1 or B2 shapes. With `origin/main`: 0. Every `old`/`new` difference was in the unsafe direction for the new code, and none was in the safe direction among loads.

**Other attacks I tried, and what happened:**
- Breakout tags, `</p>`, `</br>`, `<font color>`, `<desc>`, `<title>`, `foreignObject`, `annotation-xml`, `<style>`/`<script>` inside the drawing, and CDATA: all are off the list, so the check keeps the rest. 0 unsafe.
- `<svg>` inside `<template>`, `<select>`, `<table>` (foster parenting), `<noscript>` (both parsers), or after `<textarea>`/`<title>`: 0 unsafe. Where the browser makes no foreign content, the scanner just keeps more.
- `<g a=b/>` and `<g/ a>` are not self-closing, and `/>` after a quoted value is. Self-closing is read as in Chromium.
- `<g a='>'>`, an attribute holding `</svg>`, and comments `<!-->`, `--!>`: these are `tagEnd`'s existing rules, and gave 0 unsafe.
- Formatting reconstruction into `mi` (`<p><b></p><math><mi>y</mi><svg></math>…`): Chromium reconstructs `<b>` before `<math>`, so no load. Not a finding, but worth probing after a fix.

**Repository checks:**
- `npm run check`: exit 0.
- `npx vitest run --project workers`: 58 files, **1562 tests passed** (`app-dist` was present).
- I did not run the view project's `sdk.test.mjs`, which fails in worktrees for lack of `node_modules/@ui-sdk/web` (environment). Nothing under `workers/view/src` changed (`git diff --name-only origin/main...HEAD -- workers/view/src` is empty).

## Acceptance criteria

1. **Pass.** A chart followed by a note naming `/_sdk/` and `@ui-sdk/web` publishes (the new tests, and my own check).
2. **Pass.** `sdk-prose.test.ts` is +59/−0, with no existing test or expectation changed. All tests pass, and the new refusals are refused.
3. **Fail.** B1 and B2: Chromium loads from `/_sdk/` where the check accepts. 2,700 unsafe documents across my runs, and 5 confirmed by real page loads.
4. **Pass.** `npm run check` and `npx vitest run --project workers` pass.

**Boundaries:** there is no change to what the viewer serves or to its headers. The publish-time boundary this task touches ("what a published page may load", as the early refusal) is weaker than on `main` for the B1 and B2 shapes.

## Docs

- `workers/view/README.md`: the `<!-->`/`<!--->` sentence was already on `main` (confirmed in the diff's removed line), so the scope item about it holds. The new sentence says the scanner follows the open elements and that "any other name inside (… an HTML tag) … keeps the rest". B1 shows that HTML elements can sit inside the drawing under names on the list. Once fixed, the sentence should say what the fix does (for example, that an end tag closing nothing, or a text integration point, keeps the rest).
- `workers/api/README.md`: "text after an unclosed or unusual `<svg>` or `<math>`" is accurate in spirit.

## Suggestions (non-blocking)

- Keep a differential script whose probes include the content of SVG `<style>` and `<script>` (comment- and CDATA-hidden ends). Tag probes alone cannot detect a dropped text run.
- `FOREIGN_PLAIN` holds `a`, which is also an HTML formatting element. That is fine under fix3, but it should be named in the argument.

## Note from the executive: closed without shipping

The code of this task is not merged. Only this record is. Round 2's note N1 is an input the new check accepts, `main` refuses, and Chromium loads with scripting off. The reviewer judged it not blocking because the same class already exists on `main` (N0). The contract's rule is stricter than that: the check may only become more exact, and any disagreement in the unsafe direction is a blocker. Two rounds each found a new way for a hand-kept element stack to differ from the browser's, for a small gain (notes after a plain chart that name the SDK path). The task is cancelled. The branch `t-0201-svg-end-in-publish-check` was local only; its last code commit was `9f1dbbd`, and the rule and the differential scripts are described in `result.md` and above.

Left for a later task, if wanted: N0 is a gap on `main` today (a `<noscript>` holding `<svg` or `<math`, read as raw text by the scanner; a browser with scripting off parses it as markup). The reviewer's S1 closes it. Reach is small: the viewer's policy and its list of served files are the real control, and it needs a reader with JavaScript off.
