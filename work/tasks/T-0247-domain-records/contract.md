---
id: T-0247
title: "Custom domains: the two DNS records and the founder's $0 test steps"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-017, AP-025]
risk: boundary
---

# T-0247: the two DNS records and the founder's $0 test steps

## Objective

Before the connect screen (D3) is built, the founder tests by hand, at $0, that Cloudflare accepts a customer's subdomain pointed at a name under `*.domains.speck.page` (R-0027 §5, "A. The wildcard test"). That test needs two DNS records on `speck.page` and written steps. This task prepares both as one pull request. **The founder merges it**: merging is step 1 of their test, and CI's apply creates the records. The executive does not merge it.

Read `docs/research/R-0027-custom-domains.md` §5 only (and §2 for the cost statements you repeat), and `infra/MANUAL.md` and the files in `infra/` for how DNS records are declared, guarded and inventoried today (FDN-018 to FDN-020).

## Scope

1. In `infra/` (OpenTofu), two records on the zone `speck.page`, exactly as R-0027 §5 A step 1 gives them:
   - `origin.speck.page` `AAAA` `100::`, proxied;
   - `*.domains.speck.page` `CNAME` `origin.speck.page`, proxied.
   With whatever `infra-guard`, `infra-gate` and `inventory.json` need so the repository's own infra checks pass. Nothing else in `infra/` changes: no route, no fallback origin, no custom hostname, no token, no Worker setting.
2. `infra/MANUAL.md`: a section "Custom domains" with
   - what is already done by hand (Cloudflare for SaaS enabled on `speck.page` on 2026-12-23; fallback origin left unset; no route added);
   - the founder's test, steps 1 to 6 of R-0027 §5 A, written so they can be followed without reading the research note, with a made-up `yourdomain.com` (never a real person's domain), including: decline Advanced Certificate Manager if offered; expected error page at step 5; delete the custom hostname and the test record at the end; what to tell the executive (did both statuses reach Active, how long, any message shown);
   - what must **not** be done yet, and why: no `*/*` route to the viewer and no route at all by hand until D4 (R-0027 §5 B), since step B is only safe with D0 and D1 deployed and is not part of this test;
   - cost: $0, one custom hostname of the 100 included, deleted at the end (cite R-0027 §2; do not restate prices you have not read there);
   - the rollback rule from R-0027 §5 marked as applying from D4, not now.
3. Nothing in product code, no test of product code, no change to `scripts/deploy-guard` unless the infra checks require it.

## Acceptance criteria

1. `tofu fmt -check`, `tofu init -backend=false` and `tofu validate` pass in `infra/` (the only tofu commands an agent runs; never `plan` or `apply`), and the repository's infra checks (`scripts/infra-guard`, `scripts/infra-gate` or whatever CI runs for `infra/`, and their `.test.sh` files) pass.
2. The diff under `infra/*.tf` adds exactly the two records and nothing else; `inventory.json` (or its equivalent) lists exactly those two more.
3. `infra/MANUAL.md` reads correctly against R-0027 §5 A and B: every step present, in order, none added that creates a route, a token or a charge.
4. No account id, zone id, token, email or real customer domain is added to the repository.
5. `scripts/work-check lint` passes.

## Threat model

- **What the viewer serves.** The records alone serve nothing: no route sends any other host to a Worker, and `spectral-api` already answers 404 on other hosts (D0) and the viewer 404s any host that is not a live domain (D1). The pull request must not add a route or change a Worker's configuration, which would change that.
- **Charges (AP-025).** The records are free. Advanced Certificate Manager for `*.domains` is a paid product the dashboard may offer: the steps say to decline. No step enables a paid feature.
- **Applied only by CI.** The agent never runs `plan` or `apply` and never calls the Cloudflare API; the founder's merge is what applies.

## Budget / stopping condition

Stop and report if the records cannot be declared without widening the CI token's permissions, if the infra checks require a change outside `infra/`, `scripts/infra-*` and `work/`, or if `tofu validate` cannot run here.

Review rounds: 1
