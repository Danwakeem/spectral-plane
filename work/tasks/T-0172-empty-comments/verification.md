---
task: T-0172
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: d84da7319865885e2fc754a6c59e2502bffd7bbe
verdict: pass
---

# T-0172 verification

One round, risk `boundary`. I reviewed `git diff 3073ab3...d84da73` (the merge base with origin/main, then branch `t-0172-empty-comments`). I read the contract before `result.md`. I changed no tracked file except this one.

Scratch: `$TMPDIR/spectral-plane/T-0172/review/` (`TMPDIR=/tmp`). There I bundled the branch's `packages/core/src/sdk.ts` (`new.mjs`) and the merge base's copy (`old.mjs`) with esbuild, and called `sdkRefusal` directly. I then compared the result with headless Chromium through Playwright. There are two probes:
- `probe.cjs`: `page.setContent` with every request aborted. The img counts as loading when `document.querySelector('#probe')` is an `IMG` whose `src` is the bad URL.
- `fuzz.cjs`: the same test through Chromium's `DOMParser` (the same HTML tokenizer), so that every short shape could be run.

`BAD` is `https://example.invalid/_sdk/@ui-sdk/evil.js`, an unlisted `_sdk/` path. The check refuses it on any host, and the control rows show it is refused with no comment in front. Each document is `<!doctype html><html><head><meta charset="utf-8"></head><body>{shape}{tail}</body></html>`.

## Browser versus scanner

`probe.cjs` ran 42 shapes, each with 5 tails, 210 documents in all. The tails:
- plain: `<img id=probe src="BAD">`
- title `-->`: `<img id=probe title="--> " src=BAD>`
- title `--!>`: `<img id=probe title="--!> " src=BAD>`
- title `'">'`: `<img id=probe title='"> ' src=BAD>`
- mixed: `<img id=probe title="-->" alt='--!>"' src=BAD>`

Result line: `rows=210 blocking=0 overRefuses=14 browserLoads=175 oldMissed=12`.

| Shape | Chromium builds the img | Merge base `sdkRefusal` | Branch `sdkRefusal` |
| --- | --- | --- | --- |
| `<!-->` | yes, all 5 tails | **null** for the title `-->`, title `--!>` and mixed tails | reference, all 5 |
| `<!--->` | yes, all 5 | **null** for the same 3 tails | reference, all 5 |
| `<p>a <!--> b</p>` | yes, all 5 | **null** for the same 3 tails | reference, all 5 |
| `<p>x="<!--->" y</p>` (attribute-like text) | yes, all 5 | **null** for the same 3 tails | reference, all 5 |
| `<!---->`, `<!--->-->`, `<!-- a --!>`, `<!----!>`, `<!--!-->`, `<!-- a --->`, `<!-- a --!-->`, `<!-- a <!-- b -->`, `<!-- a <!-->`, `<!--<!-->`, `<!-- <!--> -->`, `<!---!>-->`, `<!--- -->`, `<!--x--!x-->`, `<!--\t-->`, `<!--\0-->` | yes, all 5 | reference | reference |
| `<p title="<!--->">x</p>`, `<p title='<!-->'>x</p>`, `<textarea><!--></textarea>`, `<title><!--></title>`, `<noscript><!--></noscript>` | yes, all 5 | reference | reference |
| `<!->`, `<!>`, `<!- ->`, `<!x>`, `<?x>`, `</>`, `</ x>`, `<!DOCTYPE x>`, `<![CDATA[ x ]]>` (bogus comments and declarations) | yes, all 5 | reference | reference |
| `<!---!>`, `<!--!>`, `<!-- a -- >`, `<!--\r\n>`, `<!--- >` (none ends a comment) | plain and title `'">'`: no (the img is inside the comment). The other 3 tails: yes, at the `-->`/`--!>` in the title | reference | reference (over-refuses where no img is built) |
| `<!--` + EOF, `<!---` + EOF | plain and title `'">'`: no. The other 3 tails: yes | reference | reference (over-refuses where no img is built) |
| none (control) | yes, all 5 | reference | reference |

**Exhaustive run (`fuzz.cjs`).** Every `<!` followed by 0 to 6 characters from `- ! > < space a` (55,987 shapes), each with the same 5 tails.
- Branch: `docs=279935 browserLoads=163325 blocking=0 overRefuses=31243`
- Merge base, same harness: `docs=279935 browserLoads=163325 blocking=828 overRefuses=31217`

