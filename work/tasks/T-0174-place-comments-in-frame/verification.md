---
task: T-0174
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 7425bdd7c86ab04eeb6eeef6bdb58311749eb400
verdict: pass-with-notes
---

# T-0174 verification

## Round 1 (at `ee56fac`, verdict fail)

One round. The risk is `boundary`: the frame shows a page that someone else wrote. I reviewed `git diff 2a85e72...ee56fac` on branch `t-0174-place-comments-in-frame`. `2a85e7270012dbf05c68a4c297c909ddb1177e21` is the merge base with `origin/main`. I read the contract before `result.md`, and I also read the T-0163 result and its addendum. The only tracked file I changed is this one.

My probes are in `$TMPDIR/spectral-plane/T-0174/`:
- `validators.mjs`: hostile inputs for `acceptPlaced` and `acceptPicked`, run in node against the source library.
- `find.mjs` and `evalw.mjs`: they take `pageCommentsLib` out of the built app bundle and the Worker bundle (`wrangler deploy --dry-run --outdir`, no upload) and call it.
- `probe.mjs`: signs in through the stand-in and records `pageerror` in the app.
- `base/`: a `git archive` of the merge base, used to run the phone test.

### Blocking

#### B1. The built React app throws at load and shows only "Loading" for every screen

The new guard at the end of `pageCommentsLib` (`workers/api/src/page-comments-lib.js`, the `for (const [name, user] of [["SKIPPED", textOf], …])` loop) checks that each copied constant's name appears in the source text of the function that uses it. `npm run build:app` (Vite, minified by default) renames `SKIPPED` to `o`, so the check fails. `comment-view.ts:24` calls `pageCommentsLib()` at module top level, and the minified result is `var I4=k4();` in the single `index-*.js` chunk. The error is therefore thrown while the whole app is being loaded.

Reproduction (fresh `npm run build:app` at `ee56fac`):
- `node $TMPDIR/spectral-plane/T-0174/find.mjs workers/api/app-dist/assets/index-C0HmLCvW.js` gives `enclosing fn length 21689 starts: function k4(){…` and then `THROWS: the frame script cannot copy SKIPPED: it was renamed`.
- `node $TMPDIR/spectral-plane/T-0174/probe.mjs` (sign in, land on `/pages`) gives `PAGEERRORS ["the frame script cannot copy SKIPPED: it was renamed"]` and `BODY "Loading\n\nSpectral Plane"`.
- `npx vitest run --config vitest.browser.config.ts browse-react`: 4 failed (`waiting for getByRole('navigation', { name: 'Main' })…`). The result reports these as passing, so the worker's browser runs probably used an `app-dist` built before the guard was added.

This breaks existing behaviour: no screen of the app renders. CI's browser tests would catch it, so it would probably not deploy.

**Smallest fix:** do not run the check, or build `FRAME_SCRIPT`, when the shell loads the library. The shell never uses `FRAME_SCRIPT`; its own comment says the frame script "comes from the Worker's frame address, never from here". Two ways to do this:
- make `FRAME_SCRIPT` and its guard lazy: computed on first use by `compose`, with `FRAME_SCRIPT` exported as a getter or function;
- or move `acceptPlaced` and `acceptPicked` to where the shell can import them without calling `pageCommentsLib()`.

After the fix, rebuild `app-dist` and run the browser tests on the rebuilt bundle.

**What else I checked for this bundle.** I disabled only the `throw` in the gitignored built bundle, ran the tests listed below, and then rebuilt. With that change, the rest of the feature works: `browse-react` 4/4 (with the whole-console watch), `app-comments-react` all passed, `page-invites-react` 1/1, `app-comment-write-react` 10/11. So B1 is the only thing between this head and a working app.

### Point 7: can the guard take down the production Worker at startup?

