# T-0011 result: INIT-003 increment 1 design and scoped Cloudflare deploy credentials

- Report: [`docs/research/R-0003-init003-increment1-design.md`](../../../docs/research/R-0003-init003-increment1-design.md), revision 2.
- Status: design proposal for founder approval. Nothing in it is a decision.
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

## Founder decisions needed (details in R-0003 §8)

1. **Two accounts:** prod is the existing account with speck.page, dev is new. Recommended. If the prod account holds other storage, it is within the prod token's reach.
2. **Approve the two tokens:** Workers Editor on named Workers, plus D1 Editor (or D1 Write), 90 days, no zone, user, billing, member or token permissions.
3. **Recorded direction, no longer a question.** There is no manual prod gate; every push to `main` deploys automatically. Founder settings on the `production` environment: branches exactly `main` with no tags, the token stored as this environment's secret, and no required reviewers. The founder accepts the residual risk that anything merged to `main` runs with the prod credential.
4. **R2 subscription checkout in both accounts** (billing exposure), or a D1-only stopgap.
5. **Prod API origin:** `spectral-api.<prodsub>.workers.dev` now; a second domain before increment 3.
6. **Per-agent publish keys in increment 1.** Recommended: yes.
7. **Accept residual egress through navigation and WebRTC (N1–N4) for increment 1.** Recommended: accept.
8. **Dashboard bootstrap:** the subdomains, the named Workers, D1 and R2 in each account; attach speck.page at Task D.
9. **Harness rules** (R-0003 §3.4), and `wrangler logout`.
10. **Toolchain and CI changes** (Node step, `deploy-prod.yml`).

## Proposals (for the executive; not applied)

- The `opencode.jsonc` rules in R-0003 §3.4.
- The `ci-local` Node step and the `deploy-prod.yml` workflow.
- A 90-day token-rotation reminder in the executive log.

## Open questions

- **Q2:** does `wrangler deploy` leave a dashboard-attached Custom Domain alone?
- **Q3:** does a per-Worker Editor deploy need anything else, and is D1 Editor offered at product scope?
- **Q6:** the Custom Domain permission discrepancy.

## Budget

About 50 of 60 steps across both revisions.
