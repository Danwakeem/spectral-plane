---
id: T-0015
title: Recommend an infrastructure-as-code approach for Cloudflare, GitHub and PostHog setup
status: in-progress
objective: INIT-002
assignee: architect
reviewer: reviewer
aps: [AP-001, AP-003, AP-012, AP-017, AP-024, AP-025]
---

## Objective
Produce an evidence-backed recommendation, for the founder to decide, on how Spectral Plane should declare and apply its non-code infrastructure. Today that is set up by hand and through ad-hoc API calls. The recommendation must state what it would cost and what credential exposure it would add.

## Rationale
The founder asked whether the repository could do the bootstrap itself. IaC is still an open foundational choice (AGENTS.md: "Still open … IaC"). Resources now exist and will grow with Tasks B–D (Workers, D1, R2, custom domain, DNS, alerts, GitHub environment and secrets, PostHog flags). The founder leans towards Terraform or Pulumi, but wants whatever works best for agents.

## Relevant decisions
- FDN-004: cloud provider is Cloudflare. FDN-006: $15/month infrastructure budget; new charges need founder confirmation. FDN-009: backend language is TypeScript.
- R-0003 (`docs/research/R-0003-init003-increment1-design.md`) §3: least privilege. The only deploy credential is `spectral-prod-deploy` (per-Worker Editor on two Workers, plus D1 Write), held only in the `main`-restricted GitHub environment `production`. Agents never hold a Cloudflare credential. §3.3 has the leaked-token table. Any IaC design must state how it changes this.
- FDN-007: agents act on GitHub only as the App bot, which has no administration permission. Repository settings, environments and secrets belong to the founder alone.
- FDN-015: the executive may use the Cloudflare and PostHog API tools, with founder confirmation for provisioning. AP-025: agents never provision, spend or perform destructive operations on their own.
- FDN-016: PostHog project 27169, flags prefixed `spectral-`.
- AP-024: autonomous delivery through PRs, CI and review; no human gate on deploys (R-0003 decision 3).
- AP-003: don't introduce competing patterns; AP-012: avoid extra languages without a proposal.
- Existing state (2026-12-04), in Cloudflare account "speck - prod":
  - D1 `spectral-prod` (07ee53db-49de-49d3-88de-391c5c5a160c);
  - R2 `spectral-artifacts-prod`;
  - Workers `spectral-api` (deployed by CI with Wrangler) and `spectral-view` (placeholder);
  - all four tagged `project=spectral-plane`;
  - the workers.dev subdomain `spectral-plane`;
  - a $1 billing budget alert;
  - an account API token `spectral-prod-deploy`.

  The account also holds the founder's unrelated resources, including an existing `sst-state` R2 bucket from a past SST/Pulumi project, which must never be touched. In GitHub there is the environment `production` (branch policy `main`) with three secrets. In PostHog there are flags managed through `scripts/agent-flags` (T-0014).

## Scope
Write `docs/research/R-0004-infrastructure-as-code.md` covering:
1. **Candidates:**
   - Terraform and OpenTofu (Cloudflare, GitHub and PostHog providers);
   - Pulumi in TypeScript;
   - Alchemy (TypeScript-native IaC with first-class Cloudflare support);
   - SST, if it is distinct enough to matter;
   - "Wrangler plus scripted API calls", the status quo, possibly hardened.

   Add any other option you find credible.
2. **Coverage matrix:** for each candidate, can it declare and adopt or import each existing resource above without recreating it? Cover Worker settings (workers.dev, preview URLs), tags, the account subdomain, budget alerts, API tokens, custom domains and DNS (Task D), the GitHub environment, its branch policy and secrets, and PostHog flags. Cite provider docs and mark unverified claims.
3. **How it interacts with Wrangler deploys:** who owns Worker code and versions versus settings, and how to avoid IaC and the deploy workflow fighting over the same resource.
4. **Credentials and trust:**
   - what credential `plan` needs, and what `apply` needs;
   - where each runs (founder machine, CI, agents);
   - how that compares with R-0003 §3, and what a leak of each could do.

   The founder's constraints are no broad Cloudflare or GitHub-admin credential in CI, and no agent-held credential. Propose a workflow consistent with them, for example: agents edit config, CI runs an offline validate or plan, and the founder applies, or something better if you find it.
5. **State:** where state lives, whether it would contain secrets (token values, Worker secrets), and how to keep secrets out or protect them. Cost of state storage under FDN-006.
6. **Agent effectiveness:**
   - how legible and diffable the config is;
   - quality of the plan or preview output;
   - determinism, and the error messages agents get;
   - how well models know the tool (training-data prevalence);
   - whether validate and plan can run offline without credentials;
   - fit with TypeScript (FDN-009) and with Bash tooling (FDN-008/017).
7. **Cost, licensing and lock-in:** for example the BSL licence vs OpenTofu, Pulumi Cloud vs a self-managed backend, Alchemy's maturity.
8. **Recommendation** with options, a migration plan that adopts existing resources without downtime, and the harness and permission changes it would need. Today `terraform *`, `tofu *`, `pulumi *`, `cdk *` and `sst *` are denied for all agents. Propose any change; do not make it.
9. **Founder decisions needed,** numbered, each with a recommendation.

## Non-goals
- Creating, importing or changing any cloud, GitHub or PostHog resource; creating any credential or state backend; spending money.
- Running IaC CLIs: the harness denies them. Don't work around this. If a local, credential-free spike would settle a key question, describe it and propose the harness change in `result.md`.
- Editing governance files.

## Acceptance criteria
1. R-0004 covers scope items 1–9. Every factual claim about a tool's capability, licence or pricing has a citation, or is marked [I] (inference) or [A] (assumption).
2. The coverage matrix includes every existing resource listed under "Relevant decisions" and every resource Tasks B–D will add (R-0003 §7).
3. For the recommended option, the credential design states exactly which credential each step uses, where it is held, and what a leak could and could not do, in the style of R-0003 §3.3.
4. The recommendation explains how adoption avoids recreating, renaming or deleting live resources, and how it guarantees the founder's unrelated resources (for example `sst-state`) are never managed or touched.
5. `result.md` lists founder decisions and harness proposals separately from findings.
6. `scripts/work-check lint` and `scripts/ci-local` pass, and `scripts/agent-gh run list --branch t-0015-iac-research` shows no failed run (LES-009).

## Dependencies
- None blocking. T-0014 is in flight; don't touch its worktree.

## Threat model (optional; required for verification-heavy work)
In scope:
- claims of import or adoption support that the provider docs don't back;
- understating the privilege a CI apply would need;
- treating state that holds secrets as safe;
- recommending a tool for familiarity rather than evidence.

Out of scope: benchmarking agents on IaC tasks. Propose that as a follow-up if it matters.

## Reviewer definition of done (optional)
Spot-check at least eight cited claims against their sources, including every import or adoption claim for the recommended option. Check the credential and leak analysis against R-0003 §3. Blocking: an unsupported claim on which the recommendation depends, or a design that puts a broad credential in CI or with agents. Everything else is a suggestion.

## Budget / stopping condition
About 80 tool steps. Stop and report if a key question can't be settled without running a denied tool.

## Changes
none
