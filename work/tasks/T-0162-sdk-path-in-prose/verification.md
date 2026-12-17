---
task: T-0162
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 43c690fabee228af6d8fd5c2d1dac010d95a9cea
verdict: pass-with-notes
---

# T-0162 verification

Two rounds. Round 2 (43c690f) is at the end; round 1 (659bd7b) follows as written then.

One round, risk `boundary`. I reviewed `git diff origin/main...HEAD` at 659bd7b (branch `t-0162-sdk-prose`) and read the contract before `result.md`. I changed no tracked file except this one. Scratch: `$TMPDIR/spectral-plane/T-0162/review/`. There I bundled the branch's `packages/core/src/sdk.ts` and origin/main's copy with esbuild (`new.mjs`, `old.mjs`), ran the same inputs through both (`probe.mjs`), and loaded each input in headless Chromium through Playwright, recording every request under `/_sdk/` (`browser.cjs`).

## Criteria

1. **Prose that names `/_sdk/` and `@ui-sdk/web` publishes and revises over MCP and `/v1`: pass.** `workers/api/test/sdk-prose.test.ts`, "publishes and revises over /v1 and MCP" publishes the same prose page with `httpPublish` (201) and with the MCP `publish_artifact` tool (`isError: false`). It then revises with `POST /v1/artifacts/{id}/versions` (201) and with the MCP `revise_artifact` tool (`isError: false`). That covers both adapters for both operations. The prose holds `/_sdk/`, `_sdk/@ui-sdk/web@9.9.9/x.js`, `@ui-sdk/web`, `@speck/look@9.9.9`, an import line in `<pre>` and a CDN URL. Minor: the test's name says "stored unchanged", but it does not read the stored html back.
2. **Changed existing expectations are only plain-text refusals: pass.** The diff changes these lines and no others: `revise.test.ts` lines 601 and 617 (text after `</html>`, now inside `<script src>`); `sdk.test.mjs` "names the decode limit" for percent-escapes and character references (moved from `<p>` text to a `title` attribute); and the 2048-character and 1 MiB tests (a bare string is now the value of an unterminated `<a href=`, so the reference still ends at the end of the document and the 2048 boundary is unchanged: `toHaveLength(2049 + 8)`, and `URL(...).pathname` is still `FILE`). In every changed case the old input was text outside any tag, which a browser does not fetch. The same text now sits in a loading position and gives the same answer. All 282 tests in `sdk.test.mjs` pass.
3. **Loading positions are still refused: pass.** `sdk-prose.test.ts` refuses a script `src`, a stylesheet `href`, an `import` in a script and `url()` in a `<style>`, plus 17 hidden forms. Each runs over `/v1` and MCP, and the test asserts the MCP `structuredContent.error` equals the HTTP error.
4. **Commands: pass** (see below).

Commands, run in the worktree:
- `npx tsc --noEmit -p .`: no output, exit 0.
- `npx vitest run --project workers sdk-prose revise`: `Test Files 3 passed (3)`, `Tests 91 passed (91)`.
- `npx vitest run --project view sdk.test`: `Test Files 1 passed (1)`, `Tests 282 passed (282)`.
- `scripts/work-check lint`: `work-check: 158 task(s) ok`.

## Adversarial checks

The table shows `sdkRefusal` on origin/main, `sdkRefusal` on the branch, and what Chromium requested. `BAD` is `/_sdk/@ui-sdk/evil.js`.

| Input (inside `<body>`) | main | branch | Chromium |
| --- | --- | --- | --- |
| `<!-- > <a title=" --> <img title='"> ' src=BAD>` | reference | **null** | **requests BAD** |
| `<a ="><img alt='">' src=BAD>` | reference | **null** | **requests BAD** |
| `<svg><style><a title="</style>"/>a{background:url(BAD)}</style>…</svg><a>x</a>` | reference | **null** | **requests BAD** |
| `<svg><style><![CDATA[ </style> {} a{background:url(BAD)} ]]></style></svg><a>x</a>` | reference | **null** | **requests BAD** |
| `<svg><script><a title="</script>"></a>import('BAD')</script></svg>` | reference | **null** | **requests BAD** |
| `<math><style><mi title="</style>"/>a{background:url(BAD)}</style></math>` | reference | null | (not run in a browser) |
| `<? > <a title=" ?> <img title='"> ' src=BAD>` | reference | null | nothing (agrees) |
| `<scr\0ipt>import 'BAD'</script>` | reference | null | nothing (agrees) |
| `<svg><title><a title="</title>"/><image href="BAD"/></title></svg>` | reference | reference | — |
| `<noscript><img src=BAD></noscript>`, `<img src=BAD>`, `<a href=BAD>` | reference | reference | — |
| `<p>&lt;script src="BAD"&gt;</p>` (escaped code in prose) | reference | null | nothing (correct) |
| `<script>import('/_'+'sdk/@ui-sdk/evil.js')</script>` (URL built by script) | **null** | null | (loads; out of scope on main) |

