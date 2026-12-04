---
id: R-0004
task: T-0015
title: Infrastructure as code for Cloudflare, GitHub and PostHog setup
author: architect
date: 2026-12-04
revision: 2
status: research recommendation (informs founder decisions; is not a decision)
aps: [AP-001, AP-003, AP-012, AP-017, AP-024, AP-025]
---

# R-0004 Infrastructure as code

## Revision history

| Rev | Change |
| --- | --- |
| 1 | First recommendation. Verification failed for three reasons. **B1:** "cannot be touched" claims about unrelated resources ignored runtime reach through bindings and zone-wide DNS Write. **B2:** the plan gate missed `["create","delete"]` replacements, in-place renames and foreign live IDs. **B3:** the GitHub Administration-write leak was understated. |
| 2 | Changes, each fixed as a class (LES-005) per the executive's rulings:<br>• **Reach:** every reach claim is now stated on three separate axes: what the IaC *manages*, what a credential reaches *directly*, and what it reaches *at runtime through bindings* (§4.3). Runtime reach was already accepted in R-0003 decision 1 and is not redesigned. DNS Write covers the whole `speck.page` zone, which is dedicated to Spectral Plane (FDN-003).<br>• **Plan gate:** now specified against the plan JSON `actions` arrays, `importing`, live-ID inventory and per-type identity attributes, with required failing fixtures (§8.4).<br>• **GitHub:** the Administration-write leak table is complete. The GitHub environment and its branch policy are **removed from IaC scope**: they stay manual, with a credential-free drift check run by agents. Credential C2 is gone.<br>• **Wording:** credential-free validation, not "offline"; "fewer executable inputs", not "only candidate"; the Alchemy bootstrap objection is scoped to the `Cloudflare.state()` backend; the ruleset import form is `zones/`; the redirect rule stays manual; Custom Domain permissions are an explicit Task D go/no-go; a C3 leak row is added; harness denies are distinguished from OS isolation. |

## 0. Summary

- **Recommendation [R]: OpenTofu (HCL), narrow scope, Cloudflare only, adopted at Task D.**
  - Agents edit `infra/`. CI performs **credential-free validation** (`fmt`, `init -backend=false`, `validate` and a Bash guard).
  - The founder plans and applies from a clean `origin/main`, through a plan gate that rejects every destructive or identity-changing action (§8.4).
  - IaC manages: the two Workers' **existence** (settings stay with Wrangler); from Task D, the `speck.page` Custom Domain and its DNS records.
  - Everything else stays where it is: Wrangler (code, versions, Worker settings), `agent-flags` (PostHog flags), or the founder by hand (tokens, secret values, tags, account subdomain, budget alerts, **the GitHub environment and its branch policy**).
- **Why HCL over the TypeScript tools, despite FDN-009:** under the proposed ambient-credential workflow, Pulumi, Alchemy and SST run a Node program whose loaded packages can see the apply token. That is the exposure R-0003 §3.2 removed. An HCL plan has **fewer executable inputs**: hash-pinned provider binaries plus declarative config, which a Bash guard can check. Terraform and the hardened status quo share that property. OpenTofu is preferred over Terraform for native state encryption and the MPL licence.
- **Coverage (§2).** The Cloudflare provider v5 documents import for Workers, per-Worker workers.dev and preview settings, D1, R2, Custom Domains, DNS, rulesets, notification policies and account tokens. There is no resource for Resource Tagging, the account workers.dev subdomain or budget alerts. The GitHub provider imports the environment and its policy, but they are kept manual (§2.3). The PostHog provider imports flags, but `agent-flags` owns them.
- **Reach, stated precisely (§4.3).**
  - **The IaC manages** only addresses in `infra/` whose live IDs are in a founder-verified inventory. It never manages `sst-state` or other unrelated resources.
  - **The apply token reaches directly** the two Workers (Editor) and, from Task D, the whole `speck.page` zone's DNS. That zone is dedicated to Spectral Plane (FDN-003). It also reaches all Workers on the rare days Workers Admin is added. It has no R2, D1, token, billing or member API permission.
  - **At runtime through bindings**, any Editor-held Worker can reach every bindable resource in the account, including `sst-state` objects. This is the same reach the deploy token already has, which R-0003 decision 1 accepted.
- **State (§5):** local, encrypted with OpenTofu, under `~/.config/spectral-plane/iac/`. It holds no secrets by construction and is rebuildable from the committed `import` blocks. **$0.**
- **Value is modest:** 2 managed objects today and 6–7 after Task D. So the recommendation is to **adopt at Task D**, not before. If the founder declines HCL (AP-012), option A (a manifest, a runbook and read-only drift checks) is the fallback (§8.2).

**Key to labels.** **[V]** marks a verified fact; its source was retrieved 2026-12-04 unless stated otherwise. **[I]** marks an inference, **[A]** an assumption, and **[R]** a recommendation.

## 1. Candidates

