# T-0011 result: INIT-003 increment 1 design and scoped Cloudflare deploy credentials

- Report: [`docs/research/R-0003-init003-increment1-design.md`](../../../docs/research/R-0003-init003-increment1-design.md), revision 6.
- Status: design proposal. The founder's decisions and directions of 2026-12-02 are recorded in R-0003 §8; everything else is a proposal.
- Nothing was created on Cloudflare, GitHub or PostHog: no account access, token, `wrangler login`, deploy or DNS. No money was spent. No governance files were edited.

## Revision 6.1: verification r6 pass-with-notes, and FDN-016

- **Verdict:** verification r6 is pass-with-notes, with no design blockers.
- **FDN-016,** recorded as R-0003 §8 decision 14 and in the bootstrap checklist:
  - Spectral Plane reuses the founder's single, otherwise empty PostHog project, with no paid plan.
  - All flag keys are prefixed `spectral-`.
  - The flag-management personal key is scoped to that project.
- **Reviewer notes carried into acceptance criteria:**
  - **Task A 13:** a failed freshness lookup means no deploy, a failed run, and the SHA field compared.
  - **Task A 14:** no `continue-on-error` or shell masking on `deploy`.
  - **Task E 8:** remove the stale "bad toggle → off" sentence, make the billing wording conditional, and record PostHog's paid tier.
  - **Task E 9:** confirm the key scope on the reused project.

## Revision 6: response to verification r5 (FAIL, three narrow items)

| Finding | Change (fixed as a class) |
| --- | --- |
| **1** Step gating | Every gate is now an explicit step output. GitHub semantics are cited: the default `success()` check applies to every `if`, `failure()` is true when any previous step fails, and `steps.<id>.outputs` come from `$GITHUB_OUTPUT`.<br>• `fresh` sets `fresh=true/false`, and every later step runs only `if: steps.fresh.outputs.fresh == 'true'`.<br>• A separate `deploy_start` step sets `started=true` before the first wrangler call.<br>• `rollback` runs only `if: failure() && steps.deploy_start.outputs.started == 'true'`.<br>• No early `exit 0` is relied on anywhere: I audited the pipeline, the failure behaviour and Task A's criteria.<br>• The `ci-local` guard checks the step ids, their order and each exact condition. |
| **2** Flag trust | `errorsWhileComputingFlags: true` makes the whole response untrusted: every flag is off and nothing is cached. The report states that the 30-second TTL bounds reuse of a cached value, not propagation of a remote change, which is PostHog's and undocumented. A valid but mistaken `true` toggle by an agent enables the feature; the mitigation is that security controls are never behind flags, proven by the Task E matrix, not the cache. |
| **3** Cost | PostHog's free allowance and billing limits are organization-wide [V], so other projects in the founder's organization share them. A limit hit elsewhere also turns our flags off, failing closed. A dollar limit per product is verified; whether $0 is accepted is **not**, so the lowest accepted value is a founder bootstrap check. The bootstrap also checks current organization usage and the free plan's one-project limit [V], since a dedicated project may need a paid plan. |
| Suggestions | Concurrency is described as replacing pending runs, with no ordering guarantee; deployment depends on the freshness gate. Logs custom retention, not Logs ingestion, is what lacks a billing limit [V]. |

## Revision 5: response to verification r4 (FAIL), and FDN-014

| Finding | Change |
| --- | --- |
| **1** Rollback and smoke | The `ci-local` guard now requires the rollback step (`if: failure()`, running `scripts/deploy-rollback`, no `continue-on-error`), the version-recording step and the rerun guard, all before the deploy. `deploy-rollback` rolls back **every Worker changed in the run**, so a partial deploy (api deployed, view failed) is covered. Task D proves both Workers are restored using local stub fixtures; it no longer deliberately breaks prod. The smoke asserts that `Access-Control-Allow-*` (outside `/_sdk/*`) and `Set-Cookie` are absent. The report restates that a Worker rollback does not undo D1 migrations or bound-resource changes. |
| **2** Flags vs. security | A Task E matrix (flag on, off, PostHog unavailable, quota-limited) proves the security headers, forbidden-header absence, 401s and identical 404s are unchanged in every state. `quotaLimited` (documented) and `errorsWhileComputingFlags` count as off and are never cached. A cached `true` lasts at most 30 seconds per isolate, tested with an injected clock. |
| **3** PostHog keys | Project secret keys support only read scopes such as `feature_flag:read`, not flag writes [V]. The flag-management key is therefore a **personal API key**, with `feature_flag:write` only and its access scope limited to project `spectral-plane` [V: scopes and personal-key docs]. The flag billing limit does **not** cap event ingestion through the public token. Because the token is public, the report recommends $0 limits on product analytics and every other ingestion-billed product, and not enabling Logs, which can't have a limit [V]. |
| Suggestion | The rerun guard (`git ls-remote` against `main`) stops a rerun or a stale queued run from rolling prod back to an older commit. Concurrency semantics are cited: one pending run per group, and newer runs replace older ones. |
| FDN-014 | Recorded in §8: 11, delete "speck - dev" (founder action); 12, key set approved (the founder supplies `phc_…` and creates the scoped personal key, never pasted in chat, stored outside the repository, used only via `scripts/agent-flags`; the PostHog MCP stays denied); 13, option (b) approved. |

