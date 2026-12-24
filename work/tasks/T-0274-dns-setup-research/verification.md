---
task: T-0274
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: 58024cc1927a434570c116b38715e5cc75c92f2e
verdict: fail
---

# T-0274 verification

Two blocking findings, both fixed with a few sentences. The rest of the note holds up: nine of the summary's ten points say what their sources say.

## Blocking

1. **The largest risk of C is missing: whoever controls the customer's DNS can take the sessions of everyone who signs in there.**
   Summary points 7 and 8, "Sign-in on a customer's host" and open choice 4 present the app on a customer host as safe once pages are on another
   host. The nearest text is "Their domain joins what the session trusts" and "Only a live, verified domain may be a target".
   - The customer, or anyone who takes over their DNS, can point `app.theirdomain.com` at their own server, or proxy it through their own
     Cloudflare zone, and get a valid certificate for it. The browser then sends them the `__Host-` session cookie. `HttpOnly`,
     `SameSite`, `Secure` and host-only do not help, because the host is the right one.
   - They need no old cookie. Their server can start the hand-over with a state of its own, take the returned code from the address, and
     exchange it at our Worker. A visitor already signed in at `app.speck.page` would notice nothing. Single use, short life and binding to
     host and state do not stop this, because the attacker is the host the code is bound to.
   - "Live, verified" is not proof at that moment: the README's cron rechecks a live domain about daily, and a proxy can keep answering our check.
   - If that session is the person's ordinary one, the loss is their whole account: their Personal space and every other space, not only the
     customer's.
   - **Needed:** say this in §4 and in one line of the summary, for (a) and (c) alike, with candidate limits: a customer-host session that
     reaches only that domain's space and no account, key or sharing settings elsewhere; a short life; ended when the domain stops being
     live; a press on `app.speck.page` that names the domain before the first hand-over. Choice 4 should not be put to the founder without it.

2. **A quotation that is not in its source, and a summary claim stronger than it.** §1 quotes S15 as saying GoDaddy "now charges companies that use
   Domain Connect"; summary point 3 says the lawsuit "alleges it put requests on hold and charges for access". The page has no such words. It
   says: "according to the lawsuit, GoDaddy is now **asking** companies that use Domain Connect to make changes on domains registered at GoDaddy
   to pay a fee." Correct the quotation and write "asks for a fee". Also worth adding: a search summary of Bloomberg Law reports that the case was
   later dismissed by agreement, with prejudice (not opened).

## Suggestions

Worth fixing in the same pass:

- **GitHub's wildcard rule is misreported (§4).** The note says "host and port must still match and only the path may differ". GitHub says "the
  redirect URL's host (**excluding subdomains**) and port must exactly match", and that any subdomain matches. The conclusion (a customer's host
  never matches) stands.
- **"Worth knowing" (§4) is wrong for published pages.** It says `SameSite=Strict` "does not keep the cookie back from a request that a page on
  `speck.page` starts". A sandboxed page has an opaque origin. I tried it in Chromium 158 with two sibling hosts: an ordinary page's `fetch` and
  navigation carried the Strict cookie; the same page under `sandbox allow-scripts` sent none. (Other browsers not tried.) So (c)'s "more strongly than today" and
  "safer (… pages cross-site)" are a second line for when the sandbox is missing, not a difference in normal use.
- **The hand-over should state three more rules:** `Referrer-Policy: no-referrer` and `no-store` on the page that receives the code, and a move
  to a clean address at once; the code kept out of our logs; the exchange only with the state cookie of the browser that began it. The first
  request to the customer host arrives from another site, so a `Strict` cookie needs the same refresh page as today's GitHub callback.
- **Cloudflare ignores `state`** in the apply address (S4). The return must be recognised some other way, such as inside the signed `redirect_uri`.
- **Point 8, "cannot":** true for GitHub; Google would allow it with each host registered by hand, as §4 says.
- **Order of steps:** step 2 (an hour by hand, no code) is smaller than step 1 ("a day's work", an estimate with no basis given).
- **Point 2:** the "third of websites" is of those W3Techs surveys, and counts all of United Internet as IONOS. The body says so; the summary could.

## Sources opened (2026-12-24, page text unless marked)

| Source | Found |
| --- | --- |
| S1 specification 2.3 rev. 67 | Version, date, manual onboarding, signing, ten-minute codes: as stated |
| S3 DNS-providers list | Exactly the eleven names given; the "not listed" hosts are absent |
| S4 Cloudflare Domain Connect | Synchronous only, signature required, email, proxy status, eight hours; no fee named: as stated |
| S5 Vercel Domain Connect | Discovery, flow, signature required: as stated (the first part of the page was read; not the onboarding section) |
| S7 Getting started | Onboarding by contacting each DNS host: as stated |
| S8 SaaS plans | 100 included, $0.10 each, 50,000 at most; wildcard, custom certificates and apex Enterprise only: as stated |
| S9 Subdomain setup | Enterprise only: as stated |
| S10 Cloudflare OAuth clients (one of three pages) | Domain verification, public is permanent: as stated |
| S12 GoDaddy tokens | "Scopes limit what a token can do, but not which resource it can reach": as stated |
| S13 Entri pricing | $249 a month, 600 domains a year, month to month: as stated |
| S15 Domain Name Wire | Blocking finding 2 |
| S16 GitHub | Exact match and the 2026-08-03 date as stated; wildcard rule misreported (above) |
| S17 Google | "must exactly match one of the authorized redirect URIs": as stated |
| S20 W3Techs | 20.5, 9.7 and 3.7%: as stated |
| S22 Shopify (through a summarising fetch) | Cloudflare, GoDaddy and IONOS only: as stated |
| S29 Cloudflare changelog | Custom origin on Free, Pro and Business: as stated |
| S32 Quotas and billing | Soft limit with a warning as stated; it also has a hard threshold on non-Enterprise plans, which the note omits |

Not opened: S2, S6, S11, S14, S18, S19, S21, S23 to S28, S30, S31, S33 to S36.

## The other checks

- **Today's design:** right against `workers/view/README.md`, `workers/api/README.md` and `DOMAIN_CAP = 50` in `capabilities.ts`, except "Worth
  knowing" above.
- **Separate hosts:** (a) and (c) keep the rule and (b) gives it up, as stated. Connector addresses and the customer's other subdomains are covered.
- **No decision presented as made;** candidates are marked. The $0 claims fit the budget, and Entri is correctly put over it.
- **Contract criteria:** 1 not met until finding 1 is fixed (the founder could choose C without its main risk); 2 met:
  `scripts/work-check lint` prints `269 task(s) ok`, exit 0.
