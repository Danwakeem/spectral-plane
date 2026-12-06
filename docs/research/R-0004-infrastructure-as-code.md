---
id: R-0004
task: T-0015
title: Infrastructure as code for Cloudflare, GitHub and PostHog setup
author: architect
date: 2026-12-04
revision: 5
status: research recommendation (informs founder decisions; is not a decision)
aps: [AP-001, AP-003, AP-012, AP-017, AP-024, AP-025]
---

# R-0004 Infrastructure as code

> **Decisions since this report (read first):**
>
> - **FDN-018 (2026-12-04)** approved the §9 recommendations: adopt OpenTofu at Task D, with a narrow scope.
> - **FDN-019 (2026-12-05) amends the apply model: the founder never runs OpenTofu.**
>   - A CI workflow on push to `main` runs plan, then `infra-gate`, then apply. Its token is narrow (DNS Write on `speck.page` plus read of the Workers) and lives only in a new `main`-restricted GitHub environment, mirroring `deploy.yml`.
>   - Agents never hold that token and never run plan or apply locally. The H1 credential-free checks only are allowed.
>   - The 1Password and `op run` founder flow (§8, `infra-plan`/`infra-apply`) is superseded.
>   - Unchanged: the GitHub `production` environment stays manual, and the `speck.page` Custom Domain is attached manually by the founder (decision 8).
>   - The Task D IaC task revises §4 (credentials and the leak table) and §8 to match. Done in revision 4.
> - **FDN-020 (2026-12-05):** state lives in an R2 bucket through the S3-compatible backend, with a token limited to that bucket and enforced encryption. The founder creates both; the IaC does not manage the bucket. §5 is revised.
> - **No native Cloudflare OIDC** for API tokens was found (workers-sdk discussion #11434, a feature request). Revisit if Cloudflare adds it.

## Revision history

| Rev | Change |
| --- | --- |
| 1 | First recommendation. Verification failed for three reasons. **B1:** "cannot be touched" claims about unrelated resources ignored runtime reach through bindings and zone-wide DNS Write. **B2:** the plan gate missed `["create","delete"]` replacements, in-place renames and foreign live IDs. **B3:** the GitHub Administration-write leak was understated. |
| 2 | Changes, each fixed as a class (LES-005) per the executive's rulings:<br>• **Reach:** every reach claim is now stated on three separate axes: what the IaC *manages*, what a credential reaches *directly*, and what it reaches *at runtime through bindings* (§4.3). Runtime reach was already accepted in R-0003 decision 1 and is not redesigned. DNS Write covers the whole `speck.page` zone, which is dedicated to Spectral Plane (FDN-003).<br>• **Plan gate:** now specified against the plan JSON `actions` arrays, `importing`, live-ID inventory and per-type identity attributes, with required failing fixtures (§8.4).<br>• **GitHub:** the Administration-write leak table is complete. The GitHub environment and its branch policy are **removed from IaC scope**: they stay manual, with a credential-free drift check run by agents. Credential C2 is gone.<br>• **Wording:** credential-free validation, not "offline"; "fewer executable inputs", not "only candidate"; the Alchemy bootstrap objection is scoped to the `Cloudflare.state()` backend; the ruleset import form is `zones/`; the redirect rule stays manual; Custom Domain permissions are an explicit Task D go/no-go; a C3 leak row is added; harness denies are distinguished from OS isolation. |
| 3 | Final round (LES-007). Changes:<br>• **Task D credential reach:** the Custom Domain attach may need a **product-level** Workers permission (Editor, Admin or Scripts Write). If so, a token holding it can update, deploy, roll back and rename **every Worker in the account**, including the founder's unrelated Workers. This conditional case is now in the leak table (§4.3) and the founder decision, with options. **The recommendation changes:** the Custom Domain stays a one-off manual dashboard attach, and C1 at Task D gains only zone DNS Write (§2.1, §4.2, §8.3, §9).<br>• **infra-gate:** the inventory separates `import_id` (composite, for example `<account_id>/<worker_id>`) from `state_id` (bare), and each check compares the right one. Import blocks are checked against the inventory **before** `plan`. An override never lifts the identity or foreign-ID checks. Address moves are rejected. A pending create must match its founder-approved identity and prove its target does not exist: no matching live object in a pre-plan listing, and no address in prior state. New fixtures cover each gap, followed by "criteria for the implementation task" (§8.4).<br>• **GitHub drift check:** reports "secret names not checked" when unauthenticated access is denied (401), and leaves that part to the founder (§2.3). |
| 4 | T-0021, for FDN-019 and FDN-020. CI applies and the founder never runs OpenTofu: §4 (credentials, reach and leaks, workflow), §5 (state in R2), §8.1, §8.3 and §8.6 are rewritten; §8.4 and §8.5 gain the adaptations made in the implementation. The harness's Cloudflare MCP server is recorded (§4.2). §1–§3, §6, §7 and §10 are as researched; where they describe a founder apply or local state, this revision supersedes them. §9 records what was decided. |
| 5 | T-0023, the first resources CI creates: the three `speck.page` anti-spoofing records. Adaptations to §8.4 and §8.5, P2 narrowed, and Q2 answered (§10). |

## 0. Summary

- **Recommendation [R]: OpenTofu (HCL), narrow scope, Cloudflare only, adopted at Task D.**
  - Agents edit `infra/`. CI performs **credential-free validation** (`fmt`, `init -backend=false`, `validate` and a Bash guard).
  - CI plans and applies on pushes to `main`, through a plan gate that rejects every destructive or identity-changing action (§8.4; FDN-019).
  - IaC manages: the two Workers' **existence** (settings stay with Wrangler); from Task D, the `speck.page` DNS records. The Custom Domain attach stays a one-off manual dashboard step, because it may need an account-wide Workers permission (§4.3).
  - Everything else stays where it is: Wrangler (code, versions, Worker settings), `agent-flags` (PostHog flags), or the founder by hand (tokens, secret values, tags, account subdomain, budget alerts, **the GitHub environment and its branch policy**).
- **Why HCL over the TypeScript tools, despite FDN-009:** under the proposed ambient-credential workflow, Pulumi, Alchemy and SST run a Node program whose loaded packages can see the apply token. That is the exposure R-0003 §3.2 removed. An HCL plan has **fewer executable inputs**: hash-pinned provider binaries plus declarative config, which a Bash guard can check. Terraform and the hardened status quo share that property. OpenTofu is preferred over Terraform for native state encryption and the MPL licence.
- **Coverage (§2).** The Cloudflare provider v5 documents import for Workers, per-Worker workers.dev and preview settings, D1, R2, Custom Domains, DNS, rulesets, notification policies and account tokens. There is no resource for Resource Tagging, the account workers.dev subdomain or budget alerts. The GitHub provider imports the environment and its policy, but they are kept manual (§2.3). The PostHog provider imports flags, but `agent-flags` owns them.
- **Reach, stated precisely (§4.3).**
  - **The IaC manages** only addresses in `infra/` whose live IDs are in a founder-verified inventory. It never manages `sst-state` or other unrelated resources.
  - **The CI infra token reaches directly** the metadata, settings and logs of **every Worker in the account** (read only) and the DNS of the `speck.page` zone (write). It cannot deploy, and has no R2, D1, token, billing or member API permission. The R2 state token reaches only the state bucket (§4.3).
  - **At runtime through bindings**, any Editor-held Worker can reach every bindable resource in the account, including `sst-state` objects. This is the same reach the deploy token already has, which R-0003 decision 1 accepted.
- **State (§5):** in a dedicated R2 bucket, encrypted by OpenTofu (FDN-020). It holds no secrets by construction and is rebuildable from the committed `import` blocks. **$0** within R2's free allowance [A].
- **Value is modest:** 2 managed objects today and 5–6 after Task D. So the recommendation is to **adopt at Task D**, not before. If the founder declines HCL (AP-012), option A (a manifest, a runbook and read-only drift checks) is the fallback (§8.2).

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
| Custom Domain `speck.page` → `spectral-view` (Task D) | **I** `cloudflare_workers_custom_domain`, `'<account_id>/<domain_id>'`; accepted permissions "Workers Scripts Read / Write" [V: workers_custom_domain.md]. The authorization guide also requires zone Workers Routes Write and says "Custom Domains do not currently support per-Worker roles" (R-0003 §3.1, Q6). | yes [V] | Founder dashboard | **Manual (revision 3):** a one-off founder attach in the dashboard. The attach API accepts "Workers Editor / Workers Admin / Workers Scripts Write" [V: https://developers.cloudflare.com/api/resources/workers/subresources/domains/methods/update/], all product-level. Product-level roles apply to every Worker in the account (R-0003 §3.1). v5.29 `Create` also calls `Workers.Domains.Update`, a PUT selecting hostname and service [V: provider `workers_custom_domain/resource.go`, per verification r2]. IaC management stays an option (§9 decision 8). |
| DNS: SPF TXT, `_dmarc` TXT, null MX, optional `www` AAAA `100::` (Task D) | **I** `cloudflare_dns_record`, `'<zone_id>/<dns_record_id>'`; DNS Read / DNS Write [V: dns_record.md] | yes [V] | Founder | **IaC.** Records Cloudflare creates for the Custom Domain are not declared [I]. |
| `www` → apex redirect rule (optional, Task D) | **I** `cloudflare_ruleset`, import `<{accounts\|zones}/{account_id\|zone_id}>/<ruleset_id>` [V: ruleset.md v5.29.0, checked in verification r1]. A Single Redirect uses a zone ruleset in phase `http_request_dynamic_redirect` [V: https://developers.cloudflare.com/rules/url-forwarding/single-redirects/terraform-example/]. | yes [I] | Founder | **Manual for now.** A zone phase ruleset holds *all* rules of that phase, so the existing zone rules must be inventoried first, and the ruleset permission is not in C1. |
| GitHub environment `production` | **I** `github_repository_environment`, import `myrepo:myenv` [V]. `PUT`/`DELETE …/environments/{environment_name}` need **Administration write**; `GET` needs **Actions read** [V: https://docs.github.com/en/rest/authentication/permissions-required-for-github-apps] | **C/I** `GitHub.Environment` [V: https://alchemy.run/github/actions-config.md] | Founder | **Manual, with an agent-run read-only drift check (§2.3)** |
| Its branch policy (exactly `main`) | **I** `github_repository_environment_deployment_policy`, import `repo:env:<policy_id>` [V]. `POST`/`DELETE …/deployment-branch-policies` need Administration write; `GET` needs Actions read [V: same page] | yes [V] | Founder | **Manual, with a drift check (§2.3)** |
| Its three secrets | **I** `github_actions_environment_secret`, but "**this does not hide it from state files**", and on import "the `value` … fields will not be populated in the state" [V: actions_environment_secret.md] | `GitHub.Secret` "re-encrypts and re-uploads on every deploy" [V] | Founder `gh secret set` | **Never IaC.** The drift check compares secret **names** only. |
| PostHog flags `spectral-*` | **I** `posthog_feature_flag`, import `project_id/feature_flag_id` [V: feature_flag.md]; auth is a "PostHog personal API key" [V: docs/index.md] | — no PostHog provider found [V] | `scripts/agent-flags` | **Not IaC.** Flags are release state that agents change on purpose; IaC would show every rollout as drift or revert it [I]. |
| PostHog billing limits | — no billing resource [V: docs/resources listing] | — | Founder | Manual and recorded |

**Count:** IaC manages **2 objects today** (the Workers, existence only). After Task D it manages **5–6**: plus 3–4 DNS records. The Custom Domain stays manual unless decision 8 chooses otherwise.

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
- **Detecting drift needs no write at all.** Reads of the environment and its branch policies need Actions read [V], and this repository is public, so unauthenticated reads work. Verification r2 confirmed this: unauthenticated GETs of `/environments` and `/environments/production/deployment-branch-policies` returned 200, while `/environments/production/secrets` returned 401 "Requires authentication" [V: per verification r2].

**Recommendation [R]:** keep both manual and add `scripts/infra-drift-github` (Bash, `curl`, `jq`; agents may run it). It asserts:

- exactly one environment, `production`;
- `deployment_branch_policy` with `custom_branch_policies: true` and `protected_branches: false`;
- exactly one branch policy, name `main`, type `branch`, and no tag policies;
- no required reviewers (R-0003 decision 3);
- the secret **names** are exactly `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` and `E2E_PUBLISH_KEY` [V: the names `deploy.yml` references]. Listing secret names needs Environments read [V], and unauthenticated access gets 401. On a 401 or 403 the script prints `secret names: NOT CHECKED (requires Environments read; founder check)` and exits non-zero for that part, so a run is never reported as a complete pass. The founder runs the names check with their own `gh`.

This replaces the settings read in R-0003 Task D criterion 4(a) with a repeatable check. It does not replace 4(b), the rejected-run test.

## 3. Wrangler and IaC: who owns what

Cloudflare: "It is best practice to treat Wrangler's configuration file as the source of truth for configuring a Worker". Also: "If you change your environment variables in the Cloudflare dashboard, Wrangler will override them the next time you deploy", and the same holds for routes [V: https://developers.cloudflare.com/workers/wrangler/configuration/#source-of-truth].

| Owner | Owns |
| --- | --- |
| `wrangler.jsonc` and `deploy.yml` | code, versions, deployments, rollback, bindings, `compatibility_date`, `vars`, crons, `workers_dev`, `preview_urls`, observability/logpush, D1 migrations, assets and `_headers` |
| OpenTofu (`infra/`) | Workers' existence (creation of new Workers, deletion refused by the gate); from Task D, the DNS records in `speck.page` |
| Founder, by hand, recorded in `infra/MANUAL.md` | account subdomain, Resource Tagging, budget alerts, API tokens, all secret values, D1/R2 existence, the redirect rule, the GitHub environment and its branch policy, PostHog project settings and billing limits |
| `scripts/agent-flags` | PostHog flags |

**How the two avoid fighting:**

1. `cloudflare_worker` declares `lifecycle { ignore_changes = [subdomain, observability, logpush, tags, tail_consumers, previews_base_config] }`, so IaC never writes a setting that Wrangler writes [I: `ignore_changes` semantics].
2. The guard bans the Wrangler-owned types (§8.5).
3. `deploy-guard` already rejects `routes` and `custom_domain` in `wrangler.jsonc` (R-0003 §3.4).
4. **New Worker:** the CI token cannot create Workers (revision 4), so the founder creates it by hand and an IaC PR imports it. Creating it through IaC would need a new grant and a founder decision. The code PR then adds its `wrangler.jsonc`. The founder adds the Worker to `spectral-prod-deploy`'s per-Worker scope.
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

### 4.2 Credential design (revision 4; FDN-019, FDN-020)

Revisions 1–3 had the founder inject a token from a password manager and apply by hand. That flow is dropped. All credentials live only as secrets of the GitHub environment `infra`, whose only deployment branch is `main`.

| | **C0: none** | **C1: Cloudflare `spectral-iac-apply`** | **C3a: R2 state token** | **C3b: state passphrase** |
| --- | --- | --- | --- | --- |
| Used by | agents, PR CI: `fmt`, `init -backend=false`, `validate`, `infra-guard`, gate tests, `infra-drift-github` | `infra.yml` only: R0b, `plan`, `apply` | `infra.yml` only: the S3 backend | `infra.yml` only: state and plan encryption |
| Type | — | Account API token in "speck - prod" | R2 API token (access key and secret) | OpenTofu `pbkdf2` passphrase for `aes_gcm` [V: https://opentofu.org/docs/language/state/encryption/] |
| Permissions | — | Workers **Metadata Read-Only**, product scope; zone `speck.page` DNS Write. Nothing else. | **Object Read & Write on the state bucket only** | — |
| Expiry | — | 90 days [R] | 90 days [R] | none; rotate by re-adopting |
| Secrets | — | `INFRA_CLOUDFLARE_API_TOKEN` | `INFRA_STATE_ACCESS_KEY_ID`, `INFRA_STATE_SECRET_ACCESS_KEY`, `INFRA_STATE_BUCKET`, `INFRA_STATE_ENDPOINT` | `INFRA_STATE_PASSPHRASE` |

- **Why Metadata Read-Only.** Cloudflare maps the legacy "Workers Scripts Read" to **Content Read-Only**, which can read every Worker's source [V: https://developers.cloudflare.com/workers/authorization/workers/, retrieved 2026-12-05]. The provider lists "Workers Metadata Read-Only" among `cloudflare_worker`'s accepted permissions [V: worker.md v5.29.0]. That it suffices for refresh, import and the R0b listing is **[I]**, settled by the first run. It must be product-scoped: per-Worker grants could not show that a pending name is free.
- **No write access to Workers.** Adoption only writes state. Creating or changing a Worker through IaC would need a new grant and a founder decision; Wrangler remains the deploy path.
- C1's DNS Write is unused until the DNS records exist, but FDN-019 includes it from the start. So the founder confirms the `speck.page` record inventory **before creating C1** (§8.4 criterion 8; `infra/MANUAL.md` step 3), and again before re-creating it.

**There is no C2:** GitHub is out of IaC scope (§2.3).

**Trust boundary, stated honestly [I].**

- Agents never receive these values. But `infra.yml` runs repository code (`scripts/infra-*`, `scripts/fresh`, the provider config) with them, and agents merge to `main` (AP-024). So the real controls over C1 and C3 are review, required CI, and guards that live in the same repository. A merged change that slipped past review could use the token; its reach is the C1 row of §4.3.
- The environment's branch rule keeps the secrets from every other ref. The agents' bot has no administration permission, so it cannot widen that rule.
- Providers are pinned by hash in `.terraform.lock.hcl`, the OpenTofu release by SHA-256, and actions by commit.
- The plan output is discarded, and no plan file or plan JSON is printed or uploaded: the repository and its logs are public. Error messages from `tofu` and the provider are still logged [I].

**The harness's Cloudflare MCP server.** The agents' harness has an authenticated Cloudflare MCP server. Under FDN-015 the **executive** may use its API tools, with founder confirmation for any provisioning; **workers and the reviewer may not**. This is a harness rule, **not OS isolation**. It is none of C0–C3, and its reach is whatever that connection was authorised for, which this report has not established. The T-0021 worker saw it listed in its own tool catalog and did not call it, so technical enforcement of the rule was not tested. "Agents never hold a Cloudflare credential" (R-0003 §3) therefore does not describe the machine accurately.

### 4.3 Reach and leak analysis (style of R-0003 §3.3)

Reach is stated on three separate axes:

- **Managed:** what OpenTofu will change on a nominal plan and apply.
- **Direct:** what the credential can do through Cloudflare's API.
- **Runtime:** what code deployed with a credential can reach through bindings, which "need no permission" on the bound resource [V: https://developers.cloudflare.com/workers/authorization/workers/].

**Nominal operation, what the IaC manages:** exactly the `infra/` addresses whose IDs are in `infra/inventory.json` (§8.4): today the two Workers' existence; later the declared DNS records. The gate rejects any change to an address or ID outside the inventory, and any delete, replace, forget or identity change. Neither `sst-state`, the unrelated Workers in the account, nor the state bucket is ever managed.

| Leaked | Direct: can | Direct: cannot | Runtime |
| --- | --- | --- | --- |
| **C1** CI infra token | Create, change and delete **any DNS record in `speck.page`** (hijack the domain, redirect traffic, add MX/TXT for mail spoofing, and possibly certificate issuance [I]). Read **metadata, settings and observability data (metrics, logs, traces) of every Worker in the account, including unrelated founder Workers** [V: Metadata Read-Only]. If it is granted Content Read-Only (the old "Workers Scripts Read") instead: also all their source. | Deploy, modify, create or delete any Worker; read script content or secret values; R2, D1, tokens, billing, members; other zones or accounts [I from the grant] | none: it cannot deploy code |
| **C3a** R2 state token | Read, write, list and delete objects **in the state bucket**. It reads only ciphertext. Deleting the state puts the next run in adopt mode, where only exact no-op imports pass; garbage makes the run fail; an **older** state can be replayed (encryption does not prevent it [V: encryption page]), and the gate judges the resulting plan. | Other buckets, **including `sst-state`**; create, delete or configure buckets; any non-S3 Cloudflare API [V: object permissions apply to "specific buckets" and only to the S3 API, https://developers.cloudflare.com/r2/api/tokens/] | none |
| **C3b** passphrase | With a copy of the state, decrypt it: account, zone, Worker and record IDs, names and settings, none secret. With C3a as well, write a forged state that decrypts; the gate still checks every state ID against the inventory and still rejects destructive plans [I]. | Call any API: it is not a credential | none |

**Is the state token bucket-scoped?** That R2 can limit an Object Read & Write token to named buckets is **verified** from Cloudflare's documentation (above). That *this* token is so limited is **inferred** from the founder following `infra/MANUAL.md`: nothing in CI checks it, and testing it would mean probing other buckets.

**Runtime reach into the state bucket.** Anyone who can deploy a Worker in this account (for example with a leaked `spectral-prod-deploy`) can bind the state bucket and read, overwrite or delete its objects. Encryption protects confidentiality and integrity, not availability or replay. This is the binding reach R-0003 decision 1 accepted, now covering the state bucket too.

**For contrast, C2 (rejected): a GitHub fine-grained PAT with repository Administration write, leaked:**

| Can [V unless marked] | Cannot |
| --- | --- |
| **Delete the `production` environment.** Deletion removes "all associated secrets and protection rules" [V: https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments#deleting-an-environment; Administration write per the permissions page] | Read secret values: GitHub never returns them |
| **Change or delete the branch rule**, for example allowing `*`. A job from another ref that references `environment: production` would then receive `spectral-prod-deploy`. | Write individual secrets: that needs Environments write [V] |
| Weaken branch protection and rulesets, for example removing the required `work-check` [I: Administration scope] | Push code (no Contents permission) |
| **Delete the repository**: the API permits a fine-grained PAT with Administration write, subject to owner policy [V: https://docs.github.com/en/rest/repos/repos#delete-a-repository, per verification r1]. Change settings and visibility [I]. | Act on other repositories (repository-scoped) |

That blast radius, set against one rarely changing object, is why GitHub stays manual (§2.3).

**Detection:** `cfat_` tokens are scannable (R-0003 §3.3). DNS changes appear in the zone's audit log [A: not verified here].

### 4.4 Workflow (revision 4)

1. **Agent** edits `infra/*.tf` and `infra/inventory.json` (new objects as `"pending"`). It runs only `tofu fmt -check`, `tofu init -backend=false` and `tofu validate`.
2. **PR CI** (`ci-local`, no credential): those three, `scripts/infra-guard`, and the gate's fixtures.
3. **Review and merge.**
4. **`.github/workflows/infra.yml`** runs on a push to `main` that changes `infra/**`, `scripts/infra-*` or the workflow itself, in the `infra` environment, one run at a time and never cancelled. If `main` has moved, it skips. Otherwise, in order: preflight (all secrets present, else it fails naming them) and `infra-guard`; install the pinned OpenTofu; `init -lockfile=readonly`; read the state (`tofu show -json`); R0a; `plan` to a saved file; `show -json` of it; R0b; `infra-gate`; and **`apply` of that saved plan only**. Any failure stops the run before `apply`.
5. The gate's table (addresses, actions, changed attribute names, verdicts; no values) goes to the job summary. That is the agents' plan feedback.
6. There is no `workflow_dispatch`, input, mode switch or override.
7. **Drift:** nothing plans on a schedule; a follow-up may add one. `infra-drift-github` covers the GitHub environments.

**Known gap:** the freshness check together with the path filter means that if `main` moves, before the run starts, to a commit that does not touch those paths, the run skips and no later run applies the change until another commit touches them. Re-running does not help, since the check compares with the current head.

## 5. State

**Decided (FDN-020):** S2, an R2 bucket through the S3-compatible backend. Revisions 1–3 recommended local state (S1), which cannot work when CI applies.

| Option | Where | Secrets? | Cost under FDN-006 | Notes |
| --- | --- | --- | --- | --- |
| S1: local, encrypted | the applier's disk | none by construction | $0 | Superseded: CI has no persistent disk. |
| **S2 (decided): R2, S3 backend** [V: https://developers.cloudflare.com/terraform/advanced-topics/remote-backend/] | bucket `spectral-iac-state` (suggested), key `spectral-plane/infra.tfstate`, R2 token limited to that bucket | none by construction (guard); `aes_gcm`/`pbkdf2`, `enforced = true` for state and plan | storage alone is about $0.0000015/month gross for an assumed 100 kB (decimal) at $0.015/GB-month; operations are billed separately. **$0** incremental only while the account has unused Standard free allowance, since billable usage is rounded up [A; https://developers.cloudflare.com/r2/pricing/] | The founder creates the bucket and token (AP-025); the IaC does not manage them. Locking uses `use_lockfile`: OpenTofu 1.13.11 sends `PutObject` with `If-None-Match: *` [V: backend `s3/client.go`, per T-0021 verification], which R2 documents as atomic [V: https://developers.cloudflare.com/r2/api/s3/api/]. End-to-end locking with this bucket and credential is **untested**. The workflow's concurrency group also serialises runs. |
| S3: Pulumi Cloud Free | SaaS | encrypted secrets [I] | $0 (1 user) [V] | Pulumi only |
| S4: Alchemy `Cloudflare.state()` | A Worker with a Durable Object and the Secrets Store [V: https://alchemy.run/state-store] | encrypted [V] | likely $0 [I] | **For this backend only:** a missing store is provisioned on the first `plan` outside CI; with `CI=true` it fails instead [V: state-store docs, per verification r1]. |

- **Settings:** `region = "auto"`, path style, and the `skip_*` options an S3-compatible store needs [V: option names, OpenTofu s3 backend docs; that they suffice for R2 is [I]]. The bucket comes from `-backend-config`, the endpoint from `AWS_ENDPOINT_URL_S3`, the keys from the environment: none is in the repository.
- **Passphrase:** merged into the empty `key_provider` block through `TF_ENCRYPTION`. It is not an OpenTofu variable, because variable values are written into plan JSON [I].
- **If the state is lost or the passphrase rotated:** the permanent `import` blocks and the inventory rebuild it; the next run is in adopt mode. This holds only while every managed object has an `import` block and a `state_id`.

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

### 8.1 Option B (decided, FDN-018/019): OpenTofu, Cloudflare-only, CI-applied, adopted at Task D

Under the proposed ambient-credential workflow it has **fewer executable inputs** than the TS tools (§4.1). It has documented import for every in-scope object (§2.1), credential-free validation, and a documented plan JSON that a deterministic gate can check (§8.4). It costs $0. It adds CI credentials (§4.2, revision 4) but none that agents handle. Terraform would be equally acceptable apart from state encryption and the licence.

**Scope:** both Workers (existence), and at Task D the DNS records. The Custom Domain stays a manual one-off attach unless decision 8 chooses otherwise. **Out of scope:** everything in the "Founder, by hand" row of §3, and PostHog.

### 8.2 Alternatives

- **A: Hardened status quo.** `infra/desired.json`, `infra/MANUAL.md` and read-only drift scripts: `infra-drift-github` (credential-free) and a founder-run Cloudflare drift check. No new language. Choose it if the founder declines HCL under AP-012. B includes A's `MANUAL.md` and the GitHub drift check anyway.
- **C: Pulumi TS.** Only if TypeScript outweighs the ambient-token exposure. Then require a separate `infra/` workspace with its own lockfile, a dependency allow-list, and per-provider credential configuration rather than ambient environment variables. Provider version parity with Terraform would need checking per resource.
- **Not recommended:** Alchemy v2 (beta, Effect commitment, adoption is stack-wide, account-wide `nuke`); SST (overlaps Wrangler).

### 8.3 Migration plan (adoption without downtime; revision 4)

1. **Spike** (done, T-0021): `tofu init -backend=false` and `tofu validate` work with no credential. `init` downloads the provider from the public registry.
2. **Agent PR** (T-0021): `versions.tf` (OpenTofu 1.13.11, `cloudflare/cloudflare ~> 5.29` locked at 5.29.0, backend, encryption), two `cloudflare_worker` resources with the §3 `ignore_changes` list and `prevent_destroy`, permanent `import` blocks, `inventory.json`, guard, gate, tests and `infra.yml`. The founder approved committing the account and Worker IDs as public identifiers (2026-12-05).
3. **Founder, once, before the merge:** the setup in `infra/MANUAL.md` (bucket, R2 token, confirmation of the `speck.page` record inventory, then the Cloudflare token with DNS Write, `infra` environment, passphrase).
4. **First run on `main`:** the state is empty, so it is in adopt mode. **Acceptance:** R0a passes; every resource change has `importing.id == import_id`, `actions` exactly `["no-op"]`, and `after.id == state_id`. Anything else fails and nothing is applied; the config or inventory is fixed to match reality, never the resource. The apply then writes state and changes no Worker.
5. **Later Task D PRs.**
   1. The founder re-checks the `speck.page` records confirmed in step 3, so the DNS entries start from the zone as it is.
   2. The founder attaches the Custom Domain in the dashboard (decision 8).
   3. An agent PR adds the DNS records as `pending` entries with approved identities, and extends the guard to `cloudflare_dns_record`. The change-mode gate (rule 6 and R0b) proves each record is new.
   4. After a create, the next agent PR records its ID (`state_id`, `import_id`, `import` block). Until then the gate rejects every run, because state holds an ID the inventory lacks.

   The redirect rule stays manual (§2.1).
6. **Later, optional:** notification policies; tags once the provider supports them.

**Why unrelated resources are never managed or touched by the IaC.** This is the nominal guarantee the contract asks for. Leaked-credential reach is §4.3. Four controls apply:

1. **Inventory:**
   - Import blocks must match inventory `import_id`s before planning (R0a), so a foreign target is never even read through import.
   - The gate rejects any change whose address is not in the inventory, whose `importing.id` differs from `import_id`, or whose `before.id` differs from `state_id`.
   - A pending create must prove its target does not already exist (rule 6).
2. **No destructive or identity-changing actions:** the gate rejects every `delete` in any position, `forget`, state moves and identity changes. A replacement override never lifts the ID or identity checks (§8.4).
3. **Types and permissions:** only `cloudflare_worker` and the three DNS records (§8.4) are allowed. C1 cannot write Workers and has no R2, D1 or ruleset API permission, so a config that slipped past the guard would still fail at the API.
4. **Address-scoped model:** OpenTofu plans only for addresses in config and state. It has no enumerate-and-delete command [I].

### 8.4 `scripts/infra-gate` (Bash plus `jq` on `tofu show -json <plan>`)

**Inventory** (`infra/inventory.json`). Each address has an entry of one of two shapes.

Existing objects:

```json
{ "cloudflare_worker.api": {
    "import_id": "<account_id>/<worker_id>",
    "state_id":  "<worker_id>",
    "identity":  { "account_id": "<account_id>", "name": "spectral-api" } } }
```

Planned objects:

```json
{ "cloudflare_dns_record.spf": {
    "pending":  true,
    "identity": { "zone_id": "<zone_id>", "name": "speck.page", "type": "TXT" } } }
```

Import IDs and state IDs are different strings. OpenTofu's `importing.id` is the original lookup ID [V: json-format page]. The v5.29 provider parses a composite `parent/resource` import ID and stores only the bare resource ID in `id` [V: `worker`, `workers_custom_domain` and `dns_record` `resource.go`, per verification r2]. So:

- `import_id` is compared **only** with `importing.id` and with the config's `import` blocks;
- `state_id` is compared **only** with `change.before.id`, and with `change.after.id` for imports, when known.

**Per-type identity attributes** (from the v5.29.0 schemas; to be rechecked whenever the provider is bumped):

| Type | Identity attributes |
| --- | --- |
| `cloudflare_worker` | `account_id`, `name` |
| `cloudflare_workers_custom_domain` (only if decision 8 chooses IaC) | `account_id`, `zone_id`, `hostname`, `service`, `environment` |
| `cloudflare_dns_record` | `zone_id`, `name`, `type` |

**Pre-plan checks** (in `infra.yml`; see the adaptations below for R0b's position). The provider's `ImportState` already calls the API before any post-plan gate runs, so foreign IDs are rejected before planning:

- **R0a:** every `import` block's `to` and `id` must equal an inventory entry's address and `import_id`, character for character. No import may target a `pending` or unknown address.
- **R0b, live listing:** using C1's read access, list the objects a pending create could collide with: DNS records in `speck.page`, Worker names in the account, and (only for decision 8 option b) Custom Domains. Write the result to a temporary JSON file for the gate. If any listing call fails, the run fails; it never assumes "absent".

**Gate rules (post-plan).** Each `resource_changes[]` entry is checked against all of the rules, and any failure rejects the whole plan. Rules marked **(N)** can never be overridden.

1. **Actions allow-list:** only `["no-op"]`, `["update"]` and `["create"]`. Every array containing `"delete"` is rejected: `["delete"]`, `["delete","create"]`, `["create","delete"]`. OpenTofu's docs say callers can "just scan the list for `delete` to recognize all three situations where the object will be deleted" [V: json-format page]. Also rejected: `["forget"]`, `["forget","create"]`, `["read"]`, and any unknown value.
2. **(N) Scope:** `address` is in the inventory; `mode` is `managed`; `provider_name` is `registry.opentofu.org/cloudflare/cloudflare`; and **`previous_address` is absent**, so state moves are rejected.
3. **(N) Imports:** if `importing` is present, `importing.id == import_id` for that address. When `change.after.id` is known, it must equal `state_id`.
4. **(N) Existing objects:** for every entry whose address has a `state_id` and whose action array contains anything other than `create` alone, `change.before.id == state_id`. That includes `["no-op"]`, `["update"]` and any overridden replacement. A `before.id` equal to the **composite** `import_id` also fails.
5. **(N) Identity:**
   - For `["update"]` and any overridden replacement: every identity attribute in `before`, and also in `after`, equals the inventory `identity`. No identity attribute appears in `after_unknown`.
   - For `["create"]`: every identity attribute in `after` equals the pending entry's `identity`, and none is unknown.
6. **(N) Pending creates prove the target is new.** `["create"]` is allowed only when all of these hold:
   - the inventory entry is `pending` (it has no `state_id`);
   - the address is **not** in the plan's `prior_state`;
   - **no object in the R0b live listing matches the entry's identity**: the same DNS `zone_id`+`name`+`type`, the same Worker `name`, or the same Custom Domain `hostname`;
   - no other inventory entry has the same identity.

   For Custom Domains this matters because v5.29 `Create` performs the attach PUT (§2.1), so an existing attachment would be silently retargeted.
7. **Adopt mode:** every entry has `importing`, actions are exactly `["no-op"]`, and rules 2–5 hold. No `create`, no overrides.
8. **Plan freshness:** the run plans only if its commit is still the head of `main` (`scripts/fresh`).
9. **Override:** `--allow-replace=<address>:<reason>`, in change mode only.
   - It lifts **only** rule 1, and only for `["delete","create"]` or `["create","delete"]` at that one address.
   - Rules 2–6 still apply in full, including `before.id == state_id` and identity equality, so a replacement override can never touch a foreign or renamed object.
   - It cannot permit `["delete"]` alone, `forget`, `read` or unknown actions.
   - It is printed in the summary with its reason.

**Fixtures that must fail** (synthetic, provider-shaped plan JSON in `scripts/infra-gate.test.sh`, run in `ci-local`):

| # | Fixture |
| --- | --- |
| F1 | `["delete"]` on a Worker |
| F2 | `["delete","create"]` (replace, delete first) |
| F3 | `["create","delete"]` (create-before-destroy replace) |
| F4 | `["update"]` on `cloudflare_worker` changing `name` (rename) |
| F5 | `["update"]` on `cloudflare_workers_custom_domain` changing `hostname`, and separately `service` |
| F6 | `["update"]` on `cloudflare_dns_record` changing `name`, and separately `type` |
| F7 | `["update"]` with `name` in `after_unknown` |
| F8 | `["update"]` or `["no-op"]` whose `before.id` is not the inventory `state_id` (a foreign Worker or record) |
| F9 | `importing.id` not equal to the inventory `import_id` (an attempt to adopt `sst-state` or an unrelated Worker) |
| F10 | an address not in the inventory |
| F11 | `["create"]` for an inventory entry that has a `state_id` (not pending) |
| F12 | adopt mode: `["create"]` |
| F13 | adopt mode: `["update"]` on an imported resource |
| F14 | adopt mode: an entry without `importing` |
| F15 | `["forget"]`, and separately `["forget","create"]` |
| F16 | `["read"]` |
| F17 | an unknown action value, for example `["frobnicate"]`, with and without `--allow-replace` |
| F18 | `provider_name` other than Cloudflare |
| F19 | `--allow-replace` in adopt mode |
| F20 | `--allow-replace` naming a different address from the offending one |
| **F21** (ID shapes) | adopt mode: `importing.id` is the **bare** Worker ID when the inventory `import_id` is `acct/worker` |
| **F22** (ID shapes) | change mode: `["no-op"]` whose `before.id` equals the **composite** `import_id` rather than `state_id` |
| **F23** (ID shapes) | adopt mode: `importing.id` matches, but a known `after.id` differs from `state_id` |
| **F24** (ID shapes, pre-plan R0a) | config contains an `import` block whose `id` is not any inventory `import_id`, for example `<account_id>/sst-state/default` or an unrelated Worker. It must fail **before** `tofu plan` runs. |
| **F25** (override) | `["create","delete"]` with `--allow-replace` for that address but a **foreign** `before.id` |
| **F26** (override) | `["delete","create"]` with `--allow-replace` for that address, but `after.name` differs from the inventory identity (a rename by replacement) |
| **F27** (override) | `--allow-replace` with `["delete"]` alone |
| **F28** | `["no-op"]` with `previous_address` set (a state move) |
| **F29** (pending create) | `["create"]` for a pending DNS record whose `zone_id`+`name`+`type` matches a record in the R0b live listing |
| **F30** (pending create) | `["create"]` for a pending Custom Domain whose `hostname` is already attached in the R0b listing (decision 8 option b only) |
| **F31** (pending create) | `["create"]` for a pending address that is already present in `prior_state` |
| **F32** (pending create) | `["create"]` whose planned `after` identity differs from the pending entry's `identity`, or has an identity attribute in `after_unknown` |
| **F33** (pending create) | the R0b listing call fails, for example an HTTP 403 stub: the run fails rather than treating the target as absent |

**Fixtures that must pass:**

| # | Fixture |
| --- | --- |
| P1 | adopt mode: every entry has `importing.id == import_id` (composite), `["no-op"]`, and `after.id == state_id` (bare) |
| P2 | change mode: `["update"]` to a DNS record's `content`, with `before.id == state_id` and unchanged identity. Since revision 5 only an update **to the approved content** passes |
| P3 | `["create"]` for a pending address, with identity matching and no live, state or inventory collision |
| P4 | all `["no-op"]` with matching `state_id` |
| P5 | `["create","delete"]` with `--allow-replace=<that address>:<reason>`, matching `before.id` and unchanged identity |
| P6 | **the same Worker** passes P1-shaped adoption, then a later change-mode `["no-op"]` with `before.id == state_id`. This proves the two ID fields work across both modes. |

#### Criteria for the implementation task

The gate spec is implemented and verified in its own future task; anything left open here becomes acceptance criteria there.

1. `scripts/infra-gate`, including the R0a and R0b checks, is implemented in Bash plus `jq` (FDN-008), with `scripts/infra-gate.test.sh` in `ci-local`.
2. F1–F33 fail and P1–P6 pass, each a separate named assertion. Fixture JSON is shaped from a real `tofu show -json` sample: from the H1 spike, or redacted from the first adopt run.
3. The inventory schema separates `import_id`, `state_id` and `identity`. A schema check rejects an entry that has both `pending` and `state_id`, or neither.
4. F25–F27 show that no (N) rule can be lifted by `--allow-replace`.
5. The identity-attribute table is checked against the pinned provider's schema (`tofu providers schema -json`, once permitted). A provider bump that changes identity-relevant attributes fails the test until the table is updated.
6. R0b fails closed on any listing error (F33), and its listing file is never committed.
7. The import-ID-to-state-ID behaviour for `cloudflare_worker` and `cloudflare_dns_record` is re-verified against the first real adopt plan and recorded in that task's result.
8. The founder confirms the `speck.page` record inventory (dedication per FDN-003) before C1 gains DNS Write.

#### Adaptations in the implementation (T-0021, revision 4)

The rules above are the specification; where they name the founder's plan and apply scripts, read `infra.yml`.

| Area | Implemented | Why |
| --- | --- | --- |
| Mode | From the state (`tofu show -json` with no file): no managed resource is adopt, otherwise change. No flag or input. An unreadable or unfamiliar answer rejects. | FDN-019 |
| R0b timing | After `plan`, before the gate. The listing is still live, and the gate rejects without it. | contract order |
| Rule 8 (freshness) | `scripts/fresh` plus a checkout of `github.sha` replaces the clean-tree check. | CI |
| Rule 9 (override) | The gate implements `--allow-replace`, but the workflow never passes it and the guard fixes the command. A replacement needs a reviewed change to both. | no input may lift a rule |
| Stricter: identity | Rule 5 also applies to `no-op`. `after.id` must be `state_id` for `no-op` and `update`. | catches a foreign object that plans as no-op |
| Stricter: imports | `importing` requires exactly `["no-op"]` and a **known** `after.id` equal to `state_id`, in every mode (rule 3 as specified allowed an unknown one; §8.3 does not for adoption). | an import never modifies and always proves its ID |
| Stricter: approved targets | The account ID, each `ADDRESS=import_id` and any zone ID are also constants in `scripts/infra-gate`, checked by R0a, R0b and the plan. | inventory and HCL changed together must not cause a lookup |
| Stricter: listing schema | R0b writes a listing, and the gate reads one, only if every row has exactly the fields the collision check compares, present, of the right type and non-empty: `account_id` the approved one; at least one Worker `{id, name}`; per zone `{name, type}` with a fully qualified name in `speck.page` and an upper-case type; optional `{hostname}` rows. Unknown keys and shapes reject. Every string is first held to printable ASCII by code point; names are then matched, and compared by rule 6, after the same `ascii_downcase`. Nothing is matched case-insensitively. | a row that cannot be compared proves no absence (rule 6, criterion 6) |
| Stricter: pagination | R0b rejects repeated or missing IDs and a `total_count` that changes between pages. | overlapping pages are not a complete list |
| Stricter: completeness | Every inventory address must appear in the plan, once; errored, deferred, deposed, indexed and module objects reject. | an empty plan must not pass |
| Stricter: state | Every resource in state must match an inventory `state_id`. | foreign objects in state |
| Stricter: R0b | The listing must contain every inventoried Worker with its ID. | a token that cannot see them cannot prove absence |
| Stricter: inventory | One account; unique IDs and identities; Worker names `spectral-*`; DNS names within `speck.page`. | `sst-state` and unrelated Workers |
| R0b scope | Worker names, and DNS records of the zones named by DNS entries. Custom Domains are not listed (decision 8 (a)), so a pending one is rejected. | not managed |

#### DNS records (T-0023, revision 5)

Three records, so that `speck.page` neither sends nor receives mail: a null MX (priority 0, content `.`), SPF `"v=spf1 -all"` and DMARC `"v=DMARC1; p=reject"`. The values and their use are in `infra/MANUAL.md`. All three start as `pending` entries (§8.3 step 5).

| Area | Implemented | Why |
| --- | --- | --- |
| Approved zone | `speck.page` only (FDN-022). | one zone |
| Stricter: approved records | `scripts/infra-gate` pins the three addresses with name and type (checked with the inventory), and in the plan each record's `after` `content`, `priority`, `ttl` (1), `proxied` (false) and `data` (none), all known, whatever the action. | identity does not cover a record's value |
| Stricter: rule 6 | A CNAME or NS record at the name also counts as a collision. | it answers instead of, or excludes, the new record |
| Stricter: DNS completeness | While the inventory holds DNS entries, the listing of their zone must contain the Custom Domain's `AAAA` at `speck.page`, for creates and no-ops alike. | an empty or partial list proves no absence, as with the known Workers |
| Provider forms (5.29.0) | `name` fully qualified; TXT `content` includes the quotes; null MX is `content = "."`, `priority = 0`; `ttl = 1`. Source read at tag v5.29.0: apart from CNAME targets, `content` is compared as an exact string, and `name` is rewritten only for short forms. | no drift on later plans |

**Unconfirmed on a real run:** that the API accepts these forms and returns them unchanged.

- **Inventory ID shapes** for `cloudflare_worker`: `import_id = <account_id>/<worker_id>` [V: worker.md v5.29.0 import syntax], `state_id = <worker_id>` [V: provider `resource.go`, per verification r2]. **Unconfirmed on a real plan** (criterion 7).
- **Fixtures are synthetic**, written to the documented JSON format [V: https://opentofu.org/docs/internals/json-format/]. Assumed until the first real plan: that `resource_changes` lists every resource including no-ops; the `importing.id`, `after.id`, `before`/`after` identity and `after_unknown` shapes; and that `tofu show -json` on an absent state prints only `format_version` (OpenTofu's state serializer supports this [V: `jsonstate/state.go` v1.13.11, per T-0021 verification]; the remote backend is untested); and that the Worker and DNS list answers carry `result_info.total_count`, which the List Workers docs mark **optional** [per T-0021 verification]. Without it R0b fails closed.
- **Criterion 5** (identity table against the provider's schema dump) is **open**: that command is denied to agents. The guard pins provider 5.29.0, so a bump needs a reviewed change.

### 8.5 `scripts/infra-guard` (Bash, static, in `ci-local`)

**As implemented (T-0021):** the guard compares against a required shape, as `deploy-guard` does, instead of searching for forbidden patterns. `versions.tf` and `infra.yml` must match exactly, `workers.tf` must be what the inventory generates, `infra/` may hold no other file, and the lock file must lock only the Cloudflare provider at 5.29.0. The backend is `s3` (R2), which replaces `local` (FDN-020). Only `cloudflare_worker` was allowed; T-0023 added `cloudflare_dns_record`: the inventory must hold exactly the three records above, and `dns.tf` must be what the guard generates from them, values and `prevent_destroy` included. Exactly one workflow may run `tofu`; in all others the only allowed mention is the pinned install step, and `deploy-guard` applies the same rule. The list below is the original specification.

It fails if `infra/`:

- uses a provider other than `cloudflare/cloudflare`, or an unpinned provider;
- has a lock file missing or out of sync;
- has any `module` block with a non-local source;
- contains `provisioner`, `local-exec`, `remote-exec`, `external`, `http`, `terraform_remote_state` or any data source;
- uses a type other than `cloudflare_worker` or `cloudflare_dns_record`. `cloudflare_workers_custom_domain` is added to the list only if decision 8 chooses option (b) or (c). The allow-list replaces revision 1's deny-list, so tokens, secrets, R2, D1, rulesets, Wrangler-owned types and `github_*`/`posthog_*` are all excluded;
- has a `cloudflare_worker` without the §3 `ignore_changes` list, or with a `name` lacking the `spectral-` prefix;
- has a DNS record or Custom Domain outside the `speck.page` zone variable;
- has an address in config without an inventory entry, or the reverse, or an `import` block whose `id` differs from the inventory `import_id` (the static half of R0a, §8.4);
- has a backend other than `s3` for the R2 state bucket (revision 4), or lacks `encryption { … enforced = true }`;
- (via `deploy-guard`) has any workflow that invokes `tofu` or `terraform` with `plan`, `apply`, `import` or `state`.

`prevent_destroy = true` is still required on every resource as a second layer, but the gate is the control, because `prevent_destroy` disappears with the block (§2.2).

### 8.6 Harness and permission changes

- **H1 (approved):** agents may run `tofu fmt -check*`, `tofu init -backend=false*` and `tofu validate*`. All other `tofu`, `terraform`, `pulumi`, `cdk` and `sst` commands stay denied.
- **H2:** moot under FDN-019: there are no founder-run scripts.
- **H3 (done, T-0021):** `scripts/infra-install-tofu` installs the pinned release and checks its SHA-256 against the value from the release's `SHA256SUMS` (that file's signature was not verified).
- **H4:** agents may run `scripts/infra-drift-github` (read-only).
- **Proposed (T-0021):** deny the Cloudflare MCP tools to the worker and reviewer agents in the harness config (§4.2).

## 9. Founder decisions needed

**Decided since (revision 4).** The list below is the recommendation as made. FDN-018 accepted it; **FDN-019 replaced decision 3** (CI applies; the founder never runs OpenTofu) and the password-manager part of decision 7 (C1 is an `infra` environment secret, §4.2); **FDN-020 replaced decision 6** (state in R2). Decision 8 is (a), manual.

1. **When to adopt IaC.** [R] At Task D, not before. Today it would manage only the 2 Workers' existence. Until then, add `infra/MANUAL.md` and `infra-drift-github` (option A pieces).
2. **Tool:** [R] OpenTofu (§8.1–8.2). This approves HCL as a configuration language under AP-012, limited to `infra/`.
3. **Apply model (superseded by FDN-019):** [R] the founder plans and applies locally from `origin/main` with `op run`, through `infra-gate`. CI does credential-free validation and gate fixtures only.
4. **GitHub environment and branch policy:** [R] **keep manual**, verified by the credential-free `infra-drift-github`, and **create no GitHub IaC credential** (§2.3, §4.3).
5. **D1, R2 and the redirect ruleset in IaC:** [R] no. They would add account-wide D1/R2 API reach, or a ruleset permission and a whole-phase ruleset.
6. **State (superseded by FDN-020):** [R] S1, local and encrypted, rebuildable from the import blocks and the inventory.
7. **C1:** [R] create it at Task D with the §4.2 permissions and expiry, 1Password only.
   - **Accept** the new direct reach: zone-wide DNS on `speck.page`, after the founder confirms that zone holds only Spectral Plane records (FDN-003); and Workers Admin, meaning every Worker in the account, on Worker-creation days only.
   - The runtime binding reach is unchanged and already accepted (R-0003 decision 1).
8. **The Task D Custom Domain: manual or IaC?** The attach API accepts Workers Editor, Workers Admin or Workers Scripts Write, all product-level, and "Custom Domains do not currently support per-Worker roles" (§2.1, R-0003 §3.1). If the needed grant is product-level, as the docs indicate, **any token that holds it can update, deploy, roll back and rename every Worker in the account, including the founder's unrelated Workers**, for as long as the grant exists (the revision 3 analysis). Options:
   - **(a) [R] Keep it manual:** a one-off dashboard attach in the founder's interactive session. C1 never holds a product-level Workers grant outside Worker-creation days. Drift is visible through Task D's smoke test, and optionally through a read-only import if the permission is acceptable (§8.3 step 5).
   - **(b) IaC with a short-lived apply window:** a separate token with Workers Routes Write and the product-level permission, created immediately before one apply and revoked immediately after, in the same session. The exposure window is minutes, but its scope is the whole account's Workers.
   - **(c) IaC with that grant held permanently in C1:** **not recommended (no-go)**, because it gives a 30-day bearer token account-wide Worker modification.

   Recommendation: (a). Revisit if Cloudflare ships per-Worker roles for Custom Domains.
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
- Sources marked "per verification r1" or "per verification r2" were fetched by the reviewer and cited from that verification. I did not refetch them.
- **Not done:** no IaC CLI was run (harness deny), and no credential, resource or state was created.
- **Unverified and load-bearing [I]:**
  - credential-free `init` and `validate` (the spike);
  - a no-op import plan for `cloudflare_worker` with the `ignore_changes` list;
  - the Custom Domain's exact permission (R-0003 Q6). Decision 8 defaults to manual, so the recommendation does not depend on it;
  - whether Wrangler deploys disturb a Custom Domain (R-0003 Q2). **Answered since (revision 5):** the attachment survived the deploy runs 47694703093 and 47707145621 on 2026-12-06;
  - the import-ID-to-state-ID shape on real plans (implementation criterion 7).

  All gate behaviour is a specification. The implementation task's criteria (§8.4) carry what is still open.
