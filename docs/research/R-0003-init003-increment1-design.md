---
id: R-0003
task: T-0011
title: INIT-003 increment 1 design and scoped Cloudflare deploy credentials
author: architect
date: 2026-12-02
revision: 6.2 (T-0014: stale toggle and billing wording corrected; PostHog flag price recorded)
status: design proposal (informs founder decisions; is not a decision)
aps: [AP-009, AP-002, AP-008, AP-012, AP-017, AP-024, AP-025]
---

# R-0003 INIT-003 increment 1: design and deploy credentials

## Revision history

| Rev | Change |
| --- | --- |
| 1 | First design. Verification failed for three reasons: (B1) it missed per-Worker account tokens and understated what a legacy token can do; (B2) one credential reached prod from unreviewed dev code; (B3) it overstated guest-data isolation. |
| 2 | B1: per-Worker **Editor** tokens (§3.1) and a corrected leak table (§3.3). B2: separate dev and prod **accounts**; the prod credential exists only in a `main`-only GitHub environment (§3.2, §3.4). B3: narrowed guarantees, a list of what is not guaranteed, the sandbox reduced to `allow-scripts`, a fail-closed header invariant, and test requirements (§1.5, §7). Also: R2 checkout and D1 `batch` atomicity are now documented (old Q1 and Q4 closed); link minting is reconciled with hash-only storage (§1.4). |
| 3 | B2: the prod secret is released only after the **founder approves each deployment** as a required reviewer on the GitHub environment. The trigger is push to `main` only, the branch rule is exactly `main`, and the checkout is immutable. The design states exactly what the founder approves, and Task D checks the protection without a real secret (§3.2, §3.4). B3: G3 now covers only the listed, tested mechanisms. WebRTC is disclosed as N4, with `webrtc 'block'` added as an unrelied-on hardening. Suggestions: G4 is scoped to Worker-controlled responses; the API probe in Task B is now a navigation; N3 and the "any other Worker" wording are clarified. |
| 3.1 | **Founder direction:** no manual approval gate. Every push to `main` deploys to prod automatically (AP-024). The required-reviewer and self-review gate is removed, along with the `plan` approval job. Kept: the `main`-only environment secret, the push-to-`main`-only trigger, the `ci-local` workflow guard, separate accounts, and checkout of the exact pushed commit. The residual risk is stated as founder-accepted, with compensating controls proposed (§3.2). Decision 3 is recorded as direction. Task D now verifies the branch restriction (§7). |
| 3.2 | **Founder decisions recorded in §8 (2026-12-02).** Decision 3 changed the pipeline to staging, then e2e, then prod:<br>• `deploy.yml` with `deploy-dev` → `e2e` → `deploy-prod`, serialized, on the same SHA;<br>• a third token (CI staging) in a `main`-only GitHub environment `dev`;<br>• staging Workers, D1 and R2 in "speck - dev", separate from the agents' `-dev` resources;<br>• shared storage reach disclosed, with the e2e defined as a quality gate;<br>• the guard and Task D updated.<br>Also: resource names now carry an `-<env>` suffix, and a $1 budget alert is recommended. |
| 4 | **Founder direction: production only.** This supersedes FDN-012 and the two-environment and staging designs of revision 3.2 and an uncommitted interim draft.<br>• Removed: the dev account, dev token, staging and `scripts/agent-deploy`.<br>• Agents never deploy.<br>• The pipeline is push to `main` → prod deploy → prod smoke/e2e → automatic rollback.<br>• Added §3.5: feature flags via OpenFeature and PostHog (provider, fail-closed evaluation, identifiers, targeting, lifecycle, keys, a leaked-key table, and what flags do not protect); e2e test data in prod; PostHog cost; Task E.<br>• §8 rewritten.<br>G1–G4, N1–N4 and the prod token design are unchanged. |
| 5 | Changes from verification r4:<br>• **Rollback:** the guard now requires the rollback step, the version recording and the rerun guard. `scripts/deploy-rollback` rolls back every Worker changed in the run, including after a partial deploy, and Task D proves both Workers are restored using local fixtures. The smoke asserts that `Access-Control-Allow-*` (outside `/_sdk/`) and `Set-Cookie` are absent. A Worker rollback does not undo D1 or bound-resource changes.<br>• **Flags:** the cache bound is a 30-second TTL; `quotaLimited` and `errorsWhileComputingFlags` count as off and are not cached; a Task E matrix proves flags cannot change headers or authorization.<br>• **PostHog keys:** the flag-management key is a personal API key with `feature_flag:write` scoped to one project, because project secret keys are read-only. The flag billing limit does not cap event ingestion, so $0 limits are recommended for analytics and other ingesting products.<br>• **Reruns:** pending pushes and reruns are handled by the rerun guard.<br>• **FDN-014** recorded (decisions 11–13). |
| 6 | Changes from verification r5, each fixed as a class:<br>• **Step gating:** every gate is a step output tested in an `if` (`fresh`, `deploy_start.started`); `rollback` is `failure() && steps.deploy_start.outputs.started == 'true'`; no early exit is relied on anywhere; the guard checks each condition; GitHub semantics cited.<br>• **Flags:** `errorsWhileComputingFlags: true` makes the whole response untrusted (all off, nothing cached). The TTL bounds cache reuse, not remote propagation. A mistaken valid toggle enables the feature, and the mitigation is that security controls are never flagged.<br>• **Cost:** PostHog's free allowance and limits are organization-wide. A $0 limit is unverified and becomes a founder bootstrap check, as do the one-project free plan and current usage.<br>• **Suggestions:** concurrency replaces pending runs rather than ordering them; Logs custom retention, not Logs ingestion, lacks a limit. |
| 6.1 | Verification r6 passed with notes.<br>• FDN-016 recorded (decision 14): reuse the founder's single PostHog project, `spectral-` flag keys, and the personal key scoped to that project. This replaces the dedicated-project choice.<br>• Reviewer notes carried into acceptance criteria: Task A 13–14 (failed freshness lookup, no suppressed deploy failures) and Task E 8–9 (stale toggle and billing wording, key scope on the reused project). |
| 6.2 | T-0014 (Task E criterion 8): §8 decision 13 now says a valid mistaken toggle enables the feature; the billing wording in §6 and its total is conditional on the lowest accepted limit; PostHog's published paid flag tier is recorded, closing Q9. |
| 6.3 | T-0019 (Task C): Cloudflare's asset serving answers differently encoded paths with `307` whatever `html_handling` says, so the viewer Worker now runs first and serves an exact list of vendored files (§4). SDK requests therefore count as Worker requests (§6). |
| 6.4 | T-0020: §8 decision 8 records the chosen `workers.dev` subdomain, and Q3 is closed (DIS-009). |
| 6.5 | T-0026: Cloudflare's proxy added a script to artifact pages on `speck.page`. The viewer now sends `Cache-Control: no-store, no-transform`, and the smoke views an artifact as a browser does (§1.5). |
| 6.6 | T-0028 (FDN-028): publishing requires share metadata, and robots.txt lets link-preview bots fetch `/a/` (§1.4). |
| 6.7 | T-0032 (R-0005 Task A, FDN-031): `getArtifact` takes an ID or a link and lists versions, `readArtifact` is added, the `e2e` key is kept apart (§1.1, §1.2, §1.4), `versions` gains a nullable `title` (§1.3), and the smoke waits for the API version it deployed (§3.4). |
| 6.8 | T-0033 (R-0005 Task B): `reviseArtifact` adds a version or restores one, behind `spectral-revise` (§1.1, §1.2), new versions get random file names (§1.3), and the smoke updates its own page (§3.4). |
| 6.9 | T-0034: the flag lookup's timeout is 1,000 ms and a lookup without a complete answer is logged by reason (§3.5); the smoke sends a "switched off" update step again (§3.4). |
| 6.10 | T-0040 (R-0005 Task E): preview images, added behind `spectral-preview-images` and served by the viewer at `/i/<imageId>` (§1.1, §1.4), and the smoke checks one on its own page (§3.4). |
| 6.11 | T-0043: the API treats a request carrying `Origin` or `Sec-Fetch-Site` as keyless, because a session's network may add a publish key to a web page's requests; G1's assumption that browsers never attach a key is now enforced (§1.5), and the smoke checks it. |

## 0. Summary

- **Workers.** Two Workers, in production only:
  - `spectral-api` is the control plane. It holds one `publishArtifact` capability with HTTP and MCP adapters, and its D1 and R2 bindings.
  - `spectral-view` is the artifact origin. It has no storage bindings and reads through one RPC method.
