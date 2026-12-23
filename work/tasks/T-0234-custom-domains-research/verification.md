---
task: T-0234
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: 997b716902e9195c90d17c89510f5dc1f935a6a0
verdict: pass
---

# T-0234 verification

**Round 2 (at the end) is the current verdict: pass.** What follows first is round 1, on cc5e518, as written then.

## Round 1 (verdict then: fail)

The research is good and the design is sound. The verdict is `fail` only because one boundary statement is wrong and one cost guarantee does not hold as designed. Both are small edits to the note.

"CF" is `developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas`. I read the raw text of the Cloudflare pages on 2026-12-23, not summaries, except where I say so.

## Corrections needed (blocking)

**C1. §7, "Never on a custom host". The two reasons given are wrong.**
- "A custom hostname can never be under `speck.page`" is false. CF/domain-support says: "We support adding hostnames that are a subdomain of your zone (for example, `sub.serviceprovider.com`)". Only the exact zone name is excluded (S2, S3). The rule must be ours: `connectDomain` refuses `speck.page`, everything under it, and `workers.dev`.
- "`spectral-api`, which custom hosts do not reach" is not certain. S5's table says a route on the CNAME **target's** name also runs for a customer whose record is proxied (O2O). The note adds the route `app.speck.page/*` → `spectral-api`. So the owner of a live domain could point a proxied CNAME at `app.speck.page` and probably reach `spectral-api` under their own name.
- What this exposes is small. `isAppHost` (`workers/api/src/host.ts`) compares the host, so the app, `/_api/`, sign-in and the Allow page are not served there. `/v1` and `/mcp` would answer, with a key, as they do on `workers.dev` today.
- Fix: say the boundary rests on `isAppHost`, not on routing. Propose that `spectral-api` answers 404 on any host except the app's and `workers.dev`. This must merge before the routes are added.

**C2. §2 and §8, the cap. "Below 100, the bill stays $0 whatever the app does" is not guaranteed by the design.**
- Cloudflare bills a hostname until it is deleted, pending ones included (S11).
- `domains` has `owner` as its primary key and the form is empty again after **Remove**. A new claim then overwrites the row that holds the `cf_id` of a delete that failed. That hostname is no longer counted, and the cron can no longer retry it.
- A create whose answer is lost (timeout) also leaves a hostname nobody counts.
- Fix: keep one row per Cloudflare hostname until Cloudflare confirms the delete, and count those rows. Reserve the place in one conditional statement before the call, as the Browser Run cap does. Compare with `GET …/custom_hostnames/quota` (`used`) in the daily cron, and refuse new ones at the cap by either count.
- The risk is small: 50 to 100 is a wide margin, and each extra hostname costs $0.10 a month.

## What I checked

**Cost.** Every number is right.

| Note | Cloudflare's page |
| --- | --- |
| 100 included on Free, Pro, Business | confirmed, CF/plans |
| $0.10 beyond | confirmed, CF/plans (it does not say "a month") |
| "a month" | confirmed, blog.cloudflare.com/waf-for-saas: "from $2 to $0.10 a month" |
| 50,000 maximum | confirmed, CF/plans |
| Payment information to enable | confirmed, CF/start/enable, non-Enterprise |
| Pending and active count until deleted | confirmed, CF/quotas-and-billing |
| 100 is a soft limit: a warning, then rejection at a higher threshold | confirmed, same page |
| Workers Free, 100,000 requests a day, then error 1027 | confirmed |

- Cloudflare itself does not stop at 100, so our own cap is the only stop. The note says this.
- The quota can apply to the **zone or the whole account** (same page). The note does not say so. It matters only if another zone uses the product.
- I found no other automatic charge on this path. Paid add-ons exist (S4 below) but must be bought.
- A leaked `CF_HOSTNAMES_TOKEN` could create hostnames past our cap.

