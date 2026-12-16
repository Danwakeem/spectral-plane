---
task: T-0121
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 1cb78406af2401e41cb91ae45c348fb6d4734747
verdict: pass-with-notes
---

# T-0121 verification

Round 1. Risk `boundary`. Reviewed commit 1cb7840, one commit on origin/main 6d9b705 (`git fetch origin main && git rev-parse origin/main` gave 6d9b7053ffa529ff1dd4bcf67f51a03346f8a451 before this record was written). I read the whole diff (`git diff origin/main HEAD`, 19 files). My probes ran as temporary test files against the real Workers (workerd, and the browser-test stack in Chromium). I removed each file after its run. Every product-code mutation was undone with `git checkout --`, and the app was rebuilt after. The only change left in the worktree is this file.

## Criteria

1. **Pick, save, "You", chat view, whole page, reply, resolve, reopen, refusals, Escape: met.** Shown by `app-comment-write-react.test.mjs` tests 1 to 3, which passed in both full runs. My own probe saved a pick, a whole-page comment and a reply, each stored `via: session`. Escape cancelled the card on wide and on phone.
2. **Forged messages cause no write; a forged pick shows its snapshot before Save: met.** Their forger test passes. My flood page sent picks the whole time: hundreds of picks of another part, ids of 100,000 characters, 100,000-step paths, 32 steps of 40 characters, a `__proto__` key, `speckBubble`, `speckGo`, `speckCopy` and `speckSave`. Results:
   - While idle: no card, no hint, 0 writes.
   - While picking: the first believed pick was the one shown. The card did not change while I typed or afterwards.
   - The saved anchor's snapshot and path were exactly the ones shown before Save.
   - With the frame back after Save and after Cancel: no card reopened and the write count stayed at 1.
   - The clipboard was unchanged and no Copied box appeared, because no Copy was clicked.
   - Markup in the title, the page text (snapshot) and the note rendered as text: 0 `img`, 0 `b`, `window.pwned` unset. The Copied text kept the literal `<b>`.
3. **Focus thief: met.** My thief page grabbed focus with `autofocus`, on load and DOMContentLoaded, with `setInterval(0)`, `requestAnimationFrame`, a MessageChannel loop, on every message from the app, on blur and focusout, and on pointerdown and click (including a microtask). I typed 36 characters with no delay at each of these moments:
   - right after the pick click, without waiting for the card;
   - 30 ms after the pick click;
   - right after Whole page, once the frame had come back from Escape;
   - right after Reply, just after Save had brought the frame back;
   - on a 390 px phone, right after the tap that opens the Sheet;
   - on that phone, right after Reply.

   Every character landed in the app every time. The view has no other text field (no search box). Only the compose and reply textareas take text, plus checkboxes. When the frame comes back it loads the same gated `/_frame/pages/<id>?v=` address. The only things sent to it are bubbles, `speckGo` and `speckPick`. A cancelled note is cleared.
4. **Copy request: met.** The test compares the clipboard and `[data-copied-text]` exactly with `askText(...)`. Both the thread button and the Save tick box are covered. The tick box starts off (`tell: false`). The README states the clipboard limit under "Copy request (E3 a)".
5. **The write cases of R-0019 §8: met.** `app-comment-write.test.ts` has 8 tests. My extra workerd probes found:
   - CORS preflight: 404 with no `access-control-*` header.
   - `Sec-Fetch-Site: same-site` and `none`: 403.
   - `csrf` sent as an object or an array: 403.
   - A body over the bound: 403. Take-down with a 2,100-byte body: 403, so the other routes still stop at 2,048.
   - Nested or extra fields (`meta.typed`, `name`, `in`, `author`): stored as session, no `typed`, author `person`.
   - A reply or a resolve that pairs my page A with a thread of my page B: 404 `not_found` with the same words as an unknown page, and nothing written.
6. **Phone at 390 px: met.** Their test passes. My probe found:
   - The Sheet is `role=dialog`, labelled "Comment" and described.
   - Eight Tabs kept focus inside the Sheet.
   - Escape closes it, and a tap on the overlay closes it and brings the frame back.
   - Removing the 16 px corner button loses no way to close the Sheet, by keyboard or by touch.
