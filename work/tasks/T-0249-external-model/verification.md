---
task: T-0249
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: 59f9c93a1b6642022c1a5b34f1580a784336e0f8
verdict: pass
---

# Verification of T-0249

## Blocking findings

None. Every deciding quotation I could read is on its page and means what the note says. The counts are right. The note does not state a meaning for `-external` as fact.

## Suggestions (none needs another round)

1. **Correct the draft email's first sentence before it is sent.** It says "We call ... through the Workers AI binding. Most responses name ... `-external`". Our 11 of 12 came through the REST API (R-0029, and the note's own §3); we have no binding call yet. Say "through the REST API, and plan to use the binding". The rest of the draft is clear, asks what is unknown, and holds nothing private.
2. **The app sentence is slightly stronger than the sources.** "Run by Cloudflare" is the very point that is unverified for gemma's `-external` path, and the terms say "by or on behalf of Cloudflare". "It may scan" leaves out that model providers may scan too. The "does not keep it" part has legal exceptions. The note marks the sentence proposed and says not to show it as settled before an answer, so it does not mislead now. Reword it once Cloudflare answers.
3. **Open choice 2 should repeat that limit.** It offers "A (gemma, with the sentence)" for the case of no answer, while §4 says the sentence should not then be shown as settled. Option A would need a sentence that says this is not confirmed.
4. **Add the catalogue's other label.** Cloudflare labels some models "Third-party" (for example `z-ai/glm-5.3-flash`, "served via Blackbox AI", at CF/ai/models/z-ai/glm-5.3-flash/), and lists their providers. All three of ours carry "Cloudflare-hosted" instead. This supports the documented reading, but does not settle the suffix.
5. **Add storage exceptions to the "Kept" row.** S9 also says content may be stored when AI Gateway logging or caching, or the batch feature, is used. Leave these off for the promise to hold.
6. Small points: the S10 quotation is the end of a longer sentence ("but I could not find ..."); the sub-processor list is dated 2025-10-01, before this model was added, so its age is worth a word; many of call 22's extra fields are present but empty (`metrics` and `service_tier` are null).

## What I checked

**Read again today as full page text, quotations matched by script:**

- S5 (terms, last updated 2026-12-14): the data processing, third-party infrastructure, scanning and Third-Party Products sentences, word for word. The routing sentence covers features "that select a model or provider for you", as the note says.
- S9 (data usage): the retention, no-training and legal-exception sentences, word for word. It does not mention scanning by model providers.
- S2, S3, S4: each shows "Cloudflare-hosted" and "Zero data retention". S1 shows "Cloudflare-hosted" for all three in its visible text; the retention label is in the page's data.
- S6: CoreWeave, Inc. (United States) and Nebius BV (England), both for Workers AI.
- S7, S8 (Regional Services not supported), S12 (§4.2 and §4.4, thirty days), S18 (the address), S19 (Free plan: billing, account and registrar cases only).
- S13, S14 and the full Workers AI and AI Gateway documentation text files: no model name ending in `-external`.

**Read only through a tool that summarises and quotes briefly** (GitHub refused a direct fetch):

- S10: open, opened 2026-11-10, two later comments, no reply from Cloudflare staff; the quoted words are there.
- S11: open, opened 2026-11-22, "directly through the native AI binding", the suffix in its results; one comment, by the reporter.
- S15: 47 of 56 responses with the suffix, dated 2026-12-20.

**Not verified by me:** the two Cloudflare Community threads (S16). The forum returned 403. A search confirmed their titles, and its summary mentioned no Cloudflare reply; that is not a reading of the threads.

**Counts, recomputed from `answers.json` (36 answers):** gemma 1 plain and 11 `-external`; glm 12 plain; gpt-oss 12 plain. The plain gemma answer is call 22, with the extra fields the note lists and `stop_reason` 106; its field names are the same as in all 12 glm answers. Its time, tokens and neurons match `calls.csv`. The quality numbers in §4 match R-0029 and `totals.json`.

**Marking:** claims are marked; both readings of "external" are marked not verified; the recommendation, the sentence and the choices are marked proposed. The unknown list covers what the sources leave open.

**Repository:** `scripts/work-check lint` passes, and the diff touches only the note and the task folder. I made no call to Workers AI, any model API or any metered API, and changed nothing in any account.

**Re-confirmed after a rebase (2026-12-23):** I reviewed the note at 94d191a571db0f71523c8ad14e8199cf91459a83. `git range-diff` shows the rebased contract and note commits are unchanged in content, so `reviewed_head` now names the rebased note commit.