So two of the claims in `result.md`, in the `workers/view/README.md` paragraph "Loading positions only" and in the code comments are false. The claims are "a tag … may only come out longer than a browser's", "a comment ends at its first `>` … so the rest is read as markup" and "an unsure case is checked as a loading position, never skipped". Ending a construct at a different place from the browser is not conservative. Ending later (an `=` at the start of an attribute name taken to open a quoted value) or earlier (a comment ended at its first `>` instead of `-->`) moves where the check's quotes pair up. The check then drops text that the browser reads as an attribute. Inside `<svg>` and `<math>`, `<style>` and `<script>` content is markup in a browser, not raw text: a `</style>` in an attribute value ends the check's raw region but not the browser's element. Threat 2 of the contract ("when the check cannot tell, it refuses") is therefore not met for these constructs.

**Why this does not block.** The viewer is unchanged (`git diff` touches nothing in `workers/view/src`). It still serves only the listed `/_sdk/` files under the same CSP (`workers/view/src/header-constants.ts`: `script-src 'unsafe-inline' {sdk}`, `style-src 'unsafe-inline' {sdk}`). Every bypass above produces a request for an unlisted `/_sdk/` path, which the viewer answers with 404. A page could already make that request on main: a URL built by script (last row) is accepted there by design, and the check is documented as "a help to publishers, not a control". So none of the three boundaries is open, and a page can do nothing it could not do on main. An agent writing a real page does not produce these inputs (`<a =">`, a comment holding `>` and then mismatched quotes, `</style>` inside an attribute in an SVG style). Common inline SVG with `<style><![CDATA[…]]></style>` and no `</style>` inside it is still judged, because the content is kept.

## Alignment

The change serves DIS-030 and the objective: agents can copy engineering notes that mention the SDK path. Validation stays in the core (AP-009): `loadingPositions` runs inside `sdkRefusal`, which `htmlBytesOf` calls, so both adapters behave the same. No dependency was added, and nothing in the viewer, its policy or the file list changed. The tests are proportionate (AP-017): one workers file plus moved expectations, and no browser test, which is right because nothing the viewer serves changed.

## Blocking issues

None.

## Suggestions

1. **Make the docs and comments true, or make the scanner fail closed.** Either fix the three false claims named above, in `workers/view/README.md` ("Loading positions only"), the `tagEnd`/`loadingPositions` comments and `result.md` "threat 3", or close the gaps with small conservative rules. Possible rules: (a) a `<!--` comment ends at `-->` or `--!>`, as in a browser, and an unterminated one keeps the rest of the document; (b) from the first `<svg` or `<math` start tag, keep the rest of the document, or at least up to the matching `</svg>`/`</math>`; (c) when an `=` is not preceded by an attribute name, or a tag's quotes are ambiguous, keep the rest of the document. Each of the five inputs above would make a test case for this.
2. **Two performance tests became vacuous.** In `sdk.test.mjs`, "judges a 1 MiB document built to repeat work" (`"b".repeat(500_000)` followed by `/x/../…`) and the third line of "judges 1 MiB of vendored and near-vendored references" (`${FILE} `.repeat(14_000)) pass bare text. That text is now dropped before any path is judged, so they no longer measure path resolution. Wrapping each in an attribute or a `<script>` would restore what they measured. They are tests of tests, so this does not block.
3. The `sdk-prose.test.ts` name "and is stored unchanged" claims something the test does not check. Either read the stored html back or shorten the name.

## Round 2 (43c690f): verdict pass-with-notes

