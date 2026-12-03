# T-0011 result: INIT-003 increment 1 design and scoped Cloudflare deploy credential

- Report: [`docs/research/R-0003-init003-increment1-design.md`](../../../docs/research/R-0003-init003-increment1-design.md)
- Status: design proposal for founder approval. Nothing in it is a decision.
- Nothing was created on Cloudflare: no account access, token, `wrangler login`, deploy or DNS. No money was spent. No governance files were edited.

## What I found

1. **Architecture:**
   - Two Workers. `spectral-api` holds the single `publishArtifact` capability with HTTP and stateless MCP (`createMcpHandler`) adapters, plus D1 and R2 bindings. `spectral-view` is the artifact origin: no storage bindings, it reads via one RPC method on a service binding.
   - R2 holds immutable per-version blobs; D1 holds artifacts, versions and links.
   - Links are 130-bit random base32 ids, stored only as SHA-256 hashes.
2. **Isolation:** `workers.dev` is on the Public Suffix List (private section), so all Workers in one account are **same-site** on `<sub>.workers.dev`. The design therefore does not rely on site separation. The API uses bearer headers and no cookies. Artifacts are served with a header-only `CSP: sandbox allow-scripts …` (no `allow-same-origin`, so the document has an opaque origin), plus `connect-src 'none'`, `form-action 'none'` and `frame-ancestors 'none'`. Rule: never set cookies on `workers.dev`. Increment 3's control plane must move to a domain that is neither `speck.page` nor `workers.dev`.
3. **Credential:**
   - One **account API token** with exactly **Workers Scripts Edit + D1 Edit** on one account. No zone, user, billing, member, token or DNS permissions. 90-day expiry.
   - Stored at `~/.config/spectral-plane/cloudflare-deploy.json` (already covered by the harness denies). Used only via a proposed `scripts/agent-deploy` with fixed verbs.
   - Prod deploys come from a clean `origin/main` export with `npm ci --ignore-scripts`. Configs with `build`, `routes` or `.env` are refused.
   - A leaked token can replace any Worker and, through bindings, reach any storage **in that account**. That is why decision 1 is about which account.
4. **DIS-006:** self-host pinned `@ui-sdk/web` (Apache-2.0) under `/_sdk/` as Workers static assets, which are free and unlimited. A module script from a sandboxed (opaque-origin) document needs `Access-Control-Allow-Origin: *` on those files [inference, tested in Task C].
5. **Cost:** about $0.85/month (the already-approved domain). Arithmetic is in R-0003 §6: about 1,020 Worker requests/day against the 100,000/day free limit, with R2 and D1 far below their free tiers.
6. **Plan:**
   - A: core, API and `agent-deploy`, deployed to workers.dev.
   - B: viewer and links, with a Playwright isolation test.
   - C: self-hosted SDK.
   - D: prod on speck.page.

## Confidence

- **High:** PSL status, permission group names, token types, free-tier numbers, Custom Domain behaviour and the CSP sandbox semantics. All are cited to primary sources retrieved 2026-12-02.
- **Medium:** these are labelled [I] in the report and are covered by acceptance criteria in Tasks A–D:
  - the minimal token is enough for `wrangler deploy` (Q3);
  - module scripts need ACAO under the sandbox;
  - how `'self'` behaves in sandboxed documents.
- I tried a throwaway local browser spike for the browser claims under `$TMPDIR/spectral-plane/T-0011/`. Starting the local server was denied (`external_directory`), and I did not work around it. The spike script is left in that scratch directory for close-out cleanup.

## Founder decisions needed (details and options in R-0003 §8)

1. **Which Cloudflare account.**
   - (a) The existing account holding speck.page, recommended if it has no other Workers, R2, D1, KV or Durable Objects.
   - (b) A dedicated account with the zone moved (feasibility unverified).
2. **Approve the token:** Workers Scripts Edit and D1 Edit, account-scoped, 90 days, wrapper-only. Alternatives: add R2 Read if needed, or deploy prod only from CI. Recommendation: approve as specified.
3. **Prod API origin for increment 1.** Recommendation: `spectral-api.<sub>.workers.dev` now, and a second domain before increment 3. Never under speck.page.
4. **Per-agent publish key in increment 1.** Recommendation: yes, to stop anonymous phishing hosting.
5. **Dashboard actions:** choose the `workers.dev` subdomain now, and attach `speck.page` to `spectral-view` at Task D.
6. **Harness rules (R-0003 §3.4):** allow `scripts/agent-deploy`; deny wrangler aliases and Wrangler's OAuth cache. Also run `wrangler logout` on this machine if you have ever logged in.
7. **Toolchain:** npm, Vitest with `@cloudflare/vitest-plugin`, wrangler 4.170.0 pinned, Playwright, and a Node step in `ci-local` plus `setup-node` in the workflow.

## Proposals (for the executive; not applied)

- The `opencode.jsonc` additions in R-0003 §3.4.
- A `ci-local` Node step and an `actions/setup-node` workflow change, at Task A.
- An executive-log reminder to rotate the token every 90 days.
- Before increment 3: consider prod deploys only via a GitHub environment, with founder-only review of `.github/workflows/**`.

## Open questions

- Q1: does enabling R2 need a payment method or subscription?
- Q2: does `wrangler deploy` remove a dashboard-added Custom Domain?
- Q3: does deploy need an R2 permission for bucket bindings, or Account Settings Read?
- Q4: is D1 `batch` atomic?
- Q5: can a Registrar zone move between accounts?

## Budget

About 35 of 60 steps.
