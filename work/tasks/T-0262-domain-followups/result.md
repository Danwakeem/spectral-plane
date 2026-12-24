# T-0262 result: three follow-ups from the D3 review

All three are done, with stand-ins only. No call reached Cloudflare or a resolver.

## What changed

1. **A lost create** (`workers/api/src/domains.ts`, `find`): the list is asked with `per_page=1000`. A name is "not there" only if no returned entry is it, `result_info.total_pages` is a number of at most 1, and fewer than 1,000 entries came back. `total_count` is no longer read. Anything else throws and keeps the place.
2. **The ownership boundary:** one test, no code change. A `waiting` claim, the `failed` one it becomes and an `issuing` one all become or stay `failed` on an empty DNS answer; the first two create nothing.
3. **The removal race:** `deleteRemovedDomain` takes an optional `cfId`; `releaseRemoved` passes the row's id when it had one, and the delete then needs `cf_id` to be that id. A row found by name (it had no id) is deleted as before.

Also: the stand-in's list now answers `total_count` as the zone's total and pages by `per_page`; `workers/api/README.md` ("The cap") and the list row of `infra/MANUAL.md` ("Shapes D4 must check") say the new rule.

## What the documentation says (read 2026-12-24)

<https://developers.cloudflare.com/api/resources/custom_hostnames/methods/list/>, read through a page fetcher that quotes it:

- `per_page`: default 20, minimum 5, **maximum 1000**. `page`: minimum 1.
- `result_info.total_pages`: "The number of total pages in the entire result set."
- `result_info.total_count`: "Total results available without any search parameters."
- `result_info.count`: "Total number of results for the requested service."

Nothing there contradicts the paging fields assumed. It does not say whether `total_pages` is counted with or without the `hostname` filter. Either way it is safe: more than one page keeps the place, and the zone holds at most about 100 hostnames, far under one page of 1,000. What a live answer holds is still for D4.

## Evidence

No existing assertion changed. The list of paging answers that keep the place gained one case (a full page), and its stand-in entries take that case's count.

Mutations, each applied to the committed code and reverted (73 tests in `domains.test.ts`):

| Mutation | Failed |
| --- | --- |
| Empty DNS answer tolerated for every state (criterion 2) | 1: the new boundary test |
| Tolerated for every state but `waiting` | 1: the same |
| Delete without the `cf_id` condition (criterion 3; the SQL's `cf_id = ?3` made always true) | 1: the forced-order test |
| Full page believed | 1: the full-page case |
| Missing paging believed | 2 |
| `total_count` compared again, as before | 3: the lost-create tests (criterion 1) |

Checks: `vitest --project workers` 79 files, 2006 passed; `npm run check` passes; `scripts/deploy-guard` ok; `scripts/work-check lint` ok.

Not run: the view and smoke projects (nothing of theirs changed) and the browser suite (not allowed here), whose domain test uses the changed stand-in.
