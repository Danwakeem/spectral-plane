# T-0237 result

`docs/research/R-0028-embedded-agent.md` answers items 1 to 7. No product code, no model call, no account, key or cloud resource, no Cloudflare API call, no `wrangler`.

## Read (all 2026-12-23)

- Code: `AGENTS.md`, `docs/research/R-0027-custom-domains.md`, `packages/core/src/look.ts`, `templates/{index,board}.ts`, parts of `capabilities.ts` and `auth.ts`, `workers/api/wrangler.jsonc`, `workers/api/package.json`, `workers/api/app/{package.json,components.json,src/main.tsx}`, the policy in `app-react.ts`, parts of `scripts/deploy-guard` and `infra/MANUAL.md`.
- OpenRouter, Cloudflare, npm, shadcn, TanStack, AI Elements and assistant-ui pages: the source table at the end of the note. Public model and endpoint lists were downloaded without a key.

## Not verified

- Quality of any model at this job (none was called); all token counts and per-page costs are estimates.
- Whether a Durable Object gets 30 s of CPU on Workers Free.
- How much the client bundle grows.
- That the deploy token may create a Durable Object namespace; that wrangler 4.176.0 accepts `exports`.
- That `connect-src 'self'` admits our WebSocket.
- Whether failed requests count against OpenRouter's free daily limit; the licence of shadcn's copied components; OpenRouter's injection guardrail page was seen only as an index entry.

## Questions for the founder (recommendation)

1. Run the free tier on Workers AI's daily allowance instead of OpenRouter's free models? (Yes. It differs from the founder's suggestion: 50 requests a day for the whole account without credit, 7 of 12 free models may train on prompts, and the models come and go.)
2. Spend $10.80 once on OpenRouter for a paid, capped option? (Not yet; decide after trying models.)
3. Add a Durable Object for chats and sync, $0 on Workers Free? (Yes.)
4. Cloudflare Agents SDK, AI SDK and shadcn chat components rather than TanStack AI, which you named? (Yes, though either works: TanStack needs a second Worker, leaves us the storage code, stops a reply when a WebSocket drops, and does not describe live updates to a device already open.)
5. Pages the assistant makes are always private, whatever the "new pages" setting says? (Yes.)
6. Templates filled with data only, no free HTML at first, starting with summary, plan, comparison and list? (Yes; each template needs a go-ahead.)
7. Let people bring their own model key? (Not now.)
8. How to try models before building (the dashboard playground, or the executive calling Workers AI inside the free allowance)? (Either; $0.)

## Round 2

R-0028 revision 2, answering `verification.md`. Same rules: reading only, no model call, account, key or resource.

- **C1:** the TanStack statement was wrong. I had read only the overview pages. Read today: the resumable-streams Advanced page, the adapter page and the D1 recipe in the published `ai-persistence` package. §4 now states what TanStack documents, compares both, and says either works; choice 4 is restated.
- **C2:** `nodejs_compat`, its own build (B3a) and the checks to rerun.
- **C3:** the three ways it could still charge; B3 adds the `deploy-guard` rule and `infra/MANUAL.md` section. **Proposal for the executive:** when B3 lands, change the `AGENTS.md` line "Browser Run (screenshots) is the one product in the code that could charge" to name Workers AI and Durable Objects too (on a plan change).
- **C4:** the CPU risk now applies to the recommended design; B4 measures one streamed turn.
- **Suggestions 1 to 8:** all taken, and 87 is now 88.
