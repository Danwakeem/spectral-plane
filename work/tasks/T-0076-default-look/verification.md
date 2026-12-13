---
task: T-0076
reviewer: reviewer
reviewed_head: c3ce84a1b1ac5b1686228a6ff73f3376f310f70a
verdict: pass-with-notes
---

## Scope

`git diff --name-only origin/main...HEAD` (origin/main `583d5ce`): `docs/research/R-0013-default-look.md`, `experiments/T-0076/` (README, `browser.mjs`, `check.mjs`, `look.css`, `results.txt`, `sample.html`), and `work/tasks/T-0076-default-look/contract.md` and `result.md`. Nothing else. No product code, `infra/`, script or governance file changed. The contract says `risk: standard`, so I confirmed each criterion and did not probe adversarially. I did check the boundary claims, because the recommended path changes what the public viewer serves.

## Criteria

1. **Four approaches compared with failure modes; one path and its smallest first step** → holds. R-0013 §2 has a table: cost and failure mode for each way. §3 recommends way 3 (a frozen stylesheet under `/_sdk/`), announced by about 500 characters of way 1, and names build task 1 as the smallest first step. The reasons for rejecting way 4 check out against the code: `workers/view/README.md:35` ("never inject anything into an artifact") and `workers/api/README.md:51` ("returns `html` exactly as published").
2. **What the viewer's policy allows, what must change, published pages do not change** → holds for the policy, with one correction about the publish check (correction 1).
   - §1's table matches `workers/view/src/header-constants.ts:9-25`: `style-src 'unsafe-inline' {sdk}`, `font-src data: {sdk}`, `img-src data: blob: {sdk}`, `connect-src {state}`, `form-action 'none'`, and the rest. The viewer serves only exact paths from `SDK_FILES` (`workers/view/src/index.ts:30,42`). `/_sdk/*` gets `max-age=31536000, immutable` (`workers/view/assets/_headers`). `scripts/deploy-guard:590-595` allows `.css` and `.woff2` under `_sdk/`. `scripts/vendor-sdk:69` rebuilds the list from the package's own files alone. `workers/api/src/mcp.ts:58-61`: the `McpServer` gets no `instructions`. The publish error speaks only of `@ui-sdk/web` (`packages/core/src/capabilities.ts:251-256`). So no CSP or header change is needed. I agree.
   - Published pages: no stored page can link `/_sdk/@speck/…` today, because `sdkRefusal` refuses any `_sdk/` path that is not `@ui-sdk/web` at a served version. Adding a file changes no stored bytes and no headers. The "an address serves the same bytes for ever" rule, held by a SHA-256 manifest test and the smoke, is the right mechanism. The `immutable` cache header forces it anyway. The rule that a revision keeps the look the page already has is explicit in §3's words and in §4.
   - Boundaries: the new file is static CSS, served under the existing `/_sdk/` header set (`sandbox; default-src 'none'`, `nosniff`). It goes through the same exact-path gate, and nothing is injected into pages. Publish keys and take-down are untouched. Nothing in the path opens one of the three boundaries.
3. **Questions for the examples and the check, concrete enough to run** → holds. §11 asks eight questions, one line each, plus "which one is the default". §8 has check A (CI browser checks, each with a stated measure), check B (smoke: fetch, headers, bytes, accept and refuse), and check C (four fixed prompts, a control prompt, two agents, a pass rule counted from `read_artifact`, and a "before" run).
4. **Build tasks ordered with acceptance; lint; nothing else changes** → holds. §10 has four tasks in order. Tasks 1 and 2 have end-to-end acceptance and post-merge proof (check C). Task 1 is correctly marked `boundary`. `scripts/work-check lint` printed `work-check: 72 task(s) ok` (exit 0) before I wrote this file.

Outside claims: the MCP SDK `instructions` type is **[read]**, client behaviour is **[observed]** (a third mark, clearly defined in the header at line 16), and cache reuse, header-only styling and browser support are **[inferred]**. Two claims about agents carry no mark (suggestion 2).

## Re-run of the experiment

