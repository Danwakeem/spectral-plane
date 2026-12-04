---
id: R-0004
task: T-0015
title: Infrastructure as code for Cloudflare, GitHub and PostHog setup
author: architect
date: 2026-12-04
revision: 1
status: research recommendation (informs founder decisions; is not a decision)
aps: [AP-001, AP-003, AP-012, AP-017, AP-024, AP-025]
---

# R-0004 Infrastructure as code

## 0. Summary

- **Recommendation [R]: OpenTofu (HCL), with a narrow scope. Agents edit, CI validates offline with no credential, and the founder plans and applies from `main`.** IaC owns the "settings layer" that changes rarely and is set by hand today. Wrangler keeps everything it already owns: code, versions, deployments, bindings, crons, `workers_dev` and `preview_urls`. Secrets, tokens and PostHog flags stay out of IaC.
- **Why not Pulumi, Alchemy or SST, despite TypeScript (FDN-009):** they run an npm program with the apply credential in its environment. That brings back the exposure R-0003 §3.2 removed: any npm dependency in the IaC workspace sees the token. An HCL plan runs only hash-pinned provider binaries and declarative config, so a Bash guard can check it offline. Pulumi's Cloudflare provider is the same Terraform provider underneath, so it adds no coverage. Alchemy v2 is in beta (`2.0.0-beta.88`), ties us to the Effect framework, and its state store creates resources in the account. SST is an app framework built on Pulumi and duplicates Wrangler.
- **Coverage (§2).** The Cloudflare Terraform provider v5 can import, without recreating:
  - both Workers' settings, including workers.dev and preview URLs;
  - D1, R2, Custom Domains, DNS records, notification policies and account tokens.

  It has **no resource** for Resource Tagging (the beta announcement lists Terraform support as future work), the account workers.dev subdomain, or budget alerts (dashboard-only in the docs). The GitHub provider imports the environment, its branch policy and its secrets, but **secret values land in state**. The official PostHog provider imports flags, but agents already manage flags through `scripts/agent-flags`, so IaC would fight it.
- **Credentials (§4).** No new credential goes to CI or to agents. The founder holds two short-lived apply credentials in 1Password and injects them only for `plan`/`apply`: a Cloudflare token with **no R2, D1, token, billing or member permission**, and a fine-grained GitHub PAT for this repository only. Because that token has no R2 permission, the founder's `sst-state` bucket cannot be touched, whatever the config says.
- **State (§5)** holds no secrets by construction: a guard rejects secret-bearing resource types. It is encrypted with OpenTofu's native state encryption and kept on the founder's machine, under the directory agents are already denied. The committed `import` blocks make it rebuildable. Cost: $0.
- **Is IaC worth it now? Modestly.** There are about 8 managed objects today. The first real gain is Task D (Custom Domain and DNS records) and any future Worker. If the founder declines a new configuration language (AP-012), option A, a hardened status quo with a desired-state manifest and a read-only drift check, is the fallback (§8.2).

**Key to labels.** **[V]** marks a verified fact; its source was retrieved 2026-12-04 unless stated otherwise. **[I]** marks an inference, **[A]** an assumption, and **[R]** a recommendation.

## 1. Candidates

