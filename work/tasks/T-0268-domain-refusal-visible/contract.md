---
id: T-0268
title: "Custom domains: say why Cloudflare refused, and drop a stale record message"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017]
risk: standard
---

# T-0268: a refused Cloudflare call must be diagnosable

## Objective

On the founder's first real connection (2026-12-24) **Check again** answered "the certificate service did not answer just now. Please try again in a moment." every time, while the card still showed the earlier record problem ("This name answers with an address and no CNAME record…"). What is known:

- The record check passed on that click (the Cloudflare step is only reached when it does), so the record message on the card was stale.
- Cloudflare's own answers, read by the executive with a separate read-only connection, have the shapes the client expects (`quota.result.used` is a number; the list's `result_info.total_pages` is `0` for an empty list), and no custom hostname exists: the failing call is the first one made with the Worker's token (`quotaUsed`, then `create`).
- So the likely cause is the token (its permission or its stored value), but nothing records what Cloudflare said: `ask()` in `workers/api/src/domains.ts` throws a bare error, and the capability turns every failure into the same words.

## Scope

1. **A log line for every Cloudflare custom-hostnames call that is not a success** (and for a thrown fetch or a timeout): the operation's name (`quota`, `create`, `get`, `find`, `recheck`, `remove`), the HTTP status, and Cloudflare's numeric error codes (at most five). Numbers and fixed words only: never the token, the hostname, the response's message text, the account or a person. Use the existing log path and its guard (`packages/core/src/log-guard.ts`, the log classes); add a class if needed. The same for the DNS-over-HTTPS reader: its status only.
2. **Words the person can act on.** When Cloudflare answers 401 or 403, the card says the service is not set up correctly yet and that the operator has been told nothing is wrong with their record (plain words, your wording; no mention of tokens). Other failures keep today's "did not answer just now" words. The capability decides this (AP-009); the client reports a kind (`refused` for 401/403, `silent` otherwise), not a message.
3. **No stale record message.** When a check finds the record correct but the Cloudflare step fails, the stored record problem is cleared (the card must not keep telling the person to fix a record that is right). Do not free or take a place under the cap in that path, and do not change the state machine otherwise: decide the smallest change (for example a state reason of "record found; waiting for the certificate service") and say what you chose.
4. Tests in the workers project with the existing stand-ins: a 403 from the stand-in on `quota` and on `create` gives the new words, logs one line each with the status and codes and nothing else, takes no place and frees none; a 500 gives the old words; a passing record check followed by a refusal leaves no record problem on the card. No test calls Cloudflare or a real resolver.
5. `workers/api/README.md` (the domain section: the log line and how to read it) and `infra/MANUAL.md` "Going live (D4)": record that the hostnames token has **no expiry** (founder, 2026-12-24), and add under step 6: "If Check again says the service is not set up: Workers Logs, the `domain_cloudflare` line (or the name you gave it) shows the status; 403 means the token's permission or scope, 401 its value."

Out of scope: changing the token, any call to Cloudflare from here, retry logic, the cron's request budget.

## Acceptance criteria

1. The tests in scope 4 pass and fail against the obvious mutations (no log; the old words for a 403; the stale reason kept).
2. The log guard's tests still pass and the new line cannot carry a hostname, token or message text (a test feeds a stand-in answer whose error message holds a hostname and a token-like string and asserts neither is logged).
3. `npm run check`, `npx vitest run --project workers`, `scripts/deploy-guard` and its test pass; no existing assertion changed except strings this task changes (list them).

## Budget / stopping condition

Stop and report if logging the status needs a change to the log guard's rules, or if clearing the stale reason cannot be done without changing how a place is reserved.

Review rounds: 2