So the harness finds the old gap (for example `<!--->- <img id=probe title="--> " src=BAD>`). On the branch, no shape in the space lets an img that Chromium builds through the check.

Every over-refusal is a comment that a browser keeps open, followed by an img that ends up inside it. This is the T-0162 design: comment content is kept and judged. It is not new: the merge base refuses the same documents.

## Acceptance criteria

1. **`<!-->` and `<!--->` followed by a loading element are refused: pass.** `sdk-prose.test.ts`, "a loading element after %s, over /v1 and MCP" covers `<!-->`, `<!--->`, `<!-->` with a `--!>` value, and `<!-->` after body text. Each asserts HTTP 400 `invalid_request` and that the MCP `publish_artifact` error equals the HTTP error. The browser table confirms that Chromium builds the img in every one of these shapes, and that the merge base let them through (the `null` rows).
2. **An empty comment followed only by allowed markup publishes: pass.** "publishes an empty comment followed only by allowed markup" publishes `<!-->` and `<!--->`, each followed by prose naming `/_sdk/` and the served `web.js` script, and gets 201 for both.
3. **Existing tests unchanged: pass.** `git diff 3073ab3...HEAD -- workers/api/test/sdk-prose.test.ts` has 0 removed lines and only additions. `sdk-prose`: 39 tests pass, 34 earlier plus 5 new blocks.
4. **Commands: pass** (below).

## Threat model

1. **A loading element hidden after an empty comment: closed.** See the table and the exhaustive run: 0 documents where Chromium builds the img and the branch accepts. On the merge base there were 828.
2. **No opposite hole: holds.** `<!-- <script src=BAD></script> -->` is still refused (new test and the existing "a comment" case). Unterminated `<!--` and `<!---` still keep the rest and refuse (table rows "+ EOF"). `<!---!>` and `<!--!>` do not end the comment in the scanner, as in Chromium. The only change to `tagEnd` moves where `-->` is searched from, `at + 4` to `at + 2`. A match at `at + 2` or `at + 3` is exactly `<!-->` or `<!--->`, and the standard ends both at once. `--!>` is still searched from `at + 4`.
3. **Viewer headers unchanged: holds.** `git diff --name-only 3073ab3...HEAD -- workers/view` is empty.

**HTTP and MCP answer alike.** `sdkRefusal` has one caller, `packages/core/src/capabilities.ts:344`, which both adapters reach. The new refusal tests compare the MCP `structuredContent.error` with the HTTP body.

**Scope.** The diff touches `packages/core/src/sdk.ts` (the comment branch of `tagEnd` and its doc comment), the new tests, and the contract and result. There is no new dependency and no other change to what the check allows.

## Commands

Run in the worktree at d84da73:
- `npm run build:app`: `✓ built in 372ms`
- `npx tsc --noEmit -p .`: no output, exit 0
- `npx vitest run --project workers`: `Test Files 57 passed (57)`, `Tests 1468 passed (1468)`
- `npx vitest run --project workers sdk-prose`: `Test Files 1 passed (1)`, `Tests 39 passed (39)`
- `npx vitest run --project smoke`: `Test Files 1 passed (1)`, `Tests 55 passed (55)`
- `npx vitest run --project view sdk.test`: `Test Files 1 passed (1)`, `Tests 282 passed (282)`
- `scripts/work-check lint`: `work-check: 166 task(s) ok`
- `node probe.cjs` (scratch): `rows=210 blocking=0 overRefuses=14 browserLoads=175 oldMissed=12`
- `node fuzz.cjs` (scratch): `docs=279935 browserLoads=163325 blocking=0 overRefuses=31243`. The same harness on the merge base gave `blocking=828`.

I made no calls to deployed services or Browser Run.

## Blocking issues

None.

## Suggestions

1. `workers/view/README.md` ("Plain text is not checked") still says only "a `<!--` comment ends only at `-->` or `--!>`". One clause would make it complete: "`<!-->` and `<!--->` are empty comments, as in a browser". This is a doc clarification, not a false claim.
2. `result.md` says the work was "not compared against a real browser". This verification supplies that comparison.