| Candidate | What it is | Version / maturity (2026-12-04) | Licence |
| --- | --- | --- | --- |
| **Terraform** | HCL, plan/apply, provider plugins | v1.17.3, released 2026-12-02 [V: https://api.github.com/repos/hashicorp/terraform/releases] | **BUSL 1.1.** "Licensor: International Business Machines Corporation (IBM) … Additional Use Grant: You may make production use of the Licensed Work, provided Your use does not include offering the Licensed Work to third parties on a hosted or embedded basis" [V: https://raw.githubusercontent.com/hashicorp/terraform/main/LICENSE]. Our internal use is within the grant [I]. |
| **OpenTofu** | Fork of Terraform with the same HCL and providers | v1.13.11, released 2026-11-30; 31k stars [V: GitHub API, opentofu/opentofu] | MPL-2.0 [V: same] |
| **Pulumi (TypeScript)** | A TS program that declares resources; the engine diffs them | `@pulumi/cloudflare` 6.24.0 (2026-11-12) [V: npm registry; https://www.pulumi.com/registry/packages/cloudflare/]. The page describes setup that "var[ies] between native providers, bridged Terraform providers…" [V]; the provider is generated from the Cloudflare Terraform provider [I: the same schema and version line, not confirmed on the page]. | Apache-2.0 [V: npm]. Pulumi Cloud Free: "$0 … 1 user, IaC state management" [V: https://www.pulumi.com/pricing/] |
| **Alchemy v2** | "Infrastructure-as-Effects": a TS framework on Effect in which infrastructure and Worker code are one program [V: https://alchemy.run/llms.txt] | `alchemy` 2.0.0-beta.88 (2026-12-03); repository created 2025-10-22; 2.3k stars [V: npm registry, GitHub API] | Apache-2.0 [V] |
| **SST** | App framework; "SST is built on Pulumi/Terraform" [V: https://sst.dev/docs/providers/] | v4.17.2 (2026-10-08) [V: GitHub API] | MIT [V] |
| **Status quo, hardened** | `wrangler.jsonc` plus founder dashboard steps plus scripted API calls, with a desired-state manifest and a read-only drift check added | n/a | n/a |
| Also seen | `cf-terraforming`, which generates HCL and import blocks from a live account (v0.31.0, MPL-2.0) [V: GitHub API; https://github.com/cloudflare/cf-terraforming] | | |

SST is listed for completeness. It is distinct only as an app framework: its Cloudflare "home" stores state in a bucket "typically named `sst-state-<hash>`" [V: https://sst.dev/docs/state/]. That is very likely the origin of the founder's `sst-state` bucket [I]. It adds nothing over Pulumi for our resources and would compete with Wrangler (AP-003). It is not evaluated further.

## 2. Coverage matrix

Legend: **I** = can declare and **import/adopt** the existing object without recreating it, per the provider docs' import section. **C** = can create but import is not documented. **—** = no resource found. **W** = owned by Wrangler (§3). Every Terraform/OpenTofu row cites the provider's generated docs at `https://github.com/cloudflare/terraform-provider-cloudflare/tree/main/docs/resources/<name>.md` (v5.29.0 latest release), `https://github.com/integrations/terraform-provider-github/tree/main/docs/resources/` (v6.13.0) and `https://github.com/PostHog/terraform-provider-posthog/tree/main/docs/resources/` (v1.1.6, released 2026-12-04, repository created 2025-11-18). Pulumi uses the same provider schemas [I, bridged]. Alchemy claims are from `https://alchemy.run/llms-full.txt` and the pages cited, and its per-resource import behaviour is **unverified** beyond the general adoption contract (§2.2).

### 2.1 Existing resources and those Tasks B–E add (R-0003 §7)

| Resource | Terraform / OpenTofu (and Pulumi, bridged) | Alchemy v2 | Status quo | Recommended owner [R] |
| --- | --- | --- | --- | --- |
| Worker `spectral-api` (exists) and `spectral-view` (Task B): the object and its settings | **I** `cloudflare_worker`: name, `subdomain {enabled, previews_enabled}`, `observability`, `logpush`, `tags`, `tail_consumers`. Import `'<account_id>/<worker_id>'` [V: worker.md]. Cloudflare: "you could use just the `cloudflare_worker` resource and seamlessly use Wrangler … for Versions or Deployments" [V: https://developers.cloudflare.com/workers/platform/infrastructure-as-code/] | Adopt via `Cloudflare.Worker`, but a Worker is a "Runtime" resource that "carries the code it runs" [V: llms.txt], so Alchemy would own the code and fight Wrangler [I] | Founder dashboard, then Wrangler | **IaC: existence and `prevent_destroy` only.** Every setting attribute is in `ignore_changes`; Wrangler owns the settings (§3). |
| Worker code, versions, deployments, bindings, crons, `vars` | **I** `cloudflare_worker_version`, `cloudflare_workers_deployment`, `cloudflare_workers_cron_trigger`, `cloudflare_workers_script` [V] | yes [V] | **W** | **W** (unchanged). The guard forbids these types in IaC. |
| workers.dev on/off and preview URLs, per Worker | **I** `cloudflare_workers_script_subdomain` (`enabled`, `previews_enabled`) [V], or `cloudflare_worker.subdomain` | "control the workers.dev subdomain" [V: llms-full.txt] | **W** (`workers_dev`, `preview_urls` in `wrangler.jsonc`) | **W**. Wrangler applies them on every deploy, so a second owner would flap [I]. |
| Account workers.dev subdomain `spectral-plane` | **—** No account-level subdomain resource in the v5 docs list (only `workers_script_subdomain`) [V: directory listing of docs/resources, retrieved 2026-12-04] | Probably [I: same llms-full line] | Founder, once | Manual and recorded. It is set once and changes break URLs. |
| Resource tags `project=spectral-plane` | **—** "What's coming next … Terraform provider support for managing tags declaratively" [V: https://developers.cloudflare.com/changelog/post/2026-04-27-resource-tagging-public-beta/]. No tag resource in the v5 list [V]. (`cloudflare_worker.tags` is a set of strings, not key-value Resource Tagging [I].) | **C/I** `Cloudflare.Tags.AccountResourceTags`. A non-empty foreign tag set is "`Unowned`, and the engine refuses to take it over … unless `--adopt`" [V: https://alchemy.run/providers/cloudflare/tags.md] | Founder (Tagging API or dashboard) | Manual until the provider ships tags. Revisit then. |
| D1 `spectral-prod` | **I** `cloudflare_d1_database`, `'<account_id>/<database_id>'`; accepted permissions D1 Read / D1 Write [V: d1_database.md] | yes [I] | Founder dashboard | **Not managed in phase 1.** The only attribute is its name. Managing it would put D1 Write (account-wide) in the apply token (§4). Optional later. |
| R2 `spectral-artifacts-prod` | **I** `cloudflare_r2_bucket`, `'<account_id>/<bucket_name>/<jurisdiction>'`; permission "Workers R2 Storage Write" [V: r2_bucket.md] | yes [I] | Founder dashboard | **Not managed in phase 1.** Same reason: R2 Write is account-wide and would reach `sst-state`. |
| D1 migrations | n/a | n/a | **W** (`wrangler d1 migrations apply` in `deploy.yml`) | **W** |
| Worker secrets (`PUBLISH_KEY_HASHES`) | Settable only as a `secret_text` binding on a version resource [V: worker_version.md binding types], so the value would sit in state | yes, encrypted [I] | Founder or CI with `wrangler secret put` | **Never IaC.** |
| $1 billing budget alert | **—** Budget alerts are created under "**Manage Account** > **Billing** > **Billable Usage**"; the page documents no API. `cloudflare_notification_policy` has `billing_usage_alert`, but the docs say budget alerts and usage notifications "measure different things" (account-wide dollars versus per-product metrics) [V: https://developers.cloudflare.com/billing/manage/budget-alerts/; notification_policy.md] | — [I: not found] | Founder dashboard | Manual and recorded. Optional: add per-product `billing_usage_alert` policies (**I**, import `'<account_id>/<policy_id>'` [V]) as a complement, not a replacement. |
| Account API token `spectral-prod-deploy` | **I** `cloudflare_account_token`, but `value` is "(String, Sensitive) The token value", and managing tokens needs "Account API Tokens Write" [V: account_token.md] | `Cloudflare.ApiToken` [V] | Founder dashboard | **Never IaC.** It would need a token-minting credential, and the state would hold a token value. |
| Custom Domain `speck.page` → `spectral-view` (Task D) | **I** `cloudflare_workers_custom_domain` (`enabled`, `previews_enabled`), `'<account_id>/<domain_id>'`; accepted permissions "Workers Scripts Read / Write" [V: workers_custom_domain.md] | yes [V: "attach custom domains"] | Founder dashboard (R-0003 Task D) | **IaC.** This is the first real gain. The prod `wrangler.jsonc` has no `routes`, so Wrangler does not own it (R-0003 Q2 still open). |
| DNS: SPF TXT, `_dmarc` TXT, null MX, optional `www` AAAA `100::` (Task D) | **I** `cloudflare_dns_record`, `'<zone_id>/<dns_record_id>'`; DNS Read / DNS Write [V: dns_record.md] | yes [V] | Founder dashboard | **IaC.** Records that Cloudflare creates for the Custom Domain itself are not declared [I]. |
| `www` → apex redirect rule (optional, Task D) | `cloudflare_ruleset` (import shown in Cloudflare's cf-terraforming walkthrough: `terraform import cloudflare_ruleset.<name> zone/<ZONE_ID>/<ruleset_id>` [V: https://developers.cloudflare.com/waf/reference/legacy/old-rate-limiting/upgrade/]) | yes [I] | Founder | IaC if adopted |
| GitHub environment `production` | **I** `github_repository_environment`, import `myrepo:myenv` [V: repository_environment.md]. API: `PUT …/environments/{environment_name}` needs **"Administration" write** [V: https://docs.github.com/en/rest/authentication/permissions-required-for-github-apps] | **C/I** `GitHub.Environment` with `deploymentBranchPolicy` [V: https://alchemy.run/github/actions-config.md]; adoption per §2.2 | Founder (settings) | **IaC** (founder apply only) |
| Its branch policy (exactly `main`) | **I** `github_repository_environment_deployment_policy`, import `repo:env:<policy_id>` [V]. `POST …/deployment-branch-policies` needs "Administration" write [V: same permissions page] | yes [V] | Founder | **IaC** |
| Its three secrets | **I** `github_actions_environment_secret`, but "**this does not hide it from state files**", and on import "the `value` … fields will not be populated in the state" [V: actions_environment_secret.md]. Writes need "Environments" write [V: permissions page] | `GitHub.Secret` "re-encrypts and re-uploads on every deploy" [V] | Founder `gh secret set` | **Never IaC.** Optionally a read-only check that the three **names** exist (`GET …/secrets` needs "Environments" read [V]). |
| PostHog flags `spectral-*` | **I** `posthog_feature_flag`, import `project_id/feature_flag_id` [V: feature_flag.md]. Provider auth is a "PostHog personal API key" [V: docs/index.md] | — no PostHog provider found [V: no match in llms-full.txt] | `scripts/agent-flags` (FDN-014, T-0014) | **Not IaC.** Flags are release state that agents change on purpose (create, target, roll out). Declaring them would make every rollout show as drift, or IaC would revert it [I]. |
| PostHog billing limits | — No billing resource in the provider's resource list [V: docs/resources listing] | — | Founder dashboard | Manual and recorded |

**Count today:** IaC would own 2 Workers (existence only), the environment and its branch policy: **4 objects**. After Task D it adds the Custom Domain, 3–4 DNS records and optionally a ruleset: **about 9 objects**.

### 2.2 Adoption mechanics compared

- **Terraform/OpenTofu:** config-driven `import` blocks. Import "is predictable, works with CICD pipelines, and lets you preview an import operation before modifying state … The import block represents that OpenTofu imported the object and did not create it" [V: https://opentofu.org/docs/language/import/]. The plan shows each import as an import, not a create, so a plan of the form "N to import, 0 to add, 0 to change, 0 to destroy" proves no recreation [I, from plan semantics]. To stop managing something without deleting it, use `removed { from = … lifecycle { destroy = false } }` [V: https://opentofu.org/docs/language/resources/syntax/]. `cf-terraforming` can emit `--modern-import-block` HCL [V: README], but `generate --resource-type` "fetch[es] **all** the resources of a specified type from the account" [V: https://developers.cloudflare.com/terraform/advanced-topics/import-cloudflare-resources/]. Its output would include `sst-state` and must never be committed unfiltered (§8.4).
- **Pulumi:** an `import` resource option and the `pulumi import` command [V: options listed at https://www.pulumi.com/docs/iac/guides/migration/import/]. Same provider, so same coverage.
- **Alchemy:** with no prior state, it calls `read`. An "owned" resource (proven "by inspecting tags or a naming convention") is adopted silently. An `Unowned` one fails with `OwnedBySomeoneElse` unless `--adopt`, which "opts the *entire* deploy in to adoption-on-conflict … not per resource" [V: https://alchemy.run/cli/adopting-resources.md]. It also ships `alchemy unsafe nuke`, which "is **not** scoped to a stack, a stage, or the state store … enumerates **every** resource of that type in the ambient account … including resources alchemy never created — and deletes them all" [V: https://alchemy.run/cli/nuke.md]. In an account that holds `sst-state`, that command is a standing hazard.

## 3. Wrangler and IaC: who owns what

Cloudflare's guidance is that "It is best practice to treat Wrangler's configuration file as the source of truth for configuring a Worker". It also says "If you change your environment variables in the Cloudflare dashboard, Wrangler will override them the next time you deploy", and the same holds for routes [V: https://developers.cloudflare.com/workers/wrangler/configuration/#source-of-truth]. Any other writer of those settings is therefore overwritten on the next push to `main`, and its next plan shows drift.

**Ownership rule [R]:**

| Owner | Owns |
| --- | --- |
| `wrangler.jsonc` and `deploy.yml` | code, versions, deployments, rollback, bindings, `compatibility_date`, `vars`, crons, `workers_dev`, `preview_urls`, observability/logpush, D1 migrations, assets and `_headers` |
| OpenTofu (`infra/`) | Workers' **existence** and deletion protection; Custom Domains; DNS records; rulesets; the GitHub environment and its branch policy; later, if the founder chooses, D1 and R2 existence |
| Founder, by hand, recorded in `infra/MANUAL.md` | account subdomain, Resource Tagging, budget alerts, API tokens, all secret values, PostHog project settings and billing limits |
| `scripts/agent-flags` | PostHog flags |

**How the two avoid fighting:**

1. `cloudflare_worker` declares `lifecycle { ignore_changes = [subdomain, observability, logpush, tags, tail_consumers, previews_base_config] }` and `prevent_destroy = true`. IaC therefore never writes a setting Wrangler writes [I: OpenTofu `ignore_changes` semantics].
2. The guard rejects `cloudflare_workers_script`, `cloudflare_worker_version`, `cloudflare_workers_deployment`, `cloudflare_workers_cron_trigger`, `cloudflare_workers_script_subdomain` and `cloudflare_workers_route` (§8.4).
3. `deploy-guard` already rejects `routes` and `custom_domain` in `wrangler.jsonc` (R-0003 §3.4), so the Custom Domain has exactly one owner.
4. New Worker: the IaC PR creates the empty Worker (founder apply), then the code PR adds `workers/<name>/wrangler.jsonc`. This replaces R-0003 §3.1's dashboard "Hello World" bootstrap. The founder then adds the new Worker to `spectral-prod-deploy`'s per-Worker scope; that is still manual, since tokens are not in IaC.
5. Open: whether `wrangler deploy` resets an attached Custom Domain (R-0003 Q2). Task D tests it, and the post-deploy IaC plan shows it as drift if it happens.

## 4. Credentials and trust

### 4.1 What `validate`, `plan` and `apply` need

| Step | Needs | Evidence |
| --- | --- | --- |
| `tofu fmt -check`, `tofu init -backend=false`, `tofu validate` | **No credential.** `init` downloads providers from the public registry, checked against the committed lock file. | `validate` refers "only to the configuration and not accessing any remote services such as remote state, provider APIs" [V: https://opentofu.org/docs/cli/commands/validate/]. That `init -backend=false` needs no credential is [I]: to be confirmed by the spike (result.md). |
| `tofu plan` | Read access to every managed object, plus the state decryption key | Plans refresh live state through provider APIs [I: standard plan behaviour] |
| `tofu apply` | Write access to every managed object | per-resource "Accepted Permissions" [V: provider docs, §2] |
| Pulumi `preview` / `up`, Alchemy `plan` / `deploy` | The same cloud credentials, **plus they execute the TS program and its npm dependency tree with those credentials in the environment** | [I: from how these tools run a program; Alchemy's `plan` is "equivalent to `alchemy deploy --dry-run`" [V: https://alchemy.run/cli/plan.md]] |

The last row is the decisive security difference. R-0003 §3.2 established that "any local token file would … be reachable by unreviewed npm packages". In Pulumi, Alchemy and SST, the IaC program **is** an npm package graph and runs with the broadest credential we would have. An HCL plan runs only the provider binaries pinned in `.terraform.lock.hcl` and declarative config. The guard closes the remaining code-execution paths in HCL: the `external` provider, `provisioner`, `local-exec` and unlisted providers (§8.4).

### 4.2 Credential design for the recommendation

| | **C0: none** | **C1: Cloudflare `spectral-iac-apply`** | **C2: GitHub fine-grained PAT `spectral-iac`** | **C3: state key** |
| --- | --- | --- | --- | --- |
| Used by | agents, CI: `fmt`, `init -backend=false`, `validate`, guard | founder: `scripts/infra-plan`, `scripts/infra-apply` | the same two scripts | the same two scripts |
| Type | — | Account API token (`cfat_`) in "speck - prod" | Fine-grained PAT, **resource owner: founder; repository access: only `Danwakeem/spectral-plane`** | OpenTofu `pbkdf2` passphrase (at least 16 characters [V: encryption page example]) |
| Permissions | — | **Phase 1:** Workers Editor on `spectral-api` and `spectral-view` (per-Worker; enough to read and update an existing Worker, R-0003 §3.1). **Task D adds:** zone `speck.page`: DNS Write and Workers Routes Write; for the Custom Domain, the account-level Workers permission it requires (R-0003 Q6: "Custom Domains do not currently support per-Worker roles" [V, R-0003 §3.1]). **Creating a new Worker** adds Workers Admin, for that apply only. **Never:** R2, D1, API Tokens, Billing, Members, Tags, any other zone. | Repository: **Administration: write** (environment and branch policy [V]) and Metadata: read. No Contents, Actions, Secrets or Environments **write**. | — |
| Expiry | — | 30 days or less; the founder recreates it from a 1Password template [R] | 7 days or less [R] | permanent; rotate by re-encrypting |
| Where it lives | — | **1Password only.** Injected with `op run --` into the single `infra-*` process. Never in a file, shell profile, `.env`, GitHub or CI. | same | same |
| Runs where | everywhere | founder's terminal, outside agent sessions, on a clean checkout of `origin/main` (the script checks `HEAD == origin/main` and a clean tree) | same | same |

**Why not CI apply:** the GitHub half needs Administration write, which is exactly the "GitHub-admin credential in CI" the founder ruled out. Its Cloudflare half (Workers Admin, zone DNS) is broader than `spectral-prod-deploy`. With no human gate in CI (decision 3), anything merged would run with it.

**Why not CI plan on PRs:** that would run unreviewed config with a credential, which is the B2 pattern R-0003 removed. A read-only post-merge drift check in CI is possible later (decision 6) but not needed.

**Agents' side is unchanged.** No Cloudflare credential exists on the machine outside the founder's `op run` invocations. The existing denies on `~/.config/spectral-plane/*` cover the state directory. Residual risk [I]: while the founder's `op run` process is alive, a same-user process could inspect it or its environment. Keep runs short and run them when no agent session is active.

### 4.3 What a leak could and could not do (style of R-0003 §3.3)

**C1 `spectral-iac-apply` (with the Task D permissions; the worst case):**

| A leaked C1 **can** | A leaked C1 **cannot** |
| --- | --- |
| Everything `spectral-prod-deploy` can do to the two Workers, through Editor: deploy hostile code, roll back, rename, change settings [V: R-0003 §3.3] | Read, create or delete **R2 buckets or objects through the API**, including `sst-state`. It has no R2 permission [V: "Product-level Workers roles do not grant access to other Developer Platform products such as R2, D1, KV" — R-0003 §3.1] |
| Through code it deploys, reach any bindable resource in the account at runtime, including `sst-state` via an R2 binding. **This is not new:** the deploy token already has this reach [V: R-0003 §3.2, "bindings need no permission"] | Run D1 SQL through the API (no D1 permission). The deploy token **can** (R-0003 §3.3), so C1 is narrower here. |
| **Change `speck.page` DNS:** repoint records, add MX or TXT, attach the domain to another Worker. That allows phishing on the real domain and possibly certificate issuance through proxied records [I]. **This is new relative to R-0003**: the deploy token has no zone permissions. | Touch any other zone, the registrar, billing, members or API tokens |
| With Workers Admin (only on the day a Worker is created): create or delete **any** Worker in the account, including the founder's unrelated Workers, and change the account subdomain ("Subdomain Update accepts … Workers Admin" [V: R-0003 §3.3]) | Reach another account |

**C2 GitHub PAT (Administration write on this repository):**

| A leaked C2 **can** | A leaked C2 **cannot** |
| --- | --- |
| **Change the `production` environment's branch policy**, for example allowing `*`. Any branch's workflow could then receive `spectral-prod-deploy`. That defeats R-0003 §3.2's main control, which makes this the most serious leak in the design. | Read secret values (GitHub never returns them) or write secrets (no Environments write) |
| Change branch protection and rulesets, including removing the required `work-check`. Change repository settings, possibly visibility, and possibly delete the repository [I: Administration covers repository settings; deletion is not confirmed here] | Push code (no Contents permission), act on other repositories (repository-scoped), or act as the App bot |

Both leaks are bounded by short expiry, 1Password storage, and use only from the founder's terminal. **Detection:** Cloudflare `cfat_` tokens are scannable (R-0003 §3.3). GitHub fine-grained PATs use the `github_pat_` prefix [A: GitHub secret scanning covers it; not verified here].

**Compared with today:** today the founder already makes all of these changes in the dashboard and in GitHub settings with full, interactive privilege. C1 and C2 are narrower than the founder's session, but they are **bearer tokens**, so they can be stolen in a way a passkey-protected browser session cannot [I]. That is the real added exposure, and it is why they are short-lived and held only in 1Password.

### 4.4 Workflow [R]

1. **Agent** edits `infra/*.tf` in a task PR. It never runs `plan` or `apply`.
2. **CI** (`ci-local`) runs `tofu fmt -check`, `tofu init -backend=false`, `tofu validate` and `scripts/infra-guard` (§8.4). No credential is involved.
3. **Reviewer** verifies as usual. Merge.
4. **Founder**, after merge: `scripts/infra-plan` from a clean `origin/main`. Its output is a plan summary plus `tofu show -json` filtered by `jq` into a table of addresses and actions.
   - The script **refuses to continue** if any action is `delete` or `delete-create` (replace), unless the founder passes `--allow-destroy=<address>` naming it explicitly.
   - The founder pastes the summary into the task PR or a follow-up comment, so agents see the result. This is the agents' plan feedback.
5. **Founder**: `scripts/infra-apply` applies **that saved plan file**, so nothing changes between review and apply.
6. **Drift:** the founder reruns `infra-plan` monthly, or after any dashboard change. Any non-empty plan becomes a task.

This keeps AP-024 for code (code deploys stay automatic). Infrastructure changes get a founder gate, which matches FDN-007 (settings belong to the founder) and AP-025 (agents never provision).

## 5. State

| Option | Where | Secrets in state? | Cost under FDN-006 | Notes |
| --- | --- | --- | --- | --- |
| **S1 [R]: local, encrypted** | `~/.config/spectral-plane/iac/terraform.tfstate`, encrypted with OpenTofu `aes_gcm` / `pbkdf2` [V: https://opentofu.org/docs/language/state/encryption/]; passphrase in 1Password | **None by construction**: the guard bans secret-bearing types (`cloudflare_account_token`, `github_actions_*secret*`, version resources with `secret_text`). Encryption is defence in depth: account and zone IDs, Worker IDs. | **$0** | Agents are already denied `~/.config/spectral-plane/*`. If lost: **rebuild by re-import**, because `import` blocks stay in the config permanently. One applier, so no locking is needed. |
| S2: R2 bucket `spectral-iac-state`, S3 backend [V: https://developers.cloudflare.com/terraform/advanced-topics/remote-backend/] plus encryption | R2, bucket-scoped "Object Read & Write" token [V: same page] | same | Storage ≈ 0.0001 GB × $0.015 = **$0.0000015/month**; about 20 writes/month against 1M free Class A [V: R2 pricing, R-0003 §6] → **$0** | A new resource and a fourth credential. Gains durability that re-import already provides. Locking on R2 is not verified [I]. |
| S3: Pulumi Cloud Free | Pulumi SaaS | Pulumi encrypts secrets [I] | $0 (1 user) [V: pricing] | Pulumi only; adds a vendor account |
| S4: Alchemy `Cloudflare.state()` | "a Worker backed by a Durable Object … auth token and encryption key kept in your account's Secrets Store", deployed on first run, "enabled on a `workers.dev` subdomain" [V: https://alchemy.run/state-store] | encrypted [V] | Likely $0 [I] | **Creates resources in "speck - prod" automatically on first `plan`**, which conflicts with AP-025 and the `spectral-` naming convention |

The guard and the import blocks make S1 safe and recoverable. OpenTofu warns that "OpenTofu does not and cannot protect the sensitive values in the state file from the person running the tofu command" and that a lost key makes state "unrecoverable" [V: encryption page]. Both are acceptable: the founder is the person running it, and loss means re-import.

## 6. Agent effectiveness

| Criterion | OpenTofu / Terraform | Pulumi TS | Alchemy v2 | Status quo hardened |
| --- | --- | --- | --- | --- |
| Legible, diffable config | Declarative HCL, one block per object; `tofu fmt` normalises it, so diffs are minimal [I] | TS, so loops and helpers can hide intent; diffs are ordinary code diffs [I] | Effect generators; infrastructure mixed with runtime code [V: "infrastructure and application logic into a single, type-safe program"] | JSON manifest plus Bash |
| Plan / preview quality | Mature, per-attribute diff, JSON form (`show -json`) for scripted checks [I] | `preview --diff`, comparable [I] | `plan --detailed` is "a declaration diff, **not a live-cloud drift read**" [V: plan.md]. A separate `drift` command exists [V]. | none; a read-only drift script at best |
| Determinism | Declarative, with provider and version locks [I] | The program runs at preview time and can be non-deterministic [I] | same as Pulumi [I] | scripted |
| Offline, credential-free checks | `validate` checks "correctness of attribute names and value types" with no remote access [V]. A Bash guard can grep resource types and literal names in `fmt`-normalised HCL. | `tsc` type-checks offline [I]. Static guarding of a TS program is much harder. | `tsc` [I] | `jq` schema check |
| Model familiarity [I; no direct measurement] | Highest corpus of the four by proxy: Terraform is the de facto standard, cf-terraforming has 1.4k stars, and the OpenTofu registry lists `cloudflare/cloudflare` with popularity 1365 [V: api.opentofu.org]. **Caveat:** provider v5 renamed and reshaped resources, while v4 is still maintained (v4.52.11 released) [V: GitHub releases], so models will mix v4 syntax in. `validate` catches this offline. | High for Pulumi in general; Cloudflare-specific examples are rarer (pulumi-cloudflare: 156 stars [V]) | Low: a beta API under a year old, 2.3k stars [V] | n/a |
| Fit with FDN-009 and FDN-008/017 | **New configuration language (HCL)**: needs an AP-012 decision. Tooling stays Bash plus `jq` on `show -json`. | TS, a perfect language fit, but needs the Pulumi CLI (Go binary) | TS, but commits to Effect, an open framework choice (AP-003) | perfect |
| Blast-radius tools | `prevent_destroy`, `removed { destroy = false }` [V], plan JSON gate | `protect`, `retainOnDelete` [V: options list] | `--adopt` is stack-wide; `unsafe nuke` exists [V] | n/a |

## 7. Cost, licensing and lock-in

- **Money:** every option except Pulumi Cloud above Free is $0 at our scale. OpenTofu and Terraform CLIs are free. State is S1 at $0 (S2 ≈ $0.0000015/month, §5). CI adds one `init`/`validate` step of about 10–30 s [A] on a public repository [A: free Actions minutes, as in R-0003 §6]. **Total added: $0/month of $15.**
- **Licence:** Terraform is BUSL-1.1 under IBM, and internal use is within the grant [V, §1]. Change risk sits with the licensor. OpenTofu is MPL-2.0 and adds native state and plan encryption, which Terraform lacks [V: OpenTofu docs; I: absence in Terraform]. Both read the same HCL and the same `cloudflare/cloudflare` provider [V: OpenTofu registry entry]. Switching between them is cheap [I].
- **Lock-in:** HCL plus the Cloudflare provider is the most portable option: two CLIs, and Cloudflare's own docs use it [V: Workers IaC page; R2 backend page]. Pulumi without Pulumi Cloud is portable, but bridged providers lag the Terraform provider [I]. Alchemy v2 ties infrastructure **and** runtime code to Effect and to a beta API.
- **Maturity:** Cloudflare provider v5.29.0, cf-terraforming v0.31.0, GitHub provider v6.13.0, PostHog provider v1.1.6 (a year old, releasing almost daily) [V: GitHub releases].

## 8. Recommendation

### 8.1 Option B [R]: OpenTofu, narrow scope, founder-applied

Choose it because:

- it is the only candidate whose plan step runs no npm code with the credential (§4.1);
- it has verified import for every in-scope object (§2.1);
- its config can be validated offline and guarded with Bash (§6);
- it costs $0 and adds no CI or agent credential (§4.2).

Prefer OpenTofu over Terraform for native state encryption and the MPL licence. Terraform with S2 and no encryption would also be acceptable, since state holds no secrets.

**Phase 1 scope:** the two Workers (existence), the `production` environment and its branch policy. **Task D:** the Custom Domain, DNS records and the optional redirect ruleset. **Not in scope:** D1, R2, tokens, secrets, tags, subdomain, budget alerts and PostHog (§2.1).

### 8.2 Alternatives

- **A: Hardened status quo.** Add `infra/desired.json` (what should exist, with IDs), `infra/MANUAL.md` (the founder runbook) and a founder-run read-only `scripts/infra-drift` (Bash, `curl`, `jq`).
  - No new language and no new binary.
  - No apply automation: the founder still clicks.
  - Choose it if the founder declines HCL under AP-012. B keeps A's `MANUAL.md` anyway.
- **C: Pulumi TS.** Choose it only if the founder weights TypeScript over the npm-with-credentials exposure. Then require a separate `infra/` workspace with its own lockfile, `npm ci --ignore-scripts`, and a dependency allow-list.
- **Not recommended:**
  - **Alchemy v2**: beta, Effect framework commitment, state bootstrap creates account resources, `nuke` hazard. Revisit when it reaches 2.0 stable and if Resource Tagging matters more.
  - **SST**: framework overlap with Wrangler.

### 8.3 Migration plan (adoption with no downtime)

1. **Spike** (needs harness change H1, result.md): run `tofu init -backend=false && tofu validate` on a draft `infra/`, locally and in CI. This confirms the v5 schemas and that no credential is needed.
2. **Agent PR: `infra/` adoption config.**
   - `versions.tf` pins OpenTofu, `cloudflare/cloudflare ~> 5.29` and `integrations/github ~> 6.13`.
   - `.terraform.lock.hcl` is committed.
   - Encryption block with `enforced = true` (S1).
   - Two `cloudflare_worker` resources with the §3 `ignore_changes` list and `prevent_destroy`.
   - `github_repository_environment.production` with `deployment_branch_policy { protected_branches = false, custom_branch_policies = true }` (the API's field names [V: https://docs.github.com/en/rest/deployments/environments]; the provider's block shape is [I]), and one `github_repository_environment_deployment_policy` for `main`.
   - One `import` block per resource. These stay forever, which makes state rebuildable.
   - Attributes copied from the live objects. The founder supplies the GitHub policy ID; `scripts/agent-gh api …/deployment-branch-policies` may also read it [I].
   - `scripts/infra-guard` with fixture tests, and the ci-local step.
3. **Founder:** `scripts/infra-plan`. **Acceptance:** "4 to import, 0 to add, 0 to change, 0 to destroy". Any change means the config does not yet match reality: an agent fixes the config, never the resource, and the plan runs again. Import never recreates. Renames are impossible because names are literal and `prevent_destroy` blocks replacement.
4. **Founder:** `scripts/infra-apply` of that plan. State is created, and live resources are untouched by construction (import-only plan). The founder records the summary in the PR.
5. **Task D through IaC:** an agent PR adds `cloudflare_workers_custom_domain` and `cloudflare_dns_record`s. The founder plans and applies, then the smoke test runs. This replaces R-0003 Task D's dashboard step.
6. **Later, optional:** D1/R2 existence (needs decision 4 below), notification policies, and tags once the provider supports them.

**How `sst-state` and other unrelated resources are guaranteed untouched** (all four hold independently):

1. **Permissions:** C1 has no R2 or D1 permission, and Workers Admin only on Worker-creation days. A config that names `sst-state` fails at the API [V: role separation, §4.3].
2. **Model:** OpenTofu acts only on addresses in config and state. There is no enumerate-and-delete command comparable to Alchemy's `nuke` [I].
3. **Guard:** every Cloudflare name literal must start with `spectral-` or be the `speck.page` zone. `cloudflare_r2_bucket` and `cloudflare_d1_database` are banned until decision 4. Unfiltered `cf-terraforming` output fails because it contains foreign names.
4. **Plan gate:** `infra-apply` refuses any delete or replace that is not named explicitly.

### 8.4 `scripts/infra-guard` (Bash plus `jq`, offline; in `ci-local`)

It fails if `infra/`:

- uses a provider other than `cloudflare/cloudflare` or `integrations/github`, or uses an unpinned provider;
- has a lock file missing or out of sync;
- contains `provisioner`, `local-exec`, `remote-exec`, `external`, `http` data sources or `terraform_remote_state`;
- uses a banned resource type:
  - `cloudflare_account_token` and `cloudflare_api_token`;
  - `github_actions_*secret*`;
  - `cloudflare_workers_script`, `cloudflare_worker_version`, `cloudflare_workers_deployment`, `cloudflare_workers_cron_trigger`, `cloudflare_workers_script_subdomain` and `cloudflare_workers_route`;
  - `cloudflare_r2_*` and `cloudflare_d1_*` (until decision 4);
  - `posthog_*`;
- has any resource without `prevent_destroy = true`;
- has a `cloudflare_worker` without the §3 `ignore_changes` list;
- has a Cloudflare `name` literal without the `spectral-` prefix (Workers), or a DNS record outside the `speck.page` zone variable;
- references a GitHub environment other than `production`;
- has a backend block other than `local` with a path under `~/.config/spectral-plane/iac/`, or lacks `encryption { … enforced = true }`;
- has a workflow file that invokes `tofu`/`terraform` with `plan`, `apply`, `import` or `state`.

`deploy-guard` gains the last rule for every workflow.

### 8.5 Harness and permission changes (proposals; not made)

- **H1:** allow `tofu fmt -check*`, `tofu init -backend=false*` and `tofu validate*` for agents. Keep denied: `tofu plan|apply|import|state|console|login|output|show|refresh` and all `terraform *`, `pulumi *`, `cdk *` and `sst *`. These are safe because no Cloudflare or GitHub IaC credential exists in agent sessions (§4.2).
- **H2:** deny `op *` for agents, if not already denied, so agents cannot invoke 1Password injection. Deny `*infra-plan*` and `*infra-apply*` for agents: they are founder-only scripts.
- **H3:** CI installs OpenTofu at a pinned version with checksum verification. That is a workflow change, so the founder must approve it.

## 9. Founder decisions needed

1. **Adopt IaC at all now?** [R] Yes, option B, with phase 1 adopting the 4 existing objects, timed so that Task D's Custom Domain and DNS are its first new changes. (Alternative: option A until a second Worker or domain appears.)
2. **Tool:** [R] OpenTofu, not Terraform, Pulumi, Alchemy or SST (§8.1–8.2). This approves HCL as a configuration language under AP-012, limited to `infra/`.
3. **Apply model:** [R] the founder plans and applies locally from `origin/main` with `op run`, and CI does offline validation only. No CI plan or apply (§4.4).
4. **D1 and R2 in IaC:** [R] not now. It would add account-wide D1 and R2 Write to the apply token, reaching `sst-state` (§4.3).
5. **State:** [R] S1, local encrypted under `~/.config/spectral-plane/iac/`, passphrase in 1Password, with import blocks kept for rebuild (§5).
6. **Read-only drift check in CI (later):** [R] not now. If wanted, a `main`-only environment `infra-drift` with a read-only Cloudflare token (Workers metadata read and zone DNS read only) on a weekly schedule. Its leak exposes only public DNS and Worker metadata [I].
7. **Credentials C1 and C2:** [R] create them only when phase 1 is applied, with the permissions and expiry in §4.2, stored only in 1Password.
8. **Out of IaC, recorded in `infra/MANUAL.md`:** [R] approve that the account subdomain, Resource Tagging, budget alerts, API tokens, all secret values, PostHog billing limits and PostHog flags stay manual or with `agent-flags`.
9. **Harness changes H1–H3:** [R] approve H1 and H2 now so the spike can run, and H3 with the phase-1 PR.

## 10. Method and limits

- **Sources** (all retrieved 2026-12-04 and treated as data):
  - the Cloudflare, GitHub and PostHog Terraform providers' generated docs (raw GitHub) and their release APIs;
  - developers.cloudflare.com: Workers IaC, Wrangler configuration, budget alerts, Resource Tagging and its changelog, the R2 backend and cf-terraforming pages;
  - docs.github.com: the GitHub App permissions page;
  - opentofu.org: validate, import, resource syntax and state encryption;
  - the Terraform LICENSE;
  - pulumi.com: pricing, state, registry and import;
  - alchemy.run: llms.txt, llms-full.txt, adoption, plan, nuke, state store, tags and GitHub pages;
  - sst.dev: state and providers;
  - the npm registry and the OpenTofu registry API.
- **Not done:** no IaC CLI was run (harness deny). No credential, resource or state was created. No benchmark of agents on IaC tasks: proposed as a follow-up in result.md.
- **Unverified and load-bearing (marked [I] above):**
  - `init -backend=false` with no credential (the spike);
  - that `cloudflare_worker` import produces a no-op plan with v5.29;
  - the exact permission for the Custom Domain resource (R-0003 Q6);
  - whether Wrangler deploys reset a Custom Domain (R-0003 Q2).
