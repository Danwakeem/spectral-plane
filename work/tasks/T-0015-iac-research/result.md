---
task: T-0015
author: architect
---

## Summary

Report: `docs/research/R-0004-infrastructure-as-code.md`, revision 2. It informs founder decisions; it is not a decision.

**Findings:**

- **Recommendation [R]: OpenTofu (HCL), Cloudflare only, narrow scope, founder-applied, adopted at Task D.**
  - IaC manages the two Workers' existence and, from Task D, the `speck.page` DNS records. The Custom Domain stays a one-off manual attach (revision 3), because it may need a product-level Workers grant that reaches every Worker in the account.
  - Agents edit `infra/`. CI does credential-free validation, a static guard and plan-gate fixture tests.
  - The founder plans and applies from a clean `origin/main` through `scripts/infra-gate`. The gate rejects every `delete` (in any position), `forget`, `read`, unknown action, identity-attribute change and live ID outside a founder-verified inventory.
  - Confidence: medium-high on the choice, medium on the points the spike and first plan must confirm.
- **Not in IaC:**
  - Wrangler-owned Worker code, versions and settings;
  - tokens and secret values;
  - D1, R2 and the redirect ruleset;
  - Resource Tagging, the account subdomain and budget alerts (no IaC resource);
  - PostHog flags (`agent-flags`) and billing limits;
  - **the GitHub environment and its branch policy:** manual, with a credential-free drift check agents can run.
- **Why HCL over the TS tools:** under the proposed ambient-credential workflow, Pulumi, Alchemy and SST run a Node program whose loaded packages can see the apply token. HCL has fewer executable inputs, and its plan JSON supports a deterministic gate.
- **Reach, on three axes (R-0004 §4.3):**
  - **Managed by the IaC:** only inventory-listed addresses and IDs. Never `sst-state` or other unrelated resources.
  - **Direct reach of the apply token C1:** the two Workers; from Task D, all DNS in the dedicated `speck.page` zone (FDN-003, so no unrelated founder DNS); all Workers on Worker-creation days. No R2, D1, token, billing or member API access.
  - **Runtime reach through bindings:** every bindable resource in the account, including `sst-state` objects. This is unchanged from the deploy token and was accepted in R-0003 decision 1.
- **State:** local and encrypted, rebuildable by re-import. **Cost: $0/month.**

## Acceptance criteria

1. **R-0004 covers scope items 1–9.** Sections map as follows:
   - §1 candidates; §2 coverage and the GitHub scope decision (§2.3);
   - §3 Wrangler interplay; §4 credentials and reach;
   - §5 state; §6 agent effectiveness; §7 cost and licence;
   - §8 recommendation, migration, gate, guard and harness; §9 decisions.

   Claims carry [V] URLs or are marked [I]/[A]. Sources fetched by the reviewer are labelled "per verification r1".
2. **Coverage.** The §2.1 matrix covers every listed resource and the Task B–E additions.
3. **Credentials.** §4.2 sets out C0, C1 and C3: permissions, expiry, where each is held and where it runs. §4.3 gives three-axis tables for C1 (before Task D, from Task D, Worker-creation days), a C3 row, and a complete C2 table explaining why GitHub was dropped.
4. **Safe adoption and unrelated resources.**
   - The adopt-mode gate requires `importing` plus `["no-op"]` plus a matching inventory ID for every entry.
   - Change mode bans deletes in any order, forget, identity changes and foreign IDs.
   - The fixtures F1–F33 must fail and P1–P6 must pass (§8.4). §8.4 ends with "criteria for the implementation task".
   - The nominal "never managed or touched" guarantee is stated separately from leaked-credential reach (§8.3, §4.3).
5. **Decisions and harness proposals are listed separately.** See below.
6. **Checks:** see "How to verify". The results are recorded in the PR.

## How to verify

```bash
scripts/work-check lint
scripts/ci-local
scripts/agent-gh pr checks 30 --repo Danwakeem/spectral-plane
scripts/agent-gh run list --branch t-0015-iac-research --repo Danwakeem/spectral-plane
```

