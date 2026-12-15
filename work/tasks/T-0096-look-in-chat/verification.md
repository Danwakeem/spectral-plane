---
task: T-0096
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: f5d21e3001bd7617cafa62b27f2f461f16148124
verdict: pass
---

## Re-review at f5d21e3 (rebuilt as one commit on main)

- Tree identity: `git rev-parse 74e7089^{tree} f5d21e3^{tree}` prints `28fb86bf1ab84865947b6da9644c8f959b369cec` twice; `git diff 74e7089 f5d21e3` is empty (0 bytes).
- Parent: `f5d21e3` has exactly one parent, `3c0fc00d0bae0939db7ee3252a046ae60446fcff`, which is `origin/main` after `git fetch origin main`.
- `git diff origin/main f5d21e3 --stat`: 13 files, only this task's: `packages/core/src/index.ts`, `workers/api/src/{css.d.ts,look-css.ts,mcp.ts,page-preview.html}`, `workers/api/wrangler.jsonc`, `workers/api/README.md`, `workers/api/test/chat-preview.test.ts`, `workers/view/browser-test/chat-preview.test.mjs`, `workers/view/test/{look-in-chat.test.mjs,workers.mjs}`, and `work/tasks/T-0096-look-in-chat/{contract,result}.md`.
- Spot-check of my own against the code at f5d21e3: `compose` still puts our doctype, `<base>`, policy, referrer and `FRAME_SCRIPT` at byte 0, then only `LOOKS[path]` text (skipped if it holds `</style`), then the page's html unchanged. `looksOf` reads `rel`/`href` from the inert `DOMParser` copy and admits a path only by `Object.hasOwn(LOOKS, path)` against the two keys. `look-css.ts` imports the viewer's own two `look.css` files, makes only relative `url()`s absolute to the viewer origin, and escapes every `<` in the embedded literal. `mcp.ts` changes only the resource `text` (one extra `replaceAll`); `_meta` is unchanged. Neither look file contains `$` today, so the string-replacement note below remains a suggestion only. I found no blocking problem the earlier review missed.
- `node_modules/@spectral/{api,core,view}` resolve (`readlink -f`) into this worktree.
- Runs from the worktree at f5d21e3: `npx tsc --noEmit -p .` clean; `npx vitest run --project workers` 31 files, 1146 passed (the slow `state.test.ts` test passed first time); `npx vitest run --project view` 14 files, 416 passed; `npx vitest run --config vitest.browser.config.ts` 20 files, 193 passed; `scripts/deploy-guard` `ok (2 wrangler config(s))`; `scripts/work-check lint` 92 tasks ok. Not rerun here (same tree, reported by the earlier review): smoke project, `shellcheck`, the wrangler dry-run bundle and the probe file.

## Review at 74e7089 (same tree)


### Verdict reasoning
All four acceptance criteria hold on evidence I gathered myself, and the frame's boundary (order at byte 0, sandbox, policy) is unchanged. The added `<style>` can only ever hold the text of our own look files: the page chooses *whether* (and which of the two closed-list paths) goes in, never *what*. Probes of my own in Chromium, with every request to the viewer blocked, found no way to choose, alter, close or inject into it. No blocking findings.

### What I ran (worktree, head 74e7089)
- `node_modules/@spectral/{api,core,view}` resolve into this worktree (`readlink -f`); no repair needed.
- `npx tsc --noEmit -p .`: clean.
- `npx vitest run --project workers`: 31 files, 1146 passed (the slow `state.test.ts` test passed first time).
- `npx vitest run --project smoke`: 144 passed.
- `npx vitest run --project view`: 14 files, 416 passed.
- `npx vitest run --config vitest.browser.config.ts`: 20 files, 193 passed (run after my probe file was removed).
- `shellcheck scripts/*`: clean. `scripts/deploy-guard`: `ok (2 wrangler config(s))`. `scripts/work-check lint`: 92 tasks ok.
- `npx wrangler deploy --dry-run --outdir $TMPDIR/spectral-plane/T-0096/review/dry` in `workers/api` (offline, no credentials, no deploy): bundles; the outdir holds `index.js`, `page-preview.html` and the two `look.css` modules, and `cmp` shows both bundled `.css` files are byte-identical to `workers/view/assets/_sdk/@speck/look@{0.1.0,0.2.0}/look.css`. No other module is loaded by the new rule: the only `.css`/`.html` imports in `workers/api/src` and `packages/core/src` are the three expected ones, and no other text module appears in the bundle output.

