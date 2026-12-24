---
id: T-0260
title: "Custom domains D3: connect, check and remove a domain, with the cap and the screen"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017, AP-025]
risk: boundary
---

# T-0260: custom domains D3 — connect, check and remove a domain

## Objective

Let the Admin of a space (the person, for their Personal space) connect one subdomain of a domain they own to that space, see its state, and remove it. This is build D3 of `docs/research/R-0027-custom-domains.md` §8; read §2 (cost and the cap), §3 (statuses), §4 (ownership: the DNS record names the claim), §5 (API and credentials) and §8. D0, D1 and D2 are live: the viewer's host rule, short names and the `domains` and `page_names` tables (migration `0029`) exist. Read what they built before designing anything.

**The founder's hand test passed (2026-12-24):** Cloudflare accepted a customer's subdomain pointed at a name under `*.domains.speck.page`, and the custom hostname became Active in about one second. So the design is §4's **one record**: `CNAME <their name> → <token>.domains.speck.page`, DNS only. No TXT fallback is built.

Decisions this implements (do not reopen): FDN-101 (subdomains only), FDN-105 (public pages only: nothing here changes what is served), FDN-107 (free for now; **one domain per space; 50 overall**).

Nothing can go live from this build alone: there is no `CF_HOSTNAMES_TOKEN` in production and no `*/*` route until the founder's go-live steps (D4). Without the token the screen says domains are not available yet and every route refuses (configuration, like a sign-in provider; not a flag).

## Scope

