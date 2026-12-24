---
id: T-0262
title: "Custom domains: three follow-ups from the D3 review, before going live"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017, AP-025]
risk: boundary
---

# T-0262: three follow-ups from the D3 review, before going live

## Objective

T-0260 (custom domains D3) passed review with three suggestions to settle before the founder's go-live steps (D4). Read `work/tasks/T-0260-connect-domain/verification.md` (round 2, "Suggestions") and `result.md` first.

## Scope

1. **A lost create must not stay stuck.** `find` in `workers/api/src/domains.ts` believes a missing name only if `total_count` equals the number returned. Cloudflare's API page describes `total_count` as the total "without any search parameters"; if that is literal, a missing name is never believed once a second hostname exists, and the place is never freed. Ask with `per_page=1000` (check the documented maximum for this endpoint today and use it), and believe "not there" when the answer says `total_pages` is at most 1 **and** the page returned is not full (fewer entries than `per_page`), ignoring `total_count`. An answer without paging info, or a full page, still throws (keeps the place). No returned entry may be ours.
2. **The ownership boundary gets its missing test.** A `waiting` claim whose DNS answer is empty (`Status: 0`, no `Answer`) must become `failed` and create nothing at Cloudflare. The code is right today; the test must fail if the "empty answer is tolerated" rule were applied to any state but `live`.
3. **The removal race when the row had an id.** The delete of a removed row whose Cloudflare id was known adds `cf_id = <that id>` to its condition, so a row taken over or re-created in between is not deleted. Add a forced-order test.

Out of scope: anything else in domains; the go-live steps; the limit on places per account.

## Acceptance criteria

1. With the stand-in answering `total_count` as the zone's total (larger than the filtered result): a lost create is found when it exists, and freed by the cron when it does not; "Check again" and Remove both finish. With 1,000 or more entries on the page, or no paging info, the place is kept.
2. The new test of scope 2 fails under the mutation named there and passes on the code.
3. The forced-order test of scope 3 fails without the added condition and passes with it.
4. The workers project, `npm run check`, `scripts/deploy-guard` pass. No existing assertion changed except those the reviewer's suggestion 1 makes wrong, each named in `result.md`.

## Threat model

- **Charges (AP-025).** Every change must still fail closed: an answer that is not a definite "not there" keeps the place under the cap of 50. Loosening `total_count` must not let an incomplete list free a place: the page must be the only page and not full.
- **What the viewer serves.** No claim reaches `issuing` without an exact CNAME match.
- No test, local run or smoke calls Cloudflare or a resolver.

## Budget / stopping condition

Stop and report if Cloudflare's documentation for the list endpoint contradicts the paging fields assumed here.

Review rounds: 2