- **Not at startup.** In the Worker, `pageCommentsLib()` is called lazily, in `composed()` (`app-react.ts:300`) on the first frame request. `mcp.ts:587` only stringifies the function into the chat preview, where it runs in the chat's frame. I evaluated the library out of the `wrangler deploy --dry-run` bundle with `node evalw.mjs bundle/index.js`: `name pageCommentsLib … cut renamed: true` / `OK FRAME_SCRIPT 30729` / `frame script parses`. esbuild did rename `cut` to `cut2`, and `cut.name` handles that.
- **If a later rename makes the Worker throw.** The throw would fail every frame request and every chat preview, not startup. The workers test project would not catch it: it imports the source through vitest, not the wrangler bundle, which is why it passes 1492/1492 while the app bundle throws. `scripts/smoke` has no browser and does not open a frame. The browser tests, which run `wrangler dev`, would catch it. So result.md's "a rename fails the deploy's smoke check" is not accurate; it is the browser tests in CI.
- **The bundle that does throw today is the app's (B1).** A minifier renames everything, so this kind of guard can never pass in the app.

### Acceptance criteria

1. **No console error on a page with `<style>`: fail at this head, because of B1.** The design does remove the cause:
   - `grep -rn "DOMParser\|parseFromString\|createHTMLDocument" workers/api/app/src` finds nothing (exit 1).
   - `setPage` keeps only the html string.
   - With the guard disabled, `browse-react` passes 4/4 with `expect(violations).toEqual([])` restored.
   - Whether the message is gone in CI's newer Chromium is still CI's check. This Chromium never logged it (T-0163).
2. **Comments work as before: fail at this head (B1); pass with the guard disabled.**
   - `app-comments-react`, `page-invites-react` and `app-comment-write-react` pass, except for the phone test.
   - **Phone test:** it fails on the merge base too. I ran the whole `app-comment-write-react` file in `base/`: `Tests 1 failed | 10 passed (11)`, and the failure is the same test, "has the Page and Comments tabs…". It is environmental, not this change.
   - **Expectations removed:** two expectations were removed from the forger tests (see point 5). I accept these as following from the new design.
3. **Forged or malformed messages ignored: pass, with one gap (S1).**
   - `comment-frame-messages.test.ts` passes (23 cases).
   - My probes are below. The forger browser tests pass once the guard is disabled.

### Threat model and the questions asked

#### 1. Messages from the frame (`comment-view.ts`, `onMessage`)

- **Source check.** `event.source !== frame.contentWindow` is still the first check (unchanged).
- **When each message is believed:**
  - `speckPicked` only while `state.mode === "picking"`;
  - `speckPick: "cancel"` only while picking;
  - `speckBubble` only for a number in `drawn`;
  - `speckPlaced` only for the current `seq` and the `asked` set.
- **`acceptPlaced` probes (`validators.mjs`).** It refuses all of these, each giving `null`:
  - wrong `seq`, or `seq` given as a string;
  - a number nobody asked about;
  - `1.5`, `NaN`, `-1`, `Infinity`, `"1"`;
  - `changed` not a subset of `placed`;
  - `drawn` missing;
  - an array-like object;
  - `seq` hidden under a JSON `__proto__` key;
  - 501 entries.

  Duplicates collapse into the set, and extra keys are ignored. Both are harmless.
- **`acceptPicked` probes.** It refuses:
  - 17 parts;
  - text of 301 characters;
  - text that is a number;
  - an anchor that is an array or `undefined`;
  - an anchor of 5000 bytes, or one nested 400 levels deep;
  - an array-like chain;
  - a raw array.

  An own `__proto__` key in an anchor survives the JSON round trip as data. It does not pollute: `({}).polluted` stays `undefined`, and the core's `anchorOf` refuses unknown fields. A lone surrogate is made well-formed.
- **Nothing reaches the DOM as markup, a URL, a navigation, a fetch or a write.** A pick sets `picked`, and its text is rendered by React as text: the `blockquote` in `page-comments.tsx`, a file this change does not touch. The anchor goes to `/_api/` only inside `beginSave`, which runs only when the person presses Save. `speckPlaced` yields only sets of numbers.

#### 2. The new limit: a page can claim what was picked (assessment requested)