1. **Capabilities** in `packages/core/src/capabilities.ts` (AP-009), session only (no publish key, `/v1` route or MCP tool): `getDomain`, `connectDomain`, `checkDomain`, `removeDomain`. Who: an Admin of the space; the person for Personal. The hostname is validated (a subdomain: at least three labels or a registrable-domain check you can justify; lower-cased; no wildcard, IP, port, path, `speck.page` or its subdomains, `workers.dev`, or a name already live for another owner; length limits). One row per owner that is not `removing`.
2. **Ownership, exactly as §4:** a claim gets a random token and creates nothing at Cloudflare. `checkDomain` reads the public CNAME (DNS over HTTPS) and only if it is exactly this claim's target reserves a place and creates the custom hostname. A proxied record (addresses, no CNAME) fails with words that say "set it to DNS only". A newer claim that passes the DNS check replaces an older one for the same name and takes over its `cf_id` in one write. Removal stops serving at once (the viewer must stop answering for that host in the same statement that marks the row), then deletes at Cloudflare; a failed delete is retried by the cron; the row stays `held` until Cloudflare confirms.
3. **The cap, exactly as §2:** at most 50 held hostnames, reserved in one conditional statement before the create call (the Browser Run cap and, if merged by then, the model-call cap are the pattern); a lost or failed create keeps the place and the cron reconciles by name; new domains are also refused when Cloudflare's own `used` (read at connect time and nightly) is 50 or more. The constant sits beside `SCREENSHOT_CAP`.
4. **Clients with stand-ins:** a Cloudflare custom-hostnames client (`POST`, `GET`, `PATCH` recheck, `DELETE`, the quota read; token from the secret `CF_HOSTNAMES_TOKEN`, zone id from a var) and a DNS-over-HTTPS lookup, both injected, with stand-ins like `workers/api/test/browser-standin.ts`. **No test, local run or smoke calls Cloudflare's API or a real resolver.** Outbound requests go only to the two fixed hosts; the hostname a person typed is never fetched.
5. **States** (§3, §8): waiting for DNS, issuing, live, failed (with the reason and "Check again"), removing. Treat `moved`, `blocked`, `deleted` and a timed-out certificate as failed. States move when the person presses the button and by the existing cron (`scheduled()` in `workers/api/src/index.ts`): the nightly run re-checks live domains (Cloudflare still says active and the CNAME still matches) and reads the quota; the ten-minute run finishes pending creates, deletes and issuing rows. No timers in the app (FDN-027).
6. **The screen** in the React app: in the space's settings; for Personal, on the Account page. It shows the form, then the one record to add (name and target, each with a copy button), the state, "Check again" and "Remove". When a domain is live it shows the address and reminds that only public pages with a short name appear there. No outcome message is drawn while the list is being re-read (the T-0258 lesson: check the fetcher's state). `/_api/` routes, one case each over a capability, session only with the form token and `Origin` checks like the others.
7. **The viewer:** confirm from D1's code that it serves a host only for a row that is live, and that `removing`, failed and unverified rows serve nothing; change the viewer only if that is not already so.
8. `scripts/deploy-guard` if a new var or secret name needs a rule; `infra/MANUAL.md` "Custom domains" (the token's name, permission and where it goes are already in R-0027 §5 B: make the manual's go-live section match what the code reads; record the hand test's result); `workers/api/README.md`.

Out of scope: root domains; the go-live steps; a smoke step on a standing domain; anything for publish keys or MCP; packaging.

## Acceptance criteria

1. In workerd with the stand-ins: connect → the record is shown and nothing was created at Cloudflare; check with no CNAME, a wrong target, and a proxied record → the right failed words and still nothing created; check with the right CNAME → one create call, state issuing, then live when the stand-in says both statuses are active.
2. **Ownership:** account B cannot take a name A holds live unless B's own claim passes the DNS check (then A's row is replaced and one hostname is held, not two); a pending claim blocks nobody; after A removes, B's claim on the same name fails until the DNS record names B's token.
3. **The cap:** the 51st reservation is refused before any call (show it against D1 with simultaneous attempts, as the model-call and screenshot caps are tested); a create that throws after being sent keeps its place; the cron frees it when Cloudflare says the name is not there and records the id when it is; Cloudflare's `used` ≥ 50 refuses.
4. **Authorization:** a Contributor or Viewer of a space, a stranger, a signed-out request, a request without the form token or with a wrong `Origin`, and any publish key are refused on every route; one domain per space.
5. **Removal:** the same statement that marks the row stops the viewer answering for that host (a viewer test by host); the delete is retried by the cron until confirmed; the owner can connect another name meanwhile.
6. **Without `CF_HOSTNAMES_TOKEN`:** every route refuses, the screen says domains are not available yet, and no outbound request is made.
7. One browser test of the main path (connect, see the record, check, live, remove) with the stand-ins, at one width. `npm run check`, `npm run lint:react`, the workers, view and smoke projects, `scripts/deploy-guard` and its test pass. No existing assertion changed.
8. `result.md` lists what only production can show (D4), marked not verified.

## Threat model

- **Charges (AP-025).** Each hostname past 100 on the zone is billed and Cloudflare does not stop at 100. Our cap of 50 is the only stop: reserved before the call, atomic, never freed until Cloudflare confirms. The token can create hostnames; it lives only as a Worker secret and is never logged, returned or shown.
- **What the public viewer serves** (boundary). A host is served only for a row that passed the DNS check and is live. A dangling record must never let another account serve on someone's name: the token in the CNAME target is the proof, compared exactly.
- **Server-side requests.** The Worker makes requests only to Cloudflare's API host and one fixed DNS-over-HTTPS resolver. A hostname typed by a person is data in a query, never a URL that is fetched. Validate it so it cannot change the resolver's path or the API call.
- **Who may connect.** Session only, Admin only. No key or agent path.
- **Abuse.** A signed-in stranger can make claims: unverified claims hold no place and cost nothing; claims per account are bounded.

## Budget / stopping condition

Stop and report if D1's viewer would serve a host for a row that is not live, if the `domains` table from `0029` cannot hold this design without a destructive change, or if anything would need a real call to Cloudflare or a resolver to finish. T-0257 (the model call) may merge while you work: it adds migration `0031` and touches `capabilities.ts`, `store.ts` and the rollback test's migration list; if you need a migration use `0032` and keep your additions in their own blocks.

Review rounds: 2
