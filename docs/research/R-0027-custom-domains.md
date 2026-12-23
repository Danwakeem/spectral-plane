---
id: R-0027
task: T-0234
title: Connect your own domain to a space
author: worker
date: 2026-12-23
revision: 1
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

It can be done with **Cloudflare for SaaS custom hostnames**: the person adds one CNAME, we create a hostname object by API, Cloudflare issues the certificate, and one `*/*` route sends the traffic to `spectral-view`. It costs $0 up to 100 domains, but turning it on asks for payment details, so it needs the founder (AP-025). The work is mostly in the viewer, which today assumes it has one address.

## 1. The Cloudflare product

- A custom hostname is the customer's name added to our zone. Traffic goes to a **fallback origin**, a proxied record in the zone; for a Worker it is an originless record such as `AAAA 100::`, plus Worker routes [verified S2, S3].
- **Routes.** `*/*` on the zone catches every custom hostname; no route per domain [verified S3]. It also catches our own subdomains [verified S3], and **a route takes precedence over a Custom Domain on the same name** [verified S4]. So `*/*` → `spectral-view` alone would **take `app.speck.page` away from `spectral-api`**. **[proposed]** add `app.speck.page/*` → `spectral-api` *before* `*/*`. Today `speck.page` and `app.speck.page` are Custom Domains attached by hand [code: `infra/MANUAL.md`].
- **What the Worker sees.** The customer's name, both as `Host` and as the host of `request.url` [verified S3, S5].
- **CNAME target** (optional): a proxied name in our zone that customers point at; it may be a wildcard [verified S2].
- **Zone name restriction:** `speck.page` itself must never be a custom hostname [verified S2].
- **The customer is on Cloudflare too (O2O).** With their CNAME proxied (orange cloud), traffic passes their zone's settings, then ours; this needs two different accounts and does not apply to A records [verified S6]. `*/*` runs the Worker either way [verified S5]. TXT and HTTP pre-validation do not work for O2O [verified S7]. **[proposed]** ask for **DNS only** (grey cloud): their settings then cannot rewrite pages, and our own check (§4) needs to see the CNAME.
- Custom hostnames behind another CDN are not supported [verified S7].

## 2. Cost

| Item | Fact |
| --- | --- |
| Included, Free/Pro/Business zone | 100 custom hostnames [verified S8] |
| Each one beyond | $0.10 a month [verified S8 for the price, S9 (search summary) for "a month"] |
| Maximum | 50,000 [verified S8] |
| Enabling | non-Enterprise: **enter payment information** [verified S10] |
| What counts | pending and active hostnames, until deleted [verified S11] |
| At the quota | creation is not stopped at the included number; a billing warning is returned, and the API rejects only at an enforcement cap [verified S11] |
| Certificates | no separate charge is listed for the certificates Cloudflare issues here [not verified: no page says "free" in words] |
| Workers requests | custom-domain traffic is ordinary Worker traffic: Free has 100,000 a day across the account [verified S12]; past it, error 1027 |