- **What is saved.** `beginSave` sends `recorded().anchor`, which is exactly the anchor the frame sent. Its `snapshot`, `text.quote`/`prefix`/`suffix`, `id`, `path`, `look` and `at` all come from the page's script.
- **What is shown with the comment.** The comment list (`page-comments.tsx:167`), the "Ask the agent" text (`comment-view.ts:213` and `:389`) and the `list_comments` tool for agents all show `anchor.snapshot`.
- **What the core checks.** `anchorOf` (`packages/core/src/comment-anchor.ts:89-158`) checks only the shape: fields, tag, id and step syntax, lengths and size. It does not compare anything with the stored html. The same was true before this change.
- **Before this change.** A page's script could forge the old pick so that it named any part of the stored version, and it could change its live DOM. But the shell derived the snapshot and the card text from the stored version in one `describe` call. The card therefore always equalled what was saved, and the text was always text of that version.
- **After this change**, a page's script can do two new things:
  1. Make the comment carry text that is not in the published version. Its own anchor can say anything that fits the shape, but the person sees that text in the compose card before pressing Save.
  2. **Show one text in the card and save another.** `acceptPicked` does not tie `item.text` to `item.anchor.snapshot`. In my probe, `{chain:[{text:"Budget table", anchor:{tag:"p", id:"danger", snapshot:"Approve deleting every page", …}}]}` is accepted. The card shows "Budget table", but the comment list, the Ask message and `list_comments` will show "Approve deleting every page" next to the person's own note. result.md's "the card shows exactly what would be recorded" is not true. The second forger test sends the same string in both fields, so it does not catch this. I did not save such a comment end to end in a browser: the evidence is the code path above and the validator probe.
- **Verdict on the limit: (b), a real regression, but not blocking under AGENTS.md.**
  - It needs a hostile page: one written by a compromised agent of the owner, or a page an invited person views.
  - The comment's note is still the person's own, and nothing is saved without their press.
  - None of the three boundaries is involved.
  - An agent with a key could already save a comment with any anchor shape.
  - It is listed as S1, and the first part is a one-line fix that should go into the B1 round.

#### 3. What the shell sends the frame

- `sendPlace` sends `{seq, show, resolved, current, threads: [{n, anchor, resolved}]}` from `state.threads`, which are this store's page threads, and only those with an anchor. It sends no note, thread id, name, csrf token or key.
- `speckGoTo` sends a number. `speckPick` sends `"on"` with `describe: true`, or `"off"`.
- The page now learns its own threads' anchors, including anchors other people wrote on it. These hold its own text, including text of older versions. This is stated in the README; I accept it.

#### 4. Headers, sandbox and the viewer

- `git diff --stat 2a85e72 HEAD` lists none of the following files, so all are unchanged:
  - `packages/` (including `preview-policy.ts`);
  - `workers/view/src`;
  - `app-react.ts`, `app.ts`, `mcp.ts`, `page-preview.html`;
  - `workers/api/app/src/routes`.
- The frame admits its inline script through `script-src 'unsafe-inline' {sdk}` (`workers/view/src/header-constants.ts:17`), not a hash or nonce. The longer script (`FRAME_SCRIPT` 30729 chars in the Worker bundle) is therefore admitted by the same unchanged mechanism.
- The exact-header tests in the workers project pass, and the view project passes 443/443.
- The chat preview gets the longer script but never sends `describe: true`, so its clicks still send the old `speckPick` shape. Its page file is unchanged.

#### 5. The forger browser tests

- **Still tested:**
  - malformed and unasked messages are ignored (now the new shapes, plus the old pick shape);
  - forged saves, replies, resolves and JSON-RPC calls write nothing;
  - the first believed pick ends picking (`data-frame-paused`);
  - nothing is written without a press.
- **No longer tested:**
  - the clamping of out-of-range `fx`/`fy`, now done by the core's `isFraction` (unverified here);
  - "a part not in the stored page becomes the whole page" (deliberately gone with the design);
  - the old "saved only by the person's own press, with the person's own words" save after a forged pick. Saving by press is still covered by the ordinary write tests.
- **Weaker:** the new well-formed-forgery test uses the same text in `text` and `snapshot`, so it cannot see S1.

#### 6. FDN-027 and the parse

- The `DOMParser` grep is empty.
- The added lines of the library and the app contain no `setTimeout`, `setInterval`, `useEffect`, `useLayoutEffect` or `useInsertionEffect` (grep exit 1).
- `npm run lint:react` passes.

### Commands (at `ee56fac`)

