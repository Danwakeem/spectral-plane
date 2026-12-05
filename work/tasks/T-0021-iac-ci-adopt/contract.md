---
id: T-0021
title: Adopt the two Workers into OpenTofu, applied by CI through infra-gate (Task D IaC PR)
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-007, AP-012, AP-017, AP-024, AP-025]
---

## Objective
Add the `infra/` OpenTofu configuration, `scripts/infra-guard` and `scripts/infra-gate` with their tests, and a CI workflow. On push to `main`, the workflow plans, runs the gate and then applies, so the first merge after the founder's setup adopts `spectral-api` and `spectral-view` with no changes to either Worker. This is the IaC part of INIT-003 Task D. The DNS records and the `speck.page` switch come in later tasks.

## Rationale
Task D is the last part of increment 1. FDN-018 chose OpenTofu. FDN-019 and FDN-020 changed how it runs: CI applies it and the state lives in R2. R-0004 was written for the old model, in which the founder applied locally and the state was a local file, so it has to be revised in this PR as well.

## Relevant decisions
- **FDN-018** (R-0004, amended by FDN-019 and FDN-020): OpenTofu with `cloudflare/cloudflare ~> 5.29`. HCL is approved only inside `infra/` (AP-012). In scope: the two Workers now and the `speck.page` DNS records later. No D1, R2, redirect ruleset or GitHub resources in IaC (decision 5). The Custom Domain is attached by hand (decision 8). H1: agents may run only `tofu fmt -check`, `tofu init -backend=false` and `tofu validate`. H3: CI installs a pinned, checksum-verified OpenTofu (the founder has 1.13.11).
- **FDN-019** (binding): "the founder never runs OpenTofu." A CI workflow on push to `main` runs plan, then `infra-gate`, then apply. Its token has zone DNS Write on `speck.page` and read access to Workers, and it lives only in a new `main`-restricted GitHub environment, mirroring `deploy.yml`. Agents never hold it and never run plan or apply. The founder's 1Password/`op run` flow is dropped. The GitHub `production` environment stays manual.
- **FDN-020** (binding): the state lives in an R2 bucket through the S3-compatible backend. The credential is an R2 API token limited to that one bucket (Object Read & Write) and stored in the same infra environment. State encryption stays `enforced = true`, with its passphrase also in that environment. The founder creates the bucket and the token (AP-025). The IaC does not manage the bucket.
- R-0004 §8.4 (inventory, rules, R0a/R0b, F1–F33, P1–P6) and its "Criteria for the implementation task", §8.5 (`infra-guard`) and §3 (the Wrangler `ignore_changes` split) remain the specification. Adapt them where FDN-019 or FDN-020 requires, and say where you did.
- R-0003 §3: least privilege. Agents never hold a Cloudflare credential. The account also holds unrelated founder resources, including the R2 bucket `sst-state`, that must never be read, imported or changed.
- AP-024: delivery is autonomous through PRs, CI and review. AP-025: agents never provision, spend money or make destructive changes. AP-003: no competing patterns; follow `deploy.yml`'s shape (fresh check, pinned actions, `persist-credentials: false`, `timeout-minutes`, environment-scoped secrets). AP-007 and AP-017: deterministic tools, actionable errors, and tests that fail on the defect.
- FDN-008: repository tooling is Bash 5 plus POSIX utilities, `git` and `jq`.

## Scope
1. **H1 spike:** run `tofu init -backend=false` and `tofu validate` with no credential in the environment. Record what happened in `result.md`: network use and lock-file behaviour.
2. **`infra/`:**
   - `versions.tf`, pinning OpenTofu and the provider, and a committed `.terraform.lock.hcl`;
   - an S3-compatible R2 backend. Its bucket, endpoint and keys come from the CI environment, with no account IDs or secrets in the repo beyond what `infra/MANUAL.md` already treats as public;
   - `encryption { … enforced = true }`;
   - two `cloudflare_worker` resources with the §3 `ignore_changes` list and `prevent_destroy`;
   - permanent `import` blocks;
   - `infra/inventory.json` following the §8.4 schema. The account and Worker IDs come from repository records or the executive. Ask if you cannot find them. Never guess them, and never call Cloudflare yourself.
