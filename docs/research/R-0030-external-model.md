---
id: R-0030
task: T-0249
title: What the "-external" model name means for our users' words
author: worker
date: 2026-12-23
revision: 1
status: findings and recommendation (recommendations are proposals, not decisions)
aps: [AP-003, AP-017, AP-025]
---

# R-0030 What the `-external` model name means for our users' words

Asked by the founder (FDN-121). Marks: **[verified Sn]** read on 2026-12-23 in source Sn; **[not verified]** no source settles it; **[proposed]** a recommendation. No call was made to Workers AI, to any model or to any paid or metered API, and nothing in the Cloudflare account was read or changed. The evidence about answers is the saved trial of R-0029.

## Decisions

None yet.

## 0. In short

- **Documented:** Cloudflare's catalogue labels all three models "Cloudflare-hosted" and "Zero data retention" [verified S1, S2, S3, S4]. Its terms put such models under its Data Processing Addendum, and it says it does not train on the content or keep it after answering, with exceptions (§1).
- **"Its" servers may be a subcontractor's.** The terms say "operated by or on behalf of Cloudflare" [verified S5], and the sub-processor list names CoreWeave (United States) and Nebius (England) for Workers AI [verified S6]. Which one runs which model is stated nowhere I read.
- **`-external` is not explained anywhere I found.** Others have seen it too, through the binding, and a request to Cloudflare to document it was open with no answer [verified S10, S11]. That it sends words to another company, or that it does not, is **[not verified]**.
- **So R-0028's "no training, not retained" is Cloudflare's promise for the model we name. Nothing I read says whether the path that answers as `-external` is that model under those terms.**
- **[proposed]** Keep gemma as the choice, have the founder send the question in §5, and send no outside user's words to it until Cloudflare answers.

## 1. Where the words go

### What holds for all three, as documented

| Question | What Cloudflare says | Mark |
| --- | --- | --- |
| Who processes them | Cloudflare, on infrastructure "operated by or on behalf of Cloudflare"; the model's maker is not sent them by any statement I read, but see scanning below | [verified S5] |
| Where | "Cloudflare's global network"; no country is promised, and Regional Services (the choice of region) does not cover Workers AI | [verified S7, S8] |
| Subcontractors | CoreWeave, Inc. (United States) and Nebius BV (England), listed for Workers AI | [verified S6] |
| Kept | Not after the answer, for ordinary inference; exceptions for law and agreements; operational metadata without the content is kept | [verified S9] |
| Trained on | Not by Cloudflare | [verified S9] |
| Checked | Cloudflare **and model providers** may scan inputs and outputs automatically and refuse requests | [verified S5] |

The deciding sentences:

- "Customer Content processed by the AI Platform on infrastructure operated by or on behalf of Cloudflare is subject to the Data Processing Addendum. This includes processing of Inputs and Outputs using Cloudflare-hosted models on Workers AI" (S5, terms last updated 2026-12-14).
- "Certain models and features run on third-party infrastructure, as described in the developer documents. When a request is sent to such a third-party provider, you direct Cloudflare to send the relevant Customer Content to that provider, and the Cloudflare Data Processing Addendum and, if applicable, the Information Security Exhibit do not apply to the provider's processing." (S5)
- "For standard inference requests that do not invoke a stateful feature, Cloudflare does not retain inputs or outputs after they are no longer needed to process the request and deliver the response, subject to the limited exceptions below." and "Cloudflare does not use Customer Content processed by Workers AI to train AI models." (S9)
- "To the extent Cloudflare must analyze or retain Customer Content to fulfill our legal obligations or commitments [...] such Customer Content is not used to train AI models or improve Cloudflare or third-party products or services." (S9)
- "Cloudflare and model providers may use automated tools to scan Inputs and Outputs for fraud, abuse, security threats, and violations of the Agreement and any other applicable terms, and may refuse requests on that basis." (S5)
- "Other than Cloudflare Models, the machine learning models [...] constitute Third-Party Products, whether they run on Cloudflare's or a third party's infrastructure" (S5). All three are another maker's models, so the maker's licence applies too.
- A sub-processor must be bound by terms "no less protective of Personal Data than those imposed on Cloudflare in this DPA", and new ones are listed at least 30 days before they start (S12, §4.2 and §4.4).

How a model provider would scan a model Cloudflare hosts is not said **[not verified]**. The data usage page (S9) does not mention scanning at all; the terms do.

### Model by model

