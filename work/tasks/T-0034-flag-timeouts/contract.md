---
id: T-0034
title: Stop short PostHog delays from switching updating off, and prove updating on the live site
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
---

## Objective
A flag lookup that takes a normal but slow time no longer reads as "off", and the next deploy's smoke really runs the update checks of T-0033.

## Rationale
T-0033 (#56) is live, but its deploy (run 48213793434) printed `smoke: revise: OFF, not checked`, so T-0033's criterion 11 is not met and updating is not rolled out. The flag `spectral-revise` is on for `e2e`. On 2026-12-09 the executive asked PostHog's public `/flags` endpoint the Worker's question 12 times for each of two flags: every answer was `true` without errors, in 132 to 243 ms with a new connection, from the founder's Mac. The Worker gives up after 300 ms, and the refused update took about 360 ms. A timeout is therefore the likely cause, but the log doesn't prove it. Real agents would get "switched off" in the same way.

## Relevant decisions
- R-0003 §3.5: flags fail closed. Any doubt about PostHog's answer is "off". This stays.
- R-0005 §10 Task B: the smoke passes with `OFF` so that PostHog being down can't undo a deploy. This stays.
- An update refused as "switched off" writes nothing (T-0033, criterion 9), so asking again is safe.
- AP-017: meaningful tests. FDN-027: no `setTimeout` or `setInterval` in product code; `AbortSignal.timeout` on a request is the existing pattern. FDN-008: the smoke is Bash.

## Scope
1. Raise the flag lookup's timeout from 300 ms to 1,000 ms, in code, tests and documents, including R-0003 §3.5. Keep the cache, and keep failures uncached.
2. **Smoke:** when an update step answers exactly "switched off", send the same request again, up to 5 attempts in all with a short pause. If the **first** update is still off after that, print `smoke: revise: OFF, not checked` and pass, as now. If a **later** step is still off, fail, as now. Every other answer is judged at once. Print the number of attempts when it is more than one.
3. **Why a lookup failed:** log one closed-set event when a flag lookup doesn't give a complete answer, with only the flag key and a reason from a fixed list (such as timeout, network, status, quota, errors, malformed, missing), through the existing log guard. No identifiers and no response text.
4. Wording: the README says that only later update requests ask for the flag again, not viewing or reading the history. R-0005 §3.3 step 1: a base beyond the page is refused at once, and only a page ahead of the base goes to the retry check.

## Non-goals
No change to who may do what, to the flag itself, to the cache time, or to `deploy.yml` and `deploy-guard`. No retries inside the Worker and no other provider.

## Threat model
In scope: a slow, failing or flapping PostHog, at any step of the smoke and for real requests. Out of scope: PostHog giving a wrong but complete answer.

## Acceptance criteria
1. An answer after 300 ms and before 1,000 ms is used. One after 1,000 ms, and every failure that reads as off today, still reads as off, and nothing is written.
2. With stubs, the smoke passes with all update checks run when "switched off" is answered up to 4 times at any one step. It prints `OFF` and passes when the first update is always off, and fails when a later step stays off. It never repeats a request for any other answer, and creates no extra version.
3. The log event appears for each kind of failure, can carry only the listed fields, and never appears for a complete answer.
4. The documents in scope are corrected.
5. `scripts/ci-local` passes and CI is green. After the merge, the deploy log shows that the update checks ran and passed. If it prints `OFF` again, stop and report, with what the new log event says if the executive can read it.

## Dependencies
None. The flag stays on for `e2e` only until criterion 5 is met; then the executive rolls it out.

## Reviewer definition of done
Try to get a write while the flag is off, a duplicate version from the repeated requests, a smoke that passes although updating is broken, or anything identifying into the log. Blocking: any of these, or an unmet criterion that can be met before the merge.

## Budget / stopping condition
One small PR, at most three review rounds. Merge only after the executive relays a passing verdict.

## Changes
none
