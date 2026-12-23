---
id: T-0245
title: "Follow-ups from the review of the abuse alert (T-0239)"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: standard
---

# T-0245: follow-ups from the review of T-0239

## Objective

T-0239 (signs of abuse shown on Access) passed review with suggestions worth taking before anyone but the founder uses the service. Read `work/tasks/T-0239-abuse-alert/verification.md` for each in the reviewer's words.

## Scope

1. **The count never slows a request.** Today the count's D1 write is awaited on the request path with no time limit: a 1,500 ms write made a request take 1,512 ms. Hand the write to `ctx.waitUntil` (or the equivalent already used in this Worker) so the answer does not wait for it. A failed write is still dropped silently. The thinning must still bound the writes: say in the result how the bound changes, if it does, now that a new isolate no longer waits for its first write.
2. **No false alarm from an agent that waits.** An agent waiting with `wait_for_state` checks every 30 s (`tasks/get`), about 500 requests in four hours, and its key can then show "far more than usual … Not you? Revoke it." Leave those checks out of the request count used for "unusual" (they still count toward rate-limit refusals).
3. **True wording.**
   - "Strangers" becomes "Callers with no valid key or sign-in" (or shorter words that are equally true): the founder's own expired agent tokens and ended sessions are counted there too. The card's explanation says so in one sentence.
   - "None in the days before" is shown only when it is true: not when the average rounds to 0, and not in a credential's first week, where the notice says there is no usual yet.
   - A notice beside a key or agent that is already revoked does not say "Revoke it".
4. **README.** `workers/api/README.md`, "Signs of abuse": the thresholds are untested guesses, not measured; the "about 1,100 rows" bound depends on how many isolates Cloudflare starts and on the Workers Free daily request limit, and is to be judged again before any plan change. Fix the comment in `packages/core/src/abuse.ts` that says the thresholds are argued in the README.
5. **The `wait.test.ts` comment** says what is true: each check of a waiting agent is its own request and now costs 7 rows, one of them the count.

Out of scope: new thresholds, email or any other way of telling the founder, automatic revoke, counting on the viewer, schema changes.

## Acceptance criteria

1. With the count's write slowed to 1,500 ms in a test, a request with a valid key answers without waiting for it, and the count is still written.
2. 600 `tasks/get` checks by one key in a day, with nothing else unusual, produce no "unusual" notice; 600 publishes do.
3. The three wording rules of item 3 each have a test in the workers project, and the Access screen shows the new words (one screenshot at 390 px, looked at).
4. Who sees which notice is unchanged, and T-0239's tests pass, changed only where this contract changes behaviour (say which).
5. `npm run check`, `npm run lint:react`, `scripts/deploy-guard`, the workers and smoke projects and the `access-account-react` browser test pass. No test is skipped or weakened.

## Budget / stopping condition

Stop and report if any item needs a migration, a new binding or product, or if moving the write off the request path would let the thinning be defeated so that a flood of requests could write many more rows than today.

Review rounds: 1