Spot-check R-0004 §2.1's import citations, the GitHub permissions page (Administration and Actions rows for environments), and OpenTofu's JSON plan format (`actions` values and `importing`) at https://opentofu.org/docs/internals/json-format/.

## Limitations and follow-ups

- No IaC CLI was run. These remain [I]:
  - credential-free `init`/`validate` (the spike);
  - a no-op import plan for `cloudflare_worker`;
  - the Custom Domain's exact permission (R-0003 Q6, now a Task D go/no-go);
  - whether Wrangler deploys disturb a Custom Domain (R-0003 Q2);
  - unauthenticated reads of branch policies on this public repository.
- The identity-attribute lists in §8.4 come from the v5.29.0 schemas and must be rechecked whenever the provider is bumped.
- Some sources are cited from verification r1 without my refetching them; they are labelled as such.
- **Proposed follow-up:** a small benchmark of agents editing `infra/` in HCL versus Pulumi TS.

## Proposals

### Founder decisions needed (R-0004 §9; recommendations in brackets)

1. When to adopt IaC. [At Task D; until then, `infra/MANUAL.md` and `infra-drift-github`]
2. Tool: OpenTofu, which approves HCL under AP-012 for `infra/` only. [OpenTofu]
3. Apply model: the founder plans and applies locally from `origin/main` with `op run`, through `infra-gate`. CI does credential-free validation and runs the fixtures. [yes]
4. GitHub environment and branch policy. [Keep manual; credential-free drift check; no GitHub IaC credential]
5. D1, R2 and the redirect ruleset in IaC. [no]
6. State: S1, local and encrypted. [yes]
7. C1 at Task D, accepting zone-wide DNS on `speck.page` (after the founder confirms the zone holds only Spectral Plane records) and Workers Admin on Worker-creation days. Runtime reach is unchanged. [yes]
8. Custom Domain: (a) manual dashboard attach; (b) IaC with a separate token holding the product-level grant, created and revoked around one apply; (c) that grant held permanently in C1. If the grant is product-level, (b) and (c) let a leaked token modify **every Worker in the account**. [(a); (c) is a no-go]
9. The manual items list for `infra/MANUAL.md`. [approve]
10. Harness changes H1–H4. [H1, H2 and H4 now; H3 with the Task D IaC PR]

### Harness proposals (not made; `opencode.jsonc` untouched)

- **H1:** allow `tofu fmt -check*`, `tofu init -backend=false*` and `tofu validate*`. All other `tofu`, `terraform`, `pulumi`, `cdk` and `sst` commands stay denied.
- **H2:** deny `op *`, `*infra-plan*` and `*infra-apply*` for agents. These are harness controls, not OS isolation.
- **H3:** CI installs OpenTofu at a pinned version with checksum verification (founder approval).
- **H4:** allow `scripts/infra-drift-github` (read-only).

### Spike (needs H1)

In `experiments/T-0015/`:

- write a draft `infra/` with two `cloudflare_worker` resources and import blocks;
- run `tofu init -backend=false && tofu validate` with no Cloudflare variables set, and record that none is requested;
- run `infra-gate` against the synthetic fixtures F1–F20 and P1–P5.

The no-op import itself is confirmed only by the founder's first `infra-plan --adopt`.

## Revision 2

Changes in response to verification r1 (fail) and the executive's rulings, each fixed as a class (LES-005):

1. **Reach claims (B1, ruling 1).**
   - I audited every "cannot", "can't be touched" and "out of reach" claim. Each is now stated on three axes: managed by the IaC, direct API reach, and runtime reach through bindings (R-0004 §0, §4.3, §8.3).
   - Runtime reach is not redesigned. It equals the deploy token's, which R-0003 decision 1 accepted.
   - DNS Write is stated as covering the whole `speck.page` zone, which is dedicated to Spectral Plane (FDN-003), so no unrelated founder DNS is reachable. The impact is on the project's own domain.
   - The Workers Admin day is called out as account-wide Worker reach.
   - A C3 leak row was added, and harness denies are distinguished from OS isolation (§4.2).
