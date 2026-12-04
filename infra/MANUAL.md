# Manually managed resources

Everything here was set up by hand (by the founder, or once by the executive through the API) and is not applied by any pipeline. FDN-018 (R-0004 §3 and §9) keeps it this way until Task D, and several items stay manual after that.

**Never write a secret value in this file, a PR, an issue or a chat.** The repository is public.

- Values are as recorded on 2026-12-04. "Not recorded" means no record states it; check the dashboard and fill it in.
- Cloudflare account: **"speck - prod"**, the only account used (R-0003 §8 decision 1). Every resource of ours in it is prefixed `spectral-`; it may hold other, unrelated resources.
- Whoever changes something below updates this file in the same change.
- The agents' machine holds no Cloudflare credential (R-0003 §8 decision 9).

| Resource | Section |
| --- | --- |
| workers.dev subdomain, Workers, D1, R2, resource tags, budget alert | [Cloudflare](#cloudflare) |
| Deploy token, publish keys | [Credentials](#credentials-and-rotation) |
| Environment `production` | [GitHub](#github) |
| Flag key, billing limits, flags | [PostHog](#posthog) |
| Domain and DNS | [Domain](#domain) |

## Cloudflare

### Account workers.dev subdomain

- **Value:** `spectral-plane`. The API is `https://spectral-api.spectral-plane.workers.dev`.
- **Change:** dashboard, Workers & Pages, the account's subdomain setting. Changing it means releasing the old name before claiming the new one (that is how this one was set), and it breaks every `workers.dev` URL, including issued view URLs on that host. Avoid it.

### Workers

| Worker | State |
| --- | --- |
| `spectral-api` | Code, settings and deploys belong to `workers/api/wrangler.jsonc` and `deploy.yml`, not to hand edits. The Worker itself was created by hand. |
| `spectral-view` | Placeholder until Task B. |

- **New Worker:** create it by name first (the per-Worker token scope needs it to exist), tag it, then add it to the deploy token's scope.

### D1 database

- **Name:** `spectral-prod`. **ID:** `07ee53db-49de-49d3-88de-391c5c5a160c` (also in `workers/api/wrangler.jsonc`; not a secret).
- Schema changes are migrations in `workers/api/migrations/`, applied by `deploy.yml`. Do not edit the schema by hand.
- **Replacing it** destroys artifact metadata; it needs a founder decision.

### R2 bucket

- **Name:** `spectral-artifacts-prod`. R2 is subscribed on the account, so usage above the free tier is billed.
- **Replacing it** destroys stored artifacts; it needs a founder decision.

### Resource tags

- **Value:** `project=spectral-plane` on both Workers, the D1 database and the R2 bucket.
- **Change:** dashboard, Manage Account > Resource Tagging, or the Tagging API (public beta). Needs Super Administrator, Workers Admin or Tag Admin. Wrangler cannot set them.
- **List:** `GET /accounts/<account_id>/tags/resources?tag=project=spectral-plane`.

### Budget alert

- **Value:** $1 of usage-based spend (R-0003 §8 decision 4). The optional second alert at $5: not recorded. Expected usage spend is $0, so any alert needs a look.
- Alerts inform only; they neither pause nor cap usage.
- **Change:** Manage Account > Billing > Billable Usage. There is no API for it. Raising the monthly budget itself ($15, FDN-006) is a founder decision.

## Credentials and rotation

### Deploy token `spectral-prod-deploy`

- **Kind:** account API token (`cfat_…`) in "speck - prod".
- **Permissions:** Workers Editor on `spectral-api` and `spectral-view` only, and **D1 Write** (account-wide; confirmed sufficient by the first deploy). No zone, user, billing, member, token or tag permission.
- **Lifetime:** 90 days. **Created / expires:** not recorded. IP filter: none.
- **Stored:** only as the `CLOUDFLARE_API_TOKEN` secret of the GitHub environment `production`.

**Rotate** (before expiry, or at once if it may have leaked):

1. Dashboard, Manage Account > Account API Tokens: create a new token named `spectral-prod-deploy` with exactly the permissions above, expiring in 90 days. (If it leaked, revoke the old one first.)
2. Replace the secret, pasting the value at the prompt so it stays out of shell history:
   `gh secret set CLOUDFLARE_API_TOKEN --env production --repo Danwakeem/spectral-plane`
3. Prove it works: re-run the latest `deploy` run of `main` (or let the next merge deploy). It must pass.
4. Revoke the old token.
5. Record the new expiry date here.

### Publish keys: `PUBLISH_KEY_HASHES` and `E2E_PUBLISH_KEY`

- `PUBLISH_KEY_HASHES` is a **Worker secret** on `spectral-api`: one JSON object of key label to lowercase SHA-256 hex, e.g. `{"e2e":"<64 hex>","agent:<name>":"<64 hex>"}`. A missing or malformed value means nobody can publish.
- `E2E_PUBLISH_KEY` is the **plaintext** e2e key, a secret of the GitHub environment `production`, used by `scripts/smoke`. Its hash must be the `e2e` entry above.
- Neither can be read back.

**Regenerate the e2e key** (the two sides must match, or the smoke gets 401 and the deploy rolls back):

1. In a private terminal: `KEY=$(openssl rand -hex 32)`
2. Hash it: `printf %s "$KEY" | shasum -a 256` (the 64 hex characters, without the trailing ` -`). `printf %s` matters: a newline changes the hash.
3. Dashboard, Workers & Pages > `spectral-api` > Settings > Variables and Secrets: set the secret `PUBLISH_KEY_HASHES` to the JSON object with the new `e2e` hash. The value is replaced as a whole, so **include every other label's hash** (from your password manager, or regenerate those keys too).
4. `printf %s "$KEY" | gh secret set E2E_PUBLISH_KEY --env production --repo Danwakeem/spectral-plane`
5. `unset KEY`, then re-run the latest `deploy` run of `main`. The smoke must pass.

Adding or revoking an agent key is steps 1–3 with that label; revoking is removing the label.

## GitHub

Repository `Danwakeem/spectral-plane`. The agents' bot has no administration permission, so only the founder changes these.

### Environment `production`

| Setting | Value |
| --- | --- |
| Environments | exactly one: `production` |
| Deployment branches | "Selected branches and tags", exactly one rule: **`main`**, type **branch**. No tag rules. |
| Required reviewers | none (R-0003 §8 decision 3: no human gate) |
| Secret names | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `E2E_PUBLISH_KEY` |

- **Change:** repository Settings > Environments > `production`. Secrets: `gh secret set <NAME> --env production`. A new secret name must also be used by `deploy.yml` (and `scripts/deploy-guard`), or the drift check reports it.
- **Never delete the environment** to reset it: its secrets and branch rule go with it, and a job that names a missing environment creates an unprotected one.

**Drift check** (needs the network, so it is on demand and not part of `ci-local`):

```sh
scripts/infra-drift-github   # agents and founder; no credential
```

It exits 0 for no drift, 1 for drift or an unreadable answer, and **3 when everything it could read is right but the secret names were NOT CHECKED**. Without authentication GitHub does not list them, so 3 is the usual result for agents. The founder completes the check with their own `gh` (names only; the API never returns values):

```sh
gh api repos/Danwakeem/spectral-plane/environments/production/secrets |
  scripts/infra-drift-github --secrets -
```

This replaces only the settings read in R-0003 Task D criterion 4(a), not the rejected-run test 4(b).

### Other repository settings

Branch protection of `main` and the agents' GitHub App are described in [`work/README.md`](../work/README.md).

## PostHog

The founder's single existing project, reused (FDN-016): **project 27169**, `https://us.posthog.com`. The public project token is `POSTHOG_PROJECT_TOKEN` in `workers/api/wrangler.jsonc`; it is meant to be public.

### Flag-management personal API key

| Setting | Value |
| --- | --- |
| Scope | `Feature flag: Write` only |
| Access | project 27169 only |
| Expiry | **Never** (90 days recommended; setting it is an open founder action) |
| Stored | the key file `posthog-flags.json` in the agents' owner-only config directory (mode 0600; its path and shape are in `scripts/agent-flags --help`) |

**Rotate:** create a new personal API key with the same scope and access in PostHog's account settings; the founder replaces the value in the key file (mode 0600), never through chat; check with `bash scripts/agent-flags list`; then delete the old key. Record any expiry here.

### Billing limits

- **Intent (R-0003 §6, §8):** the lowest limit the form accepts, $0 if allowed, for feature flags, product analytics and every other ingestion-billed product enabled; if Logs is enabled, its ingestion limit, and no custom retention. No paid plan.
- **Current values:** not recorded.
- The limits and free allowances are organization-wide. With a limit above $0, usage can be charged up to it.
- **Change:** PostHog, organization settings > Billing. Founder only.

### Flags

Not managed by hand and not by IaC: agents use `scripts/agent-flags` (see `workers/api/README.md`, "Feature flags"). Run it as `bash scripts/agent-flags …` if direct execution fails with "No such file or directory" (see T-0017's result).

## Domain

- `speck.page` (FDN-003) is registered in "speck - prod", about $10.20 a year. Renewal settings: not recorded.
- **Not set up yet (Task D):** attaching it to `spectral-view` as a Custom Domain (a one-off dashboard step, R-0004 decision 8), and the anti-spoofing DNS records (`v=spf1 -all`, `_dmarc` `p=reject`, null MX). From Task D the DNS records move to OpenTofu; the Custom Domain, the optional `www` redirect rule and the rest of this file stay manual.