## Revision 4: production only, with feature flags (founder direction)

This supersedes FDN-012's two-environment model, revision 3.2's staging design, and an interim two-environment draft that was never committed.

- **Pipeline:** push to `main` → deploy that commit to prod → smoke/e2e against prod → automatic `wrangler rollback` to the recorded versions on failure. The smoke covers `/healthz`, publish over HTTP and MCP, both views with the exact security headers, HEAD and an unknown link, and a 401 without a key.
- **Credentials:** exactly one deploy credential, the prod token, held only in the `main`-only `production` environment. Agents never deploy or hold it; they iterate locally with `wrangler dev`/Miniflare and the Vitest Workers integration.
- **Removed:** the dev account, dev token, staging and `scripts/agent-deploy`.
- **Harness proposal:** denies agents direct `wrangler deploy`, `login`, `secret`, `versions`, `rollback` and `--remote`. The real control is that no credential exists on the machine.
- **"speck - dev":** recommend that the founder deletes it (decision 11).
- **Feature flags (R-0003 §3.5):**
  - **Provider:** OpenFeature over PostHog. PostHog's official `@posthog/openfeature-node-provider` exists [V], and PostHog documents `posthog-node` in Cloudflare Workers [V]. Whether the OpenFeature SDK and provider run in `workerd` is **not verified**. Task E tries it, with a thin `/flags` provider as the fallback [I].
  - **Evaluation:** remote, with the public project token, a per-isolate 30-second cache and a 300 ms timeout. It **fails closed**: new behaviour stays off whenever PostHog is slow or unreachable.
  - **Identifiers sent:** only publish-key labels and a constant `guest`. No events.
  - **Rollout:** targeting goes e2e and agents first, then everyone. Flags are removed after rollout.
  - **What flags don't protect:** build and deploy failures, dependencies, header or isolation regressions, and D1 migrations, which must be expand/contract.
- **Keys and test data:** PostHog keys come with a leaked-key table. Test artifacts are marked `e2e` and purged by a daily cron.
- **Cost:** PostHog worst case is about 31,500 flag requests/month against 1M free [V]. Recommend a $0 feature-flag billing limit, under which PostHog stops evaluating and the provider fails closed.
- **Tasks:** Task E (flags) added. The order is A → E → B → C → D.
- **New decisions:** 11 (the dev account), 12 (PostHog keys) and 13 (flag management by agents; recommended: agents create and roll out via a project-scoped key and `scripts/agent-flags`).

**Also in this revision:**

- **Reviewer wording:** residual-channel summaries now say "residual channels include …" and state that the list is not exhaustive.
- **Founder input on existing resources:** "speck - prod" may hold other resources. The founder accepts that the prod token's runtime and D1 reach includes them (decision 1 and the leak table).
- **Resource identification:**
  - Cloudflare Resource Tagging (public beta, all plans) supports Workers, D1 and R2 [V].
  - No tag key was found in the Wrangler configuration reference [I], so the founder tags `project=spectral-plane` at bootstrap.
  - Every resource also carries the reserved `spectral-` name prefix, which the `ci-local` guard enforces on wrangler configs.
  - Task A's acceptance includes the founder's tag listing as evidence.

## Revision 3.1: founder direction on prod deploys (superseded by revision 4)

- **Direction (2026-12-02):** the founder directed that production has no manual approval gate. PRs merge under the existing protections, and every push to `main` deploys to prod automatically (AP-024).
- **Removed:** the required-reviewer and self-review gate, and the `plan` approval job.
- **Kept:**
  - the prod token only in a `main`-restricted `production` environment;
  - a deploy trigger of push to `main` only (no dispatch, `pull_request_target`, `workflow_run` or tags);
  - the offline `ci-local` workflow-shape check;
  - separate dev and prod accounts;
  - checkout of exactly the pushed commit.
