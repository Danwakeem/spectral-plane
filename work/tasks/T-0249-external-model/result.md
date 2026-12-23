---
task: T-0249
author: worker
---

## Summary

`docs/research/R-0030-external-model.md`. All three models are documented as Cloudflare-hosted with zero data retention; no Cloudflare source found explains the `-external` name that 11 of 12 gemma answers carried, so whether those commitments cover that path is not verified. Proposed: keep gemma, the founder asks Cloudflare, no outside user's words until answered.

## Acceptance criteria

1. Each of the three models is answered in §1, with marks, sources and quoted sentences.
2. Counts in §3: gemma 11 `-external` and 1 plain; glm 0 of 12; gpt-oss 0 of 12.
3. §2 and §5 say what is silent or unknown and give the cheapest next step.
4. No call to Workers AI, any model or any paid or metered API (stated in the note's opening).
5. `scripts/work-check lint` passes.

## How to verify

```bash
scripts/work-check lint
jq -r '.[] | [.model, .result.model] | @tsv' work/tasks/T-0241-model-trial/answers.json | sort | uniq -c
```

## Limitations and follow-ups

- Two Cloudflare Community threads on the suffix returned HTTP 403 and were not read.
- The sources that mention the suffix are users' reports, not Cloudflare statements.
- The founder's step: send the question in §5 (not sent by me).
- Proposed additions to R-0028's statement are in §4; R-0028 and R-0029 are unchanged.
