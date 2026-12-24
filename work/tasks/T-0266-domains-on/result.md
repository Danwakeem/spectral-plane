# T-0266 result

- `workers/api/wrangler.jsonc`: `CF_ZONE_ID` added to `vars` with the zone `speck.page`'s id, the same value as `infra/MANUAL.md` "Public identifiers" and `infra/dns.tf`.
- `infra/MANUAL.md`, "Going live (D4)": a state line (steps 1 to 3 reported done by the founder on 2026-12-24; the token's expiry not yet recorded; step 4 is this task).
- `scripts/deploy-guard`: ok. `bash scripts/deploy-guard.test.sh`: 723 passed.
- Not run by the author: the workers project (left to the review, in a clean clone, because the shared `node_modules` lacks a dependency).

Not verified until the deploy: that the token's permission is the one the custom-hostnames API accepts (the new token screen names it "Account: SSL and Certificates"; if it is wrong the domain screen refuses to connect and nothing else breaks), and the response shapes listed in the manual (steps 5 to 7, done with the founder).
