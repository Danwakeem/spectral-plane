---
id: R-0028
task: T-0237
title: An agent inside the app that makes pages
author: worker
date: 2026-12-23
revision: 2
status: research and proposed design (nothing here is a decision; the founder's words are wishes to design for)
aps: [AP-003, AP-009, AP-012, AP-017, AP-023, AP-025]
---

# R-0028 An agent inside the app

Short on purpose. Marks: **[decided]** the founder said it (FDN); **[verified Sn]** read in source Sn (table at the end, all read 2026-12-23); **[code: file]** seen in the code; **[estimate]** my arithmetic on assumed sizes; **[not verified]**; **[proposed]** this note's recommendation, not a decision.

## 0. In short

- **It can be built for $0 a month.** **[proposed]** Cloudflare's Agents SDK (a Durable Object per chat) for the agent and for sync across devices, shadcn's chat components for the screen, and **Workers AI's free daily allowance** for the model. All of it runs on our Workers Free plan and, **only while the account stays on that plan**, refuses rather than bills when an allowance runs out (§3). One risk is open: CPU time inside a Durable Object on Free.
- **OpenRouter's free models are a poor base for the free tier.** 50 requests a day for our whole account (1,000 after buying $10 of credit), most of them may keep or train on what is sent, and they come and go (§1). Use OpenRouter later as a **paid, prepaid, capped** option.
- **A weak model should not write HTML.** It fills a schema; our code renders the page (§5).
- **Not tested:** no model was called. Which cheap model is good enough is unknown until we try (build B0).

## 1. Models and cost

### OpenRouter

- **Free variants** end in `:free` and cost $0; limits and availability may differ from the paid model [verified S1].
- **Limits:** 20 requests a minute. **50 a day** with under 10 credits ever bought, **1,000 a day** with 10 or more; per account, not per end user [verified S2, S3]. With a negative balance even free models answer `402` [verified S2]. Cloudflare's DDoS protection sits in front [verified S2]. OpenRouter itself calls the free tier "usually not suitable for production use" [verified S3].
- **They come and go.** 12 distinct free chat models listed tool support on the day; 8 of those were listed in the last five months. `z-ai/glm-5.3:free`, the strongest-looking and the cleanest on data, is **set to end 2027-01-07** [verified S4]. `openrouter/free` picks a free model **at random** [verified S5].
- **Data, per free endpoint** [verified S6], of those 12: **7 may train** on prompts (Prime Intellect, Liquid, Particle and four NVIDIA); 3 keep them without training (Recursive; the two Gemma on Google AI Studio, 55 days); 2 keep nothing (ScaleDown's `toolcall`, and GLM 5.3 which is ending). Only those 2 are zero-data-retention (ZDR) endpoints [verified S7].
- **NVIDIA's free endpoints are not for us at all:** their trial terms allow testing and evaluation, not production, and no personal data [verified S8].
- **Tools and structured output:** 12 free models list `tools`; 5 of them also `structured_outputs` [verified S4]. Support is per endpoint, and a schema is not always enforced strictly [verified S9].
- **Controls:** a credit limit per key, with a daily reset [verified S10, S11]; a `models` fallback list (**a paid model in it is billed**, even after a `:free` one) [verified S1, S12]; per request `provider.data_collection: "deny"`, `zdr: true`, `max_price`, `require_parameters` [verified S13, S14]. OpenRouter stores no prompts unless the account opts in [verified S15].
- **Fees:** 5.5% on card purchases, at least $0.80 ($10 of credit costs $10.80); refunds only within 24 hours; credits may expire after a year [verified S3].
- **Terms:** we may put it inside our product, but must make our users follow OpenRouter's and each model's terms, and answer for them; users of the service must be 18; no reselling of model access [verified S16].

### Cloudflare Workers AI

- **10,000 Neurons a day free on both plans. On Workers Free, more use fails with an error**; charging ($0.011 per 1,000 Neurons) needs Workers Paid [verified S17]. Resets 00:00 UTC. The allowance is the account's, which holds other resources of the founder's [code: `infra/MANUAL.md`].
- **No training; inputs and outputs are not retained** for ordinary inference [verified S18].
- Function calling: yes on `gpt-oss-20b`, `gemma-4-26b-a4b-it`, `glm-4.7-flash`, `granite-4.0-h-micro` [verified S19]. None of these is on the list that needs a paid plan [verified S17]. 300 requests a minute [verified S20]. JSON mode can fail and does not stream [verified S21].

### AI Gateway

Free on all plans for analytics, caching and rate limiting; it keeps logs (which would hold people's content); its spend limits are deprecated for "Policies"; buying model credit through it costs 5% [verified S22, S23, S18]. **[proposed]** Not in the first version: our own counter is the limit, and a gateway is one more resource and one more place content sits.

### One page: tokens and price

Sizes [estimate, about 4 characters a token]: our look words are about 3,800 characters, ~950 tokens [code: `packages/core/src/look.ts`]; the board template's HTML is 30,889 characters, ~7,700 tokens [code: `templates/board.ts`].

- **Small job** (fill a template): 4,000 tokens in, 1,500 out, over 2 calls.
- **Large job** (free HTML, or a revision or two): 15,000 in, 7,000 out. Reasoning models add output tokens, so real use may be higher.

| Model, where | $ per million in / out | Small: per page, per 1,000 | Large: per page, per 1,000 | Free per day |
| --- | --- | --- | --- | --- |
| `deepseek-v4.1-flash-1214`, OpenRouter [verified S4] | 0.02 / 0.10 | $0.00023, $0.23 | $0.0010, $1.00 | none |
| `gpt-oss-20b`, OpenRouter [verified S4] | 0.03 / 0.13 | $0.00032, $0.32 | $0.0014, $1.36 | none |
| `glm-5.3-flash`, OpenRouter [verified S4] | 0.075 / 0.25 | $0.00068, $0.68 | $0.0029, $2.88 | none |
| `gemma-4-26b`, Workers AI [verified S17] | 0.10 / 0.30 | $0.00085, $0.85 | $0.0036, $3.60 | ~63 to 129 small, ~24 to 30 large pages |
| `glm-4.7-flash`, Workers AI [verified S17] | 0.06 / 0.40 | $0.00084, $0.84 | $0.0037, $3.70 | ~54 to 130 small, ~22 to 29 large |
| `gpt-oss-20b`, Workers AI [verified S17] | 0.20 / 0.30 | $0.0013, $1.25 | $0.0051, $5.10 | ~51 to 88 small, ~18 to 21 large |
| `glm-5.3:free`, OpenRouter (until 2027-01-07) | 0 | $0 | $0 | 2 to 3 requests a page: ~16 to 25 pages, or ~330 to 500 with $10 of credit [estimate] |

Prices are each model's listed price; OpenRouter's providers for one model charge more or less than it (one DeepSeek endpoint list runs from $0.02 to $0.90 in) [verified S4, S7], so set `max_price`. Per-page figures are [estimate]. All three Workers AI models are reasoning models [verified S19], so the daily page counts are a range: the low end adds 3,000 output tokens a page [estimate].

## 2. A price shape that costs nothing by default

**What the founder has decided:** $15 a month in all (FDN-006); packages with higher limits are wanted later, per space (FDN-092); nothing paid is built, and taking payments needs a go-ahead.

| Option | Worst-case bill to us | For | Against |
| --- | --- | --- | --- |
| **A. Workers AI free** | **$0** (refuses past the allowance on Free) | no new account or key; no training; in our stack | small allowance; quality unknown |
| B. OpenRouter free models | $0, or $10.80 once for 1,000 requests a day | $0 per page | 50 a day without credit; data may be trained on; models vanish |
| C. OpenRouter paid, prepaid, auto top-up off | what was bought: $10.80 a top-up; a daily key limit (say $0.33) holds a month near $10 | thousands of pages per $10; ZDR choosable | real money; a key to keep; a small overshoot is possible (balances can go negative [verified S2]) |
| D. A person's own key | $0 | their limits, their bill | we hold other people's keys |
| E. A paid package later | bounded per buyer by a quota: 200 large pages on `glm-5.3-flash` is $0.58 of model cost [estimate] | pays for itself | payments are not built |
| Not this: Workers Paid and Workers AI beyond the free allowance | $5 a month plus use: a cap of 100,000 Neurons a day is $0.99 a day, ~$30 a month | | over budget |

**[proposed]** A now. C as a later, separate yes. E when payments exist. D only if someone asks.

**The counter [proposed]**, the `SCREENSHOT_CAP` pattern [code: `capabilities.ts`]: a D1 row is **reserved before every model call** (not every message, so a retry or a recovery counts too), with the call's worst case (input size plus `max_tokens`), then settled with the real figure. Caps per UTC day, to be set after B0: product (say 8,000 Neurons, under the 10,000), per account (say 10 pages' worth), one turn running per account, at most 6 model calls a turn. A refusal from Cloudflare ends the day, as Browser Run's `429` does. The count sits at the model call itself; the AI SDK's own retries are turned off; once the day is used, nothing retries a `429`: the SDK's recovery retries provider `429`s, so `shouldKeepRecovering` must return false (it is asked from the second attempt on, and the counter refuses the first) [verified S26].

**What the person sees** (no silent switch of model): "Today's free assistant use is used up. It resets at 00:00 UTC. You can still make pages with your own AI tool" and the connect steps. If a model disappears or errors: "The assistant is unavailable right now. Your chat is saved." A fallback list may hold only free models in a free tier (§1).

**A person's own key (D), if ever.** OpenRouter has OAuth PKCE: the person signs in there and we receive a key with a spending limit and expiry they can change; no pasting [verified S24]. We would have to keep it to call with it: encrypted in D1 with a Worker secret, never shown back, deleted with the account. FDN-095 is about showing our own secrets once; its rule of no browser storage should apply here too [proposed]. A leak spends other people's money, and a bug in our Worker can read every key. Not worth it for one user.

## 3. Where the agent runs, and sync across devices

### What Cloudflare offers

- **Agents SDK** (`agents` 0.38.1, `@cloudflare/ai-chat` 0.13.0, both MIT, both 0.x) [verified S25]. `AIChatAgent` keeps messages in the Durable Object's SQLite, resumes a stream after a disconnect, and sends messages to **every connected client** [verified S26]. By default a closed tab does **not** cancel the server's turn (`cancelOnClientAbort: false`) [verified S26]. A turn cut by an eviction is recovered automatically [verified S26], which spends more model calls.
- **Durable Objects are on Workers Free**, SQLite-backed only: 100,000 requests a day, 13,000 GB-s a day of duration, 5 million rows read and 100,000 written a day, 5 GB in all. Past a limit, operations fail; reset 00:00 UTC [verified S27, S28]. WebSocket messages in count 20 to 1; out are free [verified S27].
- **Duration** counts while the object is active. Hibernating WebSockets cost nothing idle; an open model request keeps it awake [verified S27, S29]. At 128 MB, 13,000 GB-s is about 1,690 one-minute turns a day [estimate].
- **CPU:** a Worker request on Free has 10 ms [verified S30]. The Durable Objects limits page gives 30 s per request or message, **and also says** Durable Objects have "the same per invocation CPU limits as any Workers do", linking the plan table where Free is 10 ms [verified S28]. Which holds for our object is **[not verified]**. If it is 10 ms, a streamed turn may not fit, in this design as much as in the D1 one below. **[proposed]** B4 measures the CPU time of one real streamed turn before the screen is built; if it does not fit, stop and ask the founder.
- **Workflows** (3,000 steps a day on Free [verified S31]) and the `Think` harness (experimental [verified S32]) are not needed.

### What it needs from us

- **A new resource** (a Durable Object namespace): $0 on Free, but the founder's yes (AP-025). The Workers AI binding likewise.
- `workers/api/wrangler.jsonc`: a `durable_objects` binding and a class declaration (`migrations` with `new_sqlite_classes`, or the newer `exports`), later an `ai` binding. I found no rule in `scripts/deploy-guard` against either: it pins assets and the browser binding and forbids `routes` and `build` [code]. OpenTofu ignores Worker settings, so no `infra/*.tf` change; `infra/MANUAL.md` gets a section [code].
- **The `nodejs_compat` flag.** The `agents` package requires it [verified S45] and `wrangler.jsonc` has only `global_fetch_strictly_public` [code]. It applies to the **whole API Worker** and makes more built-in modules available, which matters for our log guard (`log-guard.ts` and the `node:console` alias exist because built-ins can go around it). Whether it opens a new way to log is [not verified]. **[proposed]** Its own build (B3a) turns it on, with `npm run test:browser` (`log-guard.test.mjs` bundles with the real config), the workers tests, `scripts/deploy-guard.test.sh` and the smoke.
- **A deploy that adds the class cannot be rolled back across** [verified S33]. Our deploy rolls back on a failed smoke [code: `deploy.yml` shape in `deploy-guard`]. So the class ships **alone, empty**, first (B2). If that one deploy fails its smoke, it must be fixed forward.
- [not verified] that the deploy token may create the namespace, and that wrangler 4.176.0 accepts `exports` (use `migrations` if not).

### $0 depends on the plan, and nothing guards it

On Workers Free both allowances refuse past the limit [verified S17, S27]; `infra/MANUAL.md` records the founder's check of the plan on 2026-12-15. Three things could still charge:

1. **A move to Workers Paid:** Workers AI and Durable Objects then bill past their free parts [verified S17, S27].
2. **An AI Gateway set to "Unified billing"** and named in the call: Workers AI requests then spend prepaid credits, which can be set to top up by themselves [verified S44].
3. **The optional OpenRouter build (B7).**

**[proposed]** The build that adds the `ai` binding (B3) also adds a `scripts/deploy-guard` rule for that exact binding and an `infra/MANUAL.md` section ("judge the caps again before any plan change"; no gateway named in the call). `AGENTS.md` calls Browser Run "the one product in the code that could charge", which would no longer be true: the executive proposes a change to that line (a proposal only).

### Shape [proposed]

- One Durable Object per chat. A D1 table `agent_chats` (account, chat id, title, status, times) is the list a second device reads.
- The browser connects to **our** route (`/_api/agent/<chatId>`), not the SDK's open `/agents/…` routing: the Worker checks the session and `Origin`, then picks the object from the **session's** account id, never a name the client sends. The client hook takes a `basePath` [verified S25].
- The socket upgrade is a `GET`, and today's `Origin` check is for `POST` bodies: the upgrade needs **its own exact `Origin` check**. The library's HTTP route for stored messages needs the same session check.
- A chat's row is made on the server first; an unknown chat id is refused; chats are capped per account (say 50), so a signed-in stranger cannot make objects without limit.
- Before every turn the object checks again that the account is not suspended. Signing out, suspension or deletion **closes the open sockets**, not only the next turn.
- The app's policy has `connect-src 'self'` [code: `app-react.ts`]; that this admits same-host `wss:` in our browsers is [not verified]: the browser test must show it.

### FDN-027 (no effects, no timers in our code)

- `useAgent` and `useAgentChat` use effects **inside** the libraries (checked in the published files) [verified S25]; our code calls them and adds none. The first load uses React's `use()`, so it needs a Suspense boundary.
- Without React hooks: `AgentClient` with `WebSocketChatTransport` [verified S26], read with `useSyncExternalStore`, as `page-comments.tsx` already does [code]. A fallback if a hook fights the lint or the router.
- **No polling** on an open chat: it is a socket. The chat list updates when loaded or navigated to; a live list would need one more object per account, later.

### The alternative with what we have

D1 rows for chats and messages, the reply streamed on one HTTP response, reload from D1 on another device. No new resource. It **loses**: a run continuing after the tab closes (`waitUntil` gives 30 s after disconnect [verified S30]); a second device watching live (only polling would fake it, which FDN-027 forbids); resuming a stream. It also parses the model's stream inside 10 ms of CPU [risk, not verified; the Durable Object may carry the same risk, above]. The founder asked for exactly the two things it loses, so **[proposed]** the Durable Object.

## 4. Interface libraries

Our app: React 19, React Router, Vite 8, Tailwind 4, shadcn/ui (`new-york`), one bundle [code: `workers/api/app/`]. Versions and licences [verified S25].

| | What it is | Effects in our code | Worker and Durable Object sync | Judgement |
| --- | --- | --- | --- | --- |
| **Agents SDK hooks** | `useAgentChat`, wraps the AI SDK's `useChat` over a WebSocket; MIT | none | **built in** | **use** |
| Vercel **AI SDK** (`ai` 7, `@ai-sdk/react` 4; Apache-2.0) | model calls, tools, message types; `workers-ai-provider` and `@openrouter/ai-sdk-provider` support v7 | none (effects inside) | the SDK above is built on it | **comes with it** |
| **shadcn chat components** (June 2026: MessageScroller, Message, Bubble, Marker…; `@shadcn/react` 0.3.1, MIT) [verified S34] | copied source | none found in message, bubble, scroller, marker for our `new-york` style | client only, any backend | **use** |
| **AI Elements** | now part of shadcn (October 2026) as copy-in patterns; Vercel's package is to be deprecated [verified S35, S36] | `code-block` has an effect and a timer: do not copy it | built for the AI SDK | borrow the Chat pattern |
| **TanStack AI** (`ai` 1.16, `ai-react` 1.5; MIT) [verified S37] | server `chat()`, headless client, `useChat`, OpenRouter and Cloudflare adapters | none (effects inside) | **documented**: D1 persistence by recipe, a Durable Streams backend on Workers and Durable Objects, replay of a running reply on a second device [verified S38, S42, S43] | **would also work**; see below |
| **assistant-ui** 0.15 (MIT) | full chat UI and runtimes; brings its own store | not checked | no Cloudflare runtime listed [verified S40] | not needed |

### TanStack AI or the Agents SDK: either works

**What TanStack documents** (the founder named it):

- **D1 persistence:** `@tanstack/ai-persistence` ships a Cloudflare recipe (an agent skill) that writes a `chat-persistence.ts` into the app over its D1 binding [verified S43].
- **Resumable streams on Cloudflare:** "Durable Streams has a backend for Cloudflare Workers plus Durable Objects"; `durableStream` talks to it over a service binding, with no new adapter [verified S42].
- **A second device** that opens the chat loads it by its id and, if a reply is still running, replays that run [verified S38].
- **A closed tab:** with SSE or NDJSON and `durableStream`, the run keeps writing to the log; only `stop()` cancels it [verified S42].

**What favours the Agents SDK:**

| | Agents SDK | TanStack AI |
| --- | --- | --- |
| Deploys | one class in our API Worker | the Durable Streams backend is a **separate Worker** to deploy and look after [verified S42] |
| Storing chats | built in [verified S26] | the adapter is **ours to own** [verified S43] |
| Over a WebSocket | a closed tab does not stop the turn [verified S26] | a dropped socket **stops the model call**; use SSE to keep it going [verified S42] |
| A device that already has the chat open | gets the messages live [verified S26] | **not described** in the pages read (S38, S39, S42) |

Also, on Workers, work after the client has gone gets at most 30 seconds through `waitUntil` [verified S30]. The TanStack pages read do not say how the run in our Worker outlives that, so a long reply after a closed tab may need a Durable Object of our own [not verified: my reading, not tried].

**What favours TanStack:** it is at 1.x, while `agents` and `ai-chat` are 0.x [verified S25]; the published code of `ai`, `ai-persistence`, `ai-durable-stream` and `ai-cloudflare` imports no Node module, so it may not need `nodejs_compat` (their dependencies not checked) [verified S25]; chats would sit in our D1, where deletion and limits are already done.

**[proposed]** The Agents SDK with the AI SDK and shadcn components. TanStack AI is not ruled out: both can give what the founder asked. What tips it: the founder wants sync across devices and runs that survive a closed tab, and the Agents SDK gives both, live, in one class, with less for us to write and deploy. If `nodejs_compat` breaks the log guard, TanStack is the fallback. One stack only (AP-003).

**Weight:** client bundle growth is [not verified]; measure in B5. The app loads one bundle for every screen [code: `main.tsx`], so say the number there.

**What we still write:** the authorized route, the tools over capabilities, the templates and their renderer, the counter, the chat list and screen, deletion, and the tests with a model stand-in.

## 5. The agent itself

### It can do only what an allowed agent can

- Its tools call capabilities (AP-009) with an `AgentPrincipal` for the person: their account, a name ("Spectral Plane assistant"), **no** house flag, and a `via` that is not the session. **A principal with no `via` is taken as the person typing** [code: `credentialOf`]. `KeyPath` needs a new value for it [code: `auth.ts`]. It has no `credential`, so no default space applies: **its pages go to Personal** [code: `publishArtifact`].
- **Never** give it the session token or form token. `copyTemplate` and `setMyPageVisibility` need them, and can make a page public [code]. So the template tool here renders and calls `publishArtifact`, not `copyTemplate`.
- `publishArtifact` refuses `visibility: "public"`, but with none given it follows the person's "new pages" setting, which may be public [code]. **[proposed]** the assistant always passes `restricted`.
- Revising a page others can see changes what they see. **[proposed]** ask the person to press Allow before revising **any** page that is public, shared with someone or in a space. The server decides this from the page's state when the edit runs (the SDK's `needsApproval` can be a server function [verified S26]).

### Tools [proposed]

`list_templates`, `create_page` (template + data), `list_my_pages`, `read_page`, `revise_page` (edits, or new data for a page it made). No take-down, sharing, keys, comments, state, web fetch or client-side tools.

### Templates

Today there is one: the **board**, whose content lives in page state [code: `templates/`]. **A restricted page has no state** [code: `RESTRICTED_STATE_WORDS`], so it is a poor first template for this.

**[proposed]** New templates are **a schema plus a renderer**: the model calls a tool with JSON (title, sections, rows); our code checks it, escapes every string, and writes HTML with the default look. A weak model then cannot break the layout or inject markup, sends far fewer tokens, and a bad answer is retried once. Keep the data with the chat so "change the date" is a data edit. Each template needs the founder's go-ahead (R-0022 §0 decision 7). First set, four:

1. **Summary:** title, a few numbers, sections.
2. **Plan:** dated steps as a timeline.
3. **Comparison:** options in a table with a pick.
4. **List:** grouped items (packing, menu, agenda).

Free HTML is a later choice, for better models only.

### Prompt injection

Page text, comments, pasted text and tool results are **data**. Assume a small free model **will** sometimes obey what is inside them; no prompt fixes that, and OpenRouter's injection guardrail is pattern matching [verified S41, title and summary only]. What holds is in the capability and the renderer: only the person's reach; never public; no delete, share or key tool; no fetch; escaped template output; the public viewer's policy blocks other sources [code]. What is left: a wrong or rude page; bad edits to the person's own pages (versions are kept); a link in a page that carries text out if the person clicks it (renderer: show link targets). Reading a restricted page **sends it to the model's host**: say so on the screen, and do not allow `read_page` with any endpoint that trains.

### Abuse

A signed-in stranger can use up the day's pool; the caps in §2 bound it per account, and several accounts can still empty it (availability, not money). The take-down path already applies to what gets published, and restricted-by-default means nothing new is public without the person's click. Model licences and provider rules apply to users' content [verified S16, S18]; a moderation model would spend the same allowance. Judge limits again before inviting others.

## 6. Builds [proposed]

Each is safe to merge with no flag (FDN-063). No test or smoke calls a model: a stand-in, as for Browser Run.

| | Build | Founder first |
| --- | --- | --- |
| B0 | **Try models**: ~10 real requests against a **draft** template schema (B1 writes the real one) on 3 Workers AI models; pick one and set the caps | yes: a way to call them (the dashboard playground, or letting the executive call Workers AI; $0 inside the free allowance) |
| B1 | Templates as schema + renderer in `packages/core`, with tests | go-ahead per template |
| B2 | The empty Durable Object class, binding and migration, **alone** | **yes: new resource** (AP-025) |
| B3 | `agent_calls` and `agent_chats` tables, the counter, the model call behind it; `ai` binding with its `deploy-guard` rule and `infra/MANUAL.md` section | **yes: new binding** |
| B3a | The `nodejs_compat` flag, **alone**, with the checks in §3 | no |
| B4 | The turn: tools over capabilities, the authorized route, deletion; tested in workerd (boundaries: whose chat, never public). Then **measure the CPU time of one streamed turn** | yes, if the measurement does not fit 10 ms |
| B5 | The Chat screen and list in the app; one browser test | no |
| B6 | Read and revise existing pages, with the Allow step | no |
| B7 | Optional: OpenRouter paid provider | **yes: account, $10.80, a Worker secret** |
| B8 | Optional: a person's own key; paid package | yes; payments go-ahead |

**The first version shows:** on a phone, open Chat, type "a plan for Saturday's move", get a private page with a timeline; open the laptop, see the same chat with the reply still arriving.

## 7. Open choices (recommendation)

1. **Free tier on Workers AI first, not OpenRouter's free models?** **Yes.** This differs from what you suggested: the free models there have a tiny shared daily limit, many keep or train on what people type, and they disappear.
2. **Spend $10.80 once on OpenRouter** for a paid, capped, better or bigger option? **Not yet**; after B0 shows whether the free models are good enough.
3. **A Durable Object** for chats and sync (new, $0)? **Yes.**
4. **Agents SDK + AI SDK + shadcn rather than TanStack AI, which you named?** **Yes, though either works.** TanStack needs a second Worker for its stream log, leaves us the storage code, stops a reply when a WebSocket drops, and does not describe live updates to a device that already has the chat open (§4).
5. **Pages the assistant makes are always private** until you press the button, even if your setting says public? **Yes.**
6. **Templates only, no free HTML, at first?** **Yes**, with the four in §5.
7. **A person's own key?** **Not now.**
8. **Caps** (product and per account)? Set after B0; start per account at about 10 pages a day.

**Could not be verified:** how good any of these models is at this (none called); Durable Object CPU on Free; what `nodejs_compat` does to our log guard; how a TanStack run outlives 30 s on a Worker after a closed tab; client bundle weight; the deploy token's right to create the namespace; `wss:` under our `connect-src 'self'`; that wrangler 4.176.0 accepts `exports`; whether failed requests count against OpenRouter's free daily limit; the licence of shadcn's copied source (believed MIT); how long GLM's free end date holds; real token counts (all sizes are estimates).

## Sources (read 2026-12-23)

`OR` = `https://openrouter.ai`, `CF` = `https://developers.cloudflare.com`. Pages were read as published Markdown or JSON, or through a fetch tool that summarises.

| | Page |
| --- | --- |
| S1 | OR/docs/guides/routing/model-variants/free |
| S2 | OR/docs/api-reference/limits |
| S3 | OR/docs/faq |
| S4 | OR/api/v1/models and /api/v1/models/{id}/endpoints (public lists) |
| S5 | OR/docs/guides/routing/routers/free-router |
| S6 | the data policy published in each free model's page, OR/{model}; OR/docs/guides/privacy/provider-logging |
| S7 | OR/api/v1/endpoints/zdr; OR/docs/guides/features/zdr |
| S8 | NVIDIA API Trial Terms of Service (PDF linked from those endpoints, assets.ngc.nvidia.com) |
| S9 | OR/docs/guides/features/structured-outputs |
| S10 | OR/docs/guides/overview/auth/management-api-keys |
| S11 | OR/docs/guides/best-practices/capping-shared-agent-keys |
| S12 | OR/docs/guides/routing/model-fallbacks |
| S13 | OR/docs/guides/routing/provider-selection |
| S14 | OR/docs/guides/features/zdr |
| S15 | OR/docs/guides/privacy/data-collection |
| S16 | OR/terms (last updated 2026-08-31) |
| S17 | CF/workers-ai/platform/pricing/ |
| S18 | CF/workers-ai/platform/data-usage/ |
| S19 | CF/workers-ai/models/{model}/ |
| S20 | CF/workers-ai/platform/limits/ |
| S21 | CF/workers-ai/features/json-mode/ |
| S22 | CF/ai-gateway/reference/pricing/ |
| S23 | CF/ai-gateway/features/spend-limits/ and …/rate-limiting/ |
| S24 | OR/docs/guides/overview/auth/oauth |
| S25 | registry.npmjs.org (versions, licences, peer dependencies; published files read for effects) |
| S26 | CF/agents/agent-class/communication-channels/chat/chat-agents/ |
| S27 | CF/durable-objects/platform/pricing/ |
| S28 | CF/durable-objects/platform/limits/ |
| S29 | CF/durable-objects/concepts/durable-object-lifecycle/ and …/best-practices/websockets/ |
| S30 | CF/workers/platform/limits/ |
| S31 | CF/workflows/reference/pricing/ |
| S32 | CF/agents/harnesses/think/ |
| S33 | CF/workers/versions-and-deployments/rollbacks/ and CF/durable-objects/reference/durable-objects-migrations/ |
| S34 | ui.shadcn.com/docs/changelog/2026-06-chat-components and /r/styles/new-york-v4/*.json |
| S35 | ui.shadcn.com/docs/changelog/2026-10-ai-elements |
| S36 | elements.ai-sdk.dev/docs |
| S37 | tanstack.com/ai/latest/docs/getting-started/overview; github.com/TanStack/ai README |
| S38 | tanstack.com/ai/latest/docs/persistence/overview |
| S39 | tanstack.com/ai/latest/docs/resumable-streams/overview |
| S40 | assistant-ui.com/docs |
| S41 | OR/docs/_llms/docs.txt (index entry for the prompt injection guardrail) |
| S42 | tanstack.com/ai/latest/docs/resumable-streams/advanced |
| S43 | tanstack.com/ai/latest/docs/persistence/build-your-own-adapter; the `build-cloudflare-adapter` skill published in `@tanstack/ai-persistence` 1.2.0 |
| S44 | CF/ai-gateway/features/unified-billing/ |
| S45 | CF/agents/getting-started/add-to-existing-project/ |