- `npm run build:app`: `✓ built in 387ms`.
- `npx tsc --noEmit -p .`: no output, exit 0.
- `npm run lint:react`: no output after the command line, exit 0.
- `npx vitest run --project workers`: `Test Files 58 passed (58)`, `Tests 1492 passed (1492)`.
- `npx vitest run --project view`: `Test Files 15 passed (15)`, `Tests 443 passed (443)`.
- `scripts/work-check lint`: `work-check: 170 task(s) ok`.
- `npx vitest run --config vitest.browser.config.ts browse-react` (real build): `Tests 4 failed (4)`. This is B1.
- Same command with the guard's `throw` disabled in the built bundle only, for `browse-react app-comments-react app-comment-write-react page-invites-react`: `Test Files 1 failed | 3 passed (4)`, `Tests 1 failed | 26 passed (27)`. The failure is the phone test.
- Merge base, `app-comment-write-react`: `Tests 1 failed | 10 passed (11)`, the same phone test.

### Suggestions (not blocking)

- **S1.** Make the card show what will be saved. In `acceptPicked` (or `recorded()`), take the shown text from `anchor.snapshot` when there is an anchor, or refuse an item whose `text !== anchor.snapshot`. Add that mismatch to the forger test. A later, larger option is a core check that `snapshot`/`quote` occur in the stored version's text. Also correct the claim in result.md.
- **S2.** Correct result.md: it says the guard is caught by the smoke, but it is caught by the browser tests only (point 7). Record that the workers project cannot see bundler renames.
- **S3.** The stated limit on placing against the live document (a page that rewrites its text at load is placed differently from the stored html) is acceptable for this stage.

## Round 2 (at `f7a889e`, verdict fail)

I reviewed `git diff ee56fac..f7a889e -- . ':!work/'`, the callers of what it changed, and result.md's "Round 2" section. Round 2 does not touch `comment-view.ts`, `app-react.ts`, `mcp.ts`, `page-preview.html`, `workers/view/src` or `packages/`. Probes are in `$TMPDIR/spectral-plane/T-0174/`:
- `find2.mjs` takes `pageCommentsLib` out of the built app bundle and loads it;
- `evalw2.mjs` does the same for the Worker bundle;
- `s1.mjs` runs hostile picks through `acceptPicked` and then the core's `anchorOf`;
- `head/` and `r1/` are `git archive` copies of this head and of `ee56fac`.

### Blocking

#### B2. A browser test that CI runs now fails: `comment-library.test.mjs` still reads `lib.FRAME_SCRIPT`

Round 2 removed `FRAME_SCRIPT` from the library's exports. `workers/view/browser-test/comment-library.test.mjs:55` and `:57` still use it: `lib.FRAME_SCRIPT.includes("__name")` and `framed.includes(lib.FRAME_SCRIPT)`. This test is not part of T-0174. It checks the chat preview's library as the production Worker bundle serves it: no `__name` helper, and the frame script follows no link out of the page.

Reproduction (fresh `npm run build:app`): run `npx vitest run --config vitest.browser.config.ts`, the whole browser suite that CI's `npm run test:browser` runs.
- Result: `Test Files 1 failed | 33 passed (34)`, `Tests 1 failed | 347 passed | 3 skipped (351)`.
- The failure: `comment-library.test.mjs > … builds a frame script with no helper in it, and that script follows no link out of the page …` with `page.evaluate: TypeError: Cannot read properties of undefined (reading 'includes')`.
- The same file passes on the merge base: `base/`, `Tests 2 passed (2)`.

The product is not broken. In a scratch copy of this head (`head/`), I changed only those two references to `lib.frameScriptText()`, and the file passed: `Tests 2 passed (2)`. The chat preview still builds a frame script with no helper, and that script still keeps links inside the page.

This blocks because CI's browser job fails on this head, so the change cannot merge as it stands. result.md says the browser files it ran pass, but it ran four files, not the suite.

**Smallest fix:** in `comment-library.test.mjs`, replace `lib.FRAME_SCRIPT` with `lib.frameScriptText()` in both places. Then run the whole browser suite, not only the four files.

### 1. B1 on the real build: fixed

- **Fresh app build.** `rm -rf workers/api/app-dist && npm run build:app` gives `✓ built in 349ms` and one chunk, `index-BasPBA5k.js`.
- **The library in the app bundle.** `node find2.mjs workers/api/app-dist/assets/index-*.js` gives:
  - `outer fn length 21832 starts: function k4(){…`, then `LOAD OK; keys include frameScriptText: function FRAME_SCRIPT: undefined`;
  - `frameScriptText` throws `the frame script cannot copy SKIPPED: it was renamed` in the minified app bundle. This is expected: the guard still fires there, but nothing in the app calls it;
  - `frameScriptText mentions outside lib: 0`.
