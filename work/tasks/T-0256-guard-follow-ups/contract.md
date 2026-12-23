---
id: T-0256
title: "Deploy guard: no log export, a date floor; small follow-ups from today's reviews"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-017, AP-025]
risk: boundary
---

# T-0256: deploy guard — no log export, a compatibility-date floor; small follow-ups

## Objective

Close what the reviews of T-0247, T-0251, T-0252, T-0254 and T-0255 left as suggestions, before the in-app agent's model call (B3) is built. The one that matters: `node:diagnostics_channel` messages go around the log guard to a Tail Worker, and the Agents SDK publishes events that way. No Tail Worker exists; the deploy guard should make sure none can be added, nor any other export of a Worker's logs, without a reviewed change to the guard itself.

## Scope

1. `scripts/deploy-guard` (+ `scripts/deploy-guard.test.sh`), for both Workers' configs, at the top level and under `env.*`:
   - refuse `tail_consumers`, `streaming_tail_consumers` and `logpush` (any value but absent or, for `logpush`, `false`);
   - refuse `unsafe` (T-0251's review: `unsafe.bindings` is accepted today);
   - `compatibility_date` must be present, a date, and not earlier than `2026-08-04` (the date Node compatibility is on by default, which the log-guard tests and the Agents SDK rely on); refuse a different date under `env.*`;
   - read the `observability` settings both configs have today and say in the result what they send where (Workers Logs only, or anything further). Do not change them; if the guard does not pin them, pin them to what they are.
   Follow the style of the existing rules. Each new rule gets its failing case in the test.
2. `workers/view/test/log-guard-builtins.test.mjs` hardcodes `2026-11-01`: read the date from the real configs instead, so the test runs under whatever date production has.
3. `infra/MANUAL.md`:
   - "Durable Objects": the first deploy of the class (#309) succeeded with the existing deploy token, so no extra permission was needed (remove or reword any sentence that says this is unknown); keep what to do if a future class is refused.
   - the DNS wording from T-0254's review: "never the `AAAA`" → never the `AAAA` at `speck.page` itself; name the infra run's apply log as the first place to read a new record's id.
   - one short paragraph: logs must not be exported (Tail Workers, Logpush) without a decision, because `node:diagnostics_channel` goes around the log guard; the deploy guard refuses them.
4. `workers/api/test/` (workers project): one test that the owner's line of T-0252 ("Visitors can't change this page's data…") is shown for the manage role only and **not** to a person with the edit role. If that rule lives only in React, put the check where the role decision is made (the `/_api/` answer the screen reads) and say so; do not add a browser test for it.
5. The list template (`workers/api/src/templates/list.ts` or where it lives) and `workers/api/README.md`: correct the claim that a tick follows its item across a revision: items whose words are not Latin letters or digits, or that share a long prefix, are numbered by position. Wording only; no behaviour change.

Out of scope: batching the list's slot writes (its own task); any Worker behaviour; `AGENTS.md` (the executive proposes that separately).

## Acceptance criteria

1. `scripts/deploy-guard` passes on the repository as it is; each of these, added to a scratch copy of a config, is refused with a message that names it: `tail_consumers`, `streaming_tail_consumers`, `logpush: true`, `unsafe`, a `compatibility_date` of `2026-08-03`, a missing date, a date under `env`. `bash scripts/deploy-guard.test.sh` passes with the new cases and no existing case changed.
2. `npx wrangler deploy --dry-run` (lockfile's wrangler; never a real deploy) still accepts both configs.
3. The view, workers and smoke projects, `npm run check` and `npm run lint:react` pass; the built-ins test passes reading the date from the configs.
4. `scripts/infra-guard` passes (MANUAL is an infra file: an infra run follows the merge and must show no change).
5. `result.md` says what `observability` sends where, with the documentation read today, marked verified or not.

## Threat model

- **Logs.** The log guard keeps keys, tokens and session values out of logs. An exported log stream, or a Tail Worker, is a second place they could land, and one path (`diagnostics_channel`) the guard does not cover. This task closes the config route to it.
- **The guard itself.** A rule that is too loose protects nothing; one that is too strict blocks the next deploy. Each rule is tested both ways.
- No Worker code or config changes, so the three boundaries are untouched.

## Budget / stopping condition

Stop and report if either config today already has a setting the new rules would refuse, or if `observability` turns out to send logs anywhere beyond Workers Logs.

Review rounds: 2