| Model | Catalogue label | Trial answers with another name | What is documented | What is not known |
| --- | --- | --- | --- | --- |
| `@cf/google/gemma-4-26b-a4b-it` | Cloudflare-hosted, zero data retention [verified S1, S2] | 11 of 12 `-external` | the table above, for the catalogue model | whether the `-external` path is that hosting, under those terms **[not verified]** |
| `@cf/zai-org/glm-4.7-flash` | Cloudflare-hosted, zero data retention [verified S1, S3] | 0 of 12 | the table above | whose GPUs run it **[not verified]** |
| `@cf/openai/gpt-oss-20b` | Cloudflare-hosted, zero data retention [verified S1, S4] | 0 of 12 | the table above | whose GPUs run it **[not verified]** |

A plain model name does not show that Cloudflare's own machines ran it: the two sub-processors are listed for Workers AI as a whole.

## 2. What `-external` could be, and what is known

- The model page, the catalogue, the data usage page, the pricing page, the changelog and the terms do not contain an explanation of the suffix [verified S1, S2, S5, S9, S13, S14]. That no page anywhere does is **[not verified]**: I searched, and read what the search found.
- An issue on Cloudflare's documentation repository, opened 2026-11-10, reports it, says "I could not find documentation for this exact suffix.", and asks whether the same data processing commitments apply. It was open; two later comments ask the same, one reporting its own sighting; no answer from Cloudflare was on the page [verified S10].
- A second report, opened 2026-11-22 on Cloudflare's SDK repository, shows it on calls made "directly through the native AI binding"; it was open with no maintainer's explanation [verified S11]. A blog post of 2026-12-20 counts it on 47 of 56 answers through `env.AI.run` [verified S15]. So it is not only the REST route our trial used. These are users' reports, not Cloudflare's statements.
- A web search also listed two Cloudflare Community threads on the suffix. The forum refused to serve them to me, so their content, and whether staff have answered, is **[not verified]** [S16].
- The terms allow routing by "model aliases" and provider fallback to "Cloudflare or a third-party provider" [verified S5]. Whether `-external` is such a route is **[not verified]**; we name one model and turn on no routing feature, and nothing I read says a plain `@cf/` call is routed this way.
- Reading "external" as "outside Cloudflare" is a guess from a word. So is reading it as "an internal serving alias". **[not verified]** both.

The sources also pull two ways: the catalogue says "Cloudflare-hosted" [S2], while the answer names a model the catalogue does not list. They do not contradict each other outright, because neither mentions the other.

## 3. What our own records show

From `work/tasks/T-0241-model-trial/answers.json` (36 answers, REST through the Cloudflare connector) [verified S17]:

| Model asked for | Answers | Named the same | Named `...-external` |
| --- | --- | --- | --- |
| gemma-4-26b-a4b-it | 12 | 1 | 11 |
| glm-4.7-flash | 12 | 12 | 0 |
| gpt-oss-20b | 12 | 12 | 0 |

The one gemma answer with the plain name (call 22, the comparison request) differs in **shape**:

- The 11 `-external` answers have only `choices`, `created`, `model`, `object`, `usage`.
- Call 22 also has `service_tier`, `metrics`, `prompt_token_ids`, `prompt_logprobs`, `prompt_text`, `kv_transfer_params`, `ec_transfer_params`, and in the choice `stop_reason` (106), `token_ids` and `routed_experts`. Every glm answer has these same fields; gpt-oss answers, which use another response format, have several of them.
- Time and cost do not differ: call 22 took 7.45 s for 334 output tokens (about 44 a second); the other gemma answers ran at about 26 to 50 a second. Neurons match the list price in both cases.

**Reading [not verified]:** two different serving setups answer under one model name, and the `-external` one is the usual one. The shape says nothing about who owns the machines. Response headers were not saved and response ids were removed, so the records cannot say more.

## 4. What this changes, and the options

**R-0028.** Its line "No training; inputs and outputs are not retained for ordinary inference" still matches the data usage page [verified S9]. **Proposed additions** (R-0028 is not edited here): (a) Cloudflare and model providers may scan content automatically and refuse requests; (b) legal exceptions and content-free metadata; (c) Workers AI has listed sub-processors, and no region choice; (d) gemma's usual answer is named `-external`, unexplained. **R-0029 §6** can point here.

If the `-external` path turned out to be a "third-party provider" in the terms' sense, the DPA would not cover its processing and its own retention and training terms would apply [verified S5]; R-0028's line would then not cover gemma. Nothing shows that this is so.

