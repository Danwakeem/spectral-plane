---
id: T-0279
title: "A page shown in a chat can read its saved data"
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: standard
---

# T-0279: a page shown in a chat reads its saved data

## Objective

The founder opened a page with `show_page` in a chat app (2026-12-29). The page fills itself in from its saved data (page state) with a `fetch` of `/s/…`, as it does on `speck.page` and in the app's page view (T-0157). In the chat view it stayed on its own "Loading…" placeholder for ever: the frame there has no network and, unlike the app's frame, no bridge for `/s/`. Give the chat view the read half of that bridge.

APs: AP-003 (no competing patterns: reuse the app's shim and the `/s/` shape), AP-009 (the capability validates and authorizes; adapters stay thin), AP-017 (test what matters).

## Scope

- **Server.** `preview_page` (the interface's own tool) can answer the page's saved data in the shape the viewer's `/s/` read gives (`seq`, `visitorsCanChange`, `slots`), for the caller `preview_page` already serves, by the rule that lets them see the page. Do it without a new tool (a chat app may refuse an app-only tool it has not seen, T-0116): an optional argument on `preview_page` that asks for the data alone, answered without the html. `visitorsCanChange` is always `false` here (nothing is written from a chat in this task). A taken-down or unknown page is the existing one refusal.
- **The view** (`workers/api/src/page-preview.html`). The page's frame carries the same small script the app's frame carries (`state-shim.ts`, reused, not copied by hand): the page's own `fetch` of a path `/s/<anything>` is answered through a `postMessage` to the view. The view believes only its own frame's window for these messages, checks shape and size, ignores any id in the address (it asks for the page it shows), and calls `preview_page` for the data. `GET`/`HEAD` get the data; a `POST` is answered at once, with no call, `403` and the `/s/` refusal shape ("view only"). A failed call is answered `503` in the `/s/` error shape. No timer anywhere; a wait is the promise of the answer.
- **A limit**, as the app has (T-0206): at most 120 asks in any 60 seconds per open view, counted in the view, over it answered `429` with no call. Reuse the app's limit code if it can be shared without a build step; otherwise the same rule.
- Messages from the page's frame other than these stay dropped. The view's content security policy, the frame's sandbox (`allow-scripts` only), the resource `_meta` and the host messages do not change. The model-only tools stay model-only.
- Docs: `workers/api/README.md` (the chat view section and the "only the app's, not the chat preview" sentence).

Out of scope: writing data from a chat; live push; any change to the viewer or the app.

## Acceptance criteria

1. In the browser test host, a page whose script fetches `/s/x` and writes a slot's value into the document shows that value inside the chat view, inline, and shows the new value after the slot is changed with a key and the page asks again.
2. A `POST` from the page gets `403` and no tool call is made; the 121st ask inside 60 seconds gets `429` and no tool call.
3. A message of that kind from any window but the view's own page frame is ignored; a malformed or oversized one is ignored.
4. `preview_page`'s data-only answer: right shape; refused exactly as the full answer is for a page the caller may not see, a taken-down page and an unknown id; never carries the html. Tested in the workers project.
5. Existing tests pass unchanged apart from expectations this task must change (say which and why). `npm run check`, `npm run lint:react`, `scripts/deploy-guard`, the workers, view and smoke projects, and the chat-view browser files pass. If `scripts/smoke` compares `preview_page`'s answer or schema exactly, update it and its test.
6. Browser time added: under 15 s.

## Budget / stopping condition

Stop and report, without building, if the app's shim cannot run in the chat frame as it is (for example the frame's policy forbids it), or if the read cannot be done without a new tool or a change to the view's policy, sandbox or `_meta`.

Review rounds: 1
