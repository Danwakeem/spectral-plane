---
id: T-0263
title: "In-app assistant B4: the turn — a chat that makes a private page from a template"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017, AP-025]
risk: boundary
---

# T-0263: in-app assistant B4 — the turn

## Objective

Build the server side of the in-app assistant's first version: a signed-in person sends words to a chat, the assistant makes **a private page from one of the templates** and answers with it; a later message in the same chat changes that page. No screen yet (B5 builds it on this). This is build B4 of `docs/research/R-0028-embedded-agent.md` §6; read §3 ("Shape", "What it needs from us", "FDN-027"), §5 (all of it) and §6, and `docs/research/R-0029-model-trial.md` §5 and §6. B2 (the empty Durable Object `AgentChat`, #309) and B3 (the counted model call `makeTemplateData`, its caps and guards, #316) are live: read `workers/api/src/agent-chat.ts`, `workers/api/src/model.ts`, `packages/core/src/model-guards.ts`, the model-call capabilities beside `SCREENSHOT_CAP`, and T-0257's `result.md` (what the first real call must check) before designing anything.

Decisions this implements (do not reopen): FDN-109 (Workers AI free tier, the gemma model in `ASSISTANT_MODEL`), FDN-111 (a Durable Object per chat), FDN-112 (Cloudflare Agents SDK and AI SDK; TanStack AI is the fallback), FDN-113 (the assistant's pages are always private), FDN-114 (templates only), FDN-119 (caps per UTC day), FDN-120 (link and date guards).

## Scope

1. **Chats.** A D1 table (migration `0033`, add-only) listing chats per account: id, account, title, status, the page it made (if any), times. A chat's row is made on the server first; an unknown chat id is refused; at most 50 chats per account. Capabilities in `packages/core/src/capabilities.ts` (AP-009), **session only** (no publish key, `/v1` route or MCP tool): list my chats, start a chat, read a chat's messages, send a message (the turn), delete a chat (its row, and the object's stored messages).
2. **The object.** `AgentChat` keeps one chat's messages and sends them to every connected client of that chat (a second device sees the same chat). Use the Agents SDK (`agents`, `@cloudflare/ai-chat`) if it fits; the turn here is not a streamed model conversation (see 4), so if `AIChatAgent` fights that, use the SDK's plain `Agent` with its state/SQLite and sockets, and say why in `result.md`. Pin exact versions; check licences (MIT expected) and that the bundle still passes `scripts/deploy-guard` and the log guard's browser test. No new Durable Object class and no rename (a deploy that adds or renames a class cannot be rolled back across).
3. **The route.** `/_api/agent/…` in `workers/api/src/app-react.ts`, one case each over a capability: the session, the form token and `Origin` checks on every mutating request like their neighbours; the socket upgrade is a `GET` and gets **its own exact `Origin` check** and the session check. The Worker picks the object from the **session's account** and the chat's row, never from a name the client sends. The SDK's own open `/agents/…` routing must not be reachable. Before every turn the account is checked again (not suspended, not held); sign-out, suspension or deletion of the account closes its open sockets.
4. **The turn.** For a chat with no page: the model picks one template and fills it in one call (the "choose" prompt form of R-0029 §5; extend `makeTemplateData` rather than writing a second caller), through the existing reservation, caps, link guard and date guard, with at most one repair call. Our code renders the template and publishes it with `publishArtifact` as an **`AgentPrincipal`** for the person (R-0028 §5: their account, the name "Spectral Plane assistant", no house flag, a `via` that is not the session; a new `KeyPath` value), **always `visibility: "restricted"`**, in the person's Personal space. For a chat that already made a page: the model gets that page's stored data and the new words, returns new data, and the page is revised — **only if** the page is still restricted, shared with nobody and still in Personal; otherwise the assistant says it cannot change a page that others can see yet and changes nothing (the Allow step is B6). The data is kept with the chat. Replies are plain words written by our code (what was made, with the page's app address; what was dropped by a guard; or why it could not), never free model text. The person's local date reaches the guards as `localDate`.
5. **Who may use it, for now.** Until Cloudflare answers what the `-external` model name means for retention (R-0030), **no outside person's words go to the model**: the assistant answers only for an account the code already treats as the operator's own (find the existing notion — the house or operator account — and use it; do not invent a setting or a flag). Everyone else gets "The assistant is not available yet." and nothing is sent or stored. If no such notion exists, stop and report.
6. **Never:** the session token or form token inside the object or a tool; `copyTemplate`, `setMyPageVisibility`, take-down, sharing, keys, comments, page state, any fetch of an address, any client-side tool; a public page; the person's words, the model's answer or a page's content in a log (add a log class with counts and outcomes only; `log-guard.ts`); an AI Gateway; a second model call path that skips the reservation.
7. **Measure, without words:** each model call records what T-0257's `result.md` says the first real call must check, as far as code can see it: whether `usage.neurons` was present, where the text was found, the reported token counts and neurons, wall time — in `model_calls` columns that exist, or a log line of numbers only. `result.md` gives the founder's first-use checklist (what to look at in Workers Logs, including the invocation's CPU time against the Free plan's 10 ms).
8. A step in `scripts/smoke` only if it can run without a model call (for example: the agent route refuses a signed-out request). `workers/api/README.md`; `infra/MANUAL.md` "Workers AI" (who may use it now, how that changes).

Out of scope: any screen (B5); reading or revising other pages, the Allow step (B6); streaming model text; own keys.

## Acceptance criteria

1. In workerd with the model stand-in: start a chat, send words → one reservation, one model call, a restricted page in Personal owned by the person and attributed to the assistant, a reply naming it; a second client connected to the same chat receives the same messages; reading the chat later returns them.
2. A later message revises that page and keeps its data; after the page is made public, shared or moved to a space (by the person, through the existing capabilities), a later message changes nothing and says why.
3. **Whose chat:** account B cannot list, read, connect to, send to or delete A's chat by any id, name or path it can send; the SDK's default routes answer 404; a signed-out request, a publish key, a wrong `Origin` (including on the socket upgrade), a missing form token → refused. A suspended or held account's turn is refused and its sockets close.
4. **Never public:** with the person's "new pages" setting on public, the assistant's page is still restricted; no code path in the turn can pass another visibility (a test that fails if `restricted` is not passed).
5. **Not available yet:** an ordinary account gets the "not available" answer on every agent route, with no row, no object message and no model call; the operator's account works.
6. **Caps and guards hold through the turn:** the 11th page of a day, the neuron caps and the overall stop refuse before any call; a link the person did not write is dropped and said so; a past date is refused with words; a repair call is counted.
7. Deleting a chat removes its row and the object's messages; the page it made stays (it is the person's).
8. `npm run check`, `npm run lint:react`, the workers, view and smoke projects, `scripts/deploy-guard` and its test, the log guard's browser test, and a `wrangler deploy --dry-run` of `workers/api` pass. No existing assertion changed except the rollback test's migration list.
9. `result.md`: what is not verified until the first real use, and the founder's checklist for it.

## Threat model

- **What the public viewer serves / publish boundary.** The assistant acts only with the person's reach, through capabilities, and can only make or revise its own restricted page. A model's output never becomes markup: templates are schema plus renderer, every string escaped.
- **Prompt injection.** The person's words (and later, stored page data) are data; assume the model sometimes obeys text inside them. What holds is in code: no tool but "make or revise this chat's page", never public, no fetch, guards on links and dates.
- **Whose chat.** The object is addressed from the session's account and the chat's row. A guessed chat id from another account must never open.
- **Charges (AP-025).** Workers AI inside the free allowance, every call reserved first; Durable Objects on Workers Free (requests and duration refuse past the limit). No test, local run or smoke calls a model.
- **Sessions.** The object never holds a session or form token. The socket is authorized at the upgrade and closed when the session's account can no longer act.
- **Logs.** No words, answers or page content.

## Budget / stopping condition

Stop and report, with what you found, if: the Agents SDK cannot be used without its open routes or without an effect or timer in our own code; the Worker bundle needs a config change beyond dependencies (a flag, a binding, a new class); no operator-account notion exists (scope 5); or the turn needs a real model call to finish. This is a large task: commit a whole step at a time (chats and capabilities; the object and sockets; the route; the turn; docs) and, if you run short, stop at a clean commit and report exactly what is and is not done.

Review rounds: 2
