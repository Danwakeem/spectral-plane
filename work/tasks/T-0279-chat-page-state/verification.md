---
task: T-0279
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: 7be91d250416bab97855aba44a6b8d4d121b0546
verdict: fail
---

# Verification of T-0279

The bridge is sound and safe, but a page written the way we tell agents to write it still stays on "loading" in the chat view. That is the founder's symptom, so the objective is not met.

## Blocking

**B1. The documented way to read saved data fails in the chat view before it reaches the bridge.** `STATE_PAGE_EXAMPLE` (`packages/core/src/state-example.ts`, given to agents in the MCP tool descriptions) builds its address with

```js
const address = new URL("/s/" + location.pathname.split("/").pop(), location.href);
```

In the chat view the page is an `srcdoc` frame, so `location.href` is `about:srcdoc` and this throws `Failed to construct 'URL': Invalid URL`. The shim replaces only `fetch`, so it is never called: no ask, no data, and the placeholder stays.

- Reproduced with the unmodified example, a saved `wish` slot, in the browser test host. The viewer shows `free`. The chat view stays on `loading` with that error in all three host shapes: proxy, proxy with the `<base>` refused (the Claude app's shape), and direct.
- The three templates that read state (`board`, `rsvp`, `list`) ask once on the viewer and made no data call in the chat view. `board.ts` has the same `new URL(…, location.href)`.
- The app's frame does not have this problem: it is served from a real address.
- Criterion 1 passes for the literal `fetch("/s/x")` in the new tests and fails for a page made from our own instructions. `result.md` lists this under risks ("building an address from `location.href` … still gets nothing"), without saying that it is the documented pattern.
- I have not seen the founder's page. That it uses this pattern is likely, not confirmed.

A fix has to work for pages already published, so changing the example alone is not enough. One way that worked in a trial (a script placed before the example, not product code): wrap `URL` in the frame so that an `about:` base resolves against `document.baseURI`. The example then showed `free` in all three host shapes. The fix needs a browser test with `STATE_PAGE_EXAMPLE` itself, and the README sentence "reads its saved data with the same `fetch` … it uses on the viewer" is untrue until then.

## Suggestions (none needs a round of its own)

- **S1. A `POST` over 4,096 bytes never settles.** Not blocking: the contract asks for oversized messages to be ignored, the viewer refuses such a body too, and a value is at most 2,048 bytes, so no working page sends one. The app answers `413`. Answering `403` or `413` here would be kinder: a page that awaits the save would hang.
- **S2.** Removing the "answer for a page since redrawn is dropped" check (`page === framed`) fails no test.
- **S3.** A comment on a part the page wrote from its data is saved with the stored html's words (its snapshot was `Loading…`, where the person saw `a=two`). Anchors come from the stored html by design; it will be seen more often now.
- **S4.** A chat app holding an old copy of the tool's schema might refuse `stateOnly`; the page then gets `503`. Not tried in a real chat app.

## Acceptance criteria

| # | Result |
| --- | --- |
| 1 | **Fails in real use** (B1). Passes for a literal `/s/x` address, first value and changed value. |
| 2 | Pass. `POST` 403 and the 121st ask 429, no tool call. |
| 3 | Pass. |
| 4 | Pass. One shared rule, `previewablePage`; the refusals equal the full answer's; no html. |
| 5 | Pass. One expectation changed (the hostile page's `POST` to `/s/`), rightly. `scripts/smoke` compares `preview_page`'s `_meta.ui` and the full answer's keys exactly; neither changed, and it does not compare the input schema. |
| 6 | Pass by the worker's figure (about 2.4 s); not timed separately. |

## Checked by hand

- **Hostile page** (proxy and direct): asks naming another page's id and another tool, messages shaped like the host's JSON-RPC, a 20 MB `POST`, and about 3,000 asks at once. 119 data answers, one 403, the rest 429; 120 `preview_page` calls in all including the first draw; no other tool, no message to the host, no data of the other page. Navigating the frame to an outside address with the data in it sent no request.
- **State-driven page** (fetch on load, rewrite from `slots`, poll every 300 ms): showed the first and the changed value; comments on a static and on a data-written part saved; Reload worked.
- **Boundaries:** the frame's sandbox, the policy, the resource `_meta`, the host messages and the model-only tools have no changed line in the diff. HTTP `/v1` gains nothing. No timer or `useEffect` added; no existing interface test was edited in `workers/api/test`.
- **README** matches the code, apart from the sentence named in B1.

## Runs

Scratch clone at `7be91d250416bab97855aba44a6b8d4d121b0546`, after `npm ci` and `npm run build:app`. All exit 0.

| Command | Result |
| --- | --- |
| `npm run check`, `npm run lint:react`, `scripts/deploy-guard` | exit 0 |
| `npx vitest run --project workers` | 2064 passed |
| `npx vitest run --project view` | 521 passed |
| `npx vitest run --project smoke` | 55 passed |
| browser: `chat-preview`, `save-comment`, `comments`, `page-state-react` | 110 passed, 3 skipped |

Mutations, one at a time. A test failed for: the frame-window check, the `POST` answer, the limit, the body size, the role rule, the shown rule, the `stateOnly` value check. Survived: the redrawn-page check (S2).