- Our plan: **Workers Free** (founder's check, 2026-12-15) [code: `infra/MANUAL.md`]. The `speck.page` zone's own plan is not recorded there [not verified; assumed Free].
- **[proposed]** Our own cap, as for Browser Run: at most **50 custom hostnames** in the product, counted in D1 before each create. Below 100, the bill stays $0 whatever the app does (FDN-006, AP-025). Raising it past 100 is a founder decision.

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
2. We read the public CNAME (DNS over HTTPS). Only if it is exactly this claim's target do we create the custom hostname.
3. One account holds a name at a time. Claims that have not passed step 2 block nobody, so names cannot be squatted and pending claims cost nothing.
4. A new claim that passes step 2 replaces an older one for the same name: whoever controls DNS wins (a sold domain).
5. **Removal** (by the person, or because the space is deleted): stop serving at once, then delete the custom hostname (its certificate goes too [verified S13]); if the delete fails, the cron retries. A record left behind points at a dead token: no other account can use it, and the viewer answers 404 to any host it does not know. We must delete: otherwise Cloudflare can keep routing the name to us, notably for O2O customers [verified S22].
6. A daily check marks a domain failed when Cloudflare no longer says `active` or the CNAME no longer matches.

[not verified] that Cloudflare's real-time validation accepts a CNAME to a per-claim name under a wildcard target; try it first when enabling. Fallback: a fixed target plus our own TXT record with the token (two records). That fallback is also what root domains will need, since ALIAS and flattening hide the CNAME.

## 5. API and credentials

- `POST /zones/{zone}/custom_hostnames` with `{"hostname", "ssl": {"method": "http", "type": "dv"}}`; `GET …/{id}`; `PATCH …/{id}` (recheck); `DELETE …/{id}` [verified S19, S13].
- Permission: **SSL and Certificates Write** (reads also accept Read) [verified S19]. **[proposed]** an API token with only that, on the zone `speck.page` only, kept as the **secret** `CF_HOSTNAMES_TOKEN` on `spectral-api` (never under `vars`). It can also change the zone's other certificate settings; no narrower permission was found [not verified].
- **OpenTofu or hand (FDN-018 to FDN-020).** **[proposed]** the two DNS records go in `infra/dns.tf` by pull request (the CI token already has DNS Edit; `infra-guard`, `infra-gate` and `inventory.json` change with them) [code: `infra/MANUAL.md`]. The routes, the fallback origin and enabling are by hand, like the Custom Domains: putting them in OpenTofu would widen the CI token.

**Founder's steps, for `infra/MANUAL.md`** (dashboard names from the docs, not checked live):

1. Merge the `infra/` PR that makes `origin.speck.page AAAA 100::` (proxied) and `*.domains.speck.page CNAME origin.speck.page` (proxied).
2. Zone `speck.page` > SSL/TLS > Custom Hostnames > **Enable**; enter payment information.
3. Workers Routes: add `app.speck.page/*` → `spectral-api`. Then add `*/*` → `spectral-view`. Both **fail closed**.
4. Check at once that `https://app.speck.page` signs in and `https://speck.page/a/…` opens.
5. Custom Hostnames > Fallback Origin: `origin.speck.page`.
6. Manage Account > Account API Tokens: create `spectral-hostnames` (Zone, SSL and Certificates, Edit; zone `speck.page` only). Add it on `spectral-api` as a **Secret** `CF_HOSTNAMES_TOKEN`, with no deploy running. Record its expiry.
7. After the next deploy, check that both routes are still there.

[not verified] that `wrangler deploy` leaves dashboard routes alone: our configs have no `routes` key and `deploy-guard` forbids one, but the docs say dashboard route changes can be overridden unless `workers_dev` is false, and ours is true [S23]. Custom Domains have survived deploys [code: `infra/MANUAL.md`]. Step 7 and a later smoke step guard it.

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

**The host rule [proposed].** The host of `ARTIFACT_ORIGIN` and `workers.dev`: exactly as today. Any other host: look it up over RPC; not a **live** domain → 404 for every path. On a live domain everything is limited to **that domain's owner** (a space or a person), so a page of space A never appears on space B's domain.

| Route | On a custom host | Risk and rule |
| --- | --- | --- |
| `/` | today 302 to the app; must show the list (§8) | a new public listing: a boundary |
| `/<name>` (new) | the named page, under the same conditions as `/a/` (live link, public, not taken down, owner and space creator not suspended) | same SQL as `readLinkedPage`, not a second copy |
| `/a/<linkId>` | needs the owner check | without it any page is served under anyone's domain |
| `/s/<…>` | must also accept the **short name**: the documented page script builds `/s/` + the last part of `location.pathname`, so on `/roadmap` it calls `/s/roadmap` | owner check; `visitorsCanChange` unchanged; no redirect, CORS as today |
| `/i/<imageId>` | owner check, and only live public pages' pictures | today's restricted-picture fallback must not move to domains |
| `/_sdk/…` | works unchanged (fixed files) | none |
| CSP | **breaks**: it names only `https://speck.page/…`, so a relative `/_sdk/`, `/i/` or `/s/` on the domain is blocked | name both origins. The custom one is the **stored** hostname from the lookup, never the request header. `deploy-guard` pins this file and changes with it |
| Other headers, `sandbox` | unchanged, on every answer | the sandbox is what stops a page from touching cookies of `theirdomain.com`; it must never be dropped |
| `robots.txt` | today allows preview bots `/a/`, `/i/` | custom host: preview bots `Allow: /`; others `Disallow: /`; keep `noindex` |
| Preview tags and `preview.jpg` | tags name `speck.page/a/<linkId>/…`, which would put the long link into the page source | custom host: `/<name>/preview.jpg` on the domain |
| Favicon | works unchanged (the planet) | none |

- **Never on a custom host:** the app, `/_api/`, sign-in, the Allow page, the frame for restricted pages, `/v1`, `/mcp`. They are on `spectral-api`, which custom hosts do not reach (`*/*` goes to the viewer; a custom hostname can never be under `speck.page`) [code: `workers/view/wrangler.jsonc`, `workers/api/src/app.ts`]. Restricted pages already answer "no such link" to the viewer.
- **Cookies and storage.** The viewer sets and reads none. Cookies of `theirdomain.com` scoped to the parent domain will reach our Worker: never read or log them (viewer observability is off).

## 8. The model and the builds

**Tables [proposed]** (one add-only migration):

- `domains(owner PRIMARY KEY, hostname, token, state, cf_id, created_by, created_at, checked_at)`, with a unique index on `hostname` for rows past the DNS check. `owner` is an account id or a space id, as in `artifacts.owner`.
- `page_names(artifact_id PRIMARY KEY, owner, name, set_at)`, unique on `(owner, name)`.

**Capabilities** (AP-009): `getDomain`, `connectDomain`, `checkDomain`, `removeDomain`, `setPageName`, and for the viewer `viewSite` (host → owner and list) and the by-name reads. **Session only** at first: no key or agent connects a domain or names a page, so no HTTP publish route or MCP tool (the exception visibility already has).

**Who and how many [proposed].** An Admin of the space; the person for their Personal space. One domain per space. A paid package could later raise domains per space and the product cap (FDN-092).

**Screen [proposed].** In the space's settings; for the Personal space, on the Account page. It shows the record to add and one state: **waiting for DNS**, **issuing** (certificate), **live**, **failed** (with the reason and "Check again"), and after **Remove** the empty form. States move when the person presses the button and by the existing cron; no timers.

**Short names [proposed, under FDN-103].**

- Stored in `page_names`; edited from the page's menu in the app when its owner has a domain.
- 1 to 63 of `a-z`, `0-9`, `-`, no `-` at either end (so no dot or `_`: `robots.txt`, `favicon.*`, `.well-known`, `_sdk` are impossible). Reserved: `a`, `i`, `s`, `sdk`, `cdn-cgi`, `favicon`, `robots`, `sitemap`; and the shape of a link id (26 characters), so `/s/` is never ambiguous.
- Unique per space; two spaces may both have `/roadmap`.
- **Rename:** the old name is gone at once (404), no redirect, and may be reused. The long link never changes.
- **No name:** not listed and not at any short address; on the domain it opens only at `/a/<linkId>` (see §9, choice 1).
- **Stops being public, archived, taken down, or its owner suspended:** 404 and off the list at once; the name is kept and works again if the page returns. **Moved** to another space: the name is dropped. **Deleted:** name deleted.
- Account joins move domains and names with the pages; deleting a space removes its domain.

**The home list [proposed].** Public, live, **named** pages of that space only: title (escaped) and date of last update, newest first, at most 100, no paging yet. Server-built HTML, no script, under the same headers and sandbox. The heading is the domain, not a person's name.

**Builds [proposed]**, in order, each on for everyone once merged (FDN-063):

| Build | What | Safe before Cloudflare for SaaS is on | Founder sees |
| --- | --- | --- | --- |
| D1 | migration; viewer's host rule, `/<name>`, `/s/<name>`, owner checks, two-origin CSP, home list, robots | no route sends another host to the viewer and no row can be live: inert. Existing tests that use other host names must be checked | nothing |
| D2 | `setPageName` and the name field (shown only when the owner has a domain) | no owner has one | nothing |
| D3 | domain capabilities, Cloudflare and DNS clients with stand-ins, cron, the screen | the screen and routes answer only when `CF_HOSTNAMES_TOKEN` is set (configuration, like a sign-in provider; not a flag) | nothing |
| D4 | the `infra/` records and the founder's steps (§5); `MANUAL.md`; first real domain | the founder's go-ahead | a domain working |
| D5 | later: preview picture by name, a smoke check on a standing domain, root domains | | |

## 9. Open choices for the founder

1. **Which public pages are on the domain's list?** Today "public" means *anyone with the link*; nothing lists them. Listing every public page would publish links that were only ever shared by hand. **Recommend:** only public pages **that have a short name**; giving the name is how you put a page on the domain. (The other way: all public pages, unnamed ones linking to their long link.)
2. **Public pages only?** **Recommend yes.** A custom domain has no sign-in; restricted pages stay in the app.
3. **Search engines on custom domains?** **Recommend no** for now (`noindex`, as `speck.page`, FDN-028); later a per-domain setting.
4. **Packaging.** **Recommend** free while you are the only user, one domain per space, product cap 50; put domains in the paid package before inviting others (FDN-092).
5. **Turn on Cloudflare for SaaS** (payment details on the account; $0 up to 100 domains). **Recommend yes, at D4,** with the cap of 50 (AP-025).
6. **A domain to test with.** D4 needs a real subdomain you control.

## 10. Risks, and what we cannot test locally

- **Stand-ins.** No test calls Cloudflare. The hostnames API and the DNS lookup are injected, with fakes like `browser-standin.ts` [code: `workers/api/test/`]. The viewer's host rule is tested in workerd by setting the request's host.
- **Only production can show:** the `*/*` route next to the Custom Domains, routes surviving deploys, the wildcard target being accepted, issuance time, O2O. D4 is checked by hand, step by step.
- **The route change is the riskiest step:** a wrong order takes the app down until the route is fixed (no data is lost).
- The daily 100,000 requests are shared by the app and every domain.
- Other people's domains on our zone bring abuse reports to our account; Cloudflare can mark a name `blocked` [verified S18]. Judge again before inviting others.
- The token on `spectral-api` can change certificates for `speck.page`.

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
