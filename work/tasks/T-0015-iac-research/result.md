---
task: T-0015
author: architect
---

## Summary

Report: `docs/research/R-0004-infrastructure-as-code.md`. It informs founder decisions; it is not a decision.

**Findings:**

- **Recommendation [R]: OpenTofu (HCL), narrow scope, founder-applied (option B).**
  - Agents edit `infra/`.
  - CI runs `fmt`, `init -backend=false`, `validate` and a Bash guard, with **no credential**.
  - The founder plans and applies from a clean `origin/main` with two short-lived credentials injected from 1Password.
  - Confidence: **medium-high** on the choice, **medium** on the details that need the spike (below).
- **Why not TypeScript IaC, despite FDN-009.** Pulumi, Alchemy and SST execute an npm program with the apply credential in its environment, which is the exposure R-0003 §3.2 removed. An HCL plan runs only hash-pinned provider binaries plus declarative config, and a Bash guard can check it offline.
  - Pulumi's Cloudflare provider is the same Terraform provider underneath [I], so it adds no coverage.
  - Alchemy v2 is beta (2.0.0-beta.88). It ties us to Effect, its state store creates account resources on the first `plan`, and it ships an account-wide `unsafe nuke`.
  - SST duplicates Wrangler.
- **Coverage.**
  - **Verified import:** Workers (`cloudflare_worker`), per-Worker workers.dev and preview settings, D1, R2, Custom Domains, DNS records, notification policies and account tokens; the GitHub environment, branch policy and secrets; PostHog flags.
  - **No IaC resource:** Resource Tagging (Terraform support announced as future work), the account workers.dev subdomain, Cloudflare budget alerts (dashboard-only in the docs) and PostHog billing limits.
