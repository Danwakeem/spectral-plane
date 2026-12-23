---
task: T-0237
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: 463cda5d24412682c4ed5f0d7919b9326cfad1a5
verdict: pass
---

# T-0237 verification

**Round 2 (at the end) is the current verdict: pass.** What follows first is round 1, on 12f52c3, as written then.

## Round 1 (verdict then: fail)

The research is good. The numbers hold, the $0 claim holds on Workers Free, and the four code findings are right. The verdict is `fail` for one reason: the case against TanStack AI, which the founder named and is asked to decide on (choice 4), rests partly on a false statement marked as verified. The fix is a small edit. I expect the recommendation to survive it.

I read the raw Cloudflare and OpenRouter pages, OpenRouter's public lists, the TanStack pages and the published npm files on 2026-12-23. No model was called and no account was touched.

## Corrections needed

### Blocking

**C1. §4, the TanStack AI row and the paragraph under it.**
- The note says its durable streams have "**no Durable Object**", and that with it "we would write the Durable Object persistence, the resumable stream and the fan-out".
- TanStack's own page `tanstack.com/ai/latest/docs/resumable-streams/advanced`, section "Cloudflare Durable Streams", says: "Durable Streams has a backend for Cloudflare Workers plus Durable Objects that speaks this protocol. `durableStream` talks to it directly, with no new adapter." It connects through a service binding.
- `docs/persistence/build-your-own-adapter` lists a ready recipe for Cloudflare D1.
- `docs/persistence/overview` says a second device that opens the chat loads it and, if a run is still streaming, replays that run.
- So the resumable stream exists and D1 persistence has a recipe.
- What still favours the Agents SDK, and is true: the Durable Streams backend is a separate Worker to deploy; the persistence adapter is ours to own; closing a WebSocket stops the run; live updates to a device that already has the chat open are not described. The Agents SDK has all of this in one class.
- Fix: correct the row and the paragraph, cite the Advanced page, and put choice 4 to the founder on those reasons.

### Not blocking, but fix in the same edit

**C2. §3 "What it needs from us" and §6 leave out `nodejs_compat`.**
- Cloudflare's Agents documentation says "The `agents` package requires the `nodejs_compat` compatibility flag". The published files import `node:async_hooks`, `node:crypto` and `node:diagnostics_channel`.
- `workers/api/wrangler.jsonc` has only `global_fetch_strictly_public`. The flag would apply to the whole API Worker.
- It touches our logging control. `log-guard.ts` and the `node:console` alias exist because built-in modules can go around the guard. The flag makes more built-in modules available. Whether any of them opens a new way to log is not verified.
- Fix: name the flag, the build that adds it, and a run of the log-guard tests with it on.

**C3. The $0 depends on the account's plan, and nothing would guard that.**
- On Workers Free the claim is true. More than 10,000 Neurons a day fails with an error, and so does a Durable Object past its allowance.
- It could still charge in three ways: a move to Workers Paid (both products then bill); an AI Gateway with prepaid credits set to "Unified billing" and named in the call; the optional OpenRouter build.
- The note says `deploy-guard` has no rule against an `ai` binding, and stops there. `AGENTS.md` says Browser Run is "the one product in the code that could charge". That would no longer be true.
- Fix: B3 adds a `deploy-guard` rule for the exact `ai` binding, a section in `infra/MANUAL.md` ("judge the cap again before any plan change"), and a proposed change to that line of `AGENTS.md`.

**C4. §3, CPU in a Durable Object on Free.** The note marks this not verified, which is right, but gives only the hopeful side. The same limits page also says Durable Objects "have the same per invocation CPU limits as any Workers do", and links the plan table, where Free is 10 ms. The note uses the 10 ms risk against the D1 alternative only. It may apply to both. An early build should measure one streamed turn.

## What I checked

**OpenRouter: all confirmed.**
- 20 requests a minute; 50 a day under 10 credits, 1,000 a day from 10. The higher limit in fact starts at 9 credits.
- `402` on a negative balance, for free models too. A paid model in a fallback list is billed.
- Fee 5.5%, at least $0.80. Refund within 24 hours. Credits may expire after 365 days. Age 18. No reselling of API access.
- 12 distinct free chat models with tools, 5 of them with structured output, 8 listed since late July. GLM 5.3 free ends 2027-01-07.
- 7 of the 12 free endpoints may train. For Prime Intellect and Particle the provider's general policy says no, but the free endpoint's own policy says yes. The note is right.
- Gemma keeps prompts 55 days. GLM 5.3 and ScaleDown are the only two of the 12 on the zero-retention list. NVIDIA's trial terms are as described.

**Cloudflare: all confirmed.**
- Workers AI: 10,000 Neurons a day, an error past it on Free, $0.011 per 1,000 on Paid, the three models' prices, 300 requests a minute, no training, no retention. The four models named have function calling and are not on the paid-only list.
- Durable Objects on Free: SQLite only, 100,000 requests, 13,000 GB-s, 5 million rows read, 100,000 written, 5 GB, reset at 00:00 UTC.
- AI Gateway: core features free, 5% on credits, spend limits deprecated for Policies.
- A rollback across a Durable Object class change is refused.

**Arithmetic.** Every row of the price table recomputes. `gpt-oss-20b` on Workers AI is 88 small pages, not 87. The method is sound: tokens times price, two sizes, marked as estimates. The template size (30,889 characters) is right; the look words are 3,729.