- `node experiments/T-0076/check.mjs`: exit 0. `look.css` is 6,832 bytes (2,284 gzipped). All 16 colour pairs pass; the lowest is 5.76 (light accent on surface). It loads 0 `url()`, 0 `@import` and 0 `@font-face`. This matches `results.txt` and §12.
- `node experiments/T-0076/browser.mjs`: run from a copy under `$TMPDIR/spectral-plane/T-0076/`, with the repository's `node_modules` linked, because the worktree has none. Chrome was `/usr/bin/google-chrome`. Result: 28 of 28 ok, exit 0, including "the same stylesheet outside /_sdk/ is blocked" and "a page's own rule wins". I looked at the dark phone screenshot. It is clean, readable and has no sideways scroll. Like the report, I note that this is a stand-in served on `http://127.0.0.1` with the viewer's policy, not the two Workers.

## Blocking issues

None.

## Corrections the build contracts must carry

1. **Publishing would refuse the link line even after the file is on the list.** §1 says "What changes is the list", and build task 1's "Does" list names `sdk-files.ts` and the error message but not the structural checks in `packages/core/src/sdk.ts`. Those checks hard-code `@ui-sdk/web` as the only package under `_sdk/`:
   - `refused()`, `:62-66`: every `_sdk/` must be followed by `@ui-sdk/web` at a served version.
   - `refusedOnceResolved()`, `:96-99`: `read.toLowerCase() !== "@ui-sdk"` leads to a refusal.

   Evidence: I copied `sdk.ts` and a `sdk-files.ts` with `"/_sdk/@speck/look@0.1.0/look.css"` added to `$TMPDIR/spectral-plane/T-0076/sdk.*`. Then I ran `sdkRefusal` with `node --experimental-strip-types`:

   ```
   look  reference   # <link rel="stylesheet" href="/_sdk/@speck/look@0.1.0/look.css">
   web   null        # the existing web.css link
   wrong reference   # look@0.9.0
   ```

   Task 1 must therefore generalise those two checks to the served packages, for example a list of `{name, versions}` in `packages/core` beside `SDK_VERSIONS`. The change must keep every existing refusal case in the `sdk` tests passing. This is the publish check that the comment calls "a help to publishers, not a security control". The viewer's CSP and exact-path gate stay the control. Still, the change belongs in task 1's `boundary` review, and its acceptance ("a page published with only the link line shows the look") would catch the omission. That's why this is a correction and not a blocker. §1's sentence should say that the publish check changes too.
2. **The smoke's new step** should also check that `/_sdk/@speck/look@0.1.0/look.css` is served as `text/css`. Under `nosniff`, a wrong `Content-Type` makes the browser drop the stylesheet silently. The experiment sets the type by hand (`browser.mjs:31`), so it does not prove what the asset binding sends.

## Suggestions

1. In check C, record which agents and clients ran. Run it with at least one client other than Claude Code, because whether `instructions` reaches the model is the design's least-known part (§13). If a client drops `instructions`, the words still arrive late, in the tool description, possibly after the page has been drafted. Check C's per-agent pass rule then shows the gap.
2. Mark two outside claims in §2 that have no mark: "Agents skip optional calls" and "Long guidance is skimmed". Mark them **[inferred]**, or **[observed]** if seen.
3. In §3's words, `data-look="grid"` and `data-look="wide"` are a small API that agents will write into pages, and those pages are frozen. Say in task 1 that every later look keeps those two attribute names working (part 2 of the file), so that an agent's habit carries across versions.
4. `experiments/T-0076/README.md` could say that `browser.mjs` resolves `playwright` from the checkout. In a worktree without `node_modules` it fails to import.
5. The branch `t-0076-default-look` did not show up as a remote-tracking ref here. I reviewed the local head named above, as the executive asked.

## What I could not verify

- How ChatGPT, Cursor or other clients treat a server's `instructions`, and any length limits. The report marks this as unread too.
- The HTML of the three published pages (check C's "before"). I did not try to read production.
- Browser support for `light-dark()` and cascade layers outside Chrome.