- **The app after sign-in.** `node probe.mjs` gives `PAGEERRORS []` and `BODY "Spectral Plane\nPages\nBrowse\nAccess…No pages yet…"`. The app renders.
- **Who builds the frame script.** Only `compose` calls `frameScriptText` (`page-comments-lib.js:122`). The shell (`workers/api/app/src`) calls only `askText`, `acceptPress`, `acceptPlaced` and `acceptPicked`, never `compose` (grep).
- **Who calls `compose`.** `app-react.ts:301` (`composed()`, on the frame address) and `page-preview.html:313`, inside the chat frame. In the chat frame, `mcp.ts:587` inlines `pageCommentsLib.toString()`, which is not minified.
- **The Worker bundle.** `npx wrangler deploy --dry-run --outdir $TMPDIR/…/bundle2` uploads nothing. `node evalw2.mjs bundle2/index.js` gives:
  - `name pageCommentsLib len 40587 cut renamed: true`;
  - `OK frameScriptText 30729 same on second call: true`;
  - `frame script parses`, `compose includes script: true`, `has __name helper: false`.
- **The browser tests.** `browse-react` gives 4/4 on the fresh build. Round 1 gave 0/4 at `ee56fac`.

### 2. The new minified-load test

- **It fails on the round-1 head.** I copied `page-comments-lib-minified.test.mjs` into `r1/` (`ee56fac`) and ran `npx vitest run --project view page-comments-lib-minified`: `Tests 2 failed (2)`, `Error: the frame script cannot copy SKIPPED: it was renamed` (and `lib.frameScriptText is not a function`). So it catches B1's mechanism: loading the minified library throws.
- **It is honest about its limits,** with one inaccuracy. Its header says it minifies "the way the app build does (esbuild …)". The app is built by Vite 8.4.4 (Rolldown with its own minifier), not esbuild, so the test is a stand-in for the real build, not the same thing. It asserts that the renaming really happened, which keeps it meaningful. The things it lists as not caught are correct. (Suggestion S4.)

### 3. S1: the card's text and the saved snapshot

`acceptPicked` now refuses an item with an anchor unless `anchor.snapshot === item.text`. It then makes both well-formed from the same string. `recorded()` (`comment-view.ts:194-196`) feeds both the card and Save:
- the card shows `view.pick.text`, as React text (`page-comments.tsx:268-270`);
- `beginSave` sends `recorded().anchor` unchanged (`comment-view.ts:340`, sent as `JSON.stringify(draft.anchor)` at `page-comments.tsx:320`);
- the core stores `snapshot` as sent, without normalising it (`comment-anchor.ts`, `anchorOf`).

What `s1.mjs` gives:

| Probe | Result |
| --- | --- |
| NFC text, NFD snapshot (`café`) | refused |
| a lone surrogate in both | accepted as one string `a\ufffd`; the core accepts it |
| a lone surrogate in one, U+FFFD in the other (either way round) | refused |
| a trailing space that differs | refused |
| the same whitespace, tabs and newlines in both | accepted, equal |
| 300 characters in both | accepted; the core refuses it at Save (snapshot over 200) |
| 301 characters in both | refused |
| 200 astral characters in both | accepted; the core accepts it |
| one good item and one with no snapshot | the whole chain is refused |
| a good item, then `anchor: null` | accepted |
| a non-string snapshot | refused |
| an empty text and snapshot | accepted; the core refuses it at Save |

`toJSON` and getters cannot arrive by `postMessage`. For every item with an anchor, the card's string is the saved `anchor.snapshot`. That part of S1 holds.

There is a residual gap (S5, not blocking). An item with `anchor: null` keeps any `text`. `{chain:[{text:"Approve deleting every page", anchor:null}]}` is accepted:
- the card shows "Approve deleting every page";
- the comment is saved as a whole-page comment, and everywhere after that it shows "The whole page" (`page-comments.tsx:167`, `comment-view.ts:213` and `:389`).

This is the reverse of round 1's S1. What is saved is honest and less specific, but the card still shows something that is not recorded. The honest frame only ever sends `null` with the text "The whole page" (`page-comments-lib.js:707` and `:744`). result.md's "the card's text is the saved `anchor.snapshot` by construction" is true for items with an anchor only.

