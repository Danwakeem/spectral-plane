---
id: T-0249
title: "Research: what the '-external' model name means for our users' words"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-017, AP-025]
risk: standard
---

# T-0249: what the `-external` model name means for our users' words

## Objective

In the model trial (R-0029, §"Open") the Workers AI model we recommend for the in-app agent's free tier, `@cf/google/gemma-4-26b-a4b-it`, answered with the model named `@cf/google/gemma-4-26b-a4b-it-external` in all but one response. R-0028 (§ on Workers AI, source S18) states for Workers AI: "No training; inputs and outputs are not retained for ordinary inference". Nobody has checked whether that still holds for a model whose answers carry `-external`. The founder asked (2026-12-23, FDN-121) for this to be looked into before real users' words are sent to it.

Answer, from primary sources, one question: **when our Worker calls this model through the Workers AI binding, where do the person's words go, who processes them, are they kept, and may they be used for training?** And the same for the second choice, `@cf/zai-org/glm-4.7-flash`, and for `@cf/openai/gpt-oss-20b`, so the recommendation can be compared on this point.

## Scope

1. Write `docs/research/R-0030-external-model.md`, in the form of the existing research notes (decisions section empty or "none yet"; "In short"; findings; open choices for the founder; sources with the date read). Every claim is marked `[verified Sn]` with a numbered source you read on the day, `[not verified]`, or `[proposed]`. Never present a guess as a finding.
2. Find out, from Cloudflare's own pages (the model's page in the Workers AI catalogue, the Workers AI data-usage/privacy page, the partner or "hosted outside Cloudflare" model documentation, terms, changelog or blog), what `-external` or an equivalent marker means: is the model run on Cloudflare's own GPUs, or proxied to a third party (which one, in which region), and do different data terms apply to such models (retention, logging for abuse, training, sub-processors). Quote the sentences that decide it, with their address.
3. Read what R-0029's own records show: `work/tasks/T-0241-model-trial/` (`calls.csv`, `answers.json`, `requests/`, `result.md`): which responses carried `-external`, which one did not and how it differed (latency, token counts, any other field), and whether the other two models' responses carry any marker. This is evidence, not a new trial: **make no call to Workers AI or any model** in this task.
4. If the answer is that such a model's data leaves Cloudflare or falls under other terms: say what that changes in R-0028's statement, whether the second choice avoids it, and what the options are (use it and say so to people in the app's wording; use the second choice; ask Cloudflare), each with its cost in the quality numbers R-0029 measured. If the sources do not settle it, say exactly what is unknown and the cheapest way to find out (for example a question to Cloudflare support, to be sent by the founder).
5. Propose, do not decide: one recommended option, and the one sentence the app would show a person about where their words go.

Out of scope: any model call, any code, any change to R-0028 or R-0029 (propose corrections in the new note), prices and limits already settled in R-0028 and R-0029.

## Acceptance criteria

1. The note answers the question for each of the three models with each claim marked and sourced, and the deciding sentences quoted.
2. The evidence from T-0241's records is reported with counts (how many responses of each model carried which model name).
3. Where the sources are silent or contradict each other, the note says so plainly and gives the cheapest next step.
4. No call was made to Workers AI or any paid or metered API; the note says so.
5. `scripts/work-check lint` passes.

## Budget / stopping condition

About 25 sources read. Stop and report if answering needs a call to a model, an account setting only the founder can see, or a paid source.

Review rounds: 1
