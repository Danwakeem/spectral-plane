---
task: T-0119
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 7c4d28b5b83f0d4d13576f75bb890cd8d2acb769
verdict: pass-with-notes
---

# T-0119 verification

Round 1. The risk is `boundary`. I reviewed commit 9fa2116, which was one commit on a9be59c. The same change was then put on the new main a79e3e7 as 7c4d28b, and that commit is `reviewed_head`. Here is why the move changes nothing:
- `git diff a9be59c 9fa2116 | git patch-id` and `git diff origin/main HEAD | git patch-id` are equal: `8d598b99052e3f96faa7e3a33341a46dcdd22daf` (`--stable`: `4096ebec…` for both).
- `git diff --stat a9be59c origin/main` shows only three other tasks' `result.md` files (T-0116, T-0117, T-0118; 9 lines added). No code changed.
- On 7c4d28b I ran `npm run check` and `scripts/work-check lint` again. I did not run the other suites again, because no code differs from what they ran on.

I read the contract, `result.md`, the screenshots and the whole diff. I also read R-0019 §4.2–4.4, and S1 and S5–S10 of the T-0114 review. I ran every suite myself. I wrote my own hostile probes, which drive the real Worker under `wrangler dev` (`browser-test/stack.mjs`) and Chromium with a real session. They live in scratch under `$TMPDIR/spectral-plane/T-0119-review/` and are not committed. I broke the code on purpose in a scratch clone to see the new tests fail. Nothing blocks. The notes below are suggestions.

## 1. Checks run by me

| Command | Result |
| --- | --- |
| `npm run check` | clean, on 9fa2116 and on 7c4d28b |
| `npm run lint:react` | clean. No effect hooks, timers, `innerHTML` or `dangerouslySetInnerHTML` in the new files (I searched for them too) |
| `npx vitest run --project workers` | 42 files, 1221 tests passed |
| `npx vitest run --project view` | 15 files, 432 tests passed |
| `npx vitest run --project smoke` (alone) | 1 file, 189 tests passed |
| `npm run test:browser`, run 1 | 28 files: 314 passed, 3 skipped |
| `npm run test:browser`, run 2 | 28 files: 314 passed, 3 skipped. The worker saw one unexplained failure; it did not come back in two runs, so I could not identify it |
| `bash scripts/deploy-guard.test.sh` | 560 passed, 0 failed |
| `scripts/work-check lint` | 115 tasks ok, on 9fa2116 and on 7c4d28b |

`git diff --stat a9be59c HEAD -- workers/view/src` is empty. No viewer test, chat-view suite, governance file or `infra/` file changed.

## 2. The acceptance criteria

