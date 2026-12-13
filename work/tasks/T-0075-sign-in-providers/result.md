---
task: T-0075
author: architect
---

## Summary

The report is `docs/research/R-0012-more-ways-to-sign-in.md` (260 lines; the contract aimed for under 220). It informs founder decisions and decides nothing. No product code, `infra/`, script or governance file changed. No account or resource was created and nothing was spent.

- **New charges a year, against $180:** Google **$0** (inferred; Google's pricing and help pages were blocked). Apple **$99** (read on Apple's programs page; that the membership is required for sign-in on the web is a search summary, not read). X **about $0.01 for each sign-in**, from credits bought in advance, about $1.20 a year for 10 people (a search summary of X's pricing page; the page was blocked). All three: about $100 a year. The recommendation, Google only for now: $0.
- **Recommendation:** Google first and alone. Apple costs 55% of the monthly budget for one button and locks people out if the membership lapses. X charges for every sign-in, so a stranger pressing the button spends the founder's credits.
- **Accounts:** an account gets one or more identities (a provider and that provider's unchanging identifier) in one add-only table, `identities`, filled from `accounts.github_id`. Linking happens only from a signed-in session, on a new Account page, with a cookie that binds the attempt to the session; never by email (R-0012 §3, §4).
- **Apple's `form_post` is avoided, not handled:** Apple requires it only when a name or email is asked for (read). Asking for nothing lets Apple answer with a `GET` like GitHub, so the `Origin` rule and the cookies stay as they are (§2).
- **Apple's expiring secret needs no renewal:** the Worker signs a five-minute one for each sign-in from the stored private key (§2).
- **Four founder decisions (P1 to P4)** and **six build tasks**; task 1 needs nothing from the founder, task 2 needs the Google console steps, tasks 5 and 6 need a payment and exist only if the founder chooses Apple or X (§7).

Confidence: high for today's code (cited at `1ad7b90`) and for Apple's protocol and set-up, which were read. Low for everything about X, and for Google's console, verification and branding rules: none of it could be read. The design does not depend on those facts; the costs and the founder's steps do.

## Acceptance criteria

1. **First lines say the new charges, per provider, with source or "could not be read"** → the table under the title, and the paragraph after it listing what must be confirmed before any payment.
2. **Set-up steps in order per provider, and what could block strangers** → R-0012 §2, under each provider: "Your steps, in order" and "What could block strangers".
3. **Separate or linked has a recommendation; the schema change is shown** → P3 in §1, §4; the migration in §3.
4. **Build tasks ordered with acceptance criteria; lint passes; nothing else changes** → §7; see "How to verify".

## How to verify

```sh
scripts/work-check lint
git diff --stat origin/main...HEAD   # R-0012, this file, and the contract
# spot-check citations:
sed -n '351,352p' workers/api/src/app.ts
sed -n '118p' workers/api/src/app.ts
sed -n '533,535p' workers/api/src/app.ts
sed -n '554p' workers/api/src/app.ts
sed -n '1024p' packages/core/src/capabilities.ts
sed -n '297p' workers/api/src/store.ts
```

## Limitations and follow-ups

- **Blocked in this session:** `support.google.com`, `developers.google.com`, `docs.x.com`, `developer.x.com`, `api.x.com` and `appleid.apple.com` do not resolve. Nothing of X's was read, and of Google's only its discovery document. Claims from search-engine summaries of those pages are marked "[search summary]" and are leads, not readings.
- **To confirm before any payment (R-0012 §9):** that a free Apple developer account cannot configure Sign in with Apple and that a website needs no published app (one sentence of Apple's says it does); X's price for one user read, its smallest credit purchase and that automatic top-up can be off; that a Google project used only for sign-in needs no billing account.
- **From memory, not read:** two points of standards (a `Lax` cookie on a cross-site `POST`; skipping the signature check on an ID token taken straight from the token endpoint). Task 2's review should confirm the second.
- Every outside page was read through a fetching tool that summarises; the quotations in the report are that tool's.
- The report is 40 lines over the length the contract aimed for.
- Tool steps used: about 45 of 80.

## Proposals

- Harness: a research task on sign-in providers needs the hosts above allowed in the session's network settings.
- `AGENTS.md`, code map: when task 1 of R-0012 merges, the row for the adapters could name the provider modules. I did not change the file.
