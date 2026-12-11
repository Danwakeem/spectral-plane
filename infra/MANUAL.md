# Manually managed resources

Everything here was set up by hand (by the founder, or once by the executive through the API) and is not applied by any pipeline, with two exceptions declared in OpenTofu and applied by CI: the **existence** of the two Workers, and the three [anti-spoofing DNS records](#dns-records-managed-by-opentofu) of `speck.page` ([OpenTofu](#opentofu-applied-by-ci); FDN-018, FDN-019, R-0004 §3).

**Never write a secret value in this file, a PR, an issue or a chat.** The repository is public.

- Values are as recorded on 2026-12-04, some of them reported by the founder or executive. "Unknown" means no record states it; check the dashboard and fill it in.
- Cloudflare account: **"speck - prod"**, the only account used (R-0003 §8 decision 1). Every resource of ours in it is prefixed `spectral-`; it may hold other, unrelated resources.
- Whoever changes something below updates this file in the same change.
- Agents are never given a Cloudflare API token, deploy credential or any secret below. The agents' harness does, however, have an **authenticated Cloudflare MCP server**: under FDN-015 the executive may use it (any provisioning needs the founder's confirmation), and workers and reviewers may not. That is a harness rule, not OS isolation (R-0004 §4.2).

| Resource | Section |
| --- | --- |
| workers.dev subdomain, Workers, D1, R2, resource tags, budget alerts | [Cloudflare](#cloudflare) |
| Deploy token, publish keys | [Credentials](#credentials-and-rotation) |
| State bucket, infra tokens, passphrase, one-time setup | [OpenTofu](#opentofu-applied-by-ci) |
| Environments `production` and `infra` | [GitHub](#github) |
| Flag key, billing limits, flags | [PostHog](#posthog) |
| Domain and DNS | [Domain](#domain) |

## Cloudflare

### Public identifiers

The founder approved committing these on 2026-12-05. They are identifiers, not credentials. They also appear in `infra/inventory.json`, `infra/workers.tf` and `infra/dns.tf`.

| What | ID |
| --- | --- |
| Account "speck - prod" | `90528c07259eef641944362705203ac4` |
| Worker `spectral-api` | `f2eda54220aa48578a0be2d9e2aa99de` |
| Worker `spectral-view` | `f5e88f264d8b4041bd70e6d4c1c17e85` |
| Zone `speck.page` | `1f1f3c43f6985ef5408b3439a07d11b3` |

The account also holds unrelated founder resources (other Workers, and the R2 bucket `sst-state`). They are never imported, looked up one by one or changed by this repository. CI's collision check does list **every** Worker in the account and keeps each one's ID and name for the run.

### Account workers.dev subdomain

- **Value:** `spectral-plane`. The API is `https://spectral-api.spectral-plane.workers.dev`.
- **Change:** dashboard, Workers & Pages, the account's subdomain setting. Changing it means releasing the old name before claiming the new one (that is how this one was set), and it breaks every `workers.dev` URL, including issued view URLs on that host. Avoid it.

### Workers

| Worker | State |
| --- | --- |
| `spectral-api` | Code, settings and deploys belong to `workers/api/wrangler.jsonc` and `deploy.yml`, not to hand edits. The Worker itself was created by hand. |
| `spectral-view` | Code, settings and deploys belong to `workers/view/wrangler.jsonc` and `deploy.yml`, not to hand edits. The Worker was created by hand (as a placeholder, replaced by the first deploy of Task B). `workers.dev` on, preview URLs off. |

- **New Worker:** create it by name first (the per-Worker token scope needs it to exist), tag it, then add it to the deploy token's scope. An agent PR then adds it to `infra/` (the CI token cannot create Workers).
- CI may look up by ID, or import, only the IDs pinned in `scripts/infra-gate` ("APPROVED"), which are those above and the three [DNS records](#dns-records-managed-by-opentofu). Adding one needs a change there and approval: under FDN-022 the executive may approve Spectral Plane's own targets within approved scope, recorded in the task contract; the founder approves anything else.
- OpenTofu declares only that these two exist. It ignores every setting, so Wrangler stays their only writer.

### D1 database

- **Name:** `spectral-prod`. **ID:** `07ee53db-49de-49d3-88de-391c5c5a160c` (also in `workers/api/wrangler.jsonc`; not a secret).
- Schema changes are migrations in `workers/api/migrations/`, applied by `deploy.yml`. Do not edit the schema by hand.
- **Do not restore it** (R-0005 §6.5). A Time Travel restore overwrites the database in place: pages taken down since would show again at once, and updates saved since would be forgotten and their version numbers used again. **Nobody restores the production database under this design.** Any restore needs a separate procedure, approved by the founder, that stops both serving and writing first, and starts them again only when take-downs, migrations and history have been reconciled; repeating the take-downs afterwards is not enough. That procedure does not exist yet, so a damaged database is reported to the founder and nothing is restored.
- **Replacing it** destroys artifact metadata; it needs a founder decision.

#### Erasing a page for good (founder only, by hand; R-0005 §6.4)

Taking a page down hides it and can be undone; it deletes nothing. For content that must never come back:

1. **Take the page down** (an agent can, with `take_down_artifact`, or the executive with `scripts/agent-artifact take-down ID`), and note its artifact ID.
2. In the Cloudflare dashboard, open R2, bucket `spectral-artifacts-prod`, and delete everything under `artifacts/<artifactId>/`. Every version of the page is there.
3. If the title is private too, replace it in D1, in `artifacts` and in `versions` (both hold titles). If the page has state, its slots and changes (R-0007) are in `state_slots` and `state_changes`: they hold values that may be private too, and are deleted with the `artifacts` row (`ON DELETE CASCADE`), or by hand with `DELETE FROM state_slots WHERE artifact_id = '<artifactId>'` and the same on `state_changes`.
4. **Never put the page back.** It would show an error, not the page.

An old title can be recovered from D1's Time Travel for 7 days on the Free plan (30 on Workers Paid), which is no reason to restore: see the rule above. The pages themselves are not in D1.

### R2 bucket

- **Name:** `spectral-artifacts-prod`. R2 is subscribed on the account, so usage above the free tier is billed.
- **Replacing it** destroys stored artifacts; it needs a founder decision.

### Resource tags

- **Value:** `project=spectral-plane` on both Workers, the D1 database and the R2 bucket.
- **Change:** dashboard, Manage Account > Resource Tagging, or the Tagging API (public beta). Needs Super Administrator, Workers Admin or Tag Admin. Wrangler cannot set them.
- **List:** `GET /accounts/<account_id>/tags/resources?tag=project=spectral-plane`.

### Budget alerts

- **Values** (usage-based spend, in "speck - prod"):
  - "Spectral Budget Alert" at **$1**, enabled (R-0003 §8 decision 4).
  - "Default budget alert (auto-created)" at **$10**, created by Cloudflare.
  - There is no $5 alert (R-0003's optional second one).
- Expected usage spend is $0, so any alert needs a look.
- Alerts inform only; they neither pause nor cap usage.
- **Change:** Manage Account > Billing > Billable Usage. There is no API for it. Raising the monthly budget itself ($15, FDN-006) is a founder decision.

## Credentials and rotation

### Deploy token `spectral-prod-deploy`

- **Kind:** account API token (`cfat_…`) in "speck - prod".
- **Permissions:** Workers Editor on `spectral-api` and `spectral-view` only, and **D1 Write** (account-wide; confirmed sufficient by the first deploy). No zone, user, billing, member, token or tag permission.
- **Lifetime:** 90 days. **Created:** 2026-12-03 by the founder. **Expires:** around **2027-03-03**; rotate before then. IP filter: none.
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
- Labels in use: `e2e`, `agent:claude`, `agent:claude-code` and `founder`.
- Four files in `~/.config/spectral-plane/` on the founder's machine go with these (all `chmod 600`; none is ever committed):
  - `publish-key`: the **plaintext** key agents publish with, label `agent:claude`, read only by `scripts/agent-publish` and the executive's `scripts/agent-artifact`, both through `scripts/agent-key.lib`. 64 lowercase hex characters, optionally followed by one newline.
  - `publish-key-founder`: the founder's own **plaintext** key, label `founder`.
  - `publish-key-claude-code`: the **plaintext** key Claude Code uses over MCP, label `agent:claude-code`. The founder set it up in Claude Code's own settings; no script in this repository reads it.
  - `publish-key-hashes.json`: the local copy of the full `PUBLISH_KEY_HASHES` object (hashes only), so that one label can be changed without regenerating the others.

**Changing the secret.** The value is replaced as a whole, so every change goes through the hash file:

1. Edit `publish-key-hashes.json` so that it holds **every label in use**. A label left out stops working; without `e2e` the next deploy fails its smoke and rolls back.
2. **First use, or a missing hash:** the stored value cannot be read back. If the file does not exist yet, or you do not have a label's hash, regenerate that label's key (below). Create all the hashes before pasting anything.
3. Check the file. This must print `true`:

   ```sh
   jq -es 'length == 1 and (.[0] | type == "object" and has("e2e") and all(.[]; type == "string" and test("\\A[0-9a-f]{64}\\z")))' ~/.config/spectral-plane/publish-key-hashes.json
   ```

   It does not know which other labels you need: also compare `jq keys` on the file with the labels in use.
4. Dashboard, Workers & Pages > `spectral-api` > Settings > Variables and Secrets: set the secret `PUBLISH_KEY_HASHES` to the whole contents of the file.

`shasum` prints the hash followed by ` -` (two spaces and a dash). Only the 64 hex characters go in the file.

**Create or replace the agents' key** (founder, in a private terminal; for `founder`, use `publish-key-founder` and that label):

1. `(umask 077; openssl rand -hex 32 > ~/.config/spectral-plane/publish-key)`, then `chmod 600` the file (the mask does not change an existing file's mode).
2. Hash it without the newline: `tr -d '\n' < ~/.config/spectral-plane/publish-key | shasum -a 256`.
3. Put the hash under `agent:claude` in the hash file, then follow **Changing the secret**.

**Regenerate the e2e key** (the two sides must match, or the smoke gets 401 and the deploy rolls back):

1. In a private terminal: `KEY=$(openssl rand -hex 32)`
2. Hash it: `printf %s "$KEY" | shasum -a 256` (without the trailing ` -`). `printf %s` matters: a newline changes the hash.
3. Put the hash under `e2e` in the hash file, then follow **Changing the secret**.
4. `printf %s "$KEY" | gh secret set E2E_PUBLISH_KEY --env production --repo Danwakeem/spectral-plane`
5. `unset KEY`, then re-run the latest `deploy` run of `main`. The smoke must pass.

**Add another key:** as for the agents' key, under a new label. **Revoke:** remove the label from the hash file, then follow **Changing the secret**.

## OpenTofu (applied by CI)

**The founder never runs `tofu`** (FDN-019). Agents run only `tofu fmt -check`, `tofu init -backend=false` and `tofu validate`. `.github/workflows/infra.yml` plans, checks the plan with `scripts/infra-gate` and applies it, on pushes to `main` that change `infra/`, `scripts/infra-*` or the workflow. The first run adopted the two Workers and changed neither.

### One-time setup (founder, before the first merge)

Do the steps in order. Paste secret values only at the prompts below: never into a file, a PR, an issue or a chat. Dashboard labels are from Cloudflare's documentation and have not been checked in a live dashboard; if a choice named here is not offered, stop and tell the executive rather than picking a broader one.

**0. Check the targets.** In "speck - prod", open Workers & Pages and confirm the account ID and the Workers `spectral-api` and `spectral-view` match [Public identifiers](#public-identifiers). In Manage Account > Resource Tagging, confirm both carry `project=spectral-plane` (the executive's API read showed an empty `tags` field for both).
*Why:* the first run adopts exactly these IDs.

**1. Create the state bucket.** Dashboard, R2 object storage > Create bucket: name `spectral-iac-state`, location automatic (no jurisdiction), Standard class, public access left off. Tag it `project=spectral-plane`.
*Why:* it holds the encrypted OpenTofu state between CI runs (FDN-020). OpenTofu does not manage it. Expected cost is $0 within R2's free allowance.

**2. Create the bucket-scoped R2 token.** R2 object storage > Overview > Account Details > API Tokens > Manage > **Create Account API token**: name `spectral-iac-state`, permission **Object Read & Write**, applied to **the bucket `spectral-iac-state` only**, expiry 90 days. Keep the page open until step 5: the **Access Key ID** and **Secret Access Key** are shown once.
*Why:* CI reads and writes the state. The bucket scope keeps this key away from every other bucket, including `sst-state`. Nothing checks the scope later, so check it now.

**3. Confirm the `speck.page` records.** In the dashboard, open the zone `speck.page` > DNS > Records and review every record. Confirm to the executive that the zone holds only Spectral Plane records (it was empty at purchase), with the date. If you find a record you cannot account for, stop here: do not create the token in step 4.
*Why:* the next step grants a token write access to every record in this zone. The zone is meant to be dedicated to Spectral Plane (FDN-003), and this is checked **before** the grant, not after (R-0004 §8.4).

Records confirmed: unknown (record the date here).

**4. Create the Cloudflare infra token.** Only after step 3. Manage Account > Account API Tokens > Create Token (custom): name `spectral-iac-apply`, expiry 90 days, and exactly these two permissions:
- Workers role **Metadata Read-Only**, scope: the Workers **product** (all Workers);
- Zone > DNS > **Edit**, zone resources: **`speck.page` only**.

Nothing else. In particular **not** "Workers Scripts Read" (it also reads every Worker's source), no Editor or Admin role, no R2, D1 or token permission. Keep the value for step 5.
*Why:* CI refreshes the two Workers, lists the names of every Worker in the account and, later, writes the `speck.page` DNS records. It still sees the settings and logs of every Worker in the account (R-0004 §4.3).

**5. Create the `infra` environment and its secrets.** In a terminal with your own `gh` (repository admin):

```sh
repo=Danwakeem/spectral-plane
gh api -X PUT "repos/$repo/environments/infra" --input - <<'JSON'
{"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}
JSON
gh api -X POST "repos/$repo/environments/infra/deployment-branch-policies" -f name=main -f type=branch

# each command prompts for the value, so it stays out of shell history
gh secret set INFRA_CLOUDFLARE_API_TOKEN    --env infra --repo "$repo"   # step 4
gh secret set INFRA_STATE_ACCESS_KEY_ID     --env infra --repo "$repo"   # step 2
gh secret set INFRA_STATE_SECRET_ACCESS_KEY --env infra --repo "$repo"   # step 2

printf %s spectral-iac-state |
  gh secret set INFRA_STATE_BUCKET --env infra --repo "$repo"
printf %s https://90528c07259eef641944362705203ac4.r2.cloudflarestorage.com |
  gh secret set INFRA_STATE_ENDPOINT --env infra --repo "$repo"
```

Do not add required reviewers.
*Why:* only jobs running from `main` can read these secrets. Create the environment before merging: a job that names a missing environment creates an unprotected one.

**6. Generate the state passphrase.** In the same terminal:

```sh
openssl rand -hex 32 | tr -d '\n' | gh secret set INFRA_STATE_PASSPHRASE --env infra --repo "$repo"
```

*Why:* it encrypts the state and plan files. It is generated locally and never shown. You need no copy: a lost passphrase is replaced as under "Rotate" below. It must stay hexadecimal.

**Then check** that everything is in place, and tell the executive:

```sh
api=repos/Danwakeem/spectral-plane/environments
scripts/infra-drift-github --secrets <(gh api $api/production/secrets) \
  --infra-secrets <(gh api $api/infra/secrets)
```

It must end with `infra-drift-github: no drift`. The check reads the secret names from the workflow files, so before the merge run it from a checkout of the pull request's branch (`gh pr checkout <number>`).

### Tokens, expiry and rotation

| Credential | Created | Expires | Stored (environment `infra`) |
| --- | --- | --- | --- |
| `spectral-iac-apply` (Cloudflare) | 2026-12-06 | **2027-03-06** | `INFRA_CLOUDFLARE_API_TOKEN` |
| `spectral-state-token` (R2) | 2026-12-06 | **2027-12-06** | `INFRA_STATE_ACCESS_KEY_ID`, `INFRA_STATE_SECRET_ACCESS_KEY` |
| State passphrase | at setup | never | `INFRA_STATE_PASSPHRASE` |

The R2 token is named `spectral-state-token` (not `spectral-iac-state`, the name step 2 suggests; that is the bucket's name). It is limited to the bucket `spectral-iac-state` and expires after a year, not after 90 days: a lifetime of one year is the founder's choice, and the date above stands. An expired token makes the `infra` run fail before anything is applied.

- **Rotate a token** (before expiry, or at once if it may have leaked; revoke first if leaked): create a new one exactly as in step 2 (R2) or step 4 (Cloudflare; repeat the step 3 check first), set its secrets as in step 5, revoke the old one, record the dates here. It is proven by the next `infra` run.
- **Rotate or replace the passphrase:** run step 6 again, then delete the object `spectral-plane/infra.tfstate` in the bucket (dashboard). The next run rebuilds the state from the `import` blocks and changes nothing else. This works only while every managed object has an `import` block and its ID in `inventory.json`: check that no created object is still `pending` before deleting the state.
- **A run left the state locked** (it was killed): delete the object `spectral-plane/infra.tfstate.tflock` in the bucket, after checking that no `infra` run is in progress.
- **A run was skipped** because `main` had moved: it is applied by the next merge that changes `infra/`, `scripts/infra-*` or the workflow.

## GitHub

Repository `Danwakeem/spectral-plane`. The agents' bot has no administration permission, so only the founder changes these.

### Environments `production` and `infra`

| Setting | `production` | `infra` |
| --- | --- | --- |
| Used by | `deploy.yml` | `infra.yml` |
| Deployment branches | "Selected branches and tags", exactly one rule: **`main`**, type **branch**. No tag rules. | the same |
| Required reviewers | none (R-0003 §8 decision 3: no human gate) | none |
| Secret names | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `E2E_PUBLISH_KEY` | `INFRA_CLOUDFLARE_API_TOKEN`, `INFRA_STATE_ACCESS_KEY_ID`, `INFRA_STATE_SECRET_ACCESS_KEY`, `INFRA_STATE_BUCKET`, `INFRA_STATE_ENDPOINT`, `INFRA_STATE_PASSPHRASE` |

There are exactly these two environments.

- **Change:** repository Settings > Environments. Secrets: `gh secret set <NAME> --env <environment>`. A new secret name must also be used by that environment's workflow (and its guard), or the drift check reports it.
- **Never delete an environment** to reset it: its secrets and branch rule go with it, and a job that names a missing environment creates an unprotected one.

**Drift check** (needs the network, so it is on demand and not part of CI):

```sh
scripts/infra-drift-github   # agents and founder; no credential
```

It exits 0 for no drift, 1 for drift or an unreadable answer, and **3 when everything it could read is right but the secret names were NOT CHECKED**. Without authentication GitHub does not list them, so 3 is the usual result for agents. The founder completes the check with their own `gh` (names only; the API never returns values):

```sh
api=repos/Danwakeem/spectral-plane/environments
scripts/infra-drift-github --secrets <(gh api $api/production/secrets) \
  --infra-secrets <(gh api $api/infra/secrets)
```

Until the `infra` environment exists, the check reports it as drift.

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
| Expiry | after one year, about **2027-12-08** (reported by the founder on 2026-12-08; the exact date is not verified) |
| Stored | the key file `posthog-flags.json` in the agents' owner-only config directory (mode 0600; its path and shape are in `scripts/agent-flags --help`) |

Scope and access were verified from the founder's screenshot on 2026-12-04. The expiry was set later; the screenshot showed none.

**Rotate:** create a new personal API key with the same scope and access in PostHog's account settings; the founder replaces the value in the key file (mode 0600), never through chat; check with `bash scripts/agent-flags list`; then delete the old key. Record any expiry here.

### Billing limits

- **Current state:** the organization is on the **free plan with no active subscription**, so it cannot be charged. No billing limit is needed now. The free allowance is organization-wide.
- **If a paid plan is ever added** (a founder decision), set limits at once, at the lowest value the form accepts, $0 if allowed (R-0003 §8.8): feature flags, product analytics and every other ingestion-billed product enabled; if Logs is enabled, its ingestion limit, and no custom retention. With a limit above $0, usage can be charged up to it.
- **Change:** PostHog, organization settings > Billing. Founder only.

### Flags

Not managed by hand and not by IaC: agents use `scripts/agent-flags` (see `workers/api/README.md`, "Feature flags"). Run it as `bash scripts/agent-flags …` if direct execution fails with "No such file or directory" (see T-0017's result).

## Domain

- `speck.page` (FDN-003): registered 2026-12-02 on Cloudflare Registrar in "speck - prod", about $10.20 a year. **Expires 2027-12-02.**
- **Auto-renew: unknown.** Founder to check in the dashboard (Domain Registration).
- **Custom Domain (attached 2026-12-06):** `speck.page` is attached to `spectral-view` (production, zone root) by hand in the dashboard (R-0004 decision 8). Before that the zone had **0 DNS records** (executive API read, 2026-12-06). Attaching it made Cloudflare create a **read-only, proxied `AAAA` record** for the domain; OpenTofu neither declares nor changes it. The Wrangler configs carry no `routes`. **Deploys leave the attachment in place** (R-0003 Q2): it survived the deploy runs 47694703093 and 47707145621 on 2026-12-06. Since T-0022 the viewer's `ARTIFACT_ORIGIN` and the API's `VIEW_BASE` are both `https://speck.page`; the API stays on `spectral-api.spectral-plane.workers.dev`. `workers.dev` stays on for the viewer.
- **`www`:** not set up. A redirect rule, if ever added, stays manual.

### DNS records (managed by OpenTofu)

`speck.page` neither sends nor receives email. `infra/dns.tf` declares three records, all DNS-only with automatic TTL. They **exist**: CI created them on 2026-12-07 (infra run 47910688723), and their IDs are recorded in `inventory.json` (T-0025).

| Address (`cloudflare_dns_record.…`) | Name | Type | Content |
| --- | --- | --- | --- |
| `null_mx` | `speck.page` | MX, priority 0 | `.` (null MX, RFC 7505) |
| `spf` | `speck.page` | TXT | `"v=spf1 -all"` |
| `dmarc` | `_dmarc.speck.page` | TXT | `"v=DMARC1; p=reject"` |

- **Do not edit or delete them in the dashboard.** The next `infra` run puts an edited value back; a deleted record is **not** recreated (below). Runs happen only on merges that change `infra/`, `scripts/infra-*` or the workflow.
- **Every `infra` run needs the Custom Domain's `AAAA` at `speck.page` in the zone's record list.** Without it the gate treats the list as incomplete and rejects (`[r0b] the DNS listing lacks the AAAA record …`). If the Custom Domain was detached, attach it again.
- **Changing a value, or adding a record,** means changing `scripts/infra-guard` (`DNS_RECORDS`), `scripts/infra-gate` (`APPROVED_RECORDS`), `inventory.json` and `dns.tf` in one reviewed change. Anything that sends or receives mail for the domain needs this first.
- **Check what the world sees:** `dig +short MX speck.page`, `dig +short TXT speck.page`, `dig +short TXT _dmarc.speck.page`.

**Recording a record's ID.** Done for all three (T-0025); the recoveries below use the same steps. Right after a run that creates a record, the state holds IDs the inventory lacks, so **every later `infra` run is rejected** (`[state] … does not match an inventory state_id`) until a follow-up PR with this edit is merged. The executive reads each record's ID from Cloudflare (zone `speck.page`, DNS records; match name and type, never the `AAAA`), approves them as import targets (FDN-022) in the follow-up's task contract, and supplies them. For each record, with `<id>` its 32-digit ID and `<zone>` = `1f1f3c43f6985ef5408b3439a07d11b3`:

1. `infra/inventory.json`: replace `"pending": true` with the two ID fields, leaving `identity` as it is:
   `"import_id": "<zone>/<id>", "state_id": "<id>",`
2. `scripts/infra-gate`: add the line `cloudflare_dns_record.<label>=<zone>/<id>` inside `APPROVED_IMPORTS`.
3. Regenerate the file, which adds the `import` blocks: `scripts/infra-guard --dns infra/inventory.json >infra/dns.tf`
4. Check: `scripts/infra-guard`, `bash scripts/infra-gate.test.sh` and `bash scripts/infra-guard.test.sh`.

The run after that merge must show all five resources `["no-op"]`. An `["update"]` there means Cloudflare returns a value in another form than `dns.tf` writes it: fix the written form, do not leave it updating on every run.

**If the apply created only some records and then failed.** Nothing is deleted or recreated by hand.

1. **See it:** the `apply` step's log names what was created (`Creation complete … [id=…]`) and what failed. Compare with the zone's records in the dashboard.
2. **Record what exists** with the four steps above, for those records only; the others stay `pending`. If the cause of the failure is in the configuration, fix it in the same PR.
3. The next run is a no-op for the recorded ones and creates the rest.

The same steps cover a record that exists at Cloudflare but is missing from the state (the run is rejected with `[rule6] a DNS record with this name and type already exists`): with its ID recorded, the next run imports it. If that import is rejected with `[rule3] an import must be a no-op`, the live record differs from `dns.tf`; compare the two and fix the written form. A run killed mid-apply may also leave a [state lock](#tokens-expiry-and-rotation).

**If a managed record was deleted in the dashboard.** The run is rejected (`[rule6] create for an address that is not pending`), or fails at `plan` on its `import` block. Marking it `pending` again does **not** work: the stored state still holds the old record, so the gate rejects it. Instead:

1. First confirm that the record is really gone: no record with that name and type is in the zone (the gate does not look for duplicates of records already recorded). Then the founder, or the executive with the founder's confirmation, creates the record again in the dashboard exactly as in the table above (TXT content with its quotes, DNS only, TTL Auto).
2. A PR replaces the old ID with the new one in `inventory.json` and `APPROVED_IMPORTS`, and regenerates `dns.tf` (steps 1 to 4 above). Every other record must be recorded too, none `pending`.
3. Before merging it, delete the state object `spectral-plane/infra.tfstate` in the bucket, after checking that no `infra` run is in progress. The run then rebuilds the state: all five resources `["no-op"]` imports.

This follows the gate's rules as tested with synthetic plans; it has not been tried for real.
