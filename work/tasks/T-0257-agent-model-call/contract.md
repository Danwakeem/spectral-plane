---
id: T-0257
title: "In-app agent B3: the counted model call, its daily caps and the two guards"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017, AP-025]
risk: boundary
---

# T-0257: in-app agent B3 — the counted model call, the caps, the guards

## Objective

Build the one place in the product that calls a model, so that it cannot spend past the founder's caps, and the two guards the founder asked for before anyone uses the assistant. Nothing calls it yet: the turn, its route and the screen are later builds (B4, B5). After this task a later build can ask "make this template's data from these words" and get checked data or a refusal it can show.

Decisions this implements (do not reopen them): FDN-109 (free tier, Cloudflare Workers AI), FDN-110 (no OpenRouter), FDN-114 (templates only), FDN-119 (per UTC day: 10 pages and 400 neurons per account, 8,000 neurons overall), FDN-120 (two guards: drop links the person did not write; catch dates in the past). Read `docs/research/R-0028-embedded-agent.md` §2, §3 ("$0 depends on the plan") and §6, and `docs/research/R-0029` §5 for the prompt shape, the neuron arithmetic and the model (gemma; its exact id is in R-0029).

## Scope

1. **The binding.** `workers/api/wrangler.jsonc`: an `ai` binding named `AI` on `spectral-api` only; `env.ts`. `scripts/deploy-guard` (+ test): exactly `{"binding": "AI"}` on the API Worker, none on the viewer, nothing under `env.*`; no AI Gateway named anywhere in a config. `infra/MANUAL.md`: a "Workers AI" section in the style of "Browser Run": $0 on Workers Free (calls fail past the daily allowance), what would charge (a paid Workers plan; an AI Gateway with unified billing named in a call), "judge the caps again before any plan change", where the caps live.
2. **The count** (the Browser Run cap is the model: `SCREENSHOT_CAP` in `capabilities.ts` and its store functions — read them and follow the shape). A migration adds a table for model calls per account per UTC day. In `packages/core`: a capability that **reserves before the call** at the call's worst case in neurons (R-0029 §5: computed from the input and output token limits), refusing when the account's day (pages, neurons) or the overall day (neurons) would pass FDN-119; and one that **settles after** with the neurons the response reported, or keeps the reservation when the response reports none or the call failed after being sent. The reservation is one atomic statement, so two calls at once cannot both pass a cap. The caps are named constants beside `SCREENSHOT_CAP`. A suspended or deleted account is refused.
3. **The call.** One function in `workers/api` that: reserves; builds the request from the prompt shape in R-0029 §5 (today's date and weekday, one template's schema as one compact line, the person's words as the user turn; a fixed output token limit; **no gateway option**); calls `env.AI.run` once; settles; strips code fences; parses; validates against the template's schema (the renderer's validator from B1: find it under `packages/core`); on a validation failure sends the validator's errors **once** more (a second reserved call) and then fails with words a person can act on. The person's words are capped in length before anything is counted. Nothing of the request, the answer or the person's words is logged.
4. **The guards** (pure functions in `packages/core`, applied to the validated data before it is returned):
   - **Links:** any link field or link inside text whose address does not appear in what the person wrote is dropped (the text stays, the link goes). Compare addresses after trimming and lower-casing the host; say in the result what counts as "appears".
   - **Dates:** for a template whose data dates an event, trip or plan, a date before today (UTC) is not accepted: the call fails with a message that names the date and asks the person which date they meant. Read R-0029 §4 for how the models got dates wrong, and say which template fields the guard covers.
5. **A stand-in for tests**, as `workers/api/test/browser-standin.ts` is for Browser Run: tests, local runs and the smoke never call a model. The stand-in returns a scripted answer and a neuron count.
6. `workers/api/README.md`: a short section. `AGENTS.md` is not edited (the executive proposes its line separately).

Amended by the executive after review round 1: the date guard and the prompt take the person's own date (`makeTemplateData`'s optional `localDate`, `YYYY-MM-DD`, used only if it is the UTC date or one day either side of it, else the UTC date); dates before that day are refused. The caps stay per UTC day (FDN-119).

Out of scope: any route, MCP tool, screen or Durable Object use; the `agents` and `ai` npm packages (this build calls the binding directly); publishing a page; streaming; choosing a template; reading pages; a person's own key.

## Acceptance criteria

1. With the stand-in: a valid answer returns the template's data and the day's count shows the settled neurons and one page; an answer in code fences works; an invalid answer is repaired by one more call and both calls are counted; two invalid answers fail with a message and both are counted.
2. Caps, each with a test at the edge: the 11th page of an account's day is refused before any call; a call whose worst case would pass 400 neurons for the account is refused; one that would pass 8,000 overall is refused; a new UTC day starts from zero; two reservations made at the same time cannot both pass (show it against D1 in workerd, not by reasoning).
3. Guards: a link not in the person's words is dropped and the rest of the data is intact; a link that is in the words is kept; a past date in a covered field fails with the message; today and future dates pass.
4. A refused, suspended or deleted account never reaches the model (the stand-in records no call).
5. `scripts/deploy-guard` accepts the repository and refuses: an `ai` binding with another name, one on the viewer, one under `env`, a gateway named in a config. `wrangler deploy --dry-run` (lockfile's wrangler; never a real deploy) accepts the config and lists the binding.
6. Nothing in the repository calls the new function outside tests (a static test, as T-0251 did for the Durable Object binding).
7. The workers, view and smoke projects, `npm run check`, `npm run lint:react`, `bash scripts/deploy-guard.test.sh` and the `log-guard` browser test pass. No existing assertion changed.
8. `result.md`: the neuron arithmetic for the worst case with its source; what is verified and what is not (the real binding's response shape and whether it reports neurons are **not** verifiable here without a model call: say exactly what a later build must check on its first real call).

## Threat model

- **Charges (AP-025).** On Workers Free a call past the allowance fails rather than bills, but the caps are the product's own stop and must hold alone: reserved before the call, atomic, counted on failure. No gateway. No test or smoke calls a model.
- **Availability.** One account must not be able to use the whole day's pool: the per-account caps are checked before the overall one is spent.
- **The person's words** go to the model's host. This build has no caller, so no outside person's words can reach it; the executive holds that line until Cloudflare answers about the `-external` model name. Nothing is logged.
- **The model's answer is data.** It is parsed, validated against the schema and passed through the guards; it never becomes HTML here, and no instruction inside it is followed.
- **The three boundaries** are untouched: no route, no key path, no viewer change.

## Budget / stopping condition

Stop and report if the Browser Run count's shape cannot be followed for neurons, if the B1 validator is not usable as it is, or if anything would need a real model call to finish. T-0256 is in flight and also edits `scripts/deploy-guard` and `infra/MANUAL.md`: keep your rule and section self-contained; the executive rebases.

Review rounds: 2
