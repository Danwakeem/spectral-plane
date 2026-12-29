# T-0280 result

A page shown in a chat now saves changes to its own data, for a person who can edit it.

## What changed

- **Core** (`capabilities.ts`): `previewWriteState` takes `{artifactId, write: {key, baseSeq, valueJson}}`. The page must pass `previewablePage` (the chat view's rule), the caller needs an edit role or better, and then it is `setState`, unchanged. `previewState` now answers `visitorsCanChange` from the same edit-role test.
- **MCP** (`mcp.ts`, `preview.ts`): `preview_page` takes an optional `write` and answers `{key, seq}`, or `{error: {code, message}}`; never the html. Its description says the interface may save the page's own data for a person who can edit it. No new tool. HTTP `/v1` gains nothing.
- **Chat view** (`page-preview.html`): a `POST` becomes that argument for the page shown. Only `key`, `value` and `baseSeq` are taken from the body; the address is ignored. Statuses: saved 200, `invalid_request` 400, `refused` 403, `not_found` 404, `conflict` 409, `too_large` 413, anything else (a host error included) 503. No retry. A body over 4,096 bytes (413) or one that is not such JSON (400) is answered with no call. The limit of 120 a minute counts reads and writes.
- **A window for each page:** when the view draws another page, it takes its frame out and puts it back. See below.
- **Docs:** `workers/api/README.md`, the section "A page's data in the chat view", the stated limit included.
- The sandbox, the policy, the resource `_meta`, the host messages and the model-only tools are unchanged. The view calls no other tool. No timer.

## Choices

- **Who the change is recorded as:** the caller's `principal.label`, as `set_state` records it: `user:<account>` for a person's key or connected app. A house key records its own label.
- **A view-only caller** gets `refused` (403), as criterion 2 asks, not the `not_found` that `set_state` gives them. They can already see the page, so this tells them nothing new. A stranger, a taken-down or an unknown page get `not_found`, as the read does. This also covers the founder's reach to a page they cannot edit.
- **`visitorsCanChange`** is true exactly when the caller has an edit role or better on a page the view shows.

## Found on the way

The view believes its frame's window. A page goes on running until the next page's `srcdoc` has loaded, in the same window. In a trial in Chromium, a page posting in a loop had 341 messages taken as the next page's over 5 redraws. With reads this was harmless; with writes, one page's script could write into the next page shown in the same view. Drawing another page in a new window stops it (0 taken in the trial). A redraw of the same page keeps its window.

## Acceptance criteria

1. Browser: the example page's button saves and shows the new value, read back with a key (proxy with the `<base>` refused, and direct); "saves a tick of the list template" (the tick stays after Reload).
2. Workers: "writes for an edit role and not for a view role". Browser: the view-only test (403, nothing written, `visitorsCanChange` false), and "answers a write as /s/ does" (200, 409, 413, 400).
3. Browser: forged ids in the address and body change only the page shown; the next page gets its own window; asks from other windows are ignored; the limit test. Workers: the 101st slot is `too_large`.
4. `workers/api/test/chat-write.test.ts` (six tests): each refusal and status, no html in an answer, an OAuth connection, nothing over `/v1`.
5. Expectations changed, all because this task changes the behaviour:
   - `chat-preview.test.ts`, the data-only answer: `visitorsCanChange` is `true` for the page's owner (and the test's name).
   - `chat-preview.test.mjs`: the two "first, then second value" tests say `true`; the example page no longer says "View only" for its owner and now saves.
   - Same file, "a hostile page", the redraw test and the other-windows test: their `POST` of `{}` is now `400` (not a change), not `403`. Still no call.
   - Same file, "POST 403 and the 121st 429, no tool call": replaced by the view-only test (403, now with a call, as the server decides) and a limit test with 120 calls that mixes a read and writes.
6. Browser time: `chat-preview.test.mjs` 50.7 s with 61 tests before (at the contract commit), 56.1 s and 60.9 s with 66 after, on the same machine. The new tests take about 4.5 s by their own times.

## Commands (scratch clone at `4397232ef91098102bbbf16d578a325bd036ad2c`, all exit 0)

| Command | Result |
| --- | --- |
| `npm ci`, `npm run build:app`, `npm run check`, `npm run lint:react`, `scripts/deploy-guard`, `scripts/work-check lint` | exit 0 |
| `npx vitest run --project workers` | 2070 passed |
| `npx vitest run --project view` | 521 passed |
| `npx vitest run --project smoke` | 55 passed |
| `npx vitest run --config vitest.browser.config.ts` with `app-comment-write-react`, `chat-preview`, `comment-library`, `comments`, `profiles`, `save-comment`, `sizing`, `page-state-react`, `state.test`, `visitors-react` | 152 passed, 3 skipped |

With the new-window lines removed, "writes only the page it shows…" fails.

## Not done, and risks

- Not tried in a real chat app. A host that refuses the call, or holds an old copy of the tool's schema and drops `write`, gives the page `503`.
- The stated limit rests on the view. A chat app that let the page's frame call `preview_page` itself, without filtering messages by source, would let a page write to another page the person can edit. The comment tools already have this exposure. The README says so.
- The forged-ids browser test checks the window's identity, not the loop attack itself: the time in which it works is a few milliseconds and the 120-ask limit makes a repeatable test of it unreliable.
- No step was added to `scripts/smoke`: it compares only `preview_page`'s `_meta.ui` and the full answer, which did not change, and the contract did not ask for one. So production is not checked for this write after a deploy.
- The words agents read about state (`publish_artifact`, `set_state`) say a person can change a page's data in the app; they do not mention the chat. Left as they are.
- Each tick of a `list` page is two or three tool calls (read, write, read), which some chat apps may show.
