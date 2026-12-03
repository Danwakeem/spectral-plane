# T-0011 result: INIT-003 increment 1 design and scoped Cloudflare deploy credentials

- Report: [`docs/research/R-0003-init003-increment1-design.md`](../../../docs/research/R-0003-init003-increment1-design.md), revision 3.2.
- Status: design proposal. The founder's decisions of 2026-12-02 are recorded in §8; everything else is a proposal.
- Nothing was created on Cloudflare or GitHub: no account access, token, `wrangler login`, deploy or DNS. No money was spent. No governance files were edited.

## Revision 3.1: founder direction on prod deploys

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
- **Unresolved:** the Custom Domain permission discrepancy (Q6).
- A local browser spike was denied (`external_directory`) and not worked around.

## Founder decisions (decided 2026-12-02; recorded in R-0003 §8)

1. **Decided:** two accounts, done by the founder. "speck - prod" is the renamed existing account and holds speck.page; "speck - dev" is new. Caveat, unverified: any other resources in "speck - prod" are within the prod token's reach.
2. **Decided:** tokens approved as in §3.2. Decision 3 adds a third token of the same shape, the CI staging token, stored only in the GitHub environment `dev`.
3. **Decided (changed pipeline):** every push to `main` deploys to staging in "speck - dev", runs a light e2e, and deploys the same commit to prod only if the e2e passes. There is no human gate. The residual risk is founder-accepted.
4. **Decided:** R2 checkout in both accounts, plus a billing notification. Recommended threshold: a **$1 budget alert** per account (optional second at $5), because expected usage-based spend is $0 against the FDN-006 budget of $15.
5. **Decided:** prod API origin as stated.
6. **Decided:** per-agent publish keys. The e2e has its own key.
7. **Decided:** N1–N4 accepted for increment 1.
8. **Decided:** neutral subdomains, chosen by the founder. The bootstrap checklist, including the staging resources, is in R-0003 §8.8.
9. **Decided:** harness rules and `wrangler logout` approved.
10. **Decided:** toolchain and CI changes approved.

## Revision 3.2: design changes required by decision 3

- **Pipeline:** `deploy.yml` with `deploy-dev` (staging) → `e2e` → `deploy-prod`.
  - Runs are serialized (`concurrency`).
  - Every job checks out `github.sha`, and `deploy-prod` asserts the SHA matches the one that passed staging.
  - A failure in staging or the e2e skips prod, turns the run red, and leaves prod on its last good deploy.
- **E2E (light):** publish over HTTP and over MCP, view both links (200, the published bytes, the security headers), and one 401 check without a key.
- **Credentials:**
  - The CI staging token (Editor on the `-staging` Workers) lives only in the `main`-only environment `dev`, separate from the agents' local `-dev` token.
  - Per-Worker Editor separates who **manages** which Workers.
  - D1 Write and bindings are account-wide, so unreviewed local code can tamper with staging **data**, but not with the staging code or with prod. The e2e is therefore a quality gate, not a security boundary.
  - A third account is noted as a later option, not recommended now.
- **Residual risk (§3.2):** merged code runs with the staging and then the prod credential. The e2e catches broken changes, not malicious ones.
- **Guard and Task D:**
  - The guard checks that only `deploy.yml` references `dev` and `production`, the `needs` chain, that no failure-bypass conditions exist, the concurrency group, and SHA-pinned checkouts.
  - Task D verifies both environments' branch policies, the guard fixtures, the pipeline order on the same SHA, that the e2e can go red, and that the local token cannot deploy staging Workers.
- **Names:** resources now carry an `-<env>` suffix (`spectral-dev`, `spectral-staging`, `spectral-prod`, and so on).

## Proposals (for the executive; not applied)

- The `opencode.jsonc` rules in R-0003 §3.4.
- The `ci-local` Node step, the `deploy.yml` workflow and the workflow guard.
- A 90-day token-rotation reminder in the executive log.

## Open questions

- **Q2:** does `wrangler deploy` leave a dashboard-attached Custom Domain alone?
- **Q3:** does a per-Worker Editor deploy need anything else, and is D1 Editor offered at product scope?
- **Q6:** the Custom Domain permission discrepancy.

## Budget

About 50 of 60 steps across both revisions.
