# T-0263 result: the assistant's turn

## Design

- **SDK class:** the plain `Agent` of `agents` 0.38.1, not `AIChatAgent`. `AIChatAgent` takes messages, history and tool results from the client over the socket and starts turns there, around the form-token route. The model call is the one T-0257 built (the contract asks for no second caller), so **the AI SDK is not installed**. FDN-112 names both; only the Agents SDK is used, which the executive should judge.
- **Address:** one object per chat, named `<account>:<chat>` by `workers/api/src/agent.ts`, only after a capability has checked the session's account and the chat's row. `/agents/…` is not routed.
- **Socket:** server to client only: `{type:"messages"}` on connect, then `{type:"message"}`. Client frames do nothing (the SDK's state and RPC frames included). Each socket is tagged with the session token's SHA-256, never a token; before every send the object asks `maySeeChats`. Sign-out, suspension and removing a sign-in way also close sockets at once.
- **Turn:** runs inside the object, so it outlives a closed tab; one at a time (`409`). No page: one "choose" call, then `publishArtifact`, `restricted`, Personal. With a page: one call with the stored data and the words, then `reviseArtifact`. Replies are our code's words.
- **Principal:** `{label:"assistant", account, name:"Spectral Plane assistant", via:"assistant"}` (new `KeyPath` value): no house flag, no session.
- **Who:** the house account (`session.house`, `HOUSE_GITHUB_ID`), not held. An existing notion; no new setting.

Beyond the contract: a change is also refused if the page is archived or was last written by someone else; the privacy condition is repeated in the write itself (`onlyPrivate`); a pending invite counts as shared; a held session cannot read chats either. An edit counts neurons, not a page.

## Dependencies

`agents` **0.38.1** (MIT), exact, in `workers/api/package.json`. The lockfile diff only adds packages and moves some from dev to production; no version changed. New with it: MIT unless said: `@babel/helper-create-class-features-plugin` and `helper-replace-supers`, `plugin-proposal-decorators`, `plugin-syntax-decorators`, `runtime`, `runtime-corejs3`, `@cfworker/json-schema`, `@rolldown/plugin-babel`, `capnweb`, `core-js-pure`, `cron-schedule`, `event-target-polyfill`, `mimetext`, `nanoid`, `partysocket`; `devtools-protocol` and `js-base64` (BSD-3), `postal-mime` (MIT-0), `yaml` (ISC).

The dry-run upload is 4,860 KiB, 967 KiB gzipped. Its size before this task was not measured. The bundle imports `path` and `node:*` built-ins: Node compatibility is on by default from compatibility date 2026-08-04 (developers.cloudflare.com, read 2026-12-24), ours is 2026-11-01, so no config change. The only harness change: `workers/view/test/workers.mjs` lets esbuild leave `path` external.

## Acceptance criteria

Evidence is `workers/api/test/agent-turn.test.ts` (workerd, real routes, object and D1, model stand-in) unless named.

1. First message: one reservation, one call, a restricted page in Personal by `assistant`, the reply names it, two sockets receive the same messages, a read returns them.
2. A later message revises it. After public, invited, shared, moved to a space, archived, changed by another, or made public during the call: nothing changes and the reply says why.
3. Another account (even as operator) gets `404` on read, connect, send, delete; `/agents/…` `404` on both hosts; signed out, key, wrong `Origin`, missing form token refused; sign-out, suspension, hold and expiry close sockets.
4. Restricted with "new pages" public. `runChatTurn` takes no visibility input; the value is a literal.
5. An ordinary account gets "not available" on all six routes with an object namespace that throws if touched; no row, no call.
6. 11th page, account neurons, overall stop: refused before any call. Dropped link said and absent; past date refused; repair counted.
7. Delete removes the row and the object's messages; the page stays.
8. Checks below.

**Existing assertions changed**, more than the contract expected:

- `rollback.test.ts`: migration list gains `0033`.
- `agent-chat.test.ts` (T-0251: "nothing names the object") now allows `src/agent.ts`.
- `model.test.ts` (T-0257: "nothing calls the model") now allows `src/agent-chat.ts`.

## Checks

In a scratch clone with `npm ci` (the worktree falls back to an older shared wrangler), Node 22 (CI uses 26). All exit 0.

| Check | Result |
| --- | --- |
| `npm run build:app`, `npm run check`, `npm run lint:react` | pass |
| `vitest --project workers` | 2036 passed, 80 files |
| `vitest --project view` | 517 passed |
| `vitest --project smoke` | 55 passed |
| `scripts/deploy-guard`; `deploy-guard.test.sh` | ok; 711 passed |
| browser: `log-guard` | 1 passed |
| browser: `log-guard`, `sign-in` (and `google-sign-in`), `stay-signed-in`, `account`, `app-react`, `no-key-from-pages` (before the last held-session fix) | 42 passed |
| `wrangler deploy --dry-run` (4.176.0) | pass |
| `scripts/work-check lint` | pass |

No model, Cloudflare API or other outside service was called (package installs and a docs search only). Production was not touched.

## Not verified until first real use

- `usage.neurons` is present through the binding (`settled`, not `unreported`); the text is where we read it; thinking is off; `prompt_tokens` is under the byte bound; dashboard neurons match, with no AI Gateway.
- That the model picks and fills templates well through this prompt. A choose call reserves about 130 neurons at worst, so with no reported figure an account gets about 3 pages a day.
- CPU time in the Worker and the object against the Free plan's limits.
- A browser's `wss:` socket to `app.speck.page` under the app's `connect-src 'self'` (B5 will show it).
- The `-external` model name (R-0030): the reason only the operator may use it.

## Founder's first use

There is no screen. On `app.speck.page`, signed in with the operator's account, in the browser console:

```js
const { csrf } = await (await fetch("/_api/session")).json();
const post = async (path, body) => (await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ csrf, ...body }) })).json();
const { chat } = await post("/_api/agent/chats", {});
await post(`/_api/agent/chats/${chat.id}/messages`, { words: "A packing list for a weekend camping trip" });
// then change it:
await post(`/_api/agent/chats/${chat.id}/messages`, { words: "Add a torch" });
```

1. The reply links a page that only you can open, and the second message changes it.
2. Workers Logs, `model_call`: `neurons` is a number, `textAt` is `choices`, `thought` is `false`, `finish` is `stop`, `promptTokens` is below `bound`; note `ms`.
3. D1 `model_calls`: `outcome` is `settled`.
4. Workers AI dashboard: the neurons match; no AI Gateway use.
5. Invocation logs are off, so read CPU time from the Worker's and the Durable Object's metrics in the dashboard (10 ms per request on Free for the Worker), and look for "exceeded CPU" errors.

## Limits and open points

- A model call has no time limit of ours (no timers); a hung turn blocks that chat until the object is evicted.
- A very large page's data is refused for editing; long output can be cut at 2,500 tokens.
- A restricted page has no state: RSVP answers and list ticks work only once it is made public, after which the chat no longer changes it.
- A page made here gets its screenshot only from the nightly catch-up.
- A chat keeps its last 200 messages.
- The deploy adds no Durable Object class, so it rolls back normally.