3. **`scripts/infra-guard` (§8.5):**
   - Add the R2 backend to the allowed backends, replacing the local backend.
   - Allow exactly one workflow to run `tofu plan`/`apply`, and only through the gate. Update `scripts/deploy-guard` so it still rejects `tofu`/`terraform` mutations in every other workflow.
   - Run it in `ci-local`.
4. **`scripts/infra-gate` and `scripts/infra-gate.test.sh` (§8.4):**
   - R0a and R0b; R0b uses the CI token's read access and fails closed;
   - the rules, F1–F33 and P1–P6 as separately named assertions, and the inventory schema check;
   - the gate runs in `ci-local`.
   - **Adopt or change mode** comes from the state, never from an input. With an empty or absent remote state, the run is in adopt mode and only exact imports with `["no-op"]` pass. Otherwise it is in change mode.
5. **Workflow** (for example `.github/workflows/infra.yml`):
   - runs on push to `main` when `infra/**`, `scripts/infra-*` or the workflow file changes;
   - uses a new environment (suggested name `infra`, branch policy `main`), the `fresh` check, and its own concurrency group with no cancel-in-progress;
   - installs a pinned OpenTofu with checksum verification (H3);
   - runs `init` against the backend, R0a, plan to a saved file, `tofu show -json`, R0b, `infra-gate`, then `apply` of **that saved plan only**;
   - posts the gate's summary table to the job summary.
   - **Missing secrets** (for example, before the founder's setup): the job fails with a message naming the missing secrets and does not plan. Workflow inputs and `workflow_dispatch` must not be able to change the mode or lift any rule.
   - **PR CI** (no credential) runs fmt, validate, `infra-guard` and the gate tests.
6. **Docs:**
   - Revise R-0004 §4 (credentials, reach and leak table, workflow), §5 (state) and §8.3–8.4 for FDN-019/FDN-020. Add a revision-history entry. Credential C1 becomes the CI infra token, and C3 becomes the R2 token plus the passphrase.
   - Update `infra/MANUAL.md` with the founder's **one-time setup** as numbered steps, each saying what it does and why. The steps are:
     1. create the R2 state bucket;
     2. create the bucket-scoped R2 token;
     3. create the Cloudflare infra token (DNS Write on `speck.page` and read access to Workers; nothing else);
     4. create the `infra` environment with branch policy `main` and its secrets, using `gh secret set --env infra`;
     5. generate the passphrase locally.

     Also record the token expiry and rotation, and that the founder never runs `tofu`. Never include secret values.
   - Update `scripts/infra-drift-github` if a new environment and secret names make it report drift.

## Non-goals
- No DNS records, no Custom Domain, and no `ARTIFACT_ORIGIN`/`VIEW_BASE` change (later Task D PRs).
- No scheduled drift plan (propose it as a follow-up if you think it's worthwhile).
- Do not create any cloud resource, token, bucket or GitHub environment, and do not run `tofu plan`, `apply`, `import`, `state` or `providers schema`. The harness denies these. If a criterion needs them, record what is left open and how the first CI run will settle it.
- No changes to `opencode.jsonc`, `AGENTS.md` or `.opencode/**`. Propose changes in `result.md` instead.

## Acceptance criteria
1. **Credential-free checks pass locally and in PR CI:** `tofu fmt -check`, `tofu init -backend=false` and `tofu validate` on `infra/`, plus `scripts/infra-guard` and `scripts/infra-gate.test.sh`. All of them run from `scripts/ci-local`.
2. **Gate fixtures:** every F1–F33 case fails and every P1–P6 case passes, each as a named assertion.
   - The fixtures follow the documented `tofu show -json` format. Say which fields are assumed until the first real plan exists.
   - Add cases for: deriving adopt mode from an empty state; failing when secrets are missing; and refusing any import or address that touches `sst-state` or an unrelated Worker.
   - Planting each defect in the gate makes the matching test fail. Show this for at least F1, F12, F24 and F33.
3. **`infra-guard` rejects:** a second workflow that runs `tofu plan` or `apply`; a non-R2 or unencrypted backend; a resource type that is not allowed; a Worker without `ignore_changes` or the `spectral-` prefix; and a mismatch between the config and the inventory. Each case has a test.
4. **The workflow:**
   - applies only the saved plan that passed the gate;
   - cannot reach the apply step if any earlier step fails;
   - pins every action and the OpenTofu release, verifying its checksum;
   - uses only secrets from the `infra` environment;
   - passes `deploy-guard`, which still holds `deploy.yml` to its shape.
5. **R-0004 matches FDN-019/FDN-020:**
   - it states the reach and leak table for the CI infra token, the R2 state token and the passphrase;
   - it covers "the state token is bucket-scoped", and says whether that is verified or inferred;
   - it no longer tells the founder to run `infra-plan` or `infra-apply`.
6. **`infra/MANUAL.md`** gives the founder's one-time setup as step-by-step commands or dashboard paths that would work as written, with the purpose of each step.
7. **`result.md`** lists what only the first real CI run can confirm, as a checklist the executive will record after merge: the shape of import IDs versus state IDs (§8.4 criterion 7), the adopt no-op for both Workers, and R0b's listing permissions.

## Dependencies
- FDN-018, FDN-019, FDN-020 (accepted).
- The founder's one-time setup (MANUAL.md steps) is needed **before merge**, not before work starts. The executive coordinates it. Do not merge until the executive confirms the `infra` environment exists; otherwise the first run on `main` fails by design.

## Threat model
In scope: a config change that slips past review and imports, reads or changes a non-Spectral resource (especially `sst-state` or unrelated Workers); an apply of anything other than the gated plan; mode or rule overrides through workflow inputs; secrets leaking into logs, plan files or artifacts (plan files must not be uploaded as artifacts); a missing secret or failed listing read as "nothing to do"; and gate bypasses through JSON shapes the fixtures don't cover. Out of scope: a compromised GitHub or Cloudflare platform, and the founder's own token handling.

## Reviewer definition of done
Run every credential-free check yourself. Plant defects in the gate and the guard and confirm the tests catch them. Read the workflow step by step for any path that applies without a passing gate. Check the R-0004 revision against FDN-019/FDN-020. Blocking: any route to apply without the gate, any credential in the repo or logs, any rule weaker than R-0004 without a stated reason, or tests that don't fail on the defect. Treat this as defensive verification of our own infrastructure code (DIS-012).

## Budget / stopping condition
One PR. Stop and report to the executive if: a criterion needs a denied command or a credential; R-0004's gate cannot be implemented as specified; or the provider or backend behaves differently from R-0004's assumptions in a way that changes the design. Review rounds follow LES-004/LES-005 (round 3 is final).

## Changes
- 2026-12-05 (executive, founder-approved): the Cloudflare account ID and the two Worker IDs may be committed in plain text in `infra/` as public identifiers, not credentials. `infra/MANUAL.md` records them as such. The executive read them from the Cloudflare API (FDN-015): account "speck - prod" `90528c07259eef641944362705203ac4`, Worker `spectral-api` `f2eda54220aa48578a0be2d9e2aa99de`, Worker `spectral-view` `f5e88f264d8b4041bd70e6d4c1c17e85`. The same listing shows unrelated Workers in the account (`dan-wishlist` and three `stash-*`), which must never be imported. It also returned an empty `tags` field for both Spectral Workers; the founder checks the tag listing during setup.
