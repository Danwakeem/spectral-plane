---
id: R-0027
task: T-0234
title: Connect your own domain to a space
author: worker
date: 2026-12-23
revision: 2
status: research and proposed design (the founder's decisions FDN-101 to FDN-103; everything else is a proposal)
aps: [AP-003, AP-009, AP-012, AP-017, AP-025]
---

# R-0027 Connect your own domain to a space

Short on purpose. Marks: **[decided]** the founder said it; **[verified Sn]** read in source Sn (table at the end, all read 2026-12-23); **[code: file]** seen in the code; **[not verified]**; **[proposed]** this note's recommendation, not a decision.

## Decisions

- **FDN-101 [decided].** Build subdomains first (like `pages.theirdomain.com`); root domains later.
- **FDN-102 [decided].** The root of a connected domain shows a list of the space's public pages.
- **FDN-103 [decided].** On a connected domain a page has a short name in the address, e.g. `/roadmap`; the long link keeps working.

## 0. In short

It can be done with **Cloudflare for SaaS custom hostnames**: the person adds one CNAME, we create a hostname object by API, Cloudflare issues the certificate, and one `*/*` route sends the traffic to `spectral-view`. It costs $0 up to 100 domains, and **the founder turned it on for `speck.page` on 2026-12-23**, with no fallback origin and no route yet (told to the worker by the executive). The work is mostly in the viewer, which today assumes it has one address.

## 1. The Cloudflare product

- A custom hostname is the customer's name added to our zone. Traffic goes to a **fallback origin**, a proxied record in the zone; for a Worker it is an originless record such as `AAAA 100::`, plus Worker routes [verified S2, S3].
- **Routes.** `*/*` on the zone catches every custom hostname; no route per domain [verified S3]. It also catches our own subdomains [verified S3], and **a route takes precedence over a Custom Domain on the same name** [verified S4]. So `*/*` → `spectral-view` alone would **take `app.speck.page` away from `spectral-api`**. **[proposed]** add `app.speck.page/*` → `spectral-api` *before* `*/*`. Today `speck.page` and `app.speck.page` are Custom Domains attached by hand [code: `infra/MANUAL.md`].
- **What the Worker sees.** The customer's name, both as `Host` and as the host of `request.url` [verified S3, S5].
- **CNAME target** (optional): a proxied name in our zone that customers point at; it may be a wildcard [verified S2].
- **Zone name restriction:** only the exact zone name, `speck.page`, is excluded [verified S2]. A **subdomain of our own zone can be added** as a custom hostname [verified S33]. So refusing our own names is our rule: `connectDomain` refuses `speck.page`, everything under it, `workers.dev` and everything under it.
- **The customer is on Cloudflare too (O2O).** With their CNAME proxied (orange cloud), traffic passes their zone's settings, then ours; this needs two different accounts and does not apply to A records [verified S6]. `*/*` runs the Worker either way [verified S5]. TXT and HTTP pre-validation do not work for O2O [verified S7]. **[proposed]** ask for **DNS only** (grey cloud): their settings then cannot rewrite pages, and our own check (§4) needs to see the CNAME.
- Custom hostnames behind another CDN are not supported [verified S7].

## 2. Cost

| Item | Fact |
| --- | --- |
| Included, Free/Pro/Business zone | 100 custom hostnames [verified S8] |
| Each one beyond | $0.10 a month [verified S8 for the price, S9 (search summary) for "a month"] |
| Maximum | 50,000 [verified S8] |
| Enabling | non-Enterprise: **enter payment information** [verified S10]; done 2026-12-23 |
| What counts | pending and active hostnames, until deleted [verified S11] |
| At the quota | **Cloudflare does not stop at 100**: a billing warning is returned, and the API rejects only at a higher `hard_cap` (its value is not stated) [verified S11] |
| Quota scope | per zone **or** per account; `GET /zones/{zone}/custom_hostnames/quota` gives `used`, `allocated`, `hard_cap` [verified S11] |
| Paid add-ons | apex proxying, Advanced Certificate Manager and the like are bought separately: **decline them** |
| Certificates | no separate charge is listed for the certificates Cloudflare issues here [not verified: no page says "free" in words] |
| Workers requests | custom-domain traffic is ordinary Worker traffic: Free has 100,000 a day across the account [verified S12]; past it, error 1027 |

- Our plan: **Workers Free** (founder's check, 2026-12-15) [code: `infra/MANUAL.md`]. The `speck.page` zone's own plan is not recorded there [not verified; assumed Free].
- **Before the feature is built** nothing in Spectral Plane can add a hostname: no code calls the API and no Worker holds a token for it [code: `workers/api/wrangler.jsonc`, `workers/api/src/`]. Only someone signed in to the Cloudflare account, or holding a token with SSL and Certificates Write on the zone, can [verified S19 for the permission].

**The cap [proposed].** Ours is the only stop before a charge. At most **50 custom hostnames** that may exist at Cloudflare (raising it past 100 is a founder decision, AP-025):

1. **A row per hostname, kept until Cloudflare confirms the delete.** `domains.held = 1` means "Cloudflare may have it". Remove only marks the row; a new claim never overwrites it.
2. **Reserve before the call**, in one conditional statement, as the Browser Run cap does: set `held = 1` only if fewer than 50 rows are held. Then call create.
3. **A lost or failed create** keeps `held = 1`. The cron looks the hostname up by name [verified S13] and records its id, or frees the place once Cloudflare says it is not there.
4. **Compare daily.** The nightly cron on `spectral-api` (`17 3 * * *`, `scheduled()` in `workers/api/src/index.ts`) reads the quota endpoint, stores `used`, and logs a warning if it exceeds our count. New domains are refused when **either** number is 50 or more, and also read `used` at the moment of connecting.

**What is left.** With the cap working the bill is $0: there is a margin of 50 below the 100 included. It is not guaranteed. A charge needs more than 100 hostnames to exist: 51 or more that our rows do not know (added by hand, lost, another zone on an account-wide quota, or a leaked token). Each one past 100 costs **$0.10 a month** (10 extra = $1; the product maximum of 50,000 would be $4,990, if `hard_cap` allowed it). The daily check only warns, up to a day late; the $1 budget alert also only informs [code: `infra/MANUAL.md`].

## 3. Validation and certificates

- Two separate things: **hostname validation** (`status`) and **certificate validation** (`ssl.status`); ready means both `active` and DNS pointing at us [verified S7, S13].
- **One record is enough for Cloudflare:** "real-time" hostname validation and automatic **HTTP** certificate validation both complete once the CNAME exists (`ssl.method: http`, non-wildcard) [verified S14, S15]. A CAA record on their domain can block issuance [verified S15].
- Not needed for subdomains: TXT validation or delegated DCV (a second record; wanted only to have the certificate before traffic moves) [verified S15, S16].
- **Time.** Hostname checks: 75 retries over 7 days, the first 10 within 20 minutes, never more than 4 hours apart [verified S17]. A no-change `PATCH` asks for a recheck [verified S14]. How long a certificate takes is not stated [not verified].
- **Statuses** [verified S18, S19]: `status` includes `pending`, `active`, `active_redeploying`, `moved`, `blocked`, `deleted`; `ssl.status` includes `pending_validation`, `pending_issuance`, `pending_deployment`, `active`, `validation_timed_out`. `moved` (no longer points at us) is deleted after 7 days [verified S18]. S17 says an unvalidated hostname is *deleted* after the schedule and S18 says *moved*; code must treat both as failed.
- **Renewal:** 90-day certificates, renewed from 30 days before expiry, automatically by HTTP while the name points at us and is proxied [verified S20].

## 4. Ownership

Cloudflare's check proves the name points at Cloudflare, **not which of our accounts may have it**. With one shared CNAME target, B could claim a name that A removed while the record still points at us (dangling-record takeover).

**[proposed] The rule: the DNS record names the claim.**

1. The person types `pages.theirdomain.com`. We store a claim with a random token and show one record: `CNAME pages → <token>.domains.speck.page` (DNS only). **Nothing is created at Cloudflare yet.**
2. We read the public CNAME (DNS over HTTPS). Only if it is exactly this claim's target do we create the custom hostname. A proxied (orange cloud) record shows addresses and no CNAME: the failed state then says **"set it to DNS only"**.
3. One account holds a name at a time. Claims that have not passed step 2 block nobody, so names cannot be squatted and pending claims cost nothing.
4. A new claim that passes step 2 replaces an older one for the same name: whoever controls DNS wins (a sold domain). The hostname already exists at Cloudflare, where a second create is refused as a duplicate [verified S34], so the new row **takes over the old row's `cf_id`** in one write (still one held place).
5. **Removal** (by the person, or because the space is deleted): stop serving at once, then delete the custom hostname (its certificate goes too [verified S13]); if the delete fails, the cron retries. A record left behind points at a dead token: no other account can use it, and the viewer answers 404 to any host it does not know. We must delete: otherwise Cloudflare can keep routing the name to us, notably for O2O customers [verified S22].
6. A daily check marks a domain failed when Cloudflare no longer says `active` or the CNAME no longer matches.

[not verified] that Cloudflare validates a CNAME to a per-claim name under a wildcard target (the docs give a wildcard target as an example [verified S2] but promise nothing about this); **test it by hand before D3** (§5), because D3's screen depends on one record or two. Fallback: a fixed target plus **our own** TXT record holding the claim's token, never reused (two records); Cloudflare's `_cf-custom-hostname` TXT does not say which of our accounts claimed. That fallback is also what root domains will need, since ALIAS and flattening hide the CNAME.

## 5. API and credentials

- `POST /zones/{zone}/custom_hostnames` with `{"hostname", "ssl": {"method": "http", "type": "dv"}}`; `GET …/{id}`; `PATCH …/{id}` (recheck); `DELETE …/{id}` [verified S19, S13].
- Permission: **SSL and Certificates Write** (reads also accept Read) [verified S19]. **[proposed]** an API token with only that, on the zone `speck.page` only, kept as the **secret** `CF_HOSTNAMES_TOKEN` on `spectral-api` (never under `vars`). It can also change the zone's other certificate settings; no narrower permission was found [not verified].
- **OpenTofu or hand (FDN-018 to FDN-020).** **[proposed]** the two DNS records go in `infra/dns.tf` by pull request (the CI token already has DNS Edit; `infra-guard`, `infra-gate` and `inventory.json` change with them) [code: `infra/MANUAL.md`]. The routes, the fallback origin and enabling are by hand, like the Custom Domains: putting them in OpenTofu would widen the CI token.

**Already done (2026-12-23):** Cloudflare for SaaS is enabled on `speck.page`. The dashboard asks for a fallback origin before any hostname can be added; the founder was told to **leave it unset for now and to add no route**.

**Founder's steps, for `infra/MANUAL.md`** (dashboard names from the docs, not checked live).

**A. The wildcard test, before D3. $0** (1 of the 100 included, deleted at the end). It changes nothing that is served.

1. Merge the `infra/` PR that makes `origin.speck.page AAAA 100::` (proxied) and `*.domains.speck.page CNAME origin.speck.page` (proxied). Check both under `speck.page` > DNS > Records. **If offered Advanced Certificate Manager** (for `*.domains`), decline: nobody opens that name.
2. `speck.page` > SSL/TLS > Custom Hostnames > Fallback Origin: enter `origin.speck.page`; wait until it shows Active.
3. At your own DNS host, add `CNAME test → test.domains.speck.page`, **DNS only** (for a domain `yourdomain.com` this makes `test.yourdomain.com`).
4. Custom Hostnames > Add Custom Hostname: `test.yourdomain.com`, certificate validation **HTTP**, other fields as they are, no custom origin.
5. Refresh until **Hostname status** and **Certificate status** are both Active, and note how long it took. Opening the address shows an error page: expected, there is no route.
6. **Delete** the custom hostname, and remove the `test` record. Keep the fallback origin and the two records. Tell the executive the result.

**B. Going live, only after D0 and D1 are deployed (D4).**

1. Workers Routes: add `app.speck.page/*` → `spectral-api`. Then add `*/*` → `spectral-view`. Both **fail closed**. Never `*/*` earlier: today's viewer would serve every public page on any host that reaches it.
2. Check at once that `https://app.speck.page` signs in and `https://speck.page/a/…` opens.
3. Manage Account > Account API Tokens: create `spectral-hostnames` (Zone, SSL and Certificates, Edit; zone `speck.page` only). Add it on `spectral-api` as a **Secret** `CF_HOSTNAMES_TOKEN`, with no deploy running. Record its expiry.
4. After the next deploy, check that both routes are still there.

**Rollback [proposed, for `MANUAL.md`].** Once `*/*` exists, **remove `*/*` first** before rolling the viewer back to any version older than D1 (and before rolling `spectral-api` back past D0): an old viewer serves every public page on every connected domain.

[not verified] that `wrangler deploy` leaves dashboard routes alone: our configs have no `routes` key and `deploy-guard` forbids one, but the docs say dashboard route changes can be overridden unless `workers_dev` is false, and ours is true [S23]. Custom Domains have survived deploys [code: `infra/MANUAL.md`]. Step B4 and a later smoke step guard it.

## 6. Root domains

| DNS host | Root → an outside name | Source |
| --- | --- | --- |
| Cloudflare DNS | yes: CNAME flattening, all plans | [verified S24] |
| Namecheap | yes: ALIAS at `@` (Namecheap's own DNS) | [verified S25, search summary] |
| GoDaddy | no root CNAME (`@` is not allowed as a CNAME name) [verified S26]; no ALIAS found [not verified]; offers forwarding, root → `pages.…`, with HTTPS | [verified S27, search summary] |
| AWS Route 53 | **no**: alias targets are AWS resources or records in the same zone; no apex CNAME | [verified S28] |
| Squarespace Domains (took over Google Domains [not verified]) | yes: ALIAS at `@`, DNSSEC off | [verified S29] |
| Porkbun | yes: ALIAS | [verified S30] |
| DNSimple | yes: ALIAS | [verified S31, search summary] |

- Cloudflare's **apex proxying** (an A record to fixed addresses) is an Enterprise paid add-on [verified S8, S32]. Not for us.
- A flattened or ALIAS root should reach us like a CNAME, but whether Cloudflare validates it without a CNAME to see, or needs the TXT pre-validation record, is [not verified].
- **[proposed]** The first build takes **subdomains only** (FDN-101), which the CNAME check enforces by itself. Tell root-domain owners to forward the root to the subdomain where their DNS host can.

## 7. What the viewer must change

[code: `workers/view/src/index.ts`, `security-headers.ts`, `header-constants.ts`, `workers/api/src/view.ts`, `workers/api/src/store.ts`, `packages/core/src/state-example.ts`, `preview-tags.ts`]

**The host rule [proposed].** The host of `ARTIFACT_ORIGIN` and `workers.dev`: exactly as today. Any other host: look it up over RPC; not a **live** domain → 404 for every path, decided **before** `sdkFile`, which today runs first. A domain whose owner (or space creator) is suspended answers 404 at `/` too, not an empty list.

**Host names [proposed].** Before storing or comparing: parse as a URL host (which lower-cases and gives the ASCII punycode form), drop one trailing dot, and refuse anything with a port, path or wildcard. On a live domain everything is limited to **that domain's owner** (a space or a person), so a page of space A never appears on space B's domain.

| Route | On a custom host | Risk and rule |
| --- | --- | --- |
| `/` | today 302 to the app; must show the list (§8) | a new public listing: a boundary |
| `/<name>` (new) | the named page, under the same conditions as `/a/` (live link, public, not taken down, owner and space creator not suspended) | same SQL as `readLinkedPage`, not a second copy |
| `/a/<linkId>` | needs the owner check | without it any page is served under anyone's domain |
| `/s/<…>` | must also accept the **short name**: the documented page script builds `/s/` + the last part of `location.pathname`, so on `/roadmap` it calls `/s/roadmap` | owner check; `visitorsCanChange` unchanged; no redirect, CORS as today |
| `/i/<imageId>` | owner check, and only live public pages' pictures | today's restricted-picture fallback must not move to domains |
| `/_sdk/…` | works unchanged (fixed files) on a live domain | none |
| CSP | **breaks**: it names only `https://speck.page/…`, so a relative `/_sdk/`, `/i/` or `/s/` on the domain is blocked | name both origins. The custom one is the **stored** hostname from the lookup, never the request header. `deploy-guard` pins this file and changes with it |
| Other headers, `sandbox` | unchanged, on every answer | the sandbox is what stops a page from touching cookies of `theirdomain.com`; it must never be dropped |
| `robots.txt` | today allows preview bots `/a/`, `/i/` | custom host: preview bots `Allow: /`; others `Disallow: /`; keep `noindex` |
| Preview tags and `preview.jpg` | tags name `speck.page/a/<linkId>/…`, which would put the long link into the page source | **no tags on custom hosts** until `/<name>/preview.jpg` exists (D5) |
| Favicon and the live-page policy | `index.ts` picks the policy that allows the tab icon by `/^\/a\//` | `/<name>` needs the live-page policy too |
| Board pages | the template treats a page as public only when its path starts with `/a/`; on `/roadmap` its prompt says to paste the public link [code: `packages/core/src/templates/board.ts`] | accept the short address in the template; copies already published keep the old script until revised |
| Links given to agents | `linkIdIn` accepts only `/a/<linkId>`, so a short address finds no page [code: `packages/core/src/capabilities.ts`] | resolve `https://<live domain>/<name>` too (D2) |

- **Never on a custom host:** the app, `/_api/`, sign-in, the Allow page, the frame for restricted pages, `/v1`, `/mcp`. **This boundary rests on the Worker's own host check, not on routing.** A custom host can reach `spectral-api`: a route on the CNAME **target's** name also runs for a proxied (O2O) customer record [verified S5], so a live domain's owner could point an orange-cloud CNAME at `app.speck.page` [not verified by trial]. Today `isAppHost` (`workers/api/src/host.ts`) compares the host, so the app, `/_api/`, sign-in and Allow are not served on another name, but `/v1` and `/mcp` would answer a key there, as on `workers.dev` [code: `workers/api/src/index.ts`]. **[proposed]** build D0: `spectral-api` answers **404 on every host except the app's and `workers.dev`**, deployed before any route is added. Restricted pages already answer "no such link" to the viewer.
- **Cookies and storage.** The viewer sets and reads none. Cookies of `theirdomain.com` scoped to the parent domain will reach our Worker: never read or log them (viewer observability is off).

## 8. The model and the builds

**Tables [proposed]** (one add-only migration):

- `domains(id PRIMARY KEY, owner, hostname, token, state, held, cf_id, created_by, created_at, checked_at)`. `owner` is an account id or a space id, as in `artifacts.owner`. `held` is the cap's mark (§2). One row per owner that is not `removing`, and one such row per `hostname` among rows past the DNS check (partial unique indexes). A `removing` row stays until Cloudflare confirms the delete, so an owner may connect another name meanwhile.
- `page_names(artifact_id PRIMARY KEY, owner, name, set_at)`, unique on `(owner, name)`.

**Capabilities** (AP-009): `getDomain`, `connectDomain`, `checkDomain`, `removeDomain`, `setPageName`, and for the viewer `viewSite` (host → owner and list) and the by-name reads. **Session only** at first: no key or agent connects a domain or names a page, so no HTTP publish route or MCP tool (the exception visibility already has).

**Who and how many [proposed].** An Admin of the space; the person for their Personal space. One domain per space. A paid package could later raise domains per space and the product cap (FDN-092).

**Screen [proposed].** In the space's settings; for the Personal space, on the Account page. It shows the record to add and one state: **waiting for DNS**, **issuing** (certificate), **live**, **failed** (with the reason and "Check again"), and after **Remove** the empty form (the old row is finished off in the background). States move when the person presses the button and by the existing cron; no timers.

**Short names [proposed, under FDN-103].**

- Stored in `page_names`; edited from the page's menu in the app when its owner has a domain.
- 1 to 63 of `a-z`, `0-9`, `-`, no `-` at either end (so no dot or `_`: `robots.txt`, `favicon.*`, `.well-known`, `_sdk` are impossible). Reserved: `a`, `i`, `s`, `sdk`, `cdn-cgi`, `favicon`, `robots`, `sitemap`; and the shape of a link id (26 characters), so `/s/` is never ambiguous.
- Unique per space; two spaces may both have `/roadmap`.
- **Rename:** the old name is gone at once (404), no redirect, and may be reused. The long link never changes.
- **No name:** not listed and not at any short address; on the domain it opens only at `/a/<linkId>` (see §9, choice 1).
- **Pinned links:** a short name shows what the long link shows: the pinned version if the link is pinned, else the current one [code: `readLinkedPage`].
- **Stops being public, archived, taken down, or its owner suspended:** 404 and off the list at once; the name is kept and works again if the page returns. **Moved** to another space: the name is dropped. **Deleted:** name deleted.
- **Account joins:** only an empty account is ever absorbed [code: `addWay`], so page names cannot clash. If both accounts have a domain, the surviving account's stays and the other is removed; if only the absorbed one has a domain, it moves.
- Deleting a space removes its domain.

**The home list [proposed].** Public, live, **named** pages of that space only: title (escaped) and date of the version shown, newest first, at most 100, no paging yet. Server-built HTML, no script, under the same headers and sandbox. The heading is the domain, not a person's name.

**Builds [proposed]**, in order, each on for everyone once merged (FDN-063):

| Build | What | Safe before any route exists | Founder sees |
| --- | --- | --- | --- |
| D0 | `spectral-api` answers 404 on every host but the app's and `workers.dev` | those are the only hosts that reach it today; existing tests that use other host names must be checked | nothing |
| D1 | migration; viewer's host rule, `/<name>`, `/s/<name>`, owner checks, two-origin CSP, live-page policy, no preview tags on domains, home list, robots | no route sends another host to the viewer and no row can be live: inert. Same check of test host names | nothing |
| D2 | `setPageName`, the name field (shown only when the owner has a domain), short addresses in `linkIdIn` and the board template | no owner has one | nothing |
| T | the `infra/` records, then the founder's wildcard test (§5 A) | no route; serves nothing | the test result, $0 |
| D3 | domain capabilities, the cap (§2), Cloudflare and DNS clients with stand-ins, cron, the screen, built to T's answer | the screen and routes answer only when `CF_HOSTNAMES_TOKEN` is set (configuration, like a sign-in provider; not a flag) | nothing |
| D4 | the founder's steps §5 B; `MANUAL.md` with the rollback rule; first real domain | needs D0 and D1 deployed | a domain working |
| D5 | later: preview picture by name, a smoke check on a standing domain, root domains | | |

## 9. Open choices for the founder

1. **Which public pages are on the domain's list?** Today "public" means *anyone with the link*; nothing lists them. Listing every public page would publish links that were only ever shared by hand. **Recommend:** only public pages **that have a short name**; giving the name is how you put a page on the domain. (The other way: all public pages, unnamed ones linking to their long link.)
2. **Public pages only?** **Recommend yes.** A custom domain has no sign-in; restricted pages stay in the app.
3. **Search engines on custom domains?** **Recommend no** for now (`noindex`, as `speck.page`, FDN-028); later a per-domain setting.
4. **Packaging.** **Recommend** free while you are the only user, one domain per space, product cap 50; put domains in the paid package before inviting others (FDN-092).
5. **A domain to test with.** Step T needs a real subdomain you control.

(Turning on Cloudflare for SaaS was on this list; the founder did it on 2026-12-23.)

## 10. Risks, and what we cannot test locally

- **Stand-ins.** No test calls Cloudflare. The hostnames API and the DNS lookup are injected, with fakes like `browser-standin.ts` [code: `workers/api/test/`]. The viewer's host rule is tested in workerd by setting the request's host.
- **Only production can show:** the `*/*` route next to the Custom Domains, routes surviving deploys, the wildcard target being accepted, a hostname becoming active before the route exists, issuance time, O2O. T and D4 are checked by hand, step by step.
- **The route change is the riskiest step:** a wrong order takes the app down until the route is fixed (no data is lost).
- The daily 100,000 requests are shared by the app and every domain.
- Other people's domains on our zone bring abuse reports to our account; Cloudflare can mark a name `blocked` [verified S18]. Judge again before inviting others.
- The token on `spectral-api` can change certificates for `speck.page`, and a leaked one can create hostnames past our cap (§2).

## Sources (read 2026-12-23)

`CF` = `https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas`. Read through a documentation search or a fetch tool that summarises pages; "search summary" means only search results were seen.

| | Page |
| --- | --- |
| S2 | CF/start/getting-started/ |
| S3 | CF/start/advanced-settings/worker-as-origin/ |
| S4 | developers.cloudflare.com/workers/configuration/routing/routes/ |
| S5 | developers.cloudflare.com/cloudflare-for-platforms/workers-for-platforms/configuration/hostname-routing/ |
| S6 | CF/saas-customers/how-it-works/ |
| S7 | CF/domain-support/hostname-validation/ and …/pre-validation/ |
| S8 | CF/plans/ |
| S9 | web search of cloudflare.com for the price |
| S10 | CF/start/enable/ |
| S11 | CF/quotas-and-billing/ |
| S12 | developers.cloudflare.com/workers/platform/limits/ |
| S13 | CF/start/common-api-calls/ |
| S14 | CF/domain-support/hostname-validation/realtime-validation/ |
| S15 | CF/security/certificate-management/issue-and-validate/validate-certificates/http/ |
| S16 | …/validate-certificates/delegated-dcv/ and …/txt/ |
| S17 | CF/domain-support/hostname-validation/backoff-schedule/ |
| S18 | CF/domain-support/hostname-validation/validation-status/ |
| S19 | developers.cloudflare.com/api/resources/custom_hostnames/methods/create/ |
| S20 | CF/security/certificate-management/issue-and-validate/renew-certificates/ |
| S22 | CF/domain-support/remove-custom-hostnames/ |
| S23 | developers.cloudflare.com/workers/wrangler/configuration/ ("Source of truth") |
| S24 | developers.cloudflare.com/dns/cname-flattening/set-up-cname-flattening/ |
| S25 | namecheap.com/support/knowledgebase/article.aspx/10128/2237/how-to-create-an-alias-record/ |
| S26 | godaddy.com/help/add-a-cname-record-19236 |
| S27 | godaddy.com/help/forward-my-godaddy-domain-12123 |
| S28 | docs.aws.amazon.com/Route53/latest/DeveloperGuide/resource-record-sets-choosing-alias-non-alias.html |
| S29 | support.squarespace.com/hc/en-us/articles/31119879125645-DNS-records-for-web-hosting |
| S30 | kb.porkbun.com/article/85-how-to-connect-your-root-domain-when-your-web-host-wont-provide-an-ip-address |
| S31 | support.dnsimple.com/articles/alias-record-reference/ |
| S32 | CF/start/advanced-settings/apex-proxying/ |
| S33 | CF/domain-support/ |
| S34 | CF/reference/status-codes/custom-hostnames/ |