- **Recorded residual risk (founder-accepted):** anything merged to `main` runs with the prod credential. That includes dependencies, the lockfile, build config and migrations. The controls are branch protection, required CI and per-task verification.
- **Proposed compensating controls (none adds a human gate):**
  - a pinned wrangler version with lockfile-only installs;
  - a `ci-local` lockfile check;
  - a post-deploy smoke test with automatic `wrangler rollback`, which needs only Editor.
- **Task D** now verifies the branch policy (exactly `main`, no tags, no reviewers), the guard fixtures, and that a non-`main` ref cannot reach the environment.

## Revision 3: response to verification r2 (FAIL; B1 closed)

| Finding | Change |
| --- | --- |
| **B2** Prod credential gate | The GitHub environment `production` now has the **founder as the only required reviewer**, with prevent self-review on. Deployment branches are exactly `main` with no tags. The trigger is push to `main` only; the workflow has no `workflow_dispatch`, `pull_request_target`, `workflow_run` or tag trigger. GitHub documents that a job "cannot access environment secrets until one of the required reviewers approves it". A secret-free `plan` job shows the founder the SHA and the diff of every input that runs with the credential (workflows, `package.json` and lockfile, wrangler configs, migrations, source), plus the wrangler version. The deploy job checks out exactly that SHA. The report states exactly what one approval covers. An offline `ci-local` guard pins the workflow shape. Task D verifies the gate without releasing the secret: environment settings via the API, guard fixtures, and a first run stopping at "Waiting for review". |
| **B3** G3 scope | G3 now covers only the enumerated mechanisms that are tested. New **N4** covers WebRTC and any other connectivity outside `connect-src`. CSP3 defines a `webrtc` directive, but MDN's browser-compat data has no entry for it, so `webrtc 'block'` is sent as hardening that nothing relies on. Decision 7 now covers accepting N1–N4. Task B pins the observed WebRTC behaviour. |
| Suggestions | G4 is scoped to Worker-generated responses; edge or platform error pages cannot carry artifact bytes. The G1 probe in Task B is now a **navigation**, asserting the request arrived with no `Authorization` or `Cookie` header and got 401. N3 now says only that the application does not log `/_sdk/` request data. The token table now says "no direct management access" to other Workers. |

## Revision 2: response to verification r1 (FAIL)

| Finding | Change |
| --- | --- |
| **B1** Per-Worker tokens; the leak table | The design now uses account API tokens with **Workers Editor on the two named Workers**, per Cloudflare's Workers roles documentation and its 2026-09-15 changelog. Editor "Cannot create or delete Workers". Per-Worker scope requires that the Workers already exist, so the founder bootstraps them. D1 has no documented per-database role, so D1 Write (or D1 Editor, if offered) applies to the whole account. The leak table (R-0003 §3.3) now covers: runtime reach through bindings to all storage in that account; secret plaintext readable through redeployed code; no subdomain change (Subdomain Update accepts only Workers Admin or Scripts Write); and the **documented discrepancy on Custom Domain permissions**, with no blanket guarantee. |
| **B2** Dev and prod separation | Bindings need no permission, so one account cannot separate dev from prod. The design now uses **two accounts**: the existing account for prod and a new one for dev. The dev token stays local and is used only through `scripts/agent-deploy`, which has no prod mode. The prod token exists **only** in a `main`-only GitHub environment, used by `deploy-prod.yml` on merged code. Decision 3 adds founder-only review of `.github/workflows/**`. Each credential's reach is stated. The dev token's exposure to worktree code is disclosed and limited to the dev account. |
| **B3** Isolation claim | The guarantees are now G1 (no API authority), G2 (no reads), G3 (no fetch, XHR, WebSocket, beacon, ping, form, frame, popup or worker channel; subresources only from `/_sdk/`) and G4 (fail-closed headers). The design states what is **not** guaranteed: N1 is top-level navigation, including meta refresh and link clicks, carrying anything the page holds, including guest input; N2 is resource hints; N3 is `/_sdk/` requests. The sandbox is reduced to `allow-scripts`. Increment 1 accepts N1–N3 (decision 7) under the rule that the platform injects nothing into artifacts. Task B now tests fail-closed headers on every path (GET, HEAD, 404, 405, 500), egress blocking against a sink server, and pinned navigation behaviour. Task C tests `/_sdk/` routing: no 3xx (`html_handling: "none"`, verified), a file-type allow-list, and a sandbox CSP when a file is navigated to directly. |
| Suggestions | R2 subscription checkout is now documented and becomes decision 4, with a D1-only fallback. D1 `batch()` atomicity is documented. The view URL is returned only at publish time, `getArtifact` never returns it, and a no-capability-URL logging rule is added. The headroom arithmetic is corrected. Trailing whitespace is removed. |