### Probe of my own (temporary, now at `$TMPDIR/spectral-plane/T-0096/review/zz-review-probe.test.mjs`, deleted from the tree before the final runs)
Using the existing harness (`draw(..., { blockViewer: true })`: host declares no domains and Playwright aborts every request to the viewer), both host shapes, 39 tests, all passed. For each page I checked: srcdoc starts `<!DOCTYPE html><base href="`, ends with the page's html unchanged, the number of our `<style>`s before the page's html, and that no viewer response reached the browser.
- No style added: another host's address; `?v=1`; `#x`; `/./` segment; viewer origin with a double slash; protocol-relative `//host/...`; the link inside a comment, a `<template>`, a `<script>`, a `<textarea>`; hrefs `__proto__`, `constructor`, `hasOwnProperty`, `toString` (no error, page drawn); `rel="preload"`.
- One style: absolute viewer address; `rel="STYLESHEET"` with a padded href; `&#47;` entity-encoded href (decodes to the real path; harmless).
- Two styles, once each: both versions plus 5000 duplicate links.
- Hostile: page starting with stray `</style>`, a `<script>`, its own `<style>`, another `</style>` and `<base href="https://evil.example/">`, then the look link: the frame's first `<style>` is in `<head>` and its `textContent` equals the interface's `LOOKS[path]` exactly; `document.baseURI` is not the page's base.
- Publish itself refuses a `%40`-encoded look path and an unknown version (`html references an unsupported … @speck/look … version`), so those never reach the chat.
- Viewer allowed: on a page with header, grid, bars, stats, timeline, table, button and its own `<style>`, computed styles (12 properties plus `::before` size) of every body element are identical with our inline copy and after re-setting the frame's srcdoc with it stripped (the state before T-0096); the viewer's `look.css` was answered.

### What held (code reading)
- `compose` (page-preview.html): `<!DOCTYPE html><base…><meta CSP><meta referrer>` + `FRAME_SCRIPT` + our styles + page html. Ours stay at byte 0; styles go after, before anything of the page's. The `</style` check skips a text that could close it (none can; tests assert it).
- `looksOf` reads `getAttribute("href")`/`rel` from `getElementsByTagName("link")` on the `DOMParser` copy (inert: scripts never run; no selector or markup is built from page text). The key lookup is `Object.hasOwn(LOOKS, path)`, an exact match against two keys.
- Embedding: `JSON.stringify(...).replaceAll("<", "\\" + "u003c")`. In TS source `"\\"` is one backslash, so each `<` becomes the six characters `<`; all `<` in the JSON occur inside string literals, where `<` is a valid escape. The literal has no `<` at all, so no `</script` or `<!--` (asserted in `look-in-chat.test.mjs` and `chat-preview.test.ts`; I recomputed: no `<` in the 39,714-byte literal). A bundler folding the concatenation produces the same value. It is correct and not fragile; it does sidestep a `deploy-guard` lint whose stated purpose is `console` obfuscation, which this is not.
- Byte equality test (`workers/view/test/look-in-chat.test.mjs`): strips the viewer origin and directory from the interface's text and compares with `toBe` to the repository file, and checks the served file equals the repository file: a real byte comparison per `LOOK_VERSIONS` entry.
- Comment anchoring (T-0095): paths are computed from `<body>` down, and our `<style>` lands in `<head>`, so anchors are unaffected; the text function already ignores `style`.
- `mcp.ts`: only the resource `text` changed; `_meta` is byte-identical, no tool description, schema or answer changed (`git diff origin/main...HEAD -- workers/api/src/mcp.ts` is the import and one line). The `lookPath` export from core changes no answer.
- Resource size: I recompute 66,096 bytes with `VIEW_BASE` `https://speck.page` (main's template: 25,045 bytes); the literal is 39,714 bytes. Matches the result's figure to within the 28 bytes of my own calculation.
- `workers/api/README.md` says how the look reaches the chat.

### Blocking findings
None.

### Suggestions (non-blocking)
1. `mcp.ts` uses `replaceAll("__LOOK_STYLES__", literal)` with a string replacement, so `$&`, `` $` ``, `$'`, `$$` in a future look file would be expanded (`` $` ``/`$'` would splice the rest of the interface, `</script>` included, into the literal). Neither file has a `$` today, and the byte-equality test would catch it, but a function replacer (`() => literal`) removes the hazard; the same applies to `__VIEW_BASE__`.
2. `looksOf` adds the look for `rel="alternate stylesheet"` and for a link inside `<noscript>` (DOMParser parses without scripting), and ignores `media`/`disabled`; the browser would not apply those on speck.page. Only our own text goes in, so it is fidelity, not safety; a page can only get these forms past publish's validator in narrow ways.
3. With the viewer blocked, the page's `<style>` placed *before* its look link wins in the chat but loses on speck.page (cascade order). Only visible where the chat app blocks the viewer; worth a line in the README.

### Not verified
- The Claude phone app and ChatGPT (no access); the cause (the app blocks base/resources) is the founder's report plus R-0015 §12, not observed here.
- The production deploy with the new `rules` entry and the post-deploy smoke: CI's.
