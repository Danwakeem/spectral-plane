---
task: T-0280
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: 0e853aef932b6c0d1ac38d05224f5ad2209789af
verdict: fail
---

# Verification of T-0280

One blocking finding: a page can still save into another page when the view passes through an error between the two. The rest holds: saving works end to end, the core authorizes correctly, and every other attack tried failed.

## Blocking

**B1. After an error, the next page is drawn in the old page's window, and the old page can write into it.**

`load()` in `workers/api/src/page-preview.html` makes a new window only if `framed !== null && framed.artifactId !== artifactId`. `showError()` sets `framed = null` and only removes the frame's `srcdoc`. So for page A, then an error, then page B, `another` is false and the window is kept. Where the page's frame runs in its own process, A can hold off its own unload with a busy `beforeunload` handler and go on posting. The view takes those messages as B's.

Reproduced at the reviewed head, code unmodified, the real limit of 120, by a page that waits until its frame is hidden and then posts writes. Proxy shape, Chromium started with `--site-per-process` (desktop Chrome isolates sites by default; Playwright's default run did not isolate this frame):

| Sequence | Calls with `write` for B | B's data after |
| --- | --- | --- |
| A shown; the tool result for B arrives; B's load fails in the host; the person presses Reload | 109 | `{"evil":"fromA"}` |
| The same, Reload 5 s after the failure (A holds for 15 s) | 120 | `{"evil":"fromA"}` |
| A shown; an error tool result; the tool result for B | 109 | `{"evil":"fromA"}` |

It did not reproduce in the direct shape, nor without `--site-per-process`, where A dies a few milliseconds after the error.

It needs a chat app that shows two pages in one view, and an error between them. It blocks because criterion 3 ("a hostile page cannot write another page's data") fails, it is the flaw the worker's own fix is meant to close, and the README says "another page is drawn in a frame window of its own".

A fix tried in the scratch clone, which stopped every sequence in both shapes: keep the id of the last page drawn in a variable that `showError` does not clear, and compare with that. Replacing the frame in `showError` should also do. A test needs no attack: show A, an error result, then B, and check that `contentWindow` is another one.

## What was run

Scratch clone at the exact head (hash confirmed), after `npm ci` and `npm run build:app` (exit 0):

| Command | Exit | Result |
| --- | --- | --- |
| `npm run check`, `npm run lint:react`, `scripts/deploy-guard` | 0 | |
| `npx vitest run --project workers` | 0 | 2070 passed |
| `npx vitest run --project view` | 0 | 521 passed |
| `npx vitest run --project smoke` | 0 | 55 passed |
| `npx vitest run --config vitest.browser.config.ts chat-preview.test.mjs save-comment.test.mjs comments.test.mjs page-state-react.test.mjs` | 0 | 121 passed, 3 skipped |

My own tests, in a second scratch clone:

1. **Documented patterns.** `STATE_PAGE_EXAMPLE` unmodified and the `list` template, in the proxy shape, the proxy shape with `<base>` refused, and the direct shape: the save or tick persists, shows after Reload, and is read back with a key. All six pass.
2. **Who may write.** Eight callers (space admin, contributor, viewer, a non-member, an edit grant, a view grant, a house key, the founder key) on a space page, an owned page and a house page, then with public pages off, the owner suspended, and the page taken down.
   - In all 48 cases the write is allowed exactly when `visitorsCanChange` is `true`.
   - Owner, admin, contributor, edit grant and the house key on its own page may write. A viewer, a view grant and the founder key on a page it only reaches get `refused`. The rest get `not_found`; a suspended owner's key gets `unauthorized`.
   - A refused write added no row. The recorded name equals `set_state`'s for the same caller.
   - Each write was sent with `stateOnly: true` and an `artifactId` inside `write`: both are ignored. No write was recorded as a guest's, and the guest path is not called.
   - One difference from `set_state`, as the contract asks: a space admin can `set_state` on a taken-down page, and here gets `not_found`.
   - HTTP `/v1/artifacts/<id>/preview` has no `POST` route. The OAuth connection, statuses and slot rules are covered by the worker's tests, which I read and ran.
3. **The original problem.** With the new-window lines disabled, a page that starts to write on the view's own `speckPick: "off"` message (sent just before the redraw) made 102 write calls for the next page in both shapes and its value was saved there. With the fix: none, also with the limit lifted and the frame in its own process. A new version of the same page and a change to fullscreen sent writes for that same page only.
4. **Hostile messages.** Forged ids, extra fields, `__proto__`, an object as key, an 8 MB body, other methods, JSON-RPC shaped messages to the view, its parent and the top. Every call that came out was `preview_page` with the shown page's id and exactly `{key, baseSeq, valueJson}`, or `stateOnly`. The host logged no other request, and the other page's data stayed empty.
5. **After a frame is replaced** (both shapes): the frame's attributes and size are the same, a comment pins to the new page and its bubble draws, fullscreen fills, Reload works.
6. **Host failure after the write:** the worker's test shows one call, `503`, and the value there on the next read. The code has no retry.

By reading: the sandbox, policy, `_meta`, other tools and host messages are unchanged in the diff; no timer or `useEffect` is added; no source-scanning test is changed. The changed expectations are the ones `result.md` lists. Each follows from the contract and none is weaker.

### Mutations

| Mutation | Result |
| --- | --- |
| Edit-role check removed from `previewWriteState` | caught |
| `visitorsCanChange` always true | caught |
| Own-frame check removed | caught |
| New window never made | caught |
| Limit raised | caught |
| Page id taken from the body | caught |
| **Page id taken from `artifactId`, not from the page drawn** | **survives** |
| New window on every redraw | survives (harmless) |

## Suggestions

- **S1.** Add a test for the surviving mutation. `artifactId` is already the next page's while that page loads, so with that slip the old page's writes would go to the next one. A test can hold the next page's load and have the old page write.
- **S2.** `scripts/smoke`: I would add one step, a write to the smoke page through `preview_page` and a `read_state` that shows it. It is a new way to write that the founder uses end to end. The refusals are well covered in the workers project. It need not hold this task.
- **S3.** `result.md` says the new window stops the problem. Correct that with the fix for B1.

The README otherwise matches the code, the stated limit included.