| Candidate | What it is | Version / maturity (2026-12-04) | Licence |
| --- | --- | --- | --- |
| **Terraform** | HCL, plan/apply, provider plugins | v1.17.3, released 2026-12-02 [V: https://api.github.com/repos/hashicorp/terraform/releases] | **BUSL 1.1.** "Licensor: International Business Machines Corporation (IBM) … Additional Use Grant: You may make production use of the Licensed Work, provided Your use does not include offering the Licensed Work to third parties on a hosted or embedded basis" [V: https://raw.githubusercontent.com/hashicorp/terraform/main/LICENSE]. Our internal use is within the grant [I]. |
| **OpenTofu** | Fork of Terraform with the same HCL and providers | v1.13.11, released 2026-11-30; 31k stars [V: GitHub API, opentofu/opentofu] | MPL-2.0 [V: same; https://raw.githubusercontent.com/opentofu/opentofu/v1.13.11/LICENSE] |
| **Pulumi (TypeScript)** | A TS program that declares resources; the engine diffs them | `@pulumi/cloudflare` 6.24.0 (2026-11-12) [V: npm registry]. Its provider source imports the upstream Cloudflare Terraform provider and `tfbridge` [V: https://github.com/pulumi/pulumi-cloudflare/blob/v6.24.0/provider/resources.go, checked in verification r1]. That shows a bridge, not exact version or resource parity. | Apache-2.0 [V: npm]. Pulumi Cloud Free: "$0 … 1 user, IaC state management" [V: https://www.pulumi.com/pricing/] |
| **Alchemy v2** | "Infrastructure-as-Effects": a TS framework on Effect in which infrastructure and Worker code are one program [V: https://alchemy.run/llms.txt] | `alchemy` 2.0.0-beta.88 (2026-12-03); repository created 2025-10-22; 2.3k stars [V: npm registry, GitHub API] | Apache-2.0 [V] |
| **SST** | App framework; "SST is built on Pulumi/Terraform" [V: https://sst.dev/docs/providers/] | v4.17.2 (2026-10-08) [V: GitHub API] | MIT [V] |
| **Status quo, hardened** | `wrangler.jsonc` plus founder dashboard steps plus scripted API calls, with a desired-state manifest and a read-only drift check added | n/a | n/a |
| Also seen | `cf-terraforming`, which generates HCL and import blocks from a live account (v0.31.0, MPL-2.0) [V: GitHub API; https://github.com/cloudflare/cf-terraforming] | | |

SST's Cloudflare "home" stores state in a bucket "typically named `sst-state-<hash>`" [V: https://sst.dev/docs/state/], which is very likely the origin of the founder's `sst-state` bucket [I]. SST is an app framework that would compete with Wrangler (AP-003) and adds nothing over Pulumi for our resources. It is not evaluated further.

## 2. Coverage matrix

Legend:

- **I**: can declare and **import/adopt** the existing object without recreating it, per the provider docs' import section.
- **C**: can create, but import is not documented.
- **—**: no resource found.
- **W**: owned by Wrangler (§3).

Sources for the Terraform/OpenTofu rows:

- Cloudflare: the generated docs at `https://github.com/cloudflare/terraform-provider-cloudflare/tree/v5.29.0/docs/resources/<name>.md`.
- GitHub: `https://github.com/integrations/terraform-provider-github/tree/v6.13.0/docs/resources/`.
- PostHog: `https://github.com/PostHog/terraform-provider-posthog/tree/main/docs/resources/` (v1.1.6, released 2026-12-04; repository created 2025-11-18).

Pulumi bridges the same upstream Cloudflare provider (§1), so similar coverage is expected, but version parity is **not verified**. Alchemy claims come from `https://alchemy.run/llms-full.txt` and the pages cited. Its per-resource import behaviour is **unverified** beyond the general adoption contract (§2.2).

### 2.1 Existing resources and those Tasks B–E add (R-0003 §7)

| Resource | Terraform / OpenTofu | Alchemy v2 | Status quo | Recommended owner [R] |
| --- | --- | --- | --- | --- |
| Worker `spectral-api` (exists) and `spectral-view` (Task B): the object and its settings | **I** `cloudflare_worker`: `name`, `subdomain {enabled, previews_enabled}`, `observability`, `logpush`, `tags`, `tail_consumers`. Import `'<account_id>/<worker_id>'` [V: worker.md]. Cloudflare: "you could use just the `cloudflare_worker` resource and seamlessly use Wrangler … for Versions or Deployments" [V: https://developers.cloudflare.com/workers/platform/infrastructure-as-code/]. `name` is updated in place, not replaced: the v5.29 schema has no replacement modifier on it [V: worker/schema.go and resource.go, checked in verification r1]. A rename therefore shows as `["update"]`, which the gate rejects (§8.4). | Adopt via `Cloudflare.Worker`, but a Worker is a "Runtime" resource that "carries the code it runs" [V: llms.txt], so Alchemy would own the code and fight Wrangler [I] | Founder dashboard, then Wrangler | **IaC: existence only.** Every setting attribute is in `ignore_changes`; Wrangler owns the settings (§3). |
| Worker code, versions, deployments, bindings, crons, `vars` | **I** `cloudflare_worker_version`, `cloudflare_workers_deployment`, `cloudflare_workers_cron_trigger`, `cloudflare_workers_script` [V] | yes [V] | **W** | **W** (unchanged). The guard bans these types. |
| workers.dev on/off and preview URLs, per Worker | **I** `cloudflare_workers_script_subdomain` (`enabled`, `previews_enabled`) [V], or `cloudflare_worker.subdomain` | "control the workers.dev subdomain" [V: llms-full.txt] | **W** (`workers_dev`, `preview_urls`) | **W**. Wrangler applies them on every deploy, so a second owner would flap [I]. |
| Account workers.dev subdomain `spectral-plane` | **—** No account-level subdomain resource in the v5 docs list [V: directory listing of docs/resources] | Probably [I] | Founder, once | Manual and recorded |
| Resource tags `project=spectral-plane` | **—** "What's coming next … Terraform provider support for managing tags declaratively" [V: https://developers.cloudflare.com/changelog/post/2026-04-27-resource-tagging-public-beta/]. No tag resource in the v5 list [V]. (`cloudflare_worker.tags` is a set of strings, not key-value Resource Tagging [I].) | **C/I** `Cloudflare.Tags.AccountResourceTags`. A non-empty foreign tag set is "`Unowned`, and the engine refuses to take it over … unless `--adopt`" [V: https://alchemy.run/providers/cloudflare/tags.md] | Founder | Manual until the provider ships tags |
| D1 `spectral-prod` | **I** `cloudflare_d1_database`, `'<account_id>/<database_id>'`; D1 Read / D1 Write [V: d1_database.md] | yes [I] | Founder | **Not managed.** It only has a name, and managing it would add account-wide D1 Write to the apply token. |
| R2 `spectral-artifacts-prod` | **I** `cloudflare_r2_bucket`, `'<account_id>/<bucket_name>/<jurisdiction>'`; "Workers R2 Storage Write" [V: r2_bucket.md] | yes [I] | Founder | **Not managed.** R2 Write is account-wide, which would give the token direct API reach to `sst-state`. |
| D1 migrations | n/a | n/a | **W** (`deploy.yml`) | **W** |
| Worker secrets (`PUBLISH_KEY_HASHES`) | Only as a `secret_text` binding on a version resource [V: worker_version.md binding types], so the value would sit in state | yes [I] | Founder or CI with `wrangler secret put` | **Never IaC** |
| $1 billing budget alert | **—** Created under "**Manage Account** > **Billing** > **Billable Usage**", and the page documents no API. Budget alerts and usage notifications "measure different things" [V: https://developers.cloudflare.com/billing/manage/budget-alerts/]. `cloudflare_notification_policy` supports `billing_usage_alert` (per-product), import `'<account_id>/<policy_id>'` [V: notification_policy.md]. | — [I: not found] | Founder | Manual and recorded |
| Account API token `spectral-prod-deploy` | **I** `cloudflare_account_token`. The schema marks `value` "(String, Sensitive)", and management needs "Account API Tokens Write" [V: account_token.md]. Whether import retrieves an existing value is not documented. | `Cloudflare.ApiToken` [V] | Founder | **Never IaC** (needs a token-minting credential) |
| Custom Domain `speck.page` → `spectral-view` (Task D) | **I** `cloudflare_workers_custom_domain`, `'<account_id>/<domain_id>'`; accepted permissions "Workers Scripts Read / Write" [V: workers_custom_domain.md]. The authorization guide also requires zone Workers Routes Write and says "Custom Domains do not currently support per-Worker roles" (R-0003 §3.1, Q6). | yes [V] | Founder dashboard | **IaC, subject to the Task D go/no-go (§8.3 step 5)** |
| DNS: SPF TXT, `_dmarc` TXT, null MX, optional `www` AAAA `100::` (Task D) | **I** `cloudflare_dns_record`, `'<zone_id>/<dns_record_id>'`; DNS Read / DNS Write [V: dns_record.md] | yes [V] | Founder | **IaC.** Records Cloudflare creates for the Custom Domain are not declared [I]. |
| `www` → apex redirect rule (optional, Task D) | **I** `cloudflare_ruleset`, import `<{accounts\|zones}/{account_id\|zone_id}>/<ruleset_id>` [V: ruleset.md v5.29.0, checked in verification r1]. A Single Redirect uses a zone ruleset in phase `http_request_dynamic_redirect` [V: https://developers.cloudflare.com/rules/url-forwarding/single-redirects/terraform-example/]. | yes [I] | Founder | **Manual for now.** A zone phase ruleset holds *all* rules of that phase, so the existing zone rules must be inventoried first, and the ruleset permission is not in C1. |
| GitHub environment `production` | **I** `github_repository_environment`, import `myrepo:myenv` [V]. `PUT`/`DELETE …/environments/{environment_name}` need **Administration write**; `GET` needs **Actions read** [V: https://docs.github.com/en/rest/authentication/permissions-required-for-github-apps] | **C/I** `GitHub.Environment` [V: https://alchemy.run/github/actions-config.md] | Founder | **Manual, with an agent-run read-only drift check (§2.3)** |
| Its branch policy (exactly `main`) | **I** `github_repository_environment_deployment_policy`, import `repo:env:<policy_id>` [V]. `POST`/`DELETE …/deployment-branch-policies` need Administration write; `GET` needs Actions read [V: same page] | yes [V] | Founder | **Manual, with a drift check (§2.3)** |
| Its three secrets | **I** `github_actions_environment_secret`, but "**this does not hide it from state files**", and on import "the `value` … fields will not be populated in the state" [V: actions_environment_secret.md] | `GitHub.Secret` "re-encrypts and re-uploads on every deploy" [V] | Founder `gh secret set` | **Never IaC.** The drift check compares secret **names** only. |
| PostHog flags `spectral-*` | **I** `posthog_feature_flag`, import `project_id/feature_flag_id` [V: feature_flag.md]; auth is a "PostHog personal API key" [V: docs/index.md] | — no PostHog provider found [V] | `scripts/agent-flags` | **Not IaC.** Flags are release state that agents change on purpose; IaC would show every rollout as drift or revert it [I]. |
| PostHog billing limits | — no billing resource [V: docs/resources listing] | — | Founder | Manual and recorded |

**Count:** IaC manages **2 objects today** (the Workers, existence only). After Task D it manages **6–7**: plus the Custom Domain and 3–4 DNS records.

### 2.2 Adoption mechanics compared

- **Terraform/OpenTofu:** config-driven `import` blocks. Import "is predictable, works with CICD pipelines, and lets you preview an import operation before modifying state … The import block represents that OpenTofu imported the object and did not create it" [V: https://opentofu.org/docs/language/import/]. In plan JSON an import carries an `importing` object "in addition to anything mentioned in the actions field" [V: https://opentofu.org/docs/internals/json-format/]. The gate therefore requires `importing` **and** `["no-op"]` during adoption (§8.4).
  - To stop managing something without deleting it, use `removed { from = … lifecycle { destroy = false } }` [V: https://opentofu.org/docs/language/resources/syntax/].
  - `prevent_destroy` "does not survive" removing the resource block [V: https://opentofu.org/docs/language/resources/behavior/, per verification r1], so the gate, not `prevent_destroy`, is the deletion control.
  - `cf-terraforming generate --resource-type` fetches **all** resources of that type in the selected scope [V: https://developers.cloudflare.com/terraform/advanced-topics/import-cloudflare-resources/]. Its output must never be committed unfiltered (§8.4 inventory check).
- **Pulumi:** an `import` resource option and the `pulumi import` command; `protect` and `retainOnDelete` options [V: https://www.pulumi.com/docs/iac/concepts/options/].
- **Alchemy:**
  - **Adoption:** with no prior state, it calls `read`. An "owned" resource (proven "by inspecting tags or a naming convention") is adopted silently. An `Unowned` one fails unless `--adopt`, which applies to "the *entire* deploy … not per resource" [V: https://alchemy.run/cli/adopting-resources.md].
  - **`alchemy unsafe nuke`:** enumerates resources "in the ambient account … including resources alchemy never created" for every registered provider that has `list` and `delete` [V: https://alchemy.run/cli/nuke.md]. It has filters, a dry-run and a confirmation, so it is not automatic. It is still an account-wide deletion path that HCL tools do not ship [I].

### 2.3 Why the GitHub environment is not in IaC scope (revision 2)

- **Little to manage:** one environment and one branch rule, which change rarely.
- **Too much privilege to manage it:** applying either needs repository **Administration write** (§2.1). A leaked C2 (§4.3) could:
  - delete the `production` environment, and with it its secrets and protection rules;
  - widen the branch rule;
  - weaken branch protection;
  - delete the repository or change its settings.

  The blast radius is the whole repository, and its benefit over the founder's interactive session is small.
- **Detecting drift needs no write at all.** Reads of the environment and its branch policies need Actions read [V], and this repository is public, so unauthenticated reads of public resources work [I: per verification r1's citation of the GET endpoints; confirm in the first run].

**Recommendation [R]:** keep both manual and add `scripts/infra-drift-github` (Bash, `curl`, `jq`; agents may run it). It asserts:

- exactly one environment, `production`;
- `deployment_branch_policy` with `custom_branch_policies: true` and `protected_branches: false`;
- exactly one branch policy, name `main`, type `branch`, and no tag policies;
- no required reviewers (R-0003 decision 3);
- the secret **names** are exactly `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` and `E2E_PUBLISH_KEY` [V: the names `deploy.yml` references]. Listing secret names needs Environments read [V]; if neither the bot nor unauthenticated access can read them, the founder runs this part.

This covers R-0003 Task D criterion 4(a) as a repeatable check.

## 3. Wrangler and IaC: who owns what

Cloudflare: "It is best practice to treat Wrangler's configuration file as the source of truth for configuring a Worker". Also: "If you change your environment variables in the Cloudflare dashboard, Wrangler will override them the next time you deploy", and the same holds for routes [V: https://developers.cloudflare.com/workers/wrangler/configuration/#source-of-truth].

| Owner | Owns |
| --- | --- |
| `wrangler.jsonc` and `deploy.yml` | code, versions, deployments, rollback, bindings, `compatibility_date`, `vars`, crons, `workers_dev`, `preview_urls`, observability/logpush, D1 migrations, assets and `_headers` |
| OpenTofu (`infra/`) | Workers' existence (creation of new Workers, deletion refused by the gate); from Task D, the Custom Domain and the DNS records |
| Founder, by hand, recorded in `infra/MANUAL.md` | account subdomain, Resource Tagging, budget alerts, API tokens, all secret values, D1/R2 existence, the redirect rule, the GitHub environment and its branch policy, PostHog project settings and billing limits |
| `scripts/agent-flags` | PostHog flags |

**How the two avoid fighting:**

1. `cloudflare_worker` declares `lifecycle { ignore_changes = [subdomain, observability, logpush, tags, tail_consumers, previews_base_config] }`, so IaC never writes a setting that Wrangler writes [I: `ignore_changes` semantics].
2. The guard bans the Wrangler-owned types (§8.5).
3. `deploy-guard` already rejects `routes` and `custom_domain` in `wrangler.jsonc` (R-0003 §3.4).
4. **New Worker:** the IaC PR creates the empty Worker (founder apply, with Workers Admin for that apply only). The code PR then adds its `wrangler.jsonc`. The founder adds the Worker to `spectral-prod-deploy`'s per-Worker scope.
5. Whether `wrangler deploy` disturbs an attached Custom Domain is R-0003 Q2. The post-deploy IaC plan would show it as drift.

## 4. Credentials and trust

### 4.1 What each step needs

| Step | Needs | Evidence |
| --- | --- | --- |
| `tofu fmt -check`, `tofu validate`: **credential-free validation** | No credential. `init -backend=false` before it **downloads** providers from the public registry, checked against the lock file, unless they are already cached. So it needs network access, not credentials [I; the spike confirms]. | `validate` refers "only to the configuration and not accessing any remote services such as remote state, provider APIs" [V: https://opentofu.org/docs/cli/commands/validate/] |
| `tofu plan` | Read access to every managed object, plus the state key | standard plan behaviour [I] |
| `tofu apply` | Write access to every managed object | per-resource "Accepted Permissions" [V: §2] |
| Pulumi `preview`/`up`, Alchemy `plan`/`deploy` | The same cloud credentials, and they execute the TS program. Under ambient injection (`op run`, environment variables), the program and the packages it loads can see the token. | Pulumi's Node language host passes `os.Environ()` to the Node child [V: https://github.com/pulumi/pulumi/blob/master/sdk/nodejs/cmd/pulumi-language-nodejs/main.go, per verification r1]. Alchemy's `plan` is `deploy --dry-run`, which imports the stack [V: https://alchemy.run/cli/plan.md]. Ambient environment is Alchemy's default secrets source [V: per verification r1]. |

That last row is the deciding difference under the **proposed** workflow. It is not a universal rejection of Pulumi: a Pulumi setup with non-ambient credentials, a separate workspace and a dependency allow-list would narrow it (option C, §8.2).

### 4.2 Credential design for the recommendation

| | **C0: none** | **C1: Cloudflare `spectral-iac-apply`** | **C3: state key** |
| --- | --- | --- | --- |
| Used by | agents and CI: validation, the guard, gate fixture tests, `infra-drift-github` | founder: `scripts/infra-plan`, `scripts/infra-apply` | the same two scripts |
| Type | — | Account API token (`cfat_`) in "speck - prod" | OpenTofu `pbkdf2` passphrase for `aes_gcm` [V: https://opentofu.org/docs/language/state/encryption/] |
| Permissions | — | **Before Task D:** Workers Editor on `spectral-api` and `spectral-view` (per-Worker). **Task D adds:** zone `speck.page`: DNS Write and Workers Routes Write, plus the account-level Workers permission the Custom Domain needs (go/no-go, §8.3). **Creating a new Worker:** add Workers Admin for that apply only, then remove it. **Never:** R2, D1, API Tokens, Billing, Members, Tags, rulesets, any other zone. | — |
| Expiry | — | 30 days or less; recreated from a 1Password template [R] | permanent; rotate by re-encrypting |
| Where it lives | — | **1Password only**, injected with `op run --` into the single `infra-*` process. Never in a file, `.env`, GitHub or CI. | same |
| Runs where | everywhere | the founder's terminal, outside agent sessions, on a clean checkout where `HEAD == origin/main` | same |

**There is no C2 any more:** GitHub is out of IaC scope (§2.3).

**Trust boundary, stated honestly [I].** The founder's machine runs agents as the same OS user (R-0003 §3.2). Harness denies, such as those on `~/.config/spectral-plane/*` and `op *`, constrain **agent tool calls**. They are not OS isolation: any same-user process could read the state file or inspect a running `op run` process. The controls are:

- no IaC credential is persisted;
- C1 exists in a process only during a founder-initiated plan or apply, run when no agent session is active;
- the provider binaries are pinned by hash in `.terraform.lock.hcl`;
- the plan runs only on reviewed `main`, with module and provider sources constrained by the guard.

These are proposed controls, not a tested sandbox.

### 4.3 Reach and leak analysis (style of R-0003 §3.3)

Reach is stated on three separate axes:

- **Managed:** what OpenTofu will change on a nominal plan and apply.
- **Direct:** what the credential can do through Cloudflare's API.
- **Runtime:** what code deployed with the credential can reach through bindings, which "need no permission" on the bound resource [V: R-0003 §3.2; https://developers.cloudflare.com/workers/authorization/workers/].

**Nominal operation (no leak), what the IaC manages:** exactly the `infra/` addresses whose live IDs are in `infra/inventory.json` (§8.4): 2 Workers, and from Task D the Custom Domain and the declared DNS records. The gate rejects any change to an address or live ID outside the inventory, and any delete, replace, forget or identity change (§8.4). Neither `sst-state` nor any other unrelated resource is ever managed.

**C1 `spectral-iac-apply` leaked:**

| Axis | Before Task D (Editor on two Workers) | From Task D (+ zone DNS Write, Workers Routes Write and the Custom Domain permission) | On a Worker-creation day (+ Workers Admin) |
| --- | --- | --- | --- |
| **Direct: can** | Update, deploy, roll back, **rename** and change settings of `spectral-api` and `spectral-view` [V: Editor, R-0003 §3.1]. This is the same as `spectral-prod-deploy`. | Additionally: **create, change or delete any DNS record in `speck.page`**, and attach or detach Custom Domains in that zone. `speck.page` is dedicated to Spectral Plane (FDN-003), so every record there is the project's own and **no unrelated founder DNS is reachable**. Impact: hijacking the project's domain for phishing, redirecting traffic, adding MX/TXT records (mail spoofing), and possibly certificate issuance through proxied records [I]. **New relative to R-0003**, whose deploy token has no zone permission. | Additionally: create, update or delete **any Worker in the account**, including the founder's unrelated Workers, and change the account workers.dev subdomain [V: R-0003 §3.3] |
| **Direct: cannot** | Manage any other Worker. Use R2 or D1 APIs: no bucket or object administration, no SQL. API tokens, billing, members, tags, any other zone, another account. | Other zones; rulesets (no ruleset permission); still no R2, D1, token, billing or member APIs | still no R2, D1, token, billing or member APIs |
| **Runtime through bindings** | Code deployed to the two Workers can bind and reach **every bindable resource in the account**: D1 databases, R2 objects **including `sst-state`'s objects**, KV and so on. This is **unchanged from `spectral-prod-deploy`** and was accepted in R-0003 decision 1. | same | same, plus any Worker it creates |
| **Compared with today** | Equal to the deploy token on Workers, minus direct D1 SQL (narrower) | Adds zone-wide DNS on the dedicated domain (wider) | Adds account-wide Worker administration (wider, but only on those days) |

**C3 state key and state file leaked:**

| Can | Cannot |
| --- | --- |
| Decrypt the state (or read it directly, given same-user file access, §4.2). It reveals the account ID, zone ID, Worker IDs, the Custom Domain ID, DNS record IDs and contents, and declared settings. All of this is non-secret by construction, because the guard bans secret-bearing types. DNS contents are public anyway. | Call any Cloudflare or GitHub API: the key and state are not credentials. Change any resource. Tamper with a future apply unnoticed: OpenTofu refuses unencrypted or tampered state once `enforced = true` is set, and `infra-apply` applies only the reviewed saved plan [I: encryption-page semantics]. A replayed **old** state is not prevented by encryption [V: encryption page], but the gate's inventory and plan review would surface the resulting changes [I]. |

**For contrast, C2 (rejected): a GitHub fine-grained PAT with repository Administration write, leaked:**

| Can [V unless marked] | Cannot |
| --- | --- |
| **Delete the `production` environment.** Deletion removes "all associated secrets and protection rules" [V: https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments#deleting-an-environment; Administration write per the permissions page] | Read secret values: GitHub never returns them |
| **Change or delete the branch rule**, for example allowing `*`. A job from another ref that references `environment: production` would then receive `spectral-prod-deploy`. (The deploy workflow's own push-to-`main` trigger is unchanged; the risk is a new job on another ref.) | Write individual secrets: that needs Environments write [V] |
| Weaken branch protection and rulesets, for example removing the required `work-check` [I: Administration scope] | Push code (no Contents permission) |
| **Delete the repository**: the API permits a fine-grained PAT with Administration write, subject to owner policy [V: https://docs.github.com/en/rest/repos/repos#delete-a-repository, per verification r1]. Change settings and visibility [I]. | Act on other repositories (repository-scoped) |

That blast radius, set against one rarely changing object, is why GitHub stays manual (§2.3).

**Detection:** `cfat_` tokens are scannable (R-0003 §3.3). DNS changes appear in the zone's audit log [A: not verified here].

### 4.4 Workflow [R]

1. **Agent** edits `infra/*.tf` and, for new objects, `infra/inventory.json` entries marked `"pending"`. It never runs `plan` or `apply`.
2. **CI** (`ci-local`): `tofu fmt -check`, `tofu init -backend=false`, `tofu validate`, `scripts/infra-guard`, and `scripts/infra-gate.test.sh` (the fixtures, §8.4). No credential.
3. **Review and merge.**
4. **Founder:** `scripts/infra-plan [--adopt]` on a clean `origin/main` writes a saved plan and runs `scripts/infra-gate` on `tofu show -json <plan>`.
   - If the gate rejects, the script stops. The founder can override only for a named address, with `--allow=<address>:<reason>`, and the reason is recorded.
   - The founder pastes the gate's summary table into the PR. This is the agents' plan feedback.
5. **Founder:** `scripts/infra-apply` applies **that saved plan**. Then an agent PR updates `inventory.json` with any new live IDs.
6. **Drift:** the founder reruns `infra-plan` monthly or after dashboard changes. Agents run `infra-drift-github` at will.

Code deploys stay automatic (AP-024). Infrastructure changes get a founder gate (FDN-007, AP-025).

## 5. State

| Option | Where | Secrets? | Cost under FDN-006 | Notes |
| --- | --- | --- | --- | --- |
| **S1 [R]: local, encrypted** | `~/.config/spectral-plane/iac/terraform.tfstate`, OpenTofu `aes_gcm`/`pbkdf2` with `enforced = true`; passphrase in 1Password | **None by construction** (guard). Encryption is defence in depth. | **$0** | Agent tool calls are already denied `~/.config/spectral-plane/*` (a harness control, not OS isolation, §4.2). If lost: **rebuild by re-import** from the permanent `import` blocks and the inventory. One applier, so no locking is needed. |
| S2: R2 `spectral-iac-state`, S3 backend [V: https://developers.cloudflare.com/terraform/advanced-topics/remote-backend/] | R2 with a bucket-scoped Object R/W token | same | 100 KB = 0.0001 GB × $0.015 = **$0.0000015/month gross**; about 20 writes against 1M free Class A [V: https://developers.cloudflare.com/r2/pricing/]. $0 incremental **if** the account stays within its free allowance [A: sizes and write counts are estimates]. | A new resource and another credential. Locking on R2 is not verified [I]. |
| S3: Pulumi Cloud Free | SaaS | encrypted secrets [I] | $0 (1 user) [V] | Pulumi only |
| S4: Alchemy `Cloudflare.state()` | A Worker with a Durable Object and the Secrets Store [V: https://alchemy.run/state-store] | encrypted [V] | likely $0 [I] | **For this backend only:** a missing store is provisioned on the first `plan` outside CI; with `CI=true` it fails instead [V: state-store docs, per verification r1]. Local `.alchemy/` state does not do this. |

OpenTofu warns that encryption "does not and cannot protect the sensitive values in the state file from the person running the tofu command", that a lost key makes state "unrecoverable", and that encryption "does not protect against … replay" [V: encryption page]. All three are acceptable here: there are no sensitive values, state can be rebuilt by re-import, and the gate plus review surface replayed changes.

## 6. Agent effectiveness

| Criterion | OpenTofu / Terraform | Pulumi TS | Alchemy v2 | Status quo hardened |
| --- | --- | --- | --- | --- |
| Legible, diffable config | Declarative HCL, one block per object; `tofu fmt` normalises it [I] | TS; loops and helpers can hide intent [I] | Effect generators mixing infrastructure and runtime [V] | JSON manifest plus Bash |
| Plan / preview quality | Per-attribute diff plus a documented JSON plan with `actions`, `before`, `after` and `importing` [V: json-format page]. That allows a deterministic gate (§8.4). | `preview --diff` [I] | `plan --detailed` is "a declaration diff, **not a live-cloud drift read**" [V: plan.md]; a separate `drift` command exists [V] | none; read-only drift script |
| Determinism | Declarative; version and provider locks [I] | The program runs at preview time [I] | same [I] | scripted |
| Credential-free checks | `validate` checks "correctness of attribute names and value types" without provider APIs [V], after a network `init` | `tsc` [I] | `tsc` [I] | `jq` |
| Model familiarity [I; not measured] | Highest by proxy: the de facto standard; OpenTofu registry popularity 1365 for `cloudflare/cloudflare` [V: api.opentofu.org]. Provider v5 reshaped resources while v4 is still released (v4.52.11) [V], so models will mix in v4 syntax. `validate` catches that. | Cloudflare-specific examples are rarer (pulumi-cloudflare: 156 stars [V]) | Beta, under a year old [V] | n/a |
| Fit with FDN-009 and FDN-008/017 | A **new configuration language (HCL)** needs an AP-012 decision. Gate and guard stay Bash plus `jq`. | TS, plus the Pulumi CLI binary | TS plus an Effect framework commitment (AP-003) | perfect |

## 7. Cost, licensing and lock-in

- **Money: $0/month added** (S1). OpenTofu is free. CI adds one `init`/`validate` step [A: about 10–30 s] on a public repository [A: free Actions minutes].
- **Licence:**
  - Terraform: BUSL-1.1 under IBM; internal use is within the grant [V, §1].
  - OpenTofu: MPL-2.0, with native state and plan encryption [V].
  - Both read the same HCL and the same `cloudflare/cloudflare` provider [V: OpenTofu registry], so switching is cheap [I].
- **Lock-in:** HCL plus the Cloudflare provider is the most portable option, and Cloudflare's docs use it [V: Workers IaC and R2 backend pages]. Alchemy v2 ties infrastructure and runtime code to Effect and a beta API.
- **Maturity:** Cloudflare provider v5.29.0, cf-terraforming v0.31.0, GitHub provider v6.13.0, PostHog provider v1.1.6 [V: GitHub releases].

## 8. Recommendation

### 8.1 Option B [R]: OpenTofu, Cloudflare-only, founder-applied, adopted at Task D

Under the proposed ambient-credential workflow it has **fewer executable inputs** than the TS tools (§4.1). It has documented import for every in-scope object (§2.1), credential-free validation, and a documented plan JSON that a deterministic gate can check (§8.4). It costs $0 and adds no CI or agent credential (§4.2). Terraform would be equally acceptable apart from state encryption and the licence.

**Scope:** both Workers (existence), and at Task D the Custom Domain and DNS records. **Out of scope:** everything in the "Founder, by hand" row of §3, and PostHog.

### 8.2 Alternatives

- **A: Hardened status quo.** `infra/desired.json`, `infra/MANUAL.md` and read-only drift scripts: `infra-drift-github` (credential-free) and a founder-run Cloudflare drift check. No new language. Choose it if the founder declines HCL under AP-012. B includes A's `MANUAL.md` and the GitHub drift check anyway.
- **C: Pulumi TS.** Only if TypeScript outweighs the ambient-token exposure. Then require a separate `infra/` workspace with its own lockfile, a dependency allow-list, and per-provider credential configuration rather than ambient environment variables. Provider version parity with Terraform would need checking per resource.
- **Not recommended:** Alchemy v2 (beta, Effect commitment, adoption is stack-wide, account-wide `nuke`); SST (overlaps Wrangler).

### 8.3 Migration plan (adoption without downtime)

1. **Spike** (needs harness change H1): `tofu init -backend=false && tofu validate` on a draft `infra/` with `CLOUDFLARE_API_TOKEN` unset. It also runs the gate's fixtures (§8.4) on synthetic plan JSON.
2. **Agent PR:**
   - `versions.tf` pins OpenTofu and `cloudflare/cloudflare ~> 5.29`.
   - `.terraform.lock.hcl` is committed.
   - Encryption with `enforced = true`.
   - Two `cloudflare_worker` resources with the §3 `ignore_changes` list.
   - Permanent `import` blocks.
   - `infra/inventory.json` mapping each address to its live ID. The founder verifies the IDs against the dashboard and the `project=spectral-plane` tag listing (R-0003 §2).
   - `infra-guard`, `infra-gate` and their tests; `infra/MANUAL.md`; `infra-drift-github`.
3. **Founder:** `scripts/infra-plan --adopt`. **Acceptance:** every resource change has `importing` set, its `actions` are exactly `["no-op"]`, and its import ID is in the inventory. Anything else fails, for example a `["update"]` on import. The config is then fixed to match reality, never the resource, and the plan is rerun. An adopt-mode plan that passes creates, deletes, renames and updates nothing.
4. **Founder:** `scripts/infra-apply` of that saved plan creates state. The live resources are unchanged.
5. **Task D go/no-go.** First, the founder records which permission the Custom Domain attach actually needs (R-0003 Q6).
   - **Go:** C1 gains exactly zone DNS Write, Workers Routes Write and the Workers permission the attach needs. The agent PR adds `cloudflare_workers_custom_domain` and the DNS records with inventory entries marked `"pending"`, and the founder plans and applies through the change-mode gate.
   - **No-go:** for example, if attach needs a broader Workers permission than the founder accepts. The founder attaches the domain in the dashboard as in R-0003 Task D, and IaC manages only the DNS records, or nothing new.
   - Either way the redirect rule stays manual (§2.1).
6. **Later, optional:** notification policies; tags once the provider supports them.

**Why unrelated resources are never managed or touched by the IaC.** This is the nominal guarantee the contract asks for. Leaked-credential reach is §4.3. Four controls apply:

1. **Inventory:** the gate rejects any resource change whose address is not in `inventory.json`, or whose live ID (`importing.id`, or `before.id` on an update or no-op) differs from the inventory. Importing or updating a foreign Worker, record or bucket fails, even if config names it.
2. **No destructive or identity-changing actions:** the gate rejects every `delete` in any position, `forget`, and changes to identity attributes (§8.4).
3. **Types and permissions:** R2, D1, token and ruleset types are banned. C1 has no R2, D1 or ruleset API permission, so a config that slipped past the guard would still fail at the API.
4. **Address-scoped model:** OpenTofu plans only for addresses in config and state. It has no enumerate-and-delete command [I].

### 8.4 `scripts/infra-gate` (Bash plus `jq` on `tofu show -json <plan>`)

**Inputs:** the plan JSON, `infra/inventory.json` (`{ "<address>": { "id": "<live id>" | "pending" } }`), the mode (`adopt` or `change`), and zero or more `--allow=<address>:<reason>`.

**Per-type identity attributes** (from the v5.29.0 schemas; to be rechecked whenever the provider is bumped):

| Type | Identity attributes |
| --- | --- |
| `cloudflare_worker` | `account_id`, `name` |
| `cloudflare_workers_custom_domain` | `account_id`, `zone_id`, `hostname`, `service`, `environment` |
| `cloudflare_dns_record` | `zone_id`, `name`, `type` |

**Rules.** Each `resource_changes[]` entry is checked against all of them, and any failure rejects the whole plan:

1. **Allow-list of action arrays:** `["no-op"]`, `["update"]` or `["create"]` only. Any array containing `"delete"` is rejected; that covers `["delete"]`, `["delete","create"]` and `["create","delete"]`. OpenTofu's docs say callers can "just scan the list for `delete` to recognize all three situations where the object will be deleted" [V: json-format page]. `["forget"]`, `["read"]` and **any unknown or future value** are also rejected (default deny).
2. **Adopt mode:** every entry must have `importing`, `actions == ["no-op"]`, and `importing.id` equal to the inventory ID for that address.
3. **Change mode:**
   - an `importing` entry must match the inventory ID;
   - `["update"]` and `["no-op"]` require `change.before.id` to equal the inventory ID;
   - `["create"]` requires the inventory entry to be `"pending"`.
4. **Identity:** for `["update"]`, every identity attribute must be equal in `before` and `after`, and must not appear in `after_unknown`.
5. **Scope:** `address` must be in the inventory; `provider_name` must be `registry.opentofu.org/cloudflare/cloudflare`; `mode` must be `managed`.
6. **Plan freshness:** the plan's recorded configuration must come from a clean `HEAD == origin/main`. `infra-plan` checks this before planning.
7. **Overrides:** `--allow=<address>:<reason>` lifts **only** rules 1 and 4, for that address. It is printed in the summary, and in adopt mode it is never accepted.

**Fixtures that must fail** (synthetic plan JSON in `scripts/infra-gate.test.sh`, run in `ci-local`):

| # | Fixture |
| --- | --- |
| F1 | `["delete"]` on a Worker |
| F2 | `["delete","create"]` (replace, delete first) |
| F3 | `["create","delete"]` (create-before-destroy replace) |
| F4 | `["update"]` on `cloudflare_worker` changing `name` (rename) |
| F5 | `["update"]` on `cloudflare_workers_custom_domain` changing `hostname`, and separately `service` |
| F6 | `["update"]` on `cloudflare_dns_record` changing `name`, and separately `type` |
| F7 | `["update"]` with `name` in `after_unknown` |
| F8 | `["update"]` or `["no-op"]` whose `before.id` is not the inventory ID (a foreign Worker or record) |
| F9 | `importing.id` not in the inventory (an attempt to adopt `sst-state` or an unrelated Worker) |
| F10 | an address not in the inventory |
| F11 | `["create"]` for an inventory entry that has a live ID (not `pending`) |
| F12 | adopt mode: `["create"]` |
| F13 | adopt mode: `["update"]` on an imported resource |
| F14 | adopt mode: an entry without `importing` |
| F15 | `["forget"]` |
| F16 | `["read"]` |
| F17 | an unknown action value, for example `["frobnicate"]` |
| F18 | `provider_name` other than Cloudflare |
| F19 | `--allow` in adopt mode |
| F20 | `--allow` naming a different address from the offending one |

**Fixtures that must pass:**

| # | Fixture |
| --- | --- |
| P1 | adopt mode: all entries importing, `["no-op"]`, IDs matching |
| P2 | change mode: `["update"]` to a DNS record's `content` with the matching live ID |
| P3 | `["create"]` for a `pending` address |
| P4 | all `["no-op"]` |
| P5 | F3 with `--allow=<that address>:<reason>` in change mode (an explicit founder override) |

### 8.5 `scripts/infra-guard` (Bash, static, in `ci-local`)

It fails if `infra/`:

- uses a provider other than `cloudflare/cloudflare`, or an unpinned provider;
- has a lock file missing or out of sync;
- has any `module` block with a non-local source;
- contains `provisioner`, `local-exec`, `remote-exec`, `external`, `http`, `terraform_remote_state` or any data source;
- uses a type other than `cloudflare_worker`, `cloudflare_workers_custom_domain` or `cloudflare_dns_record`. The allow-list replaces revision 1's deny-list, so tokens, secrets, R2, D1, rulesets, Wrangler-owned types and `github_*`/`posthog_*` are all excluded;
- has a `cloudflare_worker` without the §3 `ignore_changes` list, or with a `name` lacking the `spectral-` prefix;
- has a DNS record or Custom Domain outside the `speck.page` zone variable;
- has an address in config without an inventory entry, or the reverse;
- has a backend other than `local` under `~/.config/spectral-plane/iac/`, or lacks `encryption { … enforced = true }`;
- (via `deploy-guard`) has any workflow that invokes `tofu` or `terraform` with `plan`, `apply`, `import` or `state`.

`prevent_destroy = true` is still required on every resource as a second layer, but the gate is the control, because `prevent_destroy` disappears with the block (§2.2).

### 8.6 Harness and permission changes (proposals; not made)

- **H1:** allow `tofu fmt -check*`, `tofu init -backend=false*` and `tofu validate*` for agents. Keep `tofu plan|apply|import|state|console|login|output|show|refresh`, and all `terraform`, `pulumi`, `cdk` and `sst` commands, denied.
- **H2:** deny `op *`, `*infra-plan*` and `*infra-apply*` for agents. These are harness controls, not OS isolation (§4.2).
- **H3:** CI installs OpenTofu at a pinned version with checksum verification. This is a workflow change, so the founder must approve it.
- **H4:** allow agents to run `scripts/infra-drift-github` (read-only; unauthenticated or bot `GET`s only).

## 9. Founder decisions needed

1. **When to adopt IaC.** [R] At Task D, not before. Today it would manage only the 2 Workers' existence. Until then, add `infra/MANUAL.md` and `infra-drift-github` (option A pieces).
2. **Tool:** [R] OpenTofu (§8.1–8.2). This approves HCL as a configuration language under AP-012, limited to `infra/`.
3. **Apply model:** [R] the founder plans and applies locally from `origin/main` with `op run`, through `infra-gate`. CI does credential-free validation and gate fixtures only.
4. **GitHub environment and branch policy:** [R] **keep manual**, verified by the credential-free `infra-drift-github`, and **create no GitHub IaC credential** (§2.3, §4.3).
5. **D1, R2 and the redirect ruleset in IaC:** [R] no. They would add account-wide D1/R2 API reach, or a ruleset permission and a whole-phase ruleset.
6. **State:** [R] S1, local and encrypted, rebuildable from the import blocks and the inventory.
7. **C1:** [R] create it at Task D with the §4.2 permissions and expiry, 1Password only. **Accept** the new direct reach: zone-wide DNS on the dedicated `speck.page`, plus Workers Admin on Worker-creation days. The runtime binding reach is unchanged and already accepted (R-0003 decision 1).
8. **Task D Custom Domain go/no-go:** [R] decide once its exact permission is recorded (§8.3 step 5). If no-go, attach it in the dashboard and keep only the DNS records in IaC.
9. **Manual items recorded in `infra/MANUAL.md`:** [R] approve: account subdomain, Resource Tagging, budget alerts, API tokens, secret values, D1/R2, the redirect rule, the GitHub environment, and PostHog billing limits. Flags stay with `agent-flags`.
10. **Harness changes H1–H4:** [R] approve H1, H2 and H4 now; H3 with the Task D IaC PR.

## 10. Method and limits

- **Sources** (retrieved 2026-12-04, treated as data):
  - the Cloudflare, GitHub and PostHog provider docs and release APIs;
  - developers.cloudflare.com: Workers IaC, Wrangler configuration, budget alerts, Resource Tagging, R2 backend, cf-terraforming;
  - docs.github.com: the GitHub App permissions page;
  - opentofu.org: validate, import, resource syntax, state encryption, JSON plan format;
  - the Terraform licence;
  - pulumi.com and alchemy.run pages; sst.dev; the npm and OpenTofu registries.
- Sources marked "per verification r1" were fetched by the reviewer and cited from that verification. I did not refetch them.
- **Not done:** no IaC CLI was run (harness deny), and no credential, resource or state was created.
- **Unverified and load-bearing [I]:**
  - credential-free `init` and `validate` (the spike);
  - a no-op import plan for `cloudflare_worker` with the `ignore_changes` list;
  - the Custom Domain's exact permission (R-0003 Q6, now a go/no-go);
  - whether Wrangler deploys disturb a Custom Domain (R-0003 Q2);
  - unauthenticated reads of the environment's branch policies on this public repository (first run of `infra-drift-github`).