| Option | Words go to an unexplained path? | Cost in R-0029's numbers | Other cost |
| --- | --- | --- | --- |
| A. gemma now; say in the app where words go | yes | none: 8 of 10 acceptable, 9 of 10 valid, 21.05 neurons a page | we would tell people Cloudflare's promise without knowing it covers this path |
| B. glm | no marker seen; same documented terms | 2 of 10 acceptable (10 of 10 valid, 20.30 neurons): more wrong dates and made-up links | guards in code matter more |
| C. gpt-oss | no marker seen | 2 of 10 acceptable, 8 of 10 valid, 28.12 neurons | weakest |
| D. gemma, and ask Cloudflare before outside users | not until answered | none, if answered in time | the founder sends one message; no date for a reply |

Refusing `-external` answers in code would not help: the words have been sent before the name comes back.

**[proposed] D.** We have no outside users yet, so asking costs little, and switching to glm gives up most of the quality for a risk not shown to exist. Build against gemma; the founder's own words are theirs to send. If there is no answer by the time another person is to be invited, choose then between A and B.

**[proposed] The sentence the app shows**, true for any of the three as documented (the first half assumes chats are saved, as R-0028 proposes):

> What you type is saved with your chat here and sent to an AI model run by Cloudflare, which says it does not keep it or train on it, though it may scan it automatically for abuse.

With option A, before an answer, it should not be shown to outside users as settled.

## 5. What stays unknown, and the cheapest next step

Unknown: what `-external` is; who owns the machines behind it and in which country; whether the DPA, zero data retention and no training cover it; how a model provider would scan; what the two forum threads say.

**Cheapest next step (founder, free): one email to `privacyquestions@cloudflare.com`,** the address the privacy policy gives for questions about safeguards [verified S18]. A Free plan cannot open a technical support case (only billing, account and registrar) [verified S19]; Discord, the forum and the issue in S10 are the other free routes. Draft:

> We call `@cf/google/gemma-4-26b-a4b-it` through the Workers AI binding. Most responses name the model `@cf/google/gemma-4-26b-a4b-it-external` (see cloudflare-docs issue #35098). 1. What does `-external` mean? 2. Is that inference run on infrastructure operated by or on behalf of Cloudflare, or by a third-party provider in the sense of the Developer Platform terms? Which company, in which country? 3. Do the Workers AI data usage commitments (no retention, no training) and the DPA apply to it unchanged? 4. Do any model providers receive or scan our inputs and outputs?

## Open choices for the founder

1. **Ask Cloudflare and hold outside users' words from gemma until it answers (D)?** **Yes** [proposed].
2. **If no answer when you want to invite someone:** A (gemma, with the sentence) or B (glm)? Decide then [proposed].

## Sources (read 2026-12-23)

`CF/` is `https://developers.cloudflare.com/`. S1 to S9, S12 to S14, S18 and S19 were read as page text; S10, S11 and S15 through a fetch tool that summarises and quotes short passages.

| # | Source |
| --- | --- |
| S1 | CF/ai/models/ (the catalogue) |
| S2 | CF/workers-ai/models/gemma-4-26b-a4b-it/ |
| S3 | CF/workers-ai/models/glm-4.7-flash/ |
| S4 | CF/workers-ai/models/gpt-oss-20b/ |
| S5 | https://www.cloudflare.com/service-specific-terms-developer-platform/ (last updated 2026-12-14) |
| S6 | https://www.cloudflare.com/gdpr/subprocessors/cloudflare-services/ (last updated 2025-10-01) |
| S7 | CF/workers-ai/ |
| S8 | CF/data-localization/compatibility/ (Workers AI: Regional Services not supported) |
| S9 | CF/workers-ai/platform/data-usage/ |
| S10 | https://github.com/cloudflare/cloudflare-docs/issues/35098 |
| S11 | https://github.com/cloudflare/ai/issues/695 |
| S12 | https://www.cloudflare.com/cloudflare-customer-dpa/ (version 6.4, effective 2026-04-03) |
| S13 | CF/workers-ai/platform/pricing/ |
| S14 | CF/changelog/product/workers-ai/ and CF/workers-ai/changelog/ |
| S15 | https://dev.to/jota_kit/sentry-showed-my-gemma-agent-thinking-itself-out-of-room-and-gluing-two-tool-calls-into-one-ee6 |
| S16 | Search result titles only, not read: community.cloudflare.com threads 979477 and 972585 |
| S17 | `work/tasks/T-0241-model-trial/answers.json` in this repository |
| S18 | https://www.cloudflare.com/privacypolicy/ |
| S19 | CF/support/contacting-cloudflare-support/ |