- **One environment: production** (founder direction, §8; supersedes FDN-012's two-environment model).
  - Everything runs in Cloudflare account **"speck - prod"**, which holds `speck.page`.
  - There is no dev or staging environment. The unused "speck - dev" account is a founder action (decision 11).
  - Releases are made safe with **feature flags**: PostHog, accessed through OpenFeature (AP-001, §3.5). Code ships to prod with new behaviour off until it has been tested.
- **One deploy credential.** The prod token is an account API token with Workers *Editor* on `spectral-api` and `spectral-view` only, plus D1 Write. It lives **only** in the GitHub environment `production`, which is restricted to `main`.
  - The pipeline is push to `main` → deploy that commit → prod smoke/e2e → automatic `wrangler rollback` on failure (§3.4).
  - Agents never deploy or hold the token. They iterate locally with `wrangler dev`/Miniflare and the Vitest Workers integration, which need no credential.
  - The token cannot create or delete Workers, and has no zone, DNS, billing, member or token permissions.
- **What flags do not protect** (§3.5): build and deploy failures, dependency changes, security-header or isolation regressions, D1 migrations (which must be expand/contract), and anything outside a flag check. The smoke test and rollback cover the headers and the publish/view happy path.
- **Isolation, stated narrowly (§1.5).** Artifact pages get **no API authority**. They cannot read other origins' data. The enumerated, tested channels are blocked: fetch, XHR, WebSocket, EventSource, beacon, ping, form, frame, popup and worker. Residual channels include **self-navigation** and **WebRTC**, which `connect-src` does not govern (§1.5 N1–N4; the list is not exhaustive). Such channels can carry out anything the page holds, including what a guest types into it. Increment 1 accepts this (decision 7) because artifacts hold only what the publisher put in them, and the platform injects nothing.
- **Fail-closed invariant:** every Worker-generated viewer response that is not an SDK asset (200, 404, 405, 500, HEAD) carries the full security header set. Tasks B and C test navigation, routing and failure paths explicitly.
- **DIS-006:** self-host pinned `@ui-sdk/web` under `/_sdk/` as static assets, with no redirects (`html_handling: "none"`), a file-type allow-list, and `Access-Control-Allow-Origin: *` on `/_sdk/*` only.
- **Cost:** about **$0.85/month** (the approved domain). R2 needs a subscription checkout first (decision 4). PostHog flag evaluation fits its free 1M requests/month (§6).

**Key to labels.** **[V]** marks a verified fact; its source was retrieved 2026-12-02 unless stated. **[I]** marks an inference, **[A]** an assumption and **[R]** a recommendation.

## 1. Architecture

### 1.1 Workers and origins

```text
 agents (HTTP / MCP clients)                       guests (browsers)
          │ Authorization: Bearer <publish key>             │ GET /a/<linkId>
          ▼                                                 ▼
 ┌───────────────────────────┐   service binding   ┌───────────────────────────┐
 │ spectral-api (API origin) │◄────── RPC ─────────│ spectral-view (artifact   │
 │  core: publishArtifact    │  resolve(linkId)    │  origin)                  │
 │  adapters: HTTP, MCP      │                     │  /a/<linkId>  → HTML+CSP  │
 │  bindings: D1, R2, secret │                     │  /_sdk/...    → static    │
 └───────────────────────────┘                     │  no D1/R2 bindings        │
                                                   └───────────────────────────┘
```

**`spectral-api` routes:**

- `POST /v1/artifacts`: publish.
- `GET /v1/artifacts/{artifactId}`: metadata and version history, with no view URL (§1.4).
- `POST /v1/artifacts/lookup`: the same, by a link sent in the body (R-0005 §3.1).
- `GET /v1/artifacts/{artifactId}/versions/{n}`: one version's HTML (R-0005 §3.1).
- `POST /v1/artifacts/{artifactId}/versions`: a new version at the same link, or an old one restored (R-0005 §3), behind the flag `spectral-revise`.
- `POST /mcp`: MCP Streamable HTTP, stateless.
- `GET /healthz`: also names the running Worker version.

It sends no `Access-Control-Allow-Origin` and no `Set-Cookie` on any response.

**`spectral-view` routes:**

- `GET|HEAD /a/{linkId}`: the artifact.
- `GET|HEAD /_sdk/...`: static assets.
- `GET|HEAD /i/{imageId}`: a publisher's preview image, as `image/png` or `image/jpeg` (R-0005 §7, T-0040); the usual 404 unless its page has a link that is not revoked.
- `GET|HEAD /robots.txt`: link-preview bots may fetch `/a/` and `/i/`; everything else is disallowed (§1.4, T-0028, T-0040).
- Any other method: 405.
- Any other path: 404.

It reads with `env.API.resolve(linkId)` and `env.API.resolveImage(imageId)` on a named `WorkerEntrypoint`. Service bindings let "one Worker … call into another, without going through a publicly-accessible URL" [V: https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/rpc/].

**Why the split [R]:**

- AP-008 requires a separate boundary for untrusted content.
- A viewer bug cannot write or enumerate storage.
- R2 and D1 bindings have no read-only mode [I].

**Other settings:**

- Both Workers set `"preview_urls": false`. With `workers_dev` enabled, Version URLs are on by default [V: https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/], and each is an extra hostname.
- R2 public access (`r2.dev`) stays off.

### 1.2 Capability core and adapters (AP-009)

```ts
publishArtifact(
  input: { title: string; html: string },
  ctx:   { principal: AgentPrincipal; now: Date; store: ArtifactStore; viewBase: URL }
): Promise<Result<{ artifactId: string; version: 1; viewUrl: string },  // viewUrl returned only here (§1.4)
                  ValidationError | Unauthorized>>
getArtifact(input: { artifactId: string } | { link: string }, ctx): Promise<Result<ArtifactMeta, ValidationError | NotFound | Unauthorized>>
readArtifact(input: { artifactId: string; version: number }, ctx): Promise<Result<ArtifactContent, ValidationError | NotFound | Unauthorized>>
reviseArtifact(input: { artifactId: string; baseVersion: number; title?: string } & ({ html: string } | { fromVersion: number }), ctx)
  : Promise<Result<{ artifactId: string; version: number; currentVersion: number; live: boolean },
                   ValidationError | NotFound | Unauthorized | Conflict>>
```

- **Which artifacts a key may act on** (R-0005 §4): any, except that `e2e` and every other key are kept apart. A refusal is `not_found`.

- **Validation** happens in the core. `html` must be at most 1,048,576 UTF-8 bytes, and `title` 1–200 code points; these are the T-0004 limits. The content type is fixed to `text/html; charset=utf-8`.
- **Authorization:**
  - Each call needs an `AgentPrincipal`.
  - Both adapters resolve it from `Authorization: Bearer <publish key>`.
  - The key's SHA-256 is checked against the Worker secret `PUBLISH_KEY_HASHES`.
  - This exists so a public endpoint cannot host phishing HTML (decision 6). It is not increment 3's human sign-in.
- **MCP adapter:**
  - It uses `createMcpHandler`, which "creates a callable stateless MCP request handler from an MCP SDK v2 server factory" and needs no Durable Object or session [V: https://developers.cloudflare.com/agents/model-context-protocol/apis/handler-api/].
  - Its package versions are `agents` 0.34.1 and `@modelcontextprotocol/server` 2.4.0 [V: registry.npmjs.org]. Expect churn, so keep the adapter thin.
- **HTTP adapter:** a plain `fetch` handler, with no framework. The framework choice is still open per AGENTS.md.

### 1.3 Storage (AP-014)

| Store | Holds | Why |
| --- | --- | --- |
| **R2** `spectral-artifacts-prod` ("speck - prod"; §2) | `artifacts/<artifactId>/v1.html` for a published page, `v<n>-<random>.html` for later versions (R-0005 §3.3); immutable. A restored version shares its source's file. | Free egress [V: https://developers.cloudflare.com/r2/pricing/]. Immutable per-version keys suit increment 2. |
| **D1** `spectral-prod` ("speck - prod") | `artifacts`, `versions`, `links` | Transactional. The free plan allows 10 databases [V: https://developers.cloudflare.com/d1/platform/pricing/]. |
| KV | not used | Eventually consistent [I]. |

```sql
CREATE TABLE artifacts (id TEXT PRIMARY KEY, title TEXT NOT NULL, current_version INTEGER NOT NULL,
                        created_at TEXT NOT NULL, created_by TEXT NOT NULL);
CREATE TABLE versions  (artifact_id TEXT NOT NULL REFERENCES artifacts(id), version INTEGER NOT NULL,
                        r2_key TEXT NOT NULL, sha256 TEXT NOT NULL, bytes INTEGER NOT NULL,
                        created_at TEXT NOT NULL, created_by TEXT NOT NULL, PRIMARY KEY (artifact_id, version));
CREATE TABLE links     (link_hash TEXT PRIMARY KEY, artifact_id TEXT NOT NULL REFERENCES artifacts(id),
                        pinned_version INTEGER,            -- NULL = follow current_version (increment 2)
                        created_at TEXT NOT NULL, revoked_at TEXT);
-- Migration 0002 (T-0032); NULL in older rows, where the title is the artifact's.
ALTER TABLE versions ADD COLUMN title TEXT;
-- Migration 0003 (T-0036, R-0005 §6.2): one row per take-down. ON DELETE CASCADE, because D1 enforces
-- foreign keys and the nightly clean-up deletes `artifacts` rows without naming this table.
CREATE TABLE takedowns (id INTEGER PRIMARY KEY AUTOINCREMENT,
                        artifact_id TEXT NOT NULL REFERENCES artifacts(id) ON DELETE CASCADE,
                        created_at TEXT NOT NULL, created_by TEXT NOT NULL, undone_at TEXT, undone_by TEXT);
CREATE INDEX takedowns_artifact ON takedowns (artifact_id, id);
```

- **Publish order:**
  1. Put the R2 object.
  2. Insert `artifacts`, `versions` and `links` in one D1 `batch()`.

  D1 `batch()` "runs the statements in order in one SQLite transaction … If a statement fails or D1 cannot commit the transaction, none of the changes in the batch take effect" [V: https://developers.cloudflare.com/d1/worker-api/d1-database/]. The worst case is therefore an orphan blob, never a dangling row.
- **R2 requires a subscription.** "You need a Cloudflare account with an R2 subscription. If you do not have one … Complete the checkout flow to add an R2 subscription … R2 is free to get started with included free monthly usage. You are billed for your usage on a monthly basis" [V: https://developers.cloudflare.com/r2/get-started/]. The docs do not say whether checkout requires entering a payment method. The free allowance is not a spending cap. This is decision 4.
- **Fallback if decision 4 is "no":** store the HTML in D1 (a `versions.html` column). The maximum row or BLOB size is 2,000,000 bytes, and each database is limited to 500 MB on Free [V: https://developers.cloudflare.com/d1/platform/limits/]. That is about 2,500 versions of 200 KB. Treat it as a stopgap, kept behind the same `ArtifactStore` interface so moving to R2 later changes only the adapter.

### 1.4 Link scheme and the view URL

- **Format:**
  - `linkId` is 130 bits from `crypto.getRandomValues`, written as 26 characters of lowercase Crockford base32.
  - The URL is `https://<artifact-origin>/a/<linkId>`.
  - The internal `artifactId` (UUIDv7) never appears in public URLs.
- **Only `SHA-256(linkId)` is stored.** The platform writes the plaintext link in exactly one place: the publish response. It can also arrive from outside: in the body of a lookup (below), which is not kept, and in a title or HTML where the publisher wrote it, which is stored and returned as written.
  - `publishArtifact` mints the link inside the same D1 batch and returns `viewUrl` once.
  - `getArtifact` returns metadata and link status (created and revoked timestamps) and, since T-0036, the latest take-down as `{id, createdAt, createdBy}` (or `null`), **never a URL**. The server cannot reconstruct one.
  - `getArtifact` also **accepts** a link, in a request body only: it hashes the link ID and looks it up, revoked or not (R-0005 §3.1). It repeats no link, and `readArtifact` returns the stored HTML, including any link the publisher wrote in it.
  - A publisher who loses the URL republishes. Re-minting links is increment 3 (guest links).
- **Logging rule:**
  - Never log a full `/a/<linkId>` path or a `viewUrl`.
  - The viewer logs at most `link_hash[0:8]`.
  - Leave Workers invocation and request logging off for `spectral-view` unless the founder accepts that Cloudflare-side logs may hold capability URLs [I].
- **Lookup:** unknown, revoked (a page taken down is revoked, R-0005 §6.1) and malformed ids all return the same 404 (§1.5 invariant).
- **Headers:** `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow` and `Cache-Control: no-store, no-transform` keep links out of referrers, indexes and shared caches.
- **Link previews (FDN-028, T-0028):**
  - **Publish rule:** the published HTML must have a non-blank `<title>`, `<meta name="description">`, `<meta property="og:title">` and `<meta property="og:description">`. One non-blank copy of each anywhere is enough: tags in comments, in raw text such as scripts and styles, and an SVG's `<title>` don't count. Position is not checked, because deciding where the head ends without a document tree refused valid pages and was slow; authors are told to put the tags in `<head>`. The core refuses a page without them, over HTTP and MCP. A page the runtime's parser can't finish reading is accepted (it gives up on some markup, valid `<select>` content included), and reading stops once all four are found. The publisher writes them: the platform still injects nothing (decision 7). It helps publishers and is not a security control.
  - **Preview images (R-0005 §7, T-0040):** a publisher adds a PNG or JPEG to its page with `addPreviewImage` and names the address in `og:image`. The image ID is made like a link ID and only its hash is stored; the address is returned once. Adding is behind `spectral-preview-images`; serving is never flagged, and once images are on for any key but `e2e` neither Worker may go back to a version without the reader (R-0005 §7.6, `workers/api/README.md`). The CSP is unchanged, so a page cannot load `/i/` itself.
  - **robots.txt:** the bots below may fetch `/a/` and `/i/` and nothing else. Everyone else stays disallowed, and `X-Robots-Tag` is unchanged (every response but the vendored SDK files has it). A shared link's page is fetched by the app it was shared in; the link stays unguessable.

    | Token | What the bot's operator documents (retrieved 2026-12-07) |
    | --- | --- |
    | `Slackbot-LinkExpanding` | Token documented. "We do not currently honor robots.txt files", so the rule changes nothing today [V: https://api.slack.com/robots]. |
    | `facebookexternalhit` | Token documented. robots.txt applies, but it "might bypass robots.txt when performing security or integrity checks" [V: https://developers.facebook.com/docs/sharing/webmasters/web-crawlers]. |
    | `Twitterbot` | Token documented, and it "respects Google's robots.txt specification" [V, archived copy of 2023-12-31, because the live page is gone: http://web.archive.org/web/20231231224701id_/https://developer.twitter.com/en/docs/twitter-for-websites/cards/guides/getting-started]. |
    | `WhatsApp` | User agent `WhatsApp/2.x.x.x A\|I\|N` documented [V: https://developers.facebook.com/docs/whatsapp/link-previews]. Nothing on robots.txt: **unverified**. |
    | `LinkedInBot` | The token appears in LinkedIn's own robots.txt [V: https://www.linkedin.com/robots.txt]. No statement that the bot obeys robots.txt was found: **unverified**. |
    | `Discordbot` | No first-party documentation found: token and behaviour **unverified** (third-party reports only). |
    | `TelegramBot` | No first-party documentation found: token and behaviour **unverified** (third-party reports only). |

  - Not tested: what any of these apps actually shows for an artifact link, including whether `noindex` affects its preview. The check for WhatsApp and Apple Messages is in `workers/view/README.md` ("Real preview check"). LinkedIn is unverified.

### 1.5 API origin and artifact origin: what is guaranteed

**Facts:**

- [V] `workers.dev` is in the PRIVATE section of the Public Suffix List [https://publicsuffix.org/list/public_suffix_list.dat]. The site of `x.<sub>.workers.dev` is therefore `<sub>.workers.dev`, and all Workers in **one account** are same-site but cross-origin. Hostnames have the form `<worker>.<account-subdomain>.workers.dev` [V: https://developers.cloudflare.com/workers/configuration/routing/workers-dev/].
- With one account (decision 1), `spectral-api.<prodsub>.workers.dev` and, before Task D, `spectral-view.<prodsub>.workers.dev` are same-site but cross-origin. Any other Workers already in "speck - prod" share that site too. G1 does not depend on site separation; it rests on there being no ambient credentials. `speck.page` is not on the PSL.

**Viewer security header set.** These headers go on every response except a successfully served `/_sdk/` file (§4; `/_sdk/` errors carry them), and are set in Worker code. `_headers` applies to static-asset responses only [V: https://developers.cloudflare.com/workers/static-assets/headers/], so it cannot cover `/a/*`.

```http
Content-Security-Policy: sandbox allow-scripts; default-src 'none';
  script-src 'unsafe-inline' https://<artifact-origin>/_sdk/; style-src 'unsafe-inline' https://<artifact-origin>/_sdk/;
  img-src data: blob: https://<artifact-origin>/_sdk/; font-src data: https://<artifact-origin>/_sdk/;
  media-src data: blob:; connect-src 'none'; form-action 'none'; frame-src 'none'; worker-src 'none';
  object-src 'none'; base-uri 'none'; frame-ancestors 'none'; webrtc 'block'
Referrer-Policy: no-referrer
X-Content-Type-Options: nosniff
X-Robots-Tag: noindex, nofollow
Cache-Control: no-store, no-transform
Cross-Origin-Opener-Policy: same-origin
Permissions-Policy: camera=(), microphone=(), geolocation=(), usb=(), payment=(), clipboard-read=()
```

The CSP is one header line, wrapped here for reading.

**`no-transform`: artifacts are served as published (T-0026).**

- [V] On 2026-12-07, `GET` of an artifact on `speck.page` with an `Accept` naming `text/html` returned the published HTML plus a Cloudflare Web Analytics `<script>` (`static.cloudflareinsights.com/beacon.min.js`). `User-Agent` and `Sec-Fetch-*` made no difference, and a request without that `Accept` (curl's default) got the published bytes. The CSP blocked the script from running. Per the executive, the zone's `rum` setting read `off` and no Web Analytics site was listed, so a dashboard setting is not relied on.
- [V] Cloudflare documents that the script needs "valid HTML" to be added [https://developers.cloudflare.com/web-analytics/faq/], and that with `Cache-Control: public, no-transform` its proxy does not modify the payload [https://developers.cloudflare.com/web-analytics/get-started/].
- [A] `no-store, no-transform` has the same effect. The first deploy's smoke checks it: it views a published artifact with a browser's navigation headers and requires the exact bytes (§3.4).
- [V] The directive also turns off Cloudflare's edge compression [https://developers.cloudflare.com/cache/concepts/cache-control/], so viewer-generated responses are expected to travel uncompressed [I].

**The sandbox is reduced to `allow-scripts` only.** Revision 1 also granted `allow-forms`, `allow-popups`, `allow-modals` and `allow-downloads`; all are removed. Without `allow-popups`, `window.open` and `target=_blank` cannot create new browsing contexts [I, from the HTML sandboxing flags: https://html.spec.whatwg.org/multipage/browsers.html#sandboxing]. Without `allow-same-origin`, the document "is treated as being from a special origin that always fails the same-origin policy" [V: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/iframe]. The CSP `sandbox` directive applies this to the response itself, and it works only as an HTTP header, not in `<meta>` [V: https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/sandbox]. Our Worker sets the header, so artifact HTML cannot remove it.

**What the design guarantees.** Each guarantee is tested in Task B (§7).

| # | Guarantee | Enforced by |
| --- | --- | --- |
| G1 | **No API authority.** An artifact cannot make a request that the API treats as authenticated. | The API authenticates only with a bearer header held by agent clients. Browsers never attach it automatically. No cookies exist for any Spectral host, and the API never sets them. A navigation or request to the API from an artifact is therefore anonymous. |
| G2 | **No reading of other data.** The artifact cannot read cookies or storage of the artifact origin, other artifacts, or API responses. | Opaque origin. No ACAO on `/a/*` or the API. Unguessable link ids. |
| G3 | **These enumerated mechanisms are blocked, and Task B tests each one. This is not a claim that no other channel exists (see N4).** fetch, XHR, WebSocket, EventSource, `sendBeacon` and `<a ping>` are blocked by `connect-src 'none'`. Form submission is blocked by `form-action 'none'`. Frames are blocked by `frame-src 'none'` and `frame-ancestors 'none'`. Workers are blocked by `worker-src 'none'`. Popups are blocked because `allow-popups` is absent. Subresources are limited to `/_sdk/`, `data:` and `blob:`. | CSP and sandbox |
| G4 | **Fail-closed headers on Worker-controlled responses.** No response *generated by the `spectral-view` Worker* lacks the header set above. This covers 200, 404, 405, 500 and HEAD; `/_sdk/*` static assets are excluded. Non-200 bodies are fixed text, never artifact bytes. Platform or edge failures (Cloudflare error pages when the Worker does not run) are outside G4. They cannot carry artifact bytes, because artifact bytes exist only in R2 and reach a response only through Worker code [I, from the architecture]. | One `withSecurityHeaders()` wrapper around the whole handler, including the top-level `catch` (§7 Task B tests) |

**What it does not guarantee.** Residual channels include the following; the list is not exhaustive:

- **N1: top-level self-navigation.** Script can set `location`, `<meta http-equiv=refresh>` is not blocked when scripts are allowed, and a guest can click a link. Any of these can carry data in a URL to any server. CSP has no navigation directive the design can rely on [I]. Exfiltratable data is **whatever the page holds**: its own source and link, browser fingerprint data, and **anything a guest types or pastes into it**.
- **N2: resource hints and DNS prefetch.** CSP source lists govern prefetch and preconnect, but browser DNS-prefetch behaviour varies. The design does not rely on them as a boundary.
- **N3: requests into `/_sdk/`.** These can carry data in the path or query string, but only to our own static assets. The application does not log `/_sdk/` request data, though Cloudflare's provider-layer telemetry may still record requests [I]. The path space never redirects (§4).
- **N4: WebRTC and other connectivity outside `connect-src`.** CSP3 treats WebRTC separately: "The webrtc directive restricts whether connections may be established via WebRTC", with `'allow'` or `'block'` [V: https://w3c.github.io/webappsec-csp/#directive-webrtc]. `connect-src 'none'` does not cover it, and neither does blocking camera or microphone. MDN's browser-compat data for CSP lists no `webrtc` entry [V: https://github.com/mdn/browser-compat-data/blob/main/http/headers/Content-Security-Policy.json, retrieved 2026-12-02], so browser support is not established. The policy sends `webrtc 'block'` as hardening, but **nothing relies on it**. An artifact script may still be able to open ICE/STUN/TURN connections, or a data channel, and send out anything the page holds. G1 does not depend on this: a WebRTC peer receives no Spectral credentials. Any other browser connectivity not governed by the directives in G3 falls under N4 too.

**Increment 1 decision (decision 7) [R]: accept N1–N4.**

- Increment 1 artifacts are public-by-link pages that contain only what their publisher put in them.
- The platform puts nothing else into an artifact document: no cookies, tokens, guest identity or platform data.
- A guest typing into an artifact is in the same position as typing into any web page whose author they do not know.

**Revisit before** living artifacts with shared state, private artifacts or human sign-in (increment 3). Options then:

- An interstitial or platform frame that states the author.
- Per-artifact subdomains under a PSL-listed `speck.page`.
- Restricting navigations via a wrapping frame.

**Increment 3 constraint, not foreclosed:**

- The control plane with cookies must live on a custom domain that is neither under `speck.page` nor on `workers.dev`.
- Session cookies use `__Host-`, which are "only sent to the host that set them" [V: https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie], plus `SameSite`.
- G1 depends on there being no ambient credentials, not on `SameSite` or on site separation. Increment 3 must re-establish it explicitly, for example with CSRF tokens and an `Origin` check.
- **Rule for increment 1:** never set a cookie on any `workers.dev` or `speck.page` host.

**Known side effect [I]:** in an opaque origin, `localStorage` and cookies inside artifacts fail. That is acceptable for increment 1, which has no living state.

## 2. Environments

| Env | Account | API origin | Artifact origin | D1 / R2 | DNS |
| --- | --- | --- | --- | --- | --- |
| prod (the only environment; §8) | "speck - prod" (holds `speck.page`) | `spectral-api.<prodsub>.workers.dev` (decision 5) | `speck.page` (Custom Domain); before Task D, `spectral-view.<prodsub>.workers.dev` | `spectral-prod` / `spectral-artifacts-prod` | created by Cloudflare when the Custom Domain is attached |

- **No dev environment.** Agents iterate locally with `wrangler dev`/Miniflare and the Vitest Workers integration, which need no credential (AP-011). New behaviour ships to prod behind a feature flag that is off by default (§3.5).
- **Subdomain:** the account's `<prodsub>` is set once in the dashboard [V: workers-dev page].
- **Resource identification (founder input).** "speck - prod" may hold other resources, so every resource this project creates must be identifiable:
  - **Name prefix (enforced):** every Cloudflare resource is named with the reserved prefix `spectral-`. That covers Workers, D1 databases, R2 buckets and API tokens. The GitHub environment is named `production`. In the reused PostHog project (FDN-016), PostHog flag keys are prefixed `spectral-`.
  - **Tags (where supported):** the founder tags each resource `project=spectral-plane`. Cloudflare Resource Tagging attaches key-value pairs to "zones, custom hostnames, Cloudflare Tunnels, Workers, D1 databases, R2 buckets, KV namespaces, and more", is "Available on all plans", and is in **public beta** [V: https://developers.cloudflare.com/resource-tagging/].
    - Tags are managed through the Tagging API or the beta dashboard page (**Manage Account** > **Resource Tagging**) [V: same page].
    - Creating and updating tags needs "the Super Administrator, Workers Admin, or Tag Admin role" [V: https://developers.cloudflare.com/resource-tagging/get-started/].
    - I found no tag field in the Wrangler configuration reference [I: https://developers.cloudflare.com/workers/wrangler/configuration/ has no `tags` key], so tags cannot be set from `wrangler.jsonc`.
    - The deploy token gets no tag permission. Tagging is a founder bootstrap step (§8.8), and the prefix is the convention CI can enforce.
  - **Finding the project's resources later:** filter `GET /accounts/<id>/tags/resources?tag=project=spectral-plane` [V: https://developers.cloudflare.com/resource-tagging/get-started/], and cross-check with the `spectral-` prefix. Anything in the account without either is not ours.
  - **CI check (cheap):** a `ci-local` step checks every `wrangler.jsonc`. Its `name`, every `d1_databases[].database_name` and every `r2_buckets[].bucket_name` must start with `spectral-`.
- **Browser Integrity Check:** it applies to every `workers.dev` request and cannot be turned off. Some default library User-Agents get **error 1010 before the Worker runs** [V: same page]. Agent clients must send a descriptive User-Agent, and Task A tests this.
- **Prod DNS.** Do not create any of this now.
  - The Custom Domain `speck.page` on `spectral-view`: "Cloudflare will create DNS records and issue necessary certificates on your behalf". Custom Domains do not support wildcards [V: https://developers.cloudflare.com/workers/configuration/routing/custom-domains/].
  - Optional `www`: a proxied `AAAA 100::` record plus a redirect rule [V: same page].
  - [R] Anti-spoofing records, because the domain sends no mail: TXT `v=spf1 -all`, `_dmarc` with `v=DMARC1; p=reject`, and a null MX `0 .`. This is general email practice.
- **Custom Domain attachment.** Adding, updating or removing Routes or Custom Domains needs "`Editor` access to the Worker and `Workers Routes Write` permission for every affected zone". After that, "you can deploy new Worker versions with only `Editor` access, as long as the deployment does not add, update, or remove that connection" [V: https://developers.cloudflare.com/workers/authorization/workers/]. The founder attaches the domain once (Task D). The prod config carries no `routes`.

## 3. Credential design

### 3.1 Per-Worker Editor tokens (B1)

[V] Cloudflare documents Workers roles that can be granted "across all Workers in the account or only to selected Workers", to members and to API tokens [https://developers.cloudflare.com/workers/authorization/workers/; announced https://developers.cloudflare.com/changelog/post/2026-09-15-granular-worker-permissions/]. On the same authorization page:

- **Editor:** "Can read, update, deploy, and rename existing Workers, including script content, settings, schedules, versions, deployments, and observability. Cannot create or delete Workers."
- "You cannot grant per-Worker access to a Worker that does not exist yet. Creating new Workers requires product-level `Admin` access."
- Minimum roles for Wrangler: `wrangler deploy` of an existing Worker, `versions upload`/`deploy`, `rollback` and `secret put`/`delete` each need "`Editor` for that Worker".
- Bindings: "You do not need separate permissions on the bound resources to deploy the Worker."
- The legacy **Workers Scripts Edit** is replaced by "`Editor` at the Workers product scope", which is account-wide.
- "Product-level Workers roles do not grant access to other Developer Platform products such as R2, D1, KV …"
- "Custom Domains do not currently support per-Worker roles."
- Wrangler must authenticate with an **account-owned** API token to use granular permissions; "`wrangler login` … does not currently support granular authorization" [V: https://developers.cloudflare.com/workers/authorization/].

**Per-Worker Editor is preferred over legacy Workers Scripts Edit.** The option holds.

**D1 has no per-database role for tokens in the public docs.** API tokens support "where available, resource-level permissions" [V: https://developers.cloudflare.com/workers/authorization/]. I found no D1 resource-level role. D1 access is therefore **product-level, meaning every D1 database in the account**:

- The D1 query API accepts `D1 Metadata Read`, `D1 Read` or `D1 Write` [V: https://developers.cloudflare.com/api/resources/d1/subresources/database/methods/query/].
- The legacy name **D1 Edit** shows as **D1 Write** in the second table of the permissions reference [V: https://developers.cloudflare.com/fundamentals/api/reference/permissions/], and "`Edit` is full CRUDL" [V: https://developers.cloudflare.com/fundamentals/api/get-started/create-token/].
- If the token dialog offers D1 at product scope with the **Editor** role ("Cannot create or delete resources" [V: authorization overview]), prefer it to Write.

**Bootstrap (founder, once per account):**

1. Create the two Workers by name. Per-Worker scope needs them to exist, so a dashboard "Hello World" with the exact name is enough.
2. Create the D1 database and, after decision 4, the R2 bucket.
3. Create the token.

Agents never need Workers Admin.

### 3.2 One credential, production only (B2)

[V] Bindings need no permission on the bound resource. An Editor on *any* Worker can therefore deploy code bound to *any* D1 database, R2 bucket or KV namespace in the **same account**, and read or write it at runtime. In "speck - prod", the deploy token's runtime and D1 reach therefore includes any other resources the account holds. The founder accepts this; none is serious (decision 1).

**Only CI deploys, and only to production** (founder direction, §8). Agents never deploy, and they never hold the token.

- They iterate locally with `wrangler dev`/Miniflare and the Vitest Workers integration (`@cloudflare/vitest-plugin`, §5), which need no Cloudflare credential (AP-011: fast local feedback).
- No Cloudflare token exists on the agents' machine. Unreviewed worktree code therefore runs with **no** Cloudflare credential at all.

| | **Prod credential** (the only deploy credential) |
| --- | --- |
| Token | Account API token (`cfat_`) in "speck - prod", `spectral-prod-deploy` |
| Permissions | Workers **Editor** on `spectral-api` and `spectral-view`. D1 Editor if offered, else **D1 Write** (product scope). |
| Zone, user, billing, members, tokens, tags | none |
| Expiry | 90 days. The founder rotates it by creating a new token, replacing the environment secret, and revoking the old one. |
| IP filter | none (GitHub-hosted runners have no fixed IP [A]) |
| Where it lives | **Only** in the GitHub environment `production`, restricted to exactly `main` (§3.4) |
| Who runs code with it | Job `deploy-prod` of `.github/workflows/deploy.yml`, on every push to `main`: deploy, smoke test, and rollback on failure |
| Manages (API) | the two `spectral-` Workers; every D1 database in "speck - prod" |
| Reaches at runtime through bindings [V: bindings need no permission] | all storage in "speck - prod", including any pre-existing resources (decision 1) |

**Why deploys run only in CI:**

- Any worktree process running as the same OS user can read any file that user can read.
- Any local token file would therefore be reachable by unreviewed npm packages, which is the B2 exposure. Holding the token only in a `main`-restricted environment removes that path.
- A branch rule alone is not enough:
  - It filters refs, not triggers. GitHub warns that privileged `pull_request_target` and `workflow_run` jobs "when used with the checkout of an untrusted pull request, expose the repository to security compromises" [V: https://docs.github.com/en/actions/reference/security/secure-use].
  - Code merged to `main` includes much more than workflow YAML: the lockfile, `package.json`, wrangler configs, migrations and source all run with the token.

  The trigger restriction and the `ci-local` guard (§3.4) close the trigger gap. Nothing closes the input gap without a human gate, and the founder has directed that there be none (decision 3).

**What protects the prod secret:**

- **Branch restriction.** The environment allows exactly `main`. "Secrets stored in an environment are only available to workflow jobs that reference the environment" [V: https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments]. A job from any other ref cannot reach the secret.
- **Trigger restriction.** The deploy workflow runs on push to `main` only. The `ci-local` guard forbids privileged triggers anywhere in the repository.
- **Admin-only settings.** Environment settings are repository administration, which the bot lacks (FDN-005/007). Agents cannot change the restriction, and agents never use `--admin`.

**Founder-accepted residual risk (decision 3).** **Anything merged to `main` is deployed to production with the prod credential on the next push.** That includes source, dependencies, `package.json`, the lockfile, wrangler configs, build config, migrations and workflow files. A malicious or compromised dependency, or a flawed change that passes review, can use the prod token's full power (§3.3) and affect real users before any check runs. The controls are:

- branch protection (PR required, no direct pushes to `main`);
- required CI (`work-check`, including the `ci-local` workflow guard);
- independent verification for each task (AP-024);
- feature flags for new behaviour (§3.5);
- the post-deploy smoke test with automatic rollback (§3.4).

**What the smoke test proves, and what it doesn't.** The deployed commit serves the publish and view happy path on real Cloudflare, behind `workers.dev` and Browser Integrity Check, with the exact §1.5 security headers. A regression in those is rolled back automatically within the same run. Real users can still see a broken deploy during the window between `wrangler deploy` and the rollback, typically the length of the smoke run [I].

The smoke test does **not** stop a deliberately malicious change: code that behaves on the happy path, or that uses the token during install or deploy, stays deployed. There is no human gate between merge and deploy.

**Rollback limits [V]:** "Resources connected to your Worker will not be changed during a rollback", and "Errors could occur if using code for a prior version if the structure of data has changed" [https://developers.cloudflare.com/workers/configuration/versions-and-deployments/rollbacks/]. D1 migrations must therefore be backward-compatible (expand/contract, §3.5). Rollback needs only `Editor` on the Worker [V: https://developers.cloudflare.com/workers/authorization/workers/].

**Cheap compensating controls (proposals only, none adds a human gate):**

- **Pinned toolchain:** `wrangler` at an exact version, and `npm ci --ignore-scripts`, which installs only what the committed lockfile names. Lockfile changes then show up in PR diffs and verification.
- **Lockfile check in `ci-local`:** fail if the lockfile was changed without a matching `package.json` change, or if it contains a non-registry `resolved` URL.

**Cost of production-only [I].** Behaviour that only real Cloudflare shows first appears in production after merge: Browser Integrity Check on `workers.dev`, the edge's header delivery, and the token-permission questions Q2 and Q3. The smoke test catches the happy path and rolls back. Anything else is fixed forward behind a flag.

**Future question for the founder, not a proposal:** whether agents should ever try unmerged code on real Cloudflare (preview deploys), and if so how, given the production-only rule.

### 3.3 What a leaked token can and cannot do (corrected)

This table covers the one deploy token (`spectral-prod-deploy`, "speck - prod"). "Attached domain" means `speck.page`. PostHog keys have their own table (§3.5).

| A leaked token **can** | A leaked token **cannot** |
| --- | --- |
| Update, deploy, roll back, **rename** and change settings of **its two named Workers** [V: Editor]. Prod: serve attacker HTML on `speck.page` through `spectral-view`, the most serious impact. Renaming would break the `workers.dev` hostnames. | Create or delete Workers, or **manage** any other Worker in the account directly: no API access to its code, settings or deployments [V: Editor, per-Worker scope]. Code it deploys may still interact with other Workers at runtime, through service bindings or plain HTTP. |
| Through code it deploys, reach **at runtime** any D1 database, R2 bucket's objects, KV namespace or other bindable resource **in that account** [V: bindings need no permission]. That includes any pre-existing, non-project resources in "speck - prod"; the founder accepts this (decision 1). It cannot administer buckets or namespaces that way [I]. | Reach **another account** (the account boundary) |
| Read the **plaintext of existing secrets** (`PUBLISH_KEY_HASHES`) by deploying code that keeps the binding and prints it. The secrets API returns only name and type, but secrets are runtime bindings [I, per reviewer citation of https://developers.cloudflare.com/workers/configuration/secrets/]. It can also overwrite secrets. | Change the account's `workers.dev` **subdomain**. Subdomain Update accepts only "Workers Admin" or "Workers Scripts Write" [V: https://developers.cloudflare.com/api/resources/workers/subresources/subdomains/methods/update/]. This is a change from revision 1, where the legacy token *could*. |
| Run any SQL on, and (with legacy D1 Write) create or delete, **any D1 database in that account**, including non-project ones (decision 1) [V: query API accepts D1 Write; Edit is CRUDL]. That exposes artifact metadata and link *hashes*, not working links (§1.4). | Change **DNS** or zone settings, create ordinary zone **routes**, or touch the Registrar or SSL/WAF. These need separate zone permissions such as DNS Write and Workers Routes Write, which neither token has [V: permissions reference]. |
| Cause **usage charges** in its account, if R2 has been subscribed (decision 4) or Workers Paid is enabled: a hostile Worker can generate billable R2 operations or requests [I]. On Workers Free, requests above 100,000/day fail rather than bill [V: https://developers.cloudflare.com/workers/platform/limits/]. | Read or change **billing**, the payment profile or subscriptions, which need Billing permissions [V: permissions reference] |
| **Possibly** change or remove the Custom Domain on `speck.page`. **Discrepancy in the docs:** the authorization guide requires Editor *plus* zone Workers Routes Write and says Custom Domains do not support per-Worker roles [V], but the Domains Update API reference lists "Workers Editor / Workers Admin / Workers Scripts Write" as accepted, with no zone permission [V: https://developers.cloudflare.com/api/resources/workers/subresources/domains/methods/update/]. The public docs do not settle this, so the table does not promise "no Custom Domain impact". The prod token is reachable only by code merged to `main` (§3.2, §3.4). | List, add or remove **account members**, or create or list **API tokens** (separate Account Settings, Memberships and API Tokens permissions) [V: permissions reference] |

**Detection:** account tokens use the scannable `cfat_` prefix [V: https://developers.cloudflare.com/fundamentals/api/get-started/account-owned-tokens/].

### 3.4 Local tooling and the deploy workflow

**Local tooling (no credential).** `scripts/agent-deploy` is **dropped**: agents do not deploy, and there is no dev environment. The local loop is `npm run dev` (`wrangler dev`, local bindings via Miniflare) and `npm test` (Vitest with `@cloudflare/vitest-plugin`). Neither needs a Cloudflare credential [V: the plugin "runs tests inside a local `workerd` runtime" with local bindings, §5]. `package.json` has **no** `deploy`, `migrate` or `secret` scripts; those commands exist only in `deploy.yml`.

**Config refusals**, run as a Bash step (FDN-008) in `ci-local` and in each deploy job of `deploy.yml`. The step fails on:

- a wrangler config with a `build` section, because the command "is executed in the `sh` shell" [V: https://developers.cloudflare.com/workers/wrangler/custom-builds/];
- `routes` or `custom_domain`;
- any `.env` or `.dev.vars` file committed to the repository, because Wrangler reads system variables from `.env` [V: https://developers.cloudflare.com/workers/wrangler/system-environment-variables/].

**The deploy workflow `deploy.yml` (decision 3): deploy to prod, smoke test, roll back on failure.**

- **Trigger:** `on: push: branches: [main]` only. There is no `workflow_dispatch`, `pull_request_target`, `workflow_run` or tag trigger.
- **Concurrency:** `concurrency: { group: deploy, cancel-in-progress: false }`. Two deploys and their smoke tests never run at the same time.
- **Pending pushes and reruns:**
  - Concurrency **replaces pending runs; it does not guarantee push order**: "any existing pending job or workflow in the same concurrency group will be canceled and the new queued job or workflow will take its place" [V: https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax]. A pending run may therefore be for an older commit than one queued later, and intermediate commits may never get a run.
  - The freshness gate (below) makes deployment depend on the **current** head of `main`, not on run order. Only a run whose commit is still `main`'s head deploys.
  - A rerun of an old run, or a stale queued run, therefore deploys nothing, so it can never roll prod back to an older commit. Deliberate rollback is the rollback step or a revert PR.
- **GitHub environment `production` (founder):**
  - **Deployment branches and tags:** "Selected branches and tags", with one rule matching exactly `main` and no tag rules. "The deployment branch or tag rule is matched against the GITHUB_REF of the workflow run" [V: https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments].
  - **No required reviewers** (decision 3).
  - **Secrets:** the prod token, `CLOUDFLARE_ACCOUNT_ID` and `E2E_PUBLISH_KEY`. The e2e publish key's hash is in `PUBLISH_KEY_HASHES` under the label `e2e` (§3.5 test data).
  - None of these is a repository or organization secret, and no copy exists anywhere else. It is the only GitHub environment.
- **Step gating (explicit; nothing relies on an early `exit 0`).** GitHub semantics [V]:
  - Every step's `if` gets "a default status check of `success()`" unless it names a status function. A later step is therefore skipped once an earlier step **fails**, but **not** when an earlier step merely exits 0 [V: https://docs.github.com/en/actions/reference/workflows-and-actions/expressions].
  - `failure()` "Returns true when any previous step of a job fails" [V: same page].
  - `steps.<step_id>.outputs` is "The set of outputs defined for the step" [V: https://docs.github.com/en/actions/reference/workflows-and-actions/contexts]. Steps set outputs by writing `name=value` to `$GITHUB_OUTPUT` [V: workflow-syntax page, job outputs example].

  Every gate is therefore a step output tested in an `if`.
- **One job, `deploy-prod`** (`environment: production`). Its steps, in order, each with an `id`:
  1. **`checkout`:** `actions/checkout` with `ref: ${{ github.sha }}` and `persist-credentials: false`, so the job uses exactly the pushed commit.
  2. **`fresh`:** runs `git ls-remote origin refs/heads/main` (read-only, no token needed for a public repository). It writes `fresh=true` to `$GITHUB_OUTPUT` if the result equals `${{ github.sha }}`, and `fresh=false` otherwise. It always exits 0 on a successful comparison, and exits non-zero only if the lookup itself fails.
  3. **`skipped-note`:** `if: steps.fresh.outputs.fresh != 'true'`. Writes "skipped: `main` has moved to another commit" to the job summary. Nothing else runs.
  4. **`install`:** `npm ci --ignore-scripts`. `if: steps.fresh.outputs.fresh == 'true'`.
  5. **`checks`:** the config refusals and the `spectral-` name-prefix check (§2). Same `if`.
  6. **`record`:** records the currently deployed version id of each Worker as outputs `api_version` and `view_version`. These are the rollback targets. Same `if`.
  7. **`migrate`:** `wrangler d1 migrations apply spectral-prod --remote`. Migrations must be expand-only (§3.5). Same `if`.
  8. **`deploy_start`:** writes `started=true` to `$GITHUB_OUTPUT` and makes no wrangler call. Same `if`. It is a separate step so that the marker exists before the first deploy call, without relying on outputs from a step that later fails [I: avoids depending on output handling for failed steps].
  9. **`deploy`:** `wrangler deploy` for `api`, then `view`. Same `if`.
  10. **`smoke`: smoke/e2e against prod**, with a descriptive User-Agent (Browser Integrity Check, §2). Same `if`:
     - `GET /healthz`: wait, for at most 60 seconds, for 3 answers in a row to the `e2e` key and then one to a guest, all naming the API version this run deployed (T-0032);
     - publish over **HTTP** and over **MCP** (`publish_artifact`) with `E2E_PUBLISH_KEY`, getting a `viewUrl` each time;
     - find one page by its link and read its bytes back, over HTTP and over MCP (T-0032);
     - fetch both view URLs: 200, the published bytes, and exactly the §1.5 security header set;
     - fetch one view URL again with a browser's navigation headers (T-0026): exactly the published bytes, so that a rewrite on the way fails the deploy;
     - `HEAD` on one view URL and `GET` on an unknown `/a/…`: both carry the header set (G4);
     - publishing without a key returns 401;
     - update the page this run published, view the same link, get a conflict, send the update again and restore version 1; a step answered "switched off" is sent up to 5 times (T-0034), and a first update still off is reported as not checked and passes (T-0033, R-0005 §10);
     - **forbidden headers are absent.** No API response and no `/a/*` response carries `Access-Control-Allow-Origin` or any other `Access-Control-Allow-*` header, and none carries `Set-Cookie`. CORS headers are allowed only on `/_sdk/*`, from Task C.

     Flags stay at their production values. The smoke covers the default (flags-off) path; flag-gated behaviour is tested separately by targeting the e2e principal (§3.5).
  11. **`rollback`:** `if: failure() && steps.deploy_start.outputs.started == 'true'`. A failure in `fresh`, `install`, `checks`, `record` or `migrate` therefore never triggers a rollback, because nothing was deployed. `scripts/deploy-rollback` (Bash, FDN-008) compares each Worker's current version id with the one in `steps.record.outputs`. It runs `wrangler rollback` for **every Worker whose version changed in this run**. That covers a partial deploy where `api` deployed and `view` failed, as well as both Workers deployed and the smoke failing. It then verifies each Worker is back on its recorded version and fails the run.
- **Failure behaviour:**
  - If `fresh` reports `false`, every gated step is skipped by its `if`, and the run succeeds having deployed nothing.
  - If a step before `deploy_start` fails, later steps are skipped by the default `success()` check, nothing is deployed, and `rollback` does not run, because `started` is unset.
  - If the deploy (including a partial deploy) or the smoke fails, every Worker changed in the run is rolled back to its recorded version, and the run and commit status turn red.
  - **A Worker rollback restores Worker code and config only.** It does **not** undo D1 migrations, or any change to bound resources (D1 rows, R2 objects, secrets). "Resources connected to your Worker will not be changed during a rollback" [V: rollbacks page, §3.2]. That is why migrations must be expand-only.
  - If the rollback itself fails, for example because Cloudflare refuses it [I], the run stays red and the executive escalates to the founder.
  - There is no retry or bypass path.
- **Static guard in `ci-local`** (an offline Bash check, added in Task A). It fails if:
  - any `package.json` script invokes `wrangler deploy`, `versions`, `rollback`, `secret`, `login` or `d1 … --remote`;
  - any workflow other than `deploy.yml` references an `environment:`, or any workflow references an environment other than `production`;
  - any workflow uses `pull_request_target` or `workflow_run`;
  - `deploy.yml` has any trigger other than push to `main` (no `workflow_dispatch`, no tags);
  - `deploy.yml` lacks the `concurrency` group above;
  - the checkout is not pinned to `github.sha`;
  - the step ids `fresh`, `install`, `checks`, `record`, `migrate`, `deploy_start`, `deploy`, `smoke` and `rollback` are not all present and in that order;
  - any of `install` … `smoke` lacks exactly `if: steps.fresh.outputs.fresh == 'true'`;
  - `deploy_start` does not write `started=true` to `$GITHUB_OUTPUT`, or contains a `wrangler` call;
  - **the `rollback` step** lacks exactly `if: failure() && steps.deploy_start.outputs.started == 'true'`, does not run `scripts/deploy-rollback`, or has `continue-on-error`;
  - the `smoke` step has `continue-on-error`;
  - any step other than `rollback` uses `always()` or `failure()`;
  - any wrangler config name, D1 `database_name` or R2 `bucket_name` lacks the `spectral-` prefix (§2);
  - the security-header module (`withSecurityHeaders`) imports the flag client (§3.5).

  A failing check blocks the merge (FDN-005).

Cloudflare's own CI guide uses repository secrets with `cloudflare/wrangler-action` [V: https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/]. We use a `main`-restricted **environment** secret instead.

Founder actions (decision 3):

- Create the `production` environment with the settings above.
- Store the secrets there.
- Approve the workflow file, which changes CI.

**Harness rules (proposal; `opencode.jsonc` not edited).** Agents are denied every direct deploy and login path. The existing `wrangler *` and `npx wrangler *` denies stay. The rules below close common aliases for the remote commands while leaving `npm run dev` and `npm test` usable:

```jsonc
{ "action": "shell", "resource": "*wrangler* deploy*", "effect": "deny" },
{ "action": "shell", "resource": "*wrangler* login*", "effect": "deny" },
{ "action": "shell", "resource": "*wrangler* secret*", "effect": "deny" },
{ "action": "shell", "resource": "*wrangler* versions*", "effect": "deny" },
{ "action": "shell", "resource": "*wrangler* rollback*", "effect": "deny" },
{ "action": "shell", "resource": "*wrangler* *--remote*", "effect": "deny" },
{ "action": "shell", "resource": "npm exec*wrangler*", "effect": "deny" },
{ "action": "read", "resource": "~/Library/Preferences/.wrangler/*", "effect": "deny" },  // Wrangler OAuth cache [I]
{ "action": "read", "resource": "~/.wrangler/*", "effect": "deny" },
{ "action": "shell", "resource": "*.wrangler/config*", "effect": "deny" },
{ "action": "read", "resource": "*.dev.vars*", "effect": "deny" }
```

- **What actually enforces this:** text matching is best-effort. The control is that **no Cloudflare credential exists on the machine**: no token file, and no OAuth session after `wrangler logout`. Any deploy an agent attempts therefore fails closed. `wrangler login` would need the founder to complete OAuth in a browser.
- **Founder:** run `wrangler logout` on this machine if you have ever logged in. OAuth is not granular [V, above].
- `npm run dev` (local `wrangler dev`, local bindings) and `npm test` need no credential.
- Decision 13 approved agent flag management, so allow `*scripts/agent-flags *`. The existing `posthog_*` MCP deny and `~/.config/spectral-plane/*` denies stay.

### 3.5 Feature flags: OpenFeature over PostHog (founder direction)

Releases are made safe by shipping new behaviour **off** behind a flag, then turning it on for the e2e and agent principals, then for everyone. The flag system is the founder's existing PostHog account, accessed through OpenFeature (AP-001: prefer open interfaces for auxiliary capabilities).

**Provider in the Workers runtime:**

- [V] PostHog publishes an official OpenFeature server provider, `@posthog/openfeature-node-provider` (MIT, 0.1.3). Its npm description is "Official PostHog provider for the OpenFeature server SDK (Node), backed by posthog-node". Its peer dependencies are `posthog-node >=5.21.2`, `@openfeature/server-sdk ^1.17.0` and `@openfeature/core ^1.11.0` [https://registry.npmjs.org/@posthog%2Fopenfeature-node-provider]. OpenFeature's ecosystem lists "PostHog JavaScript Node.js Provider (JavaScript, Server, vendor supported)" [https://openfeature.dev/ecosystem?keyword=posthog].
- [V] PostHog documents `posthog-node` in **Cloudflare Workers**. Its guide:
  - sets `flushAt: 1, flushInterval: 0` "to send captured data without batching";
  - shows `await posthog.isFeatureEnabled(...)`, which "blocks the response until we get the feature flag data";
  - recommends "creating a new PostHog client per request" [https://posthog.com/docs/libraries/cloudflare-workers].
- **Not verified:** that `@openfeature/server-sdk` plus the provider run in `workerd`. OpenFeature's global provider registration also sits awkwardly with PostHog's per-request client advice [I].
- **Recommendation [R]:** Task E first tries the official provider under `@cloudflare/vitest-plugin`, which runs in `workerd`. If it fails, or conflicts with the per-request lifecycle, use the **minimum viable option**: a thin OpenFeature provider [I]. It implements `resolveBooleanEvaluation` by calling PostHog's public `/flags` endpoint with `fetch`, using the project token, and is about 50 lines. Application code depends only on the OpenFeature client either way, so swapping providers does not touch call sites.

**Evaluation mode, latency and caching:**

- **Remote evaluation with the project token** [R]. PostHog's local evaluation needs a secret API key. Its docs warn: "Creating a client for each invocation in edge/Lambda environments … loses the default in-memory flag cache between requests. This adds fetches and cold-start latency." On cost, they say "with remote evaluation, every flag check is a billable request, whereas local evaluation only bills for the periodic poll" [V: https://posthog.com/docs/feature-flags/local-evaluation]. At dogfood volume, remote evaluation is cheap (§6) and needs no secret, so it is preferred.
- **Latency:** one HTTPS request to PostHog per uncached evaluation, adding a network round trip to that request [I]. Mitigations [R]:
  - evaluate only where a flag gates behaviour;
  - memoize per isolate, keyed by flag and distinct id, with a 30-second TTL;
  - set a hard timeout of 1,000 ms (`AbortSignal.timeout`). It was 300 ms until T-0034: healthy lookups took up to about 240 ms from a developer machine, and a deploy's update check was refused, most likely by that limit.
- **Cache semantics [R]:**
  - Only a successful, complete evaluation is cached: 2xx, no `quotaLimited`, `errorsWhileComputingFlags: false`, and the flag present.
  - **What the TTL does and doesn't bound.** It bounds **reuse of a locally cached value**: a cached result is never served more than 30 seconds after it was fetched, per isolate. It does **not** bound how quickly PostHog propagates a remote change to `/flags` answers. That propagation delay is PostHog's and is not documented in what I read [I]. After a flag is turned off, a Worker may therefore keep serving `true` for up to 30 seconds of cache **plus** PostHog's own propagation time.
  - The TTL is a constant, and Task E tests that an entry older than 30 seconds is re-evaluated.
  - Failed evaluations are not cached. Each subsequent request re-evaluates under the 1,000 ms timeout and gets `false` until PostHog answers. Each such lookup logs the flag key and a reason from a fixed list, and nothing else (T-0034).
- **Fail-closed default [R]:**
  - Every call site passes `false`, meaning new behaviour off, as the OpenFeature default.
  - The provider returns the default and an error reason, and never throws into request handling, on any of:
    - a timeout or network error;
    - a non-2xx response;
    - a malformed response;
    - a missing flag;
    - **quota limiting** — "If your organization exceeds its feature flag quota, the /flags endpoint will return a modified response with quotaLimited", with empty `flags` [V: https://posthog.com/docs/api/flags];
    - `errorsWhileComputingFlags: true`. PostHog sets this "if we didn't manage to compute some flags" [V: same page]. **The whole response is treated as untrusted:** every flag in it evaluates to off, and nothing from it is cached, including flags that appear computed.
  - PostHog being unreachable, slow or quota-limited, or a billing limit being hit, therefore means **new behaviour off**, never an error page.
  - Tested in Task E with a stubbed `fetch`.
- **A valid but mistaken toggle is not caught by any of the above.** If an agent (decision 13) or the founder sets a flag to `true` by mistake, PostHog answers `true` correctly and the feature is enabled. Fail-closed handling and the cache do not help. The mitigation is the design rule below: **security controls are never behind flags**, and the Task E matrix proves it. A mistaken toggle can therefore expose merged, reviewed, smoke-tested behaviour early, but cannot weaken headers, isolation or authorization.
- **Never flagged:** `withSecurityHeaders()`, the CSP, link authorization and publish-key checks are never behind a flag.
  - The `ci-local` guard enforces this structurally for the header module (§3.4).
  - Task E enforces it **behaviourally** with a test matrix over four states: flag on, flag off, PostHog unavailable, and quota-limited. In every state, the security header set (§1.5) and every authorization outcome (401 without a valid publish key; unknown or revoked link → identical 404) are byte-for-byte identical.

**Identifiers sent to PostHog (minimised) [R]:**

- **API requests:** the distinct id is the publish-key **label** (`agent:<name>`, `e2e`), never the key itself.
- **Guest views:** one constant distinct id (`guest`). No link id, IP, User-Agent, cookie or any guest-derived value is sent.
- PostHog sees the Worker's egress IP, not the guest's, because the Worker makes the call [I]. Disable GeoIP in the client [I].
- **No events.** Turn off automatic `$feature_flag_called` events if the SDK emits them, so evaluation sends only the flag request [I; confirm in Task E].
- **Project (FDN-016):** Spectral Plane reuses the founder's existing, single PostHog project, which holds nothing else. No paid plan is needed. All flag keys are prefixed `spectral-`.

**Targeting and rollout [R]:**

1. Create the flag **off** for everyone.
2. Turn it on for the `e2e` and selected `agent:*` distinct ids.
3. Turn it on for 100%, so guests (one constant id) see it all at once.

There is no per-guest percentage rollout, because guests share one id. That is accepted for dogfood scale.

**Lifecycle [R]:**

- Flag keys are prefixed `spectral-`.
- Every flag has an issue or task that removes it.
- After full rollout, the next task deletes the flag check and the flag. Flags older than 30 days at 100% are listed by a periodic executive check.

**What flags do NOT protect.** These are stated plainly; the controls are the smoke test with rollback (§3.4) and review:

- build and deploy failures;
- dependency or supply-chain changes, including the lockfile;
- **security-header or isolation regressions**, which the smoke test checks and rolls back;
- **D1 schema migrations.** Migrations must be backward-compatible **expand/contract**:
  - add columns and tables first;
  - deploy code that works with both shapes;
  - remove the old shape only in a later deploy, after rollback to the previous version can no longer be needed.

  Rollback does not revert D1 [V: rollbacks page].
- anything not behind a flag check: new routes, changed behaviour outside a flag, config, bindings and secrets.

**Test data in production [R]:**

- The smoke test publishes real artifacts with `E2E_PUBLISH_KEY`, whose label is `e2e`. They are stored with `created_by = 'e2e'` and a title prefix `[e2e]`.
- They are reachable only through their unguessable links, which only the smoke run sees, and the smoke logs never print full links (§1.4).
- **Cleanup:** a Cron Trigger on `spectral-api` deletes `created_by = 'e2e'` artifacts older than 24 hours: R2 objects through the binding, and D1 rows in one batch. Usage is counted in §6.
- The e2e principal has no other powers.

**PostHog credentials (decision 12):**

| Key | Needed for | Scope | Stored |
| --- | --- | --- | --- |
| **Project token** (public) | Flag evaluation by the Workers (remote `/flags`) | One project; the docs call it "safe to expose to users" [V: local-evaluation page] | Wrangler `vars` (not secret) in `spectral-api` and `spectral-view`, committed |
| **Project secret API key**, `feature_flag:read` | Only if local evaluation is adopted later | Not created now | none |
| **Flag-management key** (decision 13) | Creating, targeting, rolling out and deleting flags | A **personal API key** with **only** `feature_flag:write` (which "lets it view, create, change, and delete the data" for flags [V: https://posthog.com/docs/api/scopes]). Its **access scope is restricted to the single reused project (FDN-016)**: PostHog personal keys record "Whether the key applies organization-wide, to specific projects, or to all projects (unscoped)" [V: https://posthog.com/docs/api/personal-api-keys]. **Project secret API keys cannot be used:** they are documented only for "Feature flag local evaluation and remote config (feature_flag:read scope)" and a few other read scopes, not for flag writes [V: https://posthog.com/docs/api/project-secret-api-keys]. Because it is a personal key, it acts as the founder's user within those limits; personal keys "can enable full access to your account" if over-scoped [V: personal-api-keys page]. | The founder creates it at bootstrap (FDN-014). It is never pasted in chat, and is stored outside the repository at `~/.config/spectral-plane/posthog-flags.json` (0600), which agents cannot read (existing harness denies). It is used only through the wrapper `scripts/agent-flags` (the GitHub App key pattern, FDN-007), with verbs `list`, `create` (always off), `target`, `rollout` and `delete`. **The PostHog MCP stays denied** (`posthog_*`). |

**If a PostHog key leaks:**

| Key | A leaked key **can** | A leaked key **cannot** |
| --- | --- | --- |
| Project token (effectively public: it is committed to a public repository) | Evaluate the project's flags for any distinct id, which reveals flag keys and values. **Send events into the project** (analytics, and other ingestion-billed products), polluting data and consuming free allowances. The **feature-flag billing limit does not cap this ingestion**. It is bounded only by each ingesting product's own billing limit (§6) [I, from per-product limits]. | Create or change flags, read data through the private API, or touch Cloudflare |
| Flag-management key (personal, `feature_flag:write`, the reused project only) | Create, retarget, roll out or delete flags in the reused project (FDN-016). That can turn on unfinished but **already deployed and reviewed** code for everyone, or turn finished features off. Deleting a flag yields the fail-closed default (off). | Read or change anything except feature flags, or act in any other project. "A request that needs a scope the key or app doesn't have fails" [V: scopes page], and the key's access scope is limited to one project [V: personal-api-keys page]. It also cannot deploy or change code, bypass header or authorization checks (never flagged, tested in Task E), or read Cloudflare data. |

## 4. DIS-006: UI SDK loading

The SDK is `@ui-sdk/web` (AP-013). Its artifact guide loads `<script type="module" src="https://cdn.jsdelivr.net/npm/@ui-sdk/web@<version>/browser/web.js">` pinned to an exact version [V: https://ui-sdk.dev/docs/guides/claude-artifacts]. It is Apache-2.0, with latest `0.1.0-beta.23` [V: https://registry.npmjs.org/@ui-sdk%2Fweb].

| | Pinned CDN | **Self-host on the artifact origin [R]** |
| --- | --- | --- |
| Durability | Third party | Every version we have served stays available |
| Guest privacy | jsDelivr sees guests | No third party |
| CSP | Adds a jsDelivr path. Paths are relaxed after redirects, and the host serves all of npm. | Only `https://<artifact-origin>/_sdk/` |
| Cost | $0 | $0 at this scale, but each request is a Worker request, counted against the free daily limit (§6) |

**Self-hosting rules:**

- **Paths and versions.** Assets live at `/_sdk/@ui-sdk/web@<exact version>/…`. Versions are added by PR from an allow-list, never `latest`. LICENSE and NOTICE ship alongside.
- **File types.** Only `.js`, `.mjs`, `.css`, `.woff2` and `.map` files are vendored. No `.html` or `.svg` file can ever be served there as a same-origin document.
- **No redirects.** Static asset serving alone cannot give this, so the Worker runs first (below). Also set `"html_handling": "none"`. The default `auto-trailing-slash` issues `307` redirects, and `none` disables that [V: https://developers.cloudflare.com/workers/static-assets/routing/advanced/html-handling/ and https://developers.cloudflare.com/workers/wrangler/configuration/]. No redirect may ever exist in `/_sdk/` (§1.5 N3).
- **Worker first (T-0019).** Asset serving redirects (`307`) any path that differs from its `encodeURIComponent` form, including the literal `@` in the package path, `%77`, `//` and `%2F`, whatever `html_handling` says [observed in local `wrangler dev`; production is checked by the smoke step]. So:
  - `"run_worker_first": true`, with an `ASSETS` binding;
  - for `GET` and `HEAD`, a `pathname` that exactly equals a listed vendored file is fetched from `env.ASSETS` under its canonical encoding, passing nothing else of the request on. The response carries the `_headers` set below. It is the only Worker response without the §1.5 set;
  - everything else, including every other spelling of a listed path, gets the viewer's 404 with the §1.5 set. So does any asset status other than 200;
  - the runtime's URL parser resolves dot segments and backslashes before the Worker runs, so those arrive as the listed path and are served as that file, without a redirect.
- **The asset directory holds only `_headers` and `_sdk/`.** The Worker serves no other file.
- **`_headers` for `/_sdk/*`:**

  ```text
  /_sdk/*
    Access-Control-Allow-Origin: *
    Cross-Origin-Resource-Policy: cross-origin
    Content-Security-Policy: sandbox; default-src 'none'
    Cache-Control: public, max-age=31536000, immutable
    X-Content-Type-Options: nosniff
  ```

  - The `sandbox` CSP covers direct navigation to an SDK file. It has no effect when the file is loaded as a subresource [I].
  - ACAO is needed because module scripts are fetched in CORS mode and a sandboxed document sends `Origin: null` [tested in Chromium by Task C]. ACAO appears **only** on `/_sdk/*`, never on `/a/*`.

**Resulting artifact CSP:** see §1.5. It uses the explicit origin rather than `'self'`, because how `'self'` behaves in a sandboxed document was not verified [I].

## 5. Toolchain proposal (not decisions)

| Item | Proposal |
| --- | --- |
| Runtime | Node.js 26, pinned in `.nvmrc` and `engines`. This matches the T-0004 benchmark. |
| Package manager | npm 11 with a committed lockfile. Install with `npm ci --ignore-scripts`. Still open per AGENTS.md. |
| Layout | One workspace: `packages/core`, `workers/api`, `workers/view` (AP-008) |
| Workers CLI | `wrangler` pinned exactly at 4.170.0 [V: npm latest, 2026-12-02] |
| Tests | Vitest 5 with `@cloudflare/vitest-plugin` 1.10.2, which runs tests "inside the Workers runtime" and "replaces `@cloudflare/vitest-pool-workers`" [V: https://developers.cloudflare.com/workers/testing/vitest-integration/]. Playwright (Chromium) for §7's browser tests. |
| CI | `scripts/ci-local` gains a Node step (`npm ci --ignore-scripts && npm run check && npm test`), and the workflow gains `setup-node`. The deploy, smoke and rollback run in a separate workflow (§3.4). Flags use `@openfeature/server-sdk` with the PostHog provider, or a thin provider (§3.5). Both need executive or founder approval because they touch CI. |

## 6. Cost (increment 1, dogfood scale)

**Assumptions [A]:**

- 300 publishes/month.
- 30,000 views/month (1,000/day).
- 200 KB mean HTML; all versions kept.
- 10 API reads/day.
- Production is the only environment. Each deploy's smoke run adds about 6 requests and 2 small artifacts, at roughly 5 deploys/day [A].
- **Flags:** at most one flag evaluated per request on flagged paths, with a 30-second per-isolate cache that is ignored here, so the estimate is worst case.

| Meter | Usage (arithmetic) | Free allowance [V] | Cost |
| --- | --- | --- | --- |
| Worker requests | 1,000 views + 300/30 publishes + 10 reads = **1,020/day** | 100,000/day | $0 |
| Worker requests for the SDK (Worker first, §4) | A view that uses it loads `web.js`, `web.css` and component chunks: 20 requests uncached for the test sample, a switch and tabs [measured locally, T-0019]. If every view were that sample, uncached: 1,000 × 20 = **20,000/day** (a scenario, not an upper bound); browsers cache them for a year | shares the 100,000/day above; over it, requests fail with `429` rather than bill [V: https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/, retrieved 2026-12-04] | $0 |
| R2 storage | 300 × 0.2 MB = **0.06 GB** added per month | 10 GB-month | $0 |
| R2 Class A / B | **300** / **30,000** per month | 1M / 10M per month | $0 |
| D1 rows read / written | about 3 × 1,000 = **~3,000/day** / 3 × 10 = **30/day**, before index overhead | 5M / 100k per day | $0 |
| PostHog flag requests | Worst case every request evaluates one flag: 1,020/day + 30/day smoke = **1,050/day × 30 = 31,500/month** | 1M requests/month, "Same allowance whether or not you have a card on file" [V: https://posthog.com/pricing, retrieved 2026-12-02]. **Shared across the whole organization:** "Billing is organization-wide, so usage from all projects in an organization is combined into one bill with one free allowance" [V: https://posthog.com/docs/billing/common-questions]. | $0 **if** the founder's other PostHog projects use less than about 968,500 requests/month. Our ≈3% share is small, but the remaining headroom depends on existing usage, which I can't see (bootstrap check, §8.8). |
| Cron cleanup | 1 run/day: a few D1 rows and R2 deletes | within the free tiers above | $0 |
| Domain (FDN-003) | $10.20/year ÷ 12 | n/a | **$0.85** |
| **Total** | | | **≈ $0.85/month** of $15, with PostHog usage inside the free allowance. Above it, evaluation stops rather than bills only if the lowest accepted flag billing limit is $0; a positive limit may allow charges up to that limit first (item 4 below). |

**Headroom:**

- Without the SDK, views alone could grow to (100,000 − 20) ÷ 1,000 ≈ **100×** before the Workers Free daily limit. If every view used the SDK with a cold cache (about 21 requests each), the limit is reached at 100,000 ÷ 21,020 ≈ **4.7×**. Anyone can request listed SDK files, so anyone can also spend the daily limit, as with `/a/` requests.
- Retained R2 storage passes 10 GB after about 10 ÷ 0.06 ≈ 167 months.
- On Free, exhausting the limit returns errors rather than charges (R-0001 §4.5).

**What could incur charges:**

1. Workers Paid: a $5.00/month minimum [V: pricing page]. Not needed for increment 1.
2. **R2:** the subscription checkout (decision 4) means usage above the free tier is billed at $0.015/GB-month, $4.50 per million Class A and $0.36 per million Class B [V: R2 pricing]. The free allowance is not a cap.
3. **GitHub Actions** for prod deploys: free for public repositories [A: GitHub's published policy, not verified in this task].
4. **PostHog flags above 1M requests/month.** PostHog's published paid (pay-as-you-go) tier for "Feature flags & Experiments", per request per month: first 1,000,000 free; $0.0001 from 1,000,001 to 2,000,000; $0.000045 to 10,000,000; $0.000025 to 50,000,000; $0.00001 above (USD, excluding taxes) [V: https://posthog.com/pricing, retrieved 2026-12-04].
   - PostHog lets you "set billing limits for most of our products". When a limit is reached, "we will stop ingesting and processing your data so you are not charged over the set limit". The organization owner gets alert emails "at 80% and 100% of the limit" and "at 80% and 100% of the free allotment" [V: https://posthog.com/docs/billing/limits-alerts].
   - **Recommendation:** set the feature-flag billing limit as low as PostHog allows, ideally $0, if a card is on file. **If the lowest accepted limit is $0**, exceeding the free tier stops evaluation, and the provider fails closed (§3.5), rather than charging. With a positive limit, usage above the free tier may be charged up to that limit before evaluation stops.
   - **Organization-wide effect:** the allowance and the limit are organization-level. A limit reached because of the founder's **other** projects also stops our flag evaluation, which then fails closed (feature off), and the reverse is true too.
   - **Verified vs. unverified limits:**
     - **Verified:** a per-product, dollar-denominated limit exists ("Set your dollar limit in the box"), and exceeding it stops ingestion and processing [V: https://posthog.com/docs/billing/limits-alerts].
     - **Not verified:** whether $0 is an accepted value, or whether a positive minimum applies. The billing-limit page I read states no minimum. **Bootstrap check (§8.8):** the founder confirms the lowest value the form accepts for each product and records it. If $0 is refused, use the minimum and rely on the 80% and 100% alerts.
   - Keep the automatic free-allotment alerts.
5. **PostHog event ingestion through the public project token.**
   - The flag billing limit does **not** cap this. Limits are set per product ("You'll need to do this for each of the products") [V: limits-alerts page].
   - We send **no** events (§3.5). But the project token is public, since it is committed to a public repository, so anyone can send events to the project.
   - **Recommendation:** set the lowest accepted billing limit, ideally $0 (not verified; see item 4's bootstrap check), on product analytics and on every other ingestion-billed product enabled for the organization (for example session replay and error tracking). Over-limit ingestion then stops rather than bills.
   - **Logs:** Logs **ingestion** can be limited ("Your Logs billing limit stops ingestion only"), but **Logs custom retention** cannot ("Logs custom retention can't have a billing limit") [V: limits-alerts page]. If Logs is enabled for the organization, set its ingestion limit and do not enable custom retention.
   - These limits are also organization-wide, so other projects' ingestion counts toward them.
   - A $0 limit is not unnecessary here: our own volume is zero, but the token is public. The limit costs nothing and bounds abuse.
   - If the organization has no card on file, the free allowance applies regardless ("Same allowance whether or not you have a card on file" [V: https://posthog.com/pricing]). Whether charges are then impossible was not verified, so set the limits anyway.

## 7. Implementation plan (smallest first)

**Task A: core, API Worker and the prod pipeline (workers.dev only, no `speck.page`).**

Scope:

- `packages/core`, including link minting.
- `workers/api` with the HTTP and MCP adapters, D1 migrations, R2 binding, `PUBLISH_KEY_HASHES` and the e2e cleanup cron.
- `deploy.yml`: deploy, an API-only smoke test and rollback (§3.4).
- The `ci-local` Node step and the workflow guard.

Acceptance criteria:

1. One core function serves both adapters (Vitest plugin, local).
2. The T-0004 validation edge cases pass.
3. 401 or `isError` without a valid key.
4. No ACAO and no `Set-Cookie` on any API response.
5. `viewUrl` is returned only by publish; `getArtifact` never returns it; only `link_hash` is stored.
6. A test asserts that no log line contains `/a/` followed by a link id.
7. The `ci-local` guard passes. Each of its fixture violations makes it fail (§3.4 list).
8. **Resource identification:** every wrangler config's `name`, D1 `database_name` and R2 `bucket_name` starts with `spectral-` (the guard checks this). The founder's tag listing (`tags/resources?tag=project=spectral-plane`, §8.8) shows the Worker, D1 database and R2 bucket created for this task. The listing is recorded in the result as founder-provided evidence, because agents have no Cloudflare credential.
9. The first push to `main` after merge deploys `spectral-api` to `spectral-api.<prodsub>.workers.dev`. The smoke test passes: `/healthz`, publish over HTTP and MCP, and a 401 without a key, with a descriptive User-Agent and no 1010 error. Record from the run whether D1 Write was needed (Q3).
10. A cron unit test deletes only `created_by = 'e2e'` artifacts older than 24 hours.

11. `scripts/deploy-rollback.test.sh` (in `ci-local`, with a stubbed `wrangler`) covers three cases:
    - with `spectral-api` deployed and the smoke failing, it is rolled back to its recorded version;
    - with nothing deployed, no rollback is attempted;
    - a stubbed rollback failure makes the script exit non-zero.
12. **Gating is tested at two levels.**
    - The `fresh` script, with a stubbed `git ls-remote`, writes `fresh=false` when `main` has moved and `fresh=true` when it matches.
    - The `ci-local` guard's fixtures fail on any gated step missing its `steps.fresh.outputs.fresh == 'true'` condition, a `rollback` condition other than `failure() && steps.deploy_start.outputs.started == 'true'`, or `deploy_start` out of order. Skipping is therefore guaranteed by the `if` conditions, not by an early exit.
13. **Failed freshness lookup (reviewer note).** With a stubbed `git ls-remote` that errors or returns no ref, `fresh` exits non-zero. The run fails, no deploy or migration is attempted, and `rollback` does not run, because `started` is unset. `fresh` compares only the SHA field of the `ls-remote` output, not the whole line. The check is documented as a snapshot: `main` may advance after it.
14. **Deploy failures cannot be suppressed (reviewer note).** The guard rejects `continue-on-error` on `deploy` (it already does on `smoke` and `rollback`); `continue-on-error` turns a failed step's conclusion into success [V: https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#steps-context]. It also rejects shell masking in `deploy`, such as `|| true`, `set +e` or ignoring a `wrangler` exit status. Fixtures for each make the guard fail.

Needs from the founder: decisions 1, 2, 4 and 6, and the prod bootstrap (§8.8). No domain is needed.

**Task B: viewer and isolation tests (local, then prod on `workers.dev`).**

Scope:

- `workers/view` with `/a/<linkId>` via RPC.
- The `withSecurityHeaders()` invariant.
- `robots.txt`.
- `preview_urls: false`.

Acceptance criteria, each as a test:

1. **Fail-closed headers.** Each of these returns the exact §1.5 header set, with fixed non-artifact bodies on non-200 responses:
   - GET and HEAD on `/a/<valid>`, `/a/<unknown>`, `/a/<revoked>`, `/a/<malformed>`, `/a/`, `/` and `/anything`;
   - a forced 500 (fault injection in the test environment, plus an RPC failure);
   - POST, which returns 405.

   HEAD responses have no body.
2. **Routing.** `spectral-view` has no D1 or R2 binding (asserted from config). No response under `/a/*` carries ACAO.
3. **Browser (Playwright, against local `wrangler dev`, since there is no dev environment), using a local sink server:**
   - (a) fetch, XHR, WebSocket, EventSource, `sendBeacon`, `<a ping>`, form submit, `window.open`, `target=_blank`, iframe, a worker, and `img`/`script`/`link` to the sink all produce **no request at the sink**.
   - (b) `document.cookie` and `localStorage` fail.
   - (c) **G1 probe by navigation.** The artifact navigates itself (`location = <API origin>/__probe`, with a test-only probe route or a recording proxy in front of the API). The test asserts the request **arrived** with no `Authorization` header and no `Cookie` header, and that the API treated it as unauthenticated (401 on an authenticated route). A blocked `fetch` cannot prove anonymous arrival, which is why the probe is a navigation.
   - (d) **WebRTC (N4) is pinned:** an `RTCPeerConnection` with a data channel to a local STUN/TURN sink. The test records whether the browser blocked it under `webrtc 'block'` and asserts that recorded outcome, so a change is noticed. It does not assert a guarantee.
   - (e) **Navigation behaviour is pinned (N1):** a script `location` change and a meta refresh *do* reach the sink. The test asserts this so that any browser or policy change is noticed, and it records the outcome in the test name.
4. **Smoke extended:** `deploy.yml`'s smoke step now covers the view path. Both published links return 200 with the published bytes and the exact header set; HEAD and an unknown `/a/…` also carry the header set. After merge, it ran against `spectral-view.<prodsub>.workers.dev`; since T-0022 it runs against `https://speck.page` (the API is still reached at its `workers.dev` URL).

**Task C: self-hosted SDK.**

Scope: vendor one allow-listed `@ui-sdk/web` version, with `_headers`, `html_handling: "none"` and the file-type allow-list. Add a publish-time rejection of non-vendored SDK versions.

Acceptance criteria:

1. A sample artifact renders an SDK component under the sandbox CSP with no CSP violations.
2. Removing ACAO in a test makes it fail.
3. **Routing:** no request under `/_sdk/` (with or without a trailing slash, `index.html`, or unknown files) ever returns 3xx. Unknown paths return 404. A direct navigation to an SDK file carries `CSP: sandbox`.
4. The asset directory contains no `.html` or `.svg` files.
5. LICENSE and NOTICE are present.

**Task D: `speck.page` (prod).**

Scope:

- Founder: attaching `speck.page` to `spectral-view`, and the anti-spoofing DNS records.
- The smoke step and the view URLs switch to `https://speck.page`. (T-0022: `ARTIFACT_ORIGIN` and `VIEW_BASE` are both set to it in the Wrangler configs, `scripts/deploy-guard` fails if they differ, and `scripts/smoke` requires every link and the CSP to name it. The Custom Domain was attached 2026-12-06; `workers_dev` stays on, but an SDK artifact does not render its components at the old address, because the CSP names only `speck.page`.)

Acceptance criteria:

1. Task B's header and routing tests pass against `https://speck.page`, through the smoke step and a one-off Playwright run.
2. A second prod deploy leaves the Custom Domain attached (Q2).
3. The prod secret is never present in the local environment or files.
4. **The environment restriction is verified without using the prod secret:**
   - (a) `scripts/agent-gh api repos/Danwakeem/spectral-plane/environments/production` and its `deployment-branch-policies` show a custom branch policy whose only rule is `main` (type branch, no tags), and no required reviewers. *(Superseded by FDN-019: the GitHub environment `infra` also exists, with the same `main`-only branch policy. Check both; `scripts/infra-drift-github` does.)*
   - (b) A run from a non-`main` ref that names `environment: production`, put on a throwaway branch by a test PR and never merged, is rejected by the branch policy before any step runs.
5. **Both Workers restored after a partial failure, proven with local fixtures** (no deliberate production break). `scripts/deploy-rollback.test.sh` with a stubbed `wrangler` covers three cases:
   - (a) `api` deployed and `view` failed: `api` is rolled back, and `view`, unchanged, is not touched;
   - (b) both deployed and the smoke failed: **both** are rolled back, and each is verified on its recorded version;
   - (c) the rollback of one Worker fails: the script still attempts the other and exits non-zero.
6. The smoke asserts that forbidden headers are absent (`Access-Control-Allow-*` outside `/_sdk/*`, and `Set-Cookie` anywhere). A local fixture response carrying either makes the smoke fail.
7. The dogfood artifact is published by an agent and viewed by the founder as a guest.

**Task E: feature flags (OpenFeature over PostHog).** This runs after Task A, so Tasks B–D can ship behind flags.

Scope:

- The flag client module, with the provider chosen per §3.5: try the official provider in `workerd`, otherwise the thin `/flags` provider.
- Per-isolate cache, a 1,000 ms timeout and a fail-closed default.
- Distinct-id rules.
- One real flag, `spectral-example`, gating a harmless behaviour, created off.
- `scripts/agent-flags` (decision 13, approved) and its offline test. The test checks that the key is never printed, that `create` always creates the flag off, that the wrapper refuses any project id other than the reused project's (FDN-016), and that it refuses flag keys without the `spectral-` prefix.

Acceptance criteria:

1. Under `@cloudflare/vitest-plugin`, all of these return the default (`false`) without throwing, and none is cached:
   - a PostHog timeout;
   - a 5xx response;
   - malformed JSON;
   - an unknown flag;
   - a `quotaLimited` response;
   - `errorsWhileComputingFlags: true`. Here **every** flag in the response returns `false`, including ones that appear computed, and nothing is cached.

   The provider choice and the reason are recorded.
2. **Cache bound:** a cached `true` is re-evaluated after 30 seconds. A test turns the flag off in the stub and asserts `false` once the TTL has passed, using an injected clock.
3. **Flags cannot change security or authorization.** A matrix over flag on, flag off, PostHog unavailable and quota-limited asserts, for the API and the viewer, that these are identical in every state:
   - the full security header set;
   - the absence of forbidden headers;
   - 401 without a valid key;
   - identical 404s for unknown and revoked links.
4. A test asserts that the outgoing flag request contains only the project token, the flag key and the distinct id (`agent:<name>`, `e2e` or `guest`). It carries no link id, IP, User-Agent or cookie, and no `$feature_flag_called` event is sent.
5. The `ci-local` guard fails if `withSecurityHeaders` imports the flag client.
6. After merge, the smoke step passes with the flag off. Targeting `e2e` turns the gated behaviour on for the smoke principal only, as shown in a second run.
7. A removal task for `spectral-example` is filed.
8. **Stale wording removed (reviewer note).** Task E's PR corrects R-0003 §8 decision 13, which still says the fail-closed default "limits a bad toggle to feature off". §3.5 is the oracle: a valid mistaken `true` enables the feature, and only timeout, quota and error responses after cache expiry default to off. The same PR also makes the billing wording conditional: in §6 and at the cost total, exceeding the free tier stops evaluation only if the lowest accepted limit is $0, and a positive limit may allow charges first. It records PostHog's published paid flag tier, closing Q9.
9. **Key scope on the reused project (FDN-016).** Before provisioning, the founder or the executive confirms that the flag-management personal key's access scope is the reused project only, with `feature_flag:write` only. Confirmation is the key's scope display; agents cannot read the key. The `spectral-` prefix is a naming convention, not an access restriction.

### 7.1 Order

The order is A → E → B → C → D. Each is the smallest increment that keeps prod deployable. A is deployable to `workers.dev` without the prod domain (contract criterion 5).

## 8. Founder decisions

**Founder direction (2026-12-02, latest): production only.** There is no dev or staging environment. Releases are made safe with feature flags (PostHog through OpenFeature). This **supersedes FDN-012's two-environment model** and every staging or dev design in revisions 3.2 and earlier. Decisions marked *superseded* below are kept for the record.

1. **Cloudflare account.**
   - **Decided:** "speck - prod" (the renamed existing account, holding `speck.page`) is the only account the design uses.
   - **Decided (founder input):** the account may already hold other resources, none serious. The founder **accepts** that the prod token's runtime and D1 reach includes them (§3.2, §3.3).
   - **Decided:** every resource we create is identifiable for later clean-up, by the `spectral-` name prefix and the `project=spectral-plane` tag (§2).
2. **Deploy token.**
   - **Decided:** approved as in §3.2. There is exactly one token, `spectral-prod-deploy`: Workers Editor on `spectral-api` and `spectral-view`, D1 Editor if offered (else D1 Write), 90 days, and no zone, user, billing, member, token or tag permissions.
   - It lives only in the GitHub environment `production`.
   - The dev and CI-staging tokens of earlier revisions are *superseded*.
3. **Pipeline.**
   - **Decided:** push to `main` → deploy that commit to prod → smoke/e2e against prod → automatic `wrangler rollback` on failure (§3.4). There is no human gate (AP-024).
   - Agents never deploy or hold the token.
   - **Founder-accepted residual risk:** anything merged to `main` is deployed to production with the prod credential (§3.2).
4. **R2.**
   - **Decided:** approved. The founder completes the R2 subscription checkout in "speck - prod" and sets a budget alert.
   - **Recommended threshold:** a Cloudflare **budget alert at $1** of usage-based spend, with an optional second at $5. Budget alerts are "informational only. They do not pause or limit usage" [V: https://developers.cloudflare.com/billing/manage/budget-alerts/].
   - **Why $1:** expected usage-based spend is $0 (§6), so any charge is an early signal, far below FDN-006's $15/month.
5. **Prod API origin.**
   - **Decided:** `spectral-api.<prodsub>.workers.dev` now. Move to a second domain (never under `speck.page`) before increment 3, or earlier if Browser Integrity Check blocks agent clients.
6. **Per-agent publish keys.**
   - **Decided:** yes. The smoke test uses its own `e2e` key (§3.5, test data).
7. **Residual egress.**
   - **Decided:** N1–N4 (§1.5) are accepted for increment 1. Residual channels include self-navigation and WebRTC; the list is not exhaustive. The rule is that the platform injects nothing into artifacts. Revisit before living artifacts or increment 3.
8. **Dashboard bootstrap.**
   - **Decided:** a neutral subdomain name, chosen by the founder. The checklist below replaces earlier versions.
   - **Chosen (founder, 2026-12-03):** the account `workers.dev` subdomain is `spectral-plane`, changed by delete-then-claim (executive log DIS-009, dated 2026-12-04).

   **Bootstrap checklist:**

   | Where | What |
   | --- | --- |
   | "speck - prod" | Choose `<prodsub>`. |
   | | Workers `spectral-api` and `spectral-view` (placeholders by name; per-Worker scope needs them to exist, §3.1). |
   | | D1 `spectral-prod`. |
   | | R2 checkout, then bucket `spectral-artifacts-prod`. |
   | | **Tag** both Workers, the D1 database and the R2 bucket `project=spectral-plane`, under Manage Account > Resource Tagging or the Tagging API (§2). |
   | | Budget alert at $1, with an optional second at $5. |
   | | Token `spectral-prod-deploy` (§3.2). |
   | | Attach `speck.page` to `spectral-view` at Task D. |
   | GitHub | Environment `production`: branch policy exactly `main`, no reviewers. Secrets: the prod token, `CLOUDFLARE_ACCOUNT_ID` and `E2E_PUBLISH_KEY`. |
   | PostHog | Reuse the founder's existing, single project (FDN-016, decision 14). The founder supplies its public project token (`phc_…`), which goes in wrangler `vars`. |
   | | **Check and record:** (a) the organization's current monthly flag-request and event usage across all projects, since the free allowance is organization-wide (§6); (b) the lowest billing limit the form accepts for each product, $0 if allowed. |
   | | Set billing limits at that lowest value for **feature flags, product analytics, and every other ingestion-billed product** (§6). If Logs is enabled, set its ingestion limit and do not enable Logs custom retention, which can't be limited. |
   | | No new project and no paid plan ("The free plan includes one project" [V: https://posthog.com/pricing]). All flag keys are prefixed `spectral-` (FDN-016). |
   | | The flag-management **personal API key**: scope `feature_flag:write` only, access scope limited to the reused project. The founder saves it to `~/.config/spectral-plane/posthog-flags.json` (0600) and never pastes it in chat (decision 12). |
   | This machine | `wrangler logout` (decision 9). |
   | Evidence for Task A | The output of `GET /accounts/<id>/tags/resources?tag=project=spectral-plane`, pasted into the Task A PR by the founder. |
9. **Harness rules and `wrangler logout`.**
   - **Decided:** approved (§3.4). Per decision 13, also allow `scripts/agent-flags`.
10. **Toolchain and CI changes.**
    - **Decided:** approved (§5), including the `ci-local` Node step, the workflow guard and `deploy.yml` (§3.4).
11. **The unused "speck - dev" account.**
    - **Decided (FDN-014):** delete it. This is a founder action, approved. Agents cannot and will not touch it.
12. **PostHog keys.**
    - **Decided (FDN-014):** the key set in §3.5 is approved.
    - The founder supplies the public **project token** (`phc_…`), which may live in config.
    - At bootstrap, the founder creates the flag-management **personal API key**: `feature_flag:write` only, access scope limited to the reused project (decision 14).
    - It is never pasted in chat. It is stored outside the repository, where agents cannot read it (`~/.config/spectral-plane/posthog-flags.json`, under the existing harness denies), and used only through the `scripts/agent-flags` wrapper, the same pattern as the GitHub App key (FDN-007).
    - No project secret key is created.
    - The PostHog MCP stays denied.
13. **Flag management by agents.**
    - **Decided (FDN-014):** option (b), as recommended. Agents create flags (always off), target them, and roll them out fully, through that key and wrapper.
    - A flag can only expose code that is already merged, reviewed and smoke-tested. A valid but mistaken `true` **enables** the feature; only timeouts, quota limits and error responses after the cache expires default to off (§3.5). The mitigation is that flags never gate security headers or authorization (§3.5, tested in Task E).
14. **PostHog project.**
    - **Decided (FDN-016):** the founder's PostHog organization has a single project with nothing else in it, and Spectral Plane **reuses** it. No dedicated project and no paid plan.
    - All flag keys are prefixed `spectral-`.
    - The flag-management personal key's access scope is that project.
    - This replaces the earlier choice between a dedicated project and reuse. The organization-wide allowance (§6) is then used by Spectral Plane alone, as long as the project stays otherwise empty.


## 9. Open questions

- **Q2.** Does `wrangler deploy` without `routes` leave a dashboard-attached Custom Domain alone? The authorization guide implies yes: "as long as the deployment does not add, update, or remove that connection". Exact CLI behaviour is unverified. Task D tests it.
- **Q3 (closed, DIS-009, 2026-12-04):** per-Worker Editor plus D1 Write was enough for the first deploy (run 47194292381). The question was whether `wrangler deploy` with that account token and `CLOUDFLARE_ACCOUNT_ID` needs anything else, and whether D1 Editor is offered at product scope; the token uses D1 Write.
- **Q6.** The Custom Domain permission discrepancy (§3.3). It can be settled only by Cloudflare or by an account test, which is outside this contract.
- **Q7 (closed by T-0014):** `@openfeature/server-sdk` and the official provider (0.1.3 and 0.2.0) run in `workerd`, but the provider returns `true` from a response with `errorsWhileComputingFlags: true`, so Task E uses the thin `/flags` provider. `posthog-node`'s default event behaviour no longer matters, since it is not used.
- **Q8 (closed in revision 5):** project secret API keys do not support flag writes [V], so the flag-management key is a scoped personal API key (decision 12).
- **Q9 (closed in revision 6.2):** the paid flag tier is recorded in §6, item 4. It matters only if the lowest accepted flag billing limit is above $0 (bootstrap check, §8.8).
- **Q10.** Can `wrangler rollback` be refused, for example after binding changes? The rollbacks page lists "Limits" and "Bindings" sections that I did not read in full. Task A's rollback test records what happens.
- **Closed in revision 2:**
  - Q1: R2 needs a subscription checkout [V]; whether a payment method is needed remains undocumented.
  - Q4: D1 `batch()` is one transaction [V].
  - Q5: moving the zone is no longer needed, since prod stays in the existing account.

## 10. Method

- **Sources:** I read the following on 2026-12-02 and treated them as data:
  - the Cloudflare docs (`index.md` endpoints, the docs search, and the API reference "Accepted Permissions" sections), including Resource Tagging and Rollbacks;
  - the PSL raw file, MDN and the npm registry;
  - the PostHog docs (Cloudflare Workers, local evaluation, API keys, billing limits) and the PostHog pricing page;
  - openfeature.dev's ecosystem page.
- **Spike:** a local browser spike was denied (`external_directory`) and not worked around. The browser claims are labelled [I] and covered by Task B and C tests.
- **No actions taken:** nothing was created on Cloudflare or GitHub. No login, token, deploy, DNS change or spend.