## Confidence

- **High** for cited facts: PSL status, Workers roles, binding permissions, accepted permissions on the API reference pages, R2 checkout, D1 `batch` atomicity, `html_handling`, and the free tiers.
- **Medium** for the [I] browser claims: module scripts needing ACAO, popups blocked without `allow-popups`, how `'self'` behaves in a sandbox, and the storage failures. Task B and C tests cover each one.
- **Medium** for the flags design: the provider's existence and PostHog's Workers guidance are verified, but running the OpenFeature SDK in `workerd`, the default events and GeoIP behaviour are inferences that Task E tests. Resource Tagging is a public beta.
- **Unresolved:** the Custom Domain permission discrepancy (Q6).
- A local browser spike was denied (`external_directory`) and not worked around.

## Founder decisions (recorded in R-0003 §8)

The latest direction is **production only**, with feature flags. It supersedes FDN-012.

1. **Decided:**
   - "speck - prod" is the only account.
   - Pre-existing resources there are within the prod token's reach; the founder accepts this.
   - Every project resource gets the `spectral-` prefix and the `project=spectral-plane` tag.
2. **Decided:** one deploy token, `spectral-prod-deploy`, as specified in R-0003 §3.2. It lives only in the `production` environment. The dev and staging tokens are superseded.
3. **Decided:** push to `main` → prod deploy → smoke → automatic rollback. There is no human gate, and the residual risk is accepted.
4. **Decided:** R2 checkout in "speck - prod". Recommended: a $1 budget alert, with an optional second at $5.
5. **Decided:** prod API origin `spectral-api.<prodsub>.workers.dev` for now.
6. **Decided:** per-agent publish keys. The smoke test has its own `e2e` key.
7. **Decided:** N1–N4 accepted. Residual channels include self-navigation and WebRTC; the list is not exhaustive.
8. **Decided:** a neutral subdomain. The bootstrap checklist, now including tagging and PostHog setup, is in R-0003 §8.8.
9. **Decided:** harness rules and `wrangler logout`.
10. **Decided:** toolchain and CI changes.
11. **Decided (FDN-014):** delete "speck - dev". This is a founder action.
12. **Decided (FDN-014):** the PostHog key set.
    - The founder supplies the public project token (`phc_…`, kept in config).
    - The founder creates the flag-management personal API key: `feature_flag:write`, project `spectral-plane` only. It is never pasted in chat, stored outside the repository where agents can't read it, and used only via `scripts/agent-flags`.
    - The PostHog MCP stays denied.
13. **Decided (FDN-014):** option (b). Agents create flags and roll them out fully, through that key and wrapper.
14. **Decided (FDN-016):** reuse the founder's single PostHog project, with `spectral-` flag keys and the personal key scoped to that project.


## Proposals (for the executive; not applied)

- The `opencode.jsonc` rules in R-0003 §3.4.
- The `ci-local` Node step, the `deploy.yml` workflow (deploy, smoke, rollback) and the workflow guard, including the `spectral-` prefix check.
- If decision 13 is (a) or (b): `scripts/agent-flags`, with a harness allow rule for it.
- A 90-day token-rotation reminder in the executive log.

## Open questions

- **Q2:** does `wrangler deploy` leave a dashboard-attached Custom Domain alone?
- **Q3:** does a per-Worker Editor deploy need anything else, and is D1 Editor offered at product scope?
- **Q6:** the Custom Domain permission discrepancy.
- **Q7:** do the OpenFeature SDK and the PostHog provider run in `workerd`, and does the SDK emit flag-called events by default?
- **Q8 (closed):** project secret keys can't write flags, so the flag-management key is a scoped personal key.
- **Q9:** what is PostHog's per-request flag price above 1M/month? Irrelevant with a $0 limit.
- **Q10:** can `wrangler rollback` be refused, for example after binding changes?

## Budget

The original 60-step budget was exceeded across revisions 1–4. The extra steps came from founder-directed scope changes (environment model, flags, tagging), not from the original contract.