1. **The view.** The new Chromium suite opens the view from the card's menu, from the badge, and from a card inside a folder, whose back link returns to that folder. It also covers:
   - bubbles on by default, and bubble ↔ thread in both directions;
   - Show resolved, Show bubbles, and Reload driven from the parent (the iframe's `key` changes);
   - a browser reload at `/pages/<id>`, and a revised page;
   - light, dark, and 390 px width.

   I looked at the dark screenshot. The caption sits outside the frame's box. **Holds.**
2. **The §4.3 rows.** They are covered in the worker's suite and in my own probe (§3). **Holds.**
3. **The frame address** (`workers/api/src/app-react.ts:264-275`).
   - It refuses unless all of these hold: GET, no `Authorization`, `Sec-Fetch-Dest` exactly `iframe`, `Sec-Fetch-Site` exactly `same-origin` (each absent is refused, so the `jsonBody` tolerance was not copied), the session cookie, `?v=<current>` and nothing else in the query, and `previewMyPage`. Every refusal returns `null`, so the caller gives its ordinary unknown-route answer.
   - `framePolicy` is built from the imported `CSP`, not `PAGE_CSP`, with exactly the three changes. `test/app-comment-view.test.ts` checks this from the import.
   - The body is our part at byte 0, then the stored bytes unchanged.
   - In workerd, every refusal is compared with the unknown-route answer on status, headers and body. **Holds.**
4. **The two `/_api/` reads.** They are tested for:
   - no session → 401, `Authorization` → 403, another account or an unknown id → the same 404;
   - archived: the preview is 404, the list works; removed: the same; suspended: 401;
   - no key, token, form token or founder key in any answer.

   `authorKeySecret` in `PersonContext` only makes the opaque author keys, exactly as `comments.ts:19` and `preview.ts:29` already do, and never appears in an answer. **Holds.**
5. **An archived page.** It shows its list read-only, with Restore and no frame, and restoring brings the frame back (Chromium). A page removed by Spectral Plane has no Restore, and the server refuses it anyway (`putBackMyPage`). **Holds.**
6. **Nothing of the viewer changed.** `workers/view/src` and the viewer's and chat view's suites are unchanged and pass. **Holds.**
7. **Every listed command passes** (§1). **Holds.**
8. **`result.md`** has what was built, what was not verified (Firefox and Safari), the three screenshots and the founder's steps. **Holds.**

**The three existing tests that changed.** Each change is minimal and justified:
- `app-react.test.ts`: the written-out shell policy gains `frame-src`, and the "nothing loose" check takes out only that exact directive first.
- `app-access-account.test.ts`: the `SHELL` regex gains the same directive.
- `app-react.test.mjs:174,190`: the card's link is found by its name, because the badge is now a second link. The assertions are unchanged.

**The shell policy in smoke** (point 7 of the brief). Smoke cannot check it, and that is acceptable at this stage:
- The shell is served only to a session, and smoke has none (a visitor gets `303 /`).
- Its exact value is pinned by three workerd tests, and Chromium checks that the shell reports no violation.
- `APP_ORIGIN` is `https://app.speck.page` in `wrangler.jsonc:15`, the value the tests use.
- Smoke does check what a visitor can see: the frame address gives the unknown route byte for byte, and the thread read gives 401 JSON. Each has its failing cases in `smoke.test.mjs`.

## 3. My own probes against the real Worker

**Server.** I sent requests with the real session cookie and compared each answer with the app's unknown-route answer (status, headers and body).
- Each of these gave the same answer:
  - path tricks: `/_frame/pages/<id>/`, `//_frame/…`, `/_frame%2Fpages/…`, `/_frame/pages%2F<id>`, `/_FRAME/…`;
  - query tricks: `?v=%31`, `?&v=1`, `?v=1&`;
  - OPTIONS, an empty cookie, and `Sec-Fetch-Dest: iframe, iframe`.
- Three answers differ from it, and none is a hole:
  - HEAD: the same 404, without a body, as HEAD always is.
  - The API's own host: that host's own unknown route, as the contract asks.
  - `/./`: fetch normalises the path, so it is the real address and is served.
- The answer it serves has exactly the header set. Wrangler dev adds gzip.
- Static Assets cannot answer first: `"run_worker_first": true` (`wrangler.jsonc:31`).

**Chromium, a hostile page in the view.** The other site received nothing; its server also listened for WebSocket upgrades. Each of these was blocked or threw:
- `document.domain`, XHR to `/_api/session`, EventSource, WebSocket, and `fetch` of another `/_frame/` address;
- registering a service worker, IndexedDB, Cache Storage, cookieStore, `top.name`, and setting `top.opener`;
- `<link rel=prefetch>`, an outside stylesheet, `<object>`, a nested iframe to `/pages`, and `srcdoc`;
- clicking a link with `target=_blank` (no window opened), a link with `ping`, and a form with `target=_top`.

`history.back()` from the frame left the top page where it was. The frame's own `location.reload()` arrived without the cookie and left the box blank (see suggestion 2).

**Forged bridge messages.** I sent `speckBubble` with 99, `"1"`, an object, and `1` with an extra field, plus `speckPick`, `speckGo`, `speckBubbles` and a bare string. At most they highlighted thread 1, which was drawn. Nothing was written, and the URL stayed put.

**Text, not markup.** Markup in the title, the anchor's snapshot, the note and the key's name (shown as the agent's name) was drawn as text. `window.pwned` stayed undefined, and there is no `img[src=x]` in `main`. The shell reported no policy violation of its own.

## 4. Mutations (scratch clone, one at a time, then reverted)

| Mutation | workerd (`app-comment-view`, `app-react`, `app-access-account`) | Chromium (`app-comments-react`) |
| --- | --- | --- |
| drop the `Sec-Fetch-Dest` check | 1 failed | 0 failed (the `Site` check and the Strict cookie still refuse) |
| drop the `Sec-Fetch-Site` check | 1 failed | 0 failed (the Strict cookie still refuses) |
| let an absent `Sec-Fetch-Site` through | 1 failed | — |
| drop the `v` check | 2 failed | — |
| frame `connect-src *` | 1 failed | 1 failed |
| frame `frame-ancestors *` | 1 failed | — |
| shell `frame-src <origin>/` (whole origin) | 3 failed | — |
| shell `frame-src *` | — | 1 failed |
| drop the `Authorization` check | 1 failed | — |
| drop `Cache-Control` from the frame headers | 1 failed | — |
| serve any owner's page | 1 failed | — |
| serve archived pages (drop `shown`) | 2 failed | — |
| drop the frame route's own session-cookie check | 0 failed (`previewMyPage` refuses without a session anyway, so the check is redundant) | — |

## 5. Suggestions (none blocks)

1. In `workers/view/browser-test/app-comments-react.test.mjs:464`, the comment says the frame address is "framed by the app's own origin through a plain page of the app". The code only opens `/pages` and checks for no violations. Fix the comment or add the step.
2. `workers/api/README.md` says a page's own reload "shows 'Not found'". In Chromium the box is blank instead, because the 404 answer has `frame-ancestors 'none'`. The caption already says "an error or 'Not found'", so only the README sentence is slightly off.
3. The view's loader reads the person's whole page list (`getPages`, every page of 50) to find one page. That is fine at this stage; it is cost only.
4. A founder's house session can open the frame of ownerless pages. This is the existing `mayReach` rule for a house principal, the same one `takeDownMyPage` uses, so it reaches only the founder; it is recorded here, not a defect.

## 6. Not verified

- Firefox and Safari (S10): the header sandbox, `frame-src` on a frame's own navigation, and `Sec-Fetch-*`.
- Real HTTPS on `app.speck.page`. Everything ran on `localhost`, so it is inferred that the cookie and `Sec-Fetch-Site: same-origin` arrive there; the founder's steps cover this.
- WebRTC and a busy-loop freeze. Both are accepted and stated in the README.
- The worker's one unexplained browser failure. It did not recur in two full runs.