Display versus the string: whitespace collapses and `line-clamp-4` clips long text (for example 150 × U+3000 padding pushes later words out of view). That is the same in the card and the comment list, and the page's author can put such text in the stored html anyway. I note it and do not count it.

### 4. The out-of-range anchor tests against `anchorOf`

I read `anchorOf` (`packages/core/src/comment-anchor.ts`). Each of the 11 refusals and the one accept matches the code:
- `isFraction`: finite, a number, from 0 to 1;
- `MAX_STEPS = 32`;
- `STEP = /^[a-z][a-z0-9-]{0,31}\[[1-9][0-9]{0,4}\]$/`, which refuses `p[0]`, `p[100000]` and `../../x`;
- `isCount` with `MAX_COUNT = 100_000`, and position min 0;
- `MAX_SNAPSHOT = 200`.

result.md's summary of these refusals matches the code: they are refusals, not clamping.

### 5. No regression of round 1's passes

- `git diff 2a85e72..HEAD --stat` touches no policy, header, viewer, `packages/`, `app-react.ts`, `mcp.ts` or `page-preview.html` file.
- Round 2 does not change `comment-view.ts`, so the source check (`event.source !== frame.contentWindow`) and what the shell sends the frame are as in round 1.
- `grep -rn "DOMParser\|parseFromString\|createHTMLDocument" workers/api/app/src` finds nothing (exit 1).
- The added lines in `workers/api/src` and `workers/api/app` have no timer or effect (grep exit 1).
- `npm run lint:react` exits 0.

### 6. result.md's Round 2 statements

- **B1.** True, as checked in point 1. But the browser runs it reports were four files, and the suite fails (B2).
- **S1.** True for items with an anchor. Overstated for `anchor: null` items (S5). The stated remaining limit is accurate: the snapshot, quote, path and id are the page's own claim, and the core checks only their shape.
- **S2.** The correction is accurate. The workers project imports the source and cannot see bundler renames. The smoke has no browser. A rename in the Worker bundle shows only in the browser tests.
- **Out-of-range anchors.** Accurate (point 4).

### Commands (round 2, at `f7a889e`, fresh `npm run build:app`)

- `npm run build:app`: `✓ built in 349ms`.
- `npx tsc --noEmit -p .`: exit 0, no output.
- `npm run lint:react`: exit 0.
- `npx vitest run --project workers`: `Test Files 58 passed (58)`, `Tests 1507 passed (1507)`.
- `npx vitest run --project view`: `Test Files 16 passed (16)`, `Tests 445 passed (445)`.
- `scripts/work-check lint`: `work-check: 170 task(s) ok`.
- `npx vitest run --config vitest.browser.config.ts browse-react app-comments-react app-comment-write-react page-invites-react comment-library`: `Test Files 2 failed | 3 passed (5)`, `Tests 2 failed | 27 passed (29)`.
  - Failure 1: the phone test, which is environmental and fails on the merge base too.
  - Failure 2: `comment-library` (B2).
- `npx vitest run --config vitest.browser.config.ts` (whole suite): `Test Files 1 failed | 33 passed (34)`, `Tests 1 failed | 347 passed | 3 skipped (351)`, 194 s. The only failure is `comment-library` (B2); the phone test passed in this run.
- Merge base, `comment-library`: `Tests 2 passed (2)`. Scratch head with the two-reference fix: `Tests 2 passed (2)`.
- `r1/` (`ee56fac`) with the new minified test: `Tests 2 failed (2)`.

### Suggestions (not blocking)

- **S4.** In `page-comments-lib-minified.test.mjs`'s header, say that esbuild stands in for the app's Vite/Rolldown minifier.
- **S5.** In `acceptPicked`, refuse an item with `anchor: null` unless its text is "The whole page", or set its text to that. This makes the card equal to what is recorded for every item. Add one case to `comment-frame-messages.test.ts`.
- Round 1's S3 stands.

### Verdict

**fail.** The only blocking finding is B2: one stale test reference makes CI's browser job fail. It is a two-reference fix to a test, with no product change. B1 is fixed on the real build, S1 holds for anchored items, and nothing else regressed. A round 3 needs only to see the whole browser suite pass after that fix.

## Round 3 (at `7425bdd`, verdict pass-with-notes)

