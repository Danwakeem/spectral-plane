---
task: T-0241
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: e7b7c52f820006745681b94d38092cca0d053be3
verdict: pass
---

# Verification of T-0241

The note's numbers match the stored answers, its limits are stated, and its recommendation follows from the evidence as a proposal.

## Blocking findings

None.

## Suggestions

1. **The quality reading is a little stricter on glm than on gemma.** glm's comparison is "flawed" partly for battery figures with no source; gemma's explainer has chart figures with no source and is "ok", as is its calendar with invented session notes. glm's long packing list could also be called usable after trimming. With one consistent rule I get about 6 to 8 for gemma and 2 to 4 for glm. The order does not change.
2. **"Made-up link" covers different things.** glm's comparison links point at real vendor sites and its heat pump link at a real domain (I did not open any). They break the prompt's rule, but differ from `github.com/example/repo`. The §4 table also leaves out glm's three vendor links, which `calls.csv` records.
3. **The quiz fix changed two things.** `quiz-v3` used `(optional)` and also added "A field's name is exactly the word before any space". §4 and §5 credit only the first. It is one call, so "addresses" in §5 should be "may address".
4. **The proposed reservation (2,000 input tokens) is too small for a repair after choosing a template.** Choosing alone took 1,820 input tokens on gemma, and a repair resends that plus the answer. Reserve from the real input size.
5. **§3's seconds and output tokens cover the nine one-template requests only;** the header says so only for the neurons column. Including the tenth request, gemma's median is 9.0 s and its lowest 2.3 s.
6. **Put the open question about `-external` beside the recommendation in §0.** It is only in §6, and it bears on whether gemma can take real users' words.
7. "It always kept to the schema" (glm, §5) should say "in the 10 counted", since the lost answer could not be judged.

## Acceptance criteria

1. Met. Shares §2; neurons, seconds and pages a day §3; failures §4; prompt shape, caps, first and second choice §0 and §5.
2. Met. See the recomputation below. Estimates and readings are marked.
3. Met. 744.97 neurons, 36 calls, 12 per model.
4. Met. The diff adds only the note and the task folder. No account id (the code sent uses the variable `accountId`), token, key or response id. The only mail addresses are the models' made-up `contact@example.com` and `you@example.com`.
5. Met. `scripts/work-check lint` passes.

## What I recomputed and ran

- **Records:** for all 36 calls, model, request, tokens, neurons and time in `calls.csv` match `answers.json`. The raw sum is 744.971.
- **Shares and costs**, from `calls.csv`:

| Model | Valid first | After repair | Neurons, one template | With repairs | Median s | Pages a day |
| --- | --- | --- | --- | --- | --- | --- |
| gemma | 9/10 | 9/10 | 16.07 | 21.05 | 9.8 | 475 |
| glm | 10/10 | 10/10 | 20.88 | 20.30 | 6.8 | 492 |
| gpt-oss | 8/10 | 9/10 | 17.33 | 28.12 | 1.9 | 355 |

- **Real validator:** I bundled `packages/core/src/page-templates/index.ts` with the installed esbuild and ran `checkPageTemplateData` and `renderPageTemplate` on every answer. All 35 judged verdicts match. Call 25 is cut off, as recorded, and does not parse.
- **Repairs:** the retyped answers in `batch-6` equal the originals (whitespace aside). gemma's quiz and gpt-oss's comparison came back unchanged, as the note says.
- **Page content:** I read the data of every valid answer, and checked the rendered HTML for the two display claims (links shown as `github.com`, literal `**`). I did not view pages in a browser. I agree that gpt-oss had 2 acceptable of 10. For glm 2 of 10 is fair on the strict rule (suggestion 1). Past dates, Mondays and Saturdays given as Tuesdays, and made-up links do pass the validator. Every gemma date is right.
- **Cloudflare docs (read only):** list prices give 6.69 neurons for gemma's first call and about 86 for the proposed reservation. None of the three models is on the JSON mode list.

## Limits of the evidence

The note says there is one sample per request and that quality is the author's own reading. R-0028 states "no training; inputs and outputs are not retained" for Workers AI; the note leaves open whether that covers a model reported as `-external`, which is right. I found no explanation either.

Not verified: that `answers.json` is what Cloudflare returned, the account's own neuron total, and that no other calls were made.

## Re-check after the rebase onto #297

Still a pass. `git range-diff` shows the work commit unchanged (5fad765 is now e7b7c52); the only other difference is what #297 brought to `main`.

#297 changes the markup and CSS of the comparison template, not its schema or validator. I ran all the stored answers through the validator and renderer again on the new code: every verdict is the same, and only the two valid comparison pages (calls 22 and 24) render differently. The note quotes no comparison markup and its remarks on those pages are about their content, so nothing it states is affected.