I read `git diff 0f00619..43c690f`. The round-1 suggestions are addressed:
- `tagEnd` reads a tag attribute by attribute. An `=` that does not follow a name, an unterminated quote and an unterminated tag each keep the rest of the document.
- A `<!--` comment ends at `-->` or `--!>`.
- From the first `<svg`, `<math` or `<plaintext` start tag, the rest of the document is kept.
- The two performance tests put their input in an attribute again: `<a href="…` and `<a href=FILE …`.
- The criterion-1 test now reads each version back with `read_artifact` and compares it with what was sent.
- `result.md`, both READMEs, the refusal message and the code comments no longer claim the scanner can only be stricter than a browser. They now say it is a help to publishers and that the CSP and the file list are the control. They also state the cost: text after an inline `<svg>` or `<math>`, and prose in `<title>`, `<textarea>`, `<noscript>` or a comment, is still refused.

Commands, run in the worktree at 43c690f:
- `npx tsc --noEmit -p .`: no output, exit 0.
- `npx vitest run --project workers sdk-prose revise`: `Test Files 3 passed (3)`, `Tests 97 passed (97)`.
- `npx vitest run --project view sdk.test`: `Test Files 1 passed (1)`, `Tests 282 passed (282)`.
- `scripts/work-check lint`: `work-check: 158 task(s) ok`.

### Adversarial checks, round 2

`$TMPDIR/spectral-plane/T-0162/review/round2.mjs` runs 44 inputs through three readers: origin/main's `sdkRefusal`, the round-2 `sdkRefusal` (bundled from 43c690f) and Chromium, which records every `/_sdk/` request. `BAD` is `/_sdk/@ui-sdk/evil.js`.

- **The five round-1 inputs are now refused**, and Chromium still loads each of them. Each is also a refusal test over both adapters in `sdk-prose.test.ts`.
- **Checked as main does and as Chromium does (the check refuses wherever Chromium loads):**
  - attribute names holding `"` or `<`;
  - `/` between attributes, and `b/=`;
  - `=` after a value or a quoted value;
  - NUL, VT and CR around `=`;
  - `<SVG>` in upper case;
  - `<!--` inside a quoted attribute;
  - a nested `<!--`;
  - a bogus comment `<?`;
  - end tags with attributes;
  - a script in the double-escaped state;
  - `</STYLE >`;
  - a tab after the tag name.
- **Accepted now, and Chromium loads nothing:**
  - `b=="x>'`;
  - `<!x …>`, `</ x=…>` and `</p x=" ' ">`;
  - `<svg>` inside an attribute value, a comment or a `<textarea>` (so later prose is accepted);
  - `<select>` holding `xmp`, `title`, `iframe`, `noembed` or `noscript` and then `</select>`;
  - `<table><title>` and `<template><style>`.
- **Still bypassed: the two empty-comment forms.**

| Input (inside `<body>`) | main | round 2 | Chromium |
| --- | --- | --- | --- |
| `<!--> <img title="--> " src=BAD>` | reference | **null** | **requests BAD** |
| `<!---> <img title="--> " src=BAD>` | reference | **null** | **requests BAD** |
| `<!--> <img title="--!> " src=BAD>` | reference | **null** | **requests BAD** |

A browser ends `<!-->` and `<!--->` at once (the abrupt closing of an empty comment). `tagEnd` searches for `-->` from `at + 4`, so its comment runs on to a `-->` inside the next tag's quoted value. The check then drops `" src=BAD>` as plain text.

This does not block, for the same reason as in round 1:
- The viewer is unchanged (no file in `workers/view/src` differs from origin/main). It still serves only the listed files under the same CSP, so this request gets a 404.
- On main, a URL built by script already reaches an unlisted `/_sdk/` path.
- No real agent writes `<!-->` followed by a quoted `-->`.

The docs state what the code does ("a `<!--` comment ends only at `-->` or `--!>`") and no longer promise that the scanner matches a browser, so they are not false. They are only incomplete on this point.

Honest pages: prose after an inline `<svg viewBox…><rect/></svg>` is refused, as on main. `result.md` and both READMEs say so.

### Round 2 blocking issues

None.

### Round 2 suggestions

1. In `tagEnd`, end a comment at `at + 5` when `<!-->` and at `at + 6` when `<!--->`, as a browser does. Add the three inputs above as refusal tests.
2. The agent instructions tell agents to draw inline SVG charts. On such a page, prose that names `/_sdk/` after the chart is still refused, which limits how much of DIS-030 this fixes. If the problem is reported again, the next step is to end foreign content at the matching `</svg>`/`</math>` with the same fail-closed rules. That is not needed for criterion 1.
