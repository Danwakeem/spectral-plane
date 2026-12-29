# T-0279 result

## What changed

- **Core:** `previewState` answers `{seq, visitorsCanChange: false, slots}` for the page shown in a chat. It shares one rule with `previewArtifact` (`previewablePage`), and one slot shape with the viewer's `/s/` (`guestState`).
- **MCP:** `preview_page` takes an optional `stateOnly: true` and then answers the data alone, with no html. No new tool.
- **Chat view** (`page-preview.html`): the page's frame carries `state-shim.ts`, the app frame's own script. The view answers its asks: `GET`/`HEAD` with the data, `POST` with `403 refused` and no call, a failed call with `503 unavailable`, and more than 120 asks in 60 seconds with `429 rate_limited` and no call. It believes only its page frame, ignores a malformed ask or a body over 4,096 bytes, and drops an answer for a page since redrawn.
- **Limit:** the app's own `app/src/lib/state-limit.ts`; `mcp.ts` puts the function's source into the interface, as it does the comment library.
- **Docs:** `workers/api/README.md`, new section "A page's data in the chat view (T-0279)" and the sentences that said otherwise.
- **Both adapters:** `stateOnly` is MCP only. `GET /v1/artifacts/{id}/preview` is unchanged (tested); a key's holder reads data with `read_state` or the state route.
- The view's policy, the frame's sandbox, the resource `_meta`, the host messages and the model-only tools are unchanged. No timer.

## Acceptance criteria

1. Value inline, and the new value on asking again: browser tests `(proxy)` (with the frame's `<base>` refused, as in the Claude app) and `(direct)`.
2. `POST` `403` and 121st ask `429`, no tool call: browser test "answers a POST 403 and the 121st ask…".
3. Other windows (the view itself, a frame inside the page) and malformed or oversized asks ignored: browser test "ignores an ask…".
4. Data-only answer, shape, refusals equal to the full answer, no html: three tests in `workers/api/test/chat-preview.test.ts`.
5. One existing expectation changed, in `chat-preview.test.mjs`, "a hostile page": its `POST` to `/s/` was "blocked" by the network policy; the view now answers it `403`. The test now expects that and that no `/s/` request left the browser. `scripts/smoke` compares nothing that changed, so it was not edited.
6. Browser time: the four new tests take about 2.4 s. `chat-preview.test.mjs` took 42.9 s and 42.6 s before (51 tests), 43.0 s and 40.9 s after (55 tests).

## Commands (scratch clone of the last code commit, all exit 0)

| Command | Result |
| --- | --- |
| `npm run build:app`, `npm run check`, `npm run lint:react`, `scripts/deploy-guard` | exit 0 |
| `npx vitest run --project workers` | 2064 passed |
| `npx vitest run --project view` | 521 passed |
| `npx vitest run --project smoke` | 55 passed |
| `npx vitest run --config vitest.browser.config.ts` with `app-comment-write-react`, `chat-preview`, `comment-library`, `comments`, `profiles`, `save-comment`, `sizing`, `page-state-react` | 131 passed, 3 skipped |

## Not done, and risks

- Not tried in a real chat app, nor with the founder's page. A host that refuses `stateOnly` or the call gives the page `503`.
- Only `fetch` is bridged, as in the app: a page using `XMLHttpRequest`, or building an address from `location.href` (`about:srcdoc` here), still gets nothing.
- A `POST` with a body over 4,096 bytes is ignored, as the contract says, so that page's `fetch` never settles (the app answers `413`).
- Each read is a tool call through the chat app; a polling page may make up to 120 a minute, and some chat apps may show these calls.
- No smoke step was added for the data-only answer (not in the contract's scope).

## Round 2

Answers review round 1. Where this differs from the sections above (the oversized `POST`, `location.href`), this is current.

### What changed

- **B1.** The chat view's frame is `about:srcdoc`, so `new URL("/s/…", location.href)` threw before `fetch`. A few lines for that frame alone (`srcdocStateUrl` in `state-shim.ts`, put before the shared script) wrap `URL`: when the browser refuses an address that is a `/s/` path, on a base that starts `about:` or is `null`, it is resolved against the viewer's base. Nothing else about `URL` changes. It works for pages already published. The app's frame, the viewer, the sandbox, the policy and `_meta` are unchanged.
- **Templates.** `list`, `rsvp` and `board` build their address the same way and read their data in the chat view now; their code is unchanged.
- **S1.** A `POST` over 4,096 bytes is answered `413 too_large`, with no call. The contract says an oversized message is ignored; the coordinator asked for this answer instead.
- **S2.** A test holds an answer, reloads the view and releases it.
- **README.** The section now says which addresses work.

### Evidence

- Browser: `STATE_PAGE_EXAMPLE`, imported and unmodified, fills in (proxy with the `<base>` refused, and direct); each of the three templates shows its data (proxy with the `<base>` refused); the redrawn-page test.
- Mutations: without `srcdocStateUrl` the five example and template tests fail; without `page === framed` the redraw test fails.
- Scratch clone at `860d4834c02f8de614da44956961b388a5759367`, all exit 0: `build:app`, `check`, `lint:react`, `deploy-guard`; workers 2064, view 521, smoke 55; browser `app-comment-write-react`, `chat-preview`, `comment-library`, `comments`, `profiles`, `save-comment`, `sizing`, `page-state-react`, `state`, `visitors-react`: 147 passed, 3 skipped.
- Browser time: `chat-preview.test.mjs` 46.6 s and 45.0 s with 61 tests, against 42.9 s and 42.6 s with 51 before the task.

### Risks

- An `rsvp` page in a chat shows its "Answers are not being collected here…" words even when the public page does collect them, because the view says `visitorsCanChange: false`. The words are in pages already published.
- Still not answered: `XMLHttpRequest`, and an address built some other way from `location` (for example `location.protocol + "//" + location.host`).
- Still not tried in a real chat app.
