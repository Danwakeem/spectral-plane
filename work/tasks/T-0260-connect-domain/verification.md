---
task: T-0260
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: 462f7f2f51fc07be7418cceda3b0c37b66f9db60
verdict: pass
---

# T-0260 verification, round 2

This reviews the branch rebased onto main (e15ebd7, with T-0257) plus the fix round. Round 1, on 0d1846a, failed: any HTTP 404 was read as "the hostname is gone" (B1), and one page of the hostname list was read as the whole list (B2). Each could free a place while Cloudflare still had the hostname.

Both are fixed, and nothing blocks. Suggestion 1 should be settled before going live (D4).

## Suggestions

1. **Before D4: a lost create may stay stuck, because of what `total_count` means.** `find` believes a missing name only if `total_count` equals the number returned. Cloudflare's API page describes `total_count` as "Total results available without any search parameters". If that is literally true, it counts every hostname on the zone, so as soon as another domain exists a missing name is never believed.
   - Reproduced with the stand-in answering that way (one other live domain, one create lost before it arrived): the cron does not free the place, "Check again" answers that the service did not respond, and after Remove the row keeps its place for good. A new claim on the name inherits the problem.
   - It fails closed: no charge, nothing served. Whether Cloudflare really counts that way is not known, so it does not block. But each refused or lost create would use up one of the 50 places until someone edits D1.
   - Fix: ask with `per_page=1000` and believe the answer when `total_pages` is at most 1 and fewer than `per_page` came back, without comparing `total_count`. Otherwise D4 must look at this answer with a second hostname present.
2. **The new DNS rule has no test for claims that are not live.** The code is right: an empty answer is excused only for a `live` row. But removing `row.state === "live"` passes all 71 domain tests, and would let a claim through with no CNAME. That is the ownership boundary, so add one case: a waiting claim whose name exists with no record (`cloud.dns.set(HOST, {})`) fails and creates nothing. My own test does catch it.
3. **A very narrow race remains.** `deleteRemovedDomain` is unconditional when the removal knew an id. If that id was found missing, cleared, and a new create sent, all between the removal's read and its write, the new hostname would be uncounted. By reading only, not reproduced. Adding `cf_id = <that id>` to the delete closes it.
4. Still open from round 1, none blocking: a few accounts can fill the 50 places for free (now in `result.md`); `connect` reads the quota before checking that the owner has no domain; a `_timed_out` certificate status takes a live domain down even during a renewal; "Check again" on a hostname Cloudflare dropped fails until the nightly run.

## Checked

- **Rebase.** `git range-diff` shows only the three stated conflict resolutions. Both export lists are whole; nothing of T-0257's is dropped; the migration list is `0031` then `0032`; the guard count is 711.
- **B1.** Only 404 with code 1436 means "not there". Codes 7003 and 1431, an HTML body, no `errors`, `errors` that is not a list, a `null` body, and a 200 with `success: false` all keep the place and leave a live domain live.
- **B2.** 20 other names with 3 pages, a count that does not match, and no paging at all keep the place.
- **Removal races.** The forced-order race of round 1 now keeps the place. The mirror race (create sent, domain removed, answer arrives after) records the id on the row being removed, and the cron then deletes it. With another account taking the name over in between: one place, one hostname, one create.
- **Live domains and DNS.** Another CNAME, an address without a CNAME, or no such name takes a live domain down; an empty answer or a resolver error does not. The first check is not loosened: a waiting, failed or issuing claim with an empty answer becomes `failed`, creates nothing and is not served.
- **Short names.** The address is returned only while the domain is `live`; setting a name before that still works.
- **Existing assertions.** None changed apart from the migration list and the guard count.

**Mutations** (71 domain tests): cap removed, 2 fail; viewer accepts `issuing`, 1; any 404 means "not there", 6; CNAME prefix match, 1 (none in round 1); paging check removed, 4; delete guard removed, 1; DNS rule applied to every state, **0** (suggestion 2).

**Runs** in a refreshed clone with the lockfile's versions: `npm run check` and `npm run lint:react` pass; workers 1999, view 517, smoke 55; `scripts/deploy-guard` ok and its suite 711; domain and short-name browser tests 3. My tests: 46, of which 43 pass. The 3 that fail are two wrong expectations of mine about harmless names, and suggestion 1.

The parts the fix round did not touch (authorization, names, tokens, cap under 80 simultaneous checks, account joins, cron bounds) were reviewed in round 1. My round 1 tests ran again and pass, except the three account-join ones, which I did not rerun.

## Not checked: D4 must look at these

No call was made to Cloudflare or a resolver. The whole browser suite was not run.

- **Unknown id:** 404 with code 1436. Otherwise places stay taken.
- **List by `?hostname=`:** what `total_count` and `total_pages` say for a name that is not there **while another hostname exists** (suggestion 1).
- **DELETE:** the only one that fails open. After a 200 the hostname must be gone from the list and `used` must drop.
- **Create, get, PATCH (202), duplicate create (409, code 1406), `quota.used`, status words:** a wrong guess fails closed.
- **The resolver's JSON:** a wrong guess verifies nothing. Also what it answers for a live name whose record was deleted, and how soon Cloudflare says `moved`.
- The token's permission, how long states last, and the dashboard routes surviving a deploy.