2. **Plan gate (B2, ruling 2).** §8.4 specifies `infra-gate` against the plan JSON:
   - an allow-list of `actions` arrays, rejecting any array containing `delete` (so both replacement orders), `forget`, `read` and unknown values;
   - adopt mode requiring `importing` plus `["no-op"]` plus a matching inventory ID;
   - change mode requiring a matching `before.id` and `pending` for creates;
   - per-type identity attributes, compared in `before`/`after` and `after_unknown`;
   - narrow, recorded overrides that are never allowed in adopt mode;
   - 20 failing fixtures (F1–F20) and 5 passing (P1–P5).

   `prevent_destroy` is now described as a second layer only, since it disappears with the block. The guard moved from a deny-list to a type allow-list.
3. **GitHub Administration write (B3, ruling 3).**
   - The C2 leak table now covers environment deletion (which removes its secrets and protection rules), branch-rule changes, branch-protection weakening, repository deletion and settings changes.
   - Re-evaluated: the GitHub environment and its policy are **removed from IaC scope**. They stay manual with `scripts/infra-drift-github`, which uses credential-free `GET`s (Actions read or public access) and compares secret names to `deploy.yml`.
   - C2 is deleted. Scope, credentials, founder decisions (new decision 4) and harness proposals (new H4) are updated to match.
4. **Suggestions adopted:**
   - "credential-free validation" replaces "offline";
   - "fewer executable inputs under the proposed workflow" replaces "only candidate";
   - Pulumi bridge evidence is cited and parity is marked unverified;
   - the Alchemy bootstrap objection is scoped to `Cloudflare.state()` outside CI;
   - `nuke`'s filters, dry-run and confirmation are noted;
   - the ruleset import form is corrected to `zones/`, and the redirect rule is kept manual;
   - the Custom Domain is an explicit Task D go/no-go;
   - the managed count is corrected: 2 today, 6–7 after Task D. That also led to recommending adoption at Task D rather than now.

## Revision 3

Final round (LES-007), in response to verification r2's two remaining items. Anything still open moves to the gate implementation task's acceptance criteria (R-0004 §8.4, "Criteria for the implementation task").

1. **Task D credential reach (B1, ruling 1).**
   - **Disclosure:** the Custom Domain attach API accepts only product-level grants (Workers Editor, Admin or Scripts Write), and Custom Domains have no per-Worker role. The leak table (R-0004 §4.3) now has a **conditional column**: a token with that grant can update, deploy, roll back and rename **every Worker in the account, including the founder's unrelated Workers**.
   - **Options (decision 8):** (a) manual dashboard attach [recommended]; (b) a separate token holding the grant, created and revoked around one apply; (c) the grant held permanently in C1 (no-go).
   - **Changes to match:** C1 at Task D now gains **zone DNS Write only**. Scope, the §2.1 matrix, §3, the migration plan and the guard allow-list follow from that.
   - **Zone dedication:** reworded as FDN-003's intent, which the founder confirms with a record inventory at Task D, not a permission boundary.
2. **infra-gate spec (B2, ruling 2).**
   - **ID shapes:** the inventory now has separate `import_id` (composite) and `state_id` (bare) fields. `importing.id` is compared with `import_id`, and `before.id`/`after.id` with `state_id`. Import blocks are checked against the inventory before `plan` (R0a), because `ImportState` reads the target. Fixtures F21–F24, and P6 (the same Worker in both modes).
   - **Overrides:** the override is now `--allow-replace`. It lifts only the action allow-list, and only for the two replacement arrays. The scope, ID and identity rules are marked non-overridable (N). State moves (`previous_address`) and `["forget","create"]` are rejected. Fixtures F25–F28.
   - **Pending creates:** a create must match its founder-approved identity, its address must be absent from `prior_state`, and there must be no matching object in a pre-plan live listing (R0b, which fails closed) and no duplicate identity in the inventory. Fixtures F29–F33.
   - **Criteria for the implementation task:** 8 items, at the end of R-0004 §8.4.
3. **Verification r2 notes adopted:** the GitHub drift check prints `secret names: NOT CHECKED` on 401/403 and leaves the names check to the founder. It replaces Task D criterion 4(a)'s settings read only, not 4(b).
