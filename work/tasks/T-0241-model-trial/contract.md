---
id: T-0241
title: "Try three Workers AI models on the page templates (R-0029)"
status: ready
objective: INIT-003
assignee: worker
reviewer: independent-review
aps: [AP-017, AP-023, AP-025]
risk: normal
---

# T-0241: try three Workers AI models on the page templates

## Objective

Find out, with real calls, which Workers AI model the in-app assistant should use to fill the page templates (R-0028, build B0), what one page costs in neurons, and so what daily caps fit the free allowance. The founder approved trial calls inside the free allowance (FDN-118). The free tier runs on Workers AI (FDN-109); about 10 pages per account a day is the starting cap (FDN-116).

## Scope

In scope:

- A research note, `docs/research/R-0029-model-trial.md`.
- A small script under `scripts/` or the task folder only if the trial is worth repeating (AP-017); otherwise the prompts and raw results go in the task folder.
- Trial calls to Workers AI through the Cloudflare connector, on the founder's account, to these three models: `@cf/google/gemma-4-26b-a4b-it`, `@cf/zai-org/glm-4.7-flash`, `@cf/openai/gpt-oss-20b`.

Out of scope: any product code, binding, config or deploy; any other Cloudflare product; any other model provider; AI Gateway; anything that could charge.

## Budget (AP-025, AP-023)

- The account is on Workers Free: 10,000 neurons a day, and calls fail past it. Stay under **6,000 neurons in total** for this task. Count as you go from what each response reports; if a response does not report usage, estimate from tokens and the model's listed price and say it is an estimate.
- At most 12 requests per model for the main trial, and at most 40 calls in all, retries included.
- Stop at the first sign of a charge, a plan prompt or an error that says the allowance is spent, and report.
- Earlier today three tiny probe calls were made: gemma answered in about 3.3 s, gpt-oss in about 0.3 s with a Responses-style body (`input`, `max_output_tokens`), and glm-4.7-flash returned `content: null` at 64 max tokens because it spent them on reasoning.

## Method

- Use the real schemas from `packages/core/src/page-templates/` (on main since #295). For each model, ask for pages a person would ask for, covering the nine templates at least once and the founder's scenarios (FDN-114): an RSVP for a party, a trip plan, a calendar of events, a silly quiz, a page that explains something, a plan showing where a pull request fits.
- Each request: a short system prompt with the template's schema, a one or two sentence request in a person's words, JSON back. Also try, for a few requests, letting the model choose the template from the list.
- Judge each answer with the real validator (`checkPageTemplateData`) and render it (`renderPageTemplate`): valid first time, valid after one repair turn carrying the validator's errors, or not. Read the rendered pages for sense: does it say what was asked, is anything made up that matters (dates, links), is it too thin.
- Record per call: model, template, valid or not, neurons, time, output tokens.

## Acceptance criteria

1. `docs/research/R-0029-model-trial.md` states, with the numbers behind each: the share of answers valid first time and after one repair, per model; neurons and seconds per page, per model; the pages a day the free allowance gives at that cost; a recommended model and a second choice; recommended caps (pages per account a day, and an overall daily stop); the prompt shape that worked best; what failed and how.
2. Every number in the note comes from a call made in this task and is in a results file in the task folder; estimates are marked as estimates.
3. Total neurons used is stated, and is under the budget above.
4. Nothing but the note, the task folder and (if written) one script is added; no secret, key, account id or personal detail is in the repository.
5. `scripts/work-check lint` passes.

Review rounds: 1