**Routing and the boundary.**
- A route wins over a Custom Domain on the same name: confirmed. `*/*` also catches our own subdomains: confirmed. So `*/*` alone would take `app.speck.page`. The more specific `app.speck.page/*` wins: confirmed. Adding it first is right.
- The CSP names only `ARTIFACT_ORIGIN`: confirmed in `security-headers.ts`. Page state is `/s/` plus the last path part: confirmed in `state-example.ts` and `board.ts`.
- `readImage` has no visibility check, so the note's rule for `/i/` on a domain is needed.
- Unknown host → 404 for every path is the right rule. It must run before `sdkFile`, which today runs before `route`.
- Isolation is sound. `sandbox allow-scripts` without `allow-same-origin` gives each page an opaque origin, so it has no cookies or storage on any domain.

**Ownership.**
- The per-claim target is sound. A removed domain's leftover record names a dead token, and another account's claim has another token.
- It is also better supported than the note says. S2 gives a wildcard target, `*.customers.saasprovider.com`, as an example, and Cloudflare's error text is "custom hostname does not CNAME to this zone". No page promises it in words, so "not verified" is fair.
- Cheap test, $0: after the DNS records and the fallback origin exist, the founder points one real subdomain at `test.domains.speck.page`, adds it by hand under Custom Hostnames, waits for both statuses to be Active, then deletes it. It should not need the `*/*` route.
- The TXT fallback is safe if the TXT is **ours**, holds the claim's token, and a token is never used twice. Cloudflare's own `_cf-custom-hostname` TXT is not enough: it does not say which of our accounts made the claim.

**Builds.** D1 is inert: today only `speck.page` and `workers.dev` reach the viewer. D2 and D3 are safe to merge as described. A token that is not set follows the existing pattern for the sign-in providers (`ready` in `github.ts`), so FDN-063 holds. D1 before the routes is essential.

**Honesty.** Only FDN-101 to FDN-103 are presented as decided. FDN-102 says "the space's public pages"; listing only named pages narrows it, and the note correctly leaves that to the founder (§9, choice 1). Apart from C1, the marks I checked are fair.

**Lint.** `scripts/work-check lint`: `230 task(s) ok`. `result.md` still says it fails; the executive's commit cc5e518 fixed that.

## Suggestions

1. **Update for today.** The founder has already enabled Cloudflare for SaaS. Change §5 step 2, §9 choice 5 and D4. The fallback origin is `origin.speck.page`, and its record must exist first. `*/*` must **not** be added until D1 is live: before that the viewer would serve every public page on any host.
2. **Test the wildcard target before D3**, not in D4. D3's screen depends on the answer (one record or two).
3. **Rollback.** Once `*/*` exists, rolling the viewer back to before D1 opens every page on every domain. Write in `MANUAL.md`: remove `*/*` first.
4. **Paid add-ons.** Tell the founder to decline Advanced Certificate Manager if offered for `*.domains.speck.page`. Nobody opens that name, so it needs no certificate.
5. **Board pages.** `board.ts` treats a page as public only when its path starts with `/a/`. On `/roadmap` its prompt says "paste this page's public link here". `linkIdIn` in `capabilities.ts` also accepts only `/a/<linkId>`, so an agent given a short address cannot find the page. §7 misses both.
6. **Preview tags.** The by-name picture waits for D5, but the tags on a domain would show the long link from D1. Leave the tags out on custom hosts until D5.
7. **Live-page policy.** `index.ts` picks the favicon policy with `/^\/a\/…/`. Short names need it too.
8. **Replacing a claim (§4, rule 4).** The hostname already exists at Cloudflare then. Take over its `cf_id` or delete it first; a plain create would probably be refused.
9. **Account joins.** Both accounts may have a domain, or the same page name. Say which wins; the unique keys would otherwise fail the join.
10. **Suspension.** Say that a suspended owner's domain answers 404 at `/` too, not an empty list.
11. **Pinned links.** A link can be pinned to a version. Say which version a short name shows.
12. **Host names.** Lower-case them, drop a trailing dot, and store the ASCII form before comparing.
13. **Proxied records.** A proxied (orange) CNAME cannot be seen in public DNS. The failed state should say "set it to DNS only".

