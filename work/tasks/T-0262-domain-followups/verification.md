---
task: T-0262
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: d712a437be6f4fcd1e6af93161e817a71c2ef67b
verdict: pass
---

# T-0262 verification

All three follow-ups do what the contract asks. Nothing blocks.

## Suggestions

1. **Match our own name loosely in `find`.** The comparison is exact. If the only entry on a single page were our name in capitals or with a trailing dot, it would be read as "not there" and the place freed (both reproduced with the stand-in). We always send the name in lower case without a dot, so Cloudflare would have to respell it; the comparison was the same in T-0260. It does not block: no real answer is known to do this, and a new place still needs Cloudflare's own count below 50. Lower-casing the entry and dropping one trailing dot, as `sameName` does for DNS, closes it.
2. **Refuse a page count that contradicts itself.** `total_pages: -1`, and `total_pages: 0` with entries on the page, are also believed. No real API should answer so. Accepting only 1, or 0 with an empty page, would be stricter.

## Checked

- **The list.** These keep the place: `total_pages` missing, `null`, a string or 2; no `result_info`, or a `null` one; 1,000 and 1,001 entries; a `result` that is not a list; `success` false or absent. These free it, rightly: an empty page with `total_pages` 0, and 999 other names on one page with a larger `total_count`.
- **A lost create**, with `total_count` as the zone's total: recorded when it arrived, freed when it did not; "Check again" and Remove finish (the worker's tests, read and run).
- **The boundary test** fails when the empty-answer rule applies to every state, and when it applies to every state but `waiting`.
- **The removal.** The worker's forced-order test holds. The delete needs the row's id, the state `removing` and the Cloudflare id, each checked in the store. When another account takes the name over while the old row's delete is on its way, the new owner's row keeps its place; the hostname itself is deleted, and the new claim creates it again and goes live, with one place and one hostname. The path for a row not found by name is unchanged.
- **The stand-in.** It now pages by `per_page` and answers `total_count` for the whole zone, which is stricter than before. One existing line changed in the tests: the number of entries in the paging cases follows the case's `count`, as `result.md` says. For the first case it is still 20. No assertion changed.
- **Docs.** `workers/api/README.md` and `infra/MANUAL.md` say the new rule.

**Mutations** (78 domain tests): full page believed, 1 fails; missing paging believed, 2; `cf_id` condition always true, 1; empty DNS answer tolerated for every state, 1; for every state but `waiting`, 1.

**Runs** in a clean clone with the lockfile's versions: `npm run check` and `npm run lint:react` pass; workers 2006, view 517, smoke 55; `scripts/deploy-guard` ok; the domain and short-name browser tests 3, which the worker could not run. My tests: 20, of which 16 pass; the 4 that fail are the two suggestions.

## Not checked

No call was made to Cloudflare or a resolver. D4 must still see what the list answers for a name that is not there while another hostname exists: `total_pages` must be a number, 0 or 1. If it is missing, places stay taken (fails closed). The rest of the D4 list is in T-0260's verification. The whole browser suite and the guard's own test suite were not run; neither script nor its tests changed.
