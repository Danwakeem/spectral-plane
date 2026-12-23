---
id: R-0029
task: T-0241
title: Three Workers AI models on the page templates
author: worker
date: 2026-12-23
revision: 1
status: trial results and recommendations (recommendations are proposals, not decisions)
aps: [AP-017, AP-023, AP-025]
---

# R-0029 Which free model fills the page templates

This is build B0 of R-0028 (founder: FDN-118 allows the trial calls, FDN-109 puts the free tier on Workers AI, FDN-116 starts at about 10 pages per account a day). All numbers come from 36 calls made on 2026-12-23 and are in `work/tasks/T-0241-model-trial/`: `calls.csv` (one row a call), `totals.json`, `answers.json` (raw answers) and `requests/` (the exact code and prompts sent). Marks: **[estimate]** arithmetic, not a measurement; **[reading]** my judgement of a page; **[proposed]** a recommendation.

## 0. In short

- **[proposed] Use `@cf/google/gemma-4-26b-a4b-it`; second choice `@cf/zai-org/glm-4.7-flash`.**
- **A page costs about 20 neurons** (gemma 21.05), so the free 10,000 a day is about **475 one-call pages** [estimate]. Cost is not the limit; what the model makes up is.
- **The validator passes pages that are wrong.** 27 of 30 first answers were valid, but I would accept as they are only 8 (gemma), 2 (glm) and 2 (gpt-oss) of each model's 10 requests [reading]: dates in the past, "Tuesdays" that are not Tuesdays, made-up links. Code should guard dates and links (§5) before people use this.
- **Total used: 744.97 neurons** of the task's 6,000, in 36 of 40 calls. No error, charge or plan prompt.

## 1. How it was run