## Not verified

- Anything in the Cloudflare account: I called no Cloudflare API. That covers the zone's plan, its quota scope and its current routes.
- That the O2O case in C1 really reaches `spectral-api`. It follows from S5's table; it was not tried.
- That dashboard routes survive `wrangler deploy`. The docs (S23) are as the note quotes them, and `workers_dev` is true in both configs.
- That a hostname becomes Active without the `*/*` route.
- That certificates are free: no page lists a charge, and none says "free".
- The DNS providers' pages in §6. I did not re-read them; root domains are not in the first build.

## Round 2 (verdict: pass)

Reviewed: `git diff 9ee07b3..997b716` (note revision 2). Nothing blocking is left.

**C1 is corrected.**
- §1 says a subdomain of our zone can be a custom hostname (S33, which I read in round 1), and that `connectDomain` refuses our own names and `workers.dev`.
- §7 rests the boundary on the host check, not on routing. It marks the O2O path to `spectral-api` as not tried.
- D0 (404 on every host but the app's and `workers.dev`) comes first, and §5 B requires D0 and D1 before any route.

**C2 is corrected.**
- A row is held and counted until Cloudflare confirms the delete, and a new claim does not overwrite it.
- The place is reserved in one conditional statement before the call. That is how `reserveScreenshot` works in `store.ts`.
- The nightly cron compares with Cloudflare's `used`, and either number at 50 refuses new domains.
- The remaining risk is stated correctly in numbers: 50 held and 51 unknown make 101, the first one charged; 49,900 × $0.10 = $4,990. The $1 budget alert is in `infra/MANUAL.md`.
- "Nothing in Spectral Plane can add a hostname" today is true: no product code names the API.

**Suggestions 1 to 13** are all in the note. I checked the new facts:
- A second create is refused: S34 lists "409, 1406, Duplicate custom hostname found".
- Search by name exists: S13, the `hostname` parameter of the list call.
- Only an empty account is absorbed: `packages/core/src/store.ts`, no page in any state and no key.
- A short name follows a pinned link: `readLinkedPage`.

**Decisions.** Only FDN-101 to FDN-103 are marked decided. That the product is enabled is recorded as the founder's act of 2026-12-23, passed on by the executive. That matches the founder's words copied into my own task ("Just enabled and it says …"). I did not check the account.

**Build order.** D0, D1, D2, T, D3, D4 is safe with no feature flag. T adds two DNS records, a fallback origin and one temporary hostname, with no route, so it serves nothing of ours and costs $0. D3 stays off until the token is set, and the token is set after the routes.

**Lint.** `scripts/work-check lint`: `230 task(s) ok`.

### Suggestions for the build contracts (none blocks)

1. **D0 and D1, local hosts.** Browser tests and local runs use `127.0.0.1` and `localhost`. The host rule must let the configured origin through, or they all answer 404. Do it by configuration, not by a loopback exception in production code.
2. **D3, reconnecting a name just removed.** The old row is `removing` and still holds the `cf_id`, so a create is refused as a duplicate. Rule 4's take-over must include `removing` rows. The old row must lose its `cf_id` and `held` in the same transaction, or the cron deletes the hostname the new row now uses.
3. **D3, the lost-create check.** The cron must skip a create still in flight, or it frees a place that is about to be used. Only look at rows held for some minutes.
4. **§7 text.** The sentence "On a live domain everything is limited to that domain's owner" slipped into the "Host names" paragraph. It belongs to the host rule. The meaning is intact.
5. **§2 table.** "Paid add-ons" has no mark or source. S8 covers apex proxying; Advanced Certificate Manager needs its own.
6. **§2, S9.** "A month" can now cite a primary page: blog.cloudflare.com/waf-for-saas.

**Still not verified:** the list at the end of round 1 stands.
