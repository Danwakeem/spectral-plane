# T-0115 result: one comment library for the chat view and the app (R-0019 B1)

## What moved
Into `workers/api/src/page-comments-lib.js`, one function `pageCommentsLib()` (plain JavaScript, no import, no DOM rendering, no timer), moved as written from `page-preview.html`: `textOf`, `cut`, `cutEnd`, `usableId`, `uniqueId`, `pathOf`, `resolvePath`, `resolveExact`, `frameScript` and `FRAME_SCRIPT`, `sha256`, `attributesOf`, `lookOf`, `finderOf`, `describe`, `ANCHOR_BYTES`, `FITS`, `cutQuote`, `askText`, and `looksOf` and `compose`. Only the arguments changed, where a function read a global: `describe(doc, finder, el, at)`, `askText(title, artifactId, ...)`, `compose(html, policy, doc, base, looks)`, `looksOf(doc, base, looks)`.

## What is new
- Controller helpers in the library: `placeThreads(finder, threads)` gives `{places, changed}`; `bubbleItems(doc, threads, places, changed, showResolved)` gives `{items, drawn}`; `acceptPick(raw, doc)`; `acceptPress(n, drawn)`; and `fractionOf`.
- `page-preview.html` reads the library through `__PAGE_COMMENTS_LIB__`; `mcp.ts` fills it with `(${pageCommentsLib.toString()})()` (a function replacer, so `$` in the source is safe). The view keeps its DOM code, bridge and words. It also keeps a thin `describe(el, at)` and the names `textOf` and `cutEnd` in its own scope, because `comments.test.mjs` calls them there.
- The link rule of R-0019 §6.6 in the frame script: a click on any link is cancelled; a `#fragment` link scrolls to its part itself (the page's `<base>` would otherwise send it to the base address).
- `page-comments-lib.d.ts` (loose types for the `.js` import); the library is in the `npm run lint:react` file list (`package.json`, `workers/api/app/eslint.config.js`; checked that a `setTimeout` in the library is refused); README section updated.
- New tests: `workers/view/browser-test/comment-library.test.mjs` (the served resource of a Worker built by `wrangler dev`, as production is built: no placeholder, no `__name`; the frame script follows no link out, relative or absolute, and `#fragment` scrolls; I checked it fails when the rule is removed) and one case in `workers/api/test/chat-preview.test.ts` (no placeholder, no `__name` in the served text).

## Deviation: `"keep_names": false` in `workers/api/wrangler.jsonc` (executive decision)
The placeholder approach did not survive Wrangler's default build: esbuild's `keepNames` added 60 `__name(...)` calls inside `pageCommentsLib`, and `__name` exists only at the Worker's module level, so the served source and the frame script (made from `usableId.toString()` and the others) would have thrown a ReferenceError. With `keep_names: false`, a fresh `wrangler deploy --dry-run` has 0 `__name` anywhere in `index.js`. Reason for the setting over a text import: B2's Worker must run `compose` and build `FRAME_SCRIPT` itself, so the library has to be a real module there.
- `scripts/deploy-guard` accepts the key (`ok (2 wrangler config(s))`); `bash scripts/deploy-guard.test.sh`: 560 passed, 0 failed.
- What else the setting touches: I grepped `packages/*/src`, `workers/*/src` and the tests for `constructor.name`, `error.name`, `fn.name` and similar. Every `.name` hit is a data field (profile, key or agent name), none a function or class name. The Worker is not minified, so the setting only drops the `.name` of a function or class where esbuild would have kept it. Third-party code that reads `.name` could in principle differ; none is known and every suite passes.
- esbuild now leaves `/* @__PURE__ */` comments in the library's source. They are harmless; the tests check for the three placeholders by name.

## Which bundler each suite uses (and what that means)
- `--project workers` (workerd vitest pool): Vite's transform, which adds no `__name`; it holds the served text only.
- `--project view` and the browser suites that use `startWorkers` (`chat-preview`, `comments`, `save-comment`, `profiles`, and others): plain esbuild with no keepNames (`workers/view/test/workers.mjs`), not Wrangler. They run the served interface in a real browser, but not a Wrangler build.
- Browser suites that use `startStack`, including the new `comment-library.test.mjs`: `wrangler dev`, which reads `keep_names` from the config. Only this one runs the library of a production-style build in Chromium.
Not done: the chat-view suites (`comments.test.mjs`) against a `wrangler dev` build. The new test covers the library and the frame script from such a build, not the whole view.

## Existing tests touched
None. `comments.test.mjs` needed `textOf`, `cutEnd` and a `describe(el, at)` in the view's scope; the view provides them, the test is unchanged.

## Commands run (all in the worktree)
- `npx tsc -p tsconfig.json` and `npx tsc -p workers/api/app/tsconfig.json`: clean.
- `npm run lint:react`: clean.
- `npx vitest run --project workers`: 40 files, 1188 tests passed.
- `npx vitest run --project view`: 15 files, 431 passed. `--project smoke`: 1 file, 177 passed (a first run under load had 13 timing failures; the rerun passed in full).
- `npm run test:browser` (`vitest run --config vitest.browser.config.ts`; the test-run step `playwright install` was already done): 25 files, 288 passed, 3 skipped (skips were not touched by this task).
- `scripts/work-check lint`: 112 tasks ok. `scripts/deploy-guard`: ok. `bash scripts/deploy-guard.test.sh`: 560 passed.
- `wrangler deploy --dry-run --outdir` (local, no Cloudflare call), before and after the setting.

## Rebuilt on T-0116
The work was re-applied as one commit on `t-0116-clean` (56b7d17), by `git diff --binary` of the old branch against its merge base, applied with `--3way`. There were no conflicts. T-0116's code (`rpc` marking `fromHost`, `writeComment` checking `list_comments`, the map of remembered attempts, the test host's `hostRefuses`, `hostLoses` and `listFailsAfterLoss`, and `save-comment.test.mjs`) is bridge code and stays in the view, unchanged; it calls no function that moved into the library. `workers/api/wrangler.jsonc` has both `"keep_names": false` and T-0116/main's `"observability"`. Re-run on the rebuilt branch: type-checks clean, `lint:react` clean, workers 1188, view 431, smoke 177, browser 288 passed and 3 skipped (25 files, T-0116's tests unchanged), `deploy-guard.test.sh` 560 of 560, `work-check lint` 112 tasks ok, and a dry-run build with 0 `__name`.

## Could not be verified
- The chat view in a real chat app (Claude, OpenCode): only the test host of `chat-preview-host` was used.
- A real deploy: the post-deploy smoke ran only against the local bundled Worker.

## For B2
The Worker serves the frame script (and `compose`) from the library. The React app must not call `frameScript` or build a string from `Function.prototype.toString` inside the Vite bundle: Vite minifies, which renames the inner names the script depends on. The app imports the library for the logic that does not use `toString`, and takes the frame script from the Worker.

## Founder step
Open a page in the chat view (ask your agent to show a page), then pick a part, write a comment, save it, press its bubble, and press Resolve. It should work as before. Also click a link to another site inside the page: nothing should happen, and **Open page** still opens it.
