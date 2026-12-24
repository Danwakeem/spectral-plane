---
id: T-0264
title: "In-app assistant B5: the chat screen"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: standard
---

# T-0264: in-app assistant B5 — the chat screen

## Objective

Give the assistant its screen in the React app, on top of T-0263's routes (`workers/api/README.md`, `/_api/agent/…`; `work/tasks/T-0263-agent-turn/result.md` and `verification.md`). The founder's picture of the first version (R-0028 §6): on a phone, open the assistant, type "a plan for Saturday's move", get a private page; open the laptop, see the same chat. Founder's design notes: the assistant has **its own tab** with the chat history; later it can also open in a sidebar (not this task). Decisions: FDN-112 (shadcn/ui for the chat interface; the AI SDK only if something here needs it — replies are not streamed, so say in `result.md` whether anything did), FDN-113, FDN-114, FDN-027 (no effects, no timers).

## Scope

1. **Who sees it.** The server says whether the assistant is available to this session (one field on an answer the app already loads, decided by the same capability rule as T-0263 — no second copy of the rule in a route). The tab shows only when it is. The address opened directly by anyone else shows "The assistant is not available yet." and asks nothing of the agent routes.
2. **The tab** "Assistant" in the app's navigation, routes `/assistant` and `/assistant/:chatId`, loaded through the router. On a wide screen: the chat list beside the open chat. On a phone: the list, then the chat, with a way back. Arcade mode and dark scheme must not break it (no extra tests for them).
3. **Chat list:** newest first, title and time; "New chat"; delete with a confirm dialog that says the page it made stays. An empty list shows the start screen (5).
4. **A chat:** the messages in order; the person's and the assistant's told apart without relying on colour alone; an assistant message that made or changed a page carries a link that opens that page in the app's page view. A box to write in, sent with Enter or a button (Shift+Enter for a new line), sent with the person's local date. While a turn runs the box is disabled and a "working" indication shows (CSS animation only); a refusal (`409`, a cap, "not available") shows as words. The view stays at the newest message without a timer or an effect (a ref callback or CSS).
5. **Start screen for a new chat:** one line on what it can do today (make a page from a template, then change it by asking), a line that the page is private until they share it, a line that their words are sent to a model run by Cloudflare, and **suggestions to tap**, at least eight, covering the template kinds that exist (take the kinds from the template list in code, not a hand-kept copy that can drift; the example wording may be written by hand per template beside the template). Tapping one fills the box; it does not send.
6. **Live on a second device:** the chat's socket (`GET /_api/agent/chats/<id>/socket`) read with `useSyncExternalStore` over a small store outside React (as `page-comments.tsx` does), so a message made on another device appears without a reload. No polling, no timers: if the socket closes, connect again on the next thing that happens (the tab becoming visible, the browser coming online, a send). The chat must work without the socket (the `POST` answers with the messages).
7. **Carried from T-0263's review** (small, same files):
   - a workers test that a plain client frame on the socket changes nothing in the object;
   - a workers test that a page made public between the turn's last check and its write is left unchanged (the code is right; no test would catch a regression);
   - the delete race: a message sent between the object's clear and the row's removal must not leave words behind (clear again after the row is gone, or remove the row first);
   - titles are shown as text (React's default; no `dangerouslySetInnerHTML` anywhere in the screen).
8. Docs: `workers/api/README.md` (the screen, the session field), and the founder's first-use steps rewritten for the screen in `result.md`.

Out of scope: the sidebar; streaming; reading or revising other pages and the Allow step (B6); opening the assistant to other accounts; renaming chats; any change to caps, guards, the model call or the object's addressing.

## Acceptance criteria

1. One browser test (one width, one scheme), signed in as the operator's account with the model stand-in: open the tab, tap a suggestion, send, see the reply with its link, open the page from it; the socket connects under the app's content security policy (`connect-src 'self'`) — show it by a second page (same session) receiving the message without reload. Run with `npx vitest run --config vitest.browser.config.ts <file>`; exit code 0, twice.
2. An ordinary account: no tab; `/assistant` shows the not-available words; no request to `/_api/agent/…` is made (workers test for the field; the browser test may assert the missing tab).
3. Delete a chat from the list: gone after the confirm; its page still listed under Pages.
4. The two carried tests exist and fail against the mutations they are for (accept a client frame; drop the write's own privacy condition); the delete race is closed and tested in workerd.
5. `npm run check`, `npm run lint:react` (no effects, no timers), `npx vitest run --project workers`, `scripts/deploy-guard` and its test pass; no existing assertion is changed. The other browser test files that touch the layout or navigation still pass (run them; list which).
6. No new runtime dependency unless `result.md` says what needed it, its licence and its size; a shadcn component copied in is not a dependency.
7. Screenshots for the founder in the task folder's scratch (not committed): phone list, phone chat with a reply, wide layout, start screen — light scheme, default look. Give their paths in the report.

## Budget / stopping condition

Stop and report if: the socket cannot be read without an effect or timer in our code; the content security policy has to change for the socket; the browser harness cannot sign in as the operator's account or cannot use the model stand-in; or the screen needs a change to T-0263's routes beyond the availability field and the delete order.

Review rounds: 2