**Code findings: all four right.**
- `credentialOf` maps a principal with no `via` to `"session"`.
- `publishArtifact` refuses `"public"` but follows `newPagesOf` when no visibility is given.
- `copyTemplate` and `setMyPageVisibility` need the session and form token, and can make a page public.
- The board fills state slots, and a restricted page has no state.

**The way the agent acts is sound.** It is a principal with the person's account, no house flag, no session or form token, and always `restricted`. The object is chosen from the session's account.

**Stack and FDN-027.** The packages, versions and licences are real. `useAgentChat` keeps its effects inside the library. The message, bubble, scroller and marker source for `new-york-v4` has no effect and no timer. Nothing forces an effect into our code.

**Sync.** Cloudflare's page says only the first client gets the stream and others get final messages. The published code sends frames to every connected tab and resumes a running turn on connect. The note's claim fits the code. The browser test in B5 should prove it with two clients.

**Recommendation and honesty.** Workers AI over OpenRouter's free models is argued fairly, and says plainly that it differs from the founder's idea. It is marked proposed and put as an open choice. I found nothing presented as decided that is not.

**Builds.** The order works and each is safe to merge. B2 alone is the right call. `scripts/work-check lint`: 231 tasks ok.

## Suggestions

1. All three Workers AI models in the table are reasoning models. With 3,000 more output tokens a page, Gemma falls from about 129 small pages a day to about 63, and GLM 4.7 from about 130 to about 54. Give a range.
2. Count at the model call itself, and turn off the AI SDK's own retries. The Agents SDK also recovers from `429` by trying again, so the "day is over" answer must stop recovery (`shouldKeepRecovering`).
3. B0 tests against the template schema, which B1 writes. Say that B0 uses a draft schema.
4. Ask for Allow before revising any page other people can see: public, shared with someone, or in a space. The server should decide this from the page's state when the edit runs.
5. Create a chat's row on the server first, refuse an unknown chat id, and cap chats per account. Otherwise a signed-in stranger can make objects without limit.
6. The current `Origin` check is only for `POST` bodies. The socket upgrade is a `GET` and needs its own exact check. The library's HTTP route for stored messages needs the same session check.
7. Close open sockets when the person signs out or is suspended, not only before the next turn.
8. The assistant has no `credential`, so a default space does not apply and its pages go to Personal. Say so. `KeyPath` needs a new value for it.

## Not verified

- How good any model is at this, and real token counts.
- CPU time in a Durable Object on Free.
- What `nodejs_compat` does to the log guard.
- That `connect-src 'self'` admits our WebSocket in every browser; that the deploy token may create the namespace; bundle size.
- I did not re-read OpenRouter's pages on key limits, OAuth, provider selection and prompt storage (S10, S11, S13, S15, S24), JSON mode (S21), Workflows (S31), Think (S32), AI Elements' `code-block`, or assistant-ui (S40).
- That the Cloudflare account is on Workers Free today. `infra/MANUAL.md` records the founder's check of 2026-12-15.

## Round 2

Reviewed: `git diff 25a387e..4123a10`. I read the TanStack Advanced and WebSockets pages, the published TanStack packages, and the Cloudflare pages again. **Verdict: pass.** Nothing blocking is left.

**Rebased:** the executive rebased the branch onto d261a1e after this review. The note, contract and result at 463cda5 are byte-identical to 4123a10, and d261a1e (T-0235, the API Worker's host rule) changes no statement in the note that I checked against the code.

**C1, fixed and fair.**
- The false statement is gone. The note now says what TanStack documents: the D1 recipe, the Durable Streams backend on Workers and Durable Objects, and replay on a second device.
- The reasons kept for the Agents SDK are true: a separate Worker for the stream log, an adapter that is ours, and a dropped WebSocket that stops the reply (use SSE or NDJSON to keep it going).
- The point about `waitUntil` and 30 seconds is marked not verified and as the author's reading.
- TanStack's advantages are listed. I confirmed that the published code of the four packages imports no Node module.
- TanStack is named as the fallback. Choice 4 says "either works" and stays an open choice.

**C2, fixed.** `nodejs_compat` has its own build (B3a) with checks to rerun. The browser `log-guard.test.mjs` does bundle with the real config, as the note says.

**C3, fixed.** The three ways to be charged are named. B3 carries the `deploy-guard` rule and the `infra/MANUAL.md` section. The `AGENTS.md` change is only a proposal.

**C4, fixed.** The CPU risk is now held against the recommended design too. B4 measures one streamed turn before the screen is built, and stops for the founder if it does not fit.

**Suggestions 1 to 8:** all taken. The new page ranges recompute. `needsApproval` can be a server function. Auto top-up of gateway credits exists. Nothing is presented as decided. `scripts/work-check lint`: 231 tasks ok.

**Suggestions left, none needs another round:**
1. The leaking fixture was written for `console`. B3a should add the outputs that `nodejs_compat` may open, such as `process.stdout`, or the rerun may pass without testing them. It should also run the `view` project, which holds the other `log-guard.test.mjs`.
2. The Agents SDK retries a provider `429` only if our code lets that error through. By default the error is replaced by a general text and the turn ends. The note's rule is still right as a safeguard.
3. The dollar columns are the low case. With 3,000 more output tokens, a small page on Gemma costs about $0.0018, not $0.00085. Say so beside the table.
4. B4's measurement needs one real model call on the deployed Worker, and no test may make one. Say who makes it.

**Still not verified:** the list in round 1, except that I have now read the pages behind S42 to S45.
