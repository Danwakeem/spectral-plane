---
task: T-0289
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: 0ec787ae61e44b59d2c9e9209362395db1949e23
verdict: pass-with-notes
---

# Verification of T-0289

All four acceptance criteria hold and nothing blocks. I found no page listed on a domain that the domain does not also serve by address, nothing from outside the space, and no caller who may not manage the domain able to set the flag. With the flag off, every response I compared is main's, with one exception outside criterion 1 (suggestion 1).

## What I ran

In a scratch clone at the reviewed head, after `npm ci` and `npm run build:app`, all exit 0: `npm run check`, `npm run lint:react`, `scripts/deploy-guard`, workers (84 files, 2082 tests), view (19 files, 532), smoke (56), and the browser files `domain-react.test.mjs` (1) and `sites.test.mjs` (1).

My own probes, not committed: both real Workers in local workerd, built from this head and from main (`cab7fa6`), given the same hand-written rows with fixed ids: 23 pages of different kinds, three live domains (a person's, a shared space's, a suspended person's). I requested 191 paths on five hosts with GET, HEAD and POST (2865 responses) and compared status, headers and body.

## Threat model

**1. The list, flag on.** Listed equals served for every page kind but one (a link with no stored id, below).

- Listed: public with and without a name, put back, a page whose first link was revoked and a second made (its live link is written), a page with two live links (the older is written; both are public addresses). Publishing is the only place in the store that inserts a link, so several links per page is not a state the product makes today.
- Not listed, and 404 by address on the domain: restricted (named or not), made restricted later, an unknown `visibility` value, taken down by the owner and by the founder, revoked, moved to another space, a page in another space of the same owner, another owner's, no owner. A suspended owner's domain answers 404.
- A shared space's domain lists the public pages the space holds, whoever made them (an Admin's and a Contributor's), and no member's own pages. That is what the domain serves by address, and the rule the short-name list uses.
- Through the real routes (session, form token, founder key), the list followed each step: restrict, make public, archive, put back, founder take-down, founder put-back, move out, space's public pages off (empty list).

**2. `/i/<linkId>/preview.jpg` on a domain.** On main it was always 404 for a link id. Flag off: still 404. Flag on: 200 only where `/a/<linkId>` is also 200 on that domain.

- It answers for any page the domain serves, so also for a named page and for one past the cap of 100. `/a/<linkId>/preview.jpg` already gives the same picture on the domain, so nothing new is reachable.
- All 145 misses were identical, in status, headers and body, to that of an unknown id on the same host. I did not measure timing; by reading, all misses take the same query and only a hit reads R2.
- Hits are `image/jpeg`, a fixed type, with `nosniff`, the sandbox policy, `X-Robots-Tag` and the rest of the fixed set. On the viewer's own host the path is 404 as before.
- With the rate limits on, 90 misses from one address gave 60 × 404, then 30 × 429.
- Link ids are 26 random characters, so knowing a domain does not help to guess one. The home shows an id only for an unnamed listed page, which is its public address. It does also open on `speck.page`, as any public link does.

**3. Who may set it.** The check is `domainOwner` in the capability (AP-009), and the route only maps. The worker's tests cover the person, an Admin, Contributor, Viewer, stranger, signed out, account key, founder key, missing or wrong form token and `Origin`, a held session, no domain, no `/v1` route and no tool. They fail when the check is removed. A domain that is not live yet accepts the setting; it has no effect until the domain is live, and the app shows the switch only then.

**4. Flag off.** Of 2865 responses, none differed in status, body or any header but `Connection`, which the local server varies at random on POST. This covers the home, named and unnamed pages, `/i/…`, `robots.txt` and unknown paths. The migration is one add-only column with a constant default. Main's API against the migrated database works as before, even with a flag on (short-name list).

**5. The worker's notes.**

- (a) Account merge: a probe with an absorbed account whose live domain had the flag on gave the survivor the domain with `list_all = 0`. The statement can only write 0.
- (b) Old viewer with the new API and a flag on: the home is `500 Internal error`; pages by address still work. The deploy sends the API first and the rollback takes the viewer back first, so the state exists for the moments between the two steps, and only if someone turns the switch on during the few minutes of this one deploy's smoke. It lasts only if the API's own rollback then fails. It leaks nothing and later deploys are not affected. Low.
- (c) and (d): suggestions 2 and 3.

**6. React.** Lint passes; no effects or timers. The worker's browser test shows the state saved across a reload. I made the route answer 403 `held` in a browser: the card shows the reason as an alert and the switch stays off. The three screenshots look right.

**7. Mutations** (`sites.test.ts` and `app-domain.test.ts` in workers, `sites.test.mjs` in view):

| Mutation | Caught by |
| --- | --- |
| drop `a.owner = ?1` | workers, view |
| drop `servable` | workers, view |
| keep only the revoked check | workers, view |
| flag always on | workers, view |
| picture by link id with the flag off | workers, view |
| skip the Admin check in the capability | workers |
| skip the held check | workers |
| drop the Admin condition in the `UPDATE` only | **not caught** (suggestion 4) |

## Blocking findings

None.

## Suggestions

1. **Flag off, `/i/<linkId>/preview.jpg` misses now count as guesses.** After 60 misses in a minute the address gets 429, where main always gave 404. No page names these addresses with the flag off, so no reader meets it, and it is the stricter side. `result.md` mentions the counting but not that it applies with the flag off.
2. **A page published before link ids were stored is left out silently.** It opens on the domain by its link but is not listed unless it has a short name, while the switch says "every public page in this space". The README says so; the app does not. Giving such a page a short name lists it. Worth checking whether the founder has any.
3. **The cap of 100 is silent.** With more public pages than that, the oldest are missing and neither the home nor the card says so. The contract only asked that the result say it.
4. **Two guards have no test:** the Admin condition inside the `UPDATE` (it matters only if the role is lost between check and write) and `list_all = 0` in the account merge.
5. The **Short name** dialog's sentence about the home is incomplete with the flag on, as the worker noted.
