---
id: T-0266
title: "Custom domains: switch the feature on (CF_ZONE_ID)"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-017, AP-025]
risk: standard
---

# T-0266: custom domains go-live step 4

## Objective

The founder reported on 2026-12-24 that custom domains are switched on at Cloudflare: the two Workers Routes and the hostnames token saved as the Worker secret `CF_HOSTNAMES_TOKEN` (`infra/MANUAL.md`, "Going live (D4)", steps 1 to 3). This is step 4: the deploy that turns the feature on in the app.

## Scope

1. Add `"CF_ZONE_ID"` to `vars` in `workers/api/wrangler.jsonc`, with the zone `speck.page`'s id exactly as in `infra/MANUAL.md`, "Public identifiers" (already public in `infra/dns.tf`).
2. `infra/MANUAL.md`, "Going live (D4)": note that steps 1 to 3 were reported done by the founder on 2026-12-24 and step 4 is this change; the token's expiry is not yet recorded (the founder has been asked).
3. Nothing else: no code, no test change unless a test pins the list of `vars`.

## Acceptance criteria

1. The id in `wrangler.jsonc` equals the one in "Public identifiers" and in `infra/dns.tf`.
2. `scripts/deploy-guard` and `bash scripts/deploy-guard.test.sh` pass; `npx vitest run --project workers` passes (the tests' own environment is unchanged: no test may start reaching Cloudflare because of this var).
3. No secret, token or account detail is added.

## Budget / stopping condition

Stop if the deploy guard refuses the new var, or if any test would call Cloudflare's API with it set.

Review rounds: 1
