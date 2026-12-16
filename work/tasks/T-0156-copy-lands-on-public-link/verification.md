---
task: T-0156
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 17717a36fa4e64f8871f725bfd90792a3568a74b
verdict: pass-with-notes
---

# T-0156 verification

One review round, risk `standard`. I reviewed f2d399d (branch `t-0156-final`), one commit on origin/main f49a2d5. The final head is 17717a3, one commit after it. It changes only `browse-react.test.mjs`, taking suggestion 1 below (`git diff f2d399d 17717a3`). On 17717a3 the browse browser test passes: 3 passed. I changed no tracked file; the only change in the worktree is this file. Scratch files are under `$TMPDIR/spectral-plane/T-0156/review/`.

## Criteria

1. **A public copy lands on its public link, and its card opens the same address: pass.** The browser test clicks Make my copy, waits for `${view}/a/<link>`, sees the "Backlog" lane heading of the board, then goes to `/pages` and asserts the Board card's link has that exact href. Passed 5 runs out of 5.
2. **The copy route's answer carries the view address: pass.** `app-templates.test.ts` asserts `viewUrl` equals `new URL("/a/<link>", VIEW_BASE).href` for the copy's own link row. 16 passed.
3. **Checks: pass.** `npm run build:app`, `npm run check`, `npm run lint:react`: clean. `npx vitest run --project workers workers/api/test/app-templates.test.ts`: 16 passed. `npx vitest run --config vitest.browser.config.ts workers/view/browser-test/browse-react.test.mjs`: 3 passed, about 7 s, no timeout. `scripts/work-check lint`: 152 tasks ok, before and after this file.
4. **No new timer or effect, no header change: pass.** The diff adds neither, and touches no header code.

## What I checked

- **Where the address comes from.** `copyTemplate` builds `viewUrl` from the `linkId` it just generated and `ctx.viewBase`, the same way `publishArtifact` and the Pages card's `openUrl` do. The `/_api/templates/copy` route passes only `token, csrf, templateId, visibility, visitorsCanChange` to the core, so nothing in the request body can set it. The Browse action reads no query string. The answer is the app's own same-origin `/_api/` answer.
- **The client check.** `viewerLink` accepts only `http:`/`https:`, a path of exactly `/a/<[A-Za-z0-9_-]+>`, and no query, fragment or user name. A `javascript:` or `data:` address fails, as does any other path. It does not pin the host, which is fine: the address can only come from our own server.
- **Not too strict for production.** Link ids are 26 lower-case Crockford base32 characters (`newLinkId` in `packages/core/src/ids.ts`), all inside the pattern. Production `VIEW_BASE` is `https://speck.page` (`workers/api/wrangler.jsonc`), which gives `https://speck.page/a/<id>`. The browser stack's local `http://127.0.0.1:<port>` view base also passes, and the test proves it.
- **A private copy.** `viewUrl` is `null`, and the action falls back to `/pages/<id>`. For a public copy the answer adds only the link the owner already sees on the card in Pages.
- **The browser test** is still one main-path test. The console watch now runs for the whole test, and the `browsing` flag from T-0152 is gone.
- **Docs.** The README route answer and landing place, and the DESIGN Browse bullet, match the code. `board.ts` does not mention the landing place.

## Blocking findings

None.

## Suggestions (not blocking)

1. In `browse-react.test.mjs`, `stack.query(...)` runs right after the Make my copy click and before `waitForURL`. If the database read ever ran before the copy's write, the destructuring would throw. It never failed in 5 runs, because opening the platform proxy is slow. Moving the query after `await page.waitForURL(new RegExp(\`^${stack.view}/a/\`))` would remove the race.
2. `expect(id).toBeTruthy()` at the end of that test adds nothing, and `id` could be dropped from the query.

Suggestion 1 is taken in 17717a3: the test waits for the landing address on the viewer's origin before it reads the database, then checks that the address is `/a/<link>` of the copy. Suggestion 2 is taken too: the redundant assertion and `id` are gone.