- **Kept out of IaC by design:**
  - Worker code, versions and settings that Wrangler overwrites on deploy (Cloudflare's "source of truth" guidance);
  - tokens and secret values, which land in state (the GitHub provider: "this does not hide it from state files"; `cloudflare_account_token.value` is in state);
  - D1 and R2, because the apply token would need account-wide write, reaching `sst-state`;
  - PostHog flags, which are release state that `agent-flags` changes on purpose.
- **Credentials.** Nothing new in CI or with agents.
  - The Cloudflare apply token has **no R2, D1, token, billing or member permission**, so `sst-state` cannot be touched whatever the config says.
  - **New exposure relative to R-0003:** zone DNS write on `speck.page` (Task D). And a leaked GitHub PAT with Administration write could relax the `production` branch policy, which would defeat R-0003's main control. Mitigations: 7–30-day expiry, 1Password only, used only from the founder's terminal.
- **State:** local and encrypted (OpenTofu native encryption) under `~/.config/spectral-plane/iac/`, which agents are already denied. It holds no secrets by construction, and permanent `import` blocks make it rebuildable. **$0.**
- **Value now is modest:** 4 objects in phase 1, about 9 after Task D. The fallback is option A, a hardened status quo with a manifest, a runbook and a read-only drift script.

## Acceptance criteria

1. **R-0004 covers scope items 1–9.** Its sections map one to one:
   - §1 candidates; §2 coverage; §3 Wrangler interplay; §4 credentials;
   - §5 state; §6 agent effectiveness; §7 cost and licence;
   - §8 recommendation, migration and harness changes; §9 founder decisions.

   Every tool-capability, licence and pricing claim carries a [V] URL (retrieved 2026-12-04), or is marked [I] or [A].
2. **The matrix covers every listed resource and the Task B–E additions.** §2.1 rows:
   - existing: both Workers, their settings, workers.dev and preview URLs, the account subdomain, tags, D1, R2, the budget alert, the deploy token, the `production` environment, its branch policy and its three secrets, PostHog flags;
   - from R-0003 §7: Worker secrets, D1 migrations, the Custom Domain, the DNS anti-spoofing records and the `www` record, the redirect ruleset, PostHog billing limits.
3. **The recommended option's credentials are specified in R-0003 §3.3 style.** §4.2 gives C0–C3: permissions, expiry, where each is held and where it runs. §4.3 gives can/cannot leak tables for C1 and C2.
4. **Adoption without recreating, renaming or deleting, and the `sst-state` guarantee.** §8.3 relies on:
   - import-only plan acceptance ("4 to import, 0 to add, 0 to change, 0 to destroy");
   - `prevent_destroy`;
   - an apply script that refuses unnamed deletes or replaces.

   It gives four independent guarantees for unrelated resources: no R2 or D1 permission on the token, OpenTofu's address-scoped model, the guard's name prefix and banned types, and the plan gate.
5. **Founder decisions and harness proposals are listed separately.** See below.
6. **`work-check lint`, `ci-local` and run list:** see "How to verify". The results are recorded in the PR.

## How to verify

```bash
scripts/work-check lint
scripts/ci-local
scripts/agent-gh run list --branch t-0015-iac-research
```

Spot-check the citations in R-0004 §2.1, especially the import sections at `https://github.com/cloudflare/terraform-provider-cloudflare/tree/main/docs/resources/{worker,workers_custom_domain,dns_record}.md` and `https://github.com/integrations/terraform-provider-github/tree/main/docs/resources/{repository_environment,repository_environment_deployment_policy,actions_environment_secret}.md`. Also check the GitHub permission table at `https://docs.github.com/en/rest/authentication/permissions-required-for-github-apps`, under "Administration" and "Environments".

## Limitations and follow-ups

- No IaC CLI was run (harness deny). These load-bearing points are [I] until the spike or the first founder plan:
  - `tofu init -backend=false` and `validate` need no credential;
  - importing `cloudflare_worker` with the `ignore_changes` list plans as a no-op on provider v5.29;
  - the Custom Domain's exact permission (R-0003 Q6);
  - whether `wrangler deploy` disturbs an attached Custom Domain (R-0003 Q2).
- Model familiarity is inferred from proxies (stars, registry popularity), not measured.
- **Proposed follow-up (out of scope here):** a small benchmark of agents writing and fixing `infra/` changes in HCL versus Pulumi TS, scored by `validate`/`tsc` pass rate.
- Pulumi's "bridged" status is inferred from the matching schema and version line, not from an explicit statement on the page I read.

## Proposals

### Founder decisions needed (R-0004 §9; recommendations in brackets)

1. Adopt IaC now with option B, phase 1 covering the 4 existing objects, with Task D's Custom Domain and DNS as the first new changes. [yes; option A is the alternative]
2. Tool: OpenTofu, which approves HCL under AP-012 for `infra/` only. [OpenTofu]
3. Apply model: the founder plans and applies locally from `origin/main` via `op run`. CI does offline validation only. [yes]
4. D1 and R2 in IaC. [not now]
5. State: local encrypted under `~/.config/spectral-plane/iac/`, with import blocks kept. [yes]
6. Read-only drift check in CI with a read-only token. [not now]
7. Create C1 (Cloudflare `spectral-iac-apply`) and C2 (repository-only fine-grained PAT) only when phase 1 is applied, with the permissions and expiry in §4.2. [yes]
8. Keep the account subdomain, tags, budget alerts, tokens, secret values and PostHog billing limits manual (in `infra/MANUAL.md`), and flags with `agent-flags`. [yes]
9. Approve harness changes H1–H3. [H1 and H2 now; H3 with the phase-1 PR]

### Harness proposals (not made; `opencode.jsonc` untouched)

- **H1:** allow `tofu fmt -check*`, `tofu init -backend=false*` and `tofu validate*`. Keep `tofu plan|apply|import|state|console|login|output|show|refresh` and all `terraform`, `pulumi`, `cdk` and `sst` commands denied.
- **H2:** deny `op *`, `*infra-plan*` and `*infra-apply*` for agents.
- **H3:** CI installs OpenTofu at a pinned version with checksum verification (a workflow change, so founder approval is needed).

### Spike that would settle the open points (needs H1)

In `experiments/T-0015/`, write a draft `infra/` with the two `cloudflare_worker` resources, the GitHub environment and policy, and import blocks. Run `tofu init -backend=false && tofu validate` with `CLOUDFLARE_API_TOKEN` and `GITHUB_TOKEN` unset, and record that no credential is requested. The import no-op itself can be confirmed only by the founder's first `infra-plan`.
