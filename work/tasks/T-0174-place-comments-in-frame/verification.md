---
task: T-0174
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: ee56fac7b321de47915efd7521825d8895ef976a
verdict: fail
---

# T-0174 verification

One round. The risk is `boundary`: the frame shows a page that someone else wrote. I reviewed `git diff 2a85e72...ee56fac` on branch `t-0174-place-comments-in-frame`. `2a85e7270012dbf05c68a4c297c909ddb1177e21` is the merge base with `origin/main`. I read the contract before `result.md`, and I also read the T-0163 result and its addendum. The only tracked file I changed is this one.

My probes are in `$TMPDIR/spectral-plane/T-0174/`:
- `validators.mjs`: hostile inputs for `acceptPlaced` and `acceptPicked`, run in node against the source library.
- `find.mjs` and `evalw.mjs`: they take `pageCommentsLib` out of the built app bundle and the Worker bundle (`wrangler deploy --dry-run --outdir`, no upload) and call it.
- `probe.mjs`: signs in through the stand-in and records `pageerror` in the app.
- `base/`: a `git archive` of the merge base, used to run the phone test.

## Blocking

### B1. The built React app throws at load and shows only "Loading" for every screen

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

## Point 7: can the guard take down the production Worker at startup?

- **Not at startup.** In the Worker, `pageCommentsLib()` is called lazily, in `composed()` (`app-react.ts:300`) on the first frame request. `mcp.ts:587` only stringifies the function into the chat preview, where it runs in the chat's frame. I evaluated the library out of the `wrangler deploy --dry-run` bundle with `node evalw.mjs bundle/index.js`: `name pageCommentsLib … cut renamed: true` / `OK FRAME_SCRIPT 30729` / `frame script parses`. esbuild did rename `cut` to `cut2`, and `cut.name` handles that.
- **If a later rename makes the Worker throw.** The throw would fail every frame request and every chat preview, not startup. The workers test project would not catch it: it imports the source through vitest, not the wrangler bundle, which is why it passes 1492/1492 while the app bundle throws. `scripts/smoke` has no browser and does not open a frame. The browser tests, which run `wrangler dev`, would catch it. So result.md's "a rename fails the deploy's smoke check" is not accurate; it is the browser tests in CI.
- **The bundle that does throw today is the app's (B1).** A minifier renames everything, so this kind of guard can never pass in the app.

## Acceptance criteria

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

## Threat model and the questions asked

### 1. Messages from the frame (`comment-view.ts`, `onMessage`)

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

### 2. The new limit: a page can claim what was picked (assessment requested)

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

### 3. What the shell sends the frame

- `sendPlace` sends `{seq, show, resolved, current, threads: [{n, anchor, resolved}]}` from `state.threads`, which are this store's page threads, and only those with an anchor. It sends no note, thread id, name, csrf token or key.
- `speckGoTo` sends a number. `speckPick` sends `"on"` with `describe: true`, or `"off"`.
- The page now learns its own threads' anchors, including anchors other people wrote on it. These hold its own text, including text of older versions. This is stated in the README; I accept it.

### 4. Headers, sandbox and the viewer

- `git diff --stat 2a85e72 HEAD` lists none of the following files, so all are unchanged:
  - `packages/` (including `preview-policy.ts`);
  - `workers/view/src`;
  - `app-react.ts`, `app.ts`, `mcp.ts`, `page-preview.html`;
  - `workers/api/app/src/routes`.
- The frame admits its inline script through `script-src 'unsafe-inline' {sdk}` (`workers/view/src/header-constants.ts:17`), not a hash or nonce. The longer script (`FRAME_SCRIPT` 30729 chars in the Worker bundle) is therefore admitted by the same unchanged mechanism.
- The exact-header tests in the workers project pass, and the view project passes 443/443.
- The chat preview gets the longer script but never sends `describe: true`, so its clicks still send the old `speckPick` shape. Its page file is unchanged.

### 5. The forger browser tests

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

### 6. FDN-027 and the parse

- The `DOMParser` grep is empty.
- The added lines of the library and the app contain no `setTimeout`, `setInterval`, `useEffect`, `useLayoutEffect` or `useInsertionEffect` (grep exit 1).
- `npm run lint:react` passes.

## Commands (at `ee56fac`)

- `npm run build:app`: `✓ built in 387ms`.
- `npx tsc --noEmit -p .`: no output, exit 0.
- `npm run lint:react`: no output after the command line, exit 0.
- `npx vitest run --project workers`: `Test Files 58 passed (58)`, `Tests 1492 passed (1492)`.
- `npx vitest run --project view`: `Test Files 15 passed (15)`, `Tests 443 passed (443)`.
- `scripts/work-check lint`: `work-check: 170 task(s) ok`.
- `npx vitest run --config vitest.browser.config.ts browse-react` (real build): `Tests 4 failed (4)`. This is B1.
- Same command with the guard's `throw` disabled in the built bundle only, for `browse-react app-comments-react app-comment-write-react page-invites-react`: `Test Files 1 failed | 3 passed (4)`, `Tests 1 failed | 26 passed (27)`. The failure is the phone test.
- Merge base, `app-comment-write-react`: `Tests 1 failed | 10 passed (11)`, the same phone test.

## Suggestions (not blocking)

- **S1.** Make the card show what will be saved. In `acceptPicked` (or `recorded()`), take the shown text from `anchor.snapshot` when there is an anchor, or refuse an item whose `text !== anchor.snapshot`. Add that mismatch to the forger test. A later, larger option is a core check that `snapshot`/`quote` occur in the stored version's text. Also correct the claim in result.md.
- **S2.** Correct result.md: it says the guard is caught by the smoke, but it is caught by the browser tests only (point 7). Record that the workers project cannot see bundler renames.
- **S3.** The stated limit on placing against the live document (a page that rewrites its text at load is placed differently from the stored html) is acceptable for this stage.