7. **Viewer, chat view and T-0119 tests unchanged: met.** `git diff --stat origin/main HEAD -- workers/view/src workers/api/src/preview-policy.ts` is empty. The `app-react.ts` diff touches no policy, `frame-src` or `frameHeaders` line. One existing test changed, the phone part of `app-comments-react.test.mjs`. That change is justified: T-0119's "list under the frame" is untrue by design once there are tabs (R-0019 §6.5). The new version checks more: each tab shows exactly one pane, there is no sideways scroll, and buttons are 40 px.
8. **Commands: met.**
   - `npm run check`: clean.
   - `npm run lint:react`: clean. The app has no effect hook and no timer.
   - `--project workers`: 43 files, 1229 passed.
   - `--project view`: 15 files, 432 passed.
   - `--project smoke` (alone): 191 passed. A first run alongside my browser runs gave 13 failures, caused by the load, as AGENTS.md warns.
   - `npm run test:browser`, twice: 29 files, 323 passed and 3 skipped in each run, with no failure. The `access-account-react.test.mjs:70` failure did not recur.
   - `bash scripts/deploy-guard.test.sh`: 560 passed, 0 failed.
   - `scripts/work-check lint`: 117 tasks ok.
9. **result.md: met.** It covers what was built, what was not verified, three screenshots and the founder's steps.

**The tests bite.** Each mutation below made the named tests fail:
- `personOf(..., false)` in `addMyComment` and `setMyCommentResolved`: 2 tests.
- `mayActOn` replaced by `true` in `actableState`: the other-account test.
- `MAX_COMMENT_BYTES = 20_481`: the bound test.
- Route bound set to 2,048: the bound test.
- Picks believed outside picking: both forger tests.
- iframe kept while composing: 6 browser tests, including the focus thief.

## Adversarial checks

**Anchor sent as a JSON string: no rule is loosened, and I agree with the choice.** The outer body still goes through every write check: Origin, `Sec-Fetch-Site`, content type, bound, the strict JSON check and the token. The string is parsed only after all of these, and the core's `anchorOf` then validates the result, exactly as for MCP and `/v1` callers. `anchorOf` allows only listed keys and rebuilds the stored anchor from the fields it checked. My probes against the route:

| Probe | Answer |
| --- | --- |
| `__proto__` or `constructor` key | 400 (unknown field) |
| `fx` of 1e308 or 1e999, `twins` of 1e20 | 400 |
| 5,000-deep array, 3,000-deep `steps` | 400, no crash |
| JSON text of `null` | whole page, the same as leaving the anchor out |
| JSON text of a number, a string or an array | 400 |
| Empty text, or text that is not JSON | 400 with fixed words |
| 18 KB snapshot | 400 |
| `typed` inside the anchor | 400 |
| Markup in the snapshot | stored as text |
| Repeated keys inside the string | last one wins, as `JSON.parse` does for MCP and `/v1` |

The strict check exists so that take-down receipts are unambiguous (R-0005 §6.2). That reason does not apply to an anchor, which the core rebuilds before storing. The string can carry nothing the body check is there to stop. Its words, its size and its token are bounded by the outer checks. The alternative, a core wrapper that takes the fractions as integers, would add a second form of the anchor for one adapter. The string costs one `JSON.parse` in one route.

**The focus solution: I accept it.** The worker reports that a `focusout` handler, `inert`, `display:none`, `visibility` and a modal dialog all leak keystrokes. I did not repeat those, but my wider thief confirms that taking the frame out of the document holds, including the first keystrokes, even right after the click inside the frame that makes the pick. The cost is that the page is hidden while a note is written, and the result states it for the founder.

## Alignment

AP-009: both capabilities are `personOf` followed by the existing capability, and the adapter holds no rule. AP-003: no new pattern. AP-017: the evidence is end to end, against the real Workers in Chromium. The three boundaries hold:
- Publish keys: no key appears in any answer of the new routes.
- Take-down: archived, removed, unknown and other-account pages give one indistinguishable 404, and archived pages refuse writes.
- The public viewer: `workers/view/src` is unchanged, and so are the frame and shell policies.

## Blocking issues

None.

## Suggestions

- **S1 (phone, not a boundary).** A page that calls `focus()` in a loop scrolls the app's own document (scrollY 242 on a 390×844 screen), so the Comment button and the tabs move out from under the person's finger. Playwright's real clicks missed them, and I had to use `element.click()`. No keystroke or write leaks. Consider `scroll-margin` or containment, or note it with S2's accepted cost.
- **S2.** While picking, Escape only works if focus is in the app: the `onKeyDown` handler is on the app's wrapper. After a click in the frame, Escape goes to the page. The Cancel button covers this.
- **S3.** A page can send picks before the person presses Comment, and the first pick that arrives after picking begins is believed even if the person never clicks inside the frame. My flood's stored anchor came from a pick sent before "on". This is allowed by R-0019 §4.3 because the snapshot is shown before Save, but it is worth one line in the README.
- **S4.** Very large notes with a large escaped anchor can get a bare 403 from the 20,480 bound, and the view then shows "Reload the page and try again", which is misleading. This is an edge case and result.md already notes it.

## Not verified

- Firefox, Safari and a real phone.
- HTTPS on the real hosts.
- A page that overwrites the clipboard on its own, between Copy and the paste.
- The founder's step of pasting into Claude.
