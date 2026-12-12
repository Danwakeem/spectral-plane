---
task: T-0059
author: architect
---

## Summary

The report is `docs/research/R-0010-sign-in-and-my-pages.md`. It informs founder decisions and decides nothing. No product code, script, infrastructure or governance file changed, and no cloud resource or account was created, changed or read.

- **What stops a second person today:** a key exists only as a hand-added Worker secret (`packages/core/src/auth.ts:57-73`); every key may act on every page except `e2e`'s (`packages/core/src/capabilities.ts:137`); nothing lists pages, and a link is shown once and never stored (`packages/core/src/capabilities.ts:50-51`).
- **Recommended design:** accounts own pages; a person signs in with GitHub through an invitation link and makes their own keys, which they paste into Claude Code or a Claude app's custom connector; sign-in and "my pages" are plain server-made HTML on a new host, `app.speck.page`, served by the API Worker, away from the host that serves strangers' pages. Today's keys stay as "house keys" that act as the founder's account; `e2e` stays apart. OAuth for agents (needed for ChatGPT and for Claude teams) and private pages come later.
- **Twelve founder decisions (S1 to S12)**, each with options, a recommendation and a reply to type.
- **Seven build tasks in order.** Tasks 1 to 3 need no founder set-up, and after task 3 the founder can already hand a friend a key that touches only that friend's pages. Task 1 (`list_artifacts`) is written out fully.
- **New charges: none. New resources, each named as the founder's (AP-025):** one Custom Domain and its DNS record on Cloudflare, one GitHub OAuth App, two Worker secrets. Email sign-in would be $5 a month if the account is on Workers Free; OAuth with Cloudflare's library would need a KV namespace.

Confidence: high for the description of today's code (cited to file and line at `beb3353`) and for what Claude Code and the Claude apps need (read in their documentation). Medium for the browser-security reasoning in the threat model, which is from the standards as I know them and not read in this session. Low for anything about ChatGPT, GitHub's OAuth details and Google: those sites were blocked.

## Acceptance criteria

1. **Walk-through, arriving to seeing the page in "my pages", nothing per person** → R-0010 §3, eight numbered steps; per person the founder sends an invitation link, and §3 says how links are made; the one-time set-up is §8.
2. **Decisions with options, recommendation and reply; nothing presented as decided; every new charge or resource named** → §1 (S1 to S12), which the summary introduces with "Nothing here is decided"; charges and resources in §0, S3, S12, §4.3, §8 and §10.
3. **Today's code cited to file and line; outside claims marked read or inferred with source** → §2 and inline citations; `[read: …]` and `[inferred]` marks in §4, §5, §7, §8; sources in §11; what was not read in §12.
4. **Build tasks ordered; the first ready to be a contract** → §9; task 1 gives the files, input, answer, who sees what, five acceptance criteria and its threat model.
5. **`scripts/work-check lint` passes** → run after writing; output under "How to verify".

## How to verify

```sh
scripts/work-check lint
git diff --stat main...HEAD        # only docs/research/R-0010-…, this file, and the status line of contract.md
# spot-check citations, for example:
sed -n '133,137p' packages/core/src/capabilities.ts
sed -n '15,18p' workers/api/src/context.ts
sed -n '9,18p' workers/view/src/header-constants.ts
sed -n '343,345p;478,479p' scripts/infra-gate
```

## Limitations and follow-ups

- **Four documentation hosts were blocked in this session:** `modelcontextprotocol.io`, `docs.github.com`, `developers.openai.com`, `support.google.com`. The MCP authorization specification was therefore not read; §4.3 gives Claude's own documented requirements instead. GitHub's PKCE support and ChatGPT's sign-in choices are from search summaries only. Google's rules were not read at all. To read them, those hosts must be allowed in the session's network settings.
- **Not verified, each with the task that settles it (R-0010 §12):** that requests from Claude's connectors carry no `Origin` or `Sec-Fetch-Site` header (task 2, acceptance 6); which Workers plan the account is on; that a Custom Domain is free and that `scripts/infra-gate` accepts its extra DNS record (task 4); cookie and sandbox behaviour (browser tests in tasks 4 and 5).
- The contract's scope named R-0003 §1 for "what increment 3 was meant to be". §1 mentions increment 3 only as "Re-minting links is increment 3 (guest links)" (`docs/research/R-0003-init003-increment1-design.md:183`); the report's decision S9 covers the link question, and I read no other section for it.
- Tool steps used: about 35 of 80.

## Proposals

- **An open question for the founder, outside the listed decisions:** where a report about a harmful page should go. `speck.page` receives no mail (R-0010 §7).
- **Before inviting people the founder doesn't know:** a way to delete an account and its data on request, and one sentence on the sign-in page saying what is stored. Not designed here.
- **`AGENTS.md`, "What matters now"** names three security boundaries. If sign-in is built, it is a fourth; I propose adding it there when task 4 merges (I did not change the file).
- **Harness:** the cloud session could not reach four public documentation hosts. A research task that must read them needs them allowed first.
