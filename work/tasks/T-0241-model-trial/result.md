---
task: T-0241
author: worker
---

## Summary

`docs/research/R-0029-model-trial.md`: 36 real calls (744.97 neurons) to the three models on the page templates. Proposed: gemma-4-26b-a4b-it, then glm-4.7-flash. No product code, config or Cloudflare resource changed.

## Acceptance criteria

1. The note states shares (§2), neurons, seconds and pages a day (§3), recommendation and second choice (§0, §5), caps and prompt shape (§5), failures (§4).
2. Numbers come from `calls.csv`, `totals.json` and `answers.json` here; estimates are marked. The "acceptable as is" column is the author's reading; each call's reason is in `calls.csv` (`reading`).
3. 744.97 neurons, under 6,000; 36 calls, 12 per model, under 40.
4. Only the note and this folder are added. Response ids were removed from the saved answers; no account id, token or personal detail. No script was added: the calls were made by hand through the connector (the code sent is in `requests/`).
5. `scripts/work-check lint` passes.

## How to verify

```bash
scripts/work-check lint
jq '{calls, neurons, models}' work/tasks/T-0241-model-trial/totals.json
jq '[.[].result.usage.neurons] | add' work/tasks/T-0241-model-trial/answers.json
```

To re-judge an answer, pass its JSON to `renderPageTemplate` (`packages/core/src/page-templates/`). In `answers.json` the text is `result.choices[0].message.content`, `content_chunks` (call with the second glm list) or, for gpt-oss, the `message` item of `result.output`.

## Limitations and follow-ups

- Call 25 in `calls.csv` (glm's first packing list) was cut short by the connector when returned and is not judged; `answers.json` holds the shortened text as received. It still counts towards neurons and calls.
- One sample per model and request. Other limits: note §6.
- The first RSVP call of each model used the prompt without the two date and link sentences.

## Proposals

- Before B1 exposes the templates to people: code guards for made-up links and past dates (note §5).
- Check what the `-external` suffix in gemma's responses means for data handling.