I reviewed `git diff f7a889e..7425bdd`. The contract's last line now allows three review rounds; the executive changed it and wrote the reason there. Outside `work/`, the diff touches four files:
- `workers/api/src/page-comments-lib.js`: one line in `acceptPicked`, plus a comment;
- `workers/api/test/comment-frame-messages.test.ts`: one case added;
- `workers/view/browser-test/comment-library.test.mjs`: two references changed;
- `workers/view/test/page-comments-lib-minified.test.mjs`: header wording and one assertion.

No other product code changed. Since the merge base, no file under `packages/`, `workers/view/src`, `app-react.ts`, `mcp.ts` or `page-preview.html` has changed (`git diff --stat 2a85e72 HEAD`).

### B2: fixed

- `comment-library.test.mjs` now reads `lib.frameScriptText()` in both places. The checks are the same as on the merge base: no `__name` helper, and the composed page includes the frame script.
- Outside `docs/research/` (history) and `work/`, `grep -rn FRAME_SCRIPT` finds no code reference.
- The whole browser suite passes (see the commands below).

### S5: done, and honest behaviour is unchanged

`acceptPicked` still validates each item's `text` (a string of at most 300 characters) before anything else. It then uses the fixed `"The whole page"` for any item whose anchor is `null`. That is the same string the honest frame sends (`page-comments-lib.js:707` and `:744`) and the one the shell shows for a saved whole-page comment (`comment-view.ts:196`, `:213` and `:389`; `page-comments.tsx:167`). My probe is `$TMPDIR/spectral-plane/T-0174/s5.mjs`, run against the source:

| Input | Result |
| --- | --- |
| `anchor: null`, text of 300 characters | `[{text:"The whole page",anchor:null}]` |
| `anchor: null`, text of 301 characters | `null` |
| `anchor: null`, text that is a number or an object | `null` |
| mixed: a matching anchored item, then `anchor: null` with "Approve deleting" | the anchored item unchanged, then `"The whole page"` |
| mixed: an anchored item whose snapshot does not match, then `anchor: null` | `null` |
| honest `"The whole page"`/`null`, and honest anchored `Intro`/`Intro` | unchanged |
| `anchor` missing (undefined) | `null` |

So the card now equals what is recorded for every item.

**The change to the minified test is a direct consequence.** The assertion in `page-comments-lib-minified.test.mjs` sent `{text:"x", anchor:null}` and expected `x`. It now expects `"The whole page"`, which is exactly the new rule. The test still proves its point: `acceptPicked` runs and returns the right value in the minified bundle. The test is not weaker; the new value is a literal string that survives minification. The new case in `comment-frame-messages.test.ts` covers the rule directly.

### S4: done

The header now says esbuild stands in for the app's Vite/Rolldown minifier.

### Commands (round 3, at `7425bdd`, after `rm -rf workers/api/app-dist && npm run build:app`)

- `npm run build:app`: `✓ built in 371ms`.
- `npx vitest run --config vitest.browser.config.ts` (whole suite): `Test Files 34 passed (34)`, `Tests 348 passed | 3 skipped (351)`, 241.87 s, exit 0. The phone test passed in this run.
- `npx tsc --noEmit -p .`: exit 0, no output.
- `npm run lint:react`: exit 0.
- `npx vitest run --project workers`: `Test Files 58 passed (58)`, `Tests 1508 passed (1508)`.
- `npx vitest run --project view`: `Test Files 16 passed (16)`, `Tests 445 passed (445)`.
- `scripts/work-check lint`: `work-check: 170 task(s) ok`.

Not verified: CI's newer Chromium (whether the `<style>` console message is gone there is CI's check); no deploy and no Browser Run.

### Verdict

**pass-with-notes.** No blocking findings remain. These notes stand:
- **Placing against the live document.** A page that rewrites its own text at load is placed against the rewritten DOM, not the stored html. This is acceptable at this stage (round 1, S3).
- **The snapshot is the page's own claim.** The page's script supplies an anchored comment's `snapshot`, `quote`, `path` and `id`, and the core checks only their shape. The card shows exactly that snapshot before the person presses Save, and a whole-page item always shows the fixed label. Checking the snapshot against the stored version in the core is a possible later step, not needed now.
- **Bundler renames are not seen by the workers project.** A rename in the Worker bundle would show only in the browser tests, not in the workers project or the smoke (round 1, point 7; round 2, S2).