- Workers AI REST `ai/run/<model>` through the Cloudflare connector. Temperature 0.4. Thinking off for gemma and glm (`chat_template_kwargs.enable_thinking: false`, `max_completion_tokens` 4000); gpt-oss cannot turn reasoning off, so `reasoning.effort: "low"` in the Responses shape, `max_output_tokens` 5000. No JSON mode (`response_format`): the docs' JSON mode list has none of these three.
- Ten requests per model: one for each of the nine templates (the founder's scenarios, FDN-114, are among them: party RSVP, trip, calendar, silly quiz, explainer, where a pull request fits) and one where the model picked the template from all nine.
- Each answer was parsed (a Markdown code fence is stripped), checked with `renderPageTemplate`, and read. A failed one got one repair turn: its answer, then the validator's errors.
- **One sample per model and request.** Differences of one or two pages between models are noise; the kinds of failure are the finding.

## 2. Valid first time and after one repair

| Model | Valid first time | After one repair | Acceptable as is [reading] |
| --- | --- | --- | --- |
| gemma-4-26b-a4b-it | 9 of 10 (90%) | 9 of 10 (1 repair tried, 0 worked) | 8 of 10 |
| glm-4.7-flash | 10 of 10 (100%) | 10 of 10 (none needed) | 2 of 10 |
| gpt-oss-20b | 8 of 10 (80%) | 9 of 10 (2 tried, 1 worked) | 2 of 10 |

Not counted in these shares: two calls that tried a changed prompt (gemma `quiz-v3`, glm `rsvp-v2`), and glm's first packing list. The connector cut that answer short when returning it, so it could not be judged; the same request was sent again and the second answer is the one counted.

## 3. Cost and time

| Model | Neurons a page, one template: mean (lowest, highest) | Neurons a page, all 10 with repairs | Seconds a page: median (range) | Output tokens: mean, max | Pages a day on 10,000 [estimate] |
| --- | --- | --- | --- | --- | --- |
| gemma | 16.07 (6.69, 24.81) | 21.05 | 9.8 (4.6 to 23.1) | 478, 785 | 475 |
| glm | 20.88 (7.90, 61.96) | 20.30 | 6.8 (2.1 to 21.4) | 529, 1663 | 492 |
| gpt-oss | 17.33 (9.57, 25.05) | 28.12 | 1.9 (1.0 to 3.4) | 410, 716 | 355 |

- "All 10 with repairs" is the neurons of those requests and their repair turns, divided by the pages that came out valid.
- Neurons are the `usage.neurons` each response reported; they match the list price (gemma's first call: 337 in, 133 out, 6.69).
- Choosing the template among all nine: about 1,600 to 1,820 input tokens instead of about 260 to 390, costing 19.00 (gemma), 15.16 (glm), 33.61 (gpt-oss). All three picked `rsvp`. One request only.
- A repair turn cost 25.82 (gemma), 41.53 and 21.95 (gpt-oss).
- Seconds were timed around the REST call from the connector's sandbox, models running in parallel. A Worker's `AI` binding may differ; not measured.
- glm's largest call was the lost packing list: 1,971 output tokens, 73.17 neurons.
- These are single-call pages. An agent that chats, calls tools or edits a page makes several calls a page, so real pages a day will be fewer [not measured].

## 4. What failed, and how

**Broke the schema (the validator caught it):**
- **gemma copied the `?` of the prompt's notation into a key** (`"why?"` for `why?:`), and the repair turn sent the same answer back. Written as `why (optional):` the quiz was valid first time (one call).
- **gpt-oss dropped a `]`** in a long trip (not JSON); the repair fixed it.
- **gpt-oss wrote 542 characters where 500 are allowed**, and on repair sent the same text back.

**Passed the validator but wrong [reading]:**

| What | gemma | glm | gpt-oss |
| --- | --- | --- | --- |
| Date in the past (2026 for 2027), although the prompt gave today's date | none seen | RSVP (old prompt; right with the date rule) | RSVP (old prompt); trip (both turns) and a reply-by date (both with the date rule) |
| "Every Tuesday in January 2027" | right | Mondays | Saturdays |
| Made-up link or address | pull request link | map, energy page, repository, `app.example.com`, mail address | repository, three `example.com` links, mail address, a street address and host name |
| Did not say what was asked | none seen | none seen | the plan left out the two finished steps |
| Other | adds small details; a "portable heater" on a camping list | 56-item packing list with ice axe and crampons; New Year's Eve on 1 January | quiz with wrong facts and the same bird as two choices; invented causes and work in the team update; `**` shown as text |

- A plan's link is shown as its host name ("github.com"), so a reader cannot see that the address is made up.
- The "only addresses written in the request" rule was in the prompt for every one of these except the first RSVP; all three models broke it at least once.
- No answer was too thin to use; glm's packing list was too long. gemma's comparison is vague ("Premium investment") because it was not given prices, which is the honest result.
- One glm answer came in a code fence (the lost one).

## 5. Prompt shape, caps and guards [proposed]

**Prompt that worked best:** a short system prompt with today's date and weekday, "one JSON object and nothing else", "never make up names, addresses, dates, prices or links", "a date without a year means the next such date after today", "a link only if written in the request", and **one** template's schema as one compact line of types (`{title: text<=100, date: YYYY-MM-DD, …}`), with `(optional)` rather than `?`. About 260 to 390 input tokens. The person's request is the user turn. To choose a template, the nine `useWhen` lines and schemas fit in under 2,000 tokens; the app should still pick the template first when it knows it. The full wording is in `requests/batch-2.js.txt` (one template) and `batch-8.js.txt` (choose, and the `(optional)` form). The example data was never sent.

**Guards in code, because the prompt was not enough:**
1. Drop a link whose address is not in what the person wrote (or leave link fields out of the model's schema unless the request holds an address).
2. Refuse, or ask about, a new event or trip dated before today.
3. Do not let the model work out weekdays: give it a short calendar of coming dates, or have code expand "every Tuesday". Not tried.
4. Strip code fences; send the validator's errors once; after that fail with words the person can act on. Code can shorten an over-long text itself.
5. Show the page to the person as a draft to check before it is shared.

**Caps (per UTC day):**

| Cap | Proposal | Why [estimate] |
| --- | --- | --- |
| Pages per account | 10 (FDN-116) | about 210 neurons on gemma, 2% of the allowance |
| Neurons per account | 400 | room for repairs and edits, so one person cannot use much more than their 10 pages' worth |
| Overall daily stop | 8,000 neurons | leaves 2,000 of the account's allowance; about 380 one-call pages, or 38 accounts using all 10 |
| Output tokens per call | 2,500 on gemma | largest page here was 785; a full 60-item list may need about 2,000 |

Count in neurons, not only pages: page size varied from 7 to 62. Reserve before the call at its worst case (2,000 input and 2,500 output tokens on gemma is about 86 neurons), then settle with `usage.neurons`, as R-0028 §2 describes.

**Why gemma.** It was the only one that got every date right and made up the least, at much the same cost as the others. Its weak points are speed (about 10 s a page, up to 23) and the one schema failure, which the prompt change addresses. glm is the second choice: it always kept to the schema and costs the same, but it needs the link and date guards more. gpt-oss is by far the fastest but failed the schema most and made up the most.

## 6. Not measured or unsure

- No repeat runs, other languages, very long requests, or data-edit turns.
- No JSON mode, function calling, streaming, thinking turned on, or gpt-oss at higher effort.
- Latency and behaviour through the `AI` binding in a Worker.
- The account's dashboard neuron total was not read; the sum here is what the responses reported.
- gemma's responses name the model `@cf/google/gemma-4-26b-a4b-it-external` (all but one). I found no explanation. Before real users' words are sent, check that R-0028's "no training, not retained" still covers it.
- Repair turns resent the model's answer retyped into the call, with the same content; spacing may differ from the original.
