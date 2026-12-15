---
task: T-0115
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 9cb8d637a9b8074b981f3f5ebcac7c3bb76b1298
verdict: pass-with-notes
---

## Criteria
The review was done on df54094 (the same commit on 56b7d17), and confirmed on 9cb8d63 (on main f5d182e, after T-0117). `git diff 56b7d17 df54094 | git patch-id` and `git diff origin/main HEAD | git patch-id` both give 33bdeb1ae4623514997ab6f5dce30bbede0d1409: the patch is identical.

1. **Existing chat-view browser tests pass, assertions unchanged → pass.**
   - No existing test file is touched. The diff adds only `workers/view/browser-test/comment-library.test.mjs` and one case in `workers/api/test/chat-preview.test.ts`.
   - The code removed from `page-preview.html`, compared with `page-comments-lib.js` (`diff -w`), differs only where the contract allows:
     - `looksOf`, `compose`, `describe` and `askText` now take the old globals (`BASE`, `LOOKS`, `stored`, the title and id) as arguments;
     - `placeThreads`, `bubbleItems`, `acceptPick` and `acceptPress` are lifted out of `placeThreads()`, `sendBubbles()`, `onFramePick()` and `onFramePress()` with the same logic;
     - there is a new link listener.
   - The T-0116 fallback is untouched. `fromHost` (3), `writeComment` (7), `hostRefuses` (5), `hostLoses` (6) and `listFailsAfterLoss` (5) occur the same number of times on 56b7d17 and on the reviewed commit, and none of the diff touches that code. `save-comment.test.mjs` passes.
2. **Link rule of R-0019 §6.6 → pass.**
   - `page-comments-lib.js:312-325`: a click on any `a[href]` or `area[href]` is cancelled, and a `#fragment` link scrolls to its part.
   - It does nothing while picking: the capture-phase pick handler cancels the click first.
   - `comment-library.test.mjs` clicks an absolute and a relative outside link, and the frame stays at `about:srcdoc` with the page shown. A `#bottom` link scrolls past 1000 px.
3. **No placeholder in the served resource, tested → pass.**
   - `chat-preview.test.ts` checks the resource read in workerd.
   - `comment-library.test.mjs` checks the resource of a Worker built by `wrangler dev`.
   - Both check that no `__PAGE_COMMENTS_LIB__`, `__VIEW_BASE__`, `__LOOK_STYLES__` or `__name` is left.
4. **Checks → pass.**
   - On df54094:
     - `npm run check`: clean.
     - `npm run lint:react`: clean.
     - `npx vitest run --project workers`: 40 files, 1188 passed.
     - `--project view`: 15 files, 431 passed.
     - `--project smoke` (run alone): 1 file, 177 passed.
     - `npm run test:browser`: 25 files, 288 passed, 3 skipped.
     - `bash scripts/deploy-guard.test.sh`: 560 passed, 0 failed.
     - `scripts/deploy-guard`: ok (2 configs).
     - `scripts/work-check lint`: 112 tasks ok.
   - On 9cb8d63, after `npm run build:app`:
     - `--project view`: 15 files, 432 passed.
     - `--project smoke` (alone): 1 file, 179 passed.
     - `npm run test:browser`: 26 files, 291 passed, 3 skipped.
5. **result.md → pass.** It says what moved, what is new, the `keep_names` deviation and its reason, what could not be verified (a real chat host, a real deploy), and gives the founder step.

**The new tests catch what they guard.** Each break was a scratch change, reverted with `git checkout --`:

| Break | Result |
| --- | --- |
| Link listener disabled | The frame test fails: the frame navigates away and the next click times out. |
| `scrollIntoView` removed | Fails with "expected 0 to be greater than 1000". |
| `keep_names` set to true | Both `comment-library` tests fail (the resource contains `__name`). |
| The `__PAGE_COMMENTS_LIB__` replacement dropped in `mcp.ts` | 2 cases in `chat-preview.test.ts` fail. |
| A `setTimeout` added to the library | `lint:react` errors. |
| A `setTimeout` added to `app/src/main.tsx` | `lint:react` errors, so the `--config` change still lints the app. |

**`"keep_names": false` breaks nothing.**
- Two local `wrangler deploy --dry-run` builds: 0 `__name` with the setting and 2411 without it.
- Without keepNames, only identifiers esbuild renames to avoid clashes change their `.name`. There are 460 of them, mostly zod internals and `$constructor`.
- Every error class whose name matters sets `this.name` explicitly: AuthorizationError, OAuthError, CimdFetchError, ExternalTokenError, ProtocolError, SdkError and SdkHttpError.
- `ViewResolver` keeps its name (the class name is taken from the variable it is assigned to), and its export name is unchanged.
- `errorClass` in log records is a fixed set of strings (`packages/core/src/log-guard.ts:59`), not class names.
- Every `.name` read in `workers/api/src`, `packages/core/src` and `workers/view/src` is a data field. zod's `constructor.name` reads feed only error text.

## Adversarial checks
Not applicable (`risk: standard`). No boundary is touched:
- `workers/view/src`, publish keys and take-down are not in the diff.
- The frame keeps `allow-scripts` only.
- The library is inserted through a function replacer, so a `$` in its source cannot be mangled.
- The built library contains `<\/script>`, never a literal `</script`.

## Alignment
- **INIT-003 and R-0019 B1:** one implementation that the chat view uses now and B2/B3 can import (AP-003).
- **AP-009:** no capability or validation moved.
- **AP-017:** the new behaviour is proven in a real browser against a Worker built by Wrangler.
- **FDN-027:** the library is in the lint's file list, and the timer rule bites on it.
- **Contract deviation:** `keep_names: false` is recorded as an executive decision, with its reason.

## Blocking issues
None.

## Suggestions
- **Inner names do not all survive bundling.** R-0019 §7.1 says they do, and the README and result.md repeat it. In the Wrangler build, esbuild renames some inner names of `pageCommentsLib` to avoid clashes with the rest of the bundle: `html`→`html2`, `refused`→`refused3`, `node`→`node3`. This is harmless, because the whole function is turned into text as one piece, so the renames stay consistent (the frame test passes on that build). B2 must not depend on any inner name as a string. A corrected line in the README would help.
- **Only one test covers the Wrangler build.** Only `comment-library.test.mjs` exercises a Wrangler-style build. The full chat-view suites are bundled by plain esbuild, so that test alone guards against a `keep_names` regression. It does catch one.
- **Edge cases of the link rule still navigate as before.** They end on the browser's error page; none is a boundary issue:
  - links inside the page's own shadow DOM;
  - a page script that calls `stopPropagation` on the click;
  - SVG links that use only `xlink:href`.
- **Loose types.** `page-comments-lib.d.ts` types the library as `Record<string, any>`. Tighten it when B2 imports it.
